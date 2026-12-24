"""Community phases 3 and 4: decisions, queues, staff work, appeals and promotions
(Docs/Backend/Community-Backend.md 5.4, 5.5, 7.5, 7.6, 7.10, 7.11)."""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from typing import Any

import community_support as cs
import pytest
import test_auth as support
from community_support import ADMIN, World, later, ok, refused
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import reasons
from app.community import moderation
from app.community import schemas as S
from app.community.models import CommunityModerationAction, CommunityReport
from app.config import get_settings
from app.models import Appeal, AuditEvent, ModerationTask
from app.tours.policy import dhaka_today

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001


@pytest.fixture()
def world(auth_env: None, postgres_session: Session, fake: support.FakeGoTrue, redis_fake: Any, monkeypatch: pytest.MonkeyPatch) -> World:
    return cs.make_world(postgres_session, fake, redis_fake, monkeypatch)


STATES = ("PENDING", "PUBLISHED", "HIDDEN", "REJECTED", "WITHDRAWN", "DELETED")
DECISIONS = ("PUBLISH", "REJECT", "HIDE", "RESTORE", "DELETE")


def test_the_transition_table() -> None:
    """Community-Backend 7.5, cell by cell; everything else is refused."""
    allowed = {
        ("PENDING", "PUBLISH"): "PUBLISHED", ("PENDING", "REJECT"): "REJECTED", ("PUBLISHED", "HIDE"): "HIDDEN",
        ("PUBLISHED", "DELETE"): "DELETED", ("HIDDEN", "RESTORE"): "PUBLISHED", ("HIDDEN", "DELETE"): "DELETED",
    }
    assert allowed == moderation.TRANSITIONS
    for state in STATES:
        assert set(moderation.allowed_decisions(state, reported=False, staff=True)) == {d for d in DECISIONS if (state, d) in allowed}
    assert "RESTORE" in moderation.allowed_decisions("PUBLISHED", reported=True, staff=False), "keep it and dismiss the report"
    assert moderation.allowed_decisions("DELETED", reported=True, staff=False) == []
    assert moderation.allowed_decisions("DELETED", reported=True, staff=True) == ["DELETE"]


def test_every_decision_has_strict_bilingual_reasons() -> None:
    names = set(S.DecisionIn.model_json_schema()["properties"]["decision"]["enum"]) | {"APPROVE_JOIN", "REJECT_JOIN", "ARCHIVE"}
    assert names == set(moderation.GROUP)
    for decision, group in moderation.GROUP.items():
        strict, options = reasons.GROUPS[group]
        assert strict and options and all(r.bn and r.en for r in options), decision


# ---------------------------------------------------------------- community decisions


@pytest.mark.integration
def test_a_decision_writes_state_action_audit_and_notice_together(world: World) -> None:
    """AC 10."""
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila"), 201)
    code = cs.FIRST_REASON["REJECT"]
    item = ok(world.decide(slug, "owner", "POST", post["id"], "REJECT", 1, note="Please post in the food group."))
    assert item["content"]["status"] == "REJECTED" and item["reason"] is None and item["version"] == 2 and item["decisions"] == []
    action = world.db.scalar(select(CommunityModerationAction))
    assert action is not None
    assert (action.decision, action.previous_state, action.new_state, action.actor_authority, action.reason_code) == ("REJECT", "PENDING", "REJECTED", "COMMUNITY_ROLE", code)
    audit = world.db.scalar(select(AuditEvent).where(AuditEvent.action == "community.decision"))
    assert audit is not None and str(action.id) in str(vars(audit))
    assert world.events("community.content_decided") == [{"user_id": str(world.person("nila").uid), "post_id": post["id"], "outcome": "REJECTED", "reason_bn": "স্প্যাম", "reason_en": "Spam"}], "the reason in words, never the title (#208)"
    mine = ok(world.person("nila").get(f"/communities/{slug}/my-posts"))["items"][0]["decision"]
    assert mine["decision"] == "REJECT" and mine["reason_code"] == code and mine["appeal_until"]
    refused(world.person("owner").get(f"/community-posts/{post['id']}"), 404, "NOT_FOUND")


