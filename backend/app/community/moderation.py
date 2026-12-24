"""Moderation decisions and queues (Community-Backend 5.4.1, 5.4.2, 5.5, 7.5, 7.6).

One decision is one transaction: lock the community, the memberships, then the content; check who is asking, the
version and the transition; write the state, a ``community_moderation_actions`` row and an audit event; settle the
reports and the staff task. Staff lock the content before their task (``tasks.require_lease``), the same order a
community moderator uses, so the two can never wait for each other.

Two authorities decide: people with a community role (no lease, the version check is enough) and staff on
``/admin`` (with a lease). Serious reports (privacy, harassment, safety misinformation) always reach staff: a
community decision takes effect at once but leaves them, and their staff task, open. Content that staff hid comes
back only through staff.
"""

import re
import uuid
from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import (
    ColumnElement,
    and_,
    case,
    func,
    literal,
    or_,
    select,
    tuple_,
    union_all,
    update,
)
from sqlalchemy.orm import Session

from app import reasons
from app.admin import audit, tasks
from app.community import media, policy
from app.community import schemas as S
from app.community.models import (
    Community,
    CommunityJoinRequest,
    CommunityMembership,
    CommunityModerationAction,
    CommunityPost,
    CommunityReply,
    CommunityReport,
)
from app.community.policy import Access, Actor, invalid
from app.community.schemas import Content
from app.errors import ApiError
from app.models import ModerationTask
from app.notify import events
from app.tours.policy import now

CONTENT_TASK, REPORT_TASK = "community_content", "community_report"
TASK_TYPES = (CONTENT_TASK, REPORT_TASK)
# Hide the content at once, and always end with a staff decision.
SERIOUS = ("privacy", "harassment", "safety_misinformation")
MUTE_MAX_DAYS = 90

GROUP = {
    "PUBLISH": "publish", "REJECT": "reject", "HIDE": "hide", "RESTORE": "restore", "DELETE": "community_delete",
    "MUTE": "community_mute", "UNMUTE": "community_unmute", "REMOVE_MEMBER": "community_remove_member",
    "APPROVE_JOIN": "community_approve_join", "REJECT_JOIN": "community_reject_join", "ARCHIVE": "community_archive",
}
MEMBER_DECISIONS = ("MUTE", "UNMUTE", "REMOVE_MEMBER")

TRANSITIONS = {
    ("PENDING", "PUBLISH"): "PUBLISHED",
    ("PENDING", "REJECT"): "REJECTED",
    ("PUBLISHED", "HIDE"): "HIDDEN",
    ("PUBLISHED", "DELETE"): "DELETED",
    ("HIDDEN", "RESTORE"): "PUBLISHED",
    ("HIDDEN", "DELETE"): "DELETED",
}
# With an open report, a decision may also confirm what is already so. Without this a report could never be
# dismissed on content that stays up, nor closed on content that is already gone.
CONFIRMATIONS = {("PUBLISHED", "RESTORE"), ("HIDDEN", "HIDE")}
STAFF_CONFIRMATIONS = CONFIRMATIONS | {("WITHDRAWN", "DELETE"), ("DELETED", "DELETE")}
# Only an overturned appeal takes content out of a final state.
OVERTURNS = {("REJECTED", "PUBLISH"): "PUBLISHED", ("HIDDEN", "RESTORE"): "PUBLISHED", ("DELETED", "RESTORE"): "PUBLISHED"}

_BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_PHONE = re.compile(r"(?<!\d)(?:(?:\+?88[\s-]?)?0|\+?880[\s-]?)1[3-9](?:[\s-]?\d){8}(?!\d)")


def has_phone_number(text: str) -> bool:
    """A Bangladesh mobile number in Latin or Bangla digits, with or without +880, spaces or dashes (D-14)."""
    return _PHONE.search(text.translate(_BANGLA_DIGITS)) is not None


# ---------------------------------------------------------------- shared steps


def require_reason(decision: str, code: str) -> None:
    if not reasons.is_valid(GROUP[decision], code):
        raise invalid("reason_code")


