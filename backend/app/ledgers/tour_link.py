"""The one bridge between ledgers and TourMate (Features/Cost-Splitter-System-Design.md 7.1.3, 10.4, 10.6).

This is the only ``app.ledgers`` module that imports ``app.tours`` (CST-U04). The tours service calls
``sync_tour`` in the same transaction as every membership or detail change, after it has locked the tour
row; this module then locks the ledger row (lock order of 11.6: tour, then ledger).

- At confirmation a ``TOUR`` ledger opens with the active members as participants and the tour's range as
  a per-person-per-day plan (CS-05).
- Membership follows the tour: a member who leaves or is removed becomes a former participant (CS-A6); a
  member who rejoins gets the same participant row back. Roles follow the tour's roles (7.1.2).
- Title and dates follow the tour.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ledgers import feed
from app.ledgers import names as names_module
from app.ledgers.models import Ledger, LedgerParticipant, utcnow
from app.models import User
from app.tours import policy as tour_policy
from app.tours.models import Tour, TourDestination, TourMember

TOUR_ROLE = {"CREATOR": "OWNER", "CO_ORGANIZER": "ORGANISER", "TOURMATE": "PARTICIPANT"}
# The tour's budget basis (TM-D8) in the ledger's own words (CS-05).
LEDGER_BASIS = {"PER_PERSON_PER_DAY": "PER_PERSON_PER_DAY", "PER_PERSON_TRIP": "PER_PERSON_PER_TRIP", "GROUP_TRIP": "GROUP_PER_TRIP"}
ACTIVE_STATES = ("ACTIVE", "INACTIVE")


def role_for(tour_role: str) -> str:
    return TOUR_ROLE.get(tour_role, "PARTICIPANT")


def viewer_allowed(session: Session, user_id: uuid.UUID, tour_id: uuid.UUID | None = None) -> bool:
    """The tour's gates (7.1.3) for reading or writing a tour-linked ledger: Verified Member and adult for an
    open tour; a verified email for a private trip (TM-D1)."""
    tour = session.get(Tour, tour_id) if tour_id is not None else None
    if tour is not None and tour.mode == "PRIVATE_TRIP":
        user = session.get(User, user_id)
        return user is not None and tour_policy.email_verified(user)
    viewer = tour_policy.viewer_for(session, user_id)
    return viewer.verified and viewer.adult


def ledger_for_tour(session: Session, tour_id: uuid.UUID, *, lock: bool = False) -> Ledger | None:
    query = select(Ledger).where(Ledger.tour_id == tour_id)
    if lock:
        query = query.with_for_update()
    return session.scalars(query).first()


def public_ids(session: Session, tour_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not tour_ids:
        return {}
    return dict(session.execute(select(Tour.id, Tour.public_id).where(Tour.id.in_(tour_ids))).tuples().all())


def tour_range(session: Session, tour_id: uuid.UUID) -> tuple[int | None, int | None]:
    """The tour's budget range in whole BDT (``TOUR_RANGE`` plan source)."""
    tour = session.get(Tour, tour_id)
    return (tour.budget_min_bdt, tour.budget_max_bdt) if tour else (None, None)


def destination_ids(session: Session, tour_id: uuid.UUID) -> set[uuid.UUID]:
    return set(session.scalars(select(TourDestination.destination_id).where(TourDestination.tour_id == tour_id)))


def tour_snapshot(session: Session, tour_id: uuid.UUID) -> dict[str, Any] | None:
    tour = session.get(Tour, tour_id)
    if tour is None:
        return None
    return {"public_id": tour.public_id, "lifecycle": tour.lifecycle, "confirmed": tour.confirmed_at is not None}


def _first_name(display_name: str | None) -> str:
    return tour_policy.first_name(display_name)[:60]


def _plan_from_tour(ledger: Ledger, tour: Tour) -> None:
    low, high = tour.budget_min_bdt, tour.budget_max_bdt
    if low and high and low > 0 and high >= low and ledger.start_date is not None:
        ledger.plan_source, ledger.budget_basis = "TOUR_RANGE", LEDGER_BASIS.get(tour.budget_basis, "PER_PERSON_PER_DAY")
        ledger.budget_min_paisa, ledger.budget_max_paisa = int(low) * 100, int(high) * 100


def open_for_tour(session: Session, tour: Tour) -> Ledger:
    """10.6: the tour's ledger, created in the confirmation transaction (VUI 13.1, AC-06)."""
    existing = ledger_for_tour(session, tour.id, lock=True)
    if existing is not None:
        return existing
    title = tour.title if len(tour.title) >= 2 else tour.title.ljust(2, ".")
    ledger = Ledger(kind="TOUR", tour_id=tour.id, title=title[:80], start_date=tour.start_date, end_date=tour.end_date, state="OPEN")
    _plan_from_tour(ledger, tour)
    session.add(ledger)
    session.flush()
    feed.bump(session, ledger, "ledger.opened", payload={"tour_id": str(tour.id)})
    _mirror_members(session, tour, ledger)
    return ledger


