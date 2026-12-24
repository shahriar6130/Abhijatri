"""Turn the "Past trips" tab of the data collection sheet into ``trips.csv`` for ``planner_validation.py``.

The sheet (Cost_Estimator_Data_Collection.xlsx, made for the 24 Dec 2026 data collection) is filled in by people
who do not know item keys, so options are written as "English name / Bangla name". Save the "Past trips" tab as
CSV (UTF-8), then:

    uv run python scripts/trips_from_sheet.py past-trips.csv trips.csv
    uv run python scripts/planner_validation.py trips.csv --as-of <catalogue freeze date>

Rows whose trip code starts with EXAMPLE, or without a destination, are skipped. Option names are matched against
the research seed files (``scripts/planner_seed/*.json``) of the trip's destination. Anything that cannot be
matched is reported and the row is left out, so a wrong or guessed value never reaches the accuracy report.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

SEED_DIR = Path(__file__).resolve().parent / "planner_seed"
TIERS = {"economy": "economy", "standard": "standard", "premium": "premium"}
NOT_CHOSEN = {"own arrangement", "not needed"}
SPEND = {
    "spent: getting there and back": "actual_intercity_transport",
    "spent: stay": "actual_accommodation",
    "spent: food": "actual_food",
    "spent: local transport": "actual_local_transport",
    "spent: entry fees": "actual_entry_fee",
    "spent: guide or permit": "actual_guide_permit",
    "spent: activities (boats etc.)": "actual_activity",
    "spent: other": "actual_other",
}
OUT_COLUMNS = [
    "trip_id",
    "destination",
    "start_date",
    "days",
    "nights",
    "party",
    "tier",
    "meals_per_day",
    "vehicle_days",
    "intercity_transport",
    "accommodation",
    "local_transport",
    "activities",
    *SPEND.values(),
]


@dataclass
class Item:
    key: str
    name_en: str
    name_bn: str
    selection: str
    group: str | None


@dataclass
class Result:
    rows: list[dict[str, str]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)


def load_catalogue(seed_dir: Path = SEED_DIR) -> dict[str, list[Item]]:
    """Items per destination (English name) from the research seed files; the demo file is never used."""
    out: dict[str, list[Item]] = {}
    for path in sorted(seed_dir.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("is_demo") or "destinations" not in data:
            continue
        for dest in data["destinations"]:
            out[dest["name_en"]] = [
                Item(
                    i["item_key"], i["name_en"], i["name_bn"], i["selection"], i.get("choice_group")
                )
                for i in dest["items"]
            ]
    return out


def english(label: str) -> str:
    """The English part of "English / Bangla", trimmed."""
    return label.split(" / ")[0].strip()


def column(header: str) -> str:
    """The English first line of a two-line sheet header, without "(whole group, taka)" and the like."""
    first = header.splitlines()[0] if header else ""
    return (
        re.sub(r"\s*\((whole group, taka|YYYY-MM-DD|0-3|write the names)\)$", "", first.strip())
        .strip()
        .lower()
    )


def _choice(
    label: str, group: str, items: list[Item], destination: str, heading: str, problems: list[str]
) -> str:
    """The item key of an option written as "English / Bangla"; "" for not needed. Unknown names are reported."""
    value = english(label)
    if not value or value.lower() in NOT_CHOSEN:
        return ""
    for item in items:
        if (
            item.selection == "choice"
            and item.group == group
            and item.name_en.lower() == value.lower()
        ):
            return item.key
    problems.append(f"{heading} {value!r} is not an option for {destination}")
    return ""


def convert(rows: list[dict[str, str]], catalogue: dict[str, list[Item]]) -> Result:
    result = Result()
    for raw in rows:
        row = {column(k): (v or "").strip() for k, v in raw.items() if k}
        trip_id = row.get("trip code", "")
        destination = english(row.get("destination", ""))
        if not destination or trip_id.upper().startswith("EXAMPLE"):
            continue
        problems: list[str] = []
        items = catalogue.get(destination)
        if items is None:
            result.problems.append(f"{trip_id}: unknown destination {destination!r}")
            continue

        chosen = {
            group: _choice(row.get(heading, ""), group, items, destination, heading, problems)
            for heading, group in (
                ("how they got there", "intercity_transport"),
                ("where they stayed", "accommodation"),
                ("local transport", "local_transport"),
            )
        }
        activities: list[str] = []
        for part in filter(
            None, (p.strip() for p in re.split(r"[;,\n]", row.get("activities done", "")))
        ):
            found = [
                i.key
                for i in items
                if i.selection == "optional"
                and (part.lower() in i.name_en.lower() or part in i.name_bn)
            ]
            if len(found) == 1:
                activities.append(found[0])
            else:
                problems.append(f"activity {part!r} matches {len(found)} options for {destination}")
        tier = TIERS.get(english(row.get("comfort level", "")).lower(), "")
        if not tier:
            problems.append("comfort level missing")
        for needed in ("start date", "days", "people"):
            if not row.get(needed):
                problems.append(f"{needed} missing")
        spent = {out: re.sub(r"[,\s৳]", "", row.get(heading, "")) for heading, out in SPEND.items()}
        if not any(spent.values()):
            problems.append("no spending written")
        for out, value in spent.items():
            if value and not value.isdigit():
                problems.append(f"{out} {value!r} is not a whole number of taka")
        if problems:
            result.problems.extend(f"{trip_id or '(no code)'}: {p}" for p in problems)
            continue
        result.rows.append(
            {
                "trip_id": trip_id,
                "destination": destination,
                "start_date": row["start date"][:10],
                "days": row["days"],
                "nights": row.get("nights", ""),
                "party": row["people"],
                "tier": tier,
                "meals_per_day": row.get("meals bought per day", ""),
                "vehicle_days": row.get("days with the vehicle", ""),
                **chosen,
                "activities": ";".join(activities),
                **spent,
            }
        )
    return result


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("sheet_csv", type=Path)
    parser.add_argument("trips_csv", type=Path)
    args = parser.parse_args()
    with args.sheet_csv.open(encoding="utf-8-sig", newline="") as handle:
        result = convert(list(csv.DictReader(handle)), load_catalogue())
    with args.trips_csv.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=OUT_COLUMNS)
        writer.writeheader()
        writer.writerows(result.rows)
    print(f"{len(result.rows)} trips written to {args.trips_csv}")
    for problem in result.problems:
        print(f"left out: {problem}", file=sys.stderr)
    raise SystemExit(1 if result.problems else 0)


if __name__ == "__main__":
    main()
