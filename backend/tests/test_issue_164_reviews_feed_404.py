"""#164: the reviews feed of an unknown or unpublished destination is 404, as the destination itself is."""

import uuid
from typing import Any

import pytest
import test_auth as support
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Destination, DestinationStatus

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001
pytestmark = pytest.mark.integration


def _place(session: Session, status: DestinationStatus) -> Destination:
    destination = Destination(status=status, name_bn="সাজেক", name_en=f"Sajek {uuid.uuid4().hex[:6]}")
    session.add(destination)
    session.commit()
    return destination


def _feed(client: TestClient, destination_id: Any) -> Any:
    return client.get(f"/api/v1/destinations/{destination_id}/reviews")


def test_unknown_destination_reviews_are_404(client: TestClient) -> None:
    response = _feed(client, uuid.uuid4())
    assert response.status_code == 404 and response.json()["error"]["code"] == "NOT_FOUND"


def test_unpublished_destination_reviews_are_404_like_its_profile(client: TestClient, postgres_session: Session) -> None:
    draft = _place(postgres_session, DestinationStatus.DRAFT)
    assert client.get(f"/api/v1/destinations/{draft.id}").status_code == 404
    assert _feed(client, draft.id).status_code == 404


def test_a_published_destination_without_reviews_is_200_and_empty(client: TestClient, postgres_session: Session) -> None:
    place = _place(postgres_session, DestinationStatus.PUBLISHED)
    response = _feed(client, place.id)
    assert response.status_code == 200, response.text
    assert response.json()["items"] == []


def test_a_bad_cursor_is_still_422_before_the_lookup(client: TestClient) -> None:
    assert client.get(f"/api/v1/destinations/{uuid.uuid4()}/reviews", params={"after": "not-a-cursor"}).status_code == 422
