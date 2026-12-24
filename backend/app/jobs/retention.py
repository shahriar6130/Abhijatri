"""Retention and expiry (Moderation spec 10, 7.3).

    python -m app.jobs.retention

- Evidence files of decided verification cases are deleted after `purge_after` (24 hours after approval,
  30 days after rejection or withdrawal); a rejected or withdrawn case row goes with them.
- Notifications: standard ones after 90 days, critical ones after 24 months.
- Sanctions past their end time expire, with a system audit event.
- A rejected review's title, body and media are removed 30 days after the rejection unless an appeal is open;
  `reviews.purged_at` records it and the review can no longer be reopened (Moderation spec P-03).
- The contact left on an anonymous report or removal request is erased 30 days after the report is closed.

Nothing tied to an open appeal is deleted. `purge_after` only makes a row a candidate: each case is
locked and the open-appeal check repeated inside that lock immediately before deletion, and creating
an appeal on a verification case locks the same row, so an appeal cannot slip in between.
"""

import logging
import sys
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app import idempotency, media
from app.admin import audit
from app.admin.cases import reverse_sanction
from app.community import jobs as community_jobs
from app.db import SessionLocal
from app.models import (
    Appeal,
    ModerationActionRecord,
    ModerationDecision,
    Notification,
    OutboxEvent,
    Report,
    Review,
    ReviewMedia,
    ReviewRevision,
    ReviewStatus,
    Sanction,
    VerificationCase,
    VerificationEvidence,
)
from app.storage import MEDIA_BUCKET, StorageClient, StorageUnavailable, get_storage
from app.tours import chat_extras

logger = logging.getLogger(__name__)

OPEN_APPEAL = ("received", "in_review")
STANDARD_DAYS = 90
CRITICAL_DAYS = 730
OUTBOX_DAYS = 30
IDEMPOTENCY_PURGE_BATCH = idempotency.PURGE_BATCH


def purge_verification(sessions: Callable[[], Session], storage: StorageClient, now: datetime) -> dict[str, int]:
    """Delete evidence and crypto-shred sensitive fields once a case's window has passed (sign-up form 9.5; VF-07).

    24 hours after approval; 30 days after rejection, withdrawal or an expired clarification; at once for a
    discarded or expired draft. An open appeal postpones it. Evidence bytes are deleted from every bucket they
    can be in (the sealed copy, a quarantine leftover, an old unsealed file) and the sealed fields are set to
    NULL: each held its own data key, so nothing anywhere can open them again. The case row itself is kept,
    reduced to its decision, because the cooldown and ban rules (10.3) count earlier rejections.
    """
    from app.storage import QUARANTINE_BUCKET, SEALED_BUCKET

    evidence_files = cases_shredded = 0
    with sessions() as session:
        candidates = list(
            session.scalars(
                select(VerificationCase.id).where(
                    VerificationCase.purge_after < now, VerificationCase.state.in_(("approved", "rejected", "withdrawn", "expired"))
                )
            )
        )
    for case_id in candidates:
        with sessions() as session:
            case = session.scalar(select(VerificationCase).where(VerificationCase.id == case_id).with_for_update(skip_locked=True))
            if case is None or case.purge_after is None or case.purge_after >= now:
                continue
            if session.scalar(select(Appeal.id).where(Appeal.verification_case_id == case.id, Appeal.state.in_(OPEN_APPEAL))):
                continue  # preserved while the appeal is open
            files = list(session.scalars(select(VerificationEvidence).where(VerificationEvidence.case_id == case.id, VerificationEvidence.status != "deleted")))
            try:
                legacy = [f.object_key for f in files if f.kind == "LEGACY"]
                sealed = [f.sealed_key for f in files if f.sealed_key]
                quarantined = [f.object_key for f in files if f.kind != "LEGACY"]
                if legacy:
                    storage.delete(legacy)
                if sealed:
                    storage.delete(sealed, bucket=SEALED_BUCKET)
                if quarantined:
                    storage.delete(quarantined, bucket=QUARANTINE_BUCKET)
            except StorageUnavailable:
                logger.warning("evidence purge postponed: storage unavailable")
                continue
            for item in files:
                item.status, item.deleted_at, item.sealed_key = "deleted", now, None
            evidence_files += len(files)
            case.doc_number_enc = None
            case.liveness_code = case.liveness_gesture = None
            if case.state != "approved":
                # Not verified: nothing personal is kept. The decision, dates and keyed document hash stay for
                # the cooldown, ban and duplicate rules; the hash cannot be turned back into a number.
                case.legal_name_enc = case.legal_name_bn_enc = case.dob_enc = None
                case.current_area = case.statement = None
                audit.record(session, actor=None, action="retention.case_shredded", target_type="verification_case", target_id=case.id, metadata={"files": len(files)})
                cases_shredded += 1
            else:
                audit.record(session, actor=None, action="retention.evidence_purged", target_type="verification_case", target_id=case.id, metadata={"files": len(files)})
            case.purge_after = None
            session.commit()
    return {"evidence_files": evidence_files, "cases": cases_shredded}