def reason_codes() -> dict[str, list[dict[str, str]]]:
    """Every group the moderation screens need, so members do not need the staff reason route."""
    return {decision.lower(): [{"code": r.code, "bn": r.bn, "en": r.en} for r in reasons.GROUPS[group][1]] for decision, group in GROUP.items()}


def record_action(
    session: Session,
    actor: Actor,
    access: Access,
    *,
    target_kind: str,
    decision: str,
    previous: str,
    new: str,
    reason_code: str,
    note: str | None = None,
    post_id: uuid.UUID | None = None,
    reply_id: uuid.UUID | None = None,
    member_user_id: uuid.UUID | None = None,
    join_request_id: uuid.UUID | None = None,
    report_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
    request_id: str | None = None,
) -> CommunityModerationAction:
    """The append-only decision row and its audit event, always together (AC 10)."""
    authority = "PLATFORM_ROLE" if access.via_staff else "COMMUNITY_ROLE"
    action = CommunityModerationAction(
        community_id=access.community.id, target_kind=target_kind, post_id=post_id, reply_id=reply_id, member_user_id=member_user_id,
        join_request_id=join_request_id, actor_user_id=actor.user_id, actor_authority=authority, decision=decision, previous_state=previous,
        new_state=new, reason_code=reason_code, note=note, report_id=report_id, task_id=task_id, request_id=request_id, created_at=now(),
    )
    session.add(action)
    session.flush()
    audit.record(
        session, actor=actor.principal, action="community.decision", target_type=f"community_{target_kind.lower()}",
        target_id=post_id or reply_id or member_user_id or join_request_id or access.community.id, reason=reason_code, request_id=request_id,
        metadata={
            "action_id": str(action.id), "community_id": str(access.community.id), "decision": decision, "authority": authority,
            "from": previous, "to": new,
        },
    )
    return action


def queue_task(session: Session, task_type: str, subject_id: uuid.UUID, priority: int) -> None:
    """One open staff task per item. A later, more serious reason moves the waiting task up."""
    tasks.ensure_task(session, task_type, subject_id, priority=priority)
    session.execute(
        update(ModerationTask)
        .where(ModerationTask.task_type == task_type, ModerationTask.subject_id == subject_id, ModerationTask.status == "open", ModerationTask.priority < priority)
        .values(priority=priority)
    )


# ---------------------------------------------------------------- content decisions


def _target_column(target_kind: str) -> Any:
    return CommunityReport.post_id if target_kind == "POST" else CommunityReport.reply_id


def _kind(item: Content) -> str:
    return "POST" if isinstance(item, CommunityPost) else "REPLY"


def open_reports(session: Session, item: Content, *, lock: bool = False) -> list[CommunityReport]:
    query = select(CommunityReport).where(_target_column(_kind(item)) == item.id, CommunityReport.status == "OPEN").order_by(CommunityReport.created_at, CommunityReport.id)
    return list(session.scalars(query.with_for_update() if lock else query))


def find_content(session: Session, target_kind: str, target_id: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID | None] | None:
    """(community, author) of a post or reply, read before any lock so locks can be taken in order."""
    if target_kind == "POST":
        row = session.execute(select(CommunityPost.community_id, CommunityPost.author_user_id).where(CommunityPost.id == target_id)).first()
    else:
        row = session.execute(
            select(CommunityPost.community_id, CommunityReply.author_user_id)
            .join(CommunityPost, CommunityPost.id == CommunityReply.post_id)
            .where(CommunityReply.id == target_id)
        ).first()
    return (row[0], row[1]) if row is not None else None


def lock_content(session: Session, target_kind: str, target_id: uuid.UUID) -> Content:
    model: Any = CommunityPost if target_kind == "POST" else CommunityReply
    item: Content | None = session.scalar(select(model).where(model.id == target_id).with_for_update().execution_options(populate_existing=True))
    if item is None:
        raise ApiError("NOT_FOUND")
    return item


def hidden_by_staff(session: Session, item: Content) -> bool:
    """The last time this was hidden or restored by a decision, staff hid it."""
    column = CommunityModerationAction.post_id if isinstance(item, CommunityPost) else CommunityModerationAction.reply_id
    last = session.execute(
        select(CommunityModerationAction.decision, CommunityModerationAction.actor_authority)
        .where(column == item.id, CommunityModerationAction.decision.in_(("HIDE", "RESTORE")))
        .order_by(CommunityModerationAction.created_at.desc(), CommunityModerationAction.id)
        .limit(1)
    ).first()
    return last is not None and last.decision == "HIDE" and last.actor_authority == "PLATFORM_ROLE"


