"""#184: two participants with the same visible name make balances, the payer picker, settlements and the CSV ambiguous.

The server refuses an organiser's clash with 409 DUPLICATE_NAME naming the field (create placeholders, add, rename),
comparing names as the frontend does (NFC, trimmed, inner spaces collapsed, case-folded) against everyone who has
been in the ledger. A member who joins is never refused for their own name: the later one is shown as "Name (2)".
Every view (summary, transfers, settlements, CSV) then shows distinct names.

Test IDs CS-GRP-03 / LDG-NAME-01..10. The integration tests run against PostgreSQL, like tests/test_ledger_issues.py.
"""

from __future__ import annotations

import csv
import io
import uuid
from typing import Any

import pytest
import test_auth as support
import test_ledgers_api as L
import test_tours as tours
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import CATALOGUE
from app.ledgers import names
from app.ledgers.models import Ledger, LedgerParticipant
from app.models import User

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001
group = L.group


def labels(summary: dict[str, Any]) -> list[str]:
    return [p["label"] for p in summary["participants"]]


def refused_as_duplicate(response: Any, field: str) -> None:
    assert response.status_code == 409, response.text
    error = response.json()["error"]
    assert error["code"] == "DUPLICATE_NAME", error
    assert {"field": field, "code": "DUPLICATE_NAME"} in error["field_errors"], error


def add(g: L.Group, label: str, kind: str = "PLACEHOLDER", **extra: Any) -> Any:
    return g.browsers["owner"].post(g.url("/participants"), json={"label": label, "kind": kind, **extra})


