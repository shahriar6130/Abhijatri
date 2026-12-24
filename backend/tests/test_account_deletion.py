"""Deleting an account (Decisions CD-5, Community-Backend 7.12): nothing leads back to the person, nobody else loses anything."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import community_support as cs
import httpx
import pytest
import test_admin as admin
import test_auth as support
import test_ledgers_api as ledgers
import test_media as photos
import test_tours as tours
from community_support import World, ok, refused
from sqlalchemy import Date, DateTime, create_engine, func, select, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Session, sessionmaker

from app import rating_integrity, scheduler
from app.accounts import jobs, links
from app.accounts.models import AccountDeletion
from app.auth.gotrue import GoTrueClient, GoTrueError, GoTrueUnavailable
from app.db import Base
from app.models import (
    Appeal,
    DestinationRatingStats,
    ModerationTask,
    Review,
    ReviewMedia,
    ReviewRevision,
    ReviewStatus,
    User,
    UserRole,
    VerificationBan,
    VerificationCase,
    VerificationEvidence,
)
from app.storage import MEDIA_BUCKET, QUARANTINE_BUCKET, SEALED_BUCKET, StorageUnavailable
from app.tours.models import ChatMessage, Tour, TourMember

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001
PATH = "/me/deletion"
DELETE = {"confirmation": "DELETE"}


@pytest.fixture()
def world(auth_env: None, postgres_session: Session, fake: support.FakeGoTrue, redis_fake: Any, monkeypatch: pytest.MonkeyPatch) -> World:
    made = cs.make_world(postgres_session, fake, redis_fake, monkeypatch)
    monkeypatch.setattr(jobs, "get_gotrue", lambda: fake)
    monkeypatch.setattr(jobs, "get_storage", lambda: made.storage)
    return made


def _finish(world: World, after: timedelta = timedelta(seconds=1)) -> int:
    world.db.rollback()
    with sessionmaker(bind=world.db.get_bind())() as session:
        done = jobs.finish_deletions(session, datetime.now(UTC) + after)
        session.commit()
        return done


def _record(world: World, name: str) -> AccountDeletion:
    world.db.expire_all()
    return world.db.get_one(AccountDeletion, world.person(name).uid)


def _pointers() -> dict[str, tuple[str, str]]:
    """Every foreign key to ``users``, as ``table.column``."""
    return {
        f"{table.name}.{key.parent.name}": (table.name, key.parent.name)
        for table in Base.metadata.tables.values() for key in table.foreign_keys if key.column.table.name == "users"
    }


def _fill(world: World, table_name: str, **values: Any) -> None:
    """One row with something in every required column, for tables whose content does not matter here."""
    table = Base.metadata.tables[table_name]
    row = dict(values)
    for column in table.columns:
        if column.name in row or column.nullable or column.default is not None or column.server_default is not None or column.autoincrement is True:
            continue
        kind = column.type
        if isinstance(kind, UUID):
            row[column.name] = uuid.uuid4()
        elif isinstance(kind, JSONB):
            row[column.name] = {}
        elif isinstance(kind, ARRAY):
            row[column.name] = []
        elif isinstance(kind, DateTime):
            row[column.name] = datetime.now(UTC)
        elif isinstance(kind, Date):
            row[column.name] = date.today()
        else:
            row[column.name] = {bytes: b"\x01" * 32, int: 1, bool: False, str: "x"}[kind.python_type]
    world.db.execute(table.insert().values(**row))
    world.db.commit()


# ---------------------------------------------------------------- nothing is forgotten


def test_every_link_to_a_person_has_a_decision() -> None:
    """A new column that points at a person fails here until somebody decides what a deletion does to it."""
    decided = links.CLEARED | links.KEPT
    assert not links.CLEARED & links.KEPT
    assert set(_pointers()) == decided, set(_pointers()) ^ decided


@pytest.mark.integration
def test_nothing_points_at_the_person_any_more(world: World) -> None:
    """One row in every table that must forget them, then the whole database is searched."""
    nila, other = world.person("nila"), world.person("other")
    place = world.destination()
    for name, extra in {
        "abuse_signals": {}, "discovery_settings": {"audience": "ALL"}, "emergency_contacts_default": {}, "one_time_codes": {"channel": "sms"},
        "phone_numbers": {"last4": "5678"}, "travel_preferences": {}, "notification_preferences": {}, "notification_digests": {"status": "queued"},
        "trip_briefs": {"destination_id": place.id, "title": "Sajek"}, "notifications": {}, "user_platform_roles": {},
        "invitation_optouts": {}, "user_blocks": {}, "push_subscriptions": {},
    }.items():
        column = next(c for t, c in _pointers().values() if t == name and f"{name}.{c}" in links.CLEARED)
        values: dict[str, Any] = {column: nila.uid, **extra}
        if name == "notifications":
            event = uuid.uuid4()
            _fill(world, "outbox_events", id=event, topic="x", dedupe_key="x")
            values |= {"event_id": event, "link": None}
        if name == "user_platform_roles":
            values["role_id"] = world.db.scalar(text("INSERT INTO platform_roles (code) VALUES ('TESTER') RETURNING id"))
        if name == "invitation_optouts":
            values = {"organiser_id": nila.uid, "invitee_id": other.uid}
        if name == "user_blocks":
            values = {"blocker_id": nila.uid, "blocked_id": other.uid}
        _fill(world, name, **values)
    _fill(world, "invitation_optouts", organiser_id=other.uid, invitee_id=nila.uid)
    _fill(world, "user_blocks", blocker_id=other.uid, blocked_id=nila.uid)
    slug = world.private("other", "nila")
    post = ok(world.post(slug, "nila", with_images=True), 201)
    made = ok(nila.post(f"/community-posts/{post['id']}/media-intents", {"content_type": "image/jpeg", "size_bytes": 10, "alt_text": "x", "ownership_declared": True}), 201)
    live = world.published(slug, "nila")
    ok(world.reply(live["id"], "nila"), 201)
    review = photos._member_review(nila.browser, place)  # noqa: SLF001
    assert photos._attach(nila.browser, world.storage, review, photos.jpeg_with_location(), "image/jpeg").status_code == 200  # noqa: SLF001
    ledger = ok(nila.post("/ledgers", {"title": "Sylhet weekend"}), 201)["ledger"]["id"]
    _fill(world, "ledger_invitations", ledger_id=uuid.UUID(ledger), kind="PERSONAL", max_uses=1, uses=0, invitee_user_id=nila.uid)
    filled = {key for key, (table, column) in _pointers().items() if world.db.scalar(text(f"SELECT count(*) FROM {table} WHERE {column} = :u"), {"u": nila.uid})}
    assert filled >= links.CLEARED, f"the scene misses {links.CLEARED - filled}"

    ok(nila.post(PATH, DELETE))
    world.db.expire_all()
    for key in links.CLEARED:
        table, column = _pointers()[key]
        assert world.db.scalar(text(f"SELECT count(*) FROM {table} WHERE {column} = :u"), {"u": nila.uid}) == 0, key
    assert world.db.scalar(text("SELECT count(*) FROM user_blocks WHERE blocked_id = :u"), {"u": nila.uid}) == 1
    user = world.db.get_one(User, nila.uid)
    assert user.display_name == "Deleted member" and user.email.endswith("@deleted.invalid") and user.status == "deleted" and user.email_verified_at is None
    for table in Base.metadata.sorted_tables:  # the address is nowhere, in no column of any table
        assert not world.db.scalar(text(f"SELECT count(*) FROM {table.name} t WHERE t::text LIKE '%nila@example.com%'")), table.name
    assert made["media_id"]


# ---------------------------------------------------------------- who may


@pytest.mark.integration
def test_what_the_request_needs(world: World) -> None:
    nila, late = world.person("nila"), world.person("late", auth_age=3600)
    assert ok(nila.get(PATH)) == {"can_delete": True, "blockers": []}
    for body in ({}, {"confirmation": "delete"}, {"confirmation": "DELETE", "extra": 1}):
        refused(nila.post(PATH, body), 422, "VALIDATION_FAILED")
    refused(late.post(PATH, DELETE), 403, "REAUTH_REQUIRED")
    token = nila.browser.headers.pop("X-CSRF-Token")
    assert nila.post(PATH, DELETE).status_code == 403
    nila.browser.headers["X-CSRF-Token"] = token
    anonymous = cs.TestClient(world.template.app, base_url="https://localhost", headers={"Origin": support.ORIGIN})
    assert anonymous.get(cs.API + PATH).status_code == 401 and anonymous.post(cs.API + PATH, json=DELETE).status_code == 401
    for staff in (world.moderator(), world.superadmin()):
        error = refused(staff.post(PATH, DELETE), 409, "ACCOUNT_DELETION_BLOCKED")
        assert error["details"]["blockers"] == [{"code": "STAFF_ROLE", "tours": []}]
    world.db.expire_all()
    assert world.db.scalar(select(func.count()).select_from(User).where(User.status != "active")) == 0


@pytest.mark.integration
def test_a_closed_account_stays_closed(world: World) -> None:
    nila = world.person("nila")
    old = nila.browser.cookies.get("__Host-abhijatri_session")
    answer = nila.post(PATH, DELETE)
    assert ok(answer) == {"status": "deleted"} and "abhijatri_session=" in answer.headers["set-cookie"]
    nila.browser.cookies.set("__Host-abhijatri_session", old or "", domain="localhost.local")
    stale = cs.TestClient(world.template.app, base_url="https://localhost", headers={"Origin": support.ORIGIN})
    stale.cookies.set("__Host-abhijatri_session", old or "")
    refused(stale.get(cs.API + "/communities"), 403, "ACCOUNT_DISABLED")  # the token itself is valid for another hour
    world.db.expire_all()
    assert world.db.get_one(User, nila.uid).display_name == "Deleted member", "and it does not create the account again"
    from app.admin import cases

    cases._set_account_state(world.db, nila.uid)  # noqa: SLF001  # what the end of a suspension calls
    assert world.db.get_one(User, nila.uid).status == "deleted"
    world.db.rollback()
    assert _finish(world) == 1 and "nila@example.com" not in world.auth.users
    world.people.pop("nila")
    again = world.person("nila")
    assert again.uid != nila.uid and ok(again.get(PATH))["can_delete"], "the address is free for a new, empty account"


# ---------------------------------------------------------------- reviews


@pytest.mark.integration
def test_reviews_keep_their_text_and_stop_counting(world: World) -> None:
    nila, staff, place = world.person("nila"), world.moderator(), world.destination()
    waiting_place = world.destination("Bandarban")
    other = photos._member_review(world.person("mitu").browser, place)  # noqa: SLF001
    mine = photos._member_review(nila.browser, place)  # noqa: SLF001
    waiting = photos._member_review(nila.browser, waiting_place)  # noqa: SLF001
    for review_id in (mine, waiting):
        assert photos._attach(nila.browser, world.storage, review_id, photos.jpeg_with_location(), "image/jpeg").status_code == 200  # noqa: SLF001
    for review_id in (other, mine):
        _publish(world, staff, review_id)
    world.db.expire_all()
    assert world.db.get_one(DestinationRatingStats, place.id).community_rating_count == 2
    ok(nila.post(PATH, DELETE))
    world.db.expire_all()
    stats = world.db.get_one(DestinationRatingStats, place.id)
    assert (stats.community_rating_count, stats.guest_rating_count) == (1, 0)
    assert rating_integrity.reconcile(world.db).drifts == [], "the totals match a full recount"
    feed = {i["id"]: i for i in world.template.get(f"/api/v1/destinations/{place.id}/reviews").json()["items"]}
    assert (feed[mine]["author_type"], feed[mine]["author_display_name"], feed[mine]["title"]) == ("MEMBER", "Deleted member", "Clouds over the hills")
    assert len(feed[mine]["media"]) == 1
    review, gone = world.db.get_one(Review, uuid.UUID(mine)), world.db.get_one(Review, uuid.UUID(waiting))
    assert review.author_deleted_at is not None and not review.is_guest and review.counted_rating is None
    assert gone.status == ReviewStatus.WITHDRAWN and world.db.scalar(select(ReviewRevision.body).where(ReviewRevision.review_id == gone.id)) == "[removed]"
    assert world.db.scalar(select(func.count()).select_from(ModerationTask).where(ModerationTask.subject_id == gone.id, ModerationTask.status == "open")) == 0
    assert len(world.storage.objects) == 2
    assert _finish(world) == 1
    kept = world.db.scalar(select(ReviewMedia.processed_key).where(ReviewMedia.review_id == review.id))
    assert list(world.storage.objects) == [(MEDIA_BUCKET, kept)], "only the photo people can still see is kept"
    # staff can still hide and restore it, and it does not start counting again
    for decision in ("HIDE", "RESTORE"):
        _moderate(world, staff, mine, decision)
    world.db.expire_all()
    assert world.db.get_one(DestinationRatingStats, place.id).community_rating_count == 1
    assert rating_integrity.reconcile(world.db).drifts == []


def _publish(world: World, staff: cs.Person, review_id: str) -> None:
    world.db.expire_all()
    task = world.db.scalar(select(ModerationTask).where(ModerationTask.subject_id == uuid.UUID(review_id), ModerationTask.status == "open"))
    review = world.db.get_one(Review, uuid.UUID(review_id))
    assert task is not None
    lease = admin._claim(staff.browser, task)["lease_token"]  # noqa: SLF001
    ok(staff.post(f"/api/v1/admin/submissions/{review_id}/moderation-actions", admin._decision(task, lease, review)))  # noqa: SLF001


def _moderate(world: World, staff: cs.Person, review_id: str, decision: str) -> None:
    from app.models import ModerationDecision
    from app.services import moderate_review

    world.db.expire_all()
    review = world.db.get_one(Review, uuid.UUID(review_id))
    moderate_review(world.db, review_id=review.id, actor_user_id=staff.uid, expected_version=review.version, decision=ModerationDecision(decision), reason_code="other", note=None)
    world.db.commit()


# ---------------------------------------------------------------- community


@pytest.mark.integration
def test_community_content_stays_and_communities_find_a_new_owner(world: World) -> None:
    """AC 11."""
    slug = world.private("nila", "mitu", "rafi", "tomal")
    alone = world.private("nila", "mitu", name="No moderator")
    for i in range(3):
        world.private("rafi", name=f"Rafi {i}")  # already at the limit: a handover is exempt from it
    world.add(slug, "rafi", role="MODERATOR")
    world.add(slug, "tomal", role="MODERATOR")
    joined = world.private("mitu", "nila", name="Joined")
    live, waiting = world.published(joined, "nila", kind="QUESTION"), None
    world.trust(joined, "nila", 0)
    waiting = ok(world.post(joined, "nila"), 201)
    answer = ok(world.reply(live["id"], "mitu"), 201)
    mine = ok(world.reply(live["id"], "nila"), 201)
    ok(world.person("nila").post(f"/communities/{alone}/invitations", {"invitee_user_id": str(world.person("tomal").uid)}), 201)
    ok(world.person("nila").post(PATH, DELETE))

    mitu = world.person("mitu")
    shown = ok(mitu.get(f"/community-posts/{live['id']}"))
    assert shown["author"]["user_id"] is None and shown["author"]["display_name"] == "Deleted member" and shown["title"] == live["title"]
    replies = {r["id"]: r["author"] for r in ok(mitu.get(f"/community-posts/{live['id']}/replies"))["items"]}
    assert replies[mine["id"]]["user_id"] is None and replies[answer["id"]]["user_id"] == str(mitu.uid)
    refused(mitu.get(f"/community-posts/{waiting['id']}"), 404, "NOT_FOUND")
    assert world.task(waiting["id"]) is None
    assert world.member(slug, "rafi").role == "OWNER" and world.member(slug, "tomal").role == "MODERATOR", "the one who has served longest"
    assert world.community(slug).status == "ACTIVE" and world.community(alone).status == "ARCHIVED"
    assert ok(mitu.get(f"/communities/{alone}"))["status"] == "ARCHIVED"
    nila = world.db.scalars(text("SELECT DISTINCT status FROM community_memberships WHERE user_id = :u").bindparams(u=world.person("nila").uid)).all()
    assert nila == ["LEFT"]
    assert str(world.person("nila").uid) not in json.dumps(ok(mitu.get(f"/communities/{joined}/members")))
    assert world.db.scalar(text("SELECT status FROM community_invitations")) == "REVOKED"
    ok(world.report("POST", live["id"], "mitu"), 201)  # content without an author can still be reported and removed
    ok(world.staff_decide(world.moderator(), "POST", live["id"], "DELETE", ok(mitu.get(f"/community-posts/{live['id']}"))["version"], task_type="community_report"))


# ---------------------------------------------------------------- tours and ledgers


@pytest.mark.integration
def test_a_running_tour_blocks_and_an_upcoming_one_is_left(world: World) -> None:
    place = world.destination()
    owner, first, second, third = (world.person(n) for n in ("owner", "first", "second", "third"))
    tour = tours.create_and_publish(owner.browser, place, minimum=3, maximum=5)
    for person in (first, second, third):
        tours.join_and_approve(owner.browser, person.browser, tour["public_id"])
    assert ok(first.put(f"/tours/{tour['public_id']}/safety/me", {"contact": {"name": "Mina", "relationship": "Sister", "phone": "+8801711000000"}}))
    ok(first.post(f"/tours/{tour['public_id']}/checklist", {"title": "My inhaler"}), 201)  # their own list goes with them
    ok(owner.post(f"/tours/{tour['public_id']}/checklist", {"title": "First aid kit", "shared": True}), 201)  # the group's stays
    error = refused(owner.post(PATH, DELETE), 409, "ACCOUNT_DELETION_BLOCKED")
    assert error["details"]["blockers"] == [{"code": "TOUR_CREATOR", "tours": [{"public_id": tour["public_id"], "title": tour["title"]}]}]
    assert ok(owner.get(PATH))["blockers"] == error["details"]["blockers"]
    ok(first.post(PATH, DELETE))
    world.db.expire_all()
    row = world.db.scalar(select(TourMember).where(TourMember.user_id == first.uid))
    assert row is not None and row.state == "LEFT"
    assert world.db.scalar(text("SELECT count(*) FROM safety_profiles")) == 0
    assert world.db.scalars(text("SELECT title FROM trip_checklist_items")).all() == ["First aid kit"]
    said = world.db.scalars(select(ChatMessage.body).where(ChatMessage.sender_id.is_(None))).all()
    assert "Deleted member left the tour." in said and not any("First" in (body or "") for body in said)
    world.db.execute(text("UPDATE tours SET lifecycle = 'ONGOING'"))
    world.db.commit()
    assert [b["code"] for b in refused(second.post(PATH, DELETE), 409, "ACCOUNT_DELETION_BLOCKED")["details"]["blockers"]] == ["ONGOING_TOUR"]
    world.db.execute(text("UPDATE tours SET lifecycle = 'COMPLETED', completed_at = now()"))
    world.db.commit()
    ok(owner.post(PATH, DELETE))
    ledger = ok(second.get(f"/tours/{tour['public_id']}/budget"))
    people = ledger["summary"]["participants"]
    assert sorted(p["label"] for p in people).count("Former participant") == 2, people
    assert [p["role"] for p in people if p["active"]].count("OWNER") == 1, "somebody can still close the budget"
    # a later sync of the tour must not bring the deleted members back
    from app.ledgers import tour_link

    before = world.db.scalar(text("SELECT count(*) FROM ledger_participants"))
    world.db.expire_all()
    tour_link.sync_tour(world.db, world.db.scalars(select(Tour)).one())
    world.db.commit()
    assert world.db.scalar(text("SELECT count(*) FROM ledger_participants")) == before
    assert world.db.scalar(text("SELECT count(*) FROM ledger_participants WHERE role = 'OWNER' AND left_at IS NULL")) == 1


@pytest.mark.integration
def test_ledger_balances_do_not_change(world: World) -> None:
    group = ledgers.make_group("STANDALONE", world.template, world.db, world.auth)
    ledgers.add(group, "owner", "900")
    ledgers.add(group, "nila", "300")
    before = {p["id"]: p["confirmed_balance_paisa"] for p in group.summary("mitu")["participants"]}
    assert any(before.values())
    browser = group.browsers["owner"]
    answer = browser.post(cs.API + PATH, json=DELETE)
    assert answer.status_code == 200, answer.text
    after = group.summary("mitu")
    assert {p["id"]: p["confirmed_balance_paisa"] for p in after["participants"]} == before
    gone = next(p for p in after["participants"] if p["id"] == group.pid["owner"])
    assert gone["label"] == "Former participant" and gone["account_deleted"] and not gone["active"]
    assert [p["id"] for p in after["participants"] if p["role"] == "OWNER" and p["active"]] == [group.pid["nila"]], "the longest-standing member"


# ---------------------------------------------------------------- verification, appeals, sanctions


def _application(world: World, name: str, state: str) -> uuid.UUID:
    person, case_id = world.person(name), uuid.uuid4()
    world.db.add(
        VerificationCase(
            id=case_id, applicant_user_id=person.uid, state=state, legal_name_enc=b"name", dob_enc=b"dob", doc_number_enc=b"number", doc_type="NID", doc_last4="1234",
            doc_hash=uuid.uuid4().bytes * 2, birth_year=1995, gender_claimed="FEMALE", home_district="Dhaka", current_area="Mirpur",
        )
    )
    world.db.flush()
    world.db.add(VerificationEvidence(case_id=case_id, object_key=f"q/{case_id}", content_type="image/jpeg", status="uploaded", uploaded_by=person.uid, kind="DOC_FRONT", sealed_key=f"s/{case_id}"))
    world.db.commit()
    world.storage.objects[(QUARANTINE_BUCKET, f"q/{case_id}")] = world.storage.objects[(SEALED_BUCKET, f"s/{case_id}")] = b"id card"
    return case_id


@pytest.mark.integration
def test_identity_documents_go_but_a_restriction_does_not(world: World) -> None:
    cases = {name: _application(world, name, state) for name, state in (("nila", "approved"), ("mitu", "in_review"))}
    ends = datetime.now(UTC) + timedelta(days=20)
    for name, kind in (("nila", "posting_restriction"), ("mitu", "warning")):
        _fill(world, "sanctions", user_id=world.person(name).uid, kind=kind, scope="all", state="active", reason_code="harassment", ends_at=ends, created_by=world.moderator().uid)
    for name in cases:
        ok(world.person(name).post(PATH, DELETE))
    world.db.expire_all()
    for name, state in (("nila", "expired"), ("mitu", "withdrawn")):
        case = world.db.get_one(VerificationCase, cases[name])
        assert case.state == state and case.doc_hash is not None
        left = [f for f in ("legal_name_enc", "dob_enc", "doc_number_enc", "doc_last4", "birth_year", "gender_claimed", "home_district", "current_area") if getattr(case, f) is not None]
        assert left == []
    bans = world.db.scalars(select(VerificationBan)).all()
    assert [(b.doc_hash, b.until) for b in bans] == [(world.db.get_one(VerificationCase, cases["nila"]).doc_hash, ends)], "only for the restricted person, and no longer"
    assert _finish(world) == 2 and world.storage.objects == {}


@pytest.mark.integration
def test_open_appeals_end_with_the_account(world: World) -> None:
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila"), 201)
    ok(world.decide(slug, "owner", "POST", post["id"], "REJECT", 1))
    action = world.db.scalar(text("SELECT id FROM community_moderation_actions"))
    ok(world.person("nila").post("/appeals", {"target_type": "community_action", "target_id": str(action), "reason": "My name is Nila and I disagree."}), 201)
    ok(world.person("nila").post(PATH, DELETE))
    world.db.expire_all()
    appeal = world.db.scalars(select(Appeal)).one()
    assert appeal.state == "withdrawn" and appeal.reason == "[removed]"
    assert ok(world.moderator().get("/api/v1/admin/queue", task_type="appeal"))["items"] == []


# ---------------------------------------------------------------- all or nothing, and the rest outside


@pytest.mark.integration
def test_a_failure_halfway_changes_nothing(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.accounts import service

    slug = world.private("nila", "mitu")
    monkeypatch.setattr(service, "_private_rows", lambda *_: (_ for _ in ()).throw(RuntimeError("boom")))
    with pytest.raises(RuntimeError):
        world.person("nila").post(PATH, DELETE)
    world.db.expire_all()
    assert world.db.get_one(User, world.person("nila").uid).status == "active" and world.member(slug, "nila").role == "OWNER"
    assert world.db.scalar(select(func.count()).select_from(AccountDeletion)) == 0


@pytest.mark.integration
def test_the_sign_in_account_is_deleted_even_when_it_takes_several_tries(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    ok(world.person("nila").post(PATH, DELETE))
    assert ("account_deletion", jobs.finish_deletions) in scheduler.jobs()

    class Down(support.FakeGoTrue):
        error: Exception = GoTrueUnavailable("down")

        def admin_delete_user(self, user_id: str) -> None:
            raise self.error

    down = Down()
    monkeypatch.setattr(jobs, "get_gotrue", lambda: down)
    assert _finish(world) == 0
    record = _record(world, "nila")
    assert record.attempts == 1 and record.last_error and record.completed_at is None
    assert _finish(world) == 0 and _record(world, "nila").attempts == 1, "waits before the next try"
    down.error = GoTrueError(500, "unexpected_failure")
    assert _finish(world, timedelta(hours=1)) == 0 and _record(world, "nila").attempts == 2
    monkeypatch.setattr(jobs, "get_gotrue", lambda: world.auth)

    class NoStorage(photos.MediaStorage):
        def delete(self, keys: list[str], bucket: str = "") -> None:
            raise StorageUnavailable("down")

    world.db.execute(text("UPDATE account_deletions SET files = '[{\"bucket\": \"review-media\", \"key\": \"a\"}]'"))
    world.db.commit()
    monkeypatch.setattr(jobs, "get_storage", NoStorage)
    assert _finish(world, timedelta(hours=2)) == 0
    record = _record(world, "nila")
    assert record.auth_deleted_at is not None and record.completed_at is None and record.files
    monkeypatch.setattr(jobs, "get_storage", lambda: world.storage)
    assert _finish(world, timedelta(hours=9)) == 1
    record = _record(world, "nila")
    assert record.completed_at is not None and record.files == [] and record.last_error is None
    assert world.auth.calls.count("delete_user") == 1, "a finished step is not repeated"
    assert world.audits("account.deleted") == world.audits("account.deletion_finished") == 1


def test_the_auth_request(auth_env: None, monkeypatch: pytest.MonkeyPatch) -> None:
    """What is really sent to Supabase."""
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "supabase_service_role_key", "service-key")
    seen: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(404, json={"error_code": "user_not_found"}) if len(seen) == 2 else httpx.Response(200, json={})

    gotrue = GoTrueClient(transport=httpx.MockTransport(answer))
    gotrue.admin_delete_user("abc")
    assert (seen[0].method, str(seen[0].url), seen[0].headers["authorization"]) == ("DELETE", "http://auth.test/auth/v1/admin/users/abc", "Bearer service-key")
    with pytest.raises(GoTrueError) as error:
        gotrue.admin_delete_user("abc")
    assert error.value.status == 404


@pytest.mark.integration
def test_pressing_delete_twice(world: World) -> None:
    world.private("nila", "mitu")
    nila = world.person("nila")
    codes = cs.at_once(*[lambda: nila.browser.post(cs.API + PATH, json=DELETE).status_code] * 3)
    assert codes.count(200) == 1 and all(c in (200, 401, 403) for c in codes), codes
    assert world.audits("account.deleted") == 1


@pytest.mark.integration
def test_deleting_while_becoming_the_owner(world: World) -> None:
    """The community always ends with one owner, or archived: never with an owner who does not exist."""
    for i in range(4):
        boss, heir = world.person(f"boss{i}"), world.person(f"heir{i}")
        slug = world.private(f"boss{i}", f"heir{i}", name=f"Group {i}")
        codes = cs.at_once(
            lambda b=boss, h=heir, s=slug: b.post(f"/communities/{s}/owner-transfer", {"new_owner_user_id": str(h.uid), "expected_version": 1}).status_code,
            lambda h=heir: h.post(PATH, DELETE).status_code,
        )
        assert codes[1] == 200, codes
        owners = world.db.scalars(text("SELECT user_id FROM community_memberships m JOIN communities c ON c.id = m.community_id WHERE c.slug = :s AND role = 'OWNER' AND m.status = 'ACTIVE'").bindparams(s=slug)).all()
        assert owners == [boss.uid], (codes, owners)
        world.db.rollback()


# ---------------------------------------------------------------- migrations


def _alembic(url: str, *args: str) -> subprocess.CompletedProcess[str]:
    env = {**os.environ, "DATABASE_URL": url, "MIGRATION_DATABASE_URL": url, "APP_ENV": "test"}
    return subprocess.run([sys.executable, "-m", "alembic", *args], cwd=Path(__file__).resolve().parents[1], env=env, capture_output=True, text=True)  # noqa: S603


@pytest.mark.integration
def test_the_community_and_deletion_migrations_go_both_ways(postgres_session: Session) -> None:
    """Up, down and up again, with rows in the database; undoing a real deletion is refused."""
    base = postgres_session.get_bind().url  # type: ignore[union-attr]
    name = f"community_{uuid.uuid4().hex[:8]}"
    server = create_engine(base.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with server.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    url = base.set(database=name).render_as_string(hide_password=False)
    engine = create_engine(url)
    try:
        assert _alembic(url, "upgrade", "head").returncode == 0
        with engine.begin() as conn:
            uid = conn.scalar(text("INSERT INTO users (id, email, display_name, is_team_account, created_at) VALUES (gen_random_uuid(), 'a@example.com', 'A', false, now()) RETURNING id"))
            place = conn.scalar(text("INSERT INTO destinations (id, status, name_bn, name_en, created_at, updated_at) VALUES (gen_random_uuid(), 'PUBLISHED', 'ক', 'A', now(), now()) RETURNING id"))
            community = conn.scalar(
                text("INSERT INTO communities (id, kind, slug, name_en, created_by) VALUES (gen_random_uuid(), 'PRIVATE', 'p-abcdefghjkmn', 'Hikers', :u) RETURNING id"), {"u": uid}
            )
            conn.execute(text("INSERT INTO moderation_tasks (id, task_type, subject_id, created_at, updated_at) VALUES (gen_random_uuid(), 'community_content', :c, now(), now())"), {"c": community})
            assert place
        down = _alembic(url, "downgrade", "0027_settlement_void_answers")
        assert down.returncode == 0, down.stderr[-2000:]
        with engine.begin() as conn:
            assert conn.scalar(text("SELECT count(*) FROM users")) == 1 and conn.scalar(text("SELECT count(*) FROM moderation_tasks")) == 0
            assert conn.scalar(text("SELECT to_regclass('communities')")) is None
        assert _alembic(url, "upgrade", "head").returncode == 0
        check = _alembic(url, "check")
        assert check.returncode == 0, check.stdout + check.stderr[-2000:]
        with engine.begin() as conn:
            conn.execute(text("UPDATE users SET status = 'deleted'"))
        refused_down = _alembic(url, "downgrade", "0028_community")
        assert refused_down.returncode != 0 and "cannot be undone" in refused_down.stderr
    finally:
        engine.dispose()
        with server.connect() as conn:
            conn.execute(text(f'DROP DATABASE "{name}" WITH (FORCE)'))
        server.dispose()


# ---------------------------------------------------------------- after a backup restore


def _restore_script() -> Any:
    import importlib.util

    spec = importlib.util.spec_from_file_location("account_deletions", Path(__file__).resolve().parents[1] / "scripts" / "account_deletions.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.integration
def test_a_restore_cannot_bring_a_deleted_account_back(world: World, tmp_path: Path) -> None:
    script, sessions = _restore_script(), sessionmaker(bind=world.db.get_bind(), expire_on_commit=False)
    place, gone, back = world.destination(), world.person("gone"), world.person("back")
    sign_in = dict(world.auth.users["gone@example.com"])
    ok(gone.post(PATH, DELETE))
    assert _finish(world) == 1 and "gone@example.com" not in world.auth.users

    saved = tmp_path / "deletions.json"
    world.db.rollback()
    with sessions() as session:
        assert script.export(session, saved) == 1
    exported = json.loads(saved.read_text(encoding="utf-8"))["deletions"]
    assert [set(item) for item in exported] == [{"user_id", "deleted_at"}], "ids and times only"

    # The restored copy is older: "back" deleted the account after the restore point, after giving up a staff role and
    # the tour they led, so in the copy all of that is there again. The restore also brought back the sign-in of "gone".
    slug = world.private("back", name="Back again")
    post = world.published(slug, "back")
    tour = tours.create_and_publish(back.browser, place)
    world.db.add(UserRole(user_id=back.uid, role="moderator"))
    world.db.commit()
    world.auth.users["gone@example.com"] = sign_in
    never = uuid.uuid4()  # an account made after the restore point: nothing of it is in the copy
    when = datetime(2026, 12, 19, 9, 30, tzinfo=UTC)
    plan = [(back.uid, when), (gone.uid, datetime.fromisoformat(exported[0]["deleted_at"])), (never, when)]

    world.db.rollback()
    assert script.reapply(sessions, plan, commit=False) == {"erased": 1, "requeued": 1, "recorded": 1}
    world.db.expire_all()
    assert world.db.get_one(User, back.uid).status == "active", "a dry run changes nothing"
    assert world.db.scalar(select(Tour.lifecycle).where(Tour.public_id == tour["public_id"])) == "RECRUITING"

    assert script.reapply(sessions, plan, commit=True) == {"erased": 1, "requeued": 1, "recorded": 1}
    world.db.expire_all()
    person = world.db.get_one(User, back.uid)
    assert (person.status, person.display_name) == ("deleted", "Deleted member") and person.email.endswith("@deleted.invalid")
    assert world.db.scalar(text("SELECT author_user_id FROM community_posts WHERE id = :p"), {"p": post["id"]}) is None
    assert world.db.scalar(text("SELECT count(*) FROM user_roles WHERE user_id = :u AND revoked_at IS NULL"), {"u": back.uid}) == 0
    cancelled = world.db.scalars(select(Tour).where(Tour.public_id == tour["public_id"])).one()
    assert (cancelled.lifecycle, cancelled.cancelled_by, cancelled.cancelled_reason) == ("CANCELLED", "SYSTEM", "ACCOUNT_DELETED")
    assert world.db.get_one(AccountDeletion, back.uid).deleted_at == when, "the deletion keeps its real date"
    assert world.db.get_one(AccountDeletion, never).completed_at is None
    assert world.audits("account.deletion_reapplied") == 3
    refused(back.get("/communities"), 403, "ACCOUNT_DISABLED")

    assert _finish(world) == 3, "every sign-in account is deleted again"
    assert {"gone@example.com", "back@example.com"}.isdisjoint(world.auth.users)
    world.db.rollback()
    assert script.reapply(sessions, plan, commit=True) == {"requeued": 2, "recorded": 1}, "running it twice is safe"


def test_the_restore_script_refuses_mistakes(tmp_path: Path) -> None:
    script = _restore_script()
    other = tmp_path / "other.json"
    other.write_text(json.dumps({"format": "something-else", "deletions": []}), encoding="utf-8")
    with pytest.raises(SystemExit, match="not an export"):
        script.read(other)
    naive = tmp_path / "naive.json"
    naive.write_text(json.dumps({"format": script.FORMAT, "deletions": [{"user_id": str(uuid.uuid4()), "deleted_at": "2026-12-19T09:30:00"}]}), encoding="utf-8")
    with pytest.raises(SystemExit, match="time zone"):
        script.read(naive)
    with pytest.raises(SystemExit, match="exists"):
        script.main(["export", str(other)])
