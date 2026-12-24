"""Chat photos, short videos and polls (VUI 14.1.4 and 14.3, TM-F28).

Media follows the review media pipeline (``app.media``), with chat limits:

1. ``create_upload``: a member of a writable chat asks to send one file (JPEG, PNG, WebP up to 10 MB; MP4 up to
   50 MB and 60 s). Quotas: 30 uploads per member per day, 500 files per tour. The browser uploads to a signed
   quarantine URL.
2. ``complete_upload``: the server downloads the file, re-encodes images as WebP at 1080 px plus a 320 px preview
   (EXIF and GPS dropped), checks videos are H.264/AAC MP4 of at most 60 s and strips their metadata boxes, stores
   the copies, deletes the quarantine object and only then posts the ``MEDIA`` message, so other members never see
   an unchecked file. A retry with the same ``client_msg_id`` returns the same message.
3. Viewing: messages carry only metadata; ``media_url`` signs a 10-minute link for one member at a time, so
   low-data mode loads a file only when tapped.
4. A deleted message or an archived chat marks its file ``removed``; the daily retention job deletes the files.

Polls: 2 to 6 options, one vote per member that can be changed or withdrawn, an optional closing time, closed early
by their author or an organiser. Counts are shown, never who voted for what (like "Seen by", 14.1.8).
"""

import logging
import tempfile
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.media import MediaRejected, check_and_strip_video, process_image
from app.storage import CHAT_MEDIA_BUCKET, StorageClient, StorageUnavailable
from app.tours import chat, policy
from app.tours.models import ChatAttachment, ChatMessage, ChatPoll, ChatPollVote, Tour
from app.tours.policy import Viewer, now

logger = logging.getLogger(__name__)

IMAGE_TYPES = ("image/jpeg", "image/png", "image/webp")
VIDEO_TYPES = ("video/mp4",)
IMAGE_MAX_BYTES = 10 * 1024 * 1024
VIDEO_MAX_BYTES = 50 * 1024 * 1024
FULL_EDGE, PREVIEW_EDGE = 1080, 320
UPLOADS_PER_DAY = 30
FILES_PER_TOUR = 500
URL_SECONDS = 600
ABANDONED_AFTER = timedelta(hours=24)
PURGE_BATCH = 100


def _invalid(field: str, code: str) -> ApiError:
    return ApiError("VALIDATION_FAILED", field_errors=[{"field": field, "code": code}])


def _writer(session: Session, viewer: Viewer, tour: Tour) -> None:
    chat._member(session, viewer, tour)  # noqa: SLF001 - the chat gate: active member, chat open
    if not chat.writable(tour):
        raise ApiError("CHAT_READ_ONLY")
    policy.require_unrestricted(viewer)


# ---------------------------------------------------------------- media


def create_upload(session: Session, storage: StorageClient, viewer: Viewer, tour: Tour, *, content_type: str, size_bytes: int) -> dict[str, Any]:
    _writer(session, viewer, tour)
    if content_type in IMAGE_TYPES:
        kind, limit = "image", IMAGE_MAX_BYTES
    elif content_type in VIDEO_TYPES:
        kind, limit = "video", VIDEO_MAX_BYTES
    else:
        raise _invalid("content_type", "TYPE")
    if size_bytes > limit:
        raise _invalid("size_bytes", "TOO_LARGE")
    since = now() - timedelta(days=1)
    mine = session.scalar(select(func.count()).select_from(ChatAttachment).where(ChatAttachment.uploader_id == viewer.user_id, ChatAttachment.created_at > since)) or 0
    if mine >= UPLOADS_PER_DAY:
        raise ApiError("RATE_LIMITED", headers={"Retry-After": "3600"})
    stored = session.scalar(
        select(func.count()).select_from(ChatAttachment).where(ChatAttachment.tour_id == tour.id, ChatAttachment.state.in_(("awaiting_upload", "ready")))
    ) or 0
    if stored >= FILES_PER_TOUR:
        raise _invalid("content_type", "TOO_MANY")
    attachment_id = uuid.uuid4()
    row = ChatAttachment(
        id=attachment_id, tour_id=tour.id, uploader_id=viewer.user_id, kind=kind, content_type=content_type,
        quarantine_key=f"quarantine/{tour.id}/{attachment_id}", created_at=now(),
    )
    session.add(row)
    session.flush()
    return {"attachment_id": str(row.id), "kind": kind, "upload_url": storage.signed_upload_url(row.quarantine_key, CHAT_MEDIA_BUCKET), "max_bytes": limit}


