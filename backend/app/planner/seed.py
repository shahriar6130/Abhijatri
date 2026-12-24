"""Planner seed files (Gantt E02 to E05 research, plus demo data for testing).

File format ``abhijatri-planner-seed-1`` (JSON, one file per destination or several in one file)::

    {
      "format": "abhijatri-planner-seed-1",
      "is_demo": false,
      "destinations": [
        {"name_en": "Cox's Bazar",            # matched to destinations.name_en
         "items": [
           {"item_key": "bus-dhaka", "category": "intercity_transport", "selection": "choice",
            "choice_group": "intercity_transport", "name_bn": "...", "name_en": "...", "sort_order": 10,
            "records": [
              {"tier": "economy", "unit": "per_person", "low": 800, "expected": 950, "high": 1100,
               "source_type": "verified_operator", "source_ref": "...", "source_url": null,
               "publisher": "...", "verified_on": "2026-11-25", "valid_until": null, "reports": 3,
               "licence": "...", "researcher": "...", "language": "en"}]}]}],
      "season_dates": [{"day": "2026-12-16", "band": "public_holiday", "label_bn": "...", "label_en": "...",
                        "source_ref": "...", "destination": null}]
    }

Keys starting with ``_`` are comments and ignored. Loading is idempotent: items are matched by destination and
``item_key``, records and season dates get stable UUIDv5 ids, and a seeded record that disappears from its file
is retired (never deleted). Loading a research file also switches off items of that destination that the file
no longer lists and that only ever had demo prices; staff items and items with researched prices are kept.
A research holiday replaces the demo one on the same day.
Every record passes the same contract as staff edits (Cost-Planner.md 4).
Demo files (``"is_demo": true``) are refused when the app runs in production, and ``scripts/seed_planner.py``
refuses them for any database that is not on this machine (#175: a local run with ``APP_ENV=development`` and the
production ``DATABASE_URL`` once loaded them into production). A production server never prices with demo
records even if some are present (``catalogue.demo_allowed``).
"""

from __future__ import annotations

import json
import uuid
from collections import Counter
from datetime import date
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Destination
from app.planner import engine as E
from app.planner import rules as R
from app.planner.models import PlannerItem, PlannerPriceRecord, PlannerSeasonDate
from app.planner.schemas import KEY_PATTERN

FORMAT = "abhijatri-planner-seed-1"
NAMESPACE = uuid.UUID("0f6c9a3e-1d2b-4c5e-8f7a-9b0c1d2e3f40")


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def _drop_comments(cls, data: Any) -> Any:
        if isinstance(data, dict):
            return {k: v for k, v in data.items() if not str(k).startswith("_")}
        return data


class SeedRecord(_Model):
    key: str | None = Field(default=None, max_length=64, description="Optional stable key when one item has several sources")
    tier: R.Tier
    unit: R.PricingUnit
    capacity: int | None = Field(default=None, ge=1, le=500)
    basis: E.Basis | None = None
    low: int = Field(ge=0)
    expected: int = Field(ge=0)
    high: int = Field(ge=0)
    source_type: R.SourceType
    source_ref: str = Field(min_length=3)
    source_url: str | None = None
    publisher: str = Field(min_length=1, max_length=160)
    verified_on: date
    valid_until: date | None = None
    reports: int = Field(default=0, ge=0)
    licence: str = Field(min_length=1, max_length=160)
    researcher: str = Field(min_length=1, max_length=120)
    reviewer: str | None = None
    language: Literal["bn", "en"] = "en"
    notes: str | None = None


class SeedItem(_Model):
    item_key: str = Field(min_length=2, max_length=64, pattern=KEY_PATTERN)
    category: R.Category
    selection: Literal["required", "choice", "optional"]
    choice_group: Literal["intercity_transport", "accommodation", "local_transport"] | None = None
    name_bn: str = Field(min_length=1, max_length=160)
    name_en: str = Field(min_length=1, max_length=160)
    description_bn: str | None = None
    description_en: str | None = None
    sort_order: int = Field(default=0, ge=0)
    fixed_days: int | None = Field(default=None, ge=1, le=R.MAX_DAYS, description="#249: fits only trips of this length")
    fixed_nights: int | None = Field(default=None, ge=0, le=R.MAX_DAYS)
    records: list[SeedRecord] = Field(default_factory=list)

    @model_validator(mode="after")
    def _group_iff_choice(self) -> SeedItem:
        if (self.selection == "choice") != (self.choice_group is not None):
            raise ValueError(f"{self.item_key}: choice_group is required exactly when selection is 'choice'")
        if (self.fixed_days is None) != (self.fixed_nights is None):
            raise ValueError(f"{self.item_key}: fixed_days and fixed_nights go together")
        if self.fixed_days is not None and self.fixed_nights is not None and self.fixed_nights > self.fixed_days:
            raise ValueError(f"{self.item_key}: fixed_nights cannot exceed fixed_days")
        return self


