"""#176: production lacked the December advisories. Test IDs DST-SEED-01 to DST-SEED-07.

Production was not re-seeded after ``destination_seed_content.py`` changed. Re-seeding used to delete and
re-create every advisory, which would also have wiped advisories staff manage through the admin API. The
loader now synchronises advisories by stable id and leaves staff-managed ones alone, and
``scripts/check_live_advisories.py`` fails a release whose advisories are missing or all stale.
"""

from __future__ import annotations

import sys
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AdvisorySeverity, AuditEvent, DestinationAdvisory, SourceType

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import check_live_advisories as live  # noqa: E402
import seed_destinations  # noqa: E402
from destination_seed_content import DESTINATIONS  # noqa: E402

AUDIT_DAY = date(2026, 12, 22)  # the day DEF-02 was found
DECEMBER = {"Sajek is closed to tourists", "Parasailing is stopped"}


def _advisories(session: Session) -> dict[uuid.UUID, DestinationAdvisory]:
    session.expire_all()
    return {row.id: row for row in session.scalars(select(DestinationAdvisory))}


def _seeded_count() -> int:
    return sum(len(d["advisories"]) for d in DESTINATIONS)


def _changes(report: dict[str, dict[str, Any]]) -> dict[str, int]:
    total: dict[str, int] = {}
    for counts in report.values():
        for name, value in counts.items():
            if name != "destination_id":
                total[name] = total.get(name, 0) + value
    return total


def _staff_touch(session: Session, advisory_id: uuid.UUID, action: str) -> None:
    session.add(AuditEvent(action=action, target_type="advisory", target_id=str(advisory_id), event_metadata={}))


# DST-SEED-01: a first seed writes every advisory; a second one changes none.
@pytest.mark.integration
def test_seed_is_idempotent(postgres_session: Session) -> None:
    first = _changes(seed_destinations.seed(postgres_session))
    postgres_session.commit()
    assert first == {"advisories_added": _seeded_count()}
    second = _changes(seed_destinations.seed(postgres_session))
    postgres_session.commit()
    assert second == {}
    assert len(_advisories(postgres_session)) == _seeded_count()


# DST-SEED-02: a database seeded before December (DEF-02) gets the two December advisories on a re-seed.
@pytest.mark.integration
def test_reseed_adds_the_missing_december_advisories(postgres_session: Session) -> None:
    seed_destinations.seed(postgres_session)
    postgres_session.commit()
    for row in _advisories(postgres_session).values():
        if row.title_en in DECEMBER:
            postgres_session.delete(row)
    postgres_session.commit()
    assert not DECEMBER & {r.title_en for r in _advisories(postgres_session).values()}

    report = seed_destinations.seed(postgres_session)
    postgres_session.commit()
    assert report["sajek-valley"].get("advisories_added") == 1 and report["coxs-bazar"].get("advisories_added") == 1
    assert {r.title_en for r in _advisories(postgres_session).values()} >= DECEMBER


# DST-SEED-03: an advisory staff created through the admin API survives a re-seed.
@pytest.mark.integration
def test_staff_created_advisory_survives_a_reseed(postgres_session: Session) -> None:
    report = seed_destinations.seed(postgres_session)
    postgres_session.commit()
    sylhet = uuid.UUID(report["sylhet"]["destination_id"])
    staff_row = DestinationAdvisory(
        destination_id=sylhet, severity=AdvisorySeverity.WARNING, title_bn="বন্যা", title_en="Flooding near Jaflong",
        text_bn="সতর্ক থাকুন।", text_en="Take care.", valid_until=AUDIT_DAY + timedelta(days=30), is_published=True,
        source_type=SourceType.TEAM_RESEARCH, source_ref="https://example.org/flood", publisher="Staff",
        effective_on=AUDIT_DAY, verified_on=AUDIT_DAY, licence="Team text", researcher="Moderator",
    )
    postgres_session.add(staff_row)
    postgres_session.flush()
    _staff_touch(postgres_session, staff_row.id, "advisory.created")
    postgres_session.commit()

    again = seed_destinations.seed(postgres_session)
    postgres_session.commit()
    assert staff_row.id in _advisories(postgres_session)
    assert again["sylhet"].get("advisories_kept_staff") == 1 and "advisories_removed" not in again["sylhet"]


# DST-SEED-04: a seeded advisory that staff re-verified or expired on the live site keeps the staff change.
@pytest.mark.integration
def test_staff_change_to_a_seeded_advisory_wins(postgres_session: Session) -> None:
    seed_destinations.seed(postgres_session)
    postgres_session.commit()
    row = next(r for r in _advisories(postgres_session).values() if r.title_en == "Sea bathing safety")
    row.verified_on = AUDIT_DAY
    row.source_ref = "https://example.org/rechecked"
    _staff_touch(postgres_session, row.id, "advisory.verified")
    postgres_session.commit()

    seed_destinations.seed(postgres_session)
    postgres_session.commit()
    after = _advisories(postgres_session)[row.id]
    assert after.verified_on == AUDIT_DAY and after.source_ref == "https://example.org/rechecked"