def _delete_quietly(storage: StorageClient, keys: list[str]) -> None:
    try:
        storage.delete([k for k in keys if k], CHAT_MEDIA_BUCKET)
    except StorageUnavailable:
        logger.warning("chat media not deleted now; the retention job retries")


def _process(storage: StorageClient, row: ChatAttachment) -> None:
    limit = IMAGE_MAX_BYTES if row.kind == "image" else VIDEO_MAX_BYTES
    with tempfile.SpooledTemporaryFile(max_size=IMAGE_MAX_BYTES + 1) as spool:
        try:
            size = storage.download(row.quarantine_key, spool, CHAT_MEDIA_BUCKET, limit)
        except ValueError:
            raise MediaRejected("TOO_LARGE") from None
        base = f"processed/{row.tour_id}/{row.id}"
        if row.kind == "image":
            spool.seek(0)
            original = spool.read()
            full, width, height = process_image(original, FULL_EDGE)
            preview, _, _ = process_image(original, PREVIEW_EDGE)
            storage.upload(f"{base}.webp", full, "image/webp", CHAT_MEDIA_BUCKET)
            storage.upload(f"{base}-320.webp", preview, "image/webp", CHAT_MEDIA_BUCKET)
            row.processed_key, row.preview_key, row.content_type, row.size_bytes = f"{base}.webp", f"{base}-320.webp", "image/webp", len(full)
            row.width, row.height = width, height
        else:
            duration_ms, video_width, video_height = check_and_strip_video(spool, size)
            spool.seek(0)
            storage.upload(f"{base}.mp4", spool.read(), "video/mp4", CHAT_MEDIA_BUCKET)
            row.processed_key, row.size_bytes, row.duration_ms, row.width, row.height = f"{base}.mp4", size, duration_ms, video_width, video_height


def complete_upload(
    session: Session, storage: StorageClient, viewer: Viewer, tour: Tour, attachment_id: uuid.UUID, *,
    client_msg_id: uuid.UUID, caption: str | None, reply_to: int | None,
) -> dict[str, Any]:
    """Check the file and post it. ``MediaRejected`` leaves the row ``removed``; the caller commits that."""
    _writer(session, viewer, tour)
    row = session.scalar(select(ChatAttachment).where(ChatAttachment.id == attachment_id, ChatAttachment.tour_id == tour.id).with_for_update())
    if row is None or row.uploader_id != viewer.user_id or row.state in ("removed", "purged"):
        raise ApiError("NOT_FOUND")
    if row.state == "awaiting_upload":
        if not storage.exists(row.quarantine_key, CHAT_MEDIA_BUCKET):
            raise _invalid("file", "NOT_UPLOADED")
        try:
            _process(storage, row)
        except MediaRejected:
            row.state, row.removed_at = "removed", now()
            _delete_quietly(storage, [row.quarantine_key])
            raise
        _delete_quietly(storage, [row.quarantine_key])
        row.state, row.ready_at = "ready", now()
        session.flush()
    else:
        used = session.scalar(select(ChatMessage).where(ChatMessage.tour_id == tour.id, ChatMessage.attachment_id == row.id))
        if used is not None and used.client_msg_id != client_msg_id:
            raise ApiError("TRANSITION_NOT_ALLOWED")  # one file, one message
    return chat.post(session, viewer, tour, client_msg_id=client_msg_id, body=caption or "", reply_to=reply_to, kind="MEDIA", attachment_id=row.id)


def media_url(session: Session, storage: StorageClient, viewer: Viewer, tour: Tour, attachment_id: uuid.UUID, *, preview: bool) -> dict[str, Any]:
    chat._member(session, viewer, tour)  # noqa: SLF001
    row = session.get(ChatAttachment, attachment_id)
    message = session.scalar(select(ChatMessage).where(ChatMessage.tour_id == tour.id, ChatMessage.attachment_id == attachment_id))
    if row is None or row.tour_id != tour.id or row.state != "ready" or message is None or message.deleted_at or message.hidden_by_staff_at:
        raise ApiError("NOT_FOUND")
    key = row.preview_key if preview and row.preview_key else row.processed_key
    assert key is not None
    return {"url": storage.signed_download_url(key, CHAT_MEDIA_BUCKET, URL_SECONDS), "expires_in": URL_SECONDS, "kind": row.kind,
            "content_type": row.content_type, "preview": key == row.preview_key}


