"""#151: the server refuses a blank title or note, a visit month long ago and a consent version it never published,
for a new review and for an edit, and names the field. Valid reviews and offline drafts still go through."""

import uuid
from datetime import date
from typing import Any

import pytest
import test_auth as support
import test_review_crud as crud
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app import review_parameters as rp
from app.schemas import MemberReviewCreate, ReviewEdit

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001
client = crud.client

RATINGS = {c: 4 for c in ("CLEANLINESS", "ACCESSIBILITY", "HOSPITALITY", "FOOD", "TRANSPORT", "SAFETY_PERCEPTION", "VALUE")}


def _months_ago(months: int) -> str:
    first = date.today().replace(day=1)
    year, month = divmod(first.year * 12 + first.month - 1 - months, 12)
    return date(year, month + 1, 1).isoformat()


def _review(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "destination_id": str(uuid.uuid4()),
        "client_draft_id": str(uuid.uuid4()),
        "receipt_secret": "r" * 40,
        "language": "EN",
        "traveller_type": "SOLO",
        "comfort_tier": "STANDARD",
        "visit_month": _months_ago(0),
        "title": "Clouds over the hills",
        "body": "We watched the clouds roll over the hills at sunrise.",
        "category_ratings": RATINGS,
        "consent_version": "2026-10-01",
    }
    body.update(overrides)
    return body


def _failed_fields(model: Any, payload: dict[str, Any]) -> set[str]:
    with pytest.raises(ValidationError) as caught:
        model.model_validate(payload)
    return {str(error["loc"][0]) for error in caught.value.errors()}


BAD_VALUES = [
    ("title", "   "),
    ("body", " "),
    ("visit_month", "1900-01-01"),
    ("consent_version", "never-existed"),
]


@pytest.mark.parametrize(("field", "value"), BAD_VALUES)
def test_a_new_review_with_a_bad_value_names_the_field(field: str, value: str) -> None:
    assert _failed_fields(MemberReviewCreate, _review(**{field: value})) == {field}


@pytest.mark.parametrize(("field", "value"), BAD_VALUES)
def test_an_edit_with_a_bad_value_names_the_field(field: str, value: str) -> None:
    assert _failed_fields(ReviewEdit, {"expected_version": 1, field: value}) == {field}


def test_the_earliest_visit_month_is_ten_years_back() -> None:
    months = rp.VISIT_MONTH_YEARS_BACK * 12
    assert MemberReviewCreate.model_validate(_review(visit_month=_months_ago(months))).visit_month.isoformat() == _months_ago(months)
    assert _failed_fields(MemberReviewCreate, _review(visit_month=_months_ago(months + 1))) == {"visit_month"}


def test_valid_reviews_still_go_through_and_spaces_around_text_are_trimmed() -> None:
    review = MemberReviewCreate.model_validate(_review(title="  Clouds over the hills  ", body=" A short note. ", visit_month=_months_ago(3)))
    assert review.title == "Clouds over the hills" and review.body == "A short note."
    assert MemberReviewCreate.model_validate(_review(body="Ok")).body == "Ok", "a short note is still allowed (NOTE_MIN)"
    edit = ReviewEdit.model_validate({"expected_version": 2, "title": " New title ", "consent_version": "2026-10-01"})
    assert edit.title == "New title"


def test_every_published_consent_version_is_accepted() -> None:
    for version in rp.CONSENT_VERSIONS:
        assert MemberReviewCreate.model_validate(_review(consent_version=version)).consent_version == version


@pytest.mark.integration
def test_the_api_answers_422_with_the_field_for_each_bad_value(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    destination = crud._destination(postgres_session)  # noqa: SLF001
    member = crud._member(client, postgres_session, fake, "lima@example.com", "203.0.113.61")  # noqa: SLF001
    for field, value in BAD_VALUES:
        response = member.post("/api/v1/reviews/member", json=crud._body(destination, **{field: value}))  # noqa: SLF001
        assert response.status_code == 422, (field, response.text)
        assert [error["field"] for error in response.json()["error"]["field_errors"]] == [field]
    accepted = member.post("/api/v1/reviews/member", json=crud._body(destination))  # noqa: SLF001
    assert accepted.status_code == 201, accepted.text
