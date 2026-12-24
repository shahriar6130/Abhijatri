"""Private trips and the trip planning tools (TourMate TM-F20 to TM-F24, TM-F26, TM-F32).

- **Private trips (TM-F20, TM-D1 as recommended).** A tour with ``mode = PRIVATE_TRIP``: invite-only, never in
  Find Tours or code lookup, open to members with a verified email (``policy.user_access``), and created by
  someone who declares they are 18 or over (a verified identity showing otherwise is refused). It lives in
  ``RECRUITING`` until its creator confirms it; discussion, budget and safety are open from creation (TM-D7).
  There is no minimum, deadline or At Risk rule; on its start date an unconfirmed trip is confirmed and starts.
  It becomes an open tour only through ``convert`` and only when every member passes the open-tour gate
  (AC-TM-12).
- **Invite links.** 256 random bits, shown once; only an HMAC is stored (keyed, so a database copy alone
  cannot test guesses). The token travels in a request body, never a URL path, so it reaches no server log.
  Every unusable token answers the same ``404 TRIP_LINK_INVALID``; failures are rate-limited per member.
- **Estimate (TM-F21, TM-D2).** The trip keeps its own planner snapshot. It never changes by itself (AC-TM-13);
  itinerary and key-detail changes mark it stale (AC-TM-16) until it is recalculated.
- **Date poll (TM-F22).** Applying the winning range goes through ``service.update_draft``, so the key-detail
  rules of VUI 7.6 (creator only, 72-hour window, notice) apply unchanged (AC-TM-14).
- **Bookings and checklist (TM-F23, TM-F24).** No prices, payment data or files; titles and references are
  refused when they look like a card, bank or mobile-wallet number (AC-TM-19).
- **Calendar (TM-F32).** An RFC 5545 file in Asia/Dhaka time (AC-TM-20).

Every write locks the tour row first (the module-wide lock order) and refuses suspended or finished tours.
"""

import re
import secrets
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

from pydantic import ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import crypto
from app.admin import audit
from app.config import get_settings
from app.errors import ApiError, _field_code
from app.models import Destination, User
from app.tours import policy, service
from app.tours.models import (
    ItineraryItem,
    MeetingPoint,
    Tour,
    TourDestination,
    TourMember,
    TripBooking,
    TripChecklistItem,
    TripEstimate,
    TripInviteLink,
    TripPoll,
    TripPollOption,
    TripPollVote,
)
from app.tours.policy import Viewer, dhaka_today, now, start_instant

LINK_LABEL = "trip_invite_link"
LINKS_ACTIVE_PER_TRIP = 10
LINKS_PER_DAY = 20
BOOKINGS_PER_TRIP = 100
SHARED_ITEMS_PER_TRIP = 100
OWN_ITEMS_PER_MEMBER = 50
POLLS_PER_TRIP = 20
PLANNING_STATES = ("RECRUITING", "CONFIRMED")  # dates and plans can still change
_BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
# AC-TM-19: ten or more digits in a row, allowing spaces, dots and dashes between them: a card (13-19 digits),
# a bank account (10-17) or a mobile wallet (11, or 13 with 880). Booking codes are short or alphanumeric.
ACCOUNT_LIKE = re.compile(r"(?:\d[\s\-.]?){9}\d")


def _invalid(field: str, code: str) -> ApiError:
    return ApiError("VALIDATION_FAILED", field_errors=[{"field": field, "code": code}])


def _no_payment_numbers(field: str, value: str | None) -> None:
    if value and ACCOUNT_LIKE.search(value.translate(_BANGLA_DIGITS)):
        raise _invalid(field, "LOOKS_LIKE_ACCOUNT_NUMBER")


def _active_member(session: Session, viewer: Viewer, tour: Tour) -> TourMember:
    member = policy.membership(session, tour.id, viewer.user_id)
    if member is None or member.state != "ACTIVE":
        raise ApiError("NOT_FOUND")
    return member


def _planning_open(tour: Tour) -> None:
    """Plans change only before the trip starts and never while suspended."""
    if tour.suspended_at is not None:
        raise ApiError("TOUR_SUSPENDED")
    if tour.lifecycle not in PLANNING_STATES:
        raise ApiError("TRANSITION_NOT_ALLOWED")


def _writable(tour: Tour) -> None:
    """Bookings and the checklist stay usable while the trip runs."""
    if tour.suspended_at is not None:
        raise ApiError("TOUR_SUSPENDED")
    if tour.lifecycle not in policy.LIVE_LIFECYCLES:
        raise ApiError("TRANSITION_NOT_ALLOWED")


def _locked(session: Session, viewer: Viewer, tour: Tour, action: str) -> tuple[Tour, TourMember]:
    tour = policy.locked_tour(session, tour.id)
    member = policy.require(policy.membership(session, tour.id, viewer.user_id), action)
    policy.require_unrestricted(viewer)
    return tour, member


# ======================================================================================
# private trips (TM-F20)
# ======================================================================================


