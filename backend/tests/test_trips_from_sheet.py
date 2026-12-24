"""The data collection sheet's "Past trips" tab becomes trips.csv for planner_validation.py (Cost Estimator V2 M3)."""

from __future__ import annotations

import csv
import importlib.util
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "trips_from_sheet", HERE.parent / "scripts" / "trips_from_sheet.py"
)
assert spec and spec.loader
T = importlib.util.module_from_spec(spec)
sys.modules["trips_from_sheet"] = T
spec.loader.exec_module(T)


def rows() -> list[dict[str, str]]:
    with (HERE / "fixtures_trips_sheet.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_a_filled_row_becomes_a_validation_trip_and_the_example_is_skipped() -> None:
    result = T.convert(rows(), T.load_catalogue())
    assert [r["trip_id"] for r in result.rows] == ["T01"]
    trip = result.rows[0]
    assert trip["destination"] == "Sylhet"
    assert (trip["intercity_transport"], trip["accommodation"], trip["local_transport"]) == (
        "train-dhaka",
        "hotel-room",
        "cng-day",
    )
    assert trip["activities"] == "ratargul-boat;ratargul-entry"
    assert (trip["tier"], trip["party"], trip["vehicle_days"], trip["meals_per_day"]) == (
        "economy",
        "3",
        "1",
        "3",
    )
    assert (
        trip["actual_intercity_transport"],
        trip["actual_accommodation"],
        trip["actual_guide_permit"],
    ) == ("3600", "6000", "")
    assert set(trip) == set(T.OUT_COLUMNS)


def test_rows_with_unknown_options_or_no_spending_are_left_out_and_reported() -> None:
    result = T.convert(rows(), T.load_catalogue())
    t02 = [p for p in result.problems if p.startswith("T02")]
    assert any("Flight from Dhaka (return)" in p and "Bandarban" in p for p in t02)
    assert any("no spending written" in p for p in t02)
    assert not any(p.startswith("EXAMPLE") for p in result.problems)


def test_the_demo_seed_is_never_used() -> None:
    catalogue = T.load_catalogue()
    assert sorted(catalogue) == ["Bandarban", "Cox's Bazar", "Sajek Valley", "Sundarbans", "Sylhet"]
