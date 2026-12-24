"""#181: the offline pack had no costs (FR10, US3). Test IDs PCK-COST-01 to PCK-COST-06.

The pack now carries the destination's published planner prices in ``costs`` (option (a) of the issue, decided
22 Dec 2026), keeping ``schema_version`` 1 so devices with the current app keep reading their packs. The app
keeps the traveller's last estimate next to the pack, so a guest can reopen it offline.
"""

from __future__ import annotations

import json
import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.destination_services import today_in_display_tz
from app.models import Destination
from app.offline import packs
from app.planner import catalogue as C
from app.planner import seed, service
from app.planner.models import PlannerItem, PlannerPriceRecord
from app.schemas import PackContent, PackDocument

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import seed_destinations  # noqa: E402

SEED_DIR = Path(__file__).resolve().parents[1] / "scripts" / "planner_seed"
RESEARCH_FILES = ("bandarban", "calendar", "coxs-bazar", "sajek-valley", "sundarbans", "sylhet")


def _seed(session: Session, *, research: bool = True, demo: bool = False) -> dict[str, uuid.UUID]:
    report = seed_destinations.seed(session)
    session.commit()
    today = today_in_display_tz()
    if demo:
        seed.load(session, seed.read(SEED_DIR / "demo.json", today=today), production=False)
    if research:
        for name in RESEARCH_FILES:
            seed.load(session, seed.read(SEED_DIR / f"{name}.json", today=today), production=False)
    session.commit()
    names = {d.id: d.name_en for d in session.scalars(select(Destination))}
    return {names[uuid.UUID(r["destination_id"])]: uuid.UUID(r["destination_id"]) for r in report.values()}


def _pack(session: Session, destination_id: uuid.UUID, now: datetime | None = None) -> tuple[dict, packs.CurrentPack]:
    current = packs.ensure_current_pack(session, destination_id, now=now)
    return json.loads(current.row.body), current


# PCK-COST-01: a pack carries the same prices the planner publishes, with the format unchanged.
@pytest.mark.integration
def test_pack_carries_the_published_prices(postgres_session: Session) -> None:
    ids = _seed(postgres_session)
    body, current = _pack(postgres_session, ids["Cox's Bazar"])
    PackDocument.model_validate(body)
    assert body["schema_version"] == 1 and current.row.schema_version == 1
    costs = body["costs"]
    options = service.options(postgres_session, ids["Cox's Bazar"], as_of=today_in_display_tz())
    assert costs["catalogue_version"] == options.catalogue_version and costs["is_demo"] is False
    assert costs["tiers"] == [t.value for t in options.tiers]
    assert costs["groups"] == [g.model_dump(mode="json") for g in options.groups]
    assert costs["season_dates"] == [d.model_dump(mode="json") for d in options.season_dates]
    assert not {"destination", "defaults", "as_of"} & costs.keys()
    keys = {i["item_key"] for g in costs["groups"] for i in g["items"]}
    assert "train-dhaka" in keys and "parasailing" not in keys


# PCK-COST-02: prices in a pack carry no researcher, reviewer or source notes (public fields only).
@pytest.mark.integration
def test_pack_costs_hold_public_fields_only(postgres_session: Session) -> None:
    ids = _seed(postgres_session)
    body, _ = _pack(postgres_session, ids["Sylhet"])
    text = json.dumps(body["costs"], ensure_ascii=False)
    for row in postgres_session.scalars(select(PlannerPriceRecord)):
        assert row.researcher not in text
        if row.reviewer:
            assert row.reviewer not in text
        if row.notes:
            assert row.notes not in text
    for group in body["costs"]["groups"]:
        for item in group["items"]:
            for price in item["tiers"]:
                assert set(price) == {"tier", "unit", "unit_label", "display", "source_type", "verified_on", "freshness"}


# PCK-COST-03: a destination without a price list still gets a pack, with costs null.
@pytest.mark.integration
def test_pack_without_price_list_has_null_costs(postgres_session: Session) -> None:
    ids = _seed(postgres_session, research=False)
    body, _ = _pack(postgres_session, ids["Sajek Valley"])
    assert body["costs"] is None and body["advisories"]


# PCK-COST-04: a price change makes a new pack version, so devices download the new prices.
@pytest.mark.integration
def test_price_change_rebuilds_the_pack(postgres_session: Session) -> None:
    ids = _seed(postgres_session)
    now = datetime.now().astimezone().replace(microsecond=0)
    first, current = _pack(postgres_session, ids["Sundarbans"], now=now)
    record = postgres_session.scalars(
        select(PlannerPriceRecord)
        .join(PlannerItem, PlannerItem.id == PlannerPriceRecord.item_id)
        .where(PlannerItem.destination_id == ids["Sundarbans"], PlannerPriceRecord.status == "published")
    ).first()
    assert record is not None
    record.expected += 100
    record.high += 100
    postgres_session.commit()
    second, rebuilt = _pack(postgres_session, ids["Sundarbans"], now=now + timedelta(minutes=1))
    assert rebuilt.row.pack_version == current.row.pack_version + 1
    assert second["content_version"] != first["content_version"]
    assert second["costs"]["catalogue_version"] != first["costs"]["catalogue_version"]


# PCK-COST-05: a production server never puts demo prices in a pack (#175 guard applies to packs too).
@pytest.mark.integration
def test_production_pack_has_no_demo_prices(postgres_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    ids = _seed(postgres_session, research=False, demo=True)
    body, _ = _pack(postgres_session, ids["Bandarban"])
    assert body["costs"]["is_demo"] is True  # development shows the demo set, marked as such
    monkeypatch.setattr(C, "demo_allowed", lambda: False)
    body, _ = _pack(postgres_session, ids["Bandarban"], now=datetime.now().astimezone() + timedelta(minutes=1))
    assert body["costs"] is None


# PCK-COST-06: older readers are unaffected: the field is optional and the format number did not change.
def test_costs_is_an_optional_addition() -> None:
    assert packs.PACK_SCHEMA_VERSION == 1
    field = PackContent.model_fields["costs"]
    assert field.default is None and not field.is_required()