def remove(session: Session, attachment_id: uuid.UUID | None) -> None:
    """A deleted message takes its file with it; the retention job deletes the stored copies."""
    if attachment_id is not None:
        session.execute(update(ChatAttachment).where(ChatAttachment.id == attachment_id, ChatAttachment.state.in_(("awaiting_upload", "ready"))).values(state="removed", removed_at=now()))


def archive(session: Session, tour_id: uuid.UUID, at: datetime) -> None:
    """At archive the chat goes, except messages held for an open report: their files and polls stay with them."""
    held = select(ChatMessage.attachment_id).where(ChatMessage.tour_id == tour_id, ChatMessage.held_for_report.is_(True), ChatMessage.attachment_id.is_not(None))
    session.execute(
        update(ChatAttachment)
        .where(ChatAttachment.tour_id == tour_id, ChatAttachment.state.in_(("awaiting_upload", "ready")), ChatAttachment.id.not_in(held))
        .values(state="removed", removed_at=at)
    )
    kept_polls = select(ChatMessage.poll_id).where(ChatMessage.tour_id == tour_id, ChatMessage.held_for_report.is_(True), ChatMessage.poll_id.is_not(None))
    session.execute(delete(ChatPoll).where(ChatPoll.tour_id == tour_id, ChatPoll.id.not_in(kept_polls)))


def purge_files(sessions: Callable[[], Session], storage: StorageClient, at: datetime) -> int:
    """Daily retention: delete the files of removed attachments and of uploads never completed within 24 hours."""
    total = 0
    while True:
        with sessions() as session:
            rows = session.scalars(
                select(ChatAttachment)
                .where((ChatAttachment.state == "removed") | ((ChatAttachment.state == "awaiting_upload") & (ChatAttachment.created_at < at - ABANDONED_AFTER)))
                .order_by(ChatAttachment.created_at)
                .limit(PURGE_BATCH)
                .with_for_update(skip_locked=True)
            ).all()
            if not rows:
                return total
            try:
                storage.delete([k for r in rows for k in (r.quarantine_key, r.processed_key, r.preview_key) if k], CHAT_MEDIA_BUCKET)
            except StorageUnavailable:
                session.rollback()
                logger.warning("chat media purge postponed: storage unavailable")
                return total
            for row in rows:
                row.state, row.removed_at = "purged", row.removed_at or at
                row.processed_key = row.preview_key = None
            session.commit()
            total += len(rows)


# ---------------------------------------------------------------- polls


def create_poll(session: Session, viewer: Viewer, tour: Tour, *, client_msg_id: uuid.UUID, question: str, options: list[str], closes_in_hours: int | None) -> dict[str, Any]:
    _writer(session, viewer, tour)
    text = question.strip()
    choices = [o.strip() for o in options]
    if not 1 <= len(text) <= 200:
        raise _invalid("question", "LENGTH")
    if not 2 <= len(choices) <= 6 or any(not 1 <= len(c) <= 80 for c in choices):
        raise _invalid("options", "LENGTH")
    if len({c.casefold() for c in choices}) != len(choices):
        raise _invalid("options", "DUPLICATE")
    existing = session.scalar(select(ChatMessage).where(ChatMessage.tour_id == tour.id, ChatMessage.sender_id == viewer.user_id, ChatMessage.client_msg_id == client_msg_id))
    if existing is not None:  # a retry from the offline queue
        return chat.post(session, viewer, tour, client_msg_id=client_msg_id, body=text, reply_to=None, kind="POLL", poll_id=existing.poll_id)
    poll = ChatPoll(
        id=uuid.uuid4(), tour_id=tour.id, created_by=viewer.user_id, question=text, options=choices, created_at=now(),
        closes_at=now() + timedelta(hours=closes_in_hours) if closes_in_hours else None,
    )
    session.add(poll)
    session.flush()
    return chat.post(session, viewer, tour, client_msg_id=client_msg_id, body=text, reply_to=None, kind="POLL", poll_id=poll.id)


def _poll(session: Session, tour: Tour, poll_id: uuid.UUID) -> tuple[ChatPoll, ChatMessage]:
    poll = session.scalar(select(ChatPoll).where(ChatPoll.id == poll_id, ChatPoll.tour_id == tour.id).with_for_update())
    message = session.scalar(select(ChatMessage).where(ChatMessage.tour_id == tour.id, ChatMessage.poll_id == poll_id))
    if poll is None or message is None or message.deleted_at is not None or message.hidden_by_staff_at is not None:
        raise ApiError("NOT_FOUND")
    return poll, message


def _open_poll(poll: ChatPoll) -> bool:
    return poll.closed_at is None and (poll.closes_at is None or poll.closes_at > now())


