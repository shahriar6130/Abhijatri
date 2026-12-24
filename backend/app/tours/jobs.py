"""Scheduled tour transitions (architecture 7). Every job is idempotent; warnings are keyed so each goes once.

``transitions`` selects only tours with something due, one query per kind of transition, each ordered by the
instant it became due and bounded by ``BATCH`` (B-03). Each query is served by a partial index of migration
0030, so a tick costs the same with 100 tours as with 100,000, and the oldest due work always goes first.
"""

import logging
import uuid
from datetime import datetime, timedelta

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.tours import invitations, policy, safety, service
from app.tours.models import Tour

BATCH = 200
logger = logging.getLogger(__name__)


def due_ids(session: Session, now: datetime) -> list[uuid.UUID]:
    """Tours with a transition or a warning due at ``now``, oldest first, at most ``BATCH`` per kind."""
    today = policy.dhaka_today(now)
    warn_until = policy.dhaka_today(now + timedelta(hours=24 + max(service.AT_RISK_WARNINGS)))
    old = now - timedelta(days=90)
    kinds = [
        # an open tour's recruitment deadline (cancel, or close recruitment once confirmed)
        select(Tour.id).where(
            Tour.lifecycle.in_(("RECRUITING", "CONFIRMED")), Tour.recruitment != "EXPIRED", Tour.mode == "OPEN_TOUR", Tour.recruit_deadline <= now
        ).order_by(Tour.recruit_deadline),
        # start (and an unconfirmed private trip reaching its start date)
        select(Tour.id).where(Tour.lifecycle.in_(("RECRUITING", "CONFIRMED")), Tour.start_date <= today, or_(Tour.lifecycle == "CONFIRMED", Tour.mode == "PRIVATE_TRIP")).order_by(Tour.start_date),
        # warnings: starts tomorrow, At Risk countdown and its cancellation
        select(Tour.id).where(
            Tour.lifecycle == "CONFIRMED",
            or_(Tour.start_date == today + timedelta(days=1), and_(Tour.is_at_risk.is_(True), Tour.mode == "OPEN_TOUR", Tour.start_date <= warn_until)),
        ).order_by(Tour.start_date),
        select(Tour.id).where(Tour.lifecycle == "ONGOING", Tour.end_date < today).order_by(Tour.end_date),
        select(Tour.id).where(Tour.lifecycle == "COMPLETED", Tour.completed_at <= old).order_by(Tour.completed_at),
        select(Tour.id).where(Tour.lifecycle == "CANCELLED", Tour.cancelled_at <= old).order_by(Tour.cancelled_at),
    ]
    seen: dict[uuid.UUID, None] = {}
    for query in kinds:
        for tour_id in session.scalars(query.limit(BATCH)):
            seen.setdefault(tour_id, None)
    return list(seen)


def transitions(session: Session, now: datetime) -> int:
    """Deadlines, At Risk warnings and cancel, start, end, archive: the same guarded code the API runs."""
    count = 0
    for tour_id in due_ids(session, now):
        try:
            with session.begin_nested():  # one failing tour never stops the others
                tour = session.scalar(select(Tour).where(Tour.id == tour_id).with_for_update(skip_locked=True).execution_options(populate_existing=True))
                if tour is not None and service.apply_due(session, tour, now):
                    count += 1
        except Exception:
            logger.exception("tour transition failed for %s", tour_id)
    return count


def expire_invitations(session: Session, now: datetime) -> int:
    return invitations.expire_due(session, now)


def safety_purge(session: Session, now: datetime) -> int:
    return safety.purge_due(session, now)


def contact_reminders(session: Session, now: datetime) -> int:
    return safety.missing_contact_reminders(session, now)


def breakglass_notices(session: Session, now: datetime) -> int:
    import app.tours.tour_ops as tour_ops

    return tour_ops.notify_organisers_after_grants(session, now)


JOBS = [
    ("tours.transitions", transitions),
    ("tours.expire_invitations", expire_invitations),
    ("tours.safety_purge", safety_purge),
    ("tours.contact_reminders", contact_reminders),
    ("tours.breakglass_notices", breakglass_notices),
]