@pytest.mark.integration
def test_bad_decisions_change_nothing(world: World) -> None:
    """AC 4: a moderator's power ends at the edge of their community."""
    slug, other = world.private("owner", "nila"), world.private("rafi", "mitu", name="Other group")
    post, theirs = ok(world.post(slug, "nila"), 201), ok(world.post(other, "mitu"), 201)
    refused(world.decide(slug, "owner", "POST", theirs["id"], "PUBLISH", 1), 404, "NOT_FOUND")
    refused(world.decide(other, "owner", "POST", theirs["id"], "PUBLISH", 1), 404, "NOT_FOUND")
    refused(world.decide(slug, "owner", "REPLY", post["id"], "DELETE", 1), 404, "NOT_FOUND")
    refused(world.decide(slug, "nila", "POST", post["id"], "PUBLISH", 1), 403, "FORBIDDEN")
    refused(world.decide(slug, "owner", "POST", post["id"], "PUBLISH", 1, reason_code="made-up"), 422, "VALIDATION_FAILED", "reason_code")
    refused(world.decide(slug, "owner", "POST", post["id"], "HIDE", 1), 409, "INVALID_TRANSITION")
    refused(world.decide(slug, "owner", "POST", post["id"], "MUTE", 1), 422, "VALIDATION_FAILED", "decision")
    refused(world.decide(slug, "owner", "POST", post["id"], "PUBLISH", 1, report_id=str(uuid.uuid4())), 422, "VALIDATION_FAILED", "report_id")
    own = ok(world.post(slug, "owner"), 201)
    refused(world.decide(slug, "owner", "POST", own["id"], "PUBLISH", 1), 403, "SELF_MODERATION_FORBIDDEN")
    assert world.db.scalar(select(func.count()).select_from(CommunityModerationAction)) == 0
    assert world.task(post["id"]) is not None


