"""Request bodies and response builders of the Community API (Community-Backend 5.2).

Bodies refuse unknown fields; text is NFC-normalised, trimmed and measured in code points by ``required_text`` and
``optional_text``. Builders take a whole page of rows and look up authors, markers, counts and media in one query
each, so the number of queries does not grow with the page (8.2).
"""

from __future__ import annotations

import base64
import json
import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, StrictInt, StrictStr
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import reasons
from app.auth.validation import DELETED_MEMBER
from app.community import policy
from app.community.freshness import freshness, windows
from app.community.models import (
    Community,
    CommunityInvitation,
    CommunityJoinRequest,
    CommunityMedia,
    CommunityMembership,
    CommunityModerationAction,
    CommunityPost,
    CommunityReply,
)
from app.community.policy import Access, Actor, invalid
from app.config import get_settings
from app.errors import ApiError
from app.ledgers.service import clean_text
from app.models import Destination, Review, ReviewStatus, User, Verification
from app.services import appeal_deadline
from app.tours.policy import dhaka_today, now

Content = CommunityPost | CommunityReply

# ---------------------------------------------------------------- request bodies


class _Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EmptyIn(_Body):
    """``{}``: the action is in the path."""


class CommunityCreate(_Body):
    name_bn: StrictStr | None = None
    name_en: StrictStr | None = None
    description_bn: StrictStr | None = None
    description_en: StrictStr | None = None
    destination_id: uuid.UUID | None = None


class OpenCommunityCreate(CommunityCreate):
    kind: Literal["DESTINATION", "TOPIC"]
    slug: StrictStr


class PostCreate(_Body):
    kind: Literal["QUESTION", "TIP", "FIELD_REPORT"]
    title: StrictStr
    body: StrictStr
    language: Literal["BN", "EN", "MIXED"]
    report_subject: Literal["ROAD", "WEATHER", "CROWD", "PRICE", "CLOSURE", "SAFETY"] | None = None
    observed_on: date | None = None
    with_images: StrictBool = False
    client_id: uuid.UUID


class PostEdit(_Body):
    expected_version: StrictInt
    title: StrictStr | None = None
    body: StrictStr | None = None
    language: Literal["BN", "EN", "MIXED"] | None = None
    report_subject: Literal["ROAD", "WEATHER", "CROWD", "PRICE", "CLOSURE", "SAFETY"] | None = None
    observed_on: date | None = None


class VersionIn(_Body):
    expected_version: StrictInt


class AcceptedReplyIn(_Body):
    reply_id: uuid.UUID | None
    expected_version: StrictInt


class ReplyCreate(_Body):
    body: StrictStr
    client_id: uuid.UUID


class MediaIntentIn(_Body):
    content_type: StrictStr = Field(max_length=40)
    size_bytes: StrictInt = Field(ge=1)
    alt_text: StrictStr
    caption: StrictStr | None = None
    ownership_declared: Literal[True]


class ReportCreate(_Body):
    target_kind: Literal["POST", "REPLY"]
    target_id: uuid.UUID
    reason: StrictStr
    details: StrictStr | None = None


class BlockIn(_Body):
    user_id: uuid.UUID


class JoinRequestCreate(_Body):
    share_token: StrictStr = Field(min_length=20, max_length=64)
    message: StrictStr | None = None


class SharePreviewIn(_Body):
    share_token: StrictStr = Field(min_length=20, max_length=64)


class CommunityInvitationCreate(_Body):
    invitee_user_id: uuid.UUID


class DecisionIn(_Body):
    decision: Literal["PUBLISH", "REJECT", "HIDE", "RESTORE", "DELETE", "MUTE", "UNMUTE", "REMOVE_MEMBER"]
    reason_code: StrictStr
    note: StrictStr | None = None
    expected_version: StrictInt
    muted_until: AwareDatetime | None = None
    report_id: uuid.UUID | None = None


