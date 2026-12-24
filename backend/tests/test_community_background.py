"""Community phases 5 to 7: photos, notices, scheduled work, retention, monitoring, feed speed and the access sweep
(Docs/Backend/Community-Backend.md 5.3.15, 6, 7.9, 7.11, 8, 10)."""

from __future__ import annotations

import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import community_support as cs
import pytest
import test_auth as support
import test_media as photos
from community_support import ADMIN, World, later, ok, refused
from sqlalchemy import event, func, select, text
from sqlalchemy.orm import Session, sessionmaker

from app import scheduler
from app.community import jobs
from app.community.models import CommunityInvitation, CommunityMedia, CommunityPost
from app.jobs import retention
from app.models import Notification
from app.notify import worker
from app.storage import MEDIA_BUCKET, StorageUnavailable

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001
pytestmark = pytest.mark.integration


@pytest.fixture()
def world(auth_env: None, postgres_session: Session, fake: support.FakeGoTrue, redis_fake: Any, monkeypatch: pytest.MonkeyPatch) -> World:
    return cs.make_world(postgres_session, fake, redis_fake, monkeypatch)


def factory(world: World) -> Any:
    world.db.rollback()
    return sessionmaker(bind=world.db.get_bind(), expire_on_commit=False)


# ---------------------------------------------------------------- photos


def _intent(world: World, post_id: str, name: str = "nila", **extra: Any) -> Any:
    body = {"content_type": "image/jpeg", "size_bytes": 1000, "alt_text": "The bridge from the east", "ownership_declared": True, **extra}
    return world.person(name).post(f"/community-posts/{post_id}/media-intents", body)


def _upload(world: World, post_id: str, data: bytes | None = None, name: str = "nila") -> tuple[str, Any]:
    made = ok(_intent(world, post_id, name), 201)
    key = made["upload_url"].split(f"/{MEDIA_BUCKET}/", 1)[1].split("?", 1)[0]
    world.storage.objects[(MEDIA_BUCKET, key)] = photos.jpeg_with_location() if data is None else data
    return made["media_id"], world.person(name).post(f"/community-posts/{post_id}/media/{made['media_id']}/complete")


def test_a_photo_from_upload_to_reader(world: World) -> None:
    """CD-1, and correction 10: a moderator sees the photo before approving it."""
    slug = world.private("owner", "nila", "mitu")
    post = ok(world.post(slug, "nila", with_images=True), 201)
    media_id, done = _upload(world, post["id"])
    assert ok(done)["state"] == "pending" and done.json()["content_type"] == "image/webp"
    assert [k for _, k in world.storage.objects] == [f"processed/community/{post['id']}/{media_id}.webp"], "the original is gone"
    stored = next(iter(world.storage.objects.values()))
    assert b"Exif" not in stored and b"GPS" not in stored
    assert ok(world.person("nila").post(f"/community-posts/{post['id']}/media/{media_id}/complete")) == ok(done), "a retry is harmless"
    path = f"/community-posts/{post['id']}/media/{media_id}"
    for name in ("nila", "owner"):
        link = ok(world.person(name).get(path))
        assert link["url"].endswith("expires=600") and link["expires_at"].endswith("Z")
    for name in ("mitu", "stranger"):
        refused(world.person(name).get(path), 404, "NOT_FOUND")
    ok(world.moderator().get(f"{ADMIN}/posts/{post['id']}/media/{media_id}"))
    item = ok(world.person("owner").get(f"/communities/{slug}/moderation/queue"))["items"][0]
    assert [m["id"] for m in item["content"]["media"]] == [media_id]
    ok(world.decide(slug, "owner", "POST", post["id"], "PUBLISH", 1))
    ok(world.person("mitu").get(path))
    refused(world.person("stranger").get(path), 404, "NOT_FOUND")
    feed = ok(world.person("mitu").get(f"/communities/{slug}/posts"))["items"][0]
    assert feed["media"] == [{"id": media_id, "width": 640, "height": 480, "alt_text": "The bridge from the east"}] and "http" not in json.dumps(feed["media"])
    ok(world.report("POST", post["id"], "mitu", "privacy"), 201)
    refused(world.person("mitu").get(path), 404, "NOT_FOUND")  # hidden with its post