def _updated(session: Session, viewer: Viewer, tour: Tour, message: ChatMessage) -> dict[str, Any]:
    from app.tours import realtime

    realtime.after_commit(session, tour.id, message.seq, kind="update")
    return chat.view(message, chat._names(session, tour.id), viewer.user_id, set(), extras=describe(session, viewer.user_id, [message]).get(message.seq))  # noqa: SLF001


def vote(session: Session, viewer: Viewer, tour: Tour, poll_id: uuid.UUID, option: int | None) -> dict[str, Any]:
    _writer(session, viewer, tour)
    poll, message = _poll(session, tour, poll_id)
    if not _open_poll(poll):
        raise ApiError("POLL_CLOSED")
    if option is None:
        session.execute(delete(ChatPollVote).where(ChatPollVote.poll_id == poll.id, ChatPollVote.user_id == viewer.user_id))
    else:
        if not 0 <= option < len(poll.options):
            raise _invalid("option", "INVALID_VALUE")
        session.execute(
            insert(ChatPollVote).values(poll_id=poll.id, user_id=viewer.user_id, option=option, voted_at=now())
            .on_conflict_do_update(constraint="chat_poll_votes_pkey", set_={"option": option, "voted_at": now()})
        )
    session.flush()
    return _updated(session, viewer, tour, message)


def close_poll(session: Session, viewer: Viewer, tour: Tour, poll_id: uuid.UUID) -> dict[str, Any]:
    member = chat._member(session, viewer, tour)  # noqa: SLF001
    if not chat.writable(tour):
        raise ApiError("CHAT_READ_ONLY")
    poll, message = _poll(session, tour, poll_id)
    if poll.created_by != viewer.user_id and not policy.can(member.role, "chat.pin"):
        raise ApiError("FORBIDDEN")
    if not _open_poll(poll):
        raise ApiError("POLL_CLOSED")
    poll.closed_at = now()
    session.flush()
    return _updated(session, viewer, tour, message)


# ---------------------------------------------------------------- what a message shows


def describe(session: Session, viewer_id: uuid.UUID, messages: list[ChatMessage]) -> dict[int, dict[str, Any]]:
    """Attachment metadata and poll results for the given messages, in two queries per kind, keyed by ``seq``."""
    shown = [m for m in messages if m.deleted_at is None and m.hidden_by_staff_at is None]
    out: dict[int, dict[str, Any]] = {}
    attachment_ids = [m.attachment_id for m in shown if m.attachment_id]
    if attachment_ids:
        files = {a.id: a for a in session.scalars(select(ChatAttachment).where(ChatAttachment.id.in_(attachment_ids)))}
        for m in shown:
            row = files.get(m.attachment_id) if m.attachment_id else None
            if row is not None and row.state == "ready":
                out.setdefault(m.seq, {})["attachment"] = {
                    "id": str(row.id), "kind": row.kind, "content_type": row.content_type, "size_bytes": row.size_bytes,
                    "width": row.width, "height": row.height, "duration_ms": row.duration_ms, "has_preview": row.preview_key is not None,
                }
    poll_ids = [m.poll_id for m in shown if m.poll_id]
    if poll_ids:
        polls = {p.id: p for p in session.scalars(select(ChatPoll).where(ChatPoll.id.in_(poll_ids)))}
        counts: dict[tuple[uuid.UUID, int], int] = {
            (poll_id, option): n
            for poll_id, option, n in session.execute(
                select(ChatPollVote.poll_id, ChatPollVote.option, func.count()).where(ChatPollVote.poll_id.in_(poll_ids)).group_by(ChatPollVote.poll_id, ChatPollVote.option)
            )
        }
        mine = dict(session.execute(select(ChatPollVote.poll_id, ChatPollVote.option).where(ChatPollVote.poll_id.in_(poll_ids), ChatPollVote.user_id == viewer_id)).tuples().all())
        for m in shown:
            poll = polls.get(m.poll_id) if m.poll_id else None
            if poll is None:
                continue
            options = [{"index": i, "text": text, "votes": counts.get((poll.id, i), 0)} for i, text in enumerate(poll.options)]
            out.setdefault(m.seq, {})["poll"] = {
                "id": str(poll.id), "question": poll.question, "options": options, "total_votes": sum(o["votes"] for o in options),
                "your_vote": mine.get(poll.id), "open": _open_poll(poll),
                "closes_at": poll.closes_at.isoformat() if poll.closes_at else None, "is_author": poll.created_by == viewer_id,
            }
    return out
