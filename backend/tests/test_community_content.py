"""Community phase 2: posts, replies, the feed, accepted answers and reports
(Docs/Backend/Community-Backend.md 5.3.6 to 5.3.17, 7.3, 7.4, 7.6)."""

from __future__ import annotations

import sys
import uuid
from datetime import timedelta
from typing import Any

import community_support as cs
import pytest
import test_auth as support
from community_support import World, later, ok, refused
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.community import moderation, posts, schemas
from app.community.models import CommunityPost, CommunityReport
from app.config import get_settings
from app.tours.policy import dhaka_today

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001


@pytest.fixture()
def world(auth_env: None, postgres_session: Session, fake: support.FakeGoTrue, redis_fake: Any, monkeypatch: pytest.MonkeyPatch) -> World:
    today = dhaka_today()
    monkeypatch.setattr(posts, "dhaka_today", lambda: today)
    monkeypatch.setattr(schemas, "dhaka_today", lambda: today)
    monkeypatch.setattr(sys.modules[__name__], "dhaka_today", lambda: today)
    return cs.make_world(postgres_session, fake, redis_fake, monkeypatch)


def day(ago: int) -> str:
    return (dhaka_today() - timedelta(days=ago)).isoformat()


def field_report(subject: str = "ROAD", ago: int = 1) -> dict[str, Any]:
    return {"kind": "FIELD_REPORT", "report_subject": subject, "observed_on": day(ago)}


@pytest.mark.parametrize(
    ("text", "found"),
    [
        ("Call 01712345678 for the boat", True), ("০১৭১২৩৪৫৬৭৮ নম্বরে কল করুন", True), ("+8801712345678", True), ("+880 1712-345678", True), ("0171 234 5678", True),
        ("01212345678 is not a mobile number", False), ("price 1712345678901", False), ("bus at 0130, 0245", False), ("", False),
    ],
)
def test_phone_numbers_are_found_in_both_scripts(text: str, found: bool) -> None:
    assert moderation.has_phone_number(text) is found


# ---------------------------------------------------------------- posting


@pytest.mark.integration
def test_first_posts_wait_and_then_a_member_is_trusted(world: World) -> None:
    slug = world.private("owner", "nila")
    nila = world.person("nila")
    for count in range(3):
        made = ok(world.post(slug, "nila"), 201)
        assert made["status"] == "PENDING" and made["published_at"] is None and made["author"]["is_you"] is True
        assert "withdraw" in made["actions"] and "edit" in made["actions"]
        assert world.task(made["id"]) is not None, "staff see it too"
        ok(world.decide(slug, "owner", "POST", made["id"], "PUBLISH", 1))
        assert world.member(slug, "nila").published_posts == count + 1 and world.task(made["id"]) is None
    live = ok(world.post(slug, "nila"), 201)
    assert live["status"] == "PUBLISHED" and live["published_at"] and world.member(slug, "nila").published_posts == 4
    assert len(ok(nila.get(f"/communities/{slug}/posts"))["items"]) == 4


@pytest.mark.integration
@pytest.mark.parametrize(
    "extra",
    [lambda: field_report("SAFETY"), lambda: field_report("CLOSURE"), {"with_images": True}, {"body": "Ask for Karim at 01712-345678 near the ghat."}, {"title": "কল ০১৭১২৩৪৫৬৭৮"}],
    ids=["safety", "closure", "photos", "phone", "phone-in-title"],
)
def test_some_posts_always_wait(world: World, extra: Any) -> None:
    extra = extra() if callable(extra) else extra
    slug = world.private("owner", "nila")
    world.trust(slug, "nila", 50)
    made = ok(world.post(slug, "nila", **extra), 201)
    assert made["status"] == "PENDING"
    task = world.task(made["id"])
    assert task is not None and task.priority == (2 if extra.get("report_subject") else 1)