def test_photo_rules(world: World) -> None:
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila", with_images=True), 201)
    for extra, field in (
        ({"content_type": "video/mp4"}, "content_type"), ({"size_bytes": 50_000_000}, "size_bytes"), ({"alt_text": " "}, "alt_text"),
        ({"ownership_declared": False}, "ownership_declared"), ({"caption": "x" * 301}, "caption"),
    ):
        refused(_intent(world, post["id"], **extra), 422, "VALIDATION_FAILED", field)
    refused(_intent(world, post["id"], "owner"), 404, "NOT_FOUND")
    media_id, bad = _upload(world, post["id"], b"not a picture at all")
    refused(bad, 422, "VALIDATION_FAILED", "file")
    world.db.expire_all()
    assert world.db.get(CommunityMedia, uuid.UUID(media_id)).state == "removed", "the refusal itself is saved"  # type: ignore[union-attr]
    made = ok(_intent(world, post["id"]), 201)
    refused(world.person("nila").post(f"/community-posts/{post['id']}/media/{made['media_id']}/complete"), 422, "VALIDATION_FAILED", "file")
    for _ in range(2):
        ok(_intent(world, post["id"]), 201)
    refused(_intent(world, post["id"]), 422, "VALIDATION_FAILED", "content_type")  # three at most
    assert world.person("nila").post(f"/community-posts/{post['id']}/media/{made['media_id']}/remove").status_code == 204
    ok(_intent(world, post["id"]), 201)
    ok(world.decide(slug, "owner", "POST", post["id"], "PUBLISH", 1))
    refused(_intent(world, post["id"]), 409, "INVALID_TRANSITION")


def test_photos_follow_the_post_and_their_files_are_deleted(world: World) -> None:
    """Correction 15."""
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila", with_images=True), 201)
    _upload(world, post["id"])
    stuck = ok(_intent(world, post["id"]), 201)
    ok(world.decide(slug, "owner", "POST", post["id"], "PUBLISH", 1))
    world.db.expire_all()
    states = {str(m.id): m.state for m in world.db.scalars(select(CommunityMedia))}
    assert states[stuck["media_id"]] == "removed" and sorted(states.values()) == ["approved", "removed"], "an unfinished upload never gets stuck"
    ok(world.person("nila").post(f"/community-posts/{post['id']}/withdraw", {"expected_version": 2}))
    sessions = factory(world)

    class Down(photos.MediaStorage):
        def delete(self, keys: list[str], bucket: str = "") -> None:
            raise StorageUnavailable("down")

    assert jobs.purge_media(sessions, Down(), datetime.now(UTC)) == 0, "nothing is forgotten while Storage is down"
    assert jobs.purge_media(sessions, world.storage, datetime.now(UTC)) == 2
    assert world.storage.objects == {} and jobs.purge_media(sessions, world.storage, datetime.now(UTC)) == 0


