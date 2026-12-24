"""#208: an author learns which post a decision was about and why, in every place they look, and nothing that was
erased or that they can no longer open is shown again (CD-4, correction 13)."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any

import community_support as cs
import pytest
import test_auth as support
import test_community_background as background
from community_support import World, ok
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import reasons
from app.community import jobs, moderation
from app.community import schemas as S
from app.models import Notification, OutboxEvent
from app.notify import push, worker

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001


@pytest.fixture()
def world(auth_env: None, postgres_session: Session, fake: support.FakeGoTrue, redis_fake: Any, monkeypatch: pytest.MonkeyPatch) -> World:
    return cs.make_world(postgres_session, fake, redis_fake, monkeypatch)


def deliver(world: World) -> None:
    sessions = background.factory(world)
    for event_id in worker.claim_events(sessions):
        worker.process_event(sessions, event_id)
    world.db.expire_all()


def notice(world: World, name: str, kind: str) -> dict[str, Any]:
    found = [n for n in ok(world.person(name).get("/notifications"))["items"] if n["kind"] == f"community.content_{kind}"]
    assert len(found) == 1, found
    return found[0]


def test_every_reason_an_author_is_given_has_words() -> None:
    for decision, group in S.REASON_GROUP.items():
        assert moderation.GROUP[decision] == group
        for reason in reasons.GROUPS[group][1]:
            assert S.reason_label(decision, reason.code) == {"code": reason.code, "bn": reason.bn, "en": reason.en}
    assert S.reason_label("REJECT", "retired-code") == {"code": "retired-code", "bn": "retired-code", "en": "retired-code"}
    assert S.reason_label("REJECT", None) is None


@pytest.mark.integration
def test_a_rejection_is_explained_everywhere(world: World) -> None:
    slug = world.private("owner", "nila", name="Secret honeymoon")
    post = ok(world.post(slug, "nila", title="My hidden words"), 201)
    ok(world.decide(slug, "owner", "POST", post["id"], "REJECT", 1, reason_code="spam", note="Please post in the food group."))
    deliver(world)
    spam = {"code": "spam", "bn": "স্প্যাম", "en": "Spam"}

    told = notice(world, "nila", "rejected")
    assert "Reason: Spam." in told["body"]["en"] and "কারণ: স্প্যাম।" in told["body"]["bn"]
    subject = {"kind": "POST", "post_id": post["id"], "post_title": "My hidden words", "community": {"slug": slug, "name_bn": None, "name_en": "Secret honeymoon"}}
    about = {"subject": subject, "decision": "REJECT", "reason": spam, "note": "Please post in the food group."}
    assert told["about"] == about
    read = ok(world.person("nila").patch(f"/notifications/{told['id']}", {"read": True}))
    assert read["read"] is True and read["about"] == about

    listed = ok(world.person("nila").get(f"/communities/{slug}/my-posts"))["items"][0]
    opened = ok(world.person("nila").get(f"/community-posts/{post['id']}"))
    for view in (listed, opened):
        assert view["title"] == "My hidden words" and view["decision"]["reason"] == spam and view["decision"]["note"] == about["note"]

    [candidate] = ok(world.person("nila").get("/appeals/mine"))["appealable"]
    assert candidate["open"] is True and {k: candidate[k] for k in about} == about

    row = world.db.scalar(select(Notification).where(Notification.kind == "community.content_rejected"))
    event = world.db.scalar(select(OutboxEvent).where(OutboxEvent.topic == "community.content_decided"))
    assert row is not None and event is not None
    kept = " ".join((row.title_bn, row.title_en, row.body_bn, row.body_en, json.dumps(event.payload), push.payload(row).decode()))
    assert "hidden words" not in kept and "honeymoon" not in kept and "food group" not in kept, "nothing written by people is stored or pushed (CD-4)"


@pytest.mark.integration
def test_publishing_names_the_post_and_hiding_gives_the_reason(world: World) -> None:
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila", title="Boat times at noon"), 201)
    ok(world.decide(slug, "owner", "POST", post["id"], "PUBLISH", 1))
    deliver(world)
    published = notice(world, "nila", "published")
    assert published["about"]["subject"]["post_title"] == "Boat times at noon" and "Reason" not in published["body"]["en"]
    ok(world.decide(slug, "owner", "POST", post["id"], "HIDE", 2, reason_code="policy-violation"))
    deliver(world)
    assert "Reason: Policy violation." in notice(world, "nila", "hidden")["body"]["en"]


@pytest.mark.integration
def test_erased_text_and_closed_doors_stay_closed(world: World) -> None:
    slug = world.private("owner", "nila", "mitu", name="Secret honeymoon")
    mine = ok(world.post(slug, "nila", title="My hidden words"), 201)
    ok(world.decide(slug, "owner", "POST", mine["id"], "REJECT", 1, reason_code="spam"))
    theirs = world.published(slug, "owner", title="Owner only plans")
    world.trust(slug, "mitu")
    reply = ok(world.reply(theirs["id"], "mitu"), 201)
    ok(world.decide(slug, "owner", "REPLY", reply["id"], "DELETE", reply["version"], reason_code="harassment"))
    deliver(world)
    seen = notice(world, "mitu", "deleted")["about"]["subject"]
    assert seen["kind"] == "REPLY" and seen["post_title"] == "Owner only plans" and seen["community"]["slug"] == slug

    ok(world.decide(slug, "owner", "MEMBERSHIP", world.person("mitu").uid, "REMOVE_MEMBER", world.member(slug, "mitu").version))
    gone = notice(world, "mitu", "deleted")["about"]
    assert gone["subject"]["post_title"] is None and gone["subject"]["community"] is None and gone["reason"]["en"] == "Harassment"
    [candidate] = ok(world.person("mitu").get("/appeals/mine"))["appealable"]
    assert candidate["subject"] == gone["subject"]

    assert jobs.tombstone_rejected(background.factory(world), datetime.now(UTC) + timedelta(days=32)) >= 1
    world.db.expire_all()
    assert notice(world, "nila", "rejected")["about"]["subject"]["post_title"] is None


@pytest.mark.integration
def test_other_notices_and_a_closed_community_carry_nothing(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila"), 201)
    ok(world.decide(slug, "owner", "POST", post["id"], "REJECT", 1))
    ok(world.decide(slug, "owner", "MEMBERSHIP", world.person("nila").uid, "REMOVE_MEMBER", 1))
    deliver(world)
    kinds = {n["kind"]: n["about"] for n in ok(world.person("nila").get("/notifications"))["items"]}
    assert kinds["community.removed"] is None and kinds["community.content_rejected"]["decision"] == "REJECT"
    monkeypatch.setattr("app.community.policy.enabled", lambda: False)
    assert notice(world, "nila", "rejected")["about"] is None
