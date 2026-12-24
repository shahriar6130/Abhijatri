"""Public cost planner routes (Gantt E07; Docs/api/API.md 5.24). No sign-in, no personal data.

The three GET routes join the public-cache allowlist (Security 7.1) with a short TTL and a weak ETag;
the two POST routes are calculations, answered ``no-store`` and rate-limited like other public routes
(Cost-Planner.md 15). Live places come from Google, must not be cached, and have a tighter limit because
each call is billed (``places.py``).
"""

from __future__ import annotations

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.abuse import CounterSessions
from app.db import get_session
from app.destination_api import _public
from app.limits import limiter
from app.planner import compare, places, service, suggestions
from app.planner import schemas as S

router = APIRouter(prefix="/api/v1/planner", tags=["planner"])
DbSession = Annotated[Session, Depends(get_session)]


@router.get("/rules", response_model=S.RulesResponse)
@limiter.limit("60/minute")
def planner_rules(request: Request, response: Response) -> BaseModel | Response:
    """The frozen rule set (version, limits, units, season factors, confidence constants)."""
    return _public(request, response, service.rules_summary())


@router.get("/destinations", response_model=S.PlannerDestinationList)
@limiter.limit("60/minute")
def planner_destinations(request: Request, response: Response, session: DbSession) -> BaseModel | Response:
    """Published destinations that have published prices, with the tiers covered."""
    return _public(request, response, service.destinations(session))


@router.get("/destinations/{destination_id}/options", response_model=S.OptionsResponse)
@limiter.limit("60/minute")
def planner_options(request: Request, response: Response, destination_id: uuid.UUID, session: DbSession) -> BaseModel | Response:
    """What can be chosen for a trip, per tier, with indicative unit prices and the season calendar."""
    return _public(request, response, service.options(session, destination_id))


@router.post("/estimates", response_model=S.EstimateResult)
@limiter.limit("30/minute")
def create_estimate(request: Request, response: Response, body: S.EstimateRequest, session: DbSession) -> S.EstimateResult:
    """Calculate an itemised, source-dated estimate. Nothing is stored."""
    response.headers["Cache-Control"] = "no-store"
    return service.calculate(session, body)


@router.post("/estimates/compare", response_model=S.CompareResult)
@limiter.limit("10/minute")
def compare_estimates(request: Request, response: Response, body: S.EstimateRequest, session: DbSession) -> S.CompareResult:
    """The same trip at the other tiers and with each other option, with the difference in taka (#253). Nothing is stored."""
    response.headers["Cache-Control"] = "no-store"
    return compare.compare(session, body)


@router.post("/suggestions", response_model=S.SuggestionList)
@limiter.limit("20/minute")
def suggest_destinations(request: Request, response: Response, body: S.SuggestionRequest, session: DbSession) -> S.SuggestionList:
    """Destinations that suit a trip and budget, best first, each with an estimate and the reasons. Nothing is stored."""
    response.headers["Cache-Control"] = "no-store"
    return suggestions.suggest(session, body)


@router.get("/destinations/{destination_id}/live-places", response_model=S.LivePlaces)
@limiter.limit("5/minute;15/day")
def live_places(
    request: Request,
    response: Response,
    destination_id: uuid.UUID,
    kind: S.LivePlaceKind,
    session: DbSession,
    counters: CounterSessions,
    search: places.PlacesSearchDep,
    lang: Literal["bn", "en"] = "bn",
) -> S.LivePlaces:
    """Hotels, restaurants or sights from Google Maps now, best rated first. Never stored, never part of an estimate."""
    response.headers["Cache-Control"] = "no-store"
    return places.live_places(session, counters, destination_id, kind, lang, search)