def create_trip(session: Session, viewer: Viewer, body: dict[str, Any]) -> Tour:
    if body.get("confirm_adult") is not True:
        raise _invalid("confirm_adult", "REQUIRED")  # TM-D1: creators stay 18+
    if viewer.verified and not viewer.adult:
        raise ApiError("ADULT_REQUIRED")  # a verified identity that shows under 18 overrides the declaration
    policy.require_unrestricted(viewer)
    settings = get_settings()
    session.scalar(select(User.id).where(User.id == viewer.user_id).with_for_update())  # count, then insert, one at a time
    active = session.scalar(
        select(func.count()).select_from(Tour).where(Tour.creator_id == viewer.user_id, Tour.mode == "PRIVATE_TRIP", Tour.lifecycle.in_(PLANNING_STATES))
    ) or 0
    if active >= settings.tours_active_per_user:
        raise ApiError("TOUR_LIMIT_REACHED")
    today_count = session.scalar(
        select(func.count()).select_from(Tour).where(Tour.creator_id == viewer.user_id, Tour.mode == "PRIVATE_TRIP", Tour.created_at > now() - timedelta(days=1))
    ) or 0
    if today_count >= settings.tours_publish_per_day:
        raise ApiError("RATE_LIMITED", headers={"Retry-After": "86400"})
    try:
        start = date.fromisoformat(str(body.get("start_date")))
    except ValueError as error:
        raise _invalid("start_date", "INVALID_FORMAT") from error
    if start < dhaka_today():
        raise _invalid("start_date", "IN_THE_PAST")
    today = dhaka_today()
    tour = Tour(
        id=uuid.uuid4(), public_id=policy.new_public_id(today.year), creator_id=viewer.user_id, lifecycle="RECRUITING", mode="PRIVATE_TRIP",
        policy="INVITE_ONLY", recruitment="CLOSED", recruitment_choice="CLOSED", seats_taken=1, min_members=2,
        start_date=start, end_date=start, recruit_deadline=start_instant(start) - timedelta(hours=24), title="",
    )
    session.add(tour)
    fields = {k: body[k] for k in ("title", "description", "destinations", "start_date", "end_date", "max_members") if k in body}
    service._apply_fields(session, tour, fields | {"policy": "INVITE_ONLY"}, creating=True)  # noqa: SLF001
    session.add(TourMember(tour_id=tour.id, user_id=viewer.user_id, role="CREATOR", joined_via="CREATED"))
    for _ in range(5):
        try:
            with session.begin_nested():
                session.flush()
            break
        except IntegrityError:
            tour.public_id = policy.new_public_id(today.year)
    service.open_modules(session, tour)
    service._sync_ledger(session, tour)  # noqa: SLF001  # the budget ledger opens with the trip (TM-D7)
    service.system_message(session, tour, "TRIP_CREATED")
    audit.record(session, actor=None, action="tour.created", target_type="tour", target_id=tour.id, metadata={"by": str(viewer.user_id), "mode": "PRIVATE_TRIP"})
    return tour


def _private_trip(tour: Tour) -> None:
    if not service.private(tour):
        raise ApiError("NOT_FOUND")


def _link_view(row: TripInviteLink) -> dict[str, Any]:
    moment = now()
    state = "REVOKED" if row.revoked_at else ("EXPIRED" if row.expires_at <= moment else ("USED_UP" if row.uses >= row.max_uses else "ACTIVE"))
    return {"id": str(row.id), "state": state, "uses": row.uses, "max_uses": row.max_uses, "expires_at": row.expires_at.isoformat(), "created_at": row.created_at.isoformat()}


def create_link(session: Session, viewer: Viewer, tour: Tour, body: dict[str, Any]) -> dict[str, Any]:
    _private_trip(tour)
    tour, _ = _locked(session, viewer, tour, "trip.invite_link")
    _planning_open(tour)
    moment = now()
    active = session.scalar(
        select(func.count()).select_from(TripInviteLink).where(
            TripInviteLink.tour_id == tour.id, TripInviteLink.revoked_at.is_(None), TripInviteLink.expires_at > moment, TripInviteLink.uses < TripInviteLink.max_uses
        )
    ) or 0
    if active >= LINKS_ACTIVE_PER_TRIP:
        raise _invalid("link", "TOO_MANY_ACTIVE")
    today_count = session.scalar(select(func.count()).select_from(TripInviteLink).where(TripInviteLink.tour_id == tour.id, TripInviteLink.created_at > moment - timedelta(days=1))) or 0
    if today_count >= LINKS_PER_DAY:
        raise ApiError("RATE_LIMITED", headers={"Retry-After": "3600"})
    token = secrets.token_urlsafe(32)
    expires = min(moment + timedelta(days=int(body.get("expires_in_days") or 7)), policy.end_instant(tour.start_date))
    row = TripInviteLink(
        tour_id=tour.id, token_hash=crypto.digest(LINK_LABEL, crypto.current_key_id(), token), max_uses=int(body.get("max_uses") or 10),
        expires_at=expires, created_by=viewer.user_id, created_at=moment,
    )
    session.add(row)
    session.flush()
    url = f"{get_settings().frontend_base_url.rstrip('/')}/trips/join#{token}"  # a fragment: never sent to a server
    return {"link": _link_view(row), "token": token, "url": url, "expires_at": row.expires_at.isoformat()}


