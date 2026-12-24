"""E02 to E05 support: planner seed files, the loader, and the demo data. Test IDs PLN-SEED-01 to PLN-SEED-11."""

from __future__ import annotations

import copy
import json
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Destination, DestinationStatus
from app.planner import rules as R
from app.planner import schemas as S
from app.planner import seed, service, suggestions
from app.planner.models import PlannerItem, PlannerPriceRecord, PlannerSeasonDate

SEED_DIR = Path(__file__).resolve().parents[1] / "scripts" / "planner_seed"
DEMO = json.loads((SEED_DIR / "demo.json").read_text(encoding="utf-8"))
TODAY = date(2026, 12, 2)
PRICING_AS_OF = date(2026, 12, 21)  # fixed for the trip and freshness assertions
RESEARCH_FILES = ("bandarban", "calendar", "coxs-bazar", "sajek-valley", "sundarbans", "sylhet")
DESTINATIONS = ["Cox's Bazar", "Sajek Valley", "Sylhet", "Sundarbans", "Bandarban"]


def tiny(**record: Any) -> dict[str, Any]:
    rec = {"tier": "standard", "unit": "per_room", "capacity": 2, "low": 1000, "expected": 1200, "high": 1500,
           "source_type": "community_report", "source_ref": "Traveller reports", "publisher": "Reports", "verified_on": "2026-11-20",
           "reports": 3, "licence": "Facts", "researcher": "R"}
    rec.update(record)
    return {"format": "abhijatri-planner-seed-1", "destinations": [{"name_en": "Sylhet", "items": [
        {"item_key": "room", "category": "accommodation", "selection": "choice", "choice_group": "accommodation",
         "name_bn": "রুম", "name_en": "Room", "records": [rec]}]}]}


# PLN-SEED-01: the committed research files and the demo data are valid.
def test_committed_seed_files_are_valid() -> None:
    files = sorted(SEED_DIR.glob("*.json"))
    assert {p.stem for p in files} == {*RESEARCH_FILES, "demo"}
    validation_day = service.today()
    for path in files:
        parsed = seed.read(path, today=validation_day)
        assert parsed.is_demo is (path.stem == "demo")
    demo = seed.read(SEED_DIR / "demo.json", today=TODAY)
    assert [d.name_en for d in demo.destinations] == DESTINATIONS


# PLN-SEED-02: the demo data covers every tier of every required and choice item, and every pricing unit.
def test_demo_data_covers_the_catalogue() -> None:
    demo = seed.read(SEED_DIR / "demo.json", today=TODAY)
    units = {r.unit.value for d in demo.destinations for i in d.items for r in i.records}
    assert units == {"per_person", "per_entry", "per_room", "per_vehicle", "per_group", "per_meal", "per_day_night", "per_trip"}
    for dest in demo.destinations:
        for item in dest.items:
            if item.selection != "optional":
                assert {r.tier.value for r in item.records} == {"economy", "standard", "premium"}, (dest.name_en, item.item_key)
            assert all(r.source_ref.startswith("Demo data") for r in item.records)
    stale = [r for d in demo.destinations for i in d.items for r in i.records if r.verified_on < date(2026, 8, 2)]
    expired = [r for d in demo.destinations for i in d.items for r in i.records if r.valid_until and r.valid_until < TODAY]
    assert len(stale) == 2 and len(expired) == 1  # Sajek meals (stale) and the Sylhet old rate card (stale and expired)


# PLN-SEED-03: every contract problem is reported, with where it is.
@pytest.mark.parametrize(
    ("record", "problem"),
    [
        ({"low": 2000}, "low <= expected <= high"),
        ({"capacity": None}, "capacity >= 1 is required"),
        ({"unit": "per_person"}, "capacity is only for"),
        ({"unit": "per_group", "capacity": 4}, "basis is required"),
        ({"verified_on": "2027-01-01"}, "verified_on is in the future"),
        ({"valid_until": "2026-01-01"}, "valid_until is before verified_on"),
    ],
)
def test_bad_records_are_rejected(record: dict[str, Any], problem: str) -> None:
    with pytest.raises(seed.SeedError) as error:
        seed.parse(tiny(**record), today=TODAY, source="t.json")
    assert any(problem in p and "t.json: Sylhet/room/standard#0" in p for p in error.value.problems), error.value.problems


def test_structural_problems_are_rejected() -> None:
    for broken in (
        {**tiny(), "format": "something-else"},
        {**tiny(), "surprise": True},
    ):
        with pytest.raises(seed.SeedError):
            seed.parse(broken, today=TODAY)
    no_group = copy.deepcopy(tiny())
    no_group["destinations"][0]["items"][0]["choice_group"] = None
    with pytest.raises(seed.SeedError):
        seed.parse(no_group, today=TODAY)
    repeated = copy.deepcopy(tiny())
    repeated["destinations"][0]["items"] *= 2
    with pytest.raises(seed.SeedError, match="repeats"):
        seed.parse(repeated, today=TODAY)
    commented = {**tiny(), "_note": "comments are allowed"}
    assert seed.parse(commented, today=TODAY).destinations[0].items[0].item_key == "room"