def test_storage_trouble_is_a_503_and_an_abandoned_upload_is_cleaned_up(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila", with_images=True), 201)
    ok(_intent(world, post["id"]), 201)
    assert jobs.purge_media(factory(world), world.storage, datetime.now(UTC) + timedelta(hours=23)) == 0
    assert jobs.purge_media(factory(world), world.storage, datetime.now(UTC) + timedelta(hours=25)) == 1

    def down(*args: Any, **kwargs: Any) -> str:
        raise StorageUnavailable("down")

    monkeypatch.setattr(world.storage, "signed_upload_url", down)
    refused(_intent(world, post["id"]), 503, "SERVICE_UNAVAILABLE")


# ---------------------------------------------------------------- notices


def test_notices_reach_the_right_person_and_say_nothing_private(world: World) -> None:
    """CD-4: in-app only, no text of a post, no name of a private community."""
    world.private("owner", "nila", "mitu", name="Old group")
    slug = world.private(name="Secret honeymoon")
    owner, nila, mitu = (world.person(n) for n in ("owner", "nila", "mitu"))
    ok(owner.post(f"/communities/{slug}/invitations", {"invitee_user_id": str(nila.uid)}), 201)
    token = ok(owner.post(f"/communities/{slug}/share-link"), 201)["share_token"]
    request = ok(mitu.post(f"/communities/{slug}/join-requests", {"share_token": token}), 201)
    ok(owner.post(f"/community-join-requests/{request['id']}/decisions", {"decision": "APPROVE_JOIN", "reason_code": "known-member"}))
    post = ok(world.post(slug, "mitu", title="My hidden words"), 201)
    ok(world.decide(slug, "owner", "POST", post["id"], "REJECT", 1))
    ok(world.decide(slug, "owner", "MEMBERSHIP", mitu.uid, "REMOVE_MEMBER", 1))
    sessions = factory(world)
    assert sum(worker.process_event(sessions, event_id) for event_id in worker.claim_events(sessions)) >= 4
    world.db.expire_all()
    rows = list(world.db.scalars(select(Notification)))
    told = {(row.recipient_user_id, row.link) for row in rows}
    assert {
        (nila.uid, "/communities/invitations"), (mitu.uid, f"/communities/{slug}"), (mitu.uid, f"/communities/posts/{post['id']}"), (mitu.uid, "/communities"),
    } <= told, told
    words = " ".join(f"{r.title_bn} {r.title_en} {r.body_bn} {r.body_en}" for r in rows)
    assert "Secret honeymoon" not in words and "My hidden words" not in words and "Owner" not in words
    assert world.db.scalar(text("SELECT count(*) FROM notification_deliveries d JOIN notifications n ON n.id = d.notification_id WHERE n.kind LIKE 'community%' AND d.channel = 'email'")) == 0
    inbox = ok(mitu.get("/notifications"))
    assert "Community membership ended" in json.dumps(inbox) or "কমিউনিটির সদস্যপদ শেষ" in json.dumps(inbox, ensure_ascii=False)


# ---------------------------------------------------------------- scheduled work


def test_the_scheduler_ends_invitations_and_mutes(world: World) -> None:
    world.private("owner", "nila", name="Old group")
    slug = world.private("owner", "mitu", name="New group")
    ok(world.person("owner").post(f"/communities/{slug}/invitations", {"invitee_user_id": str(world.person("nila").uid)}), 201)
    ok(world.decide(slug, "owner", "MEMBERSHIP", world.person("mitu").uid, "MUTE", 1, muted_until=later(hours=1)))
    names = [name for name, _ in jobs.JOBS]
    assert names == ["community_invitation_expiry", "community_mute_expiry"] and set(jobs.JOBS) <= set(scheduler.jobs())
    sessions = factory(world)

    def run(moment: datetime) -> list[int]:
        counts = []
        for _, job in jobs.JOBS:
            with sessions() as session:
                counts.append(job(session, moment))
                session.commit()
        return counts

    now = datetime.now(UTC)
    assert run(now) == [0, 0] and run(now + timedelta(hours=2)) == [0, 1] and run(now + timedelta(days=15)) == [1, 0] and run(now + timedelta(days=15)) == [0, 0]
    world.db.expire_all()
    assert world.db.scalar(select(CommunityInvitation.status)) == "EXPIRED" and world.member(slug, "mitu").status == "ACTIVE"
    assert world.audits("community.invitation_expired") == 1 and world.audits("community.mute_expired") == 1


def test_rejected_text_is_erased_after_the_appeal_window(world: World) -> None:
    """Correction 13."""
    slug = world.private("owner", "nila")
    plain = ok(world.post(slug, "nila", with_images=True), 201)
    _upload(world, plain["id"])
    appealed = ok(world.post(slug, "nila"), 201)
    for post in (plain, appealed):
        ok(world.decide(slug, "owner", "POST", post["id"], "REJECT", 1))
    action = world.db.scalar(text("SELECT id FROM community_moderation_actions WHERE post_id = :p"), {"p": appealed["id"]})
    ok(world.person("nila").post("/appeals", {"target_type": "community_action", "target_id": str(action), "reason": "Please look again."}), 201)
    sessions, now = factory(world), datetime.now(UTC)
    assert jobs.tombstone_rejected(sessions, now + timedelta(days=29)) == 0
    result = retention.run(sessions, world.storage, now + timedelta(days=32))
    assert result["community_tombstoned"] == 1 and result["community_media"] == 1 and world.storage.objects == {}
    world.db.expire_all()
    gone, kept = (world.db.get(CommunityPost, uuid.UUID(p["id"])) for p in (plain, appealed))
    assert gone is not None and gone.body is None and gone.title == "[removed]" and gone.tombstoned_at is not None
    assert kept is not None and kept.body is not None, "an open appeal keeps the text"
    assert jobs.tombstone_rejected(sessions, now + timedelta(days=33)) == 0
    mine = ok(world.person("nila").get(f"/communities/{slug}/my-posts"))["items"]
    assert {p["id"]: p["body"] for p in mine}[plain["id"]] is None


# ---------------------------------------------------------------- monitoring


def test_the_monitoring_panel_counts_without_content(world: World) -> None:
    from app.config import get_settings
    from app.ops import registry

    slug = world.private("owner", "nila", name="Secret honeymoon")
    ok(world.post(slug, "owner"), 201)
    post = world.published(slug, "nila", title="My hidden words")
    ok(world.report("POST", post["id"], "owner", "harassment"), 201)
    panel = registry.get_panel("community")
    assert panel is not None
    shown = registry.collect(panel, registry.PanelContext(factory(world), None, get_settings(), 7, datetime.now(UTC)))
    blocks = {b["key"]: b for b in shown["blocks"]}
    assert shown["status"] == "ok" and blocks["queue"]["value"] == 2 and blocks["serious_reports"]["value"] == 1 and blocks["auto_hidden"]["value"] == 1
    assert "Secret honeymoon" not in json.dumps(shown) and "My hidden words" not in json.dumps(shown) and slug not in json.dumps(shown)


# ---------------------------------------------------------------- speed


def _statements(world: World, work: Any) -> list[tuple[str, Any]]:
    """Every statement the request sends, with its values."""
    seen: list[tuple[str, Any]] = []

    def note(conn: Any, cursor: Any, statement: str, parameters: Any, *_: Any) -> None:
        seen.append((statement, parameters))

    engine = world.db.get_bind()
    event.listen(engine, "before_cursor_execute", note)
    try:
        work()
    finally:
        event.remove(engine, "before_cursor_execute", note)
    return seen


def test_the_feed_stays_fast_with_ten_thousand_posts_and_a_thousand_blocks(world: World) -> None:
    """Community-Backend 8.1, 8.2: index use, and the same number of queries for any page size."""
    slug = world.open("solo-travel", "nila")
    community, nila = world.community(slug), world.person("nila")
    world.db.execute(text("INSERT INTO users (id, email, display_name, is_team_account, created_at) SELECT gen_random_uuid(), 'u' || i || '@example.com', 'User ' || i, false, now() FROM generate_series(1, 2000) i"))
    world.db.execute(
        text(
            """
            WITH people AS (SELECT id, row_number() OVER () AS n FROM users WHERE email LIKE 'u%@example.com')
            INSERT INTO community_posts (id, community_id, author_user_id, client_id, client_digest, kind, title, body, language, status, version, created_at, published_at)
            SELECT gen_random_uuid(), :c, p.id, gen_random_uuid(), repeat('a', 64), 'TIP', 'Tip number ' || i, repeat('word ', 20), 'EN', 'PUBLISHED', 1,
                   now() - i * interval '1 minute', now() - i * interval '1 minute'
            FROM generate_series(1, 10000) i JOIN people p ON p.n = 1 + i % 2000
            """
        ),
        {"c": community.id},
    )
    world.db.execute(text("INSERT INTO user_blocks (blocker_id, blocked_id, created_at) SELECT :me, id, now() FROM users WHERE email LIKE 'u%@example.com' LIMIT 1000"), {"me": nila.uid})
    world.db.commit()
    world.db.execute(text("ANALYZE"))
    world.db.commit()
    path = f"/communities/{slug}/posts"
    small, large = (_statements(world, lambda n=n: ok(nila.get(path, limit=n))) for n in (5, 50))
    assert len(small) == len(large) <= 20, (len(small), len(large))
    sent = next((sql, values) for sql, values in large if "FROM community_posts" in sql and "ORDER BY community_posts.published_at DESC" in sql)
    with world.db.get_bind().connect() as connection:  # type: ignore[union-attr]
        plan = "\n".join(row[0] for row in connection.exec_driver_sql(f"EXPLAIN ANALYZE {sent[0]}", sent[1]))
    assert "ix_community_posts_feed" in plan and "Seq Scan on community_posts" not in plan and "Sort" not in plan.split("SubPlan")[0], plan
    took = float(re.search(r"Execution Time: ([\d.]+) ms", plan).group(1))  # type: ignore[union-attr]
    assert took < 200, plan
    page = ok(nila.get(path, limit=50))
    blocked = set(world.db.scalars(text("SELECT blocked_id::text FROM user_blocks WHERE blocker_id = :me"), {"me": nila.uid}))
    assert len(page["items"]) == 50 and not blocked & {p["author"]["user_id"] for p in page["items"]}


def test_lists_use_a_fixed_number_of_queries(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    owner = world.person("owner")
    question = world.published(slug, "nila", kind="QUESTION")
    paths = [f"/community-posts/{question['id']}/replies", f"/communities/{slug}/moderation/queue", f"/communities/{slug}/members", "/communities"]

    def grow(rounds: int) -> None:
        for _ in range(rounds):
            ok(world.reply(question["id"], "mitu"), 201)
            ok(world.post(slug, "mitu", with_images=True), 201)

    grow(1)
    first = [len(_statements(world, lambda p=p: ok(owner.get(p)))) for p in paths]
    grow(6)
    world.add(slug, "rafi")
    world.open("budget-trips")
    assert [len(_statements(world, lambda p=p: ok(owner.get(p)))) for p in paths] == first


# ---------------------------------------------------------------- who can reach what


def test_the_access_sweep(world: World) -> None:
    """Every private route, called by everybody who should not be there. For them the community does not exist (AC 2, 3)."""
    slug = world.private("owner", "nila", "gone", "mod")
    world.add(slug, "mod", role="MODERATOR")
    ok(world.decide(slug, "owner", "MEMBERSHIP", world.person("gone").uid, "REMOVE_MEMBER", 1))
    other = world.private("outsidemod", name="Other group")
    post = ok(world.post(slug, "nila", with_images=True), 201)
    live = world.published(slug, "nila")
    reply = ok(world.reply(live["id"], "mod"), 201)
    media_id, _ = _upload(world, post["id"])
    request = world.db.scalar(text("INSERT INTO community_join_requests (id, community_id, user_id, status) VALUES (gen_random_uuid(), :c, :u, 'PENDING') RETURNING id"), {"c": world.community(slug).id, "u": world.person("asking").uid})
    invite = world.db.scalar(
        text("INSERT INTO community_invitations (id, community_id, invitee_user_id, invited_by, status, expires_at) VALUES (gen_random_uuid(), :c, :u, :o, 'PENDING', now() + interval '1 day') RETURNING id"),
        {"c": world.community(slug).id, "u": world.person("asking").uid, "o": world.person("owner").uid},
    )
    world.db.commit()
    c, p, uid = f"/communities/{slug}", f"/community-posts/{live['id']}", str(world.person("nila").uid)
    decision = {"decision": "PUBLISH", "reason_code": cs.FIRST_REASON["PUBLISH"], "expected_version": 1}
    member = {"decision": "REMOVE_MEMBER", "reason_code": "harassment", "expected_version": 1}
    calls: list[tuple[str, str, dict[str, Any] | None]] = [
        ("GET", c, None), ("GET", f"{c}/posts", None), ("GET", f"{c}/my-posts", None), ("GET", f"{c}/members", None), ("GET", f"{c}/invitations", None),
        ("GET", f"{c}/join-requests", None), ("GET", f"{c}/moderation/queue", None), ("GET", p, None), ("GET", f"{p}/replies", None),
        ("GET", f"/community-posts/{post['id']}/media/{media_id}", None),
        ("POST", f"{c}/membership", {}), ("POST", f"{c}/membership/leave", {}), ("POST", f"{c}/share-link", {}),
        ("PUT", f"{c}/moderators", {"moderator_user_ids": [], "expected_version": 1}), ("POST", f"{c}/owner-transfer", {"new_owner_user_id": uid, "expected_version": 1}),
        ("POST", f"{c}/archive", {"expected_version": 1, "reason_code": "inactive"}), ("POST", f"{c}/invitations", {"invitee_user_id": uid}),
        ("POST", f"{c}/posts", {"kind": "TIP", "title": "Hello there", "body": "x" * 30, "language": "EN", "client_id": str(uuid.uuid4())}),
        ("POST", f"{c}/join-requests", {"share_token": "y" * 43}), ("POST", f"{c}/share-link/preview", {"share_token": "y" * 43}),
        ("PATCH", f"/community-posts/{post['id']}/pending", {"expected_version": 1, "title": "Changed title"}), ("POST", f"{p}/withdraw", {"expected_version": 1}),
        ("PUT", f"{p}/accepted-reply", {"reply_id": reply["id"], "expected_version": 1}), ("POST", f"{p}/replies", {"body": "Hello", "client_id": str(uuid.uuid4())}),
        ("POST", f"/community-replies/{reply['id']}/withdraw", {"expected_version": 1}),
        ("POST", f"/community-posts/{post['id']}/media-intents", {"content_type": "image/jpeg", "size_bytes": 10, "alt_text": "x", "ownership_declared": True}),
        ("POST", f"/community-posts/{post['id']}/media/{media_id}/complete", {}), ("POST", f"/community-posts/{post['id']}/media/{media_id}/remove", {}),
        ("POST", "/community-reports", {"target_kind": "POST", "target_id": live["id"], "reason": "spam"}),
        ("POST", "/community-reports", {"target_kind": "REPLY", "target_id": reply["id"], "reason": "spam"}),
        ("POST", f"{c}/moderation/POST/{post['id']}/decisions", decision), ("POST", f"{c}/moderation/MEMBERSHIP/{uid}/decisions", member),
        ("POST", f"/community-join-requests/{request}/decisions", {"decision": "APPROVE_JOIN", "reason_code": "known-member"}),
        ("POST", f"/community-join-requests/{request}/withdraw", {}),
        ("POST", f"/community-invitations/{invite}/accept", {}), ("POST", f"/community-invitations/{invite}/decline", {}), ("POST", f"/community-invitations/{invite}/revoke", {}),
    ]

    def call(person: cs.Person, method: str, path: str, body: dict[str, Any] | None) -> Any:
        return person.get(path) if method == "GET" else person._send(method, path, body, None)  # noqa: SLF001

    outsiders = [world.person("stranger"), world.person("gone"), world.person("outsidemod"), world.person("guest", verified=False), world.moderator(), world.superadmin()]
    before = world.db.execute(text("SELECT (SELECT count(*) FROM community_posts), (SELECT count(*) FROM community_reports), (SELECT count(*) FROM community_memberships WHERE status = 'ACTIVE')")).one()
    world.db.rollback()
    for person in outsiders:
        for method, path, body in calls:
            answer = call(person, method, path, body)
            allowed = {404} | ({403} if person.name in ("guest", "staffmod", "staffsuper") and path.endswith(("/join-requests", "/share-link/preview")) and method == "POST" else set())
            assert answer.status_code in allowed, f"{person.name} {method} {path}: {answer.status_code} {answer.text}"
        assert slug not in json.dumps(ok(person.get("/communities")))
    for method, path, body in calls:  # a plain member: never a moderator's tools, and never 5xx
        answer = call(world.person("nila"), method, path, body) if method == "GET" else None
        if answer is not None:
            assert answer.status_code == (403 if path in (f"{c}/invitations", f"{c}/join-requests", f"{c}/moderation/queue") else 200), path
    after = world.db.execute(text("SELECT (SELECT count(*) FROM community_posts), (SELECT count(*) FROM community_reports), (SELECT count(*) FROM community_memberships WHERE status = 'ACTIVE')")).one()
    assert before == after
    registered = {
        (m, re.sub(r"\{[^}]+\}", "{}", r.path))
        for r in _routes(world.template.app)
        for m in (r.methods or ())
        if re.match(r"/api/v1/communit", r.path) and "{" in r.path and m != "HEAD" and "community-blocks" not in r.path
    }
    ids = {slug: "{}", live["id"]: "{}", post["id"]: "{}", reply["id"]: "{}", media_id: "{}", uid: "{}", str(request): "{}", str(invite): "{}", "POST/{}": "{}/{}", "MEMBERSHIP/{}": "{}/{}"}
    covered = set()
    for method, path, _ in calls:
        for value, mark in ids.items():
            path = path.replace(value, mark)
        covered.add((method, cs.API + path))
    assert registered == covered - {("POST", "/api/v1/community-reports")}, registered ^ covered
    assert other and world.db.scalar(select(func.count()).select_from(CommunityPost)) == 2


def _routes(app: Any) -> list[Any]:
    """Every API route, also inside included routers."""
    found, waiting = [], list(app.routes)
    while waiting:
        route = waiting.pop()
        waiting += list(getattr(route, "routes", None) or getattr(getattr(route, "original_router", None), "routes", None) or [])
        if getattr(route, "methods", None) and getattr(route, "path", None):
            found.append(route)
    return found