def sync_tour(session: Session, tour: Tour) -> None:
    """Mirror membership, roles, title and dates into the tour's ledger; open it at confirmation (a private
    trip: at creation)."""
    if not tour_policy.modules_open(tour):
        return
    ledger = ledger_for_tour(session, tour.id, lock=True)
    if ledger is None:
        open_for_tour(session, tour)
        return
    changed = False
    title = (tour.title if len(tour.title) >= 2 else tour.title.ljust(2, "."))[:80]
    if (ledger.title, ledger.start_date, ledger.end_date) != (title, tour.start_date, tour.end_date):
        ledger.title, ledger.start_date, ledger.end_date = title, tour.start_date, tour.end_date
        ledger.version += 1
        changed = True
    if ledger.plan_source == "TOUR_RANGE":
        before = (ledger.budget_min_paisa, ledger.budget_max_paisa, ledger.budget_basis)
        _plan_from_tour(ledger, tour)
        changed = changed or before != (ledger.budget_min_paisa, ledger.budget_max_paisa, ledger.budget_basis)
    if changed:
        feed.bump(session, ledger, "ledger.changed", subject=ledger.id)
    _mirror_members(session, tour, ledger)


def _mirror_members(session: Session, tour: Tour, ledger: Ledger) -> None:
    memberships: dict[uuid.UUID, TourMember] = {}
    for member in session.scalars(select(TourMember).where(TourMember.tour_id == tour.id).order_by(TourMember.joined_at)):
        current = memberships.get(member.user_id)
        # The live membership wins over an ended one; otherwise the latest.
        if current is None or member.state in ACTIVE_STATES or current.state not in ACTIVE_STATES:
            memberships[member.user_id] = member
    rows = {p.user_id: p for p in session.scalars(select(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger.id).with_for_update()) if p.user_id}
    next_position = (session.scalar(select(LedgerParticipant.position).where(LedgerParticipant.ledger_id == ledger.id).order_by(LedgerParticipant.position.desc()).limit(1)))
    next_position = -1 if next_position is None else next_position
    names = dict(session.execute(select(User.id, User.display_name).where(User.id.in_(list(memberships)))).tuples().all()) if memberships else {}
    gone = set(session.scalars(select(User.id).where(User.id.in_(list(memberships)), User.status == "deleted"))) if memberships else set()
    creator_gone = any(m.role == "CREATOR" and m.user_id in gone for m in memberships.values())
    owner_changed = False
    # Demote first, so that the partial unique index on the owner never sees two owners at once.
    ordered = sorted(memberships.values(), key=lambda m: m.role == "CREATOR")
    for member in ordered:
        if member.user_id in gone:
            continue  # their row is already "Former participant" and has no account to find it by
        active = member.state in ACTIVE_STATES
        role = role_for(member.role)
        row = rows.get(member.user_id)
        if creator_gone and row is not None and row.role == "OWNER":
            role = "OWNER"  # took the ledger over when the creator's account was deleted
        if row is None:
            if not active:
                continue
            next_position += 1
            row = LedgerParticipant(
                ledger_id=ledger.id, kind="MEMBER", user_id=member.user_id, role=role,
                label=names_module.member_label(session, ledger.id, _first_name(names.get(member.user_id))),  # #184
                position=next_position, joined_at=member.joined_at,
            )
            session.add(row)
            session.flush()
            feed.bump(session, ledger, "participant.joined", subject=row.id)
            if role == "OWNER":
                ledger.owner_participant_id, owner_changed = row.id, True
            continue
        target_left = None if active else (row.left_at or member.ended_at or utcnow())
        if row.role != role or (row.left_at is None) != (target_left is None):
            was_left = row.left_at is not None
            row.role = role
            row.left_at = target_left
            row.include_in_new = active
            row.updated_at = utcnow()
            session.flush()
            kind = "participant.left" if (target_left is not None and not was_left) else ("participant.rejoined" if was_left and active else "participant.role_changed")
            feed.bump(session, ledger, kind, subject=row.id)
        if role == "OWNER" and active and ledger.owner_participant_id != row.id:
            ledger.owner_participant_id, owner_changed = row.id, True
    if owner_changed:
        ledger.version += 1


def link_standalone(session: Session, ledger: Ledger, user_id: uuid.UUID, public_id: str) -> Tour:
    """Phase 5 (7.1.3, U-7): link a standalone ledger to a tour the owner created, before confirmation,
    when every current ledger member is an approved member of that tour. The tour must be published (a draft
    can still be deleted, and a ledger must never lose its tour)."""
    from app.errors import ApiError

    tour = session.scalars(select(Tour).where(Tour.public_id == public_id).with_for_update()).first()
    if tour is None or tour.creator_id != user_id:
        raise ApiError("NOT_FOUND")
    if tour.confirmed_at is not None or tour.lifecycle not in ("RECRUITING",):
        raise ApiError("INVALID_TRANSITION")
    if ledger_for_tour(session, tour.id) is not None:
        raise ApiError("INVALID_TRANSITION")
    active_tour_users = set(session.scalars(select(TourMember.user_id).where(TourMember.tour_id == tour.id, TourMember.state.in_(ACTIVE_STATES))))
    participants = list(session.scalars(select(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger.id, LedgerParticipant.left_at.is_(None))))
    if any(p.kind == "PLACEHOLDER" for p in participants) or any(p.kind == "MEMBER" and p.user_id not in active_tour_users for p in participants):
        raise ApiError("VALIDATION_FAILED", field_errors=[{"field": "tour_public_id", "code": "MEMBERS_NOT_IN_TOUR"}])
    ledger.kind, ledger.tour_id = "TOUR", tour.id
    ledger.version += 1
    feed.bump(session, ledger, "ledger.linked", subject=ledger.id, payload={"tour_id": str(tour.id)})
    return tour
