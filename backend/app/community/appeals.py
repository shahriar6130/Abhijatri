"""The Community's part of the one appeal flow (Community-Backend 7.11; Decisions CD-3).

``app.admin.cases`` runs appeals for every module. This file answers its three questions about a community decision:
may this person appeal it, what was it about, and how is it undone. Rejecting, hiding and deleting can be appealed,
by the author, for 30 days; staff other than the person who decided judge the appeal.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.auth.sessions import Principal
from app.community import moderation, policy
from app.community import schemas as S
from app.community.models import Community, CommunityModerationAction, CommunityPost, CommunityReply
from app.community.policy import Access
from app.community.schemas import STATUS_OF_DECISION, Content
from app.config import get_settings
from app.errors import ApiError
from app.models import ModerationTask, OutboxEvent
from app.services import appeal_deadline

APPEALABLE = tuple(STATUS_OF_DECISION)  # REJECT, HIDE, DELETE


def _subject(session: Session, action: CommunityModerationAction) -> Content | None:
    if action.post_id is not None:
        return session.get(CommunityPost, action.post_id)
    return session.get(CommunityReply, action.reply_id) if action.reply_id is not None else None


def about(session: Session, user_id: uuid.UUID, action: CommunityModerationAction) -> dict[str, Any]:
    """What a decision was about, for the author it was made against (#208): the post, the community, and why.

    Read when it is shown, never stored: a title that was erased or changed is gone from here too. Somebody else's
    title (the post a reply was under) and a private community's name are given only while the member can open them.
    """
    item, community = _subject(session, action), session.get(Community, action.community_id)
    post = session.get(CommunityPost, item.post_id) if isinstance(item, CommunityReply) else item
    row = policy.membership_row(session, action.community_id, user_id)
    inside = community is not None and (community.kind != "PRIVATE" or (row is not None and row.status in policy.PRESENT))
    titled = post is not None and post.body is not None and (post.author_user_id == user_id or (inside and post.status == "PUBLISHED"))
    return {
        "subject": {
            "kind": action.target_kind, "post_id": str(post.id) if post else None, "post_title": post.title if post and titled else None,
            "community": S.community_label(community) if community and inside else None,
        },
        "decision": action.decision, "reason": S.reason_label(action.decision, action.reason_code), "note": action.note,
    }


def notices(session: Session, user_id: uuid.UUID, event_ids: list[uuid.UUID]) -> dict[uuid.UUID, dict[str, Any]]:
    """``about`` for the "content decided" events behind a page of this member's notifications."""
    if not event_ids or not policy.enabled():
        return {}
    rows = session.execute(
        select(OutboxEvent.id, CommunityModerationAction)
        .join(CommunityModerationAction, CommunityModerationAction.id == OutboxEvent.aggregate_id)
        .where(OutboxEvent.id.in_(event_ids), OutboxEvent.topic == "community.content_decided")
    )
    return {event_id: about(session, user_id, action) for event_id, action in rows.all()}


def appealable(session: Session, user_id: uuid.UUID) -> list[dict[str, Any]]:
    """Standing decisions on this member's content: only the newest one per item, and only while it still holds."""
    mine_posts = select(CommunityPost.id).where(CommunityPost.author_user_id == user_id, CommunityPost.status.in_(STATUS_OF_DECISION.values()))
    mine_replies = select(CommunityReply.id).where(CommunityReply.author_user_id == user_id, CommunityReply.status.in_(STATUS_OF_DECISION.values()))
    actions = session.scalars(
        select(CommunityModerationAction)
        .where(or_(CommunityModerationAction.post_id.in_(mine_posts), CommunityModerationAction.reply_id.in_(mine_replies)))
        .order_by(CommunityModerationAction.created_at.desc(), CommunityModerationAction.id)
    )
    items, seen = [], set()
    for action in actions:
        subject = action.post_id or action.reply_id
        if subject in seen:
            continue
        seen.add(subject)
        item = _subject(session, action)
        if item is None or item.status != action.new_state or action.decision not in APPEALABLE or item.body is None:
            continue
        items.append({
            "target_type": "community_action", "target_id": str(action.id), "label": f"community {action.target_kind.lower()} {item.status.lower()}",
            "decided_at": action.created_at, "deadline": appeal_deadline(action.created_at, get_settings().community_appeal_days),
            **about(session, user_id, action),
        })
    return items


def target(session: Session, user_id: uuid.UUID, action_id: uuid.UUID) -> tuple[datetime, uuid.UUID | None]:
    """(decision time, who decided) when this person may appeal it. The item is locked, so the retention job cannot
    erase its text while the appeal is being filed."""
    action = session.get(CommunityModerationAction, action_id)
    subject_id = (action.post_id or action.reply_id) if action is not None else None
    if action is None or subject_id is None or action.decision not in APPEALABLE:
        raise ApiError("NOT_FOUND")
    item = moderation.lock_content(session, action.target_kind, subject_id)
    if item.author_user_id != user_id:
        raise ApiError("NOT_FOUND")
    if item.status != action.new_state or item.body is None or latest(session, action) != action.id:
        raise ApiError("TRANSITION_NOT_ALLOWED")  # a later decision replaced it, or the text is gone
    return action.created_at, action.actor_user_id


def latest(session: Session, action: CommunityModerationAction) -> uuid.UUID | None:
    column = CommunityModerationAction.post_id if action.post_id is not None else CommunityModerationAction.reply_id
    return session.scalar(
        select(CommunityModerationAction.id)
        .where(column == (action.post_id or action.reply_id))
        .order_by(CommunityModerationAction.created_at.desc(), CommunityModerationAction.id)
        .limit(1)
    )


def overturn(session: Session, principal: Principal, action_id: uuid.UUID, request_id: str | None) -> None:
    """Publish the content again through a recorded staff decision. Does nothing when the author withdrew it or
    someone decided it again after the appeal was filed."""
    original = session.get(CommunityModerationAction, action_id)
    subject_id = (original.post_id or original.reply_id) if original is not None else None
    if original is None or subject_id is None:
        return
    community = policy.lock_community(session, original.community_id, "share")
    found = moderation.find_content(session, original.target_kind, subject_id)
    if community is None or found is None:
        return
    author_id = found[1]
    rows = policy.lock_memberships(session, community.id, [author_id]) if author_id else {}
    item = moderation.lock_content(session, original.target_kind, subject_id)
    if item.status != original.new_state or item.body is None or latest(session, original) != original.id:
        return
    decision = "PUBLISH" if item.status == "REJECTED" else "RESTORE"
    moderation.apply(
        session, policy.actor_for(session, principal), Access(community, None, True), item, decision=decision,
        new_status=moderation.OVERTURNS[(item.status, decision)], reason_code="appeal-overturned", note=None,
        author_row=rows.get(author_id) if author_id else None, request_id=request_id,
    )


def summary(session: Session, action_id: uuid.UUID) -> dict[str, Any] | None:
    """What the appeal is about, for the staff queue."""
    action = session.get(CommunityModerationAction, action_id)
    item = _subject(session, action) if action is not None else None
    if action is None or item is None:
        return None
    community = session.get(Community, action.community_id)
    return {
        "target_kind": action.target_kind, "id": str(item.id), "status": item.status, "title": item.title if isinstance(item, CommunityPost) else None,
        "body": item.body, "decision": action.decision, "reason_code": action.reason_code, "decided_by": action.actor_authority,
        "community": S.community_label(community) if community else None,
    }


def task_summary(session: Session, task: ModerationTask) -> dict[str, Any] | None:
    """A community task in the general staff queue. The full item and its decisions are on ``/admin/community/queue``."""
    item: Content | None = session.get(CommunityPost, task.subject_id) or session.get(CommunityReply, task.subject_id)
    if item is None:
        return None
    post = item if isinstance(item, CommunityPost) else None
    return {
        "kind": task.task_type, "target_kind": "POST" if post else "REPLY", "id": str(item.id), "status": item.status, "version": item.version,
        "title": post.title if post else None, "body": item.body, "created_at": item.created_at.isoformat(),
    }