def list_links(session: Session, viewer: Viewer, tour: Tour) -> dict[str, Any]:
    _private_trip(tour)
    policy.require(policy.membership(session, tour.id, viewer.user_id), "trip.invite_link")
    rows = session.scalars(select(TripInviteLink).where(TripInviteLink.tour_id == tour.id).order_by(TripInviteLink.created_at.desc()).limit(50))
    return {"items": [_link_view(r) for r in rows]}


def revoke_link(session: Session, viewer: Viewer, tour: Tour, link_id: uuid.UUID) -> dict[str, Any]:
    _private_trip(tour)
    tour, _ = _locked(session, viewer, tour, "trip.invite_link")
    row = session.scalar(select(TripInviteLink).where(TripInviteLink.id == link_id, TripInviteLink.tour_id == tour.id).with_for_update())
    if row is None:
        raise ApiError("NOT_FOUND")
    if row.revoked_at is None:
        row.revoked_at = now()  # revoking twice is harmless: the link is revoked either way
    session.flush()
    return {"link": _link_view(row)}


def _find_link(session: Session, token: str, *, lock: bool) -> TripInviteLink | None:
    hashes = [value for _, value in crypto.candidate_digests(LINK_LABEL, token)]
    query = select(TripInviteLink).where(TripInviteLink.token_hash.in_(hashes))
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    return session.scalar(query)


def join_by_link(session: Session, viewer: Viewer, token: str, factory: Any) -> Tour:
    """Join a private trip with a share link. A member who is already in the trip just gets it back."""
    from app.abuse import Rule, hit, peek

    rule = Rule("trip_link_failures", 3600, get_settings().tour_code_failures_per_hour)
    key = viewer.user_id.bytes
    wait = peek(factory, rule, key)
    if wait is not None:
        raise ApiError("RATE_LIMITED", headers={"Retry-After": str(wait)})

    def refuse() -> ApiError:
        hit(factory, rule, key)  # counted in its own transaction: a refusal still counts
        return ApiError("TRIP_LINK_INVALID")

    head = _find_link(session, token, lock=False)
    if head is None:
        raise refuse()
    tour = policy.locked_tour(session, head.tour_id)  # tour first, then the link
    link = _find_link(session, token, lock=True)
    if link is None or link.tour_id != tour.id:
        raise refuse()
    member = session.scalar(select(TourMember).where(TourMember.tour_id == tour.id, TourMember.user_id == viewer.user_id).order_by(TourMember.joined_at.desc()).limit(1))
    if member is not None and member.state in ("ACTIVE", "INACTIVE"):
        return tour  # already in: opening the link again changes nothing and uses nothing
    if link.revoked_at is not None or link.expires_at <= now() or link.uses >= link.max_uses:
        raise refuse()
    if not service.private(tour) or tour.lifecycle not in PLANNING_STATES or tour.suspended_at is not None:
        raise refuse()
    if member is not None:
        raise ApiError("REQUEST_NOT_ALLOWED")  # left or removed: an organiser must decide, not an old link
    policy.require_unrestricted(viewer)
    if policy.blocked_between(session, viewer.user_id, policy.active_member_ids(session, tour.id)):
        raise refuse()  # never says who blocked whom (AC-11)
    if tour.seats_taken + 1 > tour.max_members:
        raise ApiError("TOUR_FULL")
    if service._overlapping(session, viewer.user_id, tour.start_date, tour.end_date):  # noqa: SLF001
        raise ApiError("DATE_OVERLAP")
    link.uses += 1
    service._join(session, tour, viewer.user_id, seats=1, companions=None, via="LINK", approved_by=link.created_by)  # noqa: SLF001
    return tour


def confirm_trip(session: Session, viewer: Viewer, tour: Tour) -> Tour:
    _private_trip(tour)
    tour, _ = _locked(session, viewer, tour, "trip.confirm")
    if tour.suspended_at is not None:
        raise ApiError("TOUR_SUSPENDED")
    if tour.lifecycle != "RECRUITING":
        raise ApiError("TRANSITION_NOT_ALLOWED")
    service.confirm(session, tour)
    tour.version += 1
    tour.updated_at = now()
    service._sync_ledger(session, tour)  # noqa: SLF001
    return tour


