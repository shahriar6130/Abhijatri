"""Planner use cases shared by the public API and saved trip briefs: estimate, options, rules, destinations.

``as_of`` is always the server's Asia/Dhaka date (``today_in_display_tz``), never a client value
(Cost-Planner.md 3). Errors are mapped to the standard contract here, so routes stay thin.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from app.destination_services import today_in_display_tz
from app.errors import ApiError
from app.models import Destination
from app.planner import catalogue as C
from app.planner import engine as E
from app.planner import rules as R
from app.planner import schemas as S
from app.planner import texts as T

MAX_DAYS_AHEAD = 730  # a start date more than two years ahead has no meaningful price or season data
FOUR_PLACES = Decimal("0.0001")


def today() -> date:
    return today_in_display_tz()


def _money(value: Decimal) -> str:
    """Exact decimal as text without exponent or trailing zeros ("6939.5", "36560")."""
    text = format(value.normalize(), "f")
    return text if "." not in text else text.rstrip("0").rstrip(".")


def _range(r: E.Range) -> S.MoneyRange:
    return S.MoneyRange(low=_money(r.low), expected=_money(r.expected), high=_money(r.high))


def _display(r: E.Range) -> S.DisplayRange:
    return S.DisplayRange(low=int(r.low), expected=int(r.expected), high=int(r.high))


def _bi(text: dict[str, str]) -> S.Bilingual:
    return S.Bilingual(**text)


def _destination_ref(destination: Destination) -> S.DestinationRef:
    return S.DestinationRef(id=destination.id, name=S.Bilingual(bn=destination.name_bn, en=destination.name_en))


def load_catalogue(session: Session, destination_id: uuid.UUID) -> C.Catalogue:
    try:
        return C.load(session, destination_id)
    except C.CatalogueNotFound as error:
        raise ApiError("PLANNER_NO_CATALOGUE") from error


def check_dates(trip: S.TripDates, as_of: date) -> None:
    if trip.start_date < as_of:
        raise ApiError("VALIDATION_FAILED", field_errors=[{"field": "start_date", "code": "IN_PAST"}])
    if trip.start_date > as_of + timedelta(days=MAX_DAYS_AHEAD):
        raise ApiError("VALIDATION_FAILED", field_errors=[{"field": "start_date", "code": "TOO_FAR"}])


def calculate(session: Session, request: S.EstimateRequest, *, as_of: date | None = None) -> S.EstimateResult:
    """Validate, price and present one estimate. Raises ``ApiError`` with the standard contract."""
    as_of = as_of or today()
    check_dates(request, as_of)
    return price(load_catalogue(session, request.destination_id), request, as_of)


def engine_trip(request: S.TripDates) -> E.TripInput:
    return E.TripInput(
        start=request.start_date,
        days=request.days,
        party=request.party,
        nights=request.nights,
        meals_per_day=request.meals_per_day,
        vehicle_days=request.vehicle_days,
    )


def invalid_trip(error: E.InvalidTrip) -> ApiError:
    return ApiError("VALIDATION_FAILED", field_errors=[{"field": p.field, "code": "OUT_OF_RANGE"} for p in error.problems])


def price(catalogue: C.Catalogue, request: S.EstimateRequest, as_of: date) -> S.EstimateResult:
    """Price one trip against a loaded catalogue. Dates are already checked."""
    choices = C.Choices(
        intercity_transport=request.choices.intercity_transport,
        accommodation=request.choices.accommodation,
        local_transport=request.choices.local_transport,
        activities=tuple(request.choices.activities),
    )
    try:
        requested = C.requested_items(catalogue, choices, request.meals_per_day)
    except C.InvalidChoice as error:
        raise ApiError("VALIDATION_FAILED", field_errors=[{"field": error.field, "code": "INVALID_CHOICE"}]) from error
    for group in ("intercity_transport", "accommodation", "local_transport"):
        key = choices.of_group(group)
        if key and not C.fits_trip(catalogue.by_key[key].row, request.days, request.nights):
            # #249: a package of another length would be charged as if it covered this trip.
            raise ApiError("VALIDATION_FAILED", field_errors=[{"field": f"choices.{group}", "code": "PACKAGE_LENGTH"}])
    tier = R.Tier(request.tier)
    try:
        result = E.estimate(engine_trip(request), requested, catalogue.records_for(tier), as_of=as_of, season=catalogue.season())
    except E.InvalidTrip as error:
        raise invalid_trip(error) from error
    return present(result, catalogue, request, tier)


def present(result: E.Estimate, catalogue: C.Catalogue, request: S.EstimateRequest, tier: R.Tier) -> S.EstimateResult:
    rows = {str(rec.id): (item, rec) for item in catalogue.items for rec in item.records}
    lines: list[S.EstimateLine] = []
    for line in result.lines:
        item, rec = rows[line.record.id]
        category = R.Category(item.row.category)
        lines.append(
            S.EstimateLine(
                item_key=item.key,
                name=S.Bilingual(bn=item.row.name_bn, en=item.row.name_en),
                category=category,
                category_label=_bi(T.CATEGORY[category]),
                unit=line.record.unit,
                unit_label=_bi(T.UNIT[line.record.unit]),
                quantity=line.quantity,
                periods=_money(line.sigma),
                shared=line.shared,
                cost=_range(line.cost),
                display=_display(line.cost.map(E.display)),
                record_id=line.record.id,
                source=S.Source(
                    type=line.record.source_type.value,
                    label=_bi(T.SOURCE[line.record.source_type]),
                    reference=rec.source_ref,
                    url=rec.source_url,
                    publisher=rec.publisher,
                    verified_on=rec.verified_on,
                    valid_until=rec.valid_until,
                ),
                stale=line.stale,
                confidence=str(line.confidence.quantize(FOUR_PLACES)),
                confidence_components={k: str(v.quantize(FOUR_PLACES)) for k, v in line.components.items()},
                is_demo=rec.is_demo,
            )
        )
    is_demo = any(line.is_demo for line in lines)
    names = {i.key: S.Bilingual(bn=i.row.name_bn, en=i.row.name_en) for i in catalogue.items}
    names.update({u.item_key: S.Bilingual(bn=u.name_bn, en=u.name_en) for u in catalogue.unpriced_required})

    assumptions = [
        S.Notice(code="tier", text=S.Bilingual(bn=f"মান: {T.TIER[tier]['bn']}", en=f"Comfort tier: {T.TIER[tier]['en']}")),
        S.Notice(code="eligible_travellers", text=_bi(T.TRAVELLER_TYPES_NOTE)),
    ]
    # #257: an assumption is listed only when a priced line used it (no vehicle or meal line, no note).
    units_used = {line.unit for line in lines}
    if "per_meal" in units_used:
        meals = result.trip.meals_per_day
        assumptions.append(
            S.Notice(code="meals_per_day", text=S.Bilingual(bn=f"দিনে {meals} বেলা খাবার", en=f"{meals} {'meal' if meals == 1 else 'meals'} a day"))
        )
    if "per_vehicle" in units_used:
        vdays = result.trip.vehicle_days
        assumptions.append(
            S.Notice(code="vehicle_days", text=S.Bilingual(bn=f"গাড়ি {vdays} দিন", en=f"Vehicle for {vdays} {'day' if vdays == 1 else 'days'}"))
        )
    assumptions.append(S.Notice(code="rounding", text=_bi(T.ROUNDING_NOTE)))
    for band in result.bands_used:
        assumptions.append(S.Notice(code=f"band:{band.value}", text=_bi(T.BAND[band])))
    if is_demo:
        assumptions.append(S.Notice(code="demo_data", text=_bi(T.DEMO_NOTICE)))

    warnings = []
    for code in result.warnings:
        kind, _, record_id = code.partition(":")
        warnings.append(S.Notice(code=kind, record_id=record_id or None, text=_bi(T.warning(code))))

    trip = result.trip
    return S.EstimateResult(
        rules_version=result.rules_version,
        catalogue_version=catalogue.version,
        as_of=result.as_of,
        is_demo=is_demo,
        destination=_destination_ref(catalogue.destination),
        trip=S.TripEcho(
            start_date=trip.start,
            end_date=trip.end,
            days=trip.days,
            nights=trip.nights,
            party=trip.party,
            tier=tier,
            tier_label=_bi(T.TIER[tier]),
            meals_per_day=trip.meals_per_day,
            vehicle_days=trip.vehicle_days,
            choices=request.choices,
            traveller_types=request.traveller_types,
        ),
        lines=lines,
        total=_range(result.total),
        display_total=_display(result.display_total),
        per_person=_range(result.per_person),
        display_per_person=_display(result.display_per_person),
        shared_expected=_money(result.shared_expected),
        individual_expected=_money(result.individual_expected),
        display_shared_expected=int(E.display(result.shared_expected)),
        display_individual_expected=int(E.display(result.individual_expected)),
        confidence=S.Confidence(
            score=str(result.overall_confidence.quantize(FOUR_PLACES)),
            label=result.label,
            text=_bi(T.LABEL[result.label]),
        ),
        assumptions=assumptions,
        expired=list(result.expired),
        no_data=[S.ItemRef(item_key=k, name=names[k]) for k in result.no_data if k in names],
        warnings=warnings,
        disclaimer=_bi(T.DISCLAIMER),
    )


# ---- options, rules, destinations ---------------------------------------------------------------------------


def options(session: Session, destination_id: uuid.UUID, *, as_of: date | None = None) -> S.OptionsResponse:
    as_of = as_of or today()
    catalogue = load_catalogue(session, destination_id)
    groups: dict[tuple[str, str], list[S.OptionItem]] = defaultdict(list)
    for item in catalogue.items:
        row = item.row
        category = R.Category(row.category)
        tiers = []
        for tier in R.Tier:
            candidates = [C.to_engine_record(r, item.key) for r in item.records if r.tier == tier.value]
            chosen = E.choose_record(candidates, as_of)
            if chosen is None:
                continue
            tiers.append(
                S.OptionTier(
                    tier=tier,
                    unit=chosen.unit,
                    unit_label=_bi(T.UNIT[chosen.unit]),
                    display=S.DisplayRange(
                        low=int(E.display(Decimal(chosen.low))),
                        expected=int(E.display(Decimal(chosen.expected))),
                        high=int(E.display(Decimal(chosen.high))),
                    ),
                    source_type=chosen.source_type.value,
                    verified_on=chosen.verified_on,
                    freshness="stale" if E.is_stale(chosen, as_of) else "fresh",
                )
            )
        description = (
            S.Bilingual(bn=row.description_bn or "", en=row.description_en or "")
            if row.description_bn or row.description_en
            else None
        )
        group = row.choice_group if row.selection == "choice" else row.selection
        groups[(row.selection, group or row.selection)].append(
            S.OptionItem(
                item_key=item.key,
                name=S.Bilingual(bn=row.name_bn, en=row.name_en),
                description=description,
                category=category,
                category_label=_bi(T.CATEGORY[category]),
                tiers=tiers,
                fixed_days=row.fixed_days,
                fixed_nights=row.fixed_nights,
            )
        )
    for row in catalogue.unpriced_required:  # shown so travellers know the estimate will be incomplete (D7)
        category = R.Category(row.category)
        description = (
            S.Bilingual(bn=row.description_bn or "", en=row.description_en or "")
            if row.description_bn or row.description_en
            else None
        )
        groups[("required", "required")].append(
            S.OptionItem(
                item_key=row.item_key,
                name=S.Bilingual(bn=row.name_bn, en=row.name_en),
                description=description,
                category=category,
                category_label=_bi(T.CATEGORY[category]),
                tiers=[],
            )
        )
    order = ["required", "intercity_transport", "accommodation", "local_transport", "optional"]
    out_groups = []
    for (selection, group), items in sorted(groups.items(), key=lambda kv: order.index(kv[0][1])):
        label = T.CHOICE_GROUP.get(group) or T.SELECTION[selection]
        out_groups.append(S.OptionGroup(group=group, selection=selection, label=_bi(label), items=items))
    available_tiers = sorted({R.Tier(r.tier) for i in catalogue.items for r in i.records}, key=list(R.Tier).index)
    return S.OptionsResponse(
        destination=_destination_ref(catalogue.destination),
        rules_version=R.RULES_VERSION,
        catalogue_version=catalogue.version,
        is_demo=catalogue.is_demo,
        tiers=available_tiers,
        groups=out_groups,
        defaults={"meals_per_day": R.DEFAULT_MEALS_PER_DAY, "nights": None, "vehicle_days": None},
        season_dates=[
            S.SeasonDay(
                date=d.day,
                band=R.SeasonBand(d.band),
                label=S.Bilingual(bn=d.label_bn, en=d.label_en),
                nationwide=d.destination_id is None,
            )
            for d in C.upcoming_season(catalogue, as_of)
        ],
        as_of=as_of,
    )


def pack_costs(session: Session, destination_id: uuid.UUID, *, as_of: date) -> S.PackCosts | None:
    """The cost section of an offline pack (#181): the public options on ``as_of``, or ``None`` with no price list."""
    try:
        published = options(session, destination_id, as_of=as_of)
    except ApiError as error:
        if error.code == "PLANNER_NO_CATALOGUE":
            return None
        raise
    return S.PackCosts(
        catalogue_version=published.catalogue_version,
        rules_version=published.rules_version,
        is_demo=published.is_demo,
        tiers=published.tiers,
        groups=published.groups,
        season_dates=published.season_dates,
    )


WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def rules_summary() -> S.RulesResponse:
    return S.RulesResponse(
        rules_version=R.RULES_VERSION,
        limits={
            "party": [R.MIN_PARTY, R.MAX_PARTY],
            "days": [R.MIN_DAYS, R.MAX_DAYS],
            "meals_per_day": [R.MIN_MEALS_PER_DAY, R.MAX_MEALS_PER_DAY],
            "default_meals_per_day": R.DEFAULT_MEALS_PER_DAY,
            "max_days_ahead": MAX_DAYS_AHEAD,
        },
        tiers=list(R.Tier),
        units={
            u.value: {
                "quantity": rule.quantity.value,
                "period": rule.period.value,
                "shared": rule.shared,
                "season_scaled": rule.season_scaled,
            }
            for u, rule in R.UNIT_RULES.items()
        },
        categories=list(R.Category),
        season_factors={b.value: str(f) for b, f in R.SEASON_FACTORS.items()},
        weekend=[WEEKDAY_NAMES[i] for i in R.WEEKEND_WEEKDAYS],
        confidence_weights={
            "authority": str(R.W_AUTHORITY),
            "freshness": str(R.W_FRESHNESS),
            "reports": str(R.W_REPORTS),
            "agreement": str(R.W_AGREEMENT),
        },
        authority={s.value: str(v) for s, v in R.AUTHORITY.items()},
        thresholds={"high": str(R.HIGH_THRESHOLD), "medium": str(R.MEDIUM_THRESHOLD)},
        refresh_months={"official": R.REFRESH_MONTHS_OFFICIAL, "other": R.REFRESH_MONTHS_OTHER},
        display_step=int(R.DISPLAY_STEP),
    )


def destinations(session: Session, *, as_of: date | None = None) -> S.PlannerDestinationList:
    as_of = as_of or today()
    out = []
    for catalogue in C.load_all(session):
        d = catalogue.destination
        region = S.Bilingual(bn=d.region_bn or "", en=d.region_en or "") if d.region_bn or d.region_en else None
        records = [r for i in catalogue.items for r in i.records]
        out.append(
            S.PlannerDestination(
                id=d.id,
                name=S.Bilingual(bn=d.name_bn, en=d.name_en),
                region=region,
                tiers=sorted({R.Tier(r.tier) for r in records}, key=list(R.Tier).index),
                items=len(catalogue.items),
                stale_records=sum(C.freshness_of(r, as_of) != "fresh" for r in records),
                is_demo=catalogue.is_demo,
                catalogue_version=catalogue.version,
            )
        )
    out.sort(key=lambda p: p.name.en)
    return S.PlannerDestinationList(items=out)
