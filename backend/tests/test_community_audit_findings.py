"""Reproductions of defects found by the Community audit of 21 December 2026 (Docs/QA/Community/Community-Audit-Report.md).

Each test states the expected behaviour and is marked ``xfail(strict=True)`` while the defect is open, so the suite stays
green today and turns red the moment a fix lands without the marker being removed. Remove the marker in the fixing PR.
"""

from __future__ import annotations

from typing import Any

import community_support as cs
import pytest
import test_auth as support
from community_support import World, ok
from sqlalchemy.orm import Session

from app.errors import CATALOGUE

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001


@pytest.fixture()
def world(auth_env: None, postgres_session: Session, fake: support.FakeGoTrue, redis_fake: Any, monkeypatch: pytest.MonkeyPatch) -> World:
    return cs.make_world(postgres_session, fake, redis_fake, monkeypatch)


@pytest.mark.integration
@pytest.mark.xfail(strict=True, reason="Community audit: reply_count counts replies hidden from the viewer by a block")
def test_reply_count_matches_the_replies_a_blocked_viewer_can_see(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    question = world.published(slug, "nila", kind="QUESTION", title="Is the road open?", body="Planning to drive up on Friday, any news?")
    ok(world.reply(question["id"], "mitu"), 201)
    ok(world.person("nila").post("/community-blocks", {"user_id": str(world.person("mitu").uid)}))
    nila = world.person("nila")
    visible = ok(nila.get(f"/community-posts/{question['id']}/replies"))["items"]
    assert visible == []
    in_feed = next(p for p in ok(nila.get(f"/communities/{slug}/posts"))["items"] if p["id"] == question["id"])
    assert in_feed["reply_count"] == len(visible), "the count shows a reply this reader can never open"


@pytest.mark.xfail(strict=True, reason="Community audit: the Bangla DUPLICATE_CLIENT_ID message talks about an expense in every module")
def test_duplicate_client_id_message_is_not_about_expenses() -> None:
    _status, bangla, _english = CATALOGUE["DUPLICATE_CLIENT_ID"]
    assert "খরচ" not in bangla