def standalone(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> L.Group:
    return L.make_group("STANDALONE", client, postgres_session, fake)


# ---------------------------------------------------------------- unit: the comparison (no database)


@pytest.mark.parametrize(("a", "b"), [("Rafi", " rafi "), ("RAFI", "rafi"), ("Rafi  Ahmed", "rafi ahmed"), ("Cafe\u0301", "Café"), ("রাফি", " রাফি")])
def test_ldg_name_01_names_compare_like_the_frontend(a: str, b: str) -> None:
    assert names.name_key(a) == names.name_key(b)


def test_ldg_name_02_first_repeat_and_distinct_label() -> None:
    assert names.first_repeat(["Tania", "Rafi", " rafi "], set()) == 2
    assert names.first_repeat(["Rafi", "Tania"], {"rafi"}) == 0
    assert names.first_repeat(["Rafi", "Tania"], {"shahriar"}) is None
    assert names.distinct_label("Rafi", set()) == "Rafi"
    assert names.distinct_label("Rafi", {"rafi"}) == "Rafi (2)"
    assert names.distinct_label("Rafi", {"rafi", "rafi (2)"}) == "Rafi (3)"
    long = "A" * 60
    made = names.distinct_label(long, {names.name_key(long)})
    assert made.endswith(" (2)") and len(made) == 60


def test_ldg_name_03_the_error_is_a_409_with_both_languages() -> None:
    status, bn, en = CATALOGUE["DUPLICATE_NAME"]
    assert status == 409 and bn.strip() and en.strip() and bn != en


# ---------------------------------------------------------------- create, add, rename (integration)


@pytest.mark.integration
def test_ldg_name_04_creating_with_rafi_and_spaced_rafi_is_refused(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = tours.verified(client, postgres_session, fake, "owner@example.com", "203.0.113.80")
    before = postgres_session.scalar(select(func.count()).select_from(Ledger))
    refused = owner.post("/api/v1/ledgers", json={"title": "Sylhet trip", "placeholders": [{"label": "Rafi"}, {"label": "Tania"}, {"label": " rafi "}]})
    refused_as_duplicate(refused, "placeholders[2].label")
    postgres_session.expire_all()
    assert postgres_session.scalar(select(func.count()).select_from(Ledger)) == before  # nothing stored
    # The owner's own first name ("Staff", from "Staff Person") counts too.
    refused_as_duplicate(owner.post("/api/v1/ledgers", json={"title": "Sylhet trip", "placeholders": [{"label": "STAFF"}]}), "placeholders[0].label")
    made = owner.post("/api/v1/ledgers", json={"title": "Sylhet trip", "placeholders": [{"label": "Rafi"}, {"label": "Tania"}]})
    assert made.status_code == 201, made.text
    assert labels(made.json()) == ["Staff", "Rafi", "Tania"]


@pytest.mark.integration
def test_ldg_name_05_adding_an_existing_name_is_refused(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    g = standalone(client, postgres_session, fake)
    assert add(g, "Rafi").status_code == 201
    refused_as_duplicate(add(g, " RAFI "), "label")
    refused_as_duplicate(add(g, "rafi", "COMPANION", responsible_participant_id=g.pid["owner"]), "label")
    # A member's name as shown (the three test accounts are "Staff", "Staff (2)", "Staff (3)") is taken as well.
    refused_as_duplicate(add(g, "staff"), "label")
    refused_as_duplicate(add(g, "Staff (2)"), "label")
    assert labels(g.summary()).count("Rafi") == 1


@pytest.mark.integration
def test_ldg_name_06_renaming_to_someone_elses_name_is_refused(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    g = standalone(client, postgres_session, fake)
    assert add(g, "Rafi").status_code == 201
    assert add(g, "Tania").status_code == 201
    tania = next(p["id"] for p in g.summary()["participants"] if p["label"] == "Tania")
    refused_as_duplicate(g.browsers["owner"].patch(g.url(f"/participants/{tania}"), json={"label": "rafi"}), "label")
    kept = g.browsers["owner"].patch(g.url(f"/participants/{tania}"), json={"label": " TANIA "})  # own name, new case: fine
    assert kept.status_code == 200, kept.text
    assert "TANIA" in labels(kept.json())


@pytest.mark.integration
def test_ldg_name_07_a_former_participants_name_stays_taken(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    g = standalone(client, postgres_session, fake)
    assert add(g, "Babu").status_code == 201
    babu = next(p["id"] for p in g.summary()["participants"] if p["label"] == "Babu")
    assert g.browsers["owner"].patch(g.url(f"/participants/{babu}"), json={"remove": True}).status_code == 200
    refused_as_duplicate(add(g, "babu"), "label")  # Babu's balance and history are still shown


# ---------------------------------------------------------------- members who join, and every view


@pytest.mark.integration
def test_ldg_name_08_a_member_joining_with_a_taken_name_is_shown_as_name_2(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = tours.verified(client, postgres_session, fake, "owner@example.com", "203.0.113.81")
    rafi = tours.verified(client, postgres_session, fake, "rafi@example.com", "203.0.113.82")
    rafi_id = uuid.UUID(str(fake.users["rafi@example.com"]["id"]))
    postgres_session.get(User, rafi_id).display_name = "Rafi Hasan"  # type: ignore[union-attr]
    postgres_session.commit()
    made = owner.post("/api/v1/ledgers", json={"title": "Bandarban", "placeholders": [{"label": "Rafi"}]})
    assert made.status_code == 201, made.text
    ledger = made.json()["ledger"]["id"]
    invite = owner.post(f"/api/v1/ledgers/{ledger}/invitations", json={"kind": "LINK"})
    joined = rafi.post("/api/v1/ledger-invitations/accept", json={"token": invite.json()["token"]})
    assert joined.status_code == 200, joined.text  # never refused for their own name
    shown = labels(joined.json()["summary"])
    assert shown == ["Staff", "Rafi", "Rafi (2)"]
    stored = postgres_session.scalar(select(LedgerParticipant.label).where(LedgerParticipant.id == uuid.UUID(joined.json()["participant_id"])))
    assert stored == "Rafi (2)"  # also kept if the account is later deleted


@pytest.mark.integration
def test_ldg_name_09_every_view_shows_distinct_names(group: L.Group, postgres_session: Session) -> None:
    """The issue's steps: same first names, an expense between everyone, a payment, then every view. Both ledger kinds."""
    for who in ("owner", "nila", "mitu"):
        postgres_session.get(User, group.uid[who]).display_name = "Rafi Ahmed"  # type: ignore[union-attr]
    postgres_session.commit()
    summary = group.summary()
    assert sorted(labels(summary)) == ["Rafi", "Rafi (2)", "Rafi (3)"], labels(summary)
    shown = {p["id"]: p["label"] for p in summary["participants"]}
    L.add(group)  # owner pays, split between everyone
    paid = group.browsers["nila"].post(group.url("/settlements"), json={"client_id": str(uuid.uuid4()), "direction": "PAID", "counterparty_id": group.pid["owner"], "amount": "100"})
    assert paid.status_code == 201, paid.text
    summary = group.summary()
    assert summary["transfers"], summary
    for t in summary["transfers"]:  # "Who owes whom": never "Rafi -> Rafi"
        assert (t["from_name"], t["to_name"]) == (shown[t["from"]], shown[t["to"]]) and t["from_name"] != t["to_name"], t
    settlement = paid.json()["settlement"]
    assert (settlement["from_name"], settlement["to_name"]) == (shown[group.pid["nila"]], shown[group.pid["owner"]])
    exported = group.browsers["owner"].get(group.url("/export.csv"))
    assert exported.status_code == 200
    rows = list(csv.reader(io.StringIO(exported.content.decode("utf-8-sig"))))
    header = next(row for row in rows if "Rafi" in row)
    people = [cell for cell in header if cell.startswith("Rafi")]
    assert sorted(people) == ["Rafi", "Rafi (2)", "Rafi (3)"], header


@pytest.mark.integration
def test_ldg_name_10_claiming_your_own_placeholder_keeps_your_name(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = tours.verified(client, postgres_session, fake, "owner@example.com", "203.0.113.83")
    mitu = tours.verified(client, postgres_session, fake, "mitu@example.com", "203.0.113.84")
    postgres_session.get(User, uuid.UUID(str(fake.users["mitu@example.com"]["id"]))).display_name = "Mitu Das"  # type: ignore[union-attr]
    postgres_session.commit()
    made = owner.post("/api/v1/ledgers", json={"title": "Sajek", "placeholders": [{"label": "Mitu"}]})
    placeholder = next(p["id"] for p in made.json()["participants"] if p["kind"] == "PLACEHOLDER")
    invite = owner.post(f"/api/v1/ledgers/{made.json()['ledger']['id']}/invitations", json={"kind": "PERSONAL", "placeholder_participant_id": placeholder})
    joined = mitu.post("/api/v1/ledger-invitations/accept", json={"token": invite.json()["token"]})
    assert joined.status_code == 200 and joined.json()["claimed_placeholder"] is True, joined.text
    assert labels(joined.json()["summary"]) == ["Staff", "Mitu"]  # their own placeholder is not a clash