@pytest.mark.integration
def test_the_queue(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    waiting = ok(world.post(slug, "nila", body="Call the driver on 01712345678 to book."), 201)
    live = world.published(slug, "nila")
    reply = ok(world.reply(live["id"], "mitu"), 201)
    ok(world.report("REPLY", reply["id"], "nila", "spam"), 201)
    hidden = world.published(slug, "nila")
    ok(world.report("POST", hidden["id"], "mitu", "harassment"), 201)
    owner = world.person("owner")
    queue = ok(owner.get(f"/communities/{slug}/moderation/queue"))
    assert [(i["id"], i["reason"]) for i in queue["items"]] == [(waiting["id"], "PRE_MODERATION"), (reply["id"], "REPORTED"), (hidden["id"], "AUTO_HIDDEN")]
    assert queue["items"][0]["flags"] == ["PHONE_NUMBER"] and set(queue["items"][0]["decisions"]) == {"PUBLISH", "REJECT"}
    assert set(queue["items"][1]["decisions"]) == {"HIDE", "DELETE", "RESTORE"}
    assert {"publish", "mute", "reject_join"} <= set(queue["reason_codes"]) and set(queue["reason_codes"]["hide"][0]) == {"code", "bn", "en"}
    assert ok(owner.get(f"/communities/{slug}"))["pending_counts"] == {"queue": 3, "join_requests": 0}
    assert [i["id"] for i in ok(owner.get(f"/communities/{slug}/moderation/queue", reason="AUTO_HIDDEN"))["items"]] == [hidden["id"]]
    first = ok(owner.get(f"/communities/{slug}/moderation/queue", limit=1))
    assert ok(owner.get(f"/communities/{slug}/moderation/queue", limit=1, after=first["next_cursor"]))["items"][0]["id"] == reply["id"]
    refused(world.person("nila").get(f"/communities/{slug}/moderation/queue"), 403, "FORBIDDEN")
    assert ok(world.person("nila").get(f"/communities/{slug}"))["pending_counts"] is None


@pytest.mark.integration
def test_an_ordinary_report_can_be_dismissed_or_upheld(world: World) -> None:
    """Correction 18: without 'keep', a report on content that stays up could never be closed."""
    slug = world.private("owner", "nila", "mitu")
    kept, gone = world.published(slug, "nila"), world.published(slug, "nila")
    for post in (kept, gone):
        ok(world.report("POST", post["id"], "mitu"), 201)
    refused(world.decide(slug, "owner", "POST", world.published(slug, "nila")["id"], "RESTORE", 1), 409, "INVALID_TRANSITION")
    stays = ok(world.decide(slug, "owner", "POST", kept["id"], "RESTORE", 1))
    assert stays["content"]["status"] == "PUBLISHED" and stays["reports"] == []
    ok(world.decide(slug, "owner", "POST", gone["id"], "DELETE", 1))
    world.db.expire_all()
    states = {r.post_id: r.status for r in world.db.scalars(select(CommunityReport))}
    assert states == {uuid.UUID(kept["id"]): "DISMISSED", uuid.UUID(gone["id"]): "ACTIONED"}
    assert world.task(kept["id"], "community_report") is None and world.task(gone["id"], "community_report") is None
    assert [e["outcome"] for e in world.events("community.content_decided")] == ["DELETED"], "nobody is told about a dismissed report"


@pytest.mark.integration
def test_staff_still_review_what_the_owner_dismissed(world: World) -> None:
    """Corrections 7 (owner decision 2) and 9."""
    slug = world.private("owner", "nila", "mitu")
    post = world.published(slug, "nila")
    ok(world.report("POST", post["id"], "mitu", "harassment"), 201)
    back = ok(world.decide(slug, "owner", "POST", post["id"], "RESTORE", 2))
    assert back["content"]["status"] == "PUBLISHED" and back["reports"] == []
    assert ok(world.person("owner").get(f"/communities/{slug}/moderation/queue"))["items"] == [], "done for the community"
    item = ok(world.moderator().get(f"{ADMIN}/queue"))["items"][0]
    assert item["id"] == post["id"] and item["reports"][0]["reporter"]["display_name"] == "Mitu" and item["reports"][0]["community_decided_at"]
    ok(world.staff_decide(world.moderator(), "POST", post["id"], "HIDE", 3, task_type="community_report"))
    report = world.db.scalar(select(CommunityReport).execution_options(populate_existing=True))
    assert report is not None and report.status == "ACTIONED" and world.task(post["id"], "community_report") is None
    refused(world.decide(slug, "owner", "POST", post["id"], "RESTORE", 4), 403, "FORBIDDEN")
    ok(world.decide(slug, "owner", "POST", post["id"], "DELETE", 4))


@pytest.mark.integration
def test_restored_content_is_not_hidden_again_by_a_report(world: World) -> None:
    """Correction 8 (owner decision 3)."""
    slug = world.private("owner", "nila", "mitu", "rafi")
    post = world.published(slug, "nila")
    ok(world.report("POST", post["id"], "mitu", "privacy"), 201)
    ok(world.staff_decide(world.moderator(), "POST", post["id"], "RESTORE", 2, task_type="community_report"))
    ok(world.report("POST", post["id"], "rafi", "privacy"), 201)
    assert ok(world.person("mitu").get(f"/community-posts/{post['id']}"))["status"] == "PUBLISHED"
    task = world.task(post["id"], "community_report")
    assert task is not None and task.priority == 2, "but staff look at it soon"


# ---------------------------------------------------------------- members


@pytest.mark.integration
def test_muting_and_removing(world: World) -> None:
    slug = world.private("owner", "nila", "mitu", "rafi")
    for name in ("mitu", "rafi"):
        world.add(slug, name, role="MODERATOR")
    nila, owner, rafi = world.person("nila"), world.person("owner"), world.person("rafi")
    for until in (None, later(days=91), later(days=-1)):
        refused(world.decide(slug, "mitu", "MEMBERSHIP", nila.uid, "MUTE", 1, muted_until=until), 422, "VALIDATION_FAILED", "muted_until")
    muted = ok(world.decide(slug, "mitu", "MEMBERSHIP", nila.uid, "MUTE", 1, muted_until=later(days=3)))
    assert muted["content"]["status"] == "MUTED" and muted["version"] == 2
    refused(world.post(slug, "nila"), 403, "COMMUNITY_MUTED")
    ok(world.decide(slug, "mitu", "MEMBERSHIP", nila.uid, "UNMUTE", 2))
    refused(world.decide(slug, "mitu", "MEMBERSHIP", nila.uid, "UNMUTE", 3), 409, "INVALID_TRANSITION")
    refused(world.decide(slug, "mitu", "MEMBERSHIP", nila.uid, "REMOVE_MEMBER", 1), 409, "EDIT_CONFLICT")
    version = world.member(slug, "rafi").version
    refused(world.decide(slug, "mitu", "MEMBERSHIP", rafi.uid, "MUTE", version, muted_until=later(days=1)), 403, "FORBIDDEN")
    refused(world.decide(slug, "mitu", "MEMBERSHIP", owner.uid, "REMOVE_MEMBER", 1), 403, "FORBIDDEN")
    refused(world.decide(slug, "owner", "MEMBERSHIP", owner.uid, "REMOVE_MEMBER", 1), 403, "SELF_MODERATION_FORBIDDEN")
    refused(world.decide(slug, "owner", "MEMBERSHIP", uuid.uuid4(), "REMOVE_MEMBER", 1), 404, "NOT_FOUND")
    ok(world.decide(slug, "owner", "MEMBERSHIP", rafi.uid, "REMOVE_MEMBER", version))
    assert world.events("community.removed") == [{"user_id": str(rafi.uid)}]
    for path in (f"/communities/{slug}", f"/communities/{slug}/moderation/queue"):
        refused(rafi.get(path), 404, "NOT_FOUND")


@pytest.mark.integration
def test_a_muted_moderator_loses_the_tools(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    world.add(slug, "mitu", role="MODERATOR")
    post = ok(world.post(slug, "nila"), 201)
    ok(world.decide(slug, "owner", "MEMBERSHIP", world.person("mitu").uid, "MUTE", world.member(slug, "mitu").version, muted_until=later(days=1)))
    refused(world.decide(slug, "mitu", "POST", post["id"], "PUBLISH", 1), 403, "FORBIDDEN")
    refused(world.person("mitu").get(f"/communities/{slug}/moderation/queue"), 403, "FORBIDDEN")


# ---------------------------------------------------------------- staff


@pytest.mark.integration
def test_staff_work_from_their_own_queue_with_a_lease(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    quiet, urgent = ok(world.post(slug, "nila"), 201), world.published(slug, "nila")
    ok(world.report("POST", urgent["id"], "mitu", "harassment"), 201)
    staff = world.moderator()
    refused(staff.get(f"/communities/{slug}"), 404, "NOT_FOUND")  # a staff role opens nothing on member routes
    assert world.person("nila").get(f"{ADMIN}/queue").status_code == 404
    queue = ok(staff.get(f"{ADMIN}/queue"))["items"]
    assert [(i["id"], i["task"]["priority"]) for i in queue] == [(urgent["id"], 2), (quiet["id"], 1)]
    assert [i["id"] for i in ok(staff.get(f"{ADMIN}/queue", reason="AUTO_HIDDEN"))["items"]] == [urgent["id"]]
    assert [i["id"] for i in ok(staff.get(f"{ADMIN}/queue", reason="PRE_MODERATION"))["items"]] == [quiet["id"]]
    assert ok(staff.get(f"{ADMIN}/queue", reason="REPORTED"))["items"] == []
    page = ok(staff.get(f"{ADMIN}/queue", limit=1))
    assert ok(staff.get(f"{ADMIN}/queue", limit=1, after=page["next_cursor"]))["items"][0]["id"] == quiet["id"]
    path, body = f"{ADMIN}/POST/{quiet['id']}/decisions", {"decision": "PUBLISH", "reason_code": cs.FIRST_REASON["PUBLISH"], "expected_version": 1}
    refused(staff.post(path, body), 422, "VALIDATION_FAILED", "task_id")
    other = world.task(urgent["id"], "community_report")
    assert other is not None
    lease = ok(staff.post(f"/api/v1/admin/tasks/{other.id}/claim"))["lease_token"]
    assert staff.post(path, body | {"task_id": str(other.id), "lease_token": lease}).status_code >= 400, "the lease of another task"
    mine = next(i for i in ok(staff.get(f"{ADMIN}/queue"))["items"] if i["id"] == urgent["id"])["task"]
    assert mine["claimed_by_me"] is True and mine["lease_token"] == lease
    theirs = next(i for i in ok(world.moderator("second").get(f"{ADMIN}/queue"))["items"] if i["id"] == urgent["id"])["task"]
    assert theirs["claimed_by_me"] is False and theirs["lease_active"] is True and theirs["lease_token"] is None
    done = ok(world.staff_decide(staff, "POST", quiet["id"], "PUBLISH", 1))
    assert done["content"]["status"] == "PUBLISHED" and world.task(quiet["id"]) is None
    assert world.db.scalar(select(CommunityModerationAction.actor_authority)) == "PLATFORM_ROLE"
    general = ok(staff.get("/api/v1/admin/queue", task_type="community_report"))
    assert [i["task_type"] for i in general["items"]] == ["community_report"], "also in the general staff queue"


@pytest.mark.integration
def test_staff_can_close_a_report_on_content_that_is_already_gone(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    post = world.published(slug, "nila")
    ok(world.report("POST", post["id"], "mitu", "other"), 201)
    ok(world.person("nila").post(f"/community-posts/{post['id']}/withdraw", {"expected_version": 1}))
    assert world.task(post["id"], "community_report") is not None, "withdrawing does not escape a report"
    done = ok(world.staff_decide(world.moderator(), "POST", post["id"], "DELETE", 2, task_type="community_report"))
    assert done["content"]["status"] == "WITHDRAWN" and world.task(post["id"], "community_report") is None


@pytest.mark.integration
def test_staff_decide_on_members_and_communities(world: World) -> None:
    slug = world.private("owner", "nila")
    community, nila, staff, root = world.community(slug), world.person("nila"), world.moderator(), world.superadmin()
    body: dict[str, Any] = {"decision": "REMOVE_MEMBER", "reason_code": "harassment", "expected_version": 1}
    refused(staff.post(f"{ADMIN}/MEMBERSHIP/{nila.uid}/decisions", body), 422, "VALIDATION_FAILED", "community_id")
    ok(staff.post(f"{ADMIN}/MEMBERSHIP/{nila.uid}/decisions", body | {"community_id": str(community.id)}))
    assert world.member(slug, "nila").status == "REMOVED"
    archive = {"decision": "ARCHIVE", "reason_code": "policy-violation", "expected_version": 1, "note": "Repeated harassment."}
    assert staff.post(f"{ADMIN}/COMMUNITY/{community.id}/decisions", archive).status_code == 403
    assert ok(root.post(f"{ADMIN}/COMMUNITY/{community.id}/decisions", archive))["status"] == "ARCHIVED"
    last = world.db.scalar(select(CommunityModerationAction).where(CommunityModerationAction.decision == "ARCHIVE"))
    assert last is not None and last.note == "Repeated harassment." and last.actor_authority == "PLATFORM_ROLE"


# ---------------------------------------------------------------- at the same moment


@pytest.mark.integration
def test_two_decisions_on_one_version(world: World) -> None:
    slug = world.private("owner", "nila", "mitu")
    world.add(slug, "mitu", role="MODERATOR")
    for _ in range(3):
        post = ok(world.post(slug, "nila"), 201)
        world.trust(slug, "nila", 0)
        codes = cs.at_once(
            lambda p=post: world.decide(slug, "owner", "POST", p["id"], "PUBLISH", 1).status_code,
            lambda p=post: world.decide(slug, "mitu", "POST", p["id"], "REJECT", 1).status_code,
        )
        assert sorted(codes) == [200, 409], codes
    assert world.db.scalar(select(func.count()).select_from(CommunityModerationAction)) == 3


@pytest.mark.integration
def test_staff_and_a_community_moderator_at_once(world: World) -> None:
    """Correction 3: both lock the content before the task, so neither can wait for the other in a circle."""
    slug, staff = world.private("owner", "nila"), world.moderator()
    for _ in range(4):
        world.trust(slug, "nila", 0)
        post = ok(world.post(slug, "nila"), 201)
        task = world.task(post["id"])
        assert task is not None
        lease = ok(staff.post(f"/api/v1/admin/tasks/{task.id}/claim"))["lease_token"]
        world.db.rollback()
        body = {"decision": "REJECT", "reason_code": cs.FIRST_REASON["REJECT"], "expected_version": 1, "task_id": str(task.id), "lease_token": lease}
        codes = cs.at_once(
            lambda p=post, b=body: staff.post(f"{ADMIN}/POST/{p['id']}/decisions", b).status_code,
            lambda p=post: world.decide(slug, "owner", "POST", p["id"], "PUBLISH", 1).status_code,
        )
        assert codes.count(200) == 1 and all(c in (200, 404, 409, 422) for c in codes), codes
        assert world.task(post["id"]) is None


@pytest.mark.integration
def test_the_last_seat_goes_to_one_person(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    slug = world.private()
    owner = world.person("owner")
    token = ok(owner.post(f"/communities/{slug}/share-link"), 201)["share_token"]
    ids = [ok(world.person(n).post(f"/communities/{slug}/join-requests", {"share_token": token}), 201)["id"] for n in ("nila", "mitu", "rafi")]
    monkeypatch.setattr(get_settings(), "community_private_members_max", 2)
    body = {"decision": "APPROVE_JOIN", "reason_code": "known-member"}
    codes = cs.at_once(*[lambda i=i: owner.post(f"/community-join-requests/{i}/decisions", body).status_code for i in ids])
    assert sorted(codes) == [200, 409, 409], codes


@pytest.mark.integration
def test_parallel_creates_and_transfers_respect_the_limit(world: World) -> None:
    """Correction 11."""
    owner = world.person("owner")
    codes = cs.at_once(*[lambda i=i: owner.post("/communities", {"name_en": f"Group {i}"}).status_code for i in range(5)])
    assert sorted(codes) == [201, 201, 201, 409, 409], codes
    for i in range(2):
        world.private("heir", name=f"Heir {i}")
    slugs = [c["slug"] for c in ok(owner.get("/communities", mine=True))["items"]][:2]
    for slug in slugs:
        world.add(slug, "heir")
    heir = str(world.person("heir").uid)
    world.db.rollback()
    codes = cs.at_once(*[lambda s=s: owner.post(f"/communities/{s}/owner-transfer", {"new_owner_user_id": heir, "expected_version": 1}).status_code for s in slugs])
    assert sorted(codes) == [200, 409], codes


@pytest.mark.integration
def test_transfer_against_leaving(world: World) -> None:
    count = "SELECT count(*) FROM community_memberships m JOIN communities c ON c.id = m.community_id WHERE c.slug = :s AND m.role = 'OWNER' AND m.status = 'ACTIVE'"
    nila = world.person("nila")
    for i in range(3):
        boss, slug = world.person(f"boss{i}"), world.private(f"boss{i}", "nila", name=f"Group {i}")
        codes = cs.at_once(
            lambda s=slug, b=boss: b.post(f"/communities/{s}/owner-transfer", {"new_owner_user_id": str(nila.uid), "expected_version": 1}).status_code,
            lambda s=slug: nila.post(f"/communities/{s}/membership/leave").status_code,
        )
        assert codes.count(200) == 1, codes
        assert world.db.scalar(text(count), {"s": slug}) == 1, "always exactly one owner"


@pytest.mark.integration
def test_the_same_report_twice_at_once(world: World) -> None:
    slug = world.private("owner", "nila")
    post = world.published(slug, "nila")
    codes = cs.at_once(*[lambda: world.report("POST", post["id"], "owner", "harassment").status_code] * 4)
    assert sorted(codes) == [201, 409, 409, 409], codes
    assert world.db.scalar(select(func.count()).select_from(ModerationTask).where(ModerationTask.task_type == "community_report")) == 1


# ---------------------------------------------------------------- appeals


def _newest_action(world: World, post_id: str) -> CommunityModerationAction:
    action = world.db.scalar(
        select(CommunityModerationAction).where(CommunityModerationAction.post_id == uuid.UUID(post_id)).order_by(CommunityModerationAction.created_at.desc()).limit(1)
    )
    assert action is not None
    return action


def _appeal(world: World, who: str, action_id: uuid.UUID) -> Any:
    return world.person(who).post("/appeals", {"target_type": "community_action", "target_id": str(action_id), "reason": "This tip is correct and polite."})


def _judge(world: World, staff: cs.Person, outcome: str) -> Any:
    queued = ok(staff.get("/api/v1/admin/queue", task_type="appeal"))["items"][0]
    lease = ok(staff.post(f"/api/v1/admin/tasks/{queued['id']}/claim"))["lease_token"]
    appeal = world.db.scalar(select(Appeal).where(Appeal.state.in_(("received", "in_review"))).execution_options(populate_existing=True))
    assert appeal is not None
    return staff.post(
        f"/api/v1/admin/appeals/{appeal.id}/decision",
        {"task_id": queued["id"], "lease_token": lease, "expected_version": appeal.version, "outcome": outcome, "note": "Looked at it again."},
    )


@pytest.mark.integration
@pytest.mark.parametrize("decision", ["REJECT", "HIDE", "DELETE"])
def test_an_overturned_appeal_brings_the_post_back(world: World, decision: str) -> None:
    """CD-3 and correction 5: the one appeal flow, judged by staff."""
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila"), 201) if decision == "REJECT" else world.published(slug, "nila")
    ok(world.decide(slug, "owner", "POST", post["id"], decision, 1))
    nila, action = world.person("nila"), _newest_action(world, post["id"])
    assert [(a["target_type"], a["target_id"], a["open"]) for a in ok(nila.get("/appeals/mine"))["appealable"]] == [("community_action", str(action.id), True)]
    refused(_appeal(world, "owner", action.id), 404, "NOT_FOUND")  # only the author
    ok(_appeal(world, "nila", action.id), 201)
    refused(_appeal(world, "nila", action.id), 409, "DUPLICATE_APPEAL")
    assert ok(nila.get("/appeals/mine"))["appeals"][0]["target_type"] == "community_action"
    staff = world.moderator()
    item = ok(staff.get("/api/v1/admin/queue", task_type="appeal"))["items"][0]
    assert post["title"] in str(item), "the judge can read what the appeal is about"
    ok(_judge(world, staff, "overturned"))
    assert ok(world.person("owner").get(f"/community-posts/{post['id']}"))["status"] == "PUBLISHED"
    last = _newest_action(world, post["id"])
    assert last.reason_code == "appeal-overturned" and last.actor_authority == "PLATFORM_ROLE"


@pytest.mark.integration
def test_an_upheld_appeal_changes_nothing_and_staff_do_not_judge_themselves(world: World) -> None:
    slug = world.private("owner", "nila")
    post = ok(world.post(slug, "nila"), 201)
    staff = world.moderator()
    ok(world.staff_decide(staff, "POST", post["id"], "REJECT", 1))
    ok(_appeal(world, "nila", _newest_action(world, post["id"]).id), 201)
    assert _judge(world, staff, "overturned").json()["error"]["code"] == "APPEAL_REVIEWER_NOT_INDEPENDENT"
    world.db.execute(text("UPDATE moderation_tasks SET claimed_by = NULL, lease_token = NULL, lease_expires_at = NULL"))
    world.db.commit()
    ok(_judge(world, world.moderator("second"), "upheld"))
    assert ok(world.person("nila").get(f"/community-posts/{post['id']}"))["status"] == "REJECTED"


@pytest.mark.integration
def test_an_appeal_needs_a_standing_recent_decision(world: World) -> None:
    slug = world.private("owner", "nila")
    post, old = world.published(slug, "nila"), world.published(slug, "nila")
    ok(world.decide(slug, "owner", "POST", post["id"], "HIDE", 1))
    hide = _newest_action(world, post["id"])
    ok(world.decide(slug, "owner", "POST", post["id"], "RESTORE", 2))
    assert _appeal(world, "nila", hide.id).status_code in (409, 422)
    assert ok(world.person("nila").get("/appeals/mine"))["appealable"] == []
    ok(world.decide(slug, "owner", "POST", old["id"], "DELETE", 1))
    world.db.execute(text("ALTER TABLE community_moderation_actions DISABLE TRIGGER USER"))
    world.db.execute(text("UPDATE community_moderation_actions SET created_at = created_at - interval '32 days' WHERE decision = 'DELETE'"))
    world.db.execute(text("ALTER TABLE community_moderation_actions ENABLE TRIGGER USER"))
    world.db.commit()
    assert _appeal(world, "nila", _newest_action(world, old["id"]).id).json()["error"]["code"] == "APPEAL_WINDOW_CLOSED"


# ---------------------------------------------------------------- promotions


def _advisory(world: World, destination_id: uuid.UUID, post_id: str) -> str:
    """Made with the existing advisory tool, marked with where it came from (D-08)."""
    made = world.moderator().post(
        "/api/v1/admin/advisories",
        {
            "destination_id": str(destination_id), "severity": "CAUTION", "title_bn": "সেতু বন্ধ", "title_en": "Bridge closed", "text_bn": "সেতু এখন বন্ধ আছে।",
            "text_en": "The bridge is closed now.", "effective_on": date.today().isoformat(), "valid_until": (date.today() + timedelta(days=7)).isoformat(),
            "source_type": "COMMUNITY_REPORT", "source_ref": f"community:{post_id}", "publisher": "Abhijatri", "verified_on": date.today().isoformat(),
            "licence": "internal", "researcher": "Staff",
        },
    )
    return str(ok(made, 201)["id"])


@pytest.mark.integration
def test_a_promotion_never_writes_an_advisory_or_a_price(world: World) -> None:
    """AC 8."""
    slug, staff, place = world.private("owner", "nila"), world.moderator(), world.destination()
    seen = {"kind": "FIELD_REPORT", "observed_on": dhaka_today().isoformat()}
    road, price, tip = world.published(slug, "nila", report_subject="ROAD", **seen), world.published(slug, "nila", report_subject="PRICE", **seen), world.published(slug, "nila")
    made = ok(staff.post(f"{ADMIN}/posts/{road['id']}/promotions", {"target": "ADVISORY_CANDIDATE", "note": "Bridge closed"}), 201)
    assert made["status"] == "OPEN" and made["result_ref"] is None
    refused(staff.post(f"{ADMIN}/posts/{road['id']}/promotions", {"target": "ADVISORY_CANDIDATE"}), 409, "INVALID_TRANSITION")
    refused(staff.post(f"{ADMIN}/posts/{road['id']}/promotions", {"target": "PRICE_CANDIDATE"}), 422, "VALIDATION_FAILED", "target")
    refused(staff.post(f"{ADMIN}/posts/{tip['id']}/promotions", {"target": "ADVISORY_CANDIDATE"}), 409, "INVALID_TRANSITION")
    refused(staff.post(f"{ADMIN}/posts/{uuid.uuid4()}/promotions", {"target": "ADVISORY_CANDIDATE"}), 404, "NOT_FOUND")
    second = ok(staff.post(f"{ADMIN}/posts/{price['id']}/promotions", {"target": "PRICE_CANDIDATE"}), 201)
    for table in ("destination_advisories", "planner_price_records"):
        assert world.db.scalar(text(f"SELECT count(*) FROM {table}")) == 0
    path = f"{ADMIN}/promotions/{made['id']}/decisions"
    for bad in (None, "destination_advisories:abc", f"destination_advisories:{uuid.uuid4()}", f"planner_price_records:{uuid.uuid4()}"):
        refused(staff.post(path, {"decision": "ACCEPTED", "result_ref": bad}), 422, "VALIDATION_FAILED", "result_ref")
    advisory = _advisory(world, place.id, road["id"])
    refused(staff.post(f"{ADMIN}/promotions/{second['id']}/decisions", {"decision": "ACCEPTED", "result_ref": f"destination_advisories:{advisory}"}), 422, "VALIDATION_FAILED", "result_ref")
    done = ok(staff.post(path, {"decision": "ACCEPTED", "result_ref": f"destination_advisories:{advisory}"}))
    assert done["status"] == "ACCEPTED" and done["decided_at"]
    refused(staff.post(path, {"decision": "DECLINED"}), 409, "INVALID_TRANSITION")
    ok(staff.post(f"{ADMIN}/promotions/{second['id']}/decisions", {"decision": "DECLINED", "note": "One receipt is not enough"}))
    listed = ok(staff.get(f"{ADMIN}/promotions"))["items"]
    assert [p["status"] for p in listed] == ["DECLINED", "ACCEPTED"] and listed[1]["post"]["report_subject"] == "ROAD"
    assert ok(staff.get(f"{ADMIN}/promotions", status="OPEN"))["items"] == []
    assert world.person("nila").get(f"{ADMIN}/promotions").status_code == 404
