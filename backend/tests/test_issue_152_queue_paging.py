"""#152: the staff queue pages past 100 tasks with a cursor and says how many tasks are open."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
import test_admin as admin
import test_auth as support
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import ModerationTask

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001
pytestmark = pytest.mark.integration
QUEUE = "/api/v1/admin/queue"


def _open_tasks(session: Session, count: int, task_type: str = "report") -> set[str]:
    start = datetime.now(UTC) - timedelta(hours=3)
    tasks = [
        ModerationTask(
            task_type=task_type,
            subject_id=uuid.uuid4(),
            # Mixed priorities and shared timestamps, so the cursor has to order on all three keys.
            priority=index % 3,
            created_at=start + timedelta(seconds=index // 4),
        )
        for index in range(count)
    ]
    session.add_all(tasks)
    session.commit()
    return {str(task.id) for task in tasks}


def _all_pages(moderator: TestClient, **query: Any) -> tuple[list[str], list[dict[str, Any]]]:
    seen: list[str] = []
    pages: list[dict[str, Any]] = []
    after = None
    while True:
        answer = moderator.get(QUEUE, params={**query, **({"after": after} if after else {})})
        assert answer.status_code == 200, answer.text
        page = answer.json()
        pages.append(page)
        seen += [item["id"] for item in page["items"]]
        after = page["next_cursor"]
        if not after:
            return seen, pages


def test_with_108_open_tasks_all_108_can_be_reached_and_the_total_is_shown(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    created = _open_tasks(postgres_session, 108)
    moderator = admin.staff_client(client, postgres_session, fake, "queue152@example.com", "moderator", "203.0.113.80")
    seen, pages = _all_pages(moderator, limit=100)
    assert len(pages) == 2 and len(pages[0]["items"]) == 100 and len(pages[1]["items"]) == 8
    assert all(page["total_open"] == 108 for page in pages)
    assert len(seen) == len(set(seen)) == 108 and set(seen) == created, "no task is skipped or repeated"


def test_pages_keep_the_queue_order(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    _open_tasks(postgres_session, 23)
    moderator = admin.staff_client(client, postgres_session, fake, "order152@example.com", "moderator", "203.0.113.81")
    paged, _ = _all_pages(moderator, limit=5)
    whole = [item["id"] for item in moderator.get(QUEUE, params={"limit": 100}).json()["items"]]
    assert paged == whole


def test_the_total_follows_the_type_filter_and_a_bad_cursor_is_422(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    _open_tasks(postgres_session, 4, "report")
    _open_tasks(postgres_session, 3, "appeal")
    moderator = admin.staff_client(client, postgres_session, fake, "filter152@example.com", "moderator", "203.0.113.82")
    page = moderator.get(QUEUE, params={"task_type": "appeal"}).json()
    assert page["total_open"] == 3 and len(page["items"]) == 3 and page["next_cursor"] is None
    bad = moderator.get(QUEUE, params={"after": "not-a-cursor"})
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "INVALID_CURSOR"