@pytest.mark.integration
@pytest.mark.parametrize(
    ("extra", "code", "field"),
    [
        ({"title": "Hi"}, "VALIDATION_FAILED", "title"), ({"title": "x" * 121}, "VALIDATION_FAILED", "title"), ({"body": "Too short"}, "VALIDATION_FAILED", "body"),
        ({"body": "x" * 4001}, "VALIDATION_FAILED", "body"), ({"language": "FR"}, "VALIDATION_FAILED", "language"), ({"kind": "POLL"}, "VALIDATION_FAILED", "kind"),
        ({"kind": "FIELD_REPORT"}, "VALIDATION_FAILED", "report_subject"), ({"kind": "FIELD_REPORT", "report_subject": "ROAD"}, "VALIDATION_FAILED", "observed_on"),
        ({"report_subject": "ROAD"}, "VALIDATION_FAILED", "report_subject"), (lambda: {"observed_on": day(1)}, "VALIDATION_FAILED", "observed_on"),
        (lambda: field_report(ago=31), "FIELD_REPORT_DATE_INVALID", "observed_on"), (lambda: field_report(ago=-1), "FIELD_REPORT_DATE_INVALID", "observed_on"),
        ({"status": "PUBLISHED"}, "VALIDATION_FAILED", "status"), ({"client_id": "abc"}, "VALIDATION_FAILED", "client_id"),
    ],
)
def test_bad_posts_are_refused_with_the_field(world: World, extra: Any, code: str, field: str) -> None:
    extra = extra() if callable(extra) else extra
    refused(world.post(world.private(), "owner", **extra), 422, code, field)


@pytest.mark.integration
def test_every_bad_field_is_reported_at_once(world: World) -> None:
    """Community-Backend 9.3."""
    error = refused(world.post(world.private(), "owner", title="Hi", body="Short", kind="FIELD_REPORT"), 422, "VALIDATION_FAILED")
    assert {e["field"]: e["code"] for e in error["field_errors"]} == {"title": "TOO_SHORT", "body": "TOO_SHORT", "report_subject": "REQUIRED", "observed_on": "REQUIRED"}
    error = refused(world.person("nila").post("/communities", {"name_bn": "ab", "description_en": "x" * 301}), 422, "VALIDATION_FAILED")
    assert {e["field"] for e in error["field_errors"]} == {"name_bn", "description_en"}


@pytest.mark.integration
def test_text_is_measured_in_characters_not_bytes(world: World) -> None:
    slug = world.private()
    made = ok(world.post(slug, "owner", title="ক" * 120, body="খ" * 4000), 201)
    assert len(made["title"]) == 120 and len(made["body"]) == 4000
    script = "<script>alert(1)</script> is shown as plain text"
    assert ok(world.post(slug, "owner", body=script), 201)["body"] == script


@pytest.mark.integration
def test_only_active_members_may_post(world: World) -> None:
    lobby, slug = world.open("solo-travel", "nila", "mod"), world.private()
    world.add(lobby, "mod", role="MODERATOR")
    refused(world.post(slug, "stranger"), 404, "NOT_FOUND")
    refused(world.post(lobby, "stranger"), 403, "COMMUNITY_MEMBERSHIP_REQUIRED")
    world.person("guest", verified=False)
    refused(world.post(lobby, "guest"), 403, "VERIFICATION_REQUIRED")
    ok(world.decide(lobby, "mod", "MEMBERSHIP", world.person("nila").uid, "MUTE", 1, muted_until=later(hours=1)))
    refused(world.post(lobby, "nila"), 403, "COMMUNITY_MUTED")
    ok(world.person("nila").get(f"/communities/{lobby}/posts"))  # a muted member still reads


@pytest.mark.integration
def test_a_post_is_never_stored_twice(world: World) -> None:
    """Correction 23: the same client_id answers with the first post, and a different text under it is refused."""
    slug, other, client_id = world.private(), world.private(name="Other group"), str(uuid.uuid4())
    first = ok(world.post(slug, "owner", client_id=client_id), 201)
    assert ok(world.post(slug, "owner", client_id=client_id), 200)["id"] == first["id"]
    refused(world.post(slug, "owner", client_id=client_id, title="Something else"), 409, "DUPLICATE_CLIENT_ID")
    refused(world.post(other, "owner", client_id=client_id), 409, "DUPLICATE_CLIENT_ID")
    assert world.db.scalar(select(func.count()).select_from(CommunityPost)) == 1
    raced = cs.at_once(*[lambda: world.post(slug, "owner", client_id="6f1c2d3e-0000-4000-8000-000000000001").status_code] * 4)
    assert sorted(raced) == [200, 200, 200, 201], raced