def allowed_decisions(status: str, *, reported: bool, staff: bool) -> list[str]:
    options = [decision for (state, decision) in TRANSITIONS if state == status]
    if reported:
        options += [decision for (state, decision) in sorted(STAFF_CONFIRMATIONS if staff else CONFIRMATIONS) if state == status]
    return options


def decide_content(
    session: Session, actor: Actor, *, target_kind: str, target_id: uuid.UUID, body: S.DecisionIn | S.StaffDecisionIn, slug: str | None, request_id: str | None
) -> dict[str, Any]:
    """Decide a post or a reply. ``slug`` is the community on member routes and None on ``/admin``."""
    via_staff = slug is None
    found = find_content(session, target_kind, target_id)
    if via_staff:
        community = policy.lock_community(session, found[0], "share") if found else None
        if community is None:
            raise ApiError("NOT_FOUND")
        access = Access(community, None, True)
    else:
        access = policy.load_readable(session, actor, slug=slug, lock="share")
        if found is None or found[0] != access.community.id:
            raise ApiError("NOT_FOUND")  # an id from another community is unknown here (AC 4)
    author_id = found[1] if found else None
    people = [user_id for user_id in (author_id, None if via_staff else actor.user_id) if user_id is not None]
    rows = policy.lock_memberships(session, access.community.id, people)
    if not via_staff:
        row = rows.get(actor.user_id)
        if row is not None:
            policy.clear_expired_mute(session, row)
        access = Access(access.community, row)
    policy.require_moderate(actor, access)
    if not via_staff:
        policy.require_open_for_writes(access.community)
    item = lock_content(session, target_kind, target_id)
    if item.author_user_id == actor.user_id:
        raise ApiError("SELF_MODERATION_FORBIDDEN")
    task = None
    if isinstance(body, S.StaffDecisionIn):
        if body.task_id is None or body.lease_token is None:
            raise invalid("task_id" if body.task_id is None else "lease_token", "REQUIRED")
        task = tasks.require_lease(session, actor.principal, body.task_id, body.lease_token, item.id)
        if task.task_type not in TASK_TYPES:
            raise ApiError("NOT_FOUND")
    policy.check_version(item.version, body.expected_version)
    if body.decision not in GROUP or body.decision in MEMBER_DECISIONS or body.decision == "ARCHIVE":
        raise invalid("decision")
    if body.muted_until is not None:
        raise invalid("muted_until")
    reports = open_reports(session, item, lock=True)
    if not via_staff:
        reports = [r for r in reports if r.community_decided_at is None]
    step = (item.status, body.decision)
    confirming = bool(reports) and step in (STAFF_CONFIRMATIONS if via_staff else CONFIRMATIONS)
    if step not in TRANSITIONS and not confirming:
        raise ApiError("INVALID_TRANSITION")
    if not via_staff and item.status == "HIDDEN" and body.decision == "RESTORE" and hidden_by_staff(session, item):
        raise ApiError("FORBIDDEN")
    require_reason(body.decision, body.reason_code)
    if body.report_id is not None and session.scalar(select(CommunityReport.id).where(CommunityReport.id == body.report_id, _target_column(target_kind) == item.id)) is None:
        raise invalid("report_id")
    apply(
        session, actor, access, item, decision=body.decision, new_status=TRANSITIONS.get(step, item.status), reason_code=body.reason_code,
        note=S.optional_text(body.note, "note", 500), author_row=rows.get(author_id) if author_id else None, report_id=body.report_id,
        task_id=task.id if task else None, request_id=request_id,
    )
    settle_reports(session, actor, reports, upheld=body.decision not in ("PUBLISH", "RESTORE"), final=via_staff)
    if task is not None:
        tasks.complete(task)
        session.flush()
    tasks.cancel_open_tasks(session, item.id, task_type=CONTENT_TASK)
    if not open_reports(session, item):
        tasks.cancel_open_tasks(session, item.id, task_type=REPORT_TASK)
    session.flush()
    return item_view(session, actor, access, item)


