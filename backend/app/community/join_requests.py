"""Asking to join a private community with its share token (Community-Backend 5.3.23 to 5.3.25a, 5.4.6, 5.4.7).

The token never admits anyone: a moderator decides. An unknown address, an archived community, one without a link
and a wrong token all give the same 404.
"""

import hmac
import uuid
from typing import Any

from sqlalchemy import select, tuple_
from sqlalchemy.orm import Session

from app import crypto
from app.admin import audit
from app.admin.cases import is_verified_member
from app.community import membership, moderation, policy
from app.community import schemas as S
from app.community.communities import SHARE_LABEL
from app.community.limits import Meter
from app.community.models import Community, CommunityJoinRequest, CommunityMembership
from app.community.policy import Actor
from app.config import get_settings
from app.errors import ApiError
from app.models import Destination
from app.notify import events
from app.tours.policy import now


def token_matches(community: Community, token: str) -> bool:
    key_id = community.share_token_key_id
    if community.share_token_digest is None or key_id is None or key_id not in get_settings().hmac_keyring:
        return False
    return hmac.compare_digest(crypto.digest(SHARE_LABEL, key_id, token), community.share_token_digest)


def _by_link(session: Session, meter: Meter, slug: str, token: str, *, lock: bool) -> Community:
    """The active private community this link opens. Every other case is the same 404 and counts as a wrong guess."""
    meter.share_guard()
    community_id = policy.community_id_for(session, slug)
    if community_id is None:
        community = None
    else:
        community = policy.lock_community(session, community_id, "update") if lock else session.get(Community, community_id)
    if community is None or community.kind != "PRIVATE" or community.status != "ACTIVE" or not token_matches(community, token):
        meter.share_failed()
        raise ApiError("NOT_FOUND")
    return community


def _pending(session: Session, community_id: uuid.UUID, user_id: uuid.UUID) -> CommunityJoinRequest | None:
    return session.scalar(
        select(CommunityJoinRequest).where(
            CommunityJoinRequest.community_id == community_id, CommunityJoinRequest.user_id == user_id, CommunityJoinRequest.status == "PENDING"
        )
    )


def preview(session: Session, actor: Actor, meter: Meter, slug: str, body: S.SharePreviewIn) -> dict[str, Any]:
    """What the holder of a working link is asking to join (#210). Only these fields: no ids, posts or member names
    other than the owner's. ``my_status`` is the caller's own: MEMBER, PENDING or null."""
    policy.require_verified(actor)
    community = _by_link(session, meter, slug, body.share_token, lock=False)
    owner_id = session.scalar(
        select(CommunityMembership.user_id).where(
            CommunityMembership.community_id == community.id, CommunityMembership.role == "OWNER", CommunityMembership.status.in_(policy.PRESENT)
        )
    )
    owner = S.author(S.load_people(session, [owner_id]), owner_id, actor.user_id, None)
    place = session.get(Destination, community.destination_id) if community.destination_id else None
    row = policy.membership_row(session, community.id, actor.user_id)
    inside = row is not None and row.status in policy.PRESENT
    return {
        "name_bn": community.name_bn,
        "name_en": community.name_en,
        "description_bn": community.description_bn,
        "description_en": community.description_en,
        "destination": {"name_bn": place.name_bn, "name_en": place.name_en} if place else None,
        "member_count": S.member_counts(session, [community.id]).get(community.id, 0),
        "owner": {"display_name": owner["display_name"], "verified_member": owner["verified_member"]},
        "my_status": "MEMBER" if inside else ("PENDING" if _pending(session, community.id, actor.user_id) else None),
    }


def create(session: Session, actor: Actor, meter: Meter, slug: str, body: S.JoinRequestCreate) -> tuple[dict[str, Any], int]:
    policy.require_verified(actor)
    message = S.optional_text(body.message, "message", 500)
    community = _by_link(session, meter, slug, body.share_token, lock=True)
    row = policy.membership_row(session, community.id, actor.user_id)
    if row is not None and row.status in policy.PRESENT:
        raise ApiError("ALREADY_MEMBER")
    pending = _pending(session, community.id, actor.user_id)
    if pending is not None:
        return {"id": str(pending.id), "status": pending.status}, 200
    request = CommunityJoinRequest(community_id=community.id, user_id=actor.user_id, message=message, status="PENDING", created_at=now())
    session.add(request)
    session.flush()
    audit.record(
        session, actor=actor.principal, action="community.join_requested", target_type="community", target_id=community.id,
        metadata={"join_request_id": str(request.id)},
    )
    return {"id": str(request.id), "status": request.status}, 201


