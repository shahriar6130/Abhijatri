"""#175: production served the demo price list. Test IDs PLN-DEMO-01 to PLN-DEMO-07.

The demo set reached production through ``scripts/seed_planner.py --demo`` run on a machine whose
``APP_ENV`` was development while ``DATABASE_URL`` pointed at the production database. Three guards now:
the production server never prices with demo records, the script refuses demo data for a database that is
not on this machine, and ``scripts/check_live_planner.py`` fails a release that serves demo prices.
"""

from __future__ import annotations

import json
import sys
import uuid
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Destination, DestinationStatus
from app.planner import catalogue as C
from app.planner import seed, service
from app.planner.models import PlannerItem, PlannerSeasonDate

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import check_live_planner as live  # noqa: E402
import seed_planner  # noqa: E402

SEED_DIR = Path(__file__).resolve().parents[1] / "scripts" / "planner_seed"
TODAY = date(2026, 12, 2)
PRICING_AS_OF = date(2026, 12, 21)
DESTINATIONS = ["Cox's Bazar", "Sajek Valley", "Sylhet", "Sundarbans", "Bandarban"]
RESEARCH_FILES = ("bandarban", "calendar", "coxs-bazar", "sajek-valley", "sundarbans", "sylhet")


def _destinations(session: Session) -> dict[str, uuid.UUID]:
    rows = {name: Destination(status=DestinationStatus.PUBLISHED, name_bn=name, name_en=name) for name in DESTINATIONS}
    session.add_all(rows.values())
    session.commit()
    return {name: row.id for name, row in rows.items()}


def _load(session: Session, *, demo: bool, research: bool) -> None:
    if demo:
        seed.load(session, seed.read(SEED_DIR / "demo.json", today=TODAY), production=False)
    if research:
        # These files are maintained independently of the pricing scenario.
        validation_day = service.today()
        for name in RESEARCH_FILES:
            seed.load(session, seed.read(SEED_DIR / f"{name}.json", today=validation_day), production=False)
    session.commit()


# PLN-DEMO-01: with demo and researched prices both loaded, production prices with the researched ones only.
@pytest.mark.integration
def test_production_never_prices_with_demo_records(postgres_session: Session) -> None:
    ids = _destinations(postgres_session)
    _load(postgres_session, demo=True, research=True)
    cox = ids["Cox's Bazar"]

    everything = C.load(postgres_session, cox, include_demo=True)
    assert everything.is_demo  # demo records of researched items are still published next to the real ones

    live_catalogue = C.load(postgres_session, cox, include_demo=False)
    assert live_catalogue.is_demo is False
    assert "parasailing" not in live_catalogue.by_key
    assert all(not r.is_demo for item in live_catalogue.items for r in item.records)
    assert all(not d.is_demo for d in live_catalogue.season_dates)
    assert live_catalogue.version != everything.version