def apply(
    session: Session, actor: Actor, access: Access, item: Content, *, decision: str, new_status: str, reason_code: str, note: str | None,
    author_row: CommunityMembership | None, report_id: uuid.UUID | None = None, task_id: uuid.UUID | None = None, request_id: str | None = None,
) -> CommunityModerationAction:
    """Write one content decision. The rows are locked and every check has passed."""
    moment, previous = now(), item.status
    tell_author = new_status != previous and decision != "RESTORE" or item.hidden_by_report and decision == "HIDE"
    item.status, item.hidden_by_report, item.decided_at = new_status, False, moment
    item.version += 1
    if new_status == "PUBLISHED" and item.published_at is None:
        item.published_at = moment
        if isinstance(item, CommunityPost) and author_row is not None:
            author_row.published_posts += 1
    if isinstance(item, CommunityPost) and decision in ("PUBLISH", "REJECT"):
        media.apply_decision(session, item.id, approve=decision == "PUBLISH", actor_id=actor.user_id)
    session.flush()
    is_post = isinstance(item, CommunityPost)
    action = record_action(
        session, actor, access, target_kind=_kind(item), post_id=item.id if is_post else None, reply_id=None if is_post else item.id, decision=decision,
        previous=previous, new=new_status, reason_code=reason_code, note=note, report_id=report_id, task_id=task_id, request_id=request_id,
    )
    if tell_author and item.author_user_id is not None:
        post_id = item.id if isinstance(item, CommunityPost) else item.post_id
        label = S.reason_label(decision, reason_code) if new_status != "PUBLISHED" else None
        events.emit(
            session, "community.content_decided", action.id,
            {
                "user_id": str(item.author_user_id), "post_id": str(post_id), "outcome": new_status,
                # #208: the notice says why, in the reader's language. Never the title (CD-4).
                "reason_bn": label["bn"] if label else "", "reason_en": label["en"] if label else "",
            },
            aggregate_type="community_moderation_action",
        )
    return action


def settle_reports(session: Session, actor: Actor, reports: Sequence[CommunityReport], *, upheld: bool, final: bool) -> None:
    """Staff decisions close every report. A community decision closes the ordinary ones; the serious ones leave
    its queue but stay open for staff."""
    moment = now()
    for report in reports:
        if not final and report.reason in SERIOUS:
            report.community_decided_at = moment
            continue
        report.status, report.resolved_by, report.resolved_at = ("ACTIONED" if upheld else "DISMISSED"), actor.user_id, moment
    session.flush()


# ---------------------------------------------------------------- member decisions


