"""Destination suggestions: which priced destinations suit a trip, in a fixed and explainable order.

Every figure comes from the normal engine and the catalogue (Cost-Planner.md). In each choice group the
lowest-cost option that has a price in the tier is used. Order:

1. availability: a critical advisory over the trip dates goes last, one in force today before that;
2. budget: within, tight, unknown (prices missing), over;
3. complete estimates before incomplete ones;
4. the Abhijatri community rating, highest first, destinations without one last;
5. expected cost, then name.

Nothing is stored, and no outside service is called. Google ratings are never used here: its terms do not allow
building our own content from them (Docs/Decisions.md, 7 Dec 2026).
"""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal
from typing import Literal

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import AdvisorySeverity, DestinationAdvisory, DestinationRatingStats
from app.planner import catalogue as C
from app.planner import engine as E
from app.planner import rules as R
from app.planner import schemas as S
from app.planner import service
from app.planner import texts as T
from app.review_parameters import community_score

Availability = Literal["open", "check_first", "avoid"]
BudgetFit = Literal["within", "tight", "unknown", "over"]
Order = tuple[int, int, bool, float, Decimal, str]
AVAILABILITY: tuple[Availability, ...] = ("open", "check_first", "avoid")
BUDGET: tuple[BudgetFit, ...] = ("within", "tight", "unknown", "over")
SEVERITY = list(AdvisorySeverity)
NIGHTLY = (R.PricingUnit.PER_ROOM, R.PricingUnit.PER_DAY_NIGHT)


def _cheapest(
    catalogue: C.Catalogue, trip: E.TripInput, tier: R.Tier, as_of: date, nights: int
) -> tuple[dict[str, C.CatalogueItem], list[S.Bilingual]]:
    """The lowest-cost priced item of every choice group, and the groups that are needed but have no price."""
    records = catalogue.records_for(tier)
    season = catalogue.season()
    best: dict[str, tuple[Decimal, str]] = {}
    needed: set[str] = set()
    for item in catalogue.items:
        group = item.row.choice_group
        if item.row.selection != "choice" or group is None:
            continue
        if not C.fits_trip(item.row, trip.days, trip.nights):
            needed.add(group)  # a fixed-length package of another length is never suggested (#249)
            continue
        if group == "accommodation" and nights == 0:
            # A day trip needs no room. A whole-trip package (a boat) does not fit a day trip, and the
            # transport it stands for is still needed: report it as missing instead of pricing it.
            if any(R.PricingUnit(r.unit) not in NIGHTLY for r in item.records):
                needed.add(group)
            continue
        needed.add(group)
        result = E.estimate(trip, [item.key], records, as_of=as_of, season=season)
        if result.lines:
            candidate = (result.total.expected, item.key)
            best[group] = min(best.get(group, candidate), candidate)
    chosen = {group: catalogue.by_key[key] for group, (_, key) in best.items()}
    missing = [S.Bilingual(**label) for group, label in T.CHOICE_GROUP.items() if group in needed and group not in chosen]
    return chosen, missing


def _advisories(
    session: Session, ids: list[uuid.UUID], as_of: date, start: date, end: date
) -> dict[uuid.UUID, list[DestinationAdvisory]]:
    """Published advisories in force today or on any day of the trip, most severe first."""
    in_force = (DestinationAdvisory.effective_on <= as_of) & (DestinationAdvisory.valid_until >= as_of)
    on_trip = (DestinationAdvisory.effective_on <= end) & (DestinationAdvisory.valid_until >= start)
    out: dict[uuid.UUID, list[DestinationAdvisory]] = {i: [] for i in ids}
    for row in session.scalars(
        select(DestinationAdvisory).where(
            DestinationAdvisory.destination_id.in_(ids), DestinationAdvisory.is_published.is_(True), or_(in_force, on_trip)
        )
    ):
        out[row.destination_id].append(row)
    for rows in out.values():
        rows.sort(key=lambda r: (-SEVERITY.index(r.severity), r.valid_until, str(r.id)))
    return out


def _availability(rows: list[DestinationAdvisory], start: date, end: date) -> Availability:
    critical = [r for r in rows if r.severity is AdvisorySeverity.CRITICAL]
    if any(r.effective_on <= end and r.valid_until >= start for r in critical):
        return "avoid"
    return "check_first" if critical else "open"


def _budget_fit(total: S.MoneyRange, complete: bool, budget: int | None) -> BudgetFit | None:
    if budget is None:
        return None
    if Decimal(total.expected) > budget:
        return "over"
    if not complete:
        return "unknown"
    return "within" if Decimal(total.high) <= budget else "tight"


