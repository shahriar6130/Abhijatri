"""Communities: list, read, create, moderators, ownership, archive and share link
(Community-Backend 5.3.1 to 5.3.3, 5.4.8 to 5.4.11, 5.5, 7.2).

Every change to a community row locks it first. People who own or receive a private community have their user row
locked while their communities are counted, so parallel requests cannot pass the limit of three.
"""

import secrets
import uuid
from typing import Any

from sqlalchemy import case, func, or_, select, tuple_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import crypto
from app.admin import audit
from app.admin.cases import is_verified_member
from app.community import policy
from app.community import schemas as S
from app.community.limits import Meter
from app.community.models import (
    Community,
    CommunityInvitation,
    CommunityJoinRequest,
    CommunityMembership,
)
from app.community.policy import Access, Actor, invalid
from app.config import get_settings
from app.errors import ApiError
from app.models import Destination, DestinationStatus, User
from app.tours.policy import ALPHABET, now

SHARE_LABEL = "abhijatri:community-share:v1"
PRIVATE_PREFIX = "p-"
RESERVED_SLUGS = frozenset({"new", "invitations", "join", "blocked", "posts"})  # pages of the member app


def new_private_slug() -> str:
    """Random, so a private community's address says nothing and cannot be guessed (about 49 bits)."""
    return PRIVATE_PREFIX + "".join(secrets.choice(ALPHABET.lower()) for _ in range(10))


# ---------------------------------------------------------------- reading

SORT_NAME = func.lower(func.coalesce(Community.name_en, Community.name_bn))


def listing(
    session: Session, actor: Actor, *, kind: str | None, mine: bool, q: str | None, destination_id: uuid.UUID | None, after: str | None, limit: int
) -> dict[str, Any]:
    membership = select(CommunityMembership.community_id).where(CommunityMembership.user_id == actor.user_id, CommunityMembership.status.in_(policy.PRESENT))
    private = Community.kind == "PRIVATE"
    if mine:  # archived ones too; private first, then by name
        rank = case((private, 0), else_=1)
        query = select(Community, rank, SORT_NAME).where(Community.id.in_(membership))
    else:  # open by name, then the caller's private ones
        rank = case((private, 1), else_=0)
        query = select(Community, rank, SORT_NAME).where(Community.status == "ACTIVE", or_(~private, Community.id.in_(membership)))
    if kind is not None:
        query = query.where(Community.kind == kind)
    if destination_id is not None:
        query = query.where(Community.destination_id == destination_id)
    if q is not None:
        text = S.required_text(q, "q", 2, 60)
        query = query.where(or_(Community.name_bn.icontains(text, autoescape=True), Community.name_en.icontains(text, autoescape=True)))
    tag = "communities-mine" if mine else "communities"
    if after is not None:
        place, name, identifier = S.decode_cursor(after, tag, 3)
        query = query.where(tuple_(rank, SORT_NAME, Community.id) > (S.cursor_number(place), name, S.cursor_id(identifier)))
    found = session.execute(query.order_by(rank, SORT_NAME, Community.id).limit(limit + 1)).all()
    page = found[:limit]
    cursor = S.encode_cursor(tag, page[-1][1], page[-1][2], page[-1][0].id) if len(found) > limit else None
    return {"items": S.summaries(session, actor, [row[0] for row in page]), "next_cursor": cursor}