def decide_member(
    session: Session, actor: Actor, *, member_id: uuid.UUID, body: S.DecisionIn | S.StaffDecisionIn, slug: str | None, request_id: str | None
) -> dict[str, Any]:
    via_staff = slug is None
    if isinstance(body, S.StaffDecisionIn):
        if body.community_id is None:
            raise invalid("community_id", "REQUIRED")
        community = policy.lock_community(session, body.community_id, "share")
        if community is None:
            raise ApiError("NOT_FOUND")
        access = Access(community, None, True)
    else:
        access = policy.load_readable(session, actor, slug=slug, lock="share")
    rows = policy.lock_memberships(session, access.community.id, [member_id] if via_staff else [member_id, actor.user_id])
    for row in rows.values():
        policy.clear_expired_mute(session, row)
    if not via_staff:
        access = Access(access.community, rows.get(actor.user_id))
    policy.require_moderate(actor, access)
    if not via_staff:
        policy.require_open_for_writes(access.community)
    target = rows.get(member_id)
    if target is None or target.status not in policy.PRESENT:
        raise ApiError("NOT_FOUND")
    if member_id == actor.user_id:
        raise ApiError("SELF_MODERATION_FORBIDDEN")
    if not via_staff and target.role != "MEMBER" and (access.membership is None or access.membership.role != "OWNER"):
        raise ApiError("FORBIDDEN")  # only the owner (or staff) acts on another moderator
    policy.check_version(target.version, body.expected_version)
    if body.decision not in MEMBER_DECISIONS:
        raise invalid("decision")
    if body.decision == "UNMUTE" and target.status != "MUTED":
        raise ApiError("INVALID_TRANSITION")
    require_reason(body.decision, body.reason_code)
    note, previous = S.optional_text(body.note, "note", 500), target.status
    until = _mute_end(body.muted_until) if body.decision == "MUTE" else None
    if body.decision != "MUTE" and body.muted_until is not None:
        raise invalid("muted_until")
    if body.decision == "MUTE":
        target.status, target.muted_until = "MUTED", until
    elif body.decision == "UNMUTE":
        target.status, target.muted_until = "ACTIVE", None
    else:
        target.status, target.role, target.role_since, target.muted_until, target.left_at = "REMOVED", "MEMBER", None, None, now()
    target.version += 1
    session.flush()
    action = record_action(
        session, actor, access, target_kind="MEMBERSHIP", member_user_id=member_id, decision=body.decision, previous=previous, new=target.status,
        reason_code=body.reason_code, note=note, request_id=request_id,
    )
    if body.decision == "REMOVE_MEMBER":
        events.emit(session, "community.removed", action.id, {"user_id": str(member_id)}, aggregate_type="community_moderation_action")
    return {
        "target_kind": "MEMBERSHIP", "id": str(member_id), "community": S.community_label(access.community), "reason": None, "reports": [],
        "content": S.members(session, [target], for_moderator=True)[0], "version": target.version,
    }


def _mute_end(until: datetime | None) -> datetime:
    if until is None:
        raise invalid("muted_until", "REQUIRED")
    if until <= now():
        raise invalid("muted_until")
    if until > now() + timedelta(days=MUTE_MAX_DAYS):
        raise invalid("muted_until", "TOO_LARGE")
    return until


# ---------------------------------------------------------------- queues


def _undecided(target_kind: str, item_id: Any) -> ColumnElement[bool]:
    """Reports the community still has to look at (a serious one it already decided is now with staff)."""
    return (
        select(CommunityReport.id)
        .where(_target_column(target_kind) == item_id, CommunityReport.status == "OPEN", CommunityReport.community_decided_at.is_(None))
        .exists()
    )


def _waiting(community_id: uuid.UUID) -> Any:
    """Posts and replies of one community that need a decision, as (kind, id, created_at, reason)."""
    parts = []
    for kind, model in (("POST", CommunityPost), ("REPLY", CommunityReply)):
        table: Any = model
        reported = and_(table.status == "PUBLISHED", _undecided(kind, table.id))
        auto_hidden = and_(table.status == "HIDDEN", table.hidden_by_report)
        reason = case((table.status == "PENDING", "PRE_MODERATION"), (table.status == "HIDDEN", "AUTO_HIDDEN"), else_="REPORTED")
        query = select(literal(kind).label("kind"), table.id.label("id"), table.created_at.label("created_at"), reason.label("reason"))
        if kind == "REPLY":
            query = query.join(CommunityPost, CommunityPost.id == CommunityReply.post_id).where(CommunityPost.community_id == community_id)
        else:
            query = query.where(CommunityPost.community_id == community_id)
        parts.append(query.where(or_(table.status == "PENDING", auto_hidden, reported)))
    return union_all(*parts).subquery()


def pending_counts(session: Session, community_id: uuid.UUID) -> dict[str, int]:
    requests = select(func.count()).select_from(CommunityJoinRequest).where(CommunityJoinRequest.community_id == community_id, CommunityJoinRequest.status == "PENDING")
    return {
        "queue": session.scalar(select(func.count()).select_from(_waiting(community_id))) or 0,
        "join_requests": session.scalar(requests) or 0,
    }