def _destinations(session: Session) -> None:
    for name in DESTINATIONS:
        session.add(Destination(status=DestinationStatus.PUBLISHED, name_bn=name, name_en=name))
    session.commit()


def _count(session: Session, model: type, *where: Any) -> int:
    return session.scalar(select(func.count()).select_from(model).where(*where)) or 0


# PLN-SEED-04: the demo loads, and loading twice changes nothing.
@pytest.mark.integration
def test_demo_loads_idempotently(postgres_session: Session) -> None:
    _destinations(postgres_session)
    demo = seed.read(SEED_DIR / "demo.json", today=TODAY)
    first = seed.load(postgres_session, demo, production=False)
    postgres_session.commit()
    records = sum(len(i.records) for d in demo.destinations for i in d.items)
    assert first["records_created"] == records and first["items_created"] == 38 and first["season_created"] == len(demo.season_dates)
    second = seed.load(postgres_session, demo, production=False)
    postgres_session.commit()
    assert "records_created" not in second and "records_updated" not in second and "records_retired" not in second
    assert _count(postgres_session, PlannerPriceRecord, PlannerPriceRecord.is_demo.is_(True)) == records
    assert _count(postgres_session, PlannerSeasonDate) == len(demo.season_dates)


# PLN-SEED-05: demo data never reaches production, and it can be removed in one step.
@pytest.mark.integration
def test_demo_is_refused_in_production_and_removable(postgres_session: Session) -> None:
    _destinations(postgres_session)
    demo = seed.read(SEED_DIR / "demo.json", today=TODAY)
    with pytest.raises(seed.SeedError, match="never loaded in production"):
        seed.load(postgres_session, demo, production=True)
    seed.load(postgres_session, demo, production=False)
    postgres_session.commit()
    removed = seed.remove_demo(postgres_session)
    postgres_session.commit()
    assert removed["records_retired"] == _count(postgres_session, PlannerPriceRecord)
    assert _count(postgres_session, PlannerPriceRecord, PlannerPriceRecord.status != "retired") == 0
    assert _count(postgres_session, PlannerSeasonDate) == 0


# PLN-SEED-06: a record removed from its file is retired, never deleted; a changed price updates in place.
@pytest.mark.integration
def test_research_files_sync(postgres_session: Session) -> None:
    _destinations(postgres_session)
    data = tiny()
    data["destinations"][0]["items"][0]["records"].append({**data["destinations"][0]["items"][0]["records"][0], "tier": "premium", "expected": 3000, "high": 3500})
    seed.load(postgres_session, seed.parse(data, today=TODAY), production=False)
    postgres_session.commit()
    data["destinations"][0]["items"][0]["records"] = [{**data["destinations"][0]["items"][0]["records"][0], "expected": 1300}]
    counts = seed.load(postgres_session, seed.parse(data, today=TODAY), production=False)
    postgres_session.commit()
    assert counts["records_updated"] == 1 and counts["records_retired"] == 1
    rows = {r.tier: r for r in postgres_session.scalars(select(PlannerPriceRecord))}
    assert rows["standard"].expected == 1300 and rows["standard"].status == "published" and rows["premium"].status == "retired"
    assert rows["standard"].is_demo is False


# PLN-SEED-07: an unknown destination stops the load before anything is written.
@pytest.mark.integration
def test_unknown_destination(postgres_session: Session) -> None:
    data = tiny()
    with pytest.raises(seed.SeedError, match="unknown destination"):
        seed.load(postgres_session, seed.parse(data, today=TODAY), production=False)
    assert _count(postgres_session, PlannerItem) == 0


def _research() -> list[seed.SeedFile]:
    validation_day = service.today()
    return [seed.read(SEED_DIR / f"{name}.json", today=validation_day) for name in RESEARCH_FILES]


# PLN-SEED-08: every researched price names an openable source that is not Google, and official means a public body.
def test_researched_prices_have_real_sources() -> None:
    public_bodies = ("BRTA", "Bangladesh Railway", "Forest Department", "District Administration")
    records = [(d.name_en, i.item_key, r) for f in _research() for d in f.destinations for i in d.items for r in i.records]
    assert {name for name, _, _ in records} == set(DESTINATIONS)
    for name, key, rec in records:
        where = (name, key, rec.tier.value)
        assert rec.source_url and rec.source_url.startswith("https://") and "google." not in rec.source_url, where
        assert "Tk" in rec.source_ref, where  # the figure the price comes from
        if rec.source_type is R.SourceType.OFFICIAL:
            assert any(body in rec.publisher for body in public_bodies), where
        else:
            assert rec.reports >= 1, where


# PLN-SEED-09: the holiday calendar has each day once, and no invented peak season.
def test_holiday_calendar() -> None:
    days = seed.read(SEED_DIR / "calendar.json", today=service.today()).season_dates
    assert len({(d.day, d.destination) for d in days}) == len(days)
    assert {d.band for d in days} == {"public_holiday"} and {d.day.year for d in days} == {2026, 2027}
    assert {d.destination for d in days if d.day == date(2027, 4, 13)} == {"Bandarban", "Sajek Valley"}


