"""Workspace modules: itinerary (13.1) and budget (13.3).

Budget amounts are integer paisa (1 taka = 100 paisa). Abhijatri never moves, holds or requests money and
never stores payment account numbers (SRS C3, C8): the balance view only says who owes whom, with the fewest
transfers, and members mark a transfer settled themselves after paying outside the app.
"""

import uuid
from datetime import time
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import Destination, User
from app.tours import policy
from app.tours.models import (
    ItineraryItem,
    ItinerarySuggestion,
    Tour,
    TourMember,
)
from app.tours.policy import Viewer, now

CATEGORIES = ("TRANSPORT", "STAY", "FOOD", "ENTRY", "OTHER")
ITEM_KINDS = ("STOP", "TRANSPORT", "STAY", "NOTE")
MAX_PENDING_SUGGESTIONS = 10  # per member and tour, so one person cannot flood the organisers


def _bad(field: str, code: str = "INVALID_VALUE") -> ApiError:
    return ApiError("VALIDATION_FAILED", field_errors=[{"field": field, "code": code}])


def _active(session: Session, viewer: Viewer, tour: Tour) -> TourMember:
    member = policy.membership(session, tour.id, viewer.user_id)
    if member is None or member.state != "ACTIVE":
        raise ApiError("NOT_FOUND")
    return member


# ---------------------------------------------------------------- itinerary


def _clean_item(session: Session, tour: Tour, raw: dict[str, Any], position: int) -> dict[str, Any]:
    days = (tour.end_date - tour.start_date).days + 1
    try:
        # The default is for a missing day only: 0 is a wrong day and is refused, not moved to day 1 (#163).
        raw_day = raw.get("day")
        day = 1 if raw_day is None or raw_day == "" else int(raw_day)
    except (TypeError, ValueError) as error:
        raise _bad("day") from error
    if not 1 <= day <= days:
        raise _bad("day", "OUT_OF_RANGE")
    kind = raw.get("kind") or "STOP"
    if kind not in ITEM_KINDS:
        raise _bad("kind")
    title = str(raw.get("title") or "").strip()[:120]
    if len(title) < 2:
        raise _bad("title", "REQUIRED")
    destination_id = None
    if raw.get("destination_id"):
        try:
            destination_id = uuid.UUID(str(raw["destination_id"]))
        except ValueError as error:
            raise _bad("destination_id", "INVALID_UUID") from error
        if session.get(Destination, destination_id) is None:
            raise _bad("destination_id")
    starts_at = None
    if raw.get("starts_at"):
        try:
            starts_at = time.fromisoformat(str(raw["starts_at"]))
        except ValueError as error:
            raise _bad("starts_at", "INVALID_FORMAT") from error
    return {"day": day, "position": position, "kind": kind, "title": title, "destination_id": destination_id, "starts_at": starts_at, "notes": str(raw.get("notes") or "")[:500] or None}


def itinerary(session: Session, viewer: Viewer, tour: Tour) -> dict[str, Any]:
    member = _active(session, viewer, tour)
    items = session.scalars(select(ItineraryItem).where(ItineraryItem.tour_id == tour.id).order_by(ItineraryItem.day, ItineraryItem.position))
    suggestions = session.execute(
        select(ItinerarySuggestion, User).join(User, User.id == ItinerarySuggestion.author_id).where(ItinerarySuggestion.tour_id == tour.id, ItinerarySuggestion.state == "PENDING")
    ).all()
    return {
        "days": (tour.end_date - tour.start_date).days + 1,
        "start_date": tour.start_date.isoformat(),
        "can_edit": policy.can(member.role, "itinerary.edit") and tour.lifecycle in policy.LIVE_LIFECYCLES,
        "items": [
            {"id": str(i.id), "day": i.day, "position": i.position, "kind": i.kind, "title": i.title, "destination_id": str(i.destination_id) if i.destination_id else None,
             "starts_at": i.starts_at.isoformat(timespec="minutes") if i.starts_at else None, "notes": i.notes}
            for i in items
        ],
        "suggestions": [{"id": str(s.id), "by": policy.first_name(u.display_name), "proposal": s.proposal, "created_at": s.created_at.isoformat()} for s, u in suggestions],
    }


