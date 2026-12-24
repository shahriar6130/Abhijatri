"""#160: the moderator's reason reaches the author as a sentence in Bangla and English, not only as a code."""

import uuid
from typing import Any

import pytest
import test_auth as support
import test_review_crud as crud
from fastapi.testclient import TestClient
from receipts import new_receipt
from sqlalchemy.orm import Session

from app import reasons

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001
client = crud.client


def test_every_review_decision_reason_has_a_bangla_and_english_label() -> None:
    for group in reasons.DECISION_GROUP.values():
        for reason in reasons.GROUPS[group][1]:
            assert reasons.review_decision_label(reason.code) == {"code": reason.code, "bn": reason.bn, "en": reason.en}


def test_no_reason_is_none_and_an_unlisted_code_falls_back_to_itself() -> None:
    assert reasons.review_decision_label(None) is None
    assert reasons.review_decision_label("") is None
    assert reasons.review_decision_label("retired-code") == {"code": "retired-code", "bn": "retired-code", "en": "retired-code"}


@pytest.mark.integration
@pytest.mark.parametrize(("decision", "code"), [("REQUEST_CHANGES", "add-detail"), ("REJECT", "off-topic")])
def test_the_guest_author_reads_the_label_on_the_receipt(
    client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, decision: str, code: str
) -> None:
    destination = crud._destination(postgres_session)  # noqa: SLF001
    receipt = new_receipt()
    review = crud._guest_review(postgres_session, destination, receipt)  # noqa: SLF001
    moderated = crud._moderate(client, postgres_session, fake, review.id, decision, "mod160@example.com", "203.0.113.70", reason=code)  # noqa: SLF001
    assert moderated.status_code == 200, moderated.text
    expected: dict[str, Any] = reasons.review_decision_label(code)  # type: ignore[assignment]

    guest = crud._anonymous(client)  # noqa: SLF001
    status = guest.post("/api/v1/review-receipts/status", json={"review_id": str(review.id), "receipt_secret": receipt}).json()
    assert status["decision_reason"] == code, "the code is still sent for older apps"
    assert status["decision_reason_label"] == expected


@pytest.mark.integration
def test_a_member_sees_the_label_on_the_review_detail(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    destination = crud._destination(postgres_session)  # noqa: SLF001
    member = crud._member(client, postgres_session, fake, "nadia160@example.com", "203.0.113.71")  # noqa: SLF001
    review_id = crud._member_review(member, destination)  # noqa: SLF001
    moderated = crud._moderate(client, postgres_session, fake, uuid.UUID(review_id), "REQUEST_CHANGES", "mod160b@example.com", "203.0.113.72", reason="add-detail")  # noqa: SLF001
    assert moderated.status_code == 200, moderated.text
    detail = member.get(f"/api/v1/reviews/{review_id}")
    assert detail.status_code == 200, detail.text
    assert detail.json()["decision_reason_label"] == {"code": "add-detail", "bn": "আরও বিস্তারিত লিখুন", "en": "Add more detail"}
