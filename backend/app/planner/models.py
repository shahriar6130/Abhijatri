"""Cost planner tables (Gantt E06 catalogue, E09 saved trip briefs, E10 maintenance).

Registered from ``app/models.py`` so Alembic, ``Docs/Schema.md`` and the RLS test see them. Migration
``0025_planner_catalogue`` creates them with row-level security and no browser-role grants.

The database enforces the record contract of ``Features/Cost-Planner.md`` section 4 (amount order, capacity
and basis by unit, non-negative values). "``verified_on`` is not in the future" depends on today and is
checked by the service (``app/planner/admin.py``) and the seed loader.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.planner import rules as R


def _in(column: str, values: list[str]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


CATEGORIES = [c.value for c in R.Category]
UNITS = [u.value for u in R.PricingUnit]
TIERS = [t.value for t in R.Tier]
SOURCES = [s.value for s in R.SourceType]
CAPACITY_UNITS = sorted(u.value for u in R.CAPACITY_UNITS)
BASIS_UNITS = sorted(u.value for u, rule in R.UNIT_RULES.items() if rule.period is R.Period.CHOSEN)
SELECTIONS = ["required", "choice", "optional"]
CHOICE_GROUPS = ["intercity_transport", "accommodation", "local_transport"]
RECORD_STATUSES = ["draft", "published", "retired"]
CALENDAR_BANDS = [R.SeasonBand.PEAK.value, R.SeasonBand.PUBLIC_HOLIDAY.value]


class PlannerItem(Base):
    """Something a trip can cost at a destination (a bus route, a hotel class, a park entry, meals)."""

    __tablename__ = "planner_items"
    __table_args__ = (
        UniqueConstraint("destination_id", "item_key", name="uq_planner_items_destination_key"),
        CheckConstraint(_in("category", CATEGORIES), name="ck_planner_items_category"),
        CheckConstraint(_in("selection", SELECTIONS), name="ck_planner_items_selection"),
        CheckConstraint(
            "(selection = 'choice') = (choice_group IS NOT NULL)", name="ck_planner_items_choice_group_iff_choice"
        ),
        CheckConstraint(
            f"choice_group IS NULL OR {_in('choice_group', CHOICE_GROUPS)}", name="ck_planner_items_choice_group"
        ),
        CheckConstraint("item_key ~ '^[a-z0-9][a-z0-9_-]{1,63}$'", name="ck_planner_items_key_format"),
        # #249: a fixed-length package (e.g. a 3-day, 2-night boat) fits only trips of exactly that length.
        CheckConstraint("(fixed_days IS NULL) = (fixed_nights IS NULL)", name="ck_planner_items_fixed_both"),
        CheckConstraint(
            "fixed_days IS NULL OR (fixed_days BETWEEN 1 AND 14 AND fixed_nights BETWEEN 0 AND fixed_days)",
            name="ck_planner_items_fixed_range",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    destination_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("destinations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    item_key: Mapped[str] = mapped_column(String(64), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    selection: Mapped[str] = mapped_column(String(16), nullable=False)
    choice_group: Mapped[str | None] = mapped_column(String(32))
    name_bn: Mapped[str] = mapped_column(String(160), nullable=False)
    name_en: Mapped[str] = mapped_column(String(160), nullable=False)
    description_bn: Mapped[str | None] = mapped_column(Text)
    description_en: Mapped[str | None] = mapped_column(Text)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    fixed_days: Mapped[int | None] = mapped_column(Integer)
    fixed_nights: Mapped[int | None] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


class PlannerPriceRecord(Base):
    """One researched price for an item in one comfort tier (Cost-Planner.md 4), with its provenance (F05)."""

    __tablename__ = "planner_price_records"
    __table_args__ = (
        CheckConstraint(_in("tier", TIERS), name="ck_planner_records_tier"),
        CheckConstraint(_in("unit", UNITS), name="ck_planner_records_unit"),
        CheckConstraint(_in("source_type", SOURCES), name="ck_planner_records_source_type"),
        CheckConstraint(_in("status", RECORD_STATUSES), name="ck_planner_records_status"),
        CheckConstraint("low >= 0 AND low <= expected AND expected <= high", name="ck_planner_records_amount_order"),
        CheckConstraint(
            f"({_in('unit', CAPACITY_UNITS)}) = (capacity IS NOT NULL)", name="ck_planner_records_capacity_by_unit"
        ),
        CheckConstraint("capacity IS NULL OR capacity >= 1", name="ck_planner_records_capacity_positive"),
        CheckConstraint(f"({_in('unit', BASIS_UNITS)}) = (basis IS NOT NULL)", name="ck_planner_records_basis_by_unit"),
        CheckConstraint("basis IS NULL OR basis IN ('day', 'night', 'trip')", name="ck_planner_records_basis"),
        CheckConstraint("reports >= 0", name="ck_planner_records_reports"),
        CheckConstraint("valid_until IS NULL OR valid_until >= verified_on", name="ck_planner_records_validity"),
        CheckConstraint("version >= 1", name="ck_planner_records_version"),
        Index("ix_planner_records_item_tier_status", "item_id", "tier", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    item_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("planner_items.id", ondelete="CASCADE"), nullable=False)
    tier: Mapped[str] = mapped_column(String(16), nullable=False)
    unit: Mapped[str] = mapped_column(String(16), nullable=False)
    capacity: Mapped[int | None] = mapped_column(Integer)
    basis: Mapped[str | None] = mapped_column(String(8))
    low: Mapped[int] = mapped_column(Integer, nullable=False)
    expected: Mapped[int] = mapped_column(Integer, nullable=False)
    high: Mapped[int] = mapped_column(Integer, nullable=False)
    source_type: Mapped[str] = mapped_column(String(24), nullable=False)
    source_ref: Mapped[str] = mapped_column(Text, nullable=False)
    source_url: Mapped[str | None] = mapped_column(Text)
    publisher: Mapped[str] = mapped_column(String(160), nullable=False)
    verified_on: Mapped[date] = mapped_column(Date, nullable=False)
    valid_until: Mapped[date | None] = mapped_column(Date)
    reports: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    language: Mapped[str] = mapped_column(String(8), nullable=False, default="en", server_default="en")
    licence: Mapped[str] = mapped_column(String(160), nullable=False)
    researcher: Mapped[str] = mapped_column(String(120), nullable=False)
    reviewer: Mapped[str | None] = mapped_column(String(120))
    notes: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft", server_default="draft")
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    updated_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    __mapper_args__ = {"version_id_col": version}


class PlannerSeasonDate(Base):
    """A peak or public-holiday date (Cost-Planner.md 6). ``destination_id`` NULL means nationwide."""

    __tablename__ = "planner_season_dates"
    __table_args__ = (
        CheckConstraint(_in("band", CALENDAR_BANDS), name="ck_planner_season_band"),
        Index(
            "uq_planner_season_dates",
            text("coalesce(destination_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
            "day",
            "band",
            unique=True,
        ),
        Index("ix_planner_season_dates_day", "day"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    destination_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("destinations.id", ondelete="CASCADE"))
    day: Mapped[date] = mapped_column(Date, nullable=False)
    band: Mapped[str] = mapped_column(String(16), nullable=False)
    label_bn: Mapped[str] = mapped_column(String(160), nullable=False)
    label_en: Mapped[str] = mapped_column(String(160), nullable=False)
    source_ref: Mapped[str] = mapped_column(Text, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class TripBrief(Base):
    """A member's saved estimate (E09): inputs, the full estimate snapshot, notes and sealed contacts.

    The snapshot is self-contained (lines, sources, dates, confidence), so a client can keep it for offline
    reading. Contacts are personal data: sealed with ``app.fieldcrypt`` (AAD bound to the row), never logged.
    """

    __tablename__ = "trip_briefs"
    __table_args__ = (
        CheckConstraint("char_length(title) BETWEEN 1 AND 120", name="ck_trip_briefs_title"),
        CheckConstraint("notes IS NULL OR char_length(notes) <= 2000", name="ck_trip_briefs_notes"),
        CheckConstraint("version >= 1", name="ck_trip_briefs_version"),
        Index("ix_trip_briefs_owner_updated", "owner_user_id", "updated_at", "id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    destination_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("destinations.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    inputs: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    estimate: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    rules_version: Mapped[str] = mapped_column(String(40), nullable=False)
    catalogue_version: Mapped[str] = mapped_column(String(64), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)
    contacts_enc: Mapped[bytes | None] = mapped_column(LargeBinary)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    __mapper_args__ = {"version_id_col": version}