REJECTED_REVIEW_DAYS = 30
CONTACT_DAYS = 30
REMOVED_TEXT = "[removed]"


def purge_rejected_reviews(sessions: Callable[[], Session], storage: StorageClient, now: datetime) -> int:
    """Redact rejected reviews 30 days after the rejection (Moderation spec P-03). Each review is locked and its
    open-appeal check repeated inside the lock, so a reopen or an appeal filed meanwhile wins over the purge."""
    cutoff = now - timedelta(days=REJECTED_REVIEW_DAYS)
    with sessions() as session:
        rejected_at = (
            select(ModerationActionRecord.review_id, func.max(ModerationActionRecord.created_at).label("at"))
            .where(ModerationActionRecord.decision == ModerationDecision.REJECT)
            .group_by(ModerationActionRecord.review_id)
            .subquery()
        )
        candidates = list(
            session.scalars(
                select(Review.id)
                .join(rejected_at, rejected_at.c.review_id == Review.id)
                .where(Review.status == ReviewStatus.REJECTED, Review.purged_at.is_(None), rejected_at.c.at < cutoff)
            )
        )
    purged = 0
    for review_id in candidates:
        with sessions() as session:
            review = session.scalar(select(Review).where(Review.id == review_id).with_for_update(skip_locked=True))
            if review is None or review.status != ReviewStatus.REJECTED or review.purged_at is not None:
                continue  # reopened, or purged by another run
            actions = session.scalars(
                select(ModerationActionRecord.id).where(ModerationActionRecord.review_id == review.id, ModerationActionRecord.decision == ModerationDecision.REJECT)
            ).all()
            if session.scalar(select(Appeal.id).where(Appeal.moderation_action_id.in_(actions), Appeal.state.in_(OPEN_APPEAL))):
                continue  # preserved while the appeal is open
            files = list(session.scalars(select(ReviewMedia).where(ReviewMedia.review_id == review.id, ReviewMedia.state != "removed")))
            keys = [k for item in files for k in (item.quarantine_key, item.processed_key) if k]
            try:
                if keys:
                    storage.delete(keys, MEDIA_BUCKET)
            except StorageUnavailable:
                logger.warning("rejected-review media purge postponed: storage unavailable")
                continue
            for item in files:
                item.state = "removed"
            for revision in session.scalars(select(ReviewRevision).where(ReviewRevision.review_id == review.id)):
                revision.title, revision.body = REMOVED_TEXT, REMOVED_TEXT
            review.purged_at = now
            audit.record(session, actor=None, action="review.purged", target_type="review", target_id=review.id, metadata={"media": len(files)})
            session.commit()
            purged += 1
    return purged


