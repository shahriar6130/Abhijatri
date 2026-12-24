"""Member-facing Tours and TourMates HTTP API.

The service modules contain the invariants and locked transactions; this file is deliberately a thin transport
layer. Reads use the member session, writes also require the synchronizer CSRF token, and every response is
private.

- Every body is a Pydantic model (``app.tours.schemas``): a missing or malformed field is a 422 with
  ``field_errors``, never a 500 (C-01).
- The gate depends on the tour: an open tour needs a Verified Member aged 18+, a private trip a verified email
  (``policy.user_access``). Any failure is a 404, so a tour's existence is never revealed.
- Overdue time transitions are applied (``service.settle``) before anything else, because settling commits.
- A write sent with an ``Idempotency-Key`` is replayed, not repeated, when it is retried (AC-TM-04). Work done
  for a request never commits on its own; a refusal that must still be recorded uses ``txn.after_rollback``.
"""

import logging
import uuid
from collections import Counter
from collections.abc import Callable
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app import idempotency as idem
from app.abuse import CounterSessions
from app.auth.sessions import MemberPrincipal, Principal, require_csrf
from app.db import get_session
from app.errors import ApiError
from app.media import MediaRejected
from app.storage import StorageClient, StorageUnavailable, get_storage
from app.tours import (
    chat,
    chat_extras,
    invitations,
    planning,
    policy,
    reports,
    safety,
    search,
    service,
    txn,
    workspace,
)
from app.tours import schemas as S
from app.tours.models import Tour

DbSession = Annotated[Session, Depends(get_session)]
Writer = Annotated[Principal, Depends(require_csrf)]
Storage = Annotated[StorageClient, Depends(get_storage)]
IfMatch = Annotated[str | None, Header(alias="If-Match", description="Deprecated: send expected_version in the body (TM-D14).")]
logger = logging.getLogger(__name__)
LEGACY_CALLS: Counter[str] = Counter()  # L-01: legacy expense routes are removed after a release with none