# PLN-DEMO-02: the public answers follow the server's APP_ENV: production hides demo prices everywhere.
@pytest.mark.integration
def test_public_planner_answers_hide_demo_in_production(postgres_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    ids = _destinations(postgres_session)
    _load(postgres_session, demo=True, research=True)
    assert service.options(postgres_session, ids["Cox's Bazar"], as_of=PRICING_AS_OF).is_demo is True  # development

    monkeypatch.setattr(C, "demo_allowed", lambda: False)  # what a production server answers
    options = service.options(postgres_session, ids["Cox's Bazar"], as_of=PRICING_AS_OF)
    assert options.is_demo is False
    assert "parasailing" not in live.offered_items(options.model_dump(mode="json"))
    listed = service.destinations(postgres_session, as_of=PRICING_AS_OF).items
    assert {d.name.en for d in listed} == set(DESTINATIONS) and not any(d.is_demo for d in listed)


# PLN-DEMO-03: a destination with demo prices only has no price list in production (never placeholder prices).
@pytest.mark.integration
def test_demo_only_destination_has_no_catalogue_in_production(postgres_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    ids = _destinations(postgres_session)
    _load(postgres_session, demo=True, research=False)
    monkeypatch.setattr(C, "demo_allowed", lambda: False)
    with pytest.raises(C.CatalogueNotFound):
        C.load(postgres_session, ids["Sylhet"])
    assert service.destinations(postgres_session, as_of=TODAY).items == []


# PLN-DEMO-04: the production repair in the issue (demo only -> load research -> remove demo) leaves exactly the
# researched catalogue, even for a server that would still accept demo records.
@pytest.mark.integration
def test_repair_procedure_leaves_the_researched_catalogue(postgres_session: Session) -> None:
    ids = _destinations(postgres_session)
    _load(postgres_session, demo=True, research=False)  # the state production was found in (DEF-01)
    _load(postgres_session, demo=False, research=True)
    seed.remove_demo(postgres_session)
    postgres_session.commit()
    assert postgres_session.scalars(select(PlannerSeasonDate).where(PlannerSeasonDate.is_demo.is_(True))).first() is None
    research = live.research_items()
    for name, destination_id in ids.items():
        options = service.options(postgres_session, destination_id, as_of=PRICING_AS_OF)
        assert options.is_demo is False, name
        assert live.offered_items(options.model_dump(mode="json")) == research[name], name
        active = set(postgres_session.scalars(
            select(PlannerItem.item_key).where(PlannerItem.destination_id == destination_id, PlannerItem.is_active.is_(True))
        ))
        assert active == research[name], name
    assert seed.remove_demo(postgres_session) == {"records_retired": 0, "season_deleted": 0}


# PLN-DEMO-05: the seed script loads demo prices only into a database on this machine.
@pytest.mark.parametrize(
    ("url", "local"),
    [
        ("postgresql+psycopg://abhijatri:pw@localhost:5432/abhijatri", True),
        ("postgresql+psycopg://postgres:pw@127.0.0.1:54322/postgres", True),
        ("postgresql+psycopg://abhijatri:pw@postgres:5432/abhijatri", True),
        ("postgresql://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require", False),
        ("postgresql+psycopg://u:pw@db.example.org/abhijatri", False),
    ],
)
def test_demo_seed_needs_a_local_database(url: str, local: bool) -> None:
    assert seed_planner.is_local_database(url) is local


def test_demo_seed_refuses_a_remote_database(monkeypatch: pytest.MonkeyPatch) -> None:
    from types import SimpleNamespace

    import app.config

    remote = "postgresql+psycopg://u:pw@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require"
    monkeypatch.setattr(app.config, "get_settings", lambda: SimpleNamespace(is_production=False, database_url=remote))
    monkeypatch.setattr(sys, "argv", ["seed_planner.py", "--demo"])
    with pytest.raises(SystemExit, match="Refusing to load demo prices"):
        seed_planner.main()
    monkeypatch.setattr(sys, "argv", ["seed_planner.py", "--demo", "--surprise"])
    with pytest.raises(SystemExit, match="unknown option"):
        seed_planner.main()


def _fake_api(items: dict[str, dict[str, Any]]) -> live.Fetch:
    """``items``: destination name -> {"is_demo": bool, "keys": [...]} as a deployed API would answer."""
    ids = {name: str(uuid.uuid5(uuid.NAMESPACE_URL, name)) for name in items}

    def fetch(path: str) -> Any:
        if path == "/planner/destinations":
            return {"items": [{"id": ids[n], "name": {"bn": n, "en": n}, "is_demo": v["is_demo"]} for n, v in items.items()]}
        name = next(n for n, i in ids.items() if path == f"/planner/destinations/{i}/options")
        value = items[name]
        return {"is_demo": value["is_demo"], "catalogue_version": "c" * 64,
                "groups": [{"items": [{"item_key": k} for k in value["keys"]]}]}

    return fetch


# PLN-DEMO-06: the release check passes a live API that serves exactly the research files.
def test_release_check_passes_researched_prices() -> None:
    expected = live.research_items()
    assert set(expected) == set(DESTINATIONS) and "parasailing" not in expected["Cox's Bazar"]
    api = _fake_api({name: {"is_demo": False, "keys": sorted(keys)} for name, keys in expected.items()})
    problems, summary = live.planner_problems(api, expected)
    assert problems == [] and len(summary) == len(DESTINATIONS)


# PLN-DEMO-07: the release check fails on demo prices, demo-only items and missing destinations (DEF-01).
def test_release_check_fails_on_the_production_defect() -> None:
    expected = live.research_items()
    demo = json.loads((SEED_DIR / "demo.json").read_text(encoding="utf-8"))
    demo_keys = {d["name_en"]: [i["item_key"] for i in d["items"]] for d in demo["destinations"]}
    served = {name: {"is_demo": True, "keys": keys} for name, keys in demo_keys.items() if name != "Sylhet"}
    problems, _ = live.planner_problems(_fake_api(served), expected)
    text = "\n".join(problems)
    assert "Cox's Bazar: serves demo prices" in text
    assert "Cox's Bazar: offers items that are not in its research file: parasailing" in text
    assert "Cox's Bazar: does not offer researched items: train-dhaka" in text
    assert "Sylhet: no price list is served" in text
    assert live.main(["check_live_planner.py", "not-a-url"]) == 2
