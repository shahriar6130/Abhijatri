"""What changes the total (#253, proposal PC-13 iii): the same trip with one choice changed.

Every alternative is priced by the normal engine against the same catalogue, as one more estimate would be,
so the frozen rules are untouched. Alternatives are the other tiers the destination has prices for, and each
other option in a choice group that has a price in the chosen tier. Nothing is stored.
"""

from __future__ import annotations

from datetime import date

from sqlalchemy.orm import Session

from app.planner import catalogue as C
from app.planner import rules as R
from app.planner import schemas as S
from app.planner import service
from app.planner import texts as T

GROUPS: tuple[S.CompareChange, ...] = ("intercity_transport", "accommodation", "local_transport")


def _alternative(
    change: S.CompareChange,
    key: str,
    name: S.Bilingual,
    result: S.EstimateResult,
    base: S.EstimateResult,
) -> S.Alternative:
    return S.Alternative(
        change=change,
        key=key,
        name=name,
        display_total=result.display_total,
        difference=result.display_total.expected - base.display_total.expected,
        incomplete=bool(result.no_data),
    )


def compare(
    session: Session, request: S.EstimateRequest, *, as_of: date | None = None
) -> S.CompareResult:
    as_of = as_of or service.today()
    service.check_dates(request, as_of)
    catalogue = service.load_catalogue(session, request.destination_id)
    base = service.price(catalogue, request, as_of)

    alternatives: list[S.Alternative] = []
    priced_tiers = {rec.tier for item in catalogue.items for rec in item.records}
    for tier in R.Tier:
        if tier == request.tier or tier.value not in priced_tiers:
            continue
        result = service.price(catalogue, request.model_copy(update={"tier": tier}), as_of)
        alternatives.append(
            _alternative("tier", tier.value, S.Bilingual(**T.TIER[tier]), result, base)
        )

    for group in GROUPS:
        current = getattr(request.choices, group)
        for item in catalogue.items:
            row = item.row
            if row.selection != "choice" or row.choice_group != group or item.key == current:
                continue
            if not any(rec.tier == request.tier.value for rec in item.records):
                continue  # no price in this tier: it would add nothing (D8, no fallback)
            if not C.fits_trip(row, request.days, request.nights):
                continue  # a package of another length cannot be chosen for this trip (#249)
            update: dict[str, object] = {
                "choices": request.choices.model_copy(update={group: item.key})
            }
            if group == "local_transport" and request.vehicle_days is None and current is None:
                update["vehicle_days"] = (
                    1  # the planner's default for a newly chosen vehicle (#251)
                )
            result = service.price(catalogue, request.model_copy(update=update), as_of)
            alternatives.append(
                _alternative(
                    group, item.key, S.Bilingual(bn=row.name_bn, en=row.name_en), result, base
                )
            )

    return S.CompareResult(
        rules_version=base.rules_version,
        catalogue_version=base.catalogue_version,
        base_display_total=base.display_total,
        base_incomplete=bool(base.no_data),
        alternatives=alternatives,
    )
