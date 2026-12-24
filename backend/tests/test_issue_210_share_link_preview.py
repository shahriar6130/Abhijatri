"""#210: the holder of a working share link sees what they are asking to join, and nobody else learns anything."""

from __future__ import annotations

import json
import uuid
from typing import Any

import community_support as cs
import pytest
import test_auth as support
from community_support import World, ok, refused
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.community.models import CommunityJoinRequest
from app.models import Verification

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001
pytestmark = pytest.mark.integration


@pytest.fixture()
def world(auth_env: None, postgres_session: Session, fake: support.FakeGoTrue, redis_fake: Any, monkeypatch: pytest.MonkeyPatch) -> World:
    return cs.make_world(postgres_session, fake, redis_fake, monkeypatch)


def link(world: World, slug: str) -> str:
    return str(ok(world.person("owner").post(f"/communities/{slug}/share-link"), 201)["share_token"])


def look(world: World, name: str, slug: str, token: str) -> Any:
    return world.person(name).post(f"/communities/{slug}/share-link/preview", {"share_token": token})


def test_a_working_link_says_what_it_opens_and_no_more(world: World) -> None:
    slug = world.private("owner", "mitu", name="Weekend hikers", name_bn="পাহাড়ি দল", description_en="Slow walks near Sajek.")
    world.published(slug, "mitu", title="A post nobody outside sees")
    token = link(world, slug)
    seen = look(world, "nila", slug, token)
    assert ok(seen) == {
        "name_bn": "পাহাড়ি দল", "name_en": "Weekend hikers", "description_bn": None, "description_en": "Slow walks near Sajek.",
        "destination": None, "member_count": 2, "owner": {"display_name": "Owner", "verified_member": True}, "my_status": None,
    }
    assert seen.headers["Cache-Control"] == "no-store"
    text = json.dumps(seen.json())
    for secret in ("Mitu", "nobody outside", token, str(world.community(slug).id), str(world.person("owner").uid)):
        assert secret not in text
    assert world.db.scalar(select(func.count()).select_from(CommunityJoinRequest)) == 0, "looking asks for nothing"
    refused(world.person("nila").get(f"/communities/{slug}"), 404, "NOT_FOUND")


def test_the_destination_and_a_lapsed_owner_badge(world: World) -> None:
    slug = world.private()
    place = world.destination()
    world.community(slug).destination_id = place.id
    world.db.commit()
    owner_badge = world.db.scalar(select(Verification).where(Verification.user_id == world.person("owner").uid))
    assert owner_badge is not None
    owner_badge.status = "REVOKED"
    world.db.commit()
    token = link(world, slug)
    seen = ok(look(world, "nila", slug, token))
    assert seen["destination"] == {"name_bn": "সাজেক", "name_en": "Sajek"} and seen["owner"]["verified_member"] is False


def test_the_page_knows_where_you_stand(world: World) -> None:
    slug = world.private()
    token = link(world, slug)
    request = ok(world.person("nila").post(f"/communities/{slug}/join-requests", {"share_token": token}), 201)
    assert ok(look(world, "nila", slug, token))["my_status"] == "PENDING"
    ok(world.person("owner").post(f"/community-join-requests/{request['id']}/decisions", {"decision": "APPROVE_JOIN", "reason_code": "known-member"}))
    after = ok(look(world, "nila", slug, token))
    assert after["my_status"] == "MEMBER" and after["member_count"] == 2


def test_every_dead_link_looks_the_same(world: World) -> None:
    slug, other, plain = world.private(), world.private(name="Another group"), world.open()
    old = link(world, slug)
    token, others = link(world, slug), link(world, other)
    answers = [
        refused(look(world, "nila", where, what), 404, "NOT_FOUND")
        for where, what in ((slug, old), (slug, others), ("p-aaaaaaaaaa", token), (plain, token))
    ]
    community = world.community(slug)
    community.status = "ARCHIVED"
    world.db.commit()
    answers.append(refused(look(world, "nila", slug, token), 404, "NOT_FOUND"))
    assert len({a["message"] for a in answers}) == 1


def test_who_may_look_and_how_often(world: World) -> None:
    slug = world.private()
    token = link(world, slug)
    refused(world.person("guest", verified=False).post(f"/communities/{slug}/share-link/preview", {"share_token": token}), 403, "VERIFICATION_REQUIRED")
    assert world.template.post(f"/api/v1/communities/{slug}/share-link/preview", json={"share_token": token}).status_code in (401, 403)
    refused(look(world, "nila", slug, "short"), 422, "VALIDATION_FAILED")
    for _ in range(5):  # looking and asking share one count of wrong guesses
        refused(look(world, "nila", slug, uuid.uuid4().hex), 404, "NOT_FOUND")
        refused(world.person("nila").post(f"/communities/{slug}/join-requests", {"share_token": uuid.uuid4().hex}), 404, "NOT_FOUND")
    refused(look(world, "nila", slug, token), 429, "RATE_LIMITED")
    ok(look(world, "mitu", slug, token))