def queue(session: Session, actor: Actor, slug: str, *, reason: str | None, after: str | None, limit: int) -> dict[str, Any]:
    access = policy.load_readable(session, actor, slug=slug)
    policy.require_moderate(actor, access)
    waiting = _waiting(access.community.id)
    query = select(waiting.c.kind, waiting.c.id, waiting.c.created_at, waiting.c.reason)
    if reason is not None:
        query = query.where(waiting.c.reason == reason)
    position = S.time_cursor(after, "queue")
    if position is not None:
        query = query.where(tuple_(waiting.c.created_at, waiting.c.id) > position)
    found = session.execute(query.order_by(waiting.c.created_at, waiting.c.id).limit(limit + 1)).all()
    page = found[:limit]
    return {
        "items": queue_items(session, actor, {access.community.id: access}, [(row.kind, row.id, row.reason) for row in page]),
        "next_cursor": S.encode_cursor("queue", page[-1].created_at, page[-1].id) if len(found) > limit else None,
        "reason_codes": reason_codes(),
    }


def queue_items(
    session: Session, actor: Actor, access: dict[uuid.UUID, Access], refs: Sequence[tuple[str, uuid.UUID, str]], *, staff: bool = False
) -> list[dict[str, Any]]:
    """QueueItem objects in the order given. Reporters are named to staff only, to protect them in small groups."""
    post_ids = {item_id for kind, item_id, _ in refs if kind == "POST"}
    reply_ids = {item_id for kind, item_id, _ in refs if kind == "REPLY"}
    replies = {r.id: r for r in session.scalars(select(CommunityReply).where(CommunityReply.id.in_(reply_ids)))} if reply_ids else {}
    wanted = post_ids | {r.post_id for r in replies.values()}
    posts = {p.id: p for p in session.scalars(select(CommunityPost).where(CommunityPost.id.in_(wanted)))} if wanted else {}
    post_views = {view["id"]: view for view in S.posts(session, actor, [posts[i] for i in post_ids], access, full=True)}
    reply_views = {view["id"]: view for view in S.replies(session, actor, list(replies.values()), access, posts)}
    reports = _reports_for(session, post_ids, reply_ids, staff=staff)
    out = []
    for kind, item_id, reason in refs:
        item: Content = posts[item_id] if kind == "POST" else replies[item_id]
        community = access[posts[item_id if kind == "POST" else replies[item_id].post_id].community_id].community
        filed = reports.get(item_id, [])
        text = f"{item.title}\n{item.body or ''}" if isinstance(item, CommunityPost) else item.body or ""
        out.append({
            "target_kind": kind,
            "id": str(item_id),
            "community": S.community_label(community),
            "reason": reason,
            "reports": filed,
            "content": post_views[str(item_id)] if kind == "POST" else reply_views[str(item_id)],
            "version": item.version,
            "flags": ["PHONE_NUMBER"] if has_phone_number(text) else [],
            "decisions": [] if item.author_user_id == actor.user_id else allowed_decisions(item.status, reported=bool(filed), staff=staff),
        })
    return out


def _reports_for(session: Session, post_ids: set[uuid.UUID], reply_ids: set[uuid.UUID], *, staff: bool) -> dict[uuid.UUID, list[dict[str, Any]]]:
    if not post_ids and not reply_ids:
        return {}
    query = select(CommunityReport).where(or_(CommunityReport.post_id.in_(post_ids), CommunityReport.reply_id.in_(reply_ids)), CommunityReport.status == "OPEN")
    if not staff:
        query = query.where(CommunityReport.community_decided_at.is_(None))
    rows = session.scalars(query.order_by(CommunityReport.created_at, CommunityReport.id)).all()
    people = S.load_people(session, [r.reporter_user_id for r in rows]) if staff else None
    grouped: dict[uuid.UUID, list[dict[str, Any]]] = {}
    for report in rows:
        view: dict[str, Any] = {"id": str(report.id), "reason": report.reason, "details": report.details, "created_at": S.iso(report.created_at)}
        if people is not None:
            view["reporter"] = {"user_id": str(report.reporter_user_id), "display_name": people.name(report.reporter_user_id)}
            view["community_decided_at"] = S.iso(report.community_decided_at)
        grouped.setdefault(report.post_id or report.reply_id, []).append(view)  # type: ignore[arg-type]
    return grouped


def item_view(session: Session, actor: Actor, access: Access, item: Content) -> dict[str, Any]:
    """The item after a decision. ``reason`` is null once nothing about it is waiting."""
    session.refresh(item)
    if item.status == "PENDING":
        reason = "PRE_MODERATION"
    elif item.status == "HIDDEN" and item.hidden_by_report:
        reason = "AUTO_HIDDEN"
    else:
        reason = None
    return queue_items(session, actor, {access.community.id: access}, [(_kind(item), item.id, reason or "")], staff=access.via_staff)[0] | {"reason": reason}


