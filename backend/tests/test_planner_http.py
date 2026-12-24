"""E07: the public planner API (Docs/api/API.md 5.24.1 and 5.24.2). Test IDs PLN-E07-20 to PLN-E07-34.

The expected numbers for the default trip are worked by hand in the comments; tests/planner_support.py
builds the catalogue.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import planner_support as P
import pytest
import test_auth as support
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import DestinationStatus
from app.planner.models import PlannerSeasonDate
from app.planner.service import today

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001
pytestmark = pytest.mark.integration

BASE = "/api/v1/planner"


def estimate(client: TestClient, body: dict[str, Any]) -> Any:
    return client.post(f"{BASE}/estimates", json=body)


# PLN-E07-20
def test_rules_are_public_and_cached(client: TestClient) -> None:
    response = client.get(f"{BASE}/rules")
    assert response.status_code == 200
    assert response.headers["cache-control"].startswith("public, max-age=")
    body = response.json()
    assert body["rules_version"] == "planner-rules-1.0.0"
    assert body["limits"]["party"] == [1, 30] and body["season_factors"]["weekend"] == "1.15"
    assert client.get(f"{BASE}/rules", headers={"If-None-Match": response.headers["etag"]}).status_code == 304


# PLN-E07-21
def test_destinations_list_only_published_destinations_with_published_prices(client: TestClient, postgres_session: Session) -> None:
    live = P.build(postgres_session)
    P.build(postgres_session, name_en="Draftpur", status=DestinationStatus.DRAFT)
    unpriced = P.build(postgres_session, name_en="Unpriced")
    for rec in unpriced.records.values():
        rec.status = "draft"
    postgres_session.commit()
    items = client.get(f"{BASE}/destinations").json()["items"]
    assert [d["id"] for d in items] == [str(live.destination.id)]
    assert items[0]["tiers"] == ["economy", "standard"] and items[0]["items"] == 6 and items[0]["is_demo"] is False


# PLN-E07-22
def test_options_group_the_catalogue_and_answer_304(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    response = client.get(f"{BASE}/destinations/{cat.destination.id}/options")
    assert response.status_code == 200
    body = response.json()
    groups = {g["group"]: [i["item_key"] for i in g["items"]] for g in body["groups"]}
    assert groups == {"required": ["meals", "entry"], "intercity_transport": ["bus", "launch"], "accommodation": ["room"], "optional": ["boat-trip"]}
    bus = next(i for g in body["groups"] for i in g["items"] if i["item_key"] == "bus")
    assert [t["tier"] for t in bus["tiers"]] == ["economy", "standard"]
    assert bus["tiers"][1]["display"] == {"low": 1000, "expected": 1200, "high": 1400}
    assert body["catalogue_version"] and len(body["catalogue_version"]) == 64
    assert client.get(f"{BASE}/destinations/{cat.destination.id}/options", headers={"If-None-Match": response.headers["etag"]}).status_code == 304


# PLN-E07-23: the default trip, checked by hand.
def test_estimate_matches_the_hand_calculation(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    response = estimate(client, P.trip(cat))
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    lines = {ln["item_key"]: ln for ln in body["lines"]}
    assert list(lines) == ["bus", "room", "meals", "entry"]  # display order: choices and required items by sort order
    # bus 1,200 x 4 people; room ceil(4/2) = 2 rooms x 2 regular nights; meals 4 x 3 meals x 3 days; entry 50 x 4
    assert lines["bus"]["cost"] == {"low": "4000", "expected": "4800", "high": "5600"}
    assert (lines["room"]["quantity"], lines["room"]["periods"], lines["room"]["cost"]["expected"]) == (2, "2", "12000")
    assert (lines["meals"]["quantity"], lines["meals"]["periods"], lines["meals"]["cost"]["expected"]) == (4, "9", "9000")
    assert lines["entry"]["cost"] == {"low": "200", "expected": "200", "high": "200"}
    assert body["total"] == {"low": "19400", "expected": "26000", "high": "32600"}
    assert body["per_person"] == {"low": "4850", "expected": "6500", "high": "8150"}
    assert (body["shared_expected"], body["individual_expected"]) == ("12000", "14000")
    # (4,800 x 0.8967 + 12,000 x 0.7933 + 9,000 x 0.7533 + 200 x 1) / 26,000 = 20,804 / 26,000
    assert body["confidence"]["score"] == "0.8002" and body["confidence"]["label"] == "High"
    assert body["warnings"] == [] and body["no_data"] == [] and body["expired"] == []
    assert body["rules_version"] == "planner-rules-1.0.0" and body["is_demo"] is False
    assert lines["bus"]["source"]["type"] == "verified_operator" and lines["bus"]["name"]["bn"]
    assert body["disclaimer"]["bn"] and body["disclaimer"]["en"]


# PLN-E07-24: weekend and catalogue season dates apply; the official fee is never scaled.
def test_season_factors_reach_the_estimate(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    thursday = P.next_weekday(3)
    postgres_session.add(PlannerSeasonDate(destination_id=None, day=thursday, band="public_holiday", label_bn="ছুটি", label_en="Holiday", source_ref="Test"))
    postgres_session.commit()
    body = estimate(client, P.trip(cat, start_date=thursday.isoformat(), days=2)).json()
    lines = {ln["item_key"]: ln for ln in body["lines"]}
    assert lines["room"]["periods"] == "1.25"  # one night, Thursday, the public holiday
    assert lines["meals"]["periods"] == "7.2"  # 3 x (1.25 Thursday + 1.15 Friday)
    assert lines["entry"]["periods"] == "1"
    codes = [a["code"] for a in body["assumptions"]]
    assert "band:public_holiday" in codes and "band:weekend" in codes


# PLN-E07-25 (D8): no fallback between tiers.
def test_a_tier_without_a_record_is_no_data_never_another_tier(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    body = estimate(client, P.trip(cat, tier="economy")).json()
    assert [ln["item_key"] for ln in body["lines"]] == ["bus"]
    assert [n["item_key"] for n in body["no_data"]] == ["entry", "meals", "room"]
    assert "incomplete" in [w["code"] for w in body["warnings"]]
    assert body["confidence"]["label"] == "Medium"  # 1.0 would be High, capped because the estimate is incomplete (D7)
    codes = [a["code"] for a in body["assumptions"]]
    assert "meals_per_day" not in codes and "vehicle_days" not in codes  # #257: no meal or vehicle line, no such note
    assert "rounding" in codes


# #257: the meals assumption is listed when a meal line is priced, with the number used.
def test_meal_assumption_only_with_a_meal_line(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    body = estimate(client, P.trip(cat)).json()
    assert "meals" in [ln["item_key"] for ln in body["lines"]]
    meals = next(a for a in body["assumptions"] if a["code"] == "meals_per_day")
    assert meals["text"]["en"] == "3 meals a day"
    assert "vehicle_days" not in [a["code"] for a in body["assumptions"]]


# PLN-E07-26: activities, meals off, and the stale and expired paths.
def test_choices_meals_and_record_states(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    body = estimate(client, P.trip(cat, meals_per_day=0, choices={"intercity_transport": "launch", "activities": ["boat-trip"]})).json()
    assert [ln["item_key"] for ln in body["lines"]] == ["launch", "entry", "boat-trip"]
    boat = next(ln for ln in body["lines"] if ln["item_key"] == "boat-trip")
    assert (boat["quantity"], boat["periods"], boat["cost"]["expected"]) == (1, "1", "600")  # ceil(4/5) = 1 boat, once

    cat.records["launch"].verified_on = today() - timedelta(days=200)  # older than 3 months: stale
    cat.records["bus"].valid_until = today() - timedelta(days=1)  # expired yesterday
    cat.records["bus"].verified_on = today() - timedelta(days=30)
    postgres_session.commit()
    stale = estimate(client, P.trip(cat, choices={"intercity_transport": "launch"})).json()
    assert {"code": "stale", "record_id": str(cat.records["launch"].id)} in [{k: w[k] for k in ("code", "record_id")} for w in stale["warnings"]]
    expired = estimate(client, P.trip(cat)).json()
    assert expired["expired"] == [str(cat.records["bus"].id)] and [n["item_key"] for n in expired["no_data"]] == ["bus"]


# PLN-E07-27: drafts and retired records are invisible. An item with no published record at all leaves the
# catalogue (choosing it is an invalid choice); a required item without a record in the tier is no_data.
def test_only_published_records_are_priced(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    cat.records["room"].status = "retired"
    cat.records["meals"].status = "retired"
    postgres_session.add(P.record(cat.items["room"], "standard", "per_room", 1, 1, 1, capacity=2, status="draft"))
    postgres_session.add(P.record(cat.items["meals"], "economy", "per_meal", 100, 100, 100))
    postgres_session.commit()
    refused = estimate(client, P.trip(cat))
    assert refused.status_code == 422 and refused.json()["error"]["field_errors"][0]["code"] == "INVALID_CHOICE"
    body = estimate(client, P.trip(cat, choices={"intercity_transport": "bus"})).json()
    assert [ln["item_key"] for ln in body["lines"]] == ["bus", "entry"]
    assert [n["item_key"] for n in body["no_data"]] == ["meals"]  # priced only in economy: no fallback


# PLN-E07-35: a required item whose only record is retired is still requested, so it is reported as no_data
# with "incomplete" and the label can never be High (Cost-Planner.md D7), instead of vanishing from the total.
def test_required_item_without_any_published_record_is_no_data(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    before = client.get(f"{BASE}/destinations/{cat.destination.id}/options").json()["catalogue_version"]
    cat.records["entry"].status = "retired"
    postgres_session.commit()
    body = estimate(client, P.trip(cat)).json()
    assert "entry" not in [ln["item_key"] for ln in body["lines"]]
    assert [n["item_key"] for n in body["no_data"]] == ["entry"]
    assert body["no_data"][0]["name"]["en"]
    assert "incomplete" in [w["code"] for w in body["warnings"]]
    assert body["confidence"]["label"] != "High"
    options = client.get(f"{BASE}/destinations/{cat.destination.id}/options").json()
    required = next(g for g in options["groups"] if g["group"] == "required")
    entry = next(i for i in required["items"] if i["item_key"] == "entry")
    assert entry["tiers"] == []
    assert options["catalogue_version"] != before


@pytest.mark.parametrize(
    ("override", "field", "code"),
    [
        ({"party": 0}, "party", "TOO_SMALL"),
        ({"party": 31}, "party", "TOO_LARGE"),
        ({"days": 15}, "days", "TOO_LARGE"),
        ({"nights": 4}, "nights", "OUT_OF_RANGE"),
        ({"vehicle_days": 4}, "vehicle_days", "OUT_OF_RANGE"),
        ({"meals_per_day": 4}, "meals_per_day", "TOO_LARGE"),
        ({"tier": "luxury"}, "tier", "INVALID_VALUE"),
        ({"surprise": 1}, "surprise", "UNKNOWN_FIELD"),
        ({"choices": {"accommodation": "bus"}}, "choices.accommodation", "INVALID_CHOICE"),
        ({"choices": {"activities": ["meals"]}}, "choices.activities", "INVALID_CHOICE"),
        ({"choices": {"intercity_transport": "Not A Key"}}, "choices.intercity_transport", None),
    ],
)
# PLN-E07-28: every limit answers the standard 422 with a field error and no echoed value.
def test_invalid_input_is_a_422_with_field_errors(client: TestClient, postgres_session: Session, override: dict[str, Any], field: str, code: str | None) -> None:
    cat = P.build(postgres_session)
    response = estimate(client, P.trip(cat, **override))
    assert response.status_code == 422, response.text
    errors = response.json()["error"]["field_errors"]
    assert errors and errors[0]["field"] == field
    if code:
        assert errors[0]["code"] == code
    assert "Not A Key" not in response.text


# PLN-E07-29: start dates in the past or more than two years ahead are refused.
@pytest.mark.parametrize(("days", "code"), [(-1, "IN_PAST"), (731, "TOO_FAR")])
def test_start_date_window(client: TestClient, postgres_session: Session, days: int, code: str) -> None:
    cat = P.build(postgres_session)
    response = estimate(client, P.trip(cat, start_date=(today() + timedelta(days=days)).isoformat()))
    assert response.status_code == 422 and response.json()["error"]["field_errors"] == [{"field": "start_date", "code": code}]


# PLN-E07-30
def test_traveller_types_are_shown_and_must_add_up(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    ok = estimate(client, P.trip(cat, traveller_types={"adults": 2, "students": 1, "children": 1})).json()
    assert ok["trip"]["traveller_types"] == {"adults": 2, "students": 1, "children": 1}
    assert ok["total"]["expected"] == "26000"  # D2: types never change a price
    assert estimate(client, P.trip(cat, traveller_types={"adults": 1})).status_code == 422


# PLN-E07-31
def test_unknown_unpublished_or_unpriced_destinations_are_404(client: TestClient, postgres_session: Session) -> None:
    import uuid

    draft = P.build(postgres_session, name_en="Draftpur", status=DestinationStatus.DRAFT)
    for target in (str(uuid.uuid4()), str(draft.destination.id)):
        response = estimate(client, {**P.trip(draft), "destination_id": target})
        assert response.status_code == 404 and response.json()["error"]["code"] == "PLANNER_NO_CATALOGUE"
        assert client.get(f"{BASE}/destinations/{target}/options").status_code == 404


# PLN-E07-32: an estimate carries no personal data and nothing is stored.
def test_estimates_are_anonymous_and_stateless(client: TestClient, postgres_session: Session) -> None:
    from sqlalchemy import func, select

    from app.planner.models import TripBrief

    cat = P.build(postgres_session)
    text = estimate(client, P.trip(cat)).text
    for leak in ("email", "user_id", "researcher", "ip"):
        assert f'"{leak}"' not in text
    assert postgres_session.scalar(select(func.count()).select_from(TripBrief)) == 0


# PLN-E07-33: the public calculation is rate-limited like other public routes.
def test_estimates_are_rate_limited(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    body = P.trip(cat)
    codes = [estimate(client, body).status_code for _ in range(31)]
    assert codes[:30] == [200] * 30 and codes[30] == 429


# PLN-E07-34: the same request gives the same answer (deterministic), and the catalogue version follows edits.
def test_estimates_are_deterministic_and_versioned(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    first, second = estimate(client, P.trip(cat)).json(), estimate(client, P.trip(cat)).json()
    assert first == second
    cat.records["meals"].expected = 260
    postgres_session.commit()
    third = estimate(client, P.trip(cat)).json()
    assert third["catalogue_version"] != first["catalogue_version"] and third["total"]["expected"] == "26360"


# #253: what changes the total. Each alternative is a full estimate with one change.
def test_compare_lists_other_tiers_and_options_with_the_difference(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    body = P.trip(cat)
    base = estimate(client, body).json()
    got = client.post(f"{BASE}/estimates/compare", json=body)
    assert got.status_code == 200
    assert got.headers["Cache-Control"] == "no-store"
    data = got.json()
    assert data["base_display_total"] == base["display_total"]
    alts = {(a["change"], a["key"]): a for a in data["alternatives"]}
    assert set(alts) == {("tier", "economy"), ("intercity_transport", "launch")}  # room is the only stay; premium has no prices
    launch = estimate(client, P.trip(cat, choices={"intercity_transport": "launch", "accommodation": "room"})).json()
    assert alts[("intercity_transport", "launch")]["display_total"] == launch["display_total"]
    assert alts[("intercity_transport", "launch")]["difference"] == launch["display_total"]["expected"] - base["display_total"]["expected"] < 0
    assert alts[("intercity_transport", "launch")]["incomplete"] is False
    assert alts[("tier", "economy")]["incomplete"] is True  # economy has only the bus: never another tier's price (D8)
    assert alts[("tier", "economy")]["name"]["en"] == "Economy"


def test_compare_checks_the_trip_like_an_estimate(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    past = (P.today() - timedelta(days=1)).isoformat()
    got = client.post(f"{BASE}/estimates/compare", json=P.trip(cat, start_date=past))
    assert got.status_code == 422
    assert got.json()["error"]["field_errors"][0]["code"] == "IN_PAST"


# #249: a fixed-length package is refused for a trip of another length, shown in the options, and never compared.
def test_fixed_length_package_only_fits_its_trip(client: TestClient, postgres_session: Session) -> None:
    cat = P.build(postgres_session)
    cat.items["room"].fixed_days, cat.items["room"].fixed_nights = 3, 2
    postgres_session.commit()
    options = client.get(f"{BASE}/destinations/{cat.destination.id}/options").json()
    room = next(i for g in options["groups"] for i in g["items"] if i["item_key"] == "room")
    assert (room["fixed_days"], room["fixed_nights"]) == (3, 2)
    assert estimate(client, P.trip(cat)).status_code == 200  # 3 days, nights default to 2
    for change in ({"days": 2}, {"days": 4}, {"nights": 1}):
        got = estimate(client, P.trip(cat, **change))
        assert got.status_code == 422
        assert got.json()["error"]["field_errors"] == [{"field": "choices.accommodation", "code": "PACKAGE_LENGTH"}]
    short = P.trip(cat, days=2, choices={"intercity_transport": "bus", "accommodation": None})
    alts = client.post(f"{BASE}/estimates/compare", json=short).json()["alternatives"]
    assert ("accommodation", "room") not in {(a["change"], a["key"]) for a in alts}


# #265: the destination list is built from one batched load and matches the per-destination catalogue.
def test_destination_list_matches_each_catalogue(client: TestClient, postgres_session: Session) -> None:
    first = P.build(postgres_session, name_en="Alphapur")
    second = P.build(postgres_session, name_en="Betapur")
    listed = {d["id"]: d for d in client.get(f"{BASE}/destinations").json()["items"]}
    for cat in (first, second):
        options = client.get(f"{BASE}/destinations/{cat.destination.id}/options").json()
        row = listed[str(cat.destination.id)]
        assert row["catalogue_version"] == options["catalogue_version"]
        assert row["tiers"] == options["tiers"] == ["economy", "standard"]