class StaffDecisionIn(_Body):
    """The community decision body plus the lease of the claimed task. Members and communities have no queue task,
    so they need no lease; a member is named with the community the decision is about."""

    decision: Literal["PUBLISH", "REJECT", "HIDE", "RESTORE", "DELETE", "MUTE", "UNMUTE", "REMOVE_MEMBER", "ARCHIVE"]
    reason_code: StrictStr
    note: StrictStr | None = None
    expected_version: StrictInt
    muted_until: AwareDatetime | None = None
    report_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    lease_token: uuid.UUID | None = None
    community_id: uuid.UUID | None = None


class JoinDecisionIn(_Body):
    decision: Literal["APPROVE_JOIN", "REJECT_JOIN"]
    reason_code: StrictStr
    note: StrictStr | None = None


class ModeratorsIn(_Body):
    moderator_user_ids: list[uuid.UUID] = Field(max_length=20)
    expected_version: StrictInt


class TransferIn(_Body):
    new_owner_user_id: uuid.UUID
    expected_version: StrictInt


class ArchiveIn(_Body):
    expected_version: StrictInt
    reason_code: StrictStr


class PromotionCreate(_Body):
    target: Literal["ADVISORY_CANDIDATE", "PRICE_CANDIDATE"]
    note: StrictStr | None = None


class PromotionDecisionIn(_Body):
    decision: Literal["ACCEPTED", "DECLINED"]
    result_ref: StrictStr | None = None
    note: StrictStr | None = None


# ---------------------------------------------------------------- text


def required_text(value: str | None, field: str, minimum: int, maximum: int) -> str:
    cleaned = clean_text(value, field, minimum=minimum, maximum=maximum)
    if cleaned is None:  # clean_text has already refused a missing required value
        raise invalid(field, "REQUIRED")
    return cleaned


def optional_text(value: str | None, field: str, maximum: int, minimum: int = 1) -> str | None:
    return clean_text(value, field, minimum=minimum, maximum=maximum, required=False)


class Problems:
    """Collects the bad fields of one body, so all of them are reported together (9.3)::

        problems = Problems()
        with problems:
            title = required_text(...)
        with problems:
            body = required_text(...)
        problems.check()
    """

    def __init__(self) -> None:
        self.fields: list[dict[str, str]] = []

    def __enter__(self) -> None:
        return None

    def __exit__(self, kind: type[BaseException] | None, error: BaseException | None, trace: object) -> bool:
        if isinstance(error, ApiError) and error.code == "VALIDATION_FAILED" and error.field_errors:
            self.fields += error.field_errors
            return True
        return False

    def check(self) -> None:
        if self.fields:
            raise ApiError("VALIDATION_FAILED", field_errors=self.fields)


# ---------------------------------------------------------------- cursors

# Each list has its own tag, so a cursor from one list or order is refused by another (4.4).


def encode_cursor(tag: str, *parts: object) -> str:
    raw = json.dumps([tag, *[p.isoformat() if isinstance(p, datetime) else str(p) for p in parts]], separators=(",", ":"), ensure_ascii=False)
    return base64.urlsafe_b64encode(raw.encode()).decode("ascii").rstrip("=")


def decode_cursor(cursor: str, tag: str, size: int) -> list[str]:
    try:
        parts = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode("utf-8"))
        if not isinstance(parts, list) or len(parts) != size + 1 or parts[0] != tag:
            raise ValueError("cursor belongs to another listing")
        if any(not isinstance(part, str) or "\x00" in part for part in parts):
            raise ValueError("cursor is malformed")
    except ValueError:  # covers base64, UTF-8 and JSON errors
        raise ApiError("INVALID_CURSOR") from None
    return parts[1:]


def cursor_time(value: str) -> datetime:
    try:
        moment = datetime.fromisoformat(value)
        if moment.tzinfo is None:
            raise ValueError("cursor time has no zone")
    except ValueError:
        raise ApiError("INVALID_CURSOR") from None
    return moment