# PLN-SEED-10: real data replaces the demo data completely, whichever is removed or loaded first.
@pytest.mark.integration
@pytest.mark.parametrize("remove_first", [True, False])
def test_research_replaces_demo(postgres_session: Session, remove_first: bool) -> None:
    session = postgres_session
    _destinations(session)
    seed.load(session, seed.read(SEED_DIR / "demo.json", today=TODAY), production=False)
    if remove_first:
        seed.remove_demo(session)
    for data in _research():
        seed.load(session, data, production=False)
    if not remove_first:
        seed.remove_demo(session)
    session.commit()
    calendar = seed.read(SEED_DIR / "calendar.json", today=service.today()).season_dates
    assert _count(session, PlannerSeasonDate) == len(calendar)
    assert _count(session, PlannerSeasonDate, PlannerSeasonDate.is_demo.is_(True)) == 0
    listed = {(d.name_en, i.item_key) for f in _research() for d in f.destinations for i in d.items}
    active = session.execute(
        select(Destination.name_en, PlannerItem.item_key)
        .join(PlannerItem, PlannerItem.destination_id == Destination.id)
        .where(PlannerItem.is_active.is_(True))
    )
    assert {(name, key) for name, key in active} == listed
    again = [seed.load(session, data, production=False) for data in _research()]
    assert all(not {"records_created", "records_updated", "records_retired", "items_deactivated"} & c.keys() for c in again)


# PLN-SEED-11: the researched catalogue prices real trips; checked by hand for Cox's Bazar.
@pytest.mark.integration
def test_researched_catalogue_prices_trips(postgres_session: Session) -> None:
    session = postgres_session
    _destinations(session)
    for data in _research():
        seed.load(session, data, production=False)
    session.commit()
    monday = date(2027, 1, 11)  # no weekend or holiday in the three days
    request = S.SuggestionRequest(start_date=monday, days=3, party=4, tier=R.Tier.STANDARD, vehicle_days=1)
    items = {i.destination.name.en: i for i in suggestions.suggest(session, request, as_of=PRICING_AS_OF).items}
    assert set(items) == set(DESTINATIONS) and not any(i.is_demo for i in items.values())
    assert {n for n, i in items.items() if not i.complete} == {"Sylhet", "Bandarban"}  # no standard meal price
    # Train 4*2886 + 2 rooms*2 nights*4800 + meals 4*3*3*600 + transfer 2*400 + CNG 2*1500 = 56144
    assert items["Cox's Bazar"].estimate_choices.intercity_transport == "train-dhaka"
    assert items["Cox's Bazar"].total.expected == "55344"  # the station transfer (800) is optional since #258
    # Bus 4*1950 + package 4*14500 = 65800: the package holds the meals, fees, guide and guard
    assert items["Sundarbans"].total.expected == "65800"
    day_after = S.SuggestionRequest(start_date=monday + timedelta(days=1), days=1, party=2, tier=R.Tier.ECONOMY)
    day_trip = {i.destination.name.en: i for i in suggestions.suggest(session, day_after, as_of=PRICING_AS_OF).items}
    assert day_trip["Sundarbans"].complete is False
    with_choices = S.EstimateRequest(
        destination_id=items["Sylhet"].destination.id, start_date=monday, days=2, party=2, tier=R.Tier.ECONOMY,
        choices=S.ChoicesIn(intercity_transport="train-dhaka"),
    )
    # Sylhet economy meals: our estimate from one menu (Prothom Alo, 21 Dec 2026), so priced but low confidence
    economy = service.calculate(session, with_choices, as_of=PRICING_AS_OF)
    assert economy.no_data == []
    meals = next(line for line in economy.lines if line.item_key == "meals")
    assert Decimal(meals.cost.expected) == 2 * 2 * 3 * 205 and Decimal(meals.confidence) < Decimal("0.8")
    standard = with_choices.model_copy(update={"tier": R.Tier.STANDARD})
    assert [i.item_key for i in service.calculate(session, standard, as_of=PRICING_AS_OF).no_data] == ["meals"]


# #249: a fixed-length package states both its days and its nights, nights never above days.
@pytest.mark.parametrize(("days", "nights", "ok"), [(3, 2, True), (3, None, False), (None, 2, False), (2, 3, False), (0, 0, False)])
def test_fixed_length_items(days: int | None, nights: int | None, ok: bool) -> None:
    data = copy.deepcopy(tiny())
    item = data["destinations"][0]["items"][0]
    if days is not None:
        item["fixed_days"] = days
    if nights is not None:
        item["fixed_nights"] = nights
    if ok:
        parsed = seed.parse(data, today=TODAY).destinations[0].items[0]
        assert (parsed.fixed_days, parsed.fixed_nights) == (3, 2)
    else:
        with pytest.raises(seed.SeedError):
            seed.parse(data, today=TODAY)
