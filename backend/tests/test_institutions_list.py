"""The student step's institution list: every university in Bangladesh, and a search that finds them.

No database server: the seed data is read from the migrations and the search runs on an in-memory SQLite
copy of the ``institutions`` table. Regression for "University of Dhaka is not listed": the list was cut
to the first 30 names alphabetically, and "Dhaka University" never matched "University of Dhaka".
"""

import importlib.util
import re
from pathlib import Path
from types import ModuleType

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models import Institution
from app.verification import service

VERSIONS = Path(__file__).resolve().parents[1] / "migrations" / "versions"


def _migration(name: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, VERSIONS / f"{name}.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


STARTER = _migration("0023_verification_application")
ALL = _migration("0033_all_universities")


def test_new_universities_are_clean_and_do_not_repeat_the_starter_list() -> None:
    names = [name for name, _, _ in ALL.UNIVERSITIES]
    assert len(names) == len(set(names)) >= 150
    assert not set(names) & {name for name, *_ in STARTER.INSTITUTIONS}
    for name, name_bn, domain in ALL.UNIVERSITIES:
        assert name == name.strip() and 3 <= len(name) <= 160, name
        assert not re.search(r"[()\[\]*]|\s{2}", name), name  # no UGC footnote marks or notes left in
        assert name_bn is None or (name_bn.strip() and len(name_bn) <= 160), name
        assert domain is None or re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+", domain), (name, domain)


def test_closed_universities_are_left_out() -> None:
    names = {name for name, _, _ in ALL.UNIVERSITIES}
    assert not any("Comilla" in name and name.startswith("The University") for name in names)
    assert not any("Skill Enrichment" in name for name in names)


def test_ids_follow_the_starter_scheme() -> None:
    import uuid

    assert ALL._id("University of Dhaka") == uuid.uuid5(uuid.NAMESPACE_URL, "abhijatri:institution:University of Dhaka")


@pytest.fixture
def seeded() -> Session:
    engine = create_engine("sqlite://")
    Institution.__table__.create(engine)
    session = Session(engine)
    for name, name_bn, kind, domain in STARTER.INSTITUTIONS:
        session.add(Institution(id=ALL._id(name), name_en=name, name_bn=name_bn, kind=kind, email_domain=domain, active=True))
    for name, name_bn, domain in ALL.UNIVERSITIES:
        session.add(Institution(id=ALL._id(name), name_en=name, name_bn=name_bn, kind="UNIVERSITY", email_domain=domain, active=True))
    session.commit()
    return session


def test_the_full_list_is_sent_with_no_cap(seeded: Session) -> None:
    items = service.institutions(seeded, None)
    assert len(items) == len(STARTER.INSTITUTIONS) + len(ALL.UNIVERSITIES)
    assert "University of Dhaka" in {item["name_en"] for item in items}


@pytest.mark.parametrize("query", ["University of Dhaka", "Dhaka University", "dhaka   university", "ঢাকা বিশ্ববিদ্যালয়", "du.ac.bd"])
def test_word_search_finds_the_university_of_dhaka(seeded: Session, query: str) -> None:
    assert "University of Dhaka" in {item["name_en"] for item in service.institutions(seeded, query)}


def test_search_by_short_name_and_wildcards_are_literal(seeded: Session) -> None:
    assert [item["name_en"] for item in service.institutions(seeded, "buet")] == ["Bangladesh University of Engineering and Technology"]
    assert service.institutions(seeded, "100%_") == []


def test_inactive_institutions_are_hidden(seeded: Session) -> None:
    dhaka = seeded.get(Institution, ALL._id("University of Dhaka"))
    assert dhaka is not None
    dhaka.active = False
    seeded.commit()
    assert "University of Dhaka" not in {item["name_en"] for item in service.institutions(seeded, "dhaka")}