class SeedDestination(_Model):
    name_en: str = Field(min_length=1)
    items: list[SeedItem] = Field(default_factory=list)


class SeedSeason(_Model):
    day: date
    band: Literal["peak", "public_holiday"]
    label_bn: str = Field(min_length=1, max_length=160)
    label_en: str = Field(min_length=1, max_length=160)
    source_ref: str = Field(min_length=3)
    destination: str | None = Field(default=None, description="English destination name; null = nationwide")


class SeedFile(_Model):
    format: Literal["abhijatri-planner-seed-1"]
    is_demo: bool = False
    destinations: list[SeedDestination] = Field(default_factory=list)
    season_dates: list[SeedSeason] = Field(default_factory=list)


class SeedError(ValueError):
    """A seed file is malformed or breaks the record contract. ``problems`` lists every problem found."""

    def __init__(self, problems: list[str]) -> None:
        super().__init__("; ".join(problems))
        self.problems = problems


def parse(raw: str | bytes | dict[str, Any], *, today: date, source: str = "seed") -> SeedFile:
    """Parse and fully validate a seed file without touching the database."""
    try:
        data = json.loads(raw) if isinstance(raw, (str, bytes)) else raw
        seed = SeedFile.model_validate(data)
    except (ValueError, ValidationError) as error:
        raise SeedError([f"{source}: {error}"]) from error
    problems: list[str] = []
    for dest in seed.destinations:
        keys = Counter(i.item_key for i in dest.items)
        problems += [f"{source}: {dest.name_en}: item_key {k!r} repeats" for k, n in keys.items() if n > 1]
        for item in dest.items:
            seen: set[tuple[str, str]] = set()
            for index, rec in enumerate(item.records):
                where = f"{source}: {dest.name_en}/{item.item_key}/{rec.tier.value}#{index}"
                identity = (rec.tier.value, record_key(rec))
                if identity in seen:
                    problems.append(f"{where}: two records share tier and key; give one a 'key'")
                seen.add(identity)
                try:
                    E.check_record(to_engine(rec, item.item_key))
                except E.InvalidRecord as error:
                    problems.append(f"{where}: {error.problem}")
                if rec.unit not in E.BASIS_UNITS and rec.basis is not None:
                    problems.append(f"{where}: basis is only for per_group and per_day_night")
                if rec.unit not in R.CAPACITY_UNITS and rec.capacity is not None:
                    problems.append(f"{where}: capacity is only for per_room, per_vehicle and per_group")
                if rec.verified_on > today:
                    problems.append(f"{where}: verified_on is in the future")
                if rec.valid_until is not None and rec.valid_until < rec.verified_on:
                    problems.append(f"{where}: valid_until is before verified_on")
    if problems:
        raise SeedError(problems)
    return seed


def record_key(rec: SeedRecord) -> str:
    return rec.key or f"{rec.source_type.value}:{rec.publisher}"


def to_engine(rec: SeedRecord, item_key: str) -> E.PriceRecord:
    return E.PriceRecord(
        id=record_key(rec), item=item_key, unit=rec.unit, source_type=rec.source_type, low=rec.low,
        expected=rec.expected, high=rec.high, verified_on=rec.verified_on, valid_until=rec.valid_until,
        capacity=rec.capacity, basis=rec.basis, reports=rec.reports,
    )


def _id(*parts: str) -> uuid.UUID:
    return uuid.uuid5(NAMESPACE, ":".join(("planner", *parts)))


