"""The planner catalogue (Gantt E06): database rows in, engine inputs out.

Only **published** records of **active** items of a **published** destination are ever priced. Drafts and
retired records are invisible to estimates. The engine itself stays pure (``engine.py``); everything that
needs the database lives here.

``catalogue_version`` is a SHA-256 over every item, record and season date that can affect a destination's
estimates. It is the ETag of the public options, and saved trip briefs store it so a client can tell
whether a brief was calculated from the current catalogue.

Demo prices (``is_demo``) are placeholders for testing. A server running in production never prices with
them, whatever the database holds (#175): a demo set loaded by a script whose own ``APP_ENV`` was not
production would otherwise be served to every visitor as real prices.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Destination, DestinationStatus
from app.planner import engine as E
from app.planner import rules as R
from app.planner.models import PlannerItem, PlannerPriceRecord, PlannerSeasonDate


class CatalogueNotFound(Exception):
    """The destination does not exist, is not published, or has no published price record."""


class InvalidChoice(ValueError):
    """A requested item key is unknown, inactive, or belongs to another selection group."""

    def __init__(self, field: str, value: str) -> None:
        super().__init__(f"{field}: {value}")
        self.field = field
        self.value = value


@dataclass(frozen=True)
class CatalogueItem:
    row: PlannerItem
    records: tuple[PlannerPriceRecord, ...]  # published only, every tier

    @property
    def key(self) -> str:
        return self.row.item_key

    def tiers(self) -> list[str]:
        return sorted({r.tier for r in self.records}, key=[t.value for t in R.Tier].index)


@dataclass(frozen=True)
class Catalogue:
    destination: Destination
    items: tuple[CatalogueItem, ...]
    season_dates: tuple[PlannerSeasonDate, ...]
    version: str
    is_demo: bool
    by_key: dict[str, CatalogueItem] = field(default_factory=dict)
    # Active required items with no published record in any tier. They are always requested, so the
    # engine lists them under ``no_data`` with ``incomplete`` instead of leaving them out silently (D7).
    unpriced_required: tuple[PlannerItem, ...] = ()

    def records_for(self, tier: R.Tier) -> list[E.PriceRecord]:
        return [to_engine_record(rec, item.key) for item in self.items for rec in item.records if rec.tier == tier.value]

    def season(self) -> dict[date, list[R.SeasonBand]]:
        out: dict[date, list[R.SeasonBand]] = defaultdict(list)
        for row in self.season_dates:
            out[row.day].append(R.SeasonBand(row.band))
        return dict(out)


def fits_trip(row: PlannerItem, days: int, nights: int | None) -> bool:
    """#249: a fixed-length item (a 3-day, 2-night package) fits only a trip of exactly that length.

    ``nights`` is the traveller's value or ``None`` for the default, one fewer than the days (Cost-Planner.md 3).
    """
    if row.fixed_days is None:
        return True
    return row.fixed_days == days and row.fixed_nights == (days - 1 if nights is None else nights)


def to_engine_record(row: PlannerPriceRecord, item_key: str) -> E.PriceRecord:
    return E.PriceRecord(
        id=str(row.id),
        item=item_key,
        unit=R.PricingUnit(row.unit),
        source_type=R.SourceType(row.source_type),
        low=row.low,
        expected=row.expected,
        high=row.high,
        verified_on=row.verified_on,
        valid_until=row.valid_until,
        capacity=row.capacity,
        basis=E.Basis(row.basis) if row.basis else None,
        reports=row.reports,
    )


def _published_destination(session: Session, destination_id: uuid.UUID) -> Destination:
    destination = session.get(Destination, destination_id)
    if destination is None or destination.status != DestinationStatus.PUBLISHED:
        raise CatalogueNotFound
    return destination


def _version(
    items: Sequence[CatalogueItem], season: Sequence[PlannerSeasonDate], unpriced: Sequence[PlannerItem] = ()
) -> str:
    canonical: list[Any] = []
    for item in sorted(items, key=lambda i: i.key):
        row = item.row
        canonical.append(
            [
                row.item_key, row.category, row.selection, row.choice_group, row.name_bn, row.name_en,
                row.description_bn, row.description_en, row.sort_order,
                [
                    [str(r.id), r.version, r.tier, r.unit, r.capacity, r.basis, r.low, r.expected, r.high,
                     r.source_type, r.source_ref, r.source_url, r.publisher, r.verified_on.isoformat(),
                     r.valid_until.isoformat() if r.valid_until else None, r.reports, r.is_demo]
                    for r in sorted(item.records, key=lambda r: str(r.id))
                ],
            ]
        )
    canonical.append(
        sorted([d.day.isoformat(), d.band, str(d.destination_id or ""), d.label_bn, d.label_en] for d in season)
    )
    if unpriced:  # appended only when present, so existing catalogue versions do not change
        canonical.append(
            sorted([u.item_key, u.category, u.name_bn, u.name_en, u.sort_order] for u in unpriced)
        )
    payload = json.dumps(canonical, ensure_ascii=False, separators=(",", ":"), default=str)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def demo_allowed() -> bool:
    """Demo prices and demo season dates are used only outside production (#175)."""
    return not get_settings().is_production


def season_rows(
    session: Session,
    destination_id: uuid.UUID,
    start: date | None = None,
    end: date | None = None,
    *,
    include_demo: bool | None = None,
) -> list[PlannerSeasonDate]:
    query = select(PlannerSeasonDate).where(
        or_(PlannerSeasonDate.destination_id == destination_id, PlannerSeasonDate.destination_id.is_(None))
    )
    if not (demo_allowed() if include_demo is None else include_demo):
        query = query.where(PlannerSeasonDate.is_demo.is_(False))
    if start is not None:
        query = query.where(PlannerSeasonDate.day >= start)
    if end is not None:
        query = query.where(PlannerSeasonDate.day <= end)
    return list(session.scalars(query.order_by(PlannerSeasonDate.day, PlannerSeasonDate.band)))


def load(session: Session, destination_id: uuid.UUID, *, include_demo: bool | None = None) -> Catalogue:
    """The published catalogue of one published destination, or ``CatalogueNotFound``.

    ``include_demo`` defaults to "outside production only" (``demo_allowed``). Without demo records an
    item that only ever had demo prices is unpriced: an optional one is left out, a required one is
    listed under ``unpriced_required`` like any other required item with no price.
    """
    if include_demo is None:
        include_demo = demo_allowed()
    destination = _published_destination(session, destination_id)
    items = list(
        session.scalars(
            select(PlannerItem)
            .where(PlannerItem.destination_id == destination_id, PlannerItem.is_active.is_(True))
            .order_by(PlannerItem.sort_order, PlannerItem.item_key)
        )
    )
    records: dict[uuid.UUID, list[PlannerPriceRecord]] = defaultdict(list)
    if items:
        query = select(PlannerPriceRecord).where(
            PlannerPriceRecord.item_id.in_([i.id for i in items]), PlannerPriceRecord.status == "published"
        )
        if not include_demo:
            query = query.where(PlannerPriceRecord.is_demo.is_(False))
        for rec in session.scalars(query.order_by(PlannerPriceRecord.id)):
            records[rec.item_id].append(rec)
    if not any(records[i.id] for i in items):
        raise CatalogueNotFound
    return _assemble(destination, items, records, tuple(season_rows(session, destination_id, include_demo=include_demo)))


def load_all(session: Session, *, include_demo: bool | None = None) -> list[Catalogue]:
    """Every published catalogue in four queries, for the destination list (#265: one ``load`` per destination
    held a database connection for about 21 queries). The same rules as ``load``."""
    if include_demo is None:
        include_demo = demo_allowed()
    ids = published_destination_ids(session)
    if not ids:
        return []
    destinations = {d.id: d for d in session.scalars(select(Destination).where(Destination.id.in_(ids)))}
    items_by_destination: dict[uuid.UUID, list[PlannerItem]] = defaultdict(list)
    for item in session.scalars(
        select(PlannerItem)
        .where(PlannerItem.destination_id.in_(ids), PlannerItem.is_active.is_(True))
        .order_by(PlannerItem.sort_order, PlannerItem.item_key)
    ):
        items_by_destination[item.destination_id].append(item)
    records: dict[uuid.UUID, list[PlannerPriceRecord]] = defaultdict(list)
    item_ids = [i.id for items in items_by_destination.values() for i in items]
    if item_ids:
        query = select(PlannerPriceRecord).where(PlannerPriceRecord.item_id.in_(item_ids), PlannerPriceRecord.status == "published")
        if not include_demo:
            query = query.where(PlannerPriceRecord.is_demo.is_(False))
        for rec in session.scalars(query.order_by(PlannerPriceRecord.id)):
            records[rec.item_id].append(rec)
    season_query = select(PlannerSeasonDate).where(
        or_(PlannerSeasonDate.destination_id.in_(ids), PlannerSeasonDate.destination_id.is_(None))
    )
    if not include_demo:
        season_query = season_query.where(PlannerSeasonDate.is_demo.is_(False))
    seasons = list(session.scalars(season_query.order_by(PlannerSeasonDate.day, PlannerSeasonDate.band)))
    out = []
    for destination_id in ids:
        destination = destinations.get(destination_id)
        items = items_by_destination.get(destination_id, [])
        if destination is None or destination.status != DestinationStatus.PUBLISHED or not any(records[i.id] for i in items):
            continue
        season = tuple(r for r in seasons if r.destination_id in (None, destination_id))
        out.append(_assemble(destination, items, records, season))
    return out


def _assemble(
    destination: Destination,
    items: list[PlannerItem],
    records: dict[uuid.UUID, list[PlannerPriceRecord]],
    season: tuple[PlannerSeasonDate, ...],
) -> Catalogue:
    priced = tuple(CatalogueItem(i, tuple(records[i.id])) for i in items if records[i.id])
    unpriced = tuple(i for i in items if not records[i.id] and i.selection == "required")
    return Catalogue(
        destination=destination,
        items=priced,
        season_dates=season,
        version=_version(priced, season, unpriced),
        is_demo=any(r.is_demo for i in priced for r in i.records),
        by_key={i.key: i for i in priced},
        unpriced_required=unpriced,
    )


@dataclass(frozen=True)
class Choices:
    """What the traveller picked. ``None`` in a choice group means "not needed" (e.g. own transport)."""

    intercity_transport: str | None = None
    accommodation: str | None = None
    local_transport: str | None = None
    activities: tuple[str, ...] = ()

    def of_group(self, group: str) -> str | None:
        return getattr(self, group)  # type: ignore[no-any-return]


def requested_items(catalogue: Catalogue, choices: Choices, meals_per_day: int) -> list[str]:
    """The items to price, in display order: required items, the chosen item of each group, then activities.

    Food is required only when ``meals_per_day > 0``. A key that is unknown, belongs to another group, or is
    not optional raises ``InvalidChoice`` (the API answers 422).
    """
    for group in ("intercity_transport", "accommodation", "local_transport"):
        key = choices.of_group(group)
        if key is not None:
            item = catalogue.by_key.get(key)
            if item is None or item.row.selection != "choice" or item.row.choice_group != group:
                raise InvalidChoice(f"choices.{group}", key)
    for key in choices.activities:
        item = catalogue.by_key.get(key)
        if item is None or item.row.selection != "optional":
            raise InvalidChoice("choices.activities", key)

    wanted: list[str] = []
    for item in catalogue.items:
        row = item.row
        if row.selection == "required":
            if row.category == R.Category.FOOD.value and meals_per_day == 0:
                continue
            wanted.append(item.key)
            continue
        chosen_in_group = row.selection == "choice" and choices.of_group(row.choice_group or "") == item.key
        picked_activity = row.selection == "optional" and item.key in choices.activities
        if chosen_in_group or picked_activity:
            wanted.append(item.key)
    # Required items nobody has priced yet: requested, so they surface as no_data (D7), never as a silent 0.
    for row in catalogue.unpriced_required:
        if row.category == R.Category.FOOD.value and meals_per_day == 0:
            continue
        wanted.append(row.item_key)
    return wanted


def published_destination_ids(session: Session) -> list[uuid.UUID]:
    rows = session.execute(
        select(PlannerItem.destination_id)
        .join(PlannerPriceRecord, PlannerPriceRecord.item_id == PlannerItem.id)
        .join(Destination, Destination.id == PlannerItem.destination_id)
        .where(
            PlannerPriceRecord.status == "published",
            PlannerItem.is_active.is_(True),
            Destination.status == DestinationStatus.PUBLISHED,
        )
        .distinct()
    ).scalars()
    return list(rows)


def freshness_of(record: PlannerPriceRecord, today: date) -> str:
    engine_record = to_engine_record(record, "-")
    if E.is_expired(engine_record, today):
        return "expired"
    return "stale" if E.is_stale(engine_record, today) else "fresh"


def coverage(session: Session, today: date, destination_ids: Iterable[uuid.UUID] | None = None) -> list[dict[str, Any]]:
    """For staff and researchers (E02 to E05, E14): every item x tier with the state of its best record."""
    query = select(PlannerItem).where(PlannerItem.is_active.is_(True))
    if destination_ids is not None:
        query = query.where(PlannerItem.destination_id.in_(list(destination_ids)))
    items = list(session.scalars(query.order_by(PlannerItem.destination_id, PlannerItem.sort_order, PlannerItem.item_key)))
    records: dict[uuid.UUID, list[PlannerPriceRecord]] = defaultdict(list)
    if items:
        for rec in session.scalars(
            select(PlannerPriceRecord).where(
                PlannerPriceRecord.item_id.in_([i.id for i in items]), PlannerPriceRecord.status == "published"
            )
        ):
            records[rec.item_id].append(rec)
    out = []
    for item in items:
        tiers = {}
        for tier in R.Tier:
            recs = [r for r in records[item.id] if r.tier == tier.value]
            chosen = E.choose_record([to_engine_record(r, item.item_key) for r in recs], today)
            if chosen is None:
                state = "expired" if recs else "missing"
            else:
                row = next(r for r in recs if str(r.id) == chosen.id)
                state = "demo" if row.is_demo else freshness_of(row, today)
            tiers[tier.value] = {"state": state, "records": len(recs)}
        out.append(
            {
                "destination_id": str(item.destination_id),
                "item_id": str(item.id),
                "item_key": item.item_key,
                "category": item.category,
                "selection": item.selection,
                "choice_group": item.choice_group,
                "name_en": item.name_en,
                "tiers": tiers,
            }
        )
    return out


def upcoming_season(catalogue: Catalogue, today: date, days: int = 366) -> list[PlannerSeasonDate]:
    end = today + timedelta(days=days)
    return [d for d in catalogue.season_dates if today <= d.day <= end]