def staff_listing(session: Session, actor: Actor, *, kind: str | None, status: str | None, q: str | None, after: str | None, limit: int) -> dict[str, Any]:
    """Open and private communities for staff, newest first."""
    query = select(Community)
    if kind is not None:
        query = query.where(Community.kind == kind)
    if status is not None:
        query = query.where(Community.status == status)
    if q is not None:
        text = S.required_text(q, "q", 2, 60)
        query = query.where(or_(*(column.icontains(text, autoescape=True) for column in (Community.name_bn, Community.name_en, Community.slug))))
    position = S.time_cursor(after, "staff-communities")
    if position is not None:
        query = query.where(tuple_(Community.created_at, Community.id) < position)
    found = session.scalars(query.order_by(Community.created_at.desc(), Community.id.desc()).limit(limit + 1)).all()
    page = found[:limit]
    views = S.summaries(session, actor, page, via_staff=True)
    owners = {
        row.community_id: row.user_id
        for row in session.scalars(
            select(CommunityMembership).where(
                CommunityMembership.community_id.in_([c.id for c in page]), CommunityMembership.role == "OWNER", CommunityMembership.status.in_(policy.PRESENT)
            )
        )
    }
    people = S.load_people(session, owners.values())
    for view, community in zip(views, page, strict=True):
        owner = owners.get(community.id)
        view["version"] = community.version
        view["created_at"] = S.iso(community.created_at)
        view["owner"] = {"user_id": str(owner), "display_name": people.name(owner)} if owner else None
    return {"items": views, "next_cursor": S.encode_cursor("staff-communities", page[-1].created_at, page[-1].id) if len(found) > limit else None}


def detail(session: Session, actor: Actor, slug: str) -> dict[str, Any]:
    return S.community_detail(session, actor, policy.load_readable(session, actor, slug=slug))


# ---------------------------------------------------------------- creating


def _names(body: S.CommunityCreate) -> dict[str, str | None]:
    problems, texts = S.Problems(), dict[str, str | None]()
    for field, maximum, minimum in (("name_bn", 80, 3), ("name_en", 80, 3), ("description_bn", 300, 1), ("description_en", 300, 1)):
        with problems:
            texts[field] = S.optional_text(getattr(body, field), field, maximum, minimum)
    problems.check()
    if texts["name_bn"] is None and texts["name_en"] is None:
        raise invalid("name_en", "REQUIRED")
    return texts


def _require_published(session: Session, destination_id: uuid.UUID) -> None:
    status = session.scalar(select(Destination.status).where(Destination.id == destination_id))
    if status != DestinationStatus.PUBLISHED:
        raise invalid("destination_id")