def _private(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"  # trip links carry a token in the fragment


router = APIRouter(prefix="/api/v1", tags=["tours"], dependencies=[Depends(_private)])


def _commit[T](session: Session, work: Callable[[], T]) -> T:
    try:
        result = work()
        txn.discard(session)
        session.commit()
        return result
    except Exception:
        session.rollback()
        txn.run_after_rollback(session)
        raise


def _idempotent(
    session: Session,
    principal: Principal,
    key_header: str | None,
    endpoint: str,
    path: dict[str, Any],
    body: S.Body | dict[str, Any] | None,
    work: Callable[[], dict[str, Any]],
    status_code: int = 200,
    method: str = "POST",
) -> dict[str, Any] | JSONResponse:
    """Reserve or replay one member action. Without a key the write simply runs (older clients)."""
    key = idem.parse_key(key_header)
    fingerprint_body = body.fields() if isinstance(body, S.Body) else body
    try:
        claim = idem.begin(
            session,
            key=key,
            scope=idem.member_scope(principal.user.id),
            endpoint=endpoint,
            request_fingerprint=idem.fingerprint_json(method=method, path={k: str(v) for k, v in path.items()}, body=fingerprint_body),
        )
        if isinstance(claim, idem.Replay):
            session.rollback()
            return idem.replay_response(claim)
        result = work()
        txn.discard(session)
        idem.finish_json(session, claim, status_code, result)
        session.commit()
        return result
    except Exception:
        session.rollback()
        txn.run_after_rollback(session)
        raise


def _viewer(session: Session, principal: Principal, feature: str = "tours_core") -> policy.Viewer:
    return policy.access(session, principal, feature)


def _expected(raw: str | None, body_version: int | None = None) -> int | None:
    """``expected_version`` in the body (TM-D14) or the deprecated ``If-Match`` header; both must agree."""
    header = None
    if raw is not None:
        try:
            header = int(raw.strip().removeprefix("W/").strip('"'))
        except ValueError as error:
            raise ApiError("VALIDATION_FAILED", field_errors=[{"field": "If-Match", "code": "INVALID_VALUE"}]) from error
    if header is not None and body_version is not None and header != body_version:
        raise ApiError("VALIDATION_FAILED", field_errors=[{"field": "expected_version", "code": "CONFLICTS_WITH_IF_MATCH"}])
    return body_version if body_version is not None else header


def _open(session: Session, principal: Principal, public_id: str, feature: str = "tours_core", *, code: str | None = None) -> tuple[policy.Viewer, Tour]:
    """The tour, settled, behind the gate for its mode. Call before ``idem.begin`` or any write. ``code`` is the
    tour code the client was opened with; only the right code opens an invite-only tour, a wrong one is a 404."""
    tour = service.find_by_public_id(session, public_id)
    viewer = policy.user_access(session, principal.user, feature, tour.mode)
    tour = service.settle(session, tour.id, tour) or tour
    service.visible_or_404(session, viewer, tour, via_code=policy.code_matches(tour.code, code))
    return viewer, tour


def _request_result(item: Any) -> dict[str, Any]:
    return {"id": str(item.id), "state": item.state, "tour_id": str(item.tour_id)}


# Access, dashboard, preferences and discovery


@router.get("/tours/access")
def access_state(principal: MemberPrincipal, session: DbSession) -> dict[str, object]:
    return policy.access_state(session, principal)


@router.get("/me/tours")
def my_tours(principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    return service.dashboard(session, _viewer(session, principal))


@router.get("/me/travel-preferences")
def my_preferences(principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer = _viewer(session, principal)
    return search.get_preferences(session, viewer.user_id)


@router.put("/me/travel-preferences")
def put_preferences(body: S.PreferencesIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer = _viewer(session, principal)
    return _commit(session, lambda: search.put_preferences(session, viewer.user_id, body.fields()))


@router.put("/me/discovery")
def put_discovery(body: S.DiscoveryIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer = _viewer(session, principal, "tours_people")
    return _commit(session, lambda: search.put_discovery(session, viewer, body.fields()))


@router.get("/me/blocks")
def my_blocks(principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    return {"items": reports.blocks(session, _viewer(session, principal))}


@router.post("/me/blocks/{user_id}")
def block_user(user_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer = _viewer(session, principal)
    return _commit(session, lambda: reports.block(session, viewer, user_id))


@router.delete("/me/blocks/{user_id}")
def unblock_user(user_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer = _viewer(session, principal)
    return _commit(session, lambda: reports.unblock(session, viewer, user_id))


# Discovery and identifiers (declared before the public-id catch-all routes)

Sort = Literal["BEST", "SOONEST", "SEATS", "NEWEST"]
STARTS_WITHIN = (7, 14, 30, 60)  # VUI 10.1 chips
SEATS_LEFT = (1, 2, 4)


@router.get("/tours/search")
def find_tours(
    principal: MemberPrincipal,
    session: DbSession,
    destination: uuid.UUID | None = None,
    region: Annotated[str | None, Query(max_length=60)] = None,
    date_from: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")] = None,
    date_to: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")] = None,
    budget_min: Annotated[int | None, Query(ge=0, le=1_000_000, description="Taka per person per day")] = None,
    budget_max: Annotated[int | None, Query(ge=0, le=1_000_000, description="Taka per person per day")] = None,
    size: Literal["SMALL", "MEDIUM", "LARGE"] | None = None,
    policy_name: Annotated[Literal["OPEN", "WOMEN", "MEN", "FAMILY", "STUDENTS"] | None, Query(alias="policy")] = None,
    style: Annotated[str | None, Query(max_length=20)] = None,
    pace: Annotated[str | None, Query(max_length=20)] = None,
    activity: Annotated[list[str] | None, Query(max_length=10, description="Repeatable: any of them matches")] = None,
    activities: Annotated[str | None, Query(max_length=200, description="Comma list, same as repeating activity")] = None,
    status: Literal["RECRUITING", "CONFIRMED"] | None = None,
    starts_within: Annotated[int | None, Query(description="One of 7, 14, 30 or 60 days")] = None,
    seats_left: Annotated[int | None, Query(description="One of 1, 2 or 4 seats")] = None,
    departure_city: Annotated[str | None, Query(max_length=60)] = None,
    q: Annotated[str | None, Query(max_length=80)] = None,
    sort: Sort | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=480)] = 0,
) -> dict[str, Any]:
    """Every VUI 10.1 filter (B-01). ``budget_*`` compare per person per day, whatever basis a tour uses."""
    viewer = _viewer(session, principal)
    if date_from and date_to and date_to < date_from:
        raise ApiError("VALIDATION_FAILED", field_errors=[{"field": "date_to", "code": "BEFORE_DATE_FROM"}])
    if budget_min is not None and budget_max is not None and budget_max < budget_min:
        raise ApiError("VALIDATION_FAILED", field_errors=[{"field": "budget_max", "code": "BELOW_MINIMUM"}])
    for name, value, allowed in (("starts_within", starts_within, STARTS_WITHIN), ("seats_left", seats_left, SEATS_LEFT)):
        if value is not None and value not in allowed:
            raise ApiError("VALIDATION_FAILED", field_errors=[{"field": name, "code": "INVALID_VALUE"}])
    chosen = list(dict.fromkeys([*(activity or []), *[a.strip() for a in (activities or "").split(",") if a.strip()]]))
    filters = {k: v for k, v in {
        "destination": destination, "region": region, "date_from": date_from, "date_to": date_to, "budget_min": budget_min,
        "budget_max": budget_max, "size": size, "policy": policy_name, "style": style, "pace": pace, "activities": chosen,
        "status": status, "starts_within": starts_within, "seats_left": seats_left, "departure_city": departure_city,
        "q": q.strip() if q else None, "sort": sort,
    }.items() if v not in (None, "", [])}
    return search.find_tours(session, viewer, filters, limit=limit, offset=offset)


@router.get("/people/search")
def find_people(
    principal: MemberPrincipal,
    session: DbSession,
    counters: CounterSessions,
    tour_id: str | None = None,
    destination: str | None = None,
    age_band: str | None = None,
    division: str | None = None,
    style: str | None = None,
    pace: str | None = None,
    activity: str | None = None,
    language: str | None = None,
    sort: str | None = None,
) -> dict[str, Any]:
    viewer = _viewer(session, principal, "tours_people")
    selected = None
    if tour_id:
        _, selected = _open(session, principal, tour_id, "tours_people")
        if service.private(selected):
            raise ApiError("NOT_FOUND")  # Find People invites into open tours only
    filters = {k: v for k, v in {
        "destination": destination, "age_band": age_band, "division": division, "style": style, "pace": pace, "activity": activity, "language": language, "sort": sort,
    }.items() if v}
    return search.find_people(session, viewer, filters, tour=selected, factory=counters)


@router.get("/tours/by-code/{code}")
def by_code(code: str, principal: MemberPrincipal, session: DbSession, counters: CounterSessions) -> dict[str, Any]:
    viewer = _viewer(session, principal)
    tour = service.lookup_code(session, viewer, code, counters)
    return service.summary_view(session, tour, viewer, via_code=True)


# Tour lifecycle, membership and requests


@router.post("/tours", status_code=201)
def create_tour(body: S.TourFields, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer = _viewer(session, principal)

    def work() -> dict[str, Any]:
        tour = service.create_draft(session, viewer, body.fields())
        return service.workspace_view(session, tour, viewer)

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_CREATE, {}, body, work, 201)


@router.get("/tours/{public_id}/summary")
def tour_summary(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id)
    return service.summary_view(session, tour, viewer)


@router.get("/tours/{public_id}")
def tour_workspace(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id)
    return service.workspace_view(session, tour, viewer)


@router.patch("/tours/{public_id}")
def edit_tour(public_id: str, body: S.TourPatch, principal: Writer, session: DbSession, if_match: IfMatch = None, idempotency_key: idem.KeyHeader = None) -> Any:
    """Edit a draft or a live tour. Send ``expected_version`` (or ``If-Match``): a stale one is ``409
    STALE_VERSION`` with ``details.current_version`` (C-02)."""
    viewer, tour = _open(session, principal, public_id)
    expected = _expected(if_match, body.expected_version)

    def work() -> dict[str, Any]:
        updated = service.update_draft(session, viewer, tour, body.fields(), expected)
        return service.workspace_view(session, updated, viewer)

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_EDIT, {"public_id": public_id}, body, work, method="PATCH")


@router.delete("/tours/{public_id}")
def delete_tour(public_id: str, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id)

    def work() -> dict[str, Any]:
        service.delete_draft(session, viewer, tour)
        return {"deleted": True}

    return _commit(session, work)


@router.post("/tours/{public_id}/publish")
def publish_tour(public_id: str, body: S.PublishIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)

    def work() -> dict[str, Any]:
        locked = policy.locked_tour(session, tour.id)
        return service.workspace_view(session, service.publish(session, viewer, locked, accept_rules=body.accept_rules), viewer)

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_PUBLISH, {"public_id": public_id}, body, work)


@router.post("/tours/{public_id}/copy")
def copy_tour(public_id: str, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    _, tour = _open(session, principal, public_id)
    creator = _viewer(session, principal)  # a draft is an open tour: its creator needs the open-tour gate
    return _idempotent(
        session, principal, idempotency_key, idem.Endpoint.TOUR_CREATE, {"public_id": public_id, "copy": True}, None,
        lambda: service.workspace_view(session, service.copy_to_draft(session, creator, tour), creator), 201,
    )


@router.post("/tours/{public_id}/requests", status_code=201)
def request_join(public_id: str, body: S.JoinRequestIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, code=body.code)  # settles before the claim

    def work() -> dict[str, Any]:
        locked = policy.locked_tour(session, tour.id)  # one request at a time per tour: limits and blockers hold
        companions = [c.model_dump() for c in body.companions] if body.companions else None
        item = service.create_request(session, viewer, locked, answer=body.answer, message=body.message, accept_rules=body.accept_rules, companions=companions, code=body.code)
        return _request_result(item)

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_REQUEST, {"public_id": public_id}, body, work, 201)


@router.delete("/me/requests/{request_id}")
def withdraw_request(request_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer = _viewer(session, principal)
    return _commit(session, lambda: _request_result(service.withdraw_request(session, viewer, request_id)))


@router.post("/tours/{public_id}/requests/{request_id}/approve")
def approve_request(public_id: str, request_id: uuid.UUID, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_DECIDE, {"public_id": public_id, "request_id": request_id}, None, lambda: _request_result(service.approve_request(session, viewer, tour.id, request_id)))


@router.post("/tours/{public_id}/requests/{request_id}/decline")
def decline_request(public_id: str, request_id: uuid.UUID, body: S.DeclineIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_DECIDE, {"public_id": public_id, "request_id": request_id}, body, lambda: _request_result(service.decline_request(session, viewer, tour.id, request_id, body.reason_code)))


@router.post("/tours/{public_id}/leave")
def leave_tour(public_id: str, body: S.LeaveIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_LEAVE, {"public_id": public_id}, body, lambda: service.card(session, service.leave(session, viewer, tour.id, safe_checkout=body.safe_checkout)))


@router.post("/tours/{public_id}/members/{member_id}/remove")
def remove_member(public_id: str, member_id: uuid.UUID, body: S.RemoveIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_MEMBER, {"public_id": public_id, "member_id": member_id, "do": "remove"}, body, lambda: service.card(session, service.remove_member(session, viewer, tour.id, member_id, body.reason_code)))


@router.post("/tours/{public_id}/members/{member_id}/role")
def member_role(public_id: str, member_id: uuid.UUID, body: S.RoleIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)

    def work() -> dict[str, Any]:
        item = service.set_role(session, viewer, tour.id, member_id, body.role)
        return {"id": str(item.id), "role": item.role}

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_MEMBER, {"public_id": public_id, "member_id": member_id, "do": "role"}, body, work)


@router.post("/tours/{public_id}/ownership")
def transfer_ownership(public_id: str, body: S.OwnershipIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_MEMBER, {"public_id": public_id, "do": "ownership"}, body, lambda: service.card(session, service.transfer(session, viewer, tour.id, body.member_id)))


@router.post("/tours/{public_id}/recruitment")
def recruitment(public_id: str, body: S.RecruitmentIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_EDIT, {"public_id": public_id, "do": "recruitment"}, body, lambda: service.card(session, service.set_recruitment(session, viewer, tour.id, body.state)))


@router.post("/tours/{public_id}/code/regenerate")
def regenerate_code(public_id: str, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)

    def work() -> dict[str, Any]:
        updated = service.regenerate_code(session, viewer, tour.id)
        return {"code": updated.code, "version": updated.version}

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_EDIT, {"public_id": public_id, "do": "code"}, None, work)


@router.post("/tours/{public_id}/minimum")
def lower_minimum(public_id: str, body: S.MinimumIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_EDIT, {"public_id": public_id, "do": "minimum"}, body, lambda: service.card(session, service.lower_minimum(session, viewer, tour.id, body.min_members)))


@router.post("/tours/{public_id}/cancel")
def cancel_tour(public_id: str, body: S.CancelIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_CANCEL, {"public_id": public_id}, body, lambda: service.card(session, service.cancel_by_creator(session, viewer, tour.id, body.reason or "Cancelled by organiser")))


# Invitations: part of the core module (C-04); only Find People itself needs ``tours_people``.


@router.get("/me/invitations")
def my_invitations(principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    return {"items": invitations.mine(session, _viewer(session, principal))}


@router.post("/tours/{public_id}/invitations", status_code=201)
def invite(public_id: str, body: S.InviteIn, principal: Writer, session: DbSession, counters: CounterSessions, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)

    def work() -> dict[str, Any]:
        item = invitations.invite(session, viewer, tour.id, body.invitee_id, counters)
        return {"id": str(item.id), "state": item.state, "expires_at": item.expires_at.isoformat()}

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_INVITE, {"public_id": public_id}, body, work, 201)


@router.post("/me/invitations/{invitation_id}/accept")
def accept_invitation(invitation_id: uuid.UUID, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer = _viewer(session, principal)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_INVITATION_ANSWER, {"invitation_id": invitation_id}, {"answer": "accept"}, lambda: service.card(session, invitations.accept(session, viewer, invitation_id)))


@router.post("/me/invitations/{invitation_id}/decline")
def decline_invitation(invitation_id: uuid.UUID, body: S.InvitationDeclineIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer = _viewer(session, principal)

    def work() -> dict[str, Any]:
        item = invitations.decline(session, viewer, invitation_id, dont_invite_again=body.dont_invite_again)
        return {"id": str(item.id), "state": item.state}

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_INVITATION_ANSWER, {"invitation_id": invitation_id}, body, work)


# Itinerary and budget


@router.get("/tours/{public_id}/itinerary")
def get_itinerary(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id)
    return workspace.itinerary(session, viewer, tour)


@router.put("/tours/{public_id}/itinerary")
def put_itinerary(public_id: str, body: S.ItineraryIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    items = [item.fields() for item in body.items]
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_ITINERARY, {"public_id": public_id}, body, lambda: workspace.replace_itinerary(session, viewer, tour, items), method="PUT")


@router.post("/tours/{public_id}/itinerary/suggestions")
def suggest_itinerary(public_id: str, body: S.ItineraryItemIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_SUGGESTION, {"public_id": public_id}, body, lambda: workspace.suggest(session, viewer, tour, body.fields()))


@router.post("/tours/{public_id}/itinerary/suggestions/{suggestion_id}")
def decide_itinerary(public_id: str, suggestion_id: uuid.UUID, body: S.SuggestionDecisionIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_SUGGESTION, {"public_id": public_id, "suggestion_id": suggestion_id}, body, lambda: workspace.decide_suggestion(session, viewer, tour, suggestion_id, body.accept))


# Budget (AM-7): the tour's Budget tab is the tour's linked ledger in the independent ``ledgers`` module
# (Features/Cost-Splitter-System-Design.md 12.2). The three write routes below are deprecated aliases that
# the ledger service answers for one release (L-01): each call is counted and logged, and the response says
# so in ``Deprecation`` and ``Link`` headers.


@router.get("/tours/{public_id}/budget")
def get_budget(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    from app.ledgers import service as ledgers

    viewer, tour = _open(session, principal, public_id, "tours_budget")
    return ledgers.tour_budget(session, viewer.user_id, tour.id, policy.modules_open(tour))


def _legacy(request: Request, response: Response) -> None:
    route = request.scope.get("route")
    name = getattr(route, "name", "legacy")
    LEGACY_CALLS[name] += 1
    logger.warning("legacy tour expense route called", extra={"route": name, "calls": LEGACY_CALLS[name]})
    response.headers["Deprecation"] = "true"
    response.headers["Link"] = '</api/v1/ledgers>; rel="successor-version"'


Legacy = Depends(_legacy)


@router.post("/tours/{public_id}/expenses", status_code=201, deprecated=True, dependencies=[Legacy])
def add_expense(public_id: str, body: dict[str, Any], principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    from app.ledgers import legacy

    viewer, tour = _open(session, principal, public_id, "tours_budget")
    confirmed = policy.modules_open(tour)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_EXPENSE, {"public_id": public_id}, body, lambda: legacy.add_expense(session, viewer.user_id, tour.id, confirmed, body)[0], 201)


@router.patch("/tours/{public_id}/expenses/{expense_id}", deprecated=True, dependencies=[Legacy])
def edit_expense(public_id: str, expense_id: uuid.UUID, body: dict[str, Any], principal: Writer, session: DbSession) -> dict[str, Any]:
    from app.ledgers import legacy

    viewer, tour = _open(session, principal, public_id, "tours_budget")
    return _commit(session, lambda: legacy.edit_expense(session, viewer.user_id, tour.id, policy.modules_open(tour), expense_id, body))


@router.post("/tours/{public_id}/settlements", deprecated=True, dependencies=[Legacy])
def settle_expense(public_id: str, body: dict[str, Any], principal: Writer, session: DbSession) -> dict[str, Any]:
    from app.ledgers import legacy

    viewer, tour = _open(session, principal, public_id, "tours_budget")
    return _commit(session, lambda: legacy.settle(session, viewer.user_id, tour.id, policy.modules_open(tour), body)[0])


# Safety


@router.get("/tours/{public_id}/safety")
def get_safety(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_safety")
    return safety.view(session, viewer, tour)


@router.put("/tours/{public_id}/safety/me")
def put_safety(public_id: str, body: S.SafetyIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_safety")
    return _commit(session, lambda: safety.put_mine(session, viewer, tour, body.fields()))


@router.post("/tours/{public_id}/safety/meeting-points", status_code=201)
def add_meeting_point(public_id: str, body: S.MeetingPointIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_safety")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_CHECKIN, {"public_id": public_id, "do": "meeting_point"}, body, lambda: safety.add_meeting_point(session, viewer, tour, body.fields()), 201)


@router.delete("/tours/{public_id}/safety/meeting-points/{point_id}")
def delete_meeting_point(public_id: str, point_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_safety")
    return _commit(session, lambda: safety.delete_meeting_point(session, viewer, tour, point_id))


@router.post("/tours/{public_id}/checkins", status_code=201)
def request_checkin(public_id: str, body: S.CheckinIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_safety")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_CHECKIN, {"public_id": public_id}, body, lambda: safety.request_checkin(session, viewer, tour, body.message or "Please check in"), 201)


@router.post("/tours/{public_id}/checkins/{checkin_id}/answer")
def answer_checkin(public_id: str, checkin_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_safety")
    return _commit(session, lambda: safety.answer_checkin(session, viewer, tour, checkin_id))


@router.post("/tours/{public_id}/sos", status_code=201)
def raise_sos(public_id: str, body: S.SosIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_safety")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_SOS, {"public_id": public_id}, body, lambda: safety.raise_sos(session, viewer, tour, body.message), 201)


# Chat and reports


@router.get("/tours/{public_id}/messages")
def messages(public_id: str, principal: MemberPrincipal, session: DbSession, after_seq: Annotated[int, Query(ge=0)] = 0, before_seq: Annotated[int | None, Query(ge=1)] = None, limit: Annotated[int, Query(ge=1, le=200)] = 100) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    return chat.history(session, viewer, tour, after_seq=after_seq, before_seq=before_seq, limit=limit)


@router.post("/tours/{public_id}/messages", status_code=201)
def post_message(public_id: str, body: S.MessageIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    """Retries are safe without an ``Idempotency-Key``: ``client_msg_id`` makes a message once (14.1)."""
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    return _commit(session, lambda: chat.post(session, viewer, tour, client_msg_id=body.client_msg_id, body=body.body, reply_to=body.reply_to, announcement=body.announcement))


@router.post("/tours/{public_id}/messages/uploads", status_code=201)
def chat_upload(public_id: str, body: S.ChatUploadIn, principal: Writer, session: DbSession, storage: Storage) -> dict[str, Any]:
    """Step 1 of a photo or video (TM-F28): a signed URL to upload the file to quarantine."""
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    try:
        return _commit(session, lambda: chat_extras.create_upload(session, storage, viewer, tour, content_type=body.content_type, size_bytes=body.size_bytes))
    except StorageUnavailable as error:
        raise ApiError("SERVICE_UNAVAILABLE", headers={"Retry-After": "5"}) from error


@router.post("/tours/{public_id}/messages/uploads/{attachment_id}/complete", status_code=201)
def chat_upload_complete(public_id: str, attachment_id: uuid.UUID, body: S.ChatMediaIn, principal: Writer, session: DbSession, storage: Storage) -> dict[str, Any]:
    """Step 2: the server checks and cleans the file, then posts it. Retries with the same ``client_msg_id`` are safe."""
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    try:
        result = chat_extras.complete_upload(session, storage, viewer, tour, attachment_id, client_msg_id=body.client_msg_id, caption=body.caption, reply_to=body.reply_to)
        session.commit()
        return result
    except MediaRejected as rejected:
        session.commit()  # the attachment is marked removed and its quarantine copy deleted
        raise ApiError("VALIDATION_FAILED", field_errors=[{"field": "file", "code": rejected.code}]) from rejected
    except StorageUnavailable as error:
        session.rollback()
        raise ApiError("SERVICE_UNAVAILABLE", headers={"Retry-After": "5"}) from error
    except Exception:
        session.rollback()
        raise


@router.get("/tours/{public_id}/media/{attachment_id}")
def chat_media(public_id: str, attachment_id: uuid.UUID, principal: MemberPrincipal, session: DbSession, storage: Storage, preview: bool = False) -> dict[str, Any]:
    """A 10-minute signed link to one file, for members only; ``preview`` gives the 320 px image (low-data mode)."""
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    try:
        return chat_extras.media_url(session, storage, viewer, tour, attachment_id, preview=preview)
    except StorageUnavailable as error:
        raise ApiError("SERVICE_UNAVAILABLE", headers={"Retry-After": "5"}) from error


@router.post("/tours/{public_id}/messages/polls", status_code=201)
def chat_poll(public_id: str, body: S.ChatPollIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    return _commit(session, lambda: chat_extras.create_poll(session, viewer, tour, client_msg_id=body.client_msg_id, question=body.question, options=body.options, closes_in_hours=body.closes_in_hours))


@router.post("/tours/{public_id}/messages/polls/{poll_id}/vote")
def chat_poll_vote(public_id: str, poll_id: uuid.UUID, body: S.ChatVoteIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    return _commit(session, lambda: chat_extras.vote(session, viewer, tour, poll_id, body.option))


@router.post("/tours/{public_id}/messages/polls/{poll_id}/close")
def chat_poll_close(public_id: str, poll_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    return _commit(session, lambda: chat_extras.close_poll(session, viewer, tour, poll_id))


@router.patch("/tours/{public_id}/messages/{seq}")
def edit_message(public_id: str, seq: int, body: S.MessageEditIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    return _commit(session, lambda: chat.edit(session, viewer, tour, seq, body.body))


@router.delete("/tours/{public_id}/messages/{seq}")
def delete_message(public_id: str, seq: int, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    return _commit(session, lambda: chat.delete(session, viewer, tour, seq))


@router.post("/tours/{public_id}/messages/{seq}/pin")
def pin_message(public_id: str, seq: int, body: S.PinIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")
    return _commit(session, lambda: chat.pin(session, viewer, tour, seq, body.pinned))


@router.post("/tours/{public_id}/messages/read")
def read_messages(public_id: str, body: S.ReadIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")

    def work() -> dict[str, Any]:
        chat.mark_read(session, viewer, tour, body.seq)
        return {"ok": True}

    return _commit(session, work)


@router.post("/tours/{public_id}/mute")
def mute_tour(public_id: str, body: S.MuteIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_chat")

    def work() -> dict[str, Any]:
        chat.mute(session, viewer, tour, body.muted)
        return {"ok": True}

    return _commit(session, work)


@router.post("/tours/{public_id}/reports", status_code=201)
def report_tour(public_id: str, body: S.ReportIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)

    def work() -> dict[str, Any]:
        item = reports.report_tour(session, viewer, tour, subject_kind=body.subject_kind.upper(), subject_id=body.subject_id, reason_code=body.reason_code, details=body.details)
        return {"id": str(item.id), "state": item.state}

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_REPORT, {"public_id": public_id}, body, work, 201)


@router.post("/tours/{public_id}/messages/{seq}/report", status_code=201)
def report_message(public_id: str, seq: int, body: S.MessageReportIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_chat")

    def work() -> dict[str, Any]:
        item = chat.report(session, viewer, tour, seq, body.reason_code, body.details)
        return {"id": str(item.id), "state": item.state}

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_REPORT, {"public_id": public_id, "seq": seq}, body, work, 201)


# Private trips (TM-F20; decision TM-D1 as recommended)


@router.post("/trips", status_code=201)
def create_trip(body: S.TripCreateIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer = policy.access_private(session, principal)

    def work() -> dict[str, Any]:
        tour = planning.create_trip(session, viewer, body.fields())
        return service.workspace_view(session, tour, viewer)

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TRIP_CREATE, {}, body, work, 201)


@router.post("/trips/join")
def join_trip(body: S.TokenIn, principal: Writer, session: DbSession, counters: CounterSessions, idempotency_key: idem.KeyHeader = None) -> Any:
    """Join with a share link's token, sent in the body so it reaches no server log. A member who is already
    in the trip gets it back unchanged."""
    viewer = policy.access_private(session, principal)

    def work() -> dict[str, Any]:
        return service.workspace_view(session, planning.join_by_link(session, viewer, body.token, counters), viewer)

    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TRIP_JOIN, {}, body, work)


@router.get("/trips/{public_id}/invite-links")
def trip_links(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id)
    return planning.list_links(session, viewer, tour)


@router.post("/trips/{public_id}/invite-links", status_code=201)
def create_trip_link(public_id: str, body: S.InviteLinkIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TRIP_LINK, {"public_id": public_id}, body, lambda: planning.create_link(session, viewer, tour, body.fields()), 201)


@router.delete("/trips/{public_id}/invite-links/{link_id}")
def revoke_trip_link(public_id: str, link_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id)
    return _commit(session, lambda: planning.revoke_link(session, viewer, tour, link_id))


@router.post("/trips/{public_id}/confirm")
def confirm_trip(public_id: str, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TRIP_CONFIRM, {"public_id": public_id}, None, lambda: service.workspace_view(session, planning.confirm_trip(session, viewer, tour), viewer))


@router.post("/trips/{public_id}/convert")
def convert_trip(public_id: str, body: S.PublishIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    """Make a private trip an open, recruiting tour: only before confirmation and only when every member is a
    Verified Member aged 18+ (AC-TM-12). The creator needs the open-tour gate as well."""
    viewer, tour = _open(session, principal, public_id)
    _viewer(session, principal)
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TRIP_CONVERT, {"public_id": public_id}, body, lambda: service.workspace_view(session, planning.convert_trip(session, viewer, tour, accept_rules=body.accept_rules), viewer))


# Planning tools (TM 9.9): estimate, date poll, bookings, checklist and the calendar file


@router.get("/tours/{public_id}/estimate")
def get_estimate(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return planning.get_estimate(session, viewer, tour)


@router.put("/tours/{public_id}/estimate")
def put_estimate(public_id: str, body: S.EstimateIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_ESTIMATE, {"public_id": public_id}, body, lambda: planning.put_estimate(session, viewer, tour, body.trip, body.expected_version), method="PUT")


@router.post("/tours/{public_id}/estimate/recalculate")
def recalculate_estimate(public_id: str, body: S.RecalculateIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_ESTIMATE, {"public_id": public_id, "do": "recalculate"}, body, lambda: planning.recalculate(session, viewer, tour, body.expected_version))


@router.get("/tours/{public_id}/polls")
def list_polls(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return planning.list_polls(session, viewer, tour)


@router.post("/tours/{public_id}/polls", status_code=201)
def create_poll(public_id: str, body: S.PollCreateIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_POLL, {"public_id": public_id}, body, lambda: planning.create_poll(session, viewer, tour, body.fields()), 201)


@router.post("/tours/{public_id}/polls/{poll_id}/votes")
def vote_poll(public_id: str, poll_id: uuid.UUID, body: S.VoteIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    """Voting again replaces the vote, so a retry needs no key."""
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _commit(session, lambda: planning.vote(session, viewer, tour, poll_id, body.option_id, body.vote))


@router.post("/tours/{public_id}/polls/{poll_id}/close")
def close_poll(public_id: str, poll_id: uuid.UUID, body: S.PollCloseIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_POLL, {"public_id": public_id, "poll_id": poll_id}, body, lambda: planning.close_poll(session, viewer, tour, poll_id, body.fields()))


@router.get("/tours/{public_id}/bookings")
def list_bookings(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return planning.list_bookings(session, viewer, tour)


@router.post("/tours/{public_id}/bookings", status_code=201)
def create_booking(public_id: str, body: S.BookingIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_BOOKING, {"public_id": public_id}, body, lambda: planning.create_booking(session, viewer, tour, body.fields()), 201)


@router.patch("/tours/{public_id}/bookings/{booking_id}")
def edit_booking(public_id: str, booking_id: uuid.UUID, body: S.BookingPatch, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _commit(session, lambda: planning.edit_booking(session, viewer, tour, booking_id, body.fields()))


@router.delete("/tours/{public_id}/bookings/{booking_id}")
def delete_booking(public_id: str, booking_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _commit(session, lambda: planning.delete_booking(session, viewer, tour, booking_id))


@router.get("/tours/{public_id}/checklist")
def list_checklist(public_id: str, principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return planning.list_checklist(session, viewer, tour)


@router.post("/tours/{public_id}/checklist", status_code=201)
def create_checklist_item(public_id: str, body: S.ChecklistIn, principal: Writer, session: DbSession, idempotency_key: idem.KeyHeader = None) -> Any:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _idempotent(session, principal, idempotency_key, idem.Endpoint.TOUR_CHECKLIST, {"public_id": public_id}, body, lambda: planning.create_item(session, viewer, tour, body.fields()), 201)


@router.patch("/tours/{public_id}/checklist/{item_id}")
def edit_checklist_item(public_id: str, item_id: uuid.UUID, body: S.ChecklistPatch, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _commit(session, lambda: planning.edit_item(session, viewer, tour, item_id, body.fields()))


@router.delete("/tours/{public_id}/checklist/{item_id}")
def delete_checklist_item(public_id: str, item_id: uuid.UUID, principal: Writer, session: DbSession) -> dict[str, Any]:
    viewer, tour = _open(session, principal, public_id, "tours_planning")
    return _commit(session, lambda: planning.delete_item(session, viewer, tour, item_id))


@router.get("/tours/{public_id}/calendar.ics", response_class=Response, responses={200: {"content": {"text/calendar": {}}}})
def calendar(public_id: str, principal: MemberPrincipal, session: DbSession) -> Response:
    """The trip, its timed itinerary items and meeting points as an RFC 5545 file in Asia/Dhaka time."""
    viewer, tour = _open(session, principal, public_id)
    body, filename = planning.calendar(session, viewer, tour)
    return Response(
        content=body.encode("utf-8"),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"},
    )