def _choice(group: str, label: dict[str, str], item: C.CatalogueItem) -> S.SuggestionChoice:
    row = item.row
    described = row.description_bn or row.description_en
    return S.SuggestionChoice(
        group=group,
        group_label=S.Bilingual(**label),
        item_key=item.key,
        name=S.Bilingual(bn=row.name_bn, en=row.name_en),
        description=S.Bilingual(bn=row.description_bn or "", en=row.description_en or "") if described else None,
    )


def _advisory(row: DestinationAdvisory) -> S.SuggestionAdvisory:
    return S.SuggestionAdvisory(
        severity=row.severity,
        title=S.Bilingual(bn=row.title_bn, en=row.title_en),
        text=S.Bilingual(bn=row.text_bn, en=row.text_en),
        effective_on=row.effective_on,
        valid_until=row.valid_until,
    )


def suggest(session: Session, request: S.SuggestionRequest, *, as_of: date | None = None) -> S.SuggestionList:
    as_of = as_of or service.today()
    service.check_dates(request, as_of)
    trip = service.engine_trip(request)
    try:  # cross-field limits (nights, vehicle days), checked once, even when no destination has a price
        normal = E.estimate(trip, [], [], as_of=as_of, season={}).trip
    except E.InvalidTrip as error:
        raise service.invalid_trip(error) from error

    ids = C.published_destination_ids(session)
    advisories = _advisories(session, ids, as_of, normal.start, normal.end)
    stats_query = select(DestinationRatingStats).where(DestinationRatingStats.destination_id.in_(ids))
    ratings = {s.destination_id: s for s in session.scalars(stats_query)}
    trip_fields = request.model_dump(exclude={"budget_total", "limit"})

    found: list[tuple[Order, S.DestinationSuggestion]] = []
    for destination_id in ids:
        catalogue = C.load(session, destination_id)
        chosen, missing = _cheapest(catalogue, trip, R.Tier(request.tier), as_of, normal.nights)
        if not chosen:
            continue  # entry fees alone do not make a trip estimate
        choices = S.ChoicesIn(**{group: item.key for group, item in chosen.items()})
        estimate = service.price(
            catalogue, S.EstimateRequest(destination_id=destination_id, choices=choices, **trip_fields), as_of
        )
        missing += [i.name for i in estimate.no_data]
        complete = not missing
        rows = advisories[destination_id]
        availability = _availability(rows, normal.start, normal.end)
        fit = _budget_fit(estimate.total, complete, request.budget_total)

        stats = ratings.get(destination_id)
        score = community_score(stats.community_rating_sum, stats.community_rating_count) if stats else None
        rating = None
        if stats is not None and score is not None:
            rating = S.SuggestionRating(score=round(score, 1), count=stats.community_rating_count)

        codes: list[str] = [] if availability == "open" else [availability]
        if fit is not None:
            codes.append(fit)
        if not complete:
            codes.append("incomplete")
        codes.append("cheapest")

        d = catalogue.destination
        suggestion = S.DestinationSuggestion(
            rank=0,
            destination=estimate.destination,
            region=S.Bilingual(bn=d.region_bn or "", en=d.region_en or "") if d.region_bn or d.region_en else None,
            availability=availability,
            budget_fit=fit,
            complete=complete,
            missing=missing,
            rating=rating,
            choices=[_choice(group, label, chosen[group]) for group, label in T.CHOICE_GROUP.items() if group in chosen],
            estimate_choices=choices,
            total=estimate.total,
            display_total=estimate.display_total,
            display_per_person=estimate.display_per_person,
            confidence=estimate.confidence,
            advisories=[_advisory(r) for r in rows],
            reasons=[S.Notice(code=c, text=S.Bilingual(**T.SUGGESTION[c])) for c in codes],
            is_demo=estimate.is_demo,
            catalogue_version=catalogue.version,
        )
        order = (
            AVAILABILITY.index(availability),
            BUDGET.index(fit) if fit is not None else 0,
            not complete,
            -(score or 0.0),
            Decimal(estimate.total.expected),
            d.name_en,
        )
        found.append((order, suggestion))

    found.sort(key=lambda pair: pair[0])
    items = [s.model_copy(update={"rank": n}) for n, (_, s) in enumerate(found[: request.limit], start=1)]
    return S.SuggestionList(as_of=as_of, rules_version=R.RULES_VERSION, items=items, disclaimer=S.Bilingual(**T.DISCLAIMER))
