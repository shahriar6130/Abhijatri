"""The automatic chat lines reach the reader in Bangla and English (B-06, #235)."""

import re
import uuid

import pytest
import test_auth as support
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_tours import create_and_publish, destination, join_and_approve, verified

from app.accounts.service import DELETED_MEMBER
from app.tours import system_text
from app.tours.models import ChatMessage
from app.tours.service import KEY_FIELDS

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001

BANGLA = re.compile(r"[\u0980-\u09FF]")
LATIN = re.compile(r"[A-Za-z]+")


@pytest.mark.parametrize("code", system_text.LINES)
def test_every_line_reads_back_in_both_languages(code: str) -> None:
    stored = system_text.sentence(code, name="কামাল", fields=system_text.FIELDS)
    lines = system_text.both(stored)
    assert lines is not None and lines[1] == stored
    assert BANGLA.search(lines[0]) and set(LATIN.findall(lines[0])) <= {"SOS"}
    assert "{" not in lines[0] and ("কামাল" in lines[0]) == (code in system_text.NAMED)


def test_lines_stored_before_the_change_are_read_too() -> None:
    old = "Key details changed: end_date, start_date. You can leave within 72 hours without any mark."
    assert system_text.both(old) == (
        "গুরুত্বপূর্ণ তথ্য বদলেছে: শেষের তারিখ, শুরুর তারিখ। ৭২ ঘণ্টার মধ্যে ট্যুর ছাড়লে কোনো দাগ পড়বে না।",
        "Key details changed: end date, start date. You can leave within 72 hours without any mark.",
    )
    assert system_text.both("The tour was cancelled. Cancelled by Abhijatri.") == system_text.LINES["CANCELLED_BY_STAFF"]
    assert system_text.both(f"{DELETED_MEMBER} left the tour.") == ("মুছে ফেলা সদস্য ট্যুর ছেড়েছেন।", "Deleted member left the tour.")
    assert system_text.both("Traveller joined the tour.") == ("একজন ভ্রমণকারী ট্যুরে যোগ দিয়েছেন।", "Traveller joined the tour.")
    for other in (None, "", "Something else", "Rafi joined the tour. Really"):
        assert system_text.both(other) is None


def test_every_key_field_has_words_and_an_unknown_code_is_refused() -> None:
    assert set(system_text.FIELDS) == {*KEY_FIELDS, "recruit_deadline"}
    with pytest.raises(KeyError):
        system_text.sentence("NOT_A_LINE")


@pytest.mark.integration
def test_members_get_both_languages_and_a_members_own_words_are_never_translated(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "lines-owner@example.com", "203.0.113.61")
    mate = verified(client, postgres_session, fake, "lines-mate@example.com", "203.0.113.62")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    base = f"/api/v1/tours/{tour['public_id']}"
    copied = "Rafi joined the tour."
    sent = mate.post(f"{base}/messages", json={"client_msg_id": str(uuid.uuid4()), "body": copied})
    assert sent.status_code == 201 and sent.json()["message"]["body_bn"] is None
    changed = owner.patch(base, json={"max_members": 6, "expected_version": owner.get(base).json()["version"]})
    assert changed.status_code == 200, changed.text

    # A line written before this change, exactly as it is in the live database.
    last = postgres_session.scalars(select(ChatMessage).order_by(ChatMessage.seq.desc())).first()
    assert last is not None and last.body == system_text.sentence("KEY_DETAILS_CHANGED", fields=["max_members"])
    last.body = "Key details changed: max_members. You can leave within 72 hours without any mark."
    postgres_session.commit()

    items = mate.get(f"{base}/messages").json()["items"]
    lines = [item for item in items if item["kind"] == "SYSTEM"]
    assert {"The tour is confirmed. Discussion, budget and safety are open.", system_text.sentence("KEY_DETAILS_CHANGED", fields=["max_members"])} <= {item["body"] for item in lines}
    assert all(item["body_bn"] and BANGLA.search(item["body_bn"]) for item in lines)
    mine = next(item for item in items if item["kind"] == "TEXT")
    assert (mine["body"], mine["body_bn"]) == (copied, None)