def convert_trip(session: Session, viewer: Viewer, tour: Tour, *, accept_rules: bool) -> Tour:
    """A private trip becomes an open, recruiting tour (AC-TM-12). Every member is checked against the
    open-tour gate inside the tour lock; the creator passed it in the route."""
    _private_trip(tour)
    tour, _ = _locked(session, viewer, tour, "trip.confirm")
    if tour.suspended_at is not None:
        raise ApiError("TOUR_SUSPENDED")
    if tour.lifecycle != "RECRUITING":
        raise ApiError("TRANSITION_NOT_ALLOWED")  # a confirmed trip stays private
    if not accept_rules:
        raise _invalid("accept_rules", "REQUIRED")
    if tour.start_date < dhaka_today() + timedelta(days=3):
        raise _invalid("start_date", "TOO_SOON")  # the same 3 days to recruit as publishing (5.1)
    failing = 0
    for user_id in policy.active_member_ids(session, tour.id):
        person = policy.viewer_for(session, user_id)
        if not person.verified or not person.adult or person.restricted:
            failing += 1
    if failing:
        raise ApiError("TRIP_NOT_CONVERTIBLE", details={"members_not_eligible": failing})  # a count, never names
    moment = now()
    tour.mode = "OPEN_TOUR"
    tour.recruit_deadline = start_instant(tour.start_date) - timedelta(days=3)
    if tour.recruit_deadline <= moment:
        tour.recruit_deadline = start_instant(tour.start_date) - timedelta(hours=24)
    tour.recruitment = tour.recruitment_choice = "OPEN"
    tour.published_at = tour.accepted_rules_at = moment
    tour.code = service._unique_code(session)  # noqa: SLF001
    tour.version += 1
    tour.updated_at = moment
    session.execute(update(TripInviteLink).where(TripInviteLink.tour_id == tour.id, TripInviteLink.revoked_at.is_(None)).values(revoked_at=moment))
    session.flush()
    service._after_seats_change(session, tour)  # noqa: SLF001  # confirmed at once when the minimum is met
    service._record(session, viewer.user_id, tour, "converted")  # noqa: SLF001
    service._emit(session, "tour.published", tour, {"creator_id": str(viewer.user_id)})  # noqa: SLF001
    audit.record(session, actor=None, action="tour.converted", target_type="tour", target_id=tour.id, metadata={"by": str(viewer.user_id)})
    return tour


# ======================================================================================
# estimate snapshot (TM-F21)
# ======================================================================================


def mark_estimate_stale(session: Session, tour: Tour) -> None:
    session.execute(update(TripEstimate).where(TripEstimate.tour_id == tour.id, TripEstimate.stale.is_(False)).values(stale=True, version=TripEstimate.version + 1))


def _estimate_view(session: Session, row: TripEstimate | None) -> dict[str, Any]:
    if row is None:
        return {"estimate": None, "inputs": None, "stale": False, "version": 0}
    from app.planner import catalogue

    try:
        current = catalogue.load(session, uuid.UUID(str(row.inputs["destination_id"]))).version
    except Exception:  # the catalogue is gone or unreadable: say nothing rather than guess
        current = None
    return {
        "estimate": row.estimate,
        "inputs": row.inputs,
        "stale": row.stale,
        "catalogue_changed": None if current is None else current != row.catalogue_version,
        "rules_version": row.rules_version,
        "catalogue_version": row.catalogue_version,
        "calculated_at": row.calculated_at.isoformat(),
        "version": row.version,
    }


def get_estimate(session: Session, viewer: Viewer, tour: Tour) -> dict[str, Any]:
    _active_member(session, viewer, tour)
    return _estimate_view(session, session.get(TripEstimate, tour.id))


def _calculate(session: Session, tour: Tour, trip: dict[str, Any]) -> Any:
    from app.planner import schemas as planner_schemas
    from app.planner import service as planner

    destinations = [str(d) for d in session.scalars(select(TourDestination.destination_id).where(TourDestination.tour_id == tour.id).order_by(TourDestination.position))]
    inputs = {
        "destination_id": destinations[0] if destinations else None,
        "start_date": tour.start_date.isoformat(),
        "days": (tour.end_date - tour.start_date).days + 1,
        "party": max(tour.seats_taken, 1),
        **trip,
    }
    if str(inputs.get("destination_id")) not in destinations:
        raise _invalid("trip.destination_id", "NOT_IN_TOUR")
    try:
        request = planner_schemas.EstimateRequest.model_validate(inputs)
    except ValidationError as error:
        problems = [{"field": ".".join(["trip", *(str(p) for p in e.get("loc", ()))]), "code": _field_code(dict(e))} for e in error.errors()]
        raise ApiError("VALIDATION_FAILED", field_errors=problems) from error
    return request, planner.calculate(session, request)


def put_estimate(session: Session, viewer: Viewer, tour: Tour, trip: dict[str, Any], expected_version: int | None) -> dict[str, Any]:
    tour, _ = _locked(session, viewer, tour, "trip.estimate")
    _planning_open(tour)
    row = session.scalar(select(TripEstimate).where(TripEstimate.tour_id == tour.id).with_for_update())
    if expected_version is not None and expected_version != (row.version if row else 0):
        raise ApiError("STALE_VERSION", details={"current_version": row.version if row else 0})
    request, result = _calculate(session, tour, trip)
    values = {
        "inputs": request.model_dump(mode="json"), "estimate": result.model_dump(mode="json"), "rules_version": result.rules_version,
        "catalogue_version": result.catalogue_version, "calculated_at": now(), "calculated_by": viewer.user_id, "stale": False,
    }
    if row is None:
        row = TripEstimate(tour_id=tour.id, version=1, **values)
        session.add(row)
    else:
        for name, value in values.items():
            setattr(row, name, value)
        row.version += 1
    session.flush()
    return _estimate_view(session, row)