def replace_itinerary(session: Session, viewer: Viewer, tour: Tour, items: list[dict[str, Any]]) -> dict[str, Any]:
    tour = policy.locked_tour(session, tour.id)
    policy.require(policy.membership(session, tour.id, viewer.user_id), "itinerary.edit")
    policy.require_unrestricted(viewer)
    _live(tour)
    if len(items) > 200:
        raise _bad("items", "TOO_MANY")
    clean = [_clean_item(session, tour, raw, position) for position, raw in enumerate(items)]
    for row in session.scalars(select(ItineraryItem).where(ItineraryItem.tour_id == tour.id)):
        session.delete(row)
    session.flush()
    for values in clean:
        session.add(ItineraryItem(tour_id=tour.id, updated_by=viewer.user_id, updated_at=now(), **values))
    tour.version += 1
    _itinerary_changed(session, tour)
    session.flush()
    return itinerary(session, viewer, tour)


def _live(tour: Tour) -> None:
    if tour.lifecycle not in policy.LIVE_LIFECYCLES or tour.suspended_at is not None:
        raise ApiError("TRANSITION_NOT_ALLOWED")


def _itinerary_changed(session: Session, tour: Tour) -> None:
    from app.tours import planning

    planning.mark_estimate_stale(session, tour)  # AC-TM-16


def suggest(session: Session, viewer: Viewer, tour: Tour, proposal: dict[str, Any]) -> dict[str, Any]:
    member = _active(session, viewer, tour)
    if member.role != "TOURMATE":
        raise ApiError("FORBIDDEN")  # organisers edit directly
    policy.require_unrestricted(viewer)
    _live(tour)
    pending = session.scalar(
        select(func.count()).select_from(ItinerarySuggestion).where(
            ItinerarySuggestion.tour_id == tour.id, ItinerarySuggestion.author_id == viewer.user_id, ItinerarySuggestion.state == "PENDING"
        )
    ) or 0
    if pending >= MAX_PENDING_SUGGESTIONS:
        raise ApiError("RATE_LIMITED", headers={"Retry-After": "3600"})
    item = _clean_item(session, tour, proposal, 0)
    session.add(ItinerarySuggestion(tour_id=tour.id, author_id=viewer.user_id, proposal={k: (str(v) if v is not None else None) for k, v in item.items() if k != "position"}))
    session.flush()
    return itinerary(session, viewer, tour)


def decide_suggestion(session: Session, viewer: Viewer, tour: Tour, suggestion_id: uuid.UUID, accept: bool) -> dict[str, Any]:
    tour = policy.locked_tour(session, tour.id)  # one decision at a time, in the itinerary's lock order
    policy.require(policy.membership(session, tour.id, viewer.user_id), "itinerary.edit")
    policy.require_unrestricted(viewer)
    _live(tour)
    suggestion = session.scalar(select(ItinerarySuggestion).where(ItinerarySuggestion.id == suggestion_id).with_for_update())
    if suggestion is None or suggestion.tour_id != tour.id:
        raise ApiError("NOT_FOUND")
    if suggestion.state != "PENDING":
        raise ApiError("TRANSITION_NOT_ALLOWED")  # decided already: a double tap adds nothing twice
    suggestion.state, suggestion.decided_by = ("ACCEPTED" if accept else "REJECTED"), viewer.user_id
    if accept:
        last = session.scalar(select(ItineraryItem.position).where(ItineraryItem.tour_id == tour.id).order_by(ItineraryItem.position.desc()).limit(1))
        values = _clean_item(session, tour, dict(suggestion.proposal), 0 if last is None else last + 1)
        session.add(ItineraryItem(tour_id=tour.id, updated_by=viewer.user_id, updated_at=now(), **values))
        tour.version += 1
        _itinerary_changed(session, tour)
    session.flush()
    return itinerary(session, viewer, tour)


# ---------------------------------------------------------------- budget

# The tour budget moved to the independent ``app.ledgers`` module (Features/Cost-Splitter-System-Design.md,
# AM-7). The Budget tab reads the tour's linked ledger; the tables of migration 0024 are read-only since
# 0026_ledgers and are dropped one release later.