def _locked(session: Session, request_id: uuid.UUID) -> CommunityJoinRequest:
    row = session.scalar(
        select(CommunityJoinRequest).where(CommunityJoinRequest.id == request_id).with_for_update().execution_options(populate_existing=True)
    )
    if row is None:
        raise ApiError("NOT_FOUND")
    if row.status != "PENDING":
        raise ApiError("INVALID_TRANSITION")
    return row


def withdraw(session: Session, actor: Actor, request_id: uuid.UUID) -> dict[str, Any]:
    requester = session.scalar(select(CommunityJoinRequest.user_id).where(CommunityJoinRequest.id == request_id))
    if requester != actor.user_id:
        raise ApiError("NOT_FOUND")
    row = _locked(session, request_id)
    row.status, row.decided_at = "WITHDRAWN", now()
    session.flush()
    audit.record(
        session, actor=actor.principal, action="community.join_withdrawn", target_type="community", target_id=row.community_id,
        metadata={"join_request_id": str(row.id)},
    )
    return {"id": str(row.id), "status": row.status}


def mine(session: Session, actor: Actor) -> dict[str, Any]:
    """The community is named only once the request is approved: this list has no token to check, and the link may have
    been replaced since. The page of a working link names it (``preview``)."""
    rows = session.execute(
        select(CommunityJoinRequest, Community)
        .join(Community, Community.id == CommunityJoinRequest.community_id)
        .where(CommunityJoinRequest.user_id == actor.user_id)
        .order_by(CommunityJoinRequest.created_at.desc(), CommunityJoinRequest.id.desc())
        .limit(100)
    ).all()
    return {
        "items": [
            {"id": str(r.id), "status": r.status, "created_at": S.iso(r.created_at), "community": S.community_label(c) if r.status == "APPROVED" else None}
            for r, c in rows
        ]
    }


def of_community(session: Session, actor: Actor, slug: str, *, status: str, after: str | None, limit: int) -> dict[str, Any]:
    access = policy.load_readable(session, actor, slug=slug)
    policy.require_moderate(actor, access)
    query = select(CommunityJoinRequest).where(CommunityJoinRequest.community_id == access.community.id, CommunityJoinRequest.status == status)
    position = S.time_cursor(after, "join-requests")
    if position is not None:
        query = query.where(tuple_(CommunityJoinRequest.created_at, CommunityJoinRequest.id) > position)
    found = session.scalars(query.order_by(CommunityJoinRequest.created_at, CommunityJoinRequest.id).limit(limit + 1)).all()
    page = found[:limit]
    cursor = S.encode_cursor("join-requests", page[-1].created_at, page[-1].id) if len(found) > limit else None
    return {"items": S.join_requests(session, page), "next_cursor": cursor}


def decide(session: Session, actor: Actor, request_id: uuid.UUID, body: S.JoinDecisionIn) -> dict[str, Any]:
    community_id = session.scalar(select(CommunityJoinRequest.community_id).where(CommunityJoinRequest.id == request_id))
    if community_id is None:
        raise ApiError("NOT_FOUND")
    access = policy.load_readable(session, actor, community_id=community_id, lock="update", lock_member=True)
    policy.require_moderate(actor, access)
    policy.require_open_for_writes(access.community)
    moderation.require_reason(body.decision, body.reason_code)
    note = S.optional_text(body.note, "note", 500)
    row = _locked(session, request_id)
    approved = body.decision == "APPROVE_JOIN"
    if approved:
        if not is_verified_member(session, row.user_id):
            raise ApiError("INVITATION_NOT_ALLOWED")
        membership.ensure_room(session, access.community)
        membership.admit(session, access.community, row.user_id, allow_removed=True)
    row.status, row.decided_by, row.decided_at = ("APPROVED" if approved else "REJECTED"), actor.user_id, now()
    session.flush()
    if approved:
        membership.close_other_ways_in(session, access.community.id, row.user_id, invitation="ACCEPTED", request="APPROVED")
    moderation.record_action(
        session, actor, access, target_kind="JOIN_REQUEST", join_request_id=row.id, decision=body.decision, previous="PENDING", new=row.status,
        reason_code=body.reason_code, note=note,
    )
    payload: dict[str, Any] = {"user_id": str(row.user_id), "outcome": row.status}
    if approved:
        payload["slug"] = access.community.slug
    events.emit(session, "community.join_request_decided", row.id, payload, aggregate_type="community_join_request")
    return S.join_requests(session, [row])[0]