def recalculate(session: Session, viewer: Viewer, tour: Tour, expected_version: int | None) -> dict[str, Any]:
    """Re-run the saved inputs against today's catalogue, with the trip's current dates and party size."""
    tour, _ = _locked(session, viewer, tour, "trip.estimate")
    _planning_open(tour)
    row = session.scalar(select(TripEstimate).where(TripEstimate.tour_id == tour.id).with_for_update())
    if row is None:
        raise ApiError("NOT_FOUND")
    if expected_version is not None and expected_version != row.version:
        raise ApiError("STALE_VERSION", details={"current_version": row.version})
    previous = dict(row.estimate)
    saved = {k: v for k, v in row.inputs.items() if k not in ("start_date", "days", "nights", "party", "traveller_types", "vehicle_days")}
    result = put_estimate(session, viewer, tour, saved, None)
    return result | {"previous_display_total": previous.get("display_total")}


# ======================================================================================
# date polls (TM-F22)
# ======================================================================================


def _poll_view(session: Session, poll: TripPoll, viewer_id: uuid.UUID) -> dict[str, Any]:
    options = list(session.scalars(select(TripPollOption).where(TripPollOption.poll_id == poll.id).order_by(TripPollOption.position)))
    votes = list(session.scalars(select(TripPollVote).where(TripPollVote.poll_id == poll.id)))
    out = []
    for option in options:
        mine = [v.vote for v in votes if v.option_id == option.id and v.user_id == viewer_id]
        counts = {kind: sum(1 for v in votes if v.option_id == option.id and v.vote == kind) for kind in ("YES", "MAYBE", "NO")}
        out.append({"id": str(option.id), "start_date": option.start_date.isoformat(), "end_date": option.end_date.isoformat(), "counts": counts, "your_vote": mine[0] if mine else None})
    return {
        "id": str(poll.id),
        "question": poll.question,
        "open": poll.closed_at is None,
        "closed_at": poll.closed_at.isoformat() if poll.closed_at else None,
        "applied_option_id": str(poll.applied_option_id) if poll.applied_option_id else None,
        "options": out,
        "created_at": poll.created_at.isoformat(),
    }


def list_polls(session: Session, viewer: Viewer, tour: Tour) -> dict[str, Any]:
    _active_member(session, viewer, tour)
    polls = session.scalars(select(TripPoll).where(TripPoll.tour_id == tour.id).order_by(TripPoll.created_at.desc()).limit(POLLS_PER_TRIP))
    return {"items": [_poll_view(session, p, viewer.user_id) for p in polls]}


def create_poll(session: Session, viewer: Viewer, tour: Tour, body: dict[str, Any]) -> dict[str, Any]:
    tour, _ = _locked(session, viewer, tour, "trip.poll_manage")
    _planning_open(tour)
    options = body.get("options") or []
    ranges: list[tuple[date, date]] = []
    for index, raw in enumerate(options):
        start, end = date.fromisoformat(str(raw["start_date"])), date.fromisoformat(str(raw["end_date"]))
        if end < start or (end - start).days > 30:
            raise _invalid(f"options.{index}.end_date", "OUT_OF_RANGE")
        if start <= dhaka_today():
            raise _invalid(f"options.{index}.start_date", "TOO_SOON")
        if (start, end) in ranges:
            raise _invalid(f"options.{index}", "DUPLICATE")
        ranges.append((start, end))
    if not 2 <= len(ranges) <= 5:
        raise _invalid("options", "COUNT")
    total = session.scalar(select(func.count()).select_from(TripPoll).where(TripPoll.tour_id == tour.id)) or 0
    if total >= POLLS_PER_TRIP:
        raise _invalid("poll", "TOO_MANY")
    poll = TripPoll(tour_id=tour.id, question=(str(body.get("question") or "").strip()[:200] or None), created_by=viewer.user_id, created_at=now())
    session.add(poll)
    try:
        with session.begin_nested():
            session.flush()  # the partial unique index allows one open poll per trip
    except IntegrityError as error:
        raise ApiError("POLL_ALREADY_OPEN") from error
    for position, (start, end) in enumerate(ranges):
        session.add(TripPollOption(poll_id=poll.id, position=position, start_date=start, end_date=end))
    session.flush()
    service.system_message(session, tour, "DATE_POLL_OPEN")
    return _poll_view(session, poll, viewer.user_id)


def _poll(session: Session, tour: Tour, poll_id: uuid.UUID) -> TripPoll:
    poll = session.scalar(select(TripPoll).where(TripPoll.id == poll_id, TripPoll.tour_id == tour.id).with_for_update())
    if poll is None:
        raise ApiError("NOT_FOUND")
    return poll