def load(session: Session, seed: SeedFile, *, production: bool) -> dict[str, int]:
    """Write a parsed seed into the database (caller commits). Returns counts for the operator."""
    if seed.is_demo and production:
        raise SeedError(["demo price data is never loaded in production"])
    names = {d.name_en: d for d in session.scalars(select(Destination))}
    missing = sorted({d.name_en for d in seed.destinations} - names.keys())
    missing += sorted({s.destination for s in seed.season_dates if s.destination} - names.keys())
    if missing:
        raise SeedError([f"unknown destination (seed the destinations first): {m}" for m in missing])

    counts = Counter[str]()
    for dest in seed.destinations:
        destination = names[dest.name_en]
        for spec in dest.items:
            item = session.scalars(
                select(PlannerItem).where(PlannerItem.destination_id == destination.id, PlannerItem.item_key == spec.item_key)
            ).first()
            fields = spec.model_dump(exclude={"records"}, mode="json")
            if item is None:
                item = PlannerItem(id=_id(str(destination.id), spec.item_key), destination_id=destination.id, **fields)
                session.add(item)
                counts["items_created"] += 1
            else:
                for name, value in fields.items():
                    setattr(item, name, value)
                item.is_active = True
                counts["items_updated"] += 1
            session.flush()
            keep: set[uuid.UUID] = set()
            for rec in spec.records:
                record_id = _id(str(destination.id), spec.item_key, rec.tier.value, record_key(rec), "demo" if seed.is_demo else "real")
                keep.add(record_id)
                values = rec.model_dump(exclude={"key"}, mode="json")
                values["verified_on"], values["valid_until"] = rec.verified_on, rec.valid_until
                row = session.get(PlannerPriceRecord, record_id)
                if row is None:
                    session.add(PlannerPriceRecord(id=record_id, item_id=item.id, status="published", is_demo=seed.is_demo, **values))
                    counts["records_created"] += 1
                else:
                    changed = any(getattr(row, k) != v for k, v in values.items()) or row.status != "published"
                    if changed:
                        for name, value in values.items():
                            setattr(row, name, value)
                        row.status = "published"
                        counts["records_updated"] += 1
            stale = session.scalars(
                select(PlannerPriceRecord).where(
                    PlannerPriceRecord.item_id == item.id,
                    PlannerPriceRecord.is_demo.is_(seed.is_demo),
                    PlannerPriceRecord.created_by.is_(None),
                    PlannerPriceRecord.status != "retired",
                )
            )
            for row in stale:
                if row.id not in keep:
                    row.status = "retired"  # no longer in its seed file
                    counts["records_retired"] += 1
        if dest.items and not seed.is_demo:
            counts["items_deactivated"] += _deactivate_demo_only_items(session, destination.id, {i.item_key for i in dest.items})
    for day in seed.season_dates:
        dest_id = names[day.destination].id if day.destination else None
        season_id = _id(str(dest_id or "nationwide"), day.day.isoformat(), day.band)
        season_row = session.get(PlannerSeasonDate, season_id)
        values = {"label_bn": day.label_bn, "label_en": day.label_en, "source_ref": day.source_ref}
        if season_row is None:
            session.add(PlannerSeasonDate(id=season_id, destination_id=dest_id, day=day.day, band=day.band,
                                          is_demo=seed.is_demo, **values))
            counts["season_created"] += 1
        elif season_row.is_demo or not seed.is_demo:  # demo data never overwrites a researched date
            for name, value in values.items():
                setattr(season_row, name, value)
            season_row.is_demo = seed.is_demo
    session.flush()
    return {name: n for name, n in counts.items() if n}


def _deactivate_demo_only_items(session: Session, destination_id: uuid.UUID, listed: set[str]) -> int:
    """Switch off items that came from the demo data and are not in the research file. Otherwise a demo-only
    required item would show as ``no_data`` for ever once the demo prices are gone."""
    changed = 0
    for item in session.scalars(
        select(PlannerItem).where(PlannerItem.destination_id == destination_id, PlannerItem.is_active.is_(True))
    ):
        if item.item_key in listed:
            continue
        kinds = set(session.scalars(select(PlannerPriceRecord.is_demo).where(PlannerPriceRecord.item_id == item.id)))
        if kinds == {True}:
            item.is_active = False
            changed += 1
    return changed


def remove_demo(session: Session) -> dict[str, int]:
    """Retire every demo price record and delete demo season dates (before real data goes live)."""
    retired = 0
    for row in session.scalars(select(PlannerPriceRecord).where(PlannerPriceRecord.is_demo.is_(True), PlannerPriceRecord.status != "retired")):
        row.status = "retired"
        retired += 1
    demo_days = list(session.scalars(select(PlannerSeasonDate).where(PlannerSeasonDate.is_demo.is_(True))))
    for day in demo_days:
        session.delete(day)
    session.flush()
    return {"records_retired": retired, "season_deleted": len(demo_days)}


def read(path: Path, *, today: date) -> SeedFile:
    return parse(path.read_text(encoding="utf-8"), today=today, source=path.name)