# DST-SEED-05: a seeded advisory that left the content file is removed; an edited one is updated in place.
@pytest.mark.integration
def test_seeded_advisories_follow_the_content_file(postgres_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    import destination_seed_content as content

    report = seed_destinations.seed(postgres_session)
    postgres_session.commit()
    cox = uuid.UUID(report["coxs-bazar"]["destination_id"])
    old = DestinationAdvisory(
        id=seed_destinations.stable_id("advisory", "coxs-bazar", "retired-key"), destination_id=cox,
        severity=AdvisorySeverity.INFO, title_bn="পুরোনো", title_en="Old seeded advisory", text_bn="-", text_en="-",
        valid_until=AUDIT_DAY, is_published=True, source_type=SourceType.TEAM_RESEARCH, source_ref="https://example.org/old",
        publisher="Team", effective_on=date(2026, 10, 1), verified_on=date(2026, 10, 1), licence="Team text", researcher="Team",
    )
    postgres_session.add(old)
    postgres_session.commit()

    edited = [dict(d) for d in content.DESTINATIONS]
    cox_content = next(d for d in edited if d["key"] == "coxs-bazar")
    cox_content["advisories"] = [dict(a) for a in cox_content["advisories"]]
    cox_content["advisories"][0]["text_en"] = "Edited text."
    monkeypatch.setattr(content, "DESTINATIONS", edited)

    counts = seed_destinations.seed(postgres_session)["coxs-bazar"]
    postgres_session.commit()
    assert counts.get("advisories_removed") == 1 and counts.get("advisories_updated") == 1
    rows = _advisories(postgres_session)
    assert old.id not in rows
    assert rows[seed_destinations.stable_id("advisory", "coxs-bazar", cox_content["advisories"][0]["key"])].text_en == "Edited text."


def test_dry_run_and_production_guard(monkeypatch: pytest.MonkeyPatch) -> None:
    from types import SimpleNamespace

    import app.config

    monkeypatch.setattr(app.config, "get_settings", lambda: SimpleNamespace(is_production=True))
    monkeypatch.setattr(sys, "argv", ["seed_destinations.py"])
    with pytest.raises(SystemExit, match="without --force"):
        seed_destinations.main()
    monkeypatch.setattr(sys, "argv", ["seed_destinations.py", "--dryrun"])
    with pytest.raises(SystemExit, match="unknown option"):
        seed_destinations.main()


def _fake_api(shown: dict[str, list[dict[str, Any]]]) -> live.Fetch:
    ids = {d["name_en"]: str(seed_destinations.stable_id("destination", d["key"])) for d in DESTINATIONS}

    def fetch(path: str) -> Any:
        if path.startswith("/destinations?"):
            return {"items": [{"id": ids[n], "name_en": n} for n in shown], "next_cursor": None}
        name = next(n for n, i in ids.items() if path == f"/destinations/{i}")
        return {"advisories": shown[name]}

    return fetch


def _shown_after_reseed(today: date, *, stale_titles: set[str]) -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = {}
    for d in DESTINATIONS:
        out[d["name_en"]] = [
            {"id": str(seed_destinations.stable_id("advisory", d["key"], a["key"])), "title_en": a["title_en"],
             "state": "STALE" if a["title_en"] in stale_titles else "CURRENT"}
            for a in d["advisories"] if a["effective_on"] <= today <= a["valid_until"]
        ]
    return out


# DST-SEED-06: the release check fails on the production state found by the audit (DEF-02).
def test_release_check_fails_on_the_production_defect() -> None:
    expected = live.expected_advisories(DESTINATIONS, AUDIT_DAY)
    assert {t for titles in expected.values() for t in titles.values()} >= DECEMBER
    production = {
        name: [{"id": str(uuid.uuid4()), "title_en": t, "state": "STALE"} for t in titles.values() if t not in DECEMBER]
        for name, titles in expected.items()
    }
    problems, _ = live.advisory_problems(_fake_api(production), expected)
    text = "\n".join(problems)
    assert "Sajek Valley: advisory 'Sajek is closed to tourists' is in force but not shown" in text
    assert "Cox's Bazar: advisory 'Parasailing is stopped' is in force but not shown" in text
    assert "Sylhet: every advisory shown is STALE" in text
    assert live.main(["check_live_advisories.py", "ftp://nope"]) == 2


# DST-SEED-07: after the re-seed the check passes once no destination's only advisories are stale.
def test_release_check_passes_after_reseed_and_reverification() -> None:
    expected = live.expected_advisories(DESTINATIONS, AUDIT_DAY)
    october = {t for titles in expected.values() for t in titles.values()} - DECEMBER
    reseeded = live.advisory_problems(_fake_api(_shown_after_reseed(AUDIT_DAY, stale_titles=october)), expected)
    # The re-seed alone fixes Sajek Valley and Cox's Bazar; the other three still need re-verification.
    assert {p.split(":")[0] for p in reseeded[0]} == {"Bandarban", "Sundarbans", "Sylhet"}
    assert any("Sea bathing safety" in w for w in reseeded[1])
    reverified = live.advisory_problems(_fake_api(_shown_after_reseed(AUDIT_DAY, stale_titles=set())), expected)
    assert reverified == ([], [])
    # An advisory whose validity ended is not expected any more.
    assert "Sajek is closed to tourists" not in live.expected_advisories(DESTINATIONS, date(2027, 1, 8))["Sajek Valley"].values()