def vote(session: Session, viewer: Viewer, tour: Tour, poll_id: uuid.UUID, option_id: uuid.UUID, choice: str) -> dict[str, Any]:
    tour, _ = _locked(session, viewer, tour, "trip.poll_vote")
    _planning_open(tour)
    poll = _poll(session, tour, poll_id)
    if poll.closed_at is not None:
        raise ApiError("POLL_CLOSED")
    option = session.get(TripPollOption, option_id)
    if option is None or option.poll_id != poll.id:
        raise _invalid("option_id", "NOT_IN_POLL")
    row = session.get(TripPollVote, (option.id, viewer.user_id))
    if row is None:
        session.add(TripPollVote(option_id=option.id, poll_id=poll.id, user_id=viewer.user_id, vote=choice, updated_at=now()))
    else:
        row.vote, row.updated_at = choice, now()  # voting again changes the vote; it never adds a second one
    session.flush()
    return _poll_view(session, poll, viewer.user_id)


def close_poll(session: Session, viewer: Viewer, tour: Tour, poll_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:
    tour, _ = _locked(session, viewer, tour, "trip.poll_manage")
    poll = _poll(session, tour, poll_id)
    if poll.closed_at is not None:
        raise ApiError("POLL_CLOSED")
    poll.closed_at = now()
    if body.get("apply"):
        _planning_open(tour)
        option = session.get(TripPollOption, body.get("option_id")) if body.get("option_id") else None
        if option is None or option.poll_id != poll.id:
            raise _invalid("option_id", "NOT_IN_POLL")
        # The key-detail rules of VUI 7.6 apply unchanged: creator only, notice and 72-hour window (AC-TM-14).
        service.update_draft(session, viewer, tour, {"start_date": option.start_date.isoformat(), "end_date": option.end_date.isoformat()}, body.get("expected_version"))
        poll.applied_option_id = option.id
    session.flush()
    return _poll_view(session, poll, viewer.user_id)


# ======================================================================================
# bookings (TM-F23)
# ======================================================================================


def _booking_view(row: TripBooking, names: dict[uuid.UUID, str]) -> dict[str, Any]:
    return {
        "id": str(row.id), "kind": row.kind, "title": row.title, "status": row.status, "reference": row.reference,
        "for_date": row.for_date.isoformat() if row.for_date else None,
        "assignee_member_id": str(row.assignee_member_id) if row.assignee_member_id else None,
        "assignee": names.get(row.assignee_member_id) if row.assignee_member_id else None,
        "version": row.version, "updated_at": row.updated_at.isoformat(),
    }


def _member_names(session: Session, tour: Tour) -> dict[uuid.UUID, str]:
    rows = session.execute(select(TourMember.id, User.display_name).join(User, User.id == TourMember.user_id).where(TourMember.tour_id == tour.id))
    return {member_id: policy.first_name(name) for member_id, name in rows}


def list_bookings(session: Session, viewer: Viewer, tour: Tour) -> dict[str, Any]:
    member = _active_member(session, viewer, tour)
    rows = session.scalars(select(TripBooking).where(TripBooking.tour_id == tour.id).order_by(TripBooking.for_date.nulls_last(), TripBooking.created_at))
    names = _member_names(session, tour)
    return {"items": [_booking_view(r, names) for r in rows], "can_edit": policy.can(member.role, "trip.bookings_manage")}


def _booking_fields(session: Session, tour: Tour, row: TripBooking, body: dict[str, Any]) -> None:
    if "title" in body:
        title = str(body.get("title") or "").strip()
        if not 2 <= len(title) <= 120:
            raise _invalid("title", "LENGTH")
        _no_payment_numbers("title", title)
        row.title = title
    if "reference" in body:
        reference = str(body.get("reference") or "").strip() or None
        _no_payment_numbers("reference", reference)
        row.reference = reference
    for field in ("kind", "status"):
        if field in body and body[field] is not None:
            setattr(row, field, body[field])
    if "for_date" in body:
        value = date.fromisoformat(str(body["for_date"])) if body.get("for_date") else None
        if value is not None and not (tour.start_date - timedelta(days=30) <= value <= tour.end_date):
            raise _invalid("for_date", "OUT_OF_RANGE")
        row.for_date = value
    if "assignee_member_id" in body:
        assignee = body.get("assignee_member_id")
        if assignee is not None:
            member = session.get(TourMember, uuid.UUID(str(assignee)))
            if member is None or member.tour_id != tour.id or member.state != "ACTIVE":
                raise _invalid("assignee_member_id", "NOT_A_MEMBER")
            row.assignee_member_id = member.id
        else:
            row.assignee_member_id = None


def create_booking(session: Session, viewer: Viewer, tour: Tour, body: dict[str, Any]) -> dict[str, Any]:
    tour, _ = _locked(session, viewer, tour, "trip.bookings_manage")
    _writable(tour)
    count = session.scalar(select(func.count()).select_from(TripBooking).where(TripBooking.tour_id == tour.id)) or 0
    if count >= BOOKINGS_PER_TRIP:
        raise _invalid("booking", "TOO_MANY")
    moment = now()
    row = TripBooking(tour_id=tour.id, kind=body["kind"], title="", status=body.get("status") or "TODO", created_by=viewer.user_id, created_at=moment, updated_at=moment)
    _booking_fields(session, tour, row, body)
    session.add(row)
    session.flush()
    return _booking_view(row, _member_names(session, tour))


def _booking(session: Session, tour: Tour, booking_id: uuid.UUID) -> TripBooking:
    row = session.scalar(select(TripBooking).where(TripBooking.id == booking_id, TripBooking.tour_id == tour.id).with_for_update())
    if row is None:
        raise ApiError("NOT_FOUND")
    return row


def edit_booking(session: Session, viewer: Viewer, tour: Tour, booking_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:
    tour, _ = _locked(session, viewer, tour, "trip.bookings_manage")
    _writable(tour)
    row = _booking(session, tour, booking_id)
    if body.get("expected_version") != row.version:
        raise ApiError("STALE_VERSION", details={"current_version": row.version})
    _booking_fields(session, tour, row, {k: v for k, v in body.items() if k != "expected_version"})
    row.version += 1
    row.updated_at = now()
    session.flush()
    return _booking_view(row, _member_names(session, tour))


def delete_booking(session: Session, viewer: Viewer, tour: Tour, booking_id: uuid.UUID) -> dict[str, Any]:
    tour, _ = _locked(session, viewer, tour, "trip.bookings_manage")
    _writable(tour)
    session.delete(_booking(session, tour, booking_id))
    session.flush()
    return {"deleted": True}


# ======================================================================================
# checklist (TM-F24)
# ======================================================================================


def _item_view(row: TripChecklistItem) -> dict[str, Any]:
    return {
        "id": str(row.id), "title": row.title, "shared": row.member_id is None, "position": row.position,
        "done": row.done_at is not None, "done_at": row.done_at.isoformat() if row.done_at else None, "version": row.version,
    }


def list_checklist(session: Session, viewer: Viewer, tour: Tour) -> dict[str, Any]:
    """Shared items and the viewer's own items; another member's own items are never shown."""
    member = _active_member(session, viewer, tour)
    rows = session.scalars(
        select(TripChecklistItem)
        .where(TripChecklistItem.tour_id == tour.id, (TripChecklistItem.member_id.is_(None)) | (TripChecklistItem.member_id == member.id))
        .order_by(TripChecklistItem.member_id.nulls_first(), TripChecklistItem.position, TripChecklistItem.created_at)
    )
    return {"items": [_item_view(r) for r in rows], "can_edit_shared": policy.can(member.role, "trip.checklist_shared")}


def _clean_title(raw: Any) -> str:
    title = str(raw or "").strip()
    if not 2 <= len(title) <= 120:
        raise _invalid("title", "LENGTH")
    _no_payment_numbers("title", title)
    return title


def create_item(session: Session, viewer: Viewer, tour: Tour, body: dict[str, Any]) -> dict[str, Any]:
    shared = bool(body.get("shared"))
    tour, member = _locked(session, viewer, tour, "trip.checklist_shared" if shared else "trip.checklist_own")
    _writable(tour)
    owner = None if shared else member.id
    count = session.scalar(
        select(func.count()).select_from(TripChecklistItem).where(
            TripChecklistItem.tour_id == tour.id, TripChecklistItem.member_id.is_(None) if shared else TripChecklistItem.member_id == member.id
        )
    ) or 0
    if count >= (SHARED_ITEMS_PER_TRIP if shared else OWN_ITEMS_PER_MEMBER):
        raise _invalid("item", "TOO_MANY")
    row = TripChecklistItem(tour_id=tour.id, member_id=owner, title=_clean_title(body.get("title")), position=count, created_by=viewer.user_id, created_at=now())
    session.add(row)
    session.flush()
    return _item_view(row)


def _item(session: Session, tour: Tour, member: TourMember, item_id: uuid.UUID) -> TripChecklistItem:
    row = session.scalar(select(TripChecklistItem).where(TripChecklistItem.id == item_id, TripChecklistItem.tour_id == tour.id).with_for_update())
    if row is None or (row.member_id is not None and row.member_id != member.id):
        raise ApiError("NOT_FOUND")  # another member's own item does not exist for this viewer
    return row


def edit_item(session: Session, viewer: Viewer, tour: Tour, item_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:
    tour, member = _locked(session, viewer, tour, "trip.checklist_own")
    _writable(tour)
    row = _item(session, tour, member, item_id)
    if body.get("expected_version") != row.version:
        raise ApiError("STALE_VERSION", details={"current_version": row.version})
    editing = {"title", "position"} & {k for k, v in body.items() if v is not None}
    if row.member_id is None and editing and not policy.can(member.role, "trip.checklist_shared"):
        raise ApiError("FORBIDDEN")  # anyone ticks a shared item; only organisers reword or reorder it
    if body.get("title") is not None:
        row.title = _clean_title(body["title"])
    if body.get("position") is not None:
        row.position = int(body["position"])
    if body.get("done") is not None:
        done = bool(body["done"])
        if done and row.done_at is None:
            row.done_at, row.done_by = now(), viewer.user_id
        elif not done:
            row.done_at, row.done_by = None, None
    row.version += 1
    session.flush()
    return _item_view(row)


def delete_item(session: Session, viewer: Viewer, tour: Tour, item_id: uuid.UUID) -> dict[str, Any]:
    tour, member = _locked(session, viewer, tour, "trip.checklist_own")
    _writable(tour)
    row = _item(session, tour, member, item_id)
    if row.member_id is None and not policy.can(member.role, "trip.checklist_shared"):
        raise ApiError("FORBIDDEN")
    session.delete(row)
    session.flush()
    return {"deleted": True}


# ======================================================================================
# calendar export (TM-F32, RFC 5545)
# ======================================================================================


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n")


def _fold(line: str) -> str:
    """Lines longer than 75 octets are folded (RFC 5545 3.1), never inside a UTF-8 character (Bangla text)."""
    out: list[str] = []
    current, size, limit = "", 0, 75
    for char in line:
        width = len(char.encode("utf-8"))
        if size + width > limit:
            out.append(current)
            current, size, limit = " ", 1, 75
        current += char
        size += width
    out.append(current)
    return "\r\n".join(out)


def _stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def calendar(session: Session, viewer: Viewer, tour: Tour) -> tuple[str, str]:
    """The trip as an all-day event (DTEND is exclusive), itinerary times and meeting points in Asia/Dhaka."""
    _active_member(session, viewer, tour)
    stamp = _stamp(now())
    names = {d.id: d.name_en for d in session.scalars(select(Destination).join(TourDestination, TourDestination.destination_id == Destination.id).where(TourDestination.tour_id == tour.id))}
    host = "abhijatri"
    lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Abhijatri//TourMate//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
        "BEGIN:VTIMEZONE", "TZID:Asia/Dhaka", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0600", "TZOFFSETTO:+0600", "TZNAME:+06", "END:STANDARD", "END:VTIMEZONE",
        "BEGIN:VEVENT",
        f"UID:{tour.public_id.lower()}@{host}",
        f"DTSTAMP:{stamp}",
        f"DTSTART;VALUE=DATE:{tour.start_date.strftime('%Y%m%d')}",
        f"DTEND;VALUE=DATE:{(tour.end_date + timedelta(days=1)).strftime('%Y%m%d')}",
        f"SUMMARY:{_escape(tour.title)}",
    ]
    if names:
        lines.append(f"LOCATION:{_escape(', '.join(sorted(names.values())))}")
    if tour.description:
        lines.append(f"DESCRIPTION:{_escape(tour.description)}")
    lines.append("STATUS:" + ("CANCELLED" if tour.lifecycle == "CANCELLED" else ("CONFIRMED" if tour.confirmed_at else "TENTATIVE")))
    lines.append("END:VEVENT")
    for item in session.scalars(select(ItineraryItem).where(ItineraryItem.tour_id == tour.id, ItineraryItem.starts_at.is_not(None)).order_by(ItineraryItem.day, ItineraryItem.position)):
        day = tour.start_date + timedelta(days=item.day - 1)
        start = datetime.combine(day, item.starts_at)  # type: ignore[arg-type]
        lines += [
            "BEGIN:VEVENT", f"UID:item-{item.id}@{host}", f"DTSTAMP:{stamp}",
            f"DTSTART;TZID=Asia/Dhaka:{start.strftime('%Y%m%dT%H%M%S')}",
            f"DTEND;TZID=Asia/Dhaka:{(start + timedelta(hours=1)).strftime('%Y%m%dT%H%M%S')}",
            f"SUMMARY:{_escape(item.title)}",
        ]
        if item.destination_id in names:
            lines.append(f"LOCATION:{_escape(names[item.destination_id])}")
        if item.notes:
            lines.append(f"DESCRIPTION:{_escape(item.notes)}")
        lines.append("END:VEVENT")
    if policy.module_on("tours_safety") and policy.modules_open(tour):
        for point in session.scalars(select(MeetingPoint).where(MeetingPoint.tour_id == tour.id, MeetingPoint.meet_at.is_not(None)).order_by(MeetingPoint.meet_at)):
            meet = point.meet_at
            if meet is None:
                continue
            lines += [
                "BEGIN:VEVENT", f"UID:meet-{point.id}@{host}", f"DTSTAMP:{stamp}", f"DTSTART:{_stamp(meet)}",
                f"DTEND:{_stamp(meet + timedelta(minutes=30))}", f"SUMMARY:{_escape('Meet: ' + point.title)}", "END:VEVENT",
            ]
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold(line) for line in lines) + "\r\n", f"{tour.public_id}.ics"