def erase_report_contacts(sessions: Callable[[], Session], now: datetime) -> int:
    """The contact on an anonymous report is kept only for a follow-up: erased 30 days after the report is closed."""
    with sessions() as session:
        reports = list(
            session.scalars(
                select(Report).where(
                    Report.contact.is_not(None), Report.state.in_(("actioned", "dismissed")),
                    Report.resolved_at < now - timedelta(days=CONTACT_DAYS),
                ).with_for_update(skip_locked=True)
            )
        )
        for report in reports:
            report.contact = None
            audit.record(session, actor=None, action="retention.contact_erased", target_type="report", target_id=report.id)
        session.commit()
        return len(reports)


def purge_notifications(sessions: Callable[[], Session], now: datetime) -> int:
    """Delete notifications past their own ``expires_at`` (90 days, critical 24 months), except those
    linked to an appeal that is still open; that check is part of the same DELETE (spec 6.2)."""
    with sessions() as session:
        open_appeals = select(Appeal.id).where(Appeal.state.in_(OPEN_APPEAL))
        result = session.execute(
            delete(Notification).where(
                Notification.expires_at < now,
                (Notification.appeal_id.is_(None)) | (Notification.appeal_id.not_in(open_appeals)),
            )
        )
        session.commit()
        return int(result.rowcount or 0)  # type: ignore[attr-defined]


def purge_outbox(sessions: Callable[[], Session], now: datetime) -> int:
    """Processed or dead-lettered events older than 30 days that no remaining notification points to."""
    with sessions() as session:
        result = session.execute(
            delete(OutboxEvent).where(
                OutboxEvent.status.in_(("processed", "dead_letter")),
                OutboxEvent.created_at < now - timedelta(days=OUTBOX_DAYS),
                ~select(Notification.id).where(Notification.event_id == OutboxEvent.id).exists(),
            )
        )
        session.commit()
        return int(result.rowcount or 0)  # type: ignore[attr-defined]


def expire_sanctions(sessions: Callable[[], Session], now: datetime) -> int:
    expired = 0
    with sessions() as session:
        for sanction in session.scalars(select(Sanction).where(Sanction.state == "active", Sanction.ends_at < now).with_for_update(skip_locked=True)):
            reverse_sanction(session, None, sanction, expired=True)
            expired += 1
        session.commit()
    return expired


def purge_review_media(sessions: Callable[[], Session], storage: StorageClient, now: datetime) -> int:
    """Uploads never completed within 24 hours (Review.md 8)."""
    with sessions() as session:
        try:
            purged = media.purge_abandoned(session, storage, now)
            session.commit()
        except StorageUnavailable:
            session.rollback()
            logger.warning("abandoned review media kept until storage answers")
            return 0
    return purged


def purge_idempotency(sessions: Callable[[], Session], now: datetime) -> int:
    """Stored Idempotency-Key responses past their expiry (R16, API.md section 3), in batches."""
    total = 0
    with sessions() as session:
        while True:
            deleted = idempotency.purge_expired(session, now=now)
            session.commit()
            total += deleted
            if deleted < IDEMPOTENCY_PURGE_BATCH:
                return total


def run(sessions: Callable[[], Session] = SessionLocal, storage: StorageClient | None = None, now: datetime | None = None) -> dict[str, int]:
    moment = now or datetime.now(UTC)
    store = storage or get_storage()
    result = purge_verification(sessions, store, moment)
    result["abandoned_media"] = purge_review_media(sessions, store, moment)
    result["notifications"] = purge_notifications(sessions, moment)
    result["outbox_events"] = purge_outbox(sessions, moment)
    result["sanctions_expired"] = expire_sanctions(sessions, moment)
    result["rejected_reviews"] = purge_rejected_reviews(sessions, store, moment)
    result["report_contacts"] = erase_report_contacts(sessions, moment)
    result["community_tombstoned"] = community_jobs.tombstone_rejected(sessions, moment)
    result["community_media"] = community_jobs.purge_media(sessions, store, moment)  # after the erasure above marked its photos
    result["tour_chat_media"] = chat_extras.purge_files(sessions, store, moment)  # TM-F28: removed and abandoned files
    result["idempotency_keys"] = purge_idempotency(sessions, moment)
    return result


def main() -> None:
    print(run())
    sys.exit(0)


if __name__ == "__main__":
    main()
