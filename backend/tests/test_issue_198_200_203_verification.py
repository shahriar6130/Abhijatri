"""#198 the emergency step is ticked only when a contact is saved, #200 a verified number can be changed,
#203 a first application needs an emergency contact."""

import uuid
from datetime import timedelta
from typing import Any

import pytest
import test_admin as admin
import test_auth as support
import test_verification_application as flow
import verification_support as vs
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import (
    AuditEvent,
    EmergencyContactDefault,
    OneTimeCode,
    PhoneNumber,
    VerificationCase,
)

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001
storage, sms_box, client = flow.storage, flow.sms_box, flow.client
pytestmark = pytest.mark.integration

CONTACT = {"name": "Rina Rahman", "relationship": "Sister", "phone": "01811000002"}
V = "/api/v1/verifications"


@pytest.fixture()
def nila(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> TestClient:
    browser = flow.member(client, postgres_session, fake, "nila@example.com", "203.0.113.10")
    vs.age_account(postgres_session, "nila@example.com")
    return browser


def mine(browser: TestClient) -> dict[str, Any]:
    return browser.get(f"{V}/mine").json()["case"]


def verify_phone(browser: TestClient, sms_box: vs.RecordingSms, case_id: str, phone: str) -> Any:
    assert browser.post(f"{V}/{case_id}/phone/send-code", json={"phone": phone}).status_code == 200
    return browser.post(f"{V}/{case_id}/phone/verify", json={"code": sms_box.last_code()})


def number(session: Session, last4: str) -> PhoneNumber:
    session.expire_all()
    row = session.scalar(select(PhoneNumber).where(PhoneNumber.last4 == last4))
    assert row is not None
    return row


# ---------------------------------------------------------------- #198 and #203


def test_a_new_application_has_nothing_ticked(nila: TestClient) -> None:
    case = nila.post(V, json={}).json()
    assert case["steps"]["emergency"] is False and not any(case["steps"][s] for s in case["required_steps"])
    assert case["required_steps"][-1] == "emergency"


def test_the_contact_is_required_to_submit(nila: TestClient, storage: vs.FakeStorage, sms_box: vs.RecordingSms) -> None:
    case = vs.fill(nila, storage, sms_box, emergency=False)
    cid = case["id"]
    assert case["steps"]["emergency"] is False and all(done for step, done in case["steps"].items() if step in case["required_steps"] and step != "emergency")

    skipped = nila.patch(f"{V}/{cid}/steps/emergency", json={"skip": True})
    assert skipped.status_code == 422 and skipped.json()["error"]["field_errors"] == [{"field": "emergency_name", "code": "REQUIRED"}]
    refused = nila.post(f"{V}/{cid}/submit", json={"declaration": True, "turnstile_token": "ok"})
    assert refused.json()["error"]["code"] == "STEPS_INCOMPLETE" and [e["field"] for e in refused.json()["error"]["field_errors"]] == ["emergency"]
    assert mine(nila)["state"] == "draft"

    assert nila.patch(f"{V}/{cid}/steps/emergency", json=CONTACT).status_code == 200
    assert mine(nila)["steps"]["emergency"] is True
    assert vs.submit(nila, cid)["state"] == "submitted"


def test_an_application_sent_before_the_rule_is_not_stuck(
    client: TestClient, nila: TestClient, postgres_session: Session, fake: support.FakeGoTrue, storage: vs.FakeStorage, sms_box: vs.RecordingSms
) -> None:
    """It has no contact. It must still be answerable after a question, and approvable."""
    cid = vs.submit(nila, vs.fill(nila, storage, sms_box)["id"])["id"]
    case = postgres_session.get(VerificationCase, uuid.UUID(cid))
    assert case is not None
    postgres_session.delete(postgres_session.get(EmergencyContactDefault, case.applicant_user_id))
    postgres_session.commit()
    staff = admin.staff_client(client, postgres_session, fake, "mod@example.com", "moderator", "203.0.113.20")

    task_id, lease = vs.lease_for(staff, postgres_session, cid)
    version = case.version
    assert vs.decide(staff, cid, task_id, lease, version, "in_review").status_code == 200
    asked = vs.decide(staff, cid, task_id, lease, version + 1, "needs_clarification", reason_code="blurry-photo", note="Retake the photo.", steps=["personal"])
    assert asked.status_code == 200, asked.text
    view = mine(nila)
    assert view["state"] == "needs_clarification" and view["steps"]["emergency"] is False
    assert "emergency" not in view["required_steps"], "the page keeps Submit off while a required step is open"
    answered = nila.post(f"{V}/{cid}/respond", json={})
    assert answered.status_code == 200, answered.text
    done = vs.approve(staff, postgres_session, cid)
    assert done.status_code == 200, done.text


# ---------------------------------------------------------------- #200


def test_change_number_clears_the_old_one_and_frees_it(nila: TestClient, client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, sms_box: vs.RecordingSms) -> None:
    cid = nila.post(V, json={}).json()["id"]
    none_yet = nila.delete(f"{V}/{cid}/phone")
    assert none_yet.status_code == 422 and none_yet.json()["error"]["code"] == "TRANSITION_NOT_ALLOWED"
    assert verify_phone(nila, sms_box, cid, "01711000001").status_code == 200
    assert mine(nila)["steps"]["phone"] and number(postgres_session, "0001").verified_at is not None

    cleared = nila.delete(f"{V}/{cid}/phone")
    assert cleared.status_code == 200 and cleared.json()["phone"] is None and cleared.json()["steps"]["phone"] is False
    assert number(postgres_session, "0001").verified_at is None
    event = postgres_session.scalar(select(AuditEvent).where(AuditEvent.action == "verification.phone_cleared"))
    assert event is not None and "0001" in str(vars(event)) and "1711000001" not in str(vars(event)), "only the last four digits are kept"

    other = flow.member(client, postgres_session, fake, "other@example.com", "203.0.113.11")
    second = other.post(V, json={}).json()["id"]
    taken = verify_phone(other, sms_box, second, "01711000001")
    assert taken.status_code == 200, "a number given up can be used by its next owner"


def test_verifying_another_number_replaces_the_first(nila: TestClient, postgres_session: Session, sms_box: vs.RecordingSms) -> None:
    cid = nila.post(V, json={}).json()["id"]
    assert verify_phone(nila, sms_box, cid, "01711000001").status_code == 200
    postgres_session.execute(update(OneTimeCode).values(created_at=OneTimeCode.created_at - timedelta(minutes=2)))  # past the 60 s wait
    postgres_session.commit()
    assert verify_phone(nila, sms_box, cid, "01711000009").status_code == 200
    phone = mine(nila)["phone"]
    assert phone["last4"] == "0009" and phone["verified"] is True
    assert number(postgres_session, "0001").verified_at is None and number(postgres_session, "0009").verified_at is not None


def test_the_number_is_fixed_after_submitting_and_private_to_its_owner(
    nila: TestClient, client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, storage: vs.FakeStorage, sms_box: vs.RecordingSms
) -> None:
    cid = vs.fill(nila, storage, sms_box)["id"]
    stranger = flow.member(client, postgres_session, fake, "other@example.com", "203.0.113.11")
    assert stranger.delete(f"{V}/{cid}/phone").status_code == 404
    no_token = TestClient(client.app, base_url="https://localhost", cookies=nila.cookies, headers={"Origin": support.ORIGIN})
    assert no_token.delete(f"{V}/{cid}/phone").status_code == 403
    vs.submit(nila, cid)
    late = nila.delete(f"{V}/{cid}/phone")
    assert late.status_code == 422 and late.json()["error"]["code"] == "TRANSITION_NOT_ALLOWED"
    assert number(postgres_session, "0001").verified_at is not None