def staff_queue(session: Session, actor: Actor, *, reason: str | None, after: str | None, limit: int) -> dict[str, Any]:
    """Open community tasks, most serious first, then oldest. A moderator does not see tasks escalated past them."""
    urgency = -ModerationTask.priority
    query = select(ModerationTask).where(ModerationTask.status == "open", ModerationTask.task_type.in_(TASK_TYPES))
    if actor.staff_role != "superadmin":
        query = query.where(ModerationTask.required_role == "moderator")
    if reason == "PRE_MODERATION":
        query = query.where(ModerationTask.task_type == CONTENT_TASK)
    elif reason is not None:
        hidden = or_(
            select(CommunityPost.id).where(CommunityPost.id == ModerationTask.subject_id, CommunityPost.status == "HIDDEN", CommunityPost.hidden_by_report).exists(),
            select(CommunityReply.id).where(CommunityReply.id == ModerationTask.subject_id, CommunityReply.status == "HIDDEN", CommunityReply.hidden_by_report).exists(),
        )
        query = query.where(ModerationTask.task_type == REPORT_TASK, hidden if reason == "AUTO_HIDDEN" else ~hidden)
    if after is not None:
        rank, created, identifier = S.decode_cursor(after, "staff-queue", 3)
        query = query.where(tuple_(urgency, ModerationTask.created_at, ModerationTask.id) > (S.cursor_number(rank), S.cursor_time(created), S.cursor_id(identifier)))
    found = session.scalars(query.order_by(urgency, ModerationTask.created_at, ModerationTask.id).limit(limit + 1)).all()
    page = found[:limit]
    views = describe_tasks(session, actor, page)
    return {
        "items": [views[task.id] for task in page],
        "next_cursor": S.encode_cursor("staff-queue", -page[-1].priority, page[-1].created_at, page[-1].id) if len(found) > limit else None,
        "reason_codes": reason_codes(),
    }


def describe_tasks(session: Session, actor: Actor, page: Sequence[ModerationTask]) -> dict[uuid.UUID, dict[str, Any]]:
    """Each task with the item it is about and its lease, keyed by task id."""
    subjects = [task.subject_id for task in page]
    posts = {row.id: row for row in session.execute(select(CommunityPost.id, CommunityPost.community_id, CommunityPost.status, CommunityPost.hidden_by_report).where(CommunityPost.id.in_(subjects)))}
    replies = {
        row.id: row
        for row in session.execute(
            select(CommunityReply.id, CommunityPost.community_id, CommunityReply.status, CommunityReply.hidden_by_report)
            .join(CommunityPost, CommunityPost.id == CommunityReply.post_id)
            .where(CommunityReply.id.in_(subjects))
        )
    }
    community_ids = {row.community_id for row in (*posts.values(), *replies.values())}
    access = {c.id: Access(c, None, True) for c in session.scalars(select(Community).where(Community.id.in_(community_ids)))}
    refs = []
    for task in page:
        row = posts.get(task.subject_id) or replies[task.subject_id]
        auto = row.status == "HIDDEN" and row.hidden_by_report
        reason = "PRE_MODERATION" if task.task_type == CONTENT_TASK else "AUTO_HIDDEN" if auto else "REPORTED"
        refs.append(("POST" if task.subject_id in posts else "REPLY", task.subject_id, reason))
    moment = now()
    views = {}
    for task, view in zip(page, queue_items(session, actor, access, refs, staff=True), strict=True):
        live = task.lease_expires_at is not None and task.lease_expires_at > moment
        mine = live and task.claimed_by == actor.user_id
        views[task.id] = view | {
            "task": {
                "id": str(task.id), "task_type": task.task_type, "priority": task.priority, "claimed_by_me": mine, "lease_active": live,
                "lease_expires_at": S.iso(task.lease_expires_at) if live else None, "lease_token": str(task.lease_token) if mine else None,
            }
        }
    return views