def cursor_id(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError:
        raise ApiError("INVALID_CURSOR") from None


def cursor_number(value: str) -> int:
    if value not in {str(n) for n in range(-10, 11)}:
        raise ApiError("INVALID_CURSOR")
    return int(value)


def time_cursor(after: str | None, tag: str) -> tuple[datetime, uuid.UUID] | None:
    if after is None:
        return None
    moment, identifier = decode_cursor(after, tag, 2)
    return cursor_time(moment), cursor_id(identifier)


def iso(value: datetime | None) -> str | None:
    return value.isoformat().replace("+00:00", "Z") if value is not None else None


# ---------------------------------------------------------------- people


@dataclass(frozen=True)
class People:
    names: dict[uuid.UUID, str]
    verified: frozenset[uuid.UUID]
    reviewed: frozenset[tuple[uuid.UUID, uuid.UUID]]  # (destination, member)

    def name(self, user_id: uuid.UUID | None) -> str:
        return self.names.get(user_id, DELETED_MEMBER) if user_id is not None else DELETED_MEMBER


def load_people(session: Session, user_ids: Iterable[uuid.UUID | None], destination_ids: Iterable[uuid.UUID | None] = ()) -> People:
    ids = {user_id for user_id in user_ids if user_id is not None}
    if not ids:
        return People({}, frozenset(), frozenset())
    names = {user_id: name for user_id, name in session.execute(select(User.id, User.display_name).where(User.id.in_(ids)))}
    verified = session.scalars(
        select(Verification.user_id).where(
            Verification.user_id.in_(ids), Verification.verification_type == "VERIFIED_MEMBER", Verification.status == "APPROVED",
            Verification.revoked_at.is_(None), or_(Verification.expires_at.is_(None), Verification.expires_at > now()),
        )
    )
    places = {d for d in destination_ids if d is not None}
    reviewed: set[tuple[uuid.UUID, uuid.UUID]] = set()
    if places:
        rows = session.execute(
            select(Review.destination_id, Review.author_user_id)
            .where(Review.destination_id.in_(places), Review.author_user_id.in_(ids), Review.status == ReviewStatus.PUBLISHED)
            .distinct()
        )
        reviewed = {(place, member) for place, member in rows if member is not None}
    return People(names, frozenset(verified), frozenset(reviewed))


def author(people: People, user_id: uuid.UUID | None, viewer_id: uuid.UUID, destination_id: uuid.UUID | None) -> dict[str, Any]:
    return {
        "user_id": str(user_id) if user_id else None,
        "display_name": people.name(user_id),
        "verified_member": user_id in people.verified,
        "reviewed_this_place": user_id is not None and destination_id is not None and (destination_id, user_id) in people.reviewed,
        "is_you": user_id == viewer_id,
    }


# ---------------------------------------------------------------- communities


def member_counts(session: Session, community_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, int]:
    rows = session.execute(
        select(CommunityMembership.community_id, func.count())
        .where(CommunityMembership.community_id.in_(set(community_ids)), CommunityMembership.status.in_(policy.PRESENT))
        .group_by(CommunityMembership.community_id)
    )
    return {community_id: count for community_id, count in rows}


def mute_view(membership: CommunityMembership) -> tuple[str, str | None]:
    """Status and mute end as they are now: a mute that has run out reads as active."""
    status = policy.effective_status(membership)
    return status, iso(membership.muted_until) if status == "MUTED" else None


def summaries(session: Session, actor: Actor, communities: Sequence[Community], *, via_staff: bool = False) -> list[dict[str, Any]]:
    if not communities:
        return []
    ids = [c.id for c in communities]
    places = {d.id: d for d in session.scalars(select(Destination).where(Destination.id.in_({c.destination_id for c in communities if c.destination_id})))}
    counts = member_counts(session, ids)
    mine = {
        row.community_id: row
        for row in session.scalars(select(CommunityMembership).where(CommunityMembership.community_id.in_(ids), CommunityMembership.user_id == actor.user_id))
    }
    out = []
    for community in communities:
        access = Access(community, mine.get(community.id), via_staff)
        place = places.get(community.destination_id) if community.destination_id else None
        membership = None
        if access.membership is not None:
            status, muted_until = mute_view(access.membership)
            membership = {"role": access.membership.role, "status": status, "muted_until": muted_until}
        out.append({
            "id": str(community.id),
            "slug": community.slug,
            "kind": community.kind,
            "destination": {"id": str(place.id), "name_bn": place.name_bn, "name_en": place.name_en} if place else None,
            "name_bn": community.name_bn,
            "name_en": community.name_en,
            "description_bn": community.description_bn,
            "description_en": community.description_en,
            "status": community.status,
            "member_count": counts.get(community.id, 0),
            "my_membership": membership,
            "permissions": policy.permissions(actor, access),
        })
    return out


def community_detail(session: Session, actor: Actor, access: Access) -> dict[str, Any]:
    from app.community import moderation

    community = access.community
    team = session.scalars(
        select(CommunityMembership)
        .where(CommunityMembership.community_id == community.id, CommunityMembership.role.in_(policy.MODERATING_ROLES), CommunityMembership.status.in_(policy.PRESENT))
        .order_by(CommunityMembership.role.desc(), CommunityMembership.joined_at, CommunityMembership.user_id)  # OWNER before MODERATOR
    ).all()
    people = load_people(session, [m.user_id for m in team])
    moderates = policy.can(actor, "community.moderate", access)
    return summaries(session, actor, [community], via_staff=access.via_staff)[0] | {
        "version": community.version,
        "created_at": iso(community.created_at),
        "moderators": [{"user_id": str(m.user_id), "display_name": people.name(m.user_id), "role": m.role} for m in team],
        "pending_counts": moderation.pending_counts(session, community.id) if moderates else None,
    }


def community_label(community: Community) -> dict[str, Any]:
    return {"slug": community.slug, "name_bn": community.name_bn, "name_en": community.name_en}


# ---------------------------------------------------------------- posts and replies


def media_metadata(session: Session, post_ids: Iterable[uuid.UUID], states: tuple[str, ...]) -> dict[uuid.UUID, list[CommunityMedia]]:
    grouped: dict[uuid.UUID, list[CommunityMedia]] = {}
    for item in session.scalars(
        select(CommunityMedia)
        .where(CommunityMedia.post_id.in_(set(post_ids)), CommunityMedia.state.in_(states))
        .order_by(CommunityMedia.post_id, CommunityMedia.position, CommunityMedia.id)
    ):
        grouped.setdefault(item.post_id, []).append(item)
    return grouped


def _decisions(session: Session, column: Any, ids: list[uuid.UUID]) -> dict[uuid.UUID, CommunityModerationAction]:
    """The newest decision that changed each item's state."""
    if not ids:
        return {}
    newest: dict[uuid.UUID, CommunityModerationAction] = {}
    for row in session.scalars(
        select(CommunityModerationAction).where(column.in_(ids)).order_by(CommunityModerationAction.created_at.desc(), CommunityModerationAction.id)
    ):
        newest.setdefault(row.post_id or row.reply_id, row)  # type: ignore[arg-type]
    return newest


STATUS_OF_DECISION = {"REJECT": "REJECTED", "HIDE": "HIDDEN", "DELETE": "DELETED"}
# The reason groups of the decisions an author is told about (moderation.GROUP has the full map).
REASON_GROUP = {"PUBLISH": "publish", "REJECT": "reject", "HIDE": "hide", "DELETE": "community_delete"}


def reason_label(decision: str, code: str | None) -> dict[str, str] | None:
    """The reason a moderator picked, in both languages, for the author (#208). An unknown code falls back to itself."""
    if not code:
        return None
    group = REASON_GROUP.get(decision)
    found = next((r for r in reasons.GROUPS[group][1] if r.code == code), None) if group in reasons.GROUPS else None
    return {"code": code, "bn": found.bn if found else code, "en": found.en if found else code}


def _decision_view(item: Content, action: CommunityModerationAction | None) -> dict[str, Any] | None:
    if action is None or STATUS_OF_DECISION.get(action.decision) != item.status:
        return None
    until = appeal_deadline(action.created_at, get_settings().community_appeal_days)
    return {
        "decision": action.decision,
        "reason_code": action.reason_code,
        "reason": reason_label(action.decision, action.reason_code),  # #208: shown to the author in words
        "note": action.note,  # the decision forms say that the author sees it
        "decided_at": iso(action.created_at),
        "appeal_until": iso(until) if until > now() else None,
    }


def posts(session: Session, actor: Actor, rows: Sequence[CommunityPost], access: dict[uuid.UUID, Access], *, full: bool = False) -> list[dict[str, Any]]:
    """Post objects for a page. ``access`` maps community id to the viewer's access. With ``full`` (queues) photos
    waiting for approval are listed too; the author always sees theirs."""
    if not rows:
        return []
    from app.community.blocks import not_blocked  # blocks imports this module

    ids = [p.id for p in rows]
    people = load_people(session, [p.author_user_id for p in rows], [access[p.community_id].community.destination_id for p in rows])
    # Count only the replies this reader can open: the same filter as replies.listing.
    counts: dict[uuid.UUID, int] = {
        post_id: count
        for post_id, count in session.execute(
            select(CommunityReply.post_id, func.count())
            .where(CommunityReply.post_id.in_(ids), CommunityReply.status == "PUBLISHED", not_blocked(actor.user_id, CommunityReply.author_user_id))
            .group_by(CommunityReply.post_id)
        )
    }
    accepted_ids = [p.accepted_reply_id for p in rows if p.accepted_reply_id]
    accepted = set(session.scalars(select(CommunityReply.id).where(CommunityReply.id.in_(accepted_ids), CommunityReply.status == "PUBLISHED"))) if accepted_ids else set()
    photos = media_metadata(session, ids, ("pending", "approved"))
    own = [p.id for p in rows if p.author_user_id == actor.user_id and p.status in STATUS_OF_DECISION.values()]
    decided = _decisions(session, CommunityModerationAction.post_id, own)
    today, stale_after = dhaka_today(), windows(get_settings())
    out = []
    for post in rows:
        place = access[post.community_id]
        mine = post.author_user_id == actor.user_id
        out.append({
            "id": str(post.id),
            "community_id": str(post.community_id),
            "community": community_label(place.community),
            "kind": post.kind,
            "report_subject": post.report_subject,
            "observed_on": post.observed_on.isoformat() if post.observed_on else None,
            "freshness": freshness(post.report_subject, post.observed_on, today, stale_after) if post.report_subject and post.observed_on else None,
            "title": post.title,
            "body": post.body,
            "language": post.language,
            "status": post.status,
            "author": author(people, post.author_user_id, actor.user_id, place.community.destination_id),
            "accepted_reply_id": str(post.accepted_reply_id) if post.accepted_reply_id in accepted else None,
            "reply_count": counts.get(post.id, 0),
            "media": [
                {"id": str(m.id), "width": m.width, "height": m.height, "alt_text": m.alt_text}
                for m in photos.get(post.id, []) if m.state == "approved" or full or mine
            ],
            "created_at": iso(post.created_at),
            "published_at": iso(post.published_at),
            "version": post.version,
            "actions": post_actions(actor, place, post),
            "decision": _decision_view(post, decided.get(post.id)) if mine else None,
        })
    return out


def _common_actions(actor: Actor, access: Access, item: Content) -> list[str]:
    actions = []
    mine = item.author_user_id == actor.user_id
    if not mine and item.status == "PUBLISHED":
        actions.append("report")
    if not mine and item.author_user_id is not None and actor.verified:
        actions.append("block_author")
    if not mine and policy.can(actor, "community.moderate", access) and access.community.status == "ACTIVE" and item.status in ("PENDING", "PUBLISHED", "HIDDEN"):
        actions.append("moderate")
    return actions


def post_actions(actor: Actor, access: Access, post: CommunityPost) -> list[str]:
    actions = []
    mine, live = post.author_user_id == actor.user_id, access.community.status == "ACTIVE"
    if mine and post.status == "PENDING" and policy.can(actor, "community.post", access):
        actions.append("edit")
    if mine and post.status in ("PENDING", "PUBLISHED"):
        actions.append("withdraw")
    if mine and post.kind == "QUESTION" and post.status == "PUBLISHED" and live:
        actions.append("accept_answer")
    if post.status == "PUBLISHED" and policy.can(actor, "community.post", access):
        actions.append("reply")
    return actions + _common_actions(actor, access, post)


def replies(session: Session, actor: Actor, rows: Sequence[CommunityReply], access: dict[uuid.UUID, Access], parents: dict[uuid.UUID, CommunityPost]) -> list[dict[str, Any]]:
    """Reply objects. ``parents`` holds each reply's post; ``access`` maps community id to the viewer's access."""
    if not rows:
        return []
    places = [access[parents[r.post_id].community_id].community.destination_id for r in rows]
    people = load_people(session, [r.author_user_id for r in rows], places)
    out = []
    for reply, destination_id in zip(rows, places, strict=True):
        parent = parents[reply.post_id]
        actions = ["withdraw"] if reply.author_user_id == actor.user_id and reply.status == "PUBLISHED" else []
        out.append({
            "id": str(reply.id),
            "post_id": str(reply.post_id),
            "body": reply.body,
            "status": reply.status,
            "author": author(people, reply.author_user_id, actor.user_id, destination_id),
            "is_accepted": parent.accepted_reply_id == reply.id and reply.status == "PUBLISHED",
            "created_at": iso(reply.created_at),
            "published_at": iso(reply.published_at),
            "version": reply.version,
            "actions": actions + _common_actions(actor, access[parent.community_id], reply),
        })
    return out


# ---------------------------------------------------------------- invitations, requests, members


def invitation_status(invitation: CommunityInvitation, at: datetime | None = None) -> str:
    """An invitation past its date reads as expired even before the job marks it."""
    if invitation.status == "PENDING" and invitation.expires_at <= (at or now()):
        return "EXPIRED"
    return invitation.status


def invitations(session: Session, rows: Sequence[CommunityInvitation], *, with_invitee: bool) -> list[dict[str, Any]]:
    if not rows:
        return []
    communities = {c.id: c for c in session.scalars(select(Community).where(Community.id.in_({r.community_id for r in rows})))}
    people = load_people(session, [r.invited_by for r in rows] + ([r.invitee_user_id for r in rows] if with_invitee else []))
    out = []
    for row in rows:
        community = communities[row.community_id]
        view = {
            "id": str(row.id),
            "community": community_label(community) | {"description_bn": community.description_bn, "description_en": community.description_en},
            "invited_by": people.name(row.invited_by),
            "status": invitation_status(row),
            "created_at": iso(row.created_at),
            "expires_at": iso(row.expires_at),
        }
        if with_invitee:
            view["invitee"] = {"user_id": str(row.invitee_user_id), "display_name": people.name(row.invitee_user_id)}
        out.append(view)
    return out


def join_requests(session: Session, rows: Sequence[CommunityJoinRequest]) -> list[dict[str, Any]]:
    people = load_people(session, [r.user_id for r in rows])
    return [
        {
            "id": str(r.id),
            "user": {"user_id": str(r.user_id), "display_name": people.name(r.user_id)},
            "message": r.message,
            "status": r.status,
            "created_at": iso(r.created_at),
        }
        for r in rows
    ]


def members(session: Session, rows: Sequence[CommunityMembership], *, for_moderator: bool) -> list[dict[str, Any]]:
    """Roles are visible to every reader; who is muted, until when, and the version only to moderators."""
    people = load_people(session, [m.user_id for m in rows])
    out = []
    for m in rows:
        status, muted_until = mute_view(m)
        out.append({
            "user_id": str(m.user_id),
            "display_name": people.name(m.user_id),
            "role": m.role,
            "status": status if for_moderator else None,
            "muted_until": muted_until if for_moderator else None,
            "joined_at": iso(m.joined_at),
            "version": m.version if for_moderator else None,
        })
    return out
