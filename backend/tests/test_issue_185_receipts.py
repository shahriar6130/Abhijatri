"""#185: an expense accepted any receipt_object string and then reported has_receipt: true.

Receipt upload (Phase 5) is not built, so the API refuses a non-null receipt_object with 422 (field code
NOT_SUPPORTED) on create and on edit, stores nothing, and never reports a receipt for a row that has a stored value
from before the fix. Test IDs CS-SEC-07 / LDG-RCPT-01..05. Runs against PostgreSQL.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest
import test_auth as support
import test_ledgers_api as L
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ledgers import policy
from app.ledgers.models import LedgerExpense

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001
group = L.group
pytestmark = pytest.mark.integration

PROBE = "../not-a-real-object/anything.jpg"  # the value from the issue


def not_supported(response: Any) -> None:
    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_FAILED"
    assert {"field": "receipt_object", "code": "NOT_SUPPORTED"} in error["field_errors"], error


def count(session: Session, ledger_id: str) -> int:
    session.expire_all()
    return session.scalar(select(func.count()).select_from(LedgerExpense).where(LedgerExpense.ledger_id == uuid.UUID(ledger_id))) or 0


def test_ldg_rcpt_01_receipts_are_off_until_upload_ships() -> None:
    assert policy.RECEIPTS_ENABLED is False


def test_ldg_rcpt_02_create_with_a_receipt_is_refused_and_stores_nothing(group: L.Group, postgres_session: Session) -> None:
    body = {"client_id": str(uuid.uuid4()), "description": "Dinner at Panshi", "amount": "900", "category": "food", "receipt_object": PROBE, **({"incurred_on": group.first_day} if group.first_day else {})}
    before = count(postgres_session, group.ledger_id)
    not_supported(group.browsers["nila"].post(group.url("/expenses"), json=body, headers={"Idempotency-Key": str(uuid.uuid4())}))
    assert count(postgres_session, group.ledger_id) == before
    listed = group.browsers["nila"].get(group.url("/expenses"))
    assert listed.status_code == 200 and all(item["has_receipt"] is False for item in listed.json()["items"])


def test_ldg_rcpt_03_edit_with_a_receipt_is_refused(group: L.Group, postgres_session: Session) -> None:
    made = L.add(group)
    assert made["has_receipt"] is False
    refused = group.browsers["owner"].patch(group.url(f"/expenses/{made['id']}"), json={"expected_version": made["version"], "receipt_object": PROBE})
    not_supported(refused)
    postgres_session.expire_all()
    row = postgres_session.get(LedgerExpense, uuid.UUID(made["id"]))
    assert row is not None and row.receipt_object is None and row.version == made["version"]


def test_ldg_rcpt_04_null_and_absent_receipt_still_work(group: L.Group) -> None:
    made = L.add(group, receipt_object=None)
    assert made["has_receipt"] is False
    edited = group.browsers["owner"].patch(group.url(f"/expenses/{made['id']}"), json={"expected_version": made["version"], "receipt_object": None, "description": "Dinner and tea"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["expense"]["has_receipt"] is False


def test_ldg_rcpt_05_a_value_stored_before_the_fix_is_never_reported(group: L.Group, postgres_session: Session) -> None:
    made = L.add(group)
    row = postgres_session.get(LedgerExpense, uuid.UUID(made["id"]))
    assert row is not None
    row.receipt_object = PROBE  # what the live probe left behind
    postgres_session.commit()
    listed = group.browsers["owner"].get(group.url("/expenses"))
    assert next(i for i in listed.json()["items"] if i["id"] == made["id"])["has_receipt"] is False
    one = group.browsers["owner"].get(group.url(f"/expenses/{made['id']}"))
    if one.status_code == 200:
        assert one.json()["expense"]["has_receipt"] is False
    # An edit that does not mention the receipt is not refused because of the old value.
    edited = group.browsers["owner"].patch(group.url(f"/expenses/{made['id']}"), json={"expected_version": made["version"], "description": "Dinner and tea"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["expense"]["has_receipt"] is False