def ensure_may_own(session: Session, user_id: uuid.UUID) -> None:
    """Lock the person, then count. Creating, and receiving by transfer, both pass through here."""
    session.execute(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
    owned = session.scalar(
        select(func.count())
        .select_from(CommunityMembership)
        .join(Community, Community.id == CommunityMembership.community_id)
        .where(
            CommunityMembership.user_id == user_id, CommunityMembership.role == "OWNER", CommunityMembership.status.in_(policy.PRESENT),
            Community.kind == "PRIVATE", Community.status == "ACTIVE",
        )
    )
    if (owned or 0) >= get_settings().community_private_owned_max:
        raise ApiError("PRIVATE_COMMUNITY_LIMIT")


def create_private(session: Session, actor: Actor, meter: Meter, body: S.CommunityCreate) -> dict[str, Any]:
    policy.require_verified(actor)
    if actor.restricted:
        raise ApiError("ACCOUNT_RESTRICTED")
    texts = _names(body)
    if body.destination_id is not None:
        _require_published(session, body.destination_id)
    ensure_may_own(session, actor.user_id)
    meter.private_create()
    community = Community(slug=new_private_slug(), kind="PRIVATE", destination_id=body.destination_id, created_by=actor.user_id, version=1, status="ACTIVE", **texts)
    session.add(community)
    session.flush()
    moment = now()
    owner = CommunityMembership(community_id=community.id, user_id=actor.user_id, role="OWNER", status="ACTIVE", joined_at=moment, role_since=moment, published_posts=0, version=1)
    session.add(owner)
    session.flush()
    audit.record(session, actor=actor.principal, action="community.created", target_type="community", target_id=community.id, metadata={"kind": "PRIVATE"})
    return S.community_detail(session, actor, Access(community, owner))


def create_open(session: Session, actor: Actor, body: S.OpenCommunityCreate, request_id: str | None) -> dict[str, Any]:
    """Staff open a destination or topic community. It has no owner; staff appoint its moderators."""
    texts = _names(body)
    slug = body.slug.strip()
    if policy.SLUG.fullmatch(slug) is None or slug in RESERVED_SLUGS or slug.startswith(PRIVATE_PREFIX):
        raise invalid("slug")
    if body.kind == "DESTINATION":
        if body.destination_id is None:
            raise invalid("destination_id", "REQUIRED")
        _require_published(session, body.destination_id)
    elif body.destination_id is not None:
        raise invalid("destination_id")
    community = Community(slug=slug, kind=body.kind, destination_id=body.destination_id, created_by=actor.user_id, version=1, status="ACTIVE", **texts)
    session.add(community)
    try:
        session.flush()
    except IntegrityError as error:
        session.rollback()
        taken = "destination_id" if "uq_communities_destination" in str(error.orig) else "slug"
        raise ApiError("EDIT_CONFLICT", field_errors=[{"field": taken, "code": "TAKEN"}]) from None
    audit.record(
        session, actor=actor.principal, action="community.created", target_type="community", target_id=community.id,
        metadata={"kind": community.kind, "slug": slug}, request_id=request_id,
    )
    return S.community_detail(session, actor, Access(community, None, True))


# ---------------------------------------------------------------- managing


def load_managed(session: Session, actor: Actor, *, slug: str | None = None, community_id: uuid.UUID | None = None, via_staff: bool = False) -> Access:
    """The locked community, when the actor may manage it: its owner, or a superadmin on ``/admin``."""
    if via_staff:
        community = policy.lock_community(session, community_id, "update") if community_id else None
        if community is None:
            raise ApiError("NOT_FOUND")
        access = Access(community, None, True)
    else:
        access = policy.load_readable(session, actor, slug=slug, lock="update", lock_member=True)
    policy.require_manage(actor, access)
    return access


def set_moderators(session: Session, actor: Actor, access: Access, body: S.ModeratorsIn, request_id: str | None = None) -> dict[str, Any]:
    community = access.community
    policy.require_open_for_writes(community)
    policy.check_version(community.version, body.expected_version)
    wanted = set(body.moderator_user_ids)
    current = session.scalars(select(CommunityMembership.user_id).where(CommunityMembership.community_id == community.id, CommunityMembership.role == "MODERATOR"))
    rows = policy.lock_memberships(session, community.id, [*wanted, *current])
    for user_id in wanted:
        row = rows.get(user_id)
        if row is None or row.role == "OWNER" or policy.effective_status(row) != "ACTIVE":
            raise invalid("moderator_user_ids")
    added, removed = [], []
    for user_id, row in rows.items():
        if user_id in wanted and row.role == "MEMBER":
            policy.clear_expired_mute(session, row)
            row.role, row.role_since = "MODERATOR", now()
            added.append(str(user_id))
        elif user_id not in wanted and row.role == "MODERATOR":
            row.role, row.role_since = "MEMBER", None
            removed.append(str(user_id))
        else:
            continue
        row.version += 1
    community.version += 1
    session.flush()
    audit.record(
        session, actor=actor.principal, action="community.moderators_changed", target_type="community", target_id=community.id,
        metadata={"added": sorted(added), "removed": sorted(removed)}, request_id=request_id,
    )
    return S.community_detail(session, actor, access)


def transfer(session: Session, actor: Actor, access: Access, body: S.TransferIn, request_id: str | None = None) -> dict[str, Any]:
    """The old owner becomes a moderator. Staff may also give an owner to a community that has none."""
    community = access.community
    if not access.is_private:
        raise ApiError("INVALID_TRANSITION")  # open communities have no owner
    policy.require_open_for_writes(community)
    policy.check_version(community.version, body.expected_version)
    owner_id = session.scalar(
        select(CommunityMembership.user_id).where(
            CommunityMembership.community_id == community.id, CommunityMembership.role == "OWNER", CommunityMembership.status.in_(policy.PRESENT)
        )
    )
    if owner_id == body.new_owner_user_id:
        raise invalid("new_owner_user_id")
    rows = policy.lock_memberships(session, community.id, [u for u in (owner_id, body.new_owner_user_id) if u is not None])
    heir = rows.get(body.new_owner_user_id)
    if heir is None or policy.effective_status(heir) != "ACTIVE" or not is_verified_member(session, heir.user_id):
        raise ApiError("INVITATION_NOT_ALLOWED")
    ensure_may_own(session, heir.user_id)
    hand_over(session, community, rows.get(owner_id) if owner_id else None, heir)
    audit.record(
        session, actor=actor.principal, action="community.owner_transferred", target_type="community", target_id=community.id,
        metadata={"from": str(owner_id) if owner_id else None, "to": str(heir.user_id)}, request_id=request_id,
    )
    return S.community_detail(session, actor, access)


def hand_over(session: Session, community: Community, owner: CommunityMembership | None, heir: CommunityMembership) -> None:
    """Both rows are locked. The old owner steps down first: the database allows one owner at any moment."""
    moment = now()
    if owner is not None:
        owner.role, owner.role_since = "MODERATOR", moment
        owner.version += 1
        session.flush()
    policy.clear_expired_mute(session, heir)
    heir.role, heir.role_since = "OWNER", moment
    heir.version += 1
    community.version += 1
    session.flush()


def archive(session: Session, actor: Actor, access: Access, body: S.ArchiveIn, *, note: str | None = None, request_id: str | None = None) -> dict[str, Any]:
    from app.community import moderation

    community = access.community
    policy.require_open_for_writes(community)
    policy.check_version(community.version, body.expected_version)
    moderation.require_reason("ARCHIVE", body.reason_code)
    close(session, community)
    moderation.record_action(
        session, actor, access, target_kind="COMMUNITY", decision="ARCHIVE", previous="ACTIVE", new="ARCHIVED",
        reason_code=body.reason_code, note=S.optional_text(note, "note", 500), request_id=request_id,
    )
    audit.record(session, actor=actor.principal, action="community.archived", target_type="community", target_id=community.id, reason=body.reason_code, request_id=request_id)
    return S.community_detail(session, actor, access)


def close(session: Session, community: Community) -> None:
    """Read only from now on: nothing pending can let a person in, and the share link is dead."""
    moment = now()
    community.status, community.archived_at = "ARCHIVED", moment
    community.share_token_digest = community.share_token_key_id = community.share_rotated_at = None
    community.version += 1
    session.execute(update(CommunityInvitation).where(CommunityInvitation.community_id == community.id, CommunityInvitation.status == "PENDING").values(status="REVOKED", decided_at=moment))
    session.execute(update(CommunityJoinRequest).where(CommunityJoinRequest.community_id == community.id, CommunityJoinRequest.status == "PENDING").values(status="REJECTED", decided_at=moment))
    session.flush()


# ---------------------------------------------------------------- share link


def rotate_share_link(session: Session, actor: Actor, slug: str) -> dict[str, Any]:
    """The token is shown once and never stored: only its keyed digest is. The previous link stops at once."""
    access = load_managed(session, actor, slug=slug)
    community = access.community
    policy.require_open_for_writes(community)
    token = secrets.token_urlsafe(32)
    key_id = crypto.current_key_id()
    community.share_token_digest, community.share_token_key_id = crypto.digest(SHARE_LABEL, key_id, token), key_id
    community.share_rotated_at = now()
    community.version += 1
    session.flush()
    audit.record(session, actor=actor.principal, action="community.share_link_rotated", target_type="community", target_id=community.id)
    return {"share_token": token, "rotated_at": S.iso(community.share_rotated_at)}


def shared_private(session: Session, user_id: uuid.UUID, viewer_id: uuid.UUID) -> list[dict[str, Any]]:
    """The active private communities both people are in, for a tour organiser weighing a request (#222). Open ones are
    left out: their member lists are for moderators only (D-12). Inside a private one the two see each other anyway."""
    if not policy.enabled():
        return []

    def within(person: uuid.UUID) -> Any:
        return select(CommunityMembership.community_id).where(CommunityMembership.user_id == person, CommunityMembership.status.in_(policy.PRESENT))

    rows = session.scalars(
        select(Community)
        .where(Community.kind == "PRIVATE", Community.status == "ACTIVE", Community.id.in_(within(user_id)), Community.id.in_(within(viewer_id)))
        .order_by(Community.created_at, Community.id)
    )
    return [S.community_label(c) for c in rows]