@pytest.mark.integration
def test_daily_limits_count_only_accepted_posts(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    """Corrections 16 and 20."""
    monkeypatch.setattr(get_settings(), "community_posts_per_day", 2)
    monkeypatch.setattr(get_settings(), "community_network_limit_factor", 2)
    slug = world.private("owner", "nila", "mitu")
    for name in ("owner", "nila", "mitu"):
        world.person(name).browser.headers["X-Forwarded-For"] = "203.0.113.200"  # one mobile network
    for _ in range(4):
        refused(world.post(slug, "owner", title="x"), 422, "VALIDATION_FAILED")
    assert [world.post(slug, "owner").status_code for _ in range(3)] == [201, 201, 429]
    assert [world.post(slug, "nila").status_code for _ in range(2)] == [201, 201], "a neighbour is not locked out by the account limit"
    assert world.post(slug, "mitu").status_code == 429, "the network allowance of 2 x 2 is used up"


@pytest.mark.integration
def test_editing_works_only_while_waiting(world: World) -> None:
    slug = world.private("owner", "nila")
    nila = world.person("nila")
    made = ok(world.post(slug, "nila", **field_report("ROAD", 2)), 201)
    path = f"/community-posts/{made['id']}/pending"
    edited = ok(nila.patch(path, {"expected_version": 1, "title": "Road is open again", "report_subject": "SAFETY"}))
    assert edited["title"] == "Road is open again" and edited["version"] == 2 and edited["body"] == made["body"]
    task = world.task(made["id"])
    assert task is not None and task.priority == 2, "now a safety report"
    refused(nila.patch(path, {"expected_version": 1, "title": "Old tab wins?"}), 409, "EDIT_CONFLICT")
    refused(nila.patch(path, {"expected_version": 2, "observed_on": None}), 422, "VALIDATION_FAILED", "observed_on")
    refused(nila.patch(path, {"expected_version": 2, "kind": "TIP"}), 422, "VALIDATION_FAILED", "kind")
    refused(world.person("owner").patch(path, {"expected_version": 2, "title": "Not my post"}), 404, "NOT_FOUND")
    ok(world.decide(slug, "owner", "POST", made["id"], "PUBLISH", 2))
    refused(nila.patch(path, {"expected_version": 3, "title": "After publishing"}), 409, "INVALID_TRANSITION")


@pytest.mark.integration
def test_an_old_decision_cannot_approve_a_newer_text(world: World) -> None:
    slug = world.private("owner", "nila")
    made = ok(world.post(slug, "nila"), 201)
    ok(world.person("nila").patch(f"/community-posts/{made['id']}/pending", {"expected_version": 1, "body": "A completely different text than before."}))
    error = refused(world.decide(slug, "owner", "POST", made["id"], "PUBLISH", 1), 409, "EDIT_CONFLICT")
    assert error["details"] == {"current": 2}


@pytest.mark.integration
def test_withdrawing_is_always_possible_for_the_author(world: World) -> None:
    """Correction 19."""
    slug = world.private("owner", "nila")
    nila = world.person("nila")
    waiting, live = ok(world.post(slug, "nila"), 201), world.published(slug, "nila")
    refused(world.person("owner").post(f"/community-posts/{live['id']}/withdraw", {"expected_version": 1}), 404, "NOT_FOUND")
    assert ok(nila.post(f"/community-posts/{waiting['id']}/withdraw", {"expected_version": 1}))["status"] == "WITHDRAWN"
    assert world.task(waiting["id"]) is None
    ok(nila.post(f"/communities/{slug}/membership/leave"))
    ok(nila.post(f"/community-posts/{live['id']}/withdraw", {"expected_version": 1}))  # no longer a member
    refused(nila.post(f"/community-posts/{live['id']}/withdraw", {"expected_version": 2}), 409, "INVALID_TRANSITION")
    refused(world.person("owner").get(f"/community-posts/{live['id']}"), 404, "NOT_FOUND")


# ---------------------------------------------------------------- reading


@pytest.mark.integration
def test_the_feed_is_newest_first_and_hides_everything_unpublished(world: World) -> None:
    slug = world.private("owner", "nila")
    waiting = ok(world.post(slug, "owner"), 201)
    live = [world.published(slug, "nila", title=f"Tip number {i}", **({"kind": "QUESTION"} if i == 2 else {})) for i in range(5)]
    owner = world.person("owner")
    walked, after = [], None
    for _ in range(3):
        page = ok(owner.get(f"/communities/{slug}/posts", limit=2, after=after))
        walked += [p["id"] for p in page["items"]]
        after = page["next_cursor"]
    assert walked == [p["id"] for p in reversed(live)] and after is None and waiting["id"] not in walked
    assert [p["id"] for p in ok(owner.get(f"/communities/{slug}/posts", kind="QUESTION"))["items"]] == [live[2]["id"]]
    refused(owner.get(f"/communities/{slug}/posts", after="rubbish"), 422, "INVALID_CURSOR")
    for limit in (0, 51):
        refused(owner.get(f"/communities/{slug}/posts", limit=limit), 422, "VALIDATION_FAILED", "limit")
    assert [p["id"] for p in ok(owner.get(f"/communities/{slug}/my-posts"))["items"]] == [waiting["id"]]
    refused(world.person("nila").get(f"/community-posts/{waiting['id']}"), 404, "NOT_FOUND")


@pytest.mark.integration
def test_field_reports_show_their_age(world: World) -> None:
    """AC 7."""
    slug = world.private()
    fresh = world.published(slug, "owner", **field_report("WEATHER", 3))
    stale = world.published(slug, "owner", **field_report("WEATHER", 4))
    assert fresh["freshness"] == {"age_days": 3, "stale": False, "stale_after_days": 3}
    assert stale["freshness"] == {"age_days": 4, "stale": True, "stale_after_days": 3}
    assert world.published(slug, "owner")["freshness"] is None


@pytest.mark.integration
def test_the_author_markers(world: World) -> None:
    from app.models import Review, ReviewStatus

    place = world.destination()
    slug = world.open("sajek-valley", "nila", "mitu", kind="DESTINATION", destination_id=str(place.id))
    import test_media as photos

    made = ok(world.person("nila").browser.post("/api/v1/reviews/member", json=photos._review_body(place)), 201)  # noqa: SLF001
    review = world.db.get(Review, uuid.UUID(made["review_id"]))
    assert review is not None
    assert world.published(slug, "nila")["author"]["reviewed_this_place"] is False, "not before the review is published"
    review.status = ReviewStatus.PUBLISHED
    world.db.commit()
    by_nila, by_mitu = world.published(slug, "nila"), world.published(slug, "mitu")
    assert by_nila["author"] | {"user_id": None} == {"user_id": None, "display_name": "Nila", "verified_member": True, "reviewed_this_place": True, "is_you": True}
    assert by_mitu["author"]["reviewed_this_place"] is False


# ---------------------------------------------------------------- replies and answers


@pytest.mark.integration
def test_replies_and_the_accepted_answer(world: World) -> None:
    """AC 5: one answer, chosen by the person who asked."""
    slug = world.private("owner", "nila", "mitu")
    question = world.published(slug, "nila", kind="QUESTION", title="Is the bridge open?")
    first, second = (ok(world.reply(question["id"], n, f"Answer from {n}"), 201) for n in ("owner", "mitu"))
    listed = ok(world.person("nila").get(f"/community-posts/{question['id']}/replies"))["items"]
    assert [r["id"] for r in listed] == [first["id"], second["id"]]
    path, nila = f"/community-posts/{question['id']}/accepted-reply", world.person("nila")
    refused(world.person("owner").put(path, {"reply_id": first["id"], "expected_version": 1}), 404, "NOT_FOUND")
    chosen = ok(nila.put(path, {"reply_id": first["id"], "expected_version": 1}))
    assert chosen["accepted_reply_id"] == first["id"] and chosen["reply_count"] == 2
    chosen = ok(nila.put(path, {"reply_id": second["id"], "expected_version": 2}))
    assert [r["is_accepted"] for r in ok(nila.get(f"/community-posts/{question['id']}/replies"))["items"]] == [False, True]
    other = world.published(slug, "nila", kind="QUESTION")
    refused(nila.put(f"/community-posts/{other['id']}/accepted-reply", {"reply_id": first["id"], "expected_version": 1}), 422, "VALIDATION_FAILED", "reply_id")
    refused(nila.put(path, {"reply_id": first["id"], "expected_version": 1}), 409, "EDIT_CONFLICT")
    ok(world.person("mitu").post(f"/community-replies/{second['id']}/withdraw", {"expected_version": 1}))
    after = ok(nila.get(f"/community-posts/{question['id']}"))
    assert after["accepted_reply_id"] is None and after["reply_count"] == 1, "a withdrawn answer is not shown as accepted"
    assert ok(nila.put(path, {"reply_id": None, "expected_version": 3}))["accepted_reply_id"] is None
    tip = world.published(slug, "nila")
    refused(nila.put(f"/community-posts/{tip['id']}/accepted-reply", {"reply_id": first["id"], "expected_version": 1}), 409, "INVALID_TRANSITION")


@pytest.mark.integration
def test_reply_rules(world: World) -> None:
    slug = world.private("owner", "nila")
    post, waiting = world.published(slug, "nila"), ok(world.post(slug, "owner"), 201)
    refused(world.reply(post["id"], "owner", "x"), 422, "VALIDATION_FAILED", "body")
    refused(world.reply(post["id"], "owner", "x" * 2001), 422, "VALIDATION_FAILED", "body")
    refused(world.reply(post["id"], "stranger"), 404, "NOT_FOUND")
    refused(world.reply(waiting["id"], "nila"), 404, "NOT_FOUND")
    refused(world.reply(waiting["id"], "owner"), 409, "INVALID_TRANSITION")
    client_id = str(uuid.uuid4())
    made = ok(world.reply(post["id"], "owner", client_id=client_id), 201)
    assert ok(world.reply(post["id"], "owner", client_id=client_id))["id"] == made["id"]
    refused(world.reply(post["id"], "owner", "Other words", client_id=client_id), 409, "DUPLICATE_CLIENT_ID")
    refused(world.person("nila").post(f"/community-replies/{made['id']}/withdraw", {"expected_version": 1}), 404, "NOT_FOUND")


@pytest.mark.integration
def test_a_block_hides_both_people_from_each_other(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    by_nila, by_mitu = world.published(slug, "nila"), world.published(slug, "mitu")
    shared = world.published(slug, "owner")
    for name in ("nila", "mitu"):
        ok(world.reply(shared["id"], name), 201)
    ok(world.person("nila").post("/community-blocks", {"user_id": str(world.person("mitu").uid)}))
    for viewer, hidden in (("nila", by_mitu), ("mitu", by_nila)):
        person = world.person(viewer)
        assert hidden["id"] not in [p["id"] for p in ok(person.get(f"/communities/{slug}/posts"))["items"]]
        refused(person.get(f"/community-posts/{hidden['id']}"), 404, "NOT_FOUND")
        assert len(ok(person.get(f"/community-posts/{shared['id']}/replies"))["items"]) == 1
        in_feed = next(p for p in ok(person.get(f"/communities/{slug}/posts"))["items"] if p["id"] == shared["id"])
        assert in_feed["reply_count"] == 1, "the count leaves out replies hidden by the block"
        assert ok(person.get(f"/community-posts/{shared['id']}"))["reply_count"] == 1, "the post page agrees with the feed"
        refused(world.reply(hidden["id"], viewer), 403, "BLOCKED_BY_AUTHOR")
        refused(world.report("POST", hidden["id"], viewer), 404, "NOT_FOUND")
    assert len(ok(world.person("owner").get(f"/communities/{slug}/posts"))["items"]) == 3, "others see everything"
    assert ok(world.person("owner").get(f"/community-posts/{shared['id']}"))["reply_count"] == 2, "others still count every reply"


# ---------------------------------------------------------------- reports


@pytest.mark.integration
def test_an_ordinary_report_waits_in_both_queues(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    post = world.published(slug, "nila")
    answer = ok(world.report("POST", post["id"], "mitu", "spam", details="Sells tours"), 201)
    assert answer["status"] == "OPEN" and set(answer) == {"id", "status"}
    refused(world.report("POST", post["id"], "mitu", "other"), 409, "DUPLICATE_OPEN_REPORT")
    ok(world.person("mitu").get(f"/community-posts/{post['id']}"))  # still visible
    task = world.task(post["id"], "community_report")
    assert task is not None and task.priority == 1
    item = ok(world.person("owner").get(f"/communities/{slug}/moderation/queue"))["items"][0]
    assert item["reason"] == "REPORTED" and item["reports"][0]["details"] == "Sells tours" and "reporter" not in item["reports"][0], "AC 11: the reporter stays private"


@pytest.mark.integration
@pytest.mark.parametrize("reason", ["privacy", "harassment", "safety_misinformation"])
def test_a_serious_report_hides_at_once(world: World, reason: str) -> None:
    """AC 6, and correction 14: trying again after it disappeared says 'already reported', not 'not found'."""
    slug = world.private("owner", "nila", "mitu")
    post = world.published(slug, "nila")
    reply = ok(world.reply(post["id"], "nila"), 201)
    ok(world.report("REPLY", reply["id"], "mitu", reason), 201)
    assert ok(world.person("mitu").get(f"/community-posts/{post['id']}/replies"))["items"] == []
    ok(world.report("POST", post["id"], "mitu", reason), 201)
    refused(world.person("mitu").get(f"/community-posts/{post['id']}"), 404, "NOT_FOUND")
    refused(world.report("POST", post["id"], "mitu", reason), 409, "DUPLICATE_OPEN_REPORT")
    refused(world.report("POST", post["id"], "owner", reason), 404, "NOT_FOUND")
    assert ok(world.person("nila").get(f"/community-posts/{post['id']}"))["status"] == "HIDDEN", "the author still sees their own"
    task = world.task(post["id"], "community_report")
    assert task is not None and task.priority == 2 and world.audits("community.auto_hidden") == 2
    assert {i["reason"] for i in ok(world.person("owner").get(f"/communities/{slug}/moderation/queue"))["items"]} == {"AUTO_HIDDEN"}


@pytest.mark.integration
def test_report_rules(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    slug = world.private("owner", "nila")
    post, waiting = world.published(slug, "nila"), ok(world.post(slug, "owner"), 201)
    refused(world.report("POST", post["id"], "owner", "boring"), 422, "VALIDATION_FAILED", "reason")
    refused(world.report("POST", post["id"], "owner", details="x" * 1001), 422, "VALIDATION_FAILED", "details")
    refused(world.report("POST", post["id"], "stranger"), 404, "NOT_FOUND")
    refused(world.report("POST", waiting["id"], "nila"), 404, "NOT_FOUND")
    refused(world.report("REPLY", post["id"], "owner"), 404, "NOT_FOUND")
    monkeypatch.setattr(get_settings(), "community_reports_per_day", 1)
    ok(world.report("POST", post["id"], "owner"), 201)
    refused(world.report("POST", world.published(slug, "nila")["id"], "owner"), 429, "RATE_LIMITED")
    assert world.db.scalar(select(func.count()).select_from(CommunityReport)) == 1
