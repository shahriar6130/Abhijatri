"""TourMate backend completion against real PostgreSQL (Docs/Backend/Tourmate-Backend.md 3, 5.6, 15).

Each test names the defect (C-xx, B-xx), the VUI acceptance criterion (AC-xx) or the TourMate criterion
(AC-TM-xx) it proves. Concurrency tests run real threads, each with its own session and connection, started
together by a barrier, so the row locks are what is tested, not the order the threads happen to run in.
"""

import os
import threading
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

import planner_support as P
import pytest
import test_admin as admin
import test_auth as support
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, update
from sqlalchemy.orm import Session, sessionmaker
from test_tours import create_and_publish, destination, draft_body, join_and_approve, verified

from app import scheduler
from app.config import get_settings
from app.errors import ApiError
from app.models import Destination, DestinationStatus, OutboxEvent, User
from app.tours import policy, safety, service
from app.tours.models import (
    ChatRead,
    MeetingPoint,
    Tour,
    TourInvitation,
    TourJoinRequest,
    TourMember,
    TripInviteLink,
)

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001
pytestmark = pytest.mark.integration


# ---------------------------------------------------------------- helpers


def _threads(count: int) -> tuple[Any, sessionmaker[Session]]:
    engine = create_engine(os.environ["TEST_DATABASE_URL"], pool_size=count + 2, max_overflow=4)
    return engine, sessionmaker(bind=engine, expire_on_commit=False)


def _run_together(count: int, work: Callable[[Session, int], str]) -> list[str]:
    """Run ``work`` in ``count`` threads at once, each with its own session; returns "ok" or the error code."""
    engine, factory = _threads(count)
    barrier = threading.Barrier(count)
    results: list[str] = [""] * count

    def run(index: int) -> None:
        with factory() as session:
            barrier.wait()
            try:
                results[index] = work(session, index)
                session.commit()
            except ApiError as error:
                session.rollback()
                results[index] = error.code
            except Exception as error:  # an unexpected failure must show in the assertion, not hang
                session.rollback()
                results[index] = f"crash:{type(error).__name__}:{error}"

    threads = [threading.Thread(target=run, args=(i,)) for i in range(count)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=60)
    engine.dispose()
    return results


def _db_member(session: Session, email: str, *, verified_member: bool = True, gender: str = "FEMALE") -> uuid.UUID:
    user_id = uuid.uuid4()
    session.add(User(id=user_id, email=email, display_name=email.split("@")[0].title(), email_verified_at=datetime.now(UTC)))
    session.commit()
    if verified_member:
        admin.make_verified(session, user_id, gender=gender)
    return user_id


def _user_id(fake_auth: support.FakeGoTrue, email: str) -> uuid.UUID:
    return uuid.UUID(str(fake_auth.users[email]["id"]))


def _events(session: Session, topic: str, tour_id: uuid.UUID | None = None) -> list[OutboxEvent]:
    session.expire_all()
    query = select(OutboxEvent).where(OutboxEvent.topic == topic)
    if tour_id is not None:
        query = query.where(OutboxEvent.aggregate_id == tour_id)
    return list(session.scalars(query))


def _tour(session: Session, public_id: str) -> Tour:
    session.expire_all()
    tour = session.scalar(select(Tour).where(Tour.public_id == public_id))
    assert tour is not None
    return tour


def _tick(at: datetime) -> dict[str, int]:
    engine, factory = _threads(1)
    try:
        with policy.frozen_clock(at):
            return scheduler.run_once(factory, now=at)
    finally:
        engine.dispose()


def _body(place: Destination, *, offset: int, days: int = 3, **extra: Any) -> dict[str, Any]:
    start = date.today() + timedelta(days=offset)
    body = draft_body(place) | {
        "start_date": start.isoformat(),
        "end_date": (start + timedelta(days=days - 1)).isoformat(),
        "recruit_deadline": datetime.combine(start - timedelta(days=2), time(hour=12), tzinfo=UTC).isoformat(),
    }
    return body | extra


def _publish(owner: TestClient, body: dict[str, Any]) -> dict[str, Any]:
    created = owner.post("/api/v1/tours", json=body)
    assert created.status_code == 201, created.text
    published = owner.post(f"/api/v1/tours/{created.json()['public_id']}/publish", json={"accept_rules": True})
    assert published.status_code == 200, published.text
    return published.json()


def _email_only(template: TestClient, session: Session, fake_auth: support.FakeGoTrue, email: str, ip: str) -> TestClient:
    """A member with a verified email address and no identity verification."""
    return admin.staff_client(template, session, fake_auth, email, None, ip, aal="aal1")


def _trip(owner: TestClient, place: Destination, *, offset: int = 10, days: int = 3, **extra: Any) -> dict[str, Any]:
    start = date.today() + timedelta(days=offset)
    body = {
        "title": "Friends trip to the hills", "destinations": [str(place.id)], "start_date": start.isoformat(),
        "end_date": (start + timedelta(days=days - 1)).isoformat(), "max_members": 6, "confirm_adult": True,
    } | extra
    created = owner.post("/api/v1/trips", json=body)
    assert created.status_code == 201, created.text
    return created.json()


def _link(owner: TestClient, public_id: str, **body: Any) -> dict[str, Any]:
    made = owner.post(f"/api/v1/trips/{public_id}/invite-links", json=body)
    assert made.status_code == 201, made.text
    return made.json()


# ---------------------------------------------------------------- C-01: typed bodies


def test_c01_malformed_bodies_are_422_with_field_errors_never_500(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "c01-owner@example.com", "203.0.113.10")
    place = destination(postgres_session)
    bad_size = owner.post("/api/v1/tours", json=draft_body(place) | {"min_members": "three"})
    assert bad_size.status_code == 422 and {"field": "min_members", "code": "INVALID_VALUE"} in bad_size.json()["error"]["field_errors"]
    tour = create_and_publish(owner, place)
    public_id = tour["public_id"]
    no_member = owner.post(f"/api/v1/tours/{public_id}/ownership", json={})
    assert no_member.status_code == 422 and no_member.json()["error"]["field_errors"] == [{"field": "member_id", "code": "REQUIRED"}]
    not_number = owner.post(f"/api/v1/tours/{public_id}/minimum", json={"min_members": "two"})
    assert not_number.status_code == 422 and not_number.json()["error"]["field_errors"][0]["field"] == "min_members"
    bad_reason = owner.post(f"/api/v1/tours/{public_id}/requests/{uuid.uuid4()}/decline", json={"reason_code": "BECAUSE"})
    assert bad_reason.status_code == 422 and bad_reason.json()["error"]["field_errors"][0] == {"field": "reason_code", "code": "INVALID_VALUE"}
    bad_message = owner.post(f"/api/v1/tours/{public_id}/messages", json={"body": "hi", "client_msg_id": "x"})
    assert bad_message.status_code == 422
    # "false" is false: rules not accepted means not accepted
    draft = owner.post("/api/v1/tours", json=_body(place, offset=40)).json()
    refused = owner.post(f"/api/v1/tours/{draft['public_id']}/publish", json={"accept_rules": "false"})
    assert refused.status_code == 422 and refused.json()["error"]["field_errors"] == [{"field": "accept_rules", "code": "REQUIRED"}]
    staff = admin.staff_client(client, postgres_session, fake, "c01-mod@example.com", "moderator", "203.0.113.11")
    restrict = staff.post(f"/api/v1/admin/tours/users/{uuid.uuid4()}/restrict", json={"days": "a week"})
    assert restrict.status_code == 422 and restrict.json()["error"]["field_errors"][0]["field"] == "days"


# ---------------------------------------------------------------- C-02: versions


def test_c02_expected_version_in_body_or_if_match_and_stale_details(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "c02-owner@example.com", "203.0.113.12")
    draft = owner.post("/api/v1/tours", json=draft_body(destination(postgres_session))).json()
    path, version = f"/api/v1/tours/{draft['public_id']}", draft["version"]
    stale = owner.patch(path, json={"title": "A better weekend plan", "expected_version": version + 5})
    assert stale.status_code == 409 and stale.json()["error"]["code"] == "STALE_VERSION"
    assert stale.json()["error"]["details"] == {"current_version": version}
    conflict = owner.patch(path, json={"title": "A better weekend plan", "expected_version": version}, headers={"If-Match": str(version + 1)})
    assert conflict.status_code == 422 and conflict.json()["error"]["field_errors"][0]["code"] == "CONFLICTS_WITH_IF_MATCH"
    saved = owner.patch(path, json={"title": "A better weekend plan", "expected_version": version})
    assert saved.status_code == 200 and saved.json()["version"] == version + 1 and saved.json()["title"] == "A better weekend plan"
    legacy = owner.patch(path, json={"description": "Still accepted for one release."}, headers={"If-Match": f'"{version + 1}"'})
    assert legacy.status_code == 200 and legacy.json()["version"] == version + 2
    empty = owner.patch(path, json={"expected_version": version + 2})
    assert empty.status_code == 422 and empty.json()["error"]["field_errors"] == [{"field": "body", "code": "REQUIRED"}]


def test_c02_two_edits_from_the_same_version_cannot_both_win(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "c02-race@example.com", "203.0.113.13")
    draft = owner.post("/api/v1/tours", json=draft_body(destination(postgres_session))).json()
    owner_id, tour_id, version = _user_id(fake, "c02-race@example.com"), _tour(postgres_session, draft["public_id"]).id, draft["version"]

    def edit(session: Session, index: int) -> str:
        tour = session.get(Tour, tour_id)
        assert tour is not None
        service.update_draft(session, policy.viewer_for(session, owner_id), tour, {"title": f"Edited weekend plan {index}"}, version)
        return "ok"

    results = _run_together(6, edit)
    assert sorted(results) == ["STALE_VERSION"] * 5 + ["ok"], results
    assert _tour(postgres_session, draft["public_id"]).version == version + 1


# ---------------------------------------------------------------- AC-07: capacity under concurrency


def test_ac07_twenty_concurrent_approvals_fill_exactly_the_free_seats(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "ac07-owner@example.com", "203.0.113.14")
    tour = create_and_publish(owner, destination(postgres_session), minimum=3, maximum=5)
    row = _tour(postgres_session, tour["public_id"])
    owner_id = _user_id(fake, "ac07-owner@example.com")
    request_ids = []
    for i in range(20):
        user_id = _db_member(postgres_session, f"ac07-{i}@example.com")
        request = TourJoinRequest(id=uuid.uuid4(), tour_id=row.id, user_id=user_id, seats=1)
        postgres_session.add(request)
        request_ids.append(request.id)
    postgres_session.commit()

    def approve(session: Session, index: int) -> str:
        service.approve_request(session, policy.viewer_for(session, owner_id), row.id, request_ids[index])
        return "ok"

    results = _run_together(20, approve)
    assert results.count("ok") == 4, results  # the creator holds one of the five seats
    assert set(results) <= {"ok", "TOUR_FULL", "TRANSITION_NOT_ALLOWED"}, results
    final = _tour(postgres_session, tour["public_id"])
    active = postgres_session.scalar(select(func.count()).select_from(TourMember).where(TourMember.tour_id == row.id, TourMember.state == "ACTIVE"))
    assert final.seats_taken == 5 == active and final.lifecycle == "CONFIRMED" and final.recruitment == "FULL"
    assert len(_events(postgres_session, "tour.confirmed", row.id)) == 1  # confirmed exactly once


# ---------------------------------------------------------------- 7.6.3: the deadline of a live tour


def test_moving_a_live_tour_keeps_its_deadline_and_checks_it(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "deadline@example.com", "203.0.113.15")
    place = destination(postgres_session)
    tour = _publish(owner, _body(place, offset=20))
    path, before = f"/api/v1/tours/{tour['public_id']}", _tour(postgres_session, tour["public_id"]).recruit_deadline
    later = date.today() + timedelta(days=25)
    moved = owner.patch(path, json={"start_date": later.isoformat(), "end_date": (later + timedelta(days=2)).isoformat(), "expected_version": tour["version"]})
    assert moved.status_code == 200, moved.text
    assert _tour(postgres_session, tour["public_id"]).recruit_deadline == before  # not reset to start - 3 days
    earlier = date.today() + timedelta(days=17)
    too_late = owner.patch(path, json={"start_date": earlier.isoformat(), "end_date": (earlier + timedelta(days=2)).isoformat()})
    assert too_late.status_code == 422 and too_late.json()["error"]["field_errors"] == [{"field": "recruit_deadline", "code": "TOO_LATE"}]
    past = owner.patch(path, json={"recruit_deadline": (datetime.now(UTC) - timedelta(hours=1)).isoformat()})
    assert past.status_code == 422 and past.json()["error"]["field_errors"] == [{"field": "recruit_deadline", "code": "IN_THE_PAST"}]
    today = owner.patch(path, json={"start_date": date.today().isoformat(), "end_date": date.today().isoformat()})
    assert today.status_code == 422 and today.json()["error"]["field_errors"] == [{"field": "start_date", "code": "TOO_SOON"}]


# ---------------------------------------------------------------- idempotency never replays a refusal


def test_invitation_refused_after_recruitment_closed_is_recorded_and_never_replayed_as_success(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "idem-owner@example.com", "203.0.113.16")
    guest = verified(client, postgres_session, fake, "idem-guest@example.com", "203.0.113.17")
    tour = create_and_publish(owner, destination(postgres_session))
    invited = owner.post(f"/api/v1/tours/{tour['public_id']}/invitations", json={"invitee_id": str(_user_id(fake, "idem-guest@example.com"))})
    assert invited.status_code == 201, invited.text
    assert owner.post(f"/api/v1/tours/{tour['public_id']}/recruitment", json={"state": "CLOSED"}).status_code == 200
    key = {"Idempotency-Key": str(uuid.uuid4())}
    first = guest.post(f"/api/v1/me/invitations/{invited.json()['id']}/accept", headers=key)
    assert first.status_code == 409 and first.json()["error"]["code"] == "RECRUITMENT_CLOSED"
    postgres_session.expire_all()
    assert postgres_session.get(TourInvitation, uuid.UUID(invited.json()["id"])).state == "CLOSED"  # type: ignore[union-attr]
    retry = guest.post(f"/api/v1/me/invitations/{invited.json()['id']}/accept", headers=key)
    assert retry.status_code == 422 and retry.json()["error"]["code"] == "TRANSITION_NOT_ALLOWED", retry.text  # never a stored "200 {}"


def test_expired_invitation_is_marked_expired(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "exp-owner@example.com", "203.0.113.18")
    guest = verified(client, postgres_session, fake, "exp-guest@example.com", "203.0.113.19")
    tour = create_and_publish(owner, destination(postgres_session))
    invited = owner.post(f"/api/v1/tours/{tour['public_id']}/invitations", json={"invitee_id": str(_user_id(fake, "exp-guest@example.com"))}).json()
    postgres_session.execute(update(TourInvitation).where(TourInvitation.id == uuid.UUID(invited["id"])).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
    postgres_session.commit()
    refused = guest.post(f"/api/v1/me/invitations/{invited['id']}/accept")
    assert refused.status_code == 422 and refused.json()["error"]["code"] == "TRANSITION_NOT_ALLOWED"
    postgres_session.expire_all()
    assert postgres_session.get(TourInvitation, uuid.UUID(invited["id"])).state == "EXPIRED"  # type: ignore[union-attr]


def test_one_way_in_closes_the_other(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "way-owner@example.com", "203.0.113.20")
    first = verified(client, postgres_session, fake, "way-first@example.com", "203.0.113.21")
    second = verified(client, postgres_session, fake, "way-second@example.com", "203.0.113.22")
    tour = create_and_publish(owner, destination(postgres_session), minimum=4, maximum=6)
    public_id = tour["public_id"]
    # invitation first, then their own request: accepting the invitation closes the request
    invitation = owner.post(f"/api/v1/tours/{public_id}/invitations", json={"invitee_id": str(_user_id(fake, "way-first@example.com"))}).json()
    request = first.post(f"/api/v1/tours/{public_id}/requests", json={"accept_rules": True}).json()
    assert first.post(f"/api/v1/me/invitations/{invitation['id']}/accept").status_code == 200
    postgres_session.expire_all()
    assert postgres_session.get(TourJoinRequest, uuid.UUID(request["id"])).state == "CLOSED"  # type: ignore[union-attr]
    # and approving a request closes a pending invitation
    invitation = owner.post(f"/api/v1/tours/{public_id}/invitations", json={"invitee_id": str(_user_id(fake, "way-second@example.com"))}).json()
    request = second.post(f"/api/v1/tours/{public_id}/requests", json={"accept_rules": True}).json()
    approved = owner.post(f"/api/v1/tours/{public_id}/requests/{request['id']}/approve")
    assert approved.status_code == 200 and approved.json()["state"] == "APPROVED"
    postgres_session.expire_all()
    assert postgres_session.get(TourInvitation, uuid.UUID(invitation["id"])).state == "CLOSED"  # type: ignore[union-attr]
    assert postgres_session.get(TourJoinRequest, uuid.UUID(request["id"])).decline_code is None  # type: ignore[union-attr]


def test_ac_tm_04_a_retried_write_with_the_same_key_changes_the_server_once(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "tm04-owner@example.com", "203.0.113.23")
    mate = verified(client, postgres_session, fake, "tm04-mate@example.com", "203.0.113.24")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    key = {"Idempotency-Key": str(uuid.uuid4())}
    body = {"title": "Bus counter", "meet_at": (date.today() + timedelta(days=14)).isoformat() + "T07:30"}
    first = owner.post(f"/api/v1/tours/{tour['public_id']}/safety/meeting-points", json=body, headers=key)
    again = owner.post(f"/api/v1/tours/{tour['public_id']}/safety/meeting-points", json=body, headers=key)
    assert first.status_code == again.status_code == 201 and first.json() == again.json()
    row = _tour(postgres_session, tour["public_id"])
    assert postgres_session.scalar(select(func.count()).select_from(MeetingPoint).where(MeetingPoint.tour_id == row.id)) == 1
    code_key = {"Idempotency-Key": str(uuid.uuid4())}
    code_one = owner.post(f"/api/v1/tours/{tour['public_id']}/code/regenerate", headers=code_key).json()
    code_two = owner.post(f"/api/v1/tours/{tour['public_id']}/code/regenerate", headers=code_key).json()
    assert code_one == code_two  # one new code, not two


# ---------------------------------------------------------------- safety and chat


def test_meeting_time_without_offset_is_dhaka_time(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "meet-owner@example.com", "203.0.113.25")
    mate = verified(client, postgres_session, fake, "meet-mate@example.com", "203.0.113.26")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    day = date.today() + timedelta(days=14)
    added = owner.post(f"/api/v1/tours/{tour['public_id']}/safety/meeting-points", json={"title": "Bus counter", "meet_at": f"{day.isoformat()}T09:00"})
    assert added.status_code == 201, added.text
    postgres_session.expire_all()
    point = postgres_session.scalar(select(MeetingPoint))
    assert point is not None and point.meet_at == datetime.combine(day, time(3, 0), tzinfo=UTC)  # 09:00 in Dhaka is 03:00 UTC


def test_chat_read_position_is_clamped_and_finished_chat_is_read_only(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "chat-owner@example.com", "203.0.113.27")
    mate = verified(client, postgres_session, fake, "chat-mate@example.com", "203.0.113.28")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    base = f"/api/v1/tours/{tour['public_id']}/messages"
    sent = mate.post(base, json={"client_msg_id": str(uuid.uuid4()), "body": "See you at the counter"})
    assert sent.status_code == 201
    assert owner.post(f"{base}/read", json={"seq": 10_000}).status_code == 200
    postgres_session.expire_all()
    read = postgres_session.get(ChatRead, (_tour(postgres_session, tour["public_id"]).id, _user_id(fake, "chat-owner@example.com")))
    last = owner.get(base).json()["last_seq"]
    assert read is not None and read.last_read_seq == last  # never past the last message
    assert owner.post(f"/api/v1/tours/{tour['public_id']}/cancel", json={"reason": "Weather"}).status_code == 200
    seq = sent.json()["seq"]
    deleted = mate.delete(f"{base}/{seq}")
    pinned = owner.post(f"{base}/{seq}/pin", json={"pinned": True})
    assert deleted.status_code == pinned.status_code == 409
    assert deleted.json()["error"]["code"] == pinned.json()["error"]["code"] == "CHAT_READ_ONLY"


# ---------------------------------------------------------------- C-04: flags


def test_c04_every_module_sits_under_tours_core_and_invitations_need_only_core(
    client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner = verified(client, postgres_session, fake, "flags-owner@example.com", "203.0.113.29")
    mate = verified(client, postgres_session, fake, "flags-mate@example.com", "203.0.113.30")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    monkeypatch.setenv("FEATURE_FLAGS", "tours_chat,tours_people,tours_safety,tours_budget")  # no tours_core
    get_settings.cache_clear()
    for path in (f"/api/v1/tours/{tour['public_id']}/messages", f"/api/v1/tours/{tour['public_id']}/safety", f"/api/v1/tours/{tour['public_id']}/budget", "/api/v1/people/search", "/api/v1/me/invitations"):
        assert owner.get(path).status_code == 404, path
    monkeypatch.setenv("FEATURE_FLAGS", "tours_core")  # core only
    get_settings.cache_clear()
    assert owner.get("/api/v1/me/invitations").status_code == 200  # invitations belong to the core (C-04)
    assert owner.get(f"/api/v1/tours/{tour['public_id']}/messages").status_code == 404
    workspace = owner.get(f"/api/v1/tours/{tour['public_id']}").json()
    assert workspace["modules"]["discussion"] is False and workspace["modules"]["planning"] is False
    assert owner.post("/api/v1/trips", json={}).status_code in (404, 422)
    assert owner.get(f"/api/v1/tours/{tour['public_id']}/checklist").status_code == 404


# ---------------------------------------------------------------- B-03: the scheduler


def test_b03_at_risk_warnings_fire_once_each_then_the_tour_is_cancelled(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "risk-owner@example.com", "203.0.113.31")
    mate = verified(client, postgres_session, fake, "risk-mate@example.com", "203.0.113.32")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    assert mate.post(f"/api/v1/tours/{tour['public_id']}/leave", json={}).status_code == 200
    row = _tour(postgres_session, tour["public_id"])
    assert row.lifecycle == "CONFIRMED" and row.is_at_risk
    cancel_at = policy.start_instant(row.start_date) - timedelta(hours=24)
    _tick(cancel_at - timedelta(hours=50))
    assert _events(postgres_session, "tour.at_risk_warning", row.id) == []
    _tick(cancel_at - timedelta(hours=47))
    _tick(cancel_at - timedelta(hours=46))
    edited = owner.patch(f"/api/v1/tours/{tour['public_id']}", json={"description": "Still looking for one more."})
    assert edited.status_code == 200  # a new version must not repeat the warning
    _tick(cancel_at - timedelta(hours=45))
    warnings = _events(postgres_session, "tour.at_risk_warning", row.id)
    assert [w.payload["count"] for w in warnings] == ["48"]
    _tick(cancel_at - timedelta(hours=23))
    _tick(cancel_at - timedelta(hours=22))
    assert sorted(w.payload["count"] for w in _events(postgres_session, "tour.at_risk_warning", row.id)) == ["24", "48"]
    _tick(cancel_at + timedelta(minutes=1))
    final = _tour(postgres_session, tour["public_id"])
    assert final.lifecycle == "CANCELLED" and final.cancelled_reason == "NOT_ENOUGH_BEFORE_START"


def test_b03_suspended_tour_still_starts_and_completes_with_one_post_trip_prompt_each(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "susp-owner@example.com", "203.0.113.33")
    mate = verified(client, postgres_session, fake, "susp-mate@example.com", "203.0.113.34")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    moderator = admin.staff_client(client, postgres_session, fake, "susp-mod@example.com", "moderator", "203.0.113.35")
    assert moderator.post(f"/api/v1/admin/tours/{tour['public_id']}/suspend", json={"reason_code": "safety"}).status_code == 200
    row = _tour(postgres_session, tour["public_id"])
    _tick(policy.start_instant(row.start_date) + timedelta(hours=1))
    assert _tour(postgres_session, tour["public_id"]).lifecycle == "ONGOING"
    done = policy.end_instant(row.end_date) + timedelta(hours=1)
    _tick(done)
    _tick(done + timedelta(minutes=5))
    finished = _tour(postgres_session, tour["public_id"])
    assert finished.lifecycle == "COMPLETED" and finished.suspended_at is not None
    prompts = _events(postgres_session, "tour.post_trip", row.id)
    assert sorted(p.payload["user_id"] for p in prompts) == sorted(str(_user_id(fake, e)) for e in ("susp-owner@example.com", "susp-mate@example.com"))  # AC-TM-17
    assert len(_events(postgres_session, "tour.completed", row.id)) == 1


def test_ac17_safety_purge_reaches_due_tours_behind_many_that_are_not_due(postgres_session: Session) -> None:
    creator = _db_member(postgres_session, "purge@example.com")
    today = date.today()

    def finished(index: int, end: date) -> Tour:
        start = end - timedelta(days=1)
        tour = Tour(
            id=uuid.uuid4(), public_id=f"T-2026-P{index:04d}", creator_id=creator, title="A finished trip", lifecycle="COMPLETED", policy="OPEN",
            start_date=start, end_date=end, recruit_deadline=policy.start_instant(start) - timedelta(days=3), seats_taken=1,
            completed_at=policy.end_instant(end), confirmed_at=policy.start_instant(start) - timedelta(days=5),
        )
        postgres_session.add(tour)
        return tour

    for index in range(150):
        finished(index, today - timedelta(days=2))  # ended recently: not due for 28 more days
    due = finished(999, today - timedelta(days=40))
    postgres_session.commit()
    with postgres_session.begin_nested():
        assert safety.purge_due(postgres_session, datetime.now(UTC)) == 1
    postgres_session.commit()
    postgres_session.expire_all()
    assert postgres_session.get(Tour, due.id).safety_purged_at is not None  # type: ignore[union-attr]


# ---------------------------------------------------------------- B-01, B-02, B-04: Find Tours


def test_search_text_finds_the_destination_in_either_language(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    """#236: "Sajek", "sajek valley" and "সাজেক" find a tour to Sajek Valley whose title names neither."""
    sajek = Destination(status=DestinationStatus.PUBLISHED, name_bn="সাজেক ভ্যালি", name_en="Sajek Valley", region_bn="খাগড়াছড়ি", region_en="Khagrachari")
    sylhet = Destination(status=DestinationStatus.PUBLISHED, name_bn="রাতারগুল", name_en="Ratargul", region_en="Sylhet")
    postgres_session.add_all([sajek, sylhet])
    postgres_session.commit()
    owner = verified(client, postgres_session, fake, "place-search-1@example.com", "203.0.113.46")
    other = verified(client, postgres_session, fake, "place-search-2@example.com", "203.0.113.47")
    seeker = verified(client, postgres_session, fake, "place-search-3@example.com", "203.0.113.48")
    hills = _publish(owner, _body(sajek, offset=12, title="Weekend in the clouds", description="Three slow days."))
    swamp = _publish(other, _body(sylhet, offset=15, title="Boats and trees", description="A quiet trip."))
    ids = {hills["public_id"]: "hills", swamp["public_id"]: "swamp"}

    def found(q: str) -> list[str]:
        result = seeker.get("/api/v1/tours/search", params={"q": q})
        assert result.status_code == 200, result.text
        return sorted(ids[item["public_id"]] for item in result.json()["items"] if item["public_id"] in ids)

    for q in ("Sajek", "sajek valley", "SAJEK", "সাজেক", "khagrachari", "খাগড়াছড়ি"):
        assert found(q) == ["hills"], q
    assert found("sylhet") == ["swamp"]
    assert found("clouds") == ["hills"]  # the title still counts
    assert found("Bandarban") == []


def test_b01_every_find_tours_filter_works_and_pages_do_not_repeat(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    place = destination(postgres_session)
    first = verified(client, postgres_session, fake, "find-1@example.com", "203.0.113.36")
    second = verified(client, postgres_session, fake, "find-2@example.com", "203.0.113.37")
    third = verified(client, postgres_session, fake, "find-3@example.com", "203.0.113.38")
    seeker = verified(client, postgres_session, fake, "seeker@example.com", "203.0.113.39")
    hills = _publish(first, _body(place, offset=10, title="Sajek hills 100% fun", activities=["HIKING"], max_members=5))
    river = _publish(second, _body(place, offset=40, title="River camp_trip weekend", activities=["BOATING"], max_members=15,
                                   budget_min_bdt=9000, budget_max_bdt=12000, budget_basis="PER_PERSON_TRIP"))
    group = _publish(third, _body(place, offset=20, title="Group tea garden walk", activities=["FOOD"], max_members=5,
                                  budget_min_bdt=30000, budget_max_bdt=45000, budget_basis="GROUP_TRIP"))
    ids = {hills["public_id"]: "hills", river["public_id"]: "river", group["public_id"]: "group"}

    def found(**params: Any) -> list[str]:
        result = seeker.get("/api/v1/tours/search", params=params)
        assert result.status_code == 200, result.text
        return sorted(ids[item["public_id"]] for item in result.json()["items"] if item["public_id"] in ids)

    assert found() == ["group", "hills", "river"]
    assert found(activity="HIKING") == ["hills"]
    assert found(activity=["HIKING", "BOATING"]) == ["hills", "river"]
    assert found(activities="FOOD,BOATING") == ["group", "river"]
    assert found(budget_max=2200) == ["group"]  # 30,000 for a group of 5 over 3 days is 2,000 per person a day
    assert found(budget_min=3500) == ["hills", "river"]  # river: 12,000 per person for 3 days is 4,000 a day
    assert found(size="LARGE") == ["river"] and found(size="SMALL") == ["group", "hills"]
    assert found(starts_within=14) == ["hills"]
    assert found(seats_left=4) == ["group", "hills", "river"]
    assert found(q="100%") == ["hills"] and found(q="%") == ["hills"] and found(q="_") == ["river"]
    assert found(q="tea garden") == ["group"]
    assert found(status="RECRUITING") == ["group", "hills", "river"]
    pages, offset = [], 0
    while offset is not None:
        page = seeker.get("/api/v1/tours/search", params={"sort": "SOONEST", "limit": 1, "offset": offset}).json()
        pages += [ids.get(item["public_id"]) for item in page["items"]]
        offset = page["next_offset"]
    assert pages == ["hills", "group", "river"]
    for bad in ({"seats_left": 3}, {"starts_within": 10}, {"sort": "RANDOM"}, {"budget_min": 500, "budget_max": 100}, {"date_from": "2027-02-01", "date_to": "2027-01-01"}):
        assert seeker.get("/api/v1/tours/search", params=bad).status_code == 422, bad


# ---------------------------------------------------------------- TM-F20 private trips


def test_ac_tm_11_a_member_without_identity_verification_creates_a_private_trip_and_invites_by_link(
    client: TestClient, postgres_session: Session, fake: support.FakeGoTrue
) -> None:
    place = destination(postgres_session)
    host = _email_only(client, postgres_session, fake, "trip-host@example.com", "203.0.113.40")
    friend = _email_only(client, postgres_session, fake, "trip-friend@example.com", "203.0.113.41")
    stranger = verified(client, postgres_session, fake, "trip-stranger@example.com", "203.0.113.42")
    assert host.post("/api/v1/trips", json={"title": "Friends trip to the hills", "destinations": [str(place.id)], "start_date": "2030-01-01", "end_date": "2030-01-02"}).status_code == 422
    trip = _trip(host, place)
    public_id = trip["public_id"]
    assert trip["mode"] == "PRIVATE_TRIP" and trip["is_private"] and trip["modules"]["discussion"] and trip["modules"]["budget"]
    # chat and budget are open from creation (TM-D7)
    assert host.post(f"/api/v1/tours/{public_id}/messages", json={"client_msg_id": str(uuid.uuid4()), "body": "Who is in?"}).status_code == 201
    budget = host.get(f"/api/v1/tours/{public_id}/budget").json()
    assert budget["locked"] is False and budget["ledger_id"]
    # never listed, never visible to someone outside it
    assert public_id not in [t["public_id"] for t in stranger.get("/api/v1/tours/search").json()["items"]]
    assert stranger.get(f"/api/v1/tours/{public_id}/summary").status_code == 404
    assert stranger.post(f"/api/v1/tours/{public_id}/requests", json={"accept_rules": True}).status_code == 404
    link = _link(host, public_id, max_uses=2)
    assert link["url"].endswith("#" + link["token"]) and link["link"]["state"] == "ACTIVE"
    joined = friend.post("/api/v1/trips/join", json={"token": link["token"]})
    assert joined.status_code == 200 and joined.json()["your_role"] == "TOURMATE"
    again = friend.post("/api/v1/trips/join", json={"token": link["token"]})
    assert again.status_code == 200
    postgres_session.expire_all()
    stored = postgres_session.scalar(select(TripInviteLink))
    assert stored is not None and stored.uses == 1 and link["token"].encode() not in stored.token_hash  # only a keyed hash is stored
    assert postgres_session.scalar(select(TourMember.joined_via).where(TourMember.user_id == _user_id(fake, "trip-friend@example.com"))) == "LINK"
    # the friend reads the budget ledger too (gate by tour mode)
    assert friend.get(f"/api/v1/tours/{public_id}/budget").json()["locked"] is False
    bad = friend.post("/api/v1/trips/join", json={"token": "x" * 43})
    assert bad.status_code == 404 and bad.json()["error"]["code"] == "TRIP_LINK_INVALID"
    assert host.delete(f"/api/v1/trips/{public_id}/invite-links/{link['link']['id']}").status_code == 200
    third = _email_only(client, postgres_session, fake, "trip-third@example.com", "203.0.113.43")
    revoked = third.post("/api/v1/trips/join", json={"token": link["token"]})
    assert revoked.status_code == 404 and revoked.json()["error"]["code"] == "TRIP_LINK_INVALID"
    assert friend.post(f"/api/v1/trips/{public_id}/invite-links", json={}).status_code == 403  # organisers make links


def test_private_trip_creators_must_be_adults_and_unverified_email_is_refused(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    place = destination(postgres_session)
    teen = verified(client, postgres_session, fake, "teen@example.com", "203.0.113.44", birth_year=date.today().year - 16)
    refused = teen.post("/api/v1/trips", json={"title": "Friends trip to the hills", "destinations": [str(place.id)], "start_date": (date.today() + timedelta(days=5)).isoformat(),
                                                "end_date": (date.today() + timedelta(days=6)).isoformat(), "confirm_adult": True})
    assert refused.status_code == 403 and refused.json()["error"]["code"] == "ADULT_REQUIRED"
    unconfirmed = _email_only(client, postgres_session, fake, "no-email@example.com", "203.0.113.45")
    postgres_session.execute(update(User).where(User.id == _user_id(fake, "no-email@example.com")).values(email_verified_at=None))
    postgres_session.commit()
    assert unconfirmed.post("/api/v1/trips", json={"title": "x"}).status_code in (404, 422)
    assert unconfirmed.post("/api/v1/trips", json={"title": "Friends trip to the hills", "destinations": [str(place.id)], "start_date": (date.today() + timedelta(days=5)).isoformat(),
                                                    "end_date": (date.today() + timedelta(days=6)).isoformat(), "confirm_adult": True}).status_code == 404


def test_link_use_limits_and_rate_limit_on_failures(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    place = destination(postgres_session)
    host = _email_only(client, postgres_session, fake, "limit-host@example.com", "203.0.113.46")
    trip = _trip(host, place)
    link = _link(host, trip["public_id"], max_uses=1)
    first = _email_only(client, postgres_session, fake, "limit-1@example.com", "203.0.113.47")
    second = _email_only(client, postgres_session, fake, "limit-2@example.com", "203.0.113.48")
    assert first.post("/api/v1/trips/join", json={"token": link["token"]}).status_code == 200
    used_up = second.post("/api/v1/trips/join", json={"token": link["token"]})
    assert used_up.status_code == 404 and used_up.json()["error"]["code"] == "TRIP_LINK_INVALID"
    codes = [second.post("/api/v1/trips/join", json={"token": f"guess-{i:040d}"}).status_code for i in range(get_settings().tour_code_failures_per_hour + 1)]
    assert codes[-1] == 429  # guessing is cut off


def test_ac_tm_12_a_trip_becomes_an_open_tour_only_when_every_member_is_a_verified_adult(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    place = destination(postgres_session)
    host = verified(client, postgres_session, fake, "conv-host@example.com", "203.0.113.49")
    friend = _email_only(client, postgres_session, fake, "conv-friend@example.com", "203.0.113.50")
    trip = _trip(host, place, offset=20)
    link = _link(host, trip["public_id"])
    assert friend.post("/api/v1/trips/join", json={"token": link["token"]}).status_code == 200
    refused = host.post(f"/api/v1/trips/{trip['public_id']}/convert", json={"accept_rules": True})
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "TRIP_NOT_CONVERTIBLE"
    assert refused.json()["error"]["details"] == {"members_not_eligible": 1}
    admin.make_verified(postgres_session, _user_id(fake, "conv-friend@example.com"))
    converted = host.post(f"/api/v1/trips/{trip['public_id']}/convert", json={"accept_rules": True})
    assert converted.status_code == 200, converted.text
    body = converted.json()
    assert body["mode"] == "OPEN_TOUR" and body["lifecycle"] == "CONFIRMED" and body["code"]  # two members meet the minimum
    postgres_session.expire_all()
    assert postgres_session.scalar(select(TripInviteLink.revoked_at)) is not None  # old links stop working
    assert host.post(f"/api/v1/trips/{trip['public_id']}/convert", json={"accept_rules": True}).status_code == 404  # no longer a private trip


def test_private_trip_confirm_and_scheduler_rules(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    place = destination(postgres_session)
    host = _email_only(client, postgres_session, fake, "sched-host@example.com", "203.0.113.51")
    waiting = _trip(host, place, offset=5)
    confirmed = _trip(host, place, offset=15)
    done = host.post(f"/api/v1/trips/{confirmed['public_id']}/confirm")
    assert done.status_code == 200 and done.json()["lifecycle"] == "CONFIRMED"
    assert host.post(f"/api/v1/trips/{confirmed['public_id']}/confirm").status_code == 422
    row = _tour(postgres_session, waiting["public_id"])
    _tick(row.recruit_deadline + timedelta(hours=1))  # an open tour would be cancelled here
    assert _tour(postgres_session, waiting["public_id"]).lifecycle == "RECRUITING"
    _tick(policy.start_instant(row.start_date) + timedelta(hours=1))
    started = _tour(postgres_session, waiting["public_id"])
    assert started.lifecycle == "ONGOING" and started.confirmed_at is not None


# ---------------------------------------------------------------- TM-F21 to TM-F24, TM-F32


def test_ac_tm_13_16_estimate_snapshot_keeps_until_recalculated_and_itinerary_marks_it_stale(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    cat = P.build(postgres_session)
    host = _email_only(client, postgres_session, fake, "est-host@example.com", "203.0.113.52")
    trip = _trip(host, cat.destination, offset=14)
    base = f"/api/v1/tours/{trip['public_id']}/estimate"
    assert host.get(base).json()["estimate"] is None
    outside = host.put(base, json={"trip": {"destination_id": str(uuid.uuid4()), "tier": "standard"}})
    assert outside.status_code == 422 and outside.json()["error"]["field_errors"] == [{"field": "trip.destination_id", "code": "NOT_IN_TOUR"}]
    bad = host.put(base, json={"trip": {"tier": "palace"}})
    assert bad.status_code == 422 and bad.json()["error"]["field_errors"][0]["field"] == "trip.tier"
    saved = host.put(base, json={"trip": {"tier": "standard", "choices": {"intercity_transport": "bus", "accommodation": "room"}}})
    assert saved.status_code == 200, saved.text
    total = saved.json()["estimate"]["display_total"]
    assert saved.json()["stale"] is False and saved.json()["inputs"]["days"] == 3
    cat.records["meals"].expected = 290
    postgres_session.commit()
    kept = host.get(base).json()
    assert kept["estimate"]["display_total"] == total and kept["catalogue_changed"] is True  # AC-TM-13
    edited = host.put(f"/api/v1/tours/{trip['public_id']}/itinerary", json={"items": [{"day": 1, "title": "Arrive and rest"}]})
    assert edited.status_code == 200
    stale = host.get(base).json()
    assert stale["stale"] is True  # AC-TM-16
    wrong = host.post(f"{base}/recalculate", json={"expected_version": stale["version"] + 1})
    assert wrong.status_code == 409 and wrong.json()["error"]["details"] == {"current_version": stale["version"]}
    fresh = host.post(f"{base}/recalculate", json={"expected_version": stale["version"]})
    assert fresh.status_code == 200 and fresh.json()["stale"] is False and fresh.json()["catalogue_changed"] is False
    assert fresh.json()["estimate"]["display_total"] != total and fresh.json()["previous_display_total"] == total


def test_ac_tm_14_date_poll_applies_through_the_key_detail_rules(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner = verified(client, postgres_session, fake, "poll-owner@example.com", "203.0.113.53")
    mate = verified(client, postgres_session, fake, "poll-mate@example.com", "203.0.113.54")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    base = f"/api/v1/tours/{tour['public_id']}/polls"
    start = date.today() + timedelta(days=21)
    options = [{"start_date": start.isoformat(), "end_date": (start + timedelta(days=2)).isoformat()},
               {"start_date": (start + timedelta(days=7)).isoformat(), "end_date": (start + timedelta(days=9)).isoformat()}]
    assert mate.post(base, json={"options": options}).status_code == 403  # tourmates vote, organisers ask
    poll = owner.post(base, json={"question": "Which weekend?", "options": options})
    assert poll.status_code == 201, poll.text
    assert owner.post(base, json={"options": options}).json()["error"]["code"] == "POLL_ALREADY_OPEN"
    poll_id, option_id = poll.json()["id"], poll.json()["options"][0]["id"]
    assert mate.post(f"{base}/{poll_id}/votes", json={"option_id": option_id, "vote": "YES"}).status_code == 200
    changed = mate.post(f"{base}/{poll_id}/votes", json={"option_id": option_id, "vote": "MAYBE"}).json()
    assert changed["options"][0]["counts"] == {"YES": 0, "MAYBE": 1, "NO": 0} and changed["options"][0]["your_vote"] == "MAYBE"
    assert mate.post(f"{base}/{poll_id}/votes", json={"option_id": str(uuid.uuid4()), "vote": "YES"}).status_code == 422
    # a co-organizer may run the poll but cannot move the dates: the poll stays open
    member_id = next(m["member_id"] for m in owner.get(f"/api/v1/tours/{tour['public_id']}").json()["members_list"] if m["role"] == "TOURMATE")
    assert owner.post(f"/api/v1/tours/{tour['public_id']}/members/{member_id}/role", json={"role": "CO_ORGANIZER"}).status_code == 200
    forbidden = mate.post(f"{base}/{poll_id}/close", json={"apply": True, "option_id": option_id})
    assert forbidden.status_code == 403
    assert owner.get(base).json()["items"][0]["open"] is True
    assert owner.post(f"/api/v1/tours/{tour['public_id']}/members/{member_id}/role", json={"role": "TOURMATE"}).status_code == 200
    applied = owner.post(f"{base}/{poll_id}/close", json={"apply": True, "option_id": option_id})
    assert applied.status_code == 200 and applied.json()["applied_option_id"] == option_id
    row = _tour(postgres_session, tour["public_id"])
    assert row.start_date == start and row.change_window_until is not None  # 72 hours to leave without a mark
    assert len(_events(postgres_session, "tour.key_details_changed", row.id)) == 1
    assert mate.post(f"{base}/{poll_id}/votes", json={"option_id": option_id, "vote": "YES"}).json()["error"]["code"] == "POLL_CLOSED"


def test_ac_tm_19_bookings_and_checklist_refuse_payment_numbers_and_keep_own_items_private(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    place = destination(postgres_session)
    host = _email_only(client, postgres_session, fake, "book-host@example.com", "203.0.113.55")
    friend = _email_only(client, postgres_session, fake, "book-friend@example.com", "203.0.113.56")
    trip = _trip(host, place)
    assert friend.post("/api/v1/trips/join", json={"token": _link(host, trip["public_id"])["token"]}).status_code == 200
    bookings = f"/api/v1/tours/{trip['public_id']}/bookings"
    for reference in ("01712345678", "4111 1111 1111 1111", "০১৭১২৩৪৫৬৭৮"):
        refused = host.post(bookings, json={"kind": "STAY", "title": "Hill resort", "reference": reference})
        assert refused.status_code == 422 and refused.json()["error"]["field_errors"] == [{"field": "reference", "code": "LOOKS_LIKE_ACCOUNT_NUMBER"}]
    assert host.post(bookings, json={"kind": "STAY", "title": "Hill resort", "price": 5000}).status_code == 422  # no prices (TM-D10)
    friend_member = next(m["member_id"] for m in host.get(f"/api/v1/tours/{trip['public_id']}").json()["members_list"] if m["role"] == "TOURMATE")
    booked = host.post(bookings, json={"kind": "TRANSPORT", "title": "Night bus", "reference": "PNR AB12CD", "assignee_member_id": friend_member})
    assert booked.status_code == 201 and booked.json()["assignee"]
    assert friend.post(bookings, json={"kind": "STAY", "title": "Hotel"}).status_code == 403
    stale = host.patch(f"{bookings}/{booked.json()['id']}", json={"expected_version": 9, "status": "BOOKED"})
    assert stale.status_code == 409
    done = host.patch(f"{bookings}/{booked.json()['id']}", json={"expected_version": 1, "status": "BOOKED"})
    assert done.status_code == 200 and done.json()["status"] == "BOOKED" and done.json()["version"] == 2
    checklist = f"/api/v1/tours/{trip['public_id']}/checklist"
    shared = host.post(checklist, json={"title": "First aid kit", "shared": True}).json()
    mine = friend.post(checklist, json={"title": "Power bank"}).json()
    assert friend.post(checklist, json={"title": "Tent", "shared": True}).status_code == 403
    assert friend.post(checklist, json={"title": "bKash 01712345678"}).status_code == 422
    assert [i["title"] for i in host.get(checklist).json()["items"]] == ["First aid kit"]  # the friend's own item is theirs alone
    assert host.patch(f"{checklist}/{mine['id']}", json={"expected_version": 1, "done": True}).status_code == 404
    ticked = friend.patch(f"{checklist}/{shared['id']}", json={"expected_version": 1, "done": True})
    assert ticked.status_code == 200 and ticked.json()["done"] is True
    assert friend.patch(f"{checklist}/{shared['id']}", json={"expected_version": 2, "title": "Big first aid kit"}).status_code == 403
    assert friend.delete(f"{checklist}/{shared['id']}").status_code == 403
    assert friend.delete(f"{checklist}/{mine['id']}").status_code == 200


def test_ac_tm_20_calendar_file_is_valid_rfc5545_in_dhaka_time(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    place = destination(postgres_session)
    host = _email_only(client, postgres_session, fake, "ics-host@example.com", "203.0.113.57")
    title = "সাজেক ভ্যালিতে বন্ধুদের সাথে তিন দিনের ভ্রমণ"
    trip = _trip(host, place, offset=10, title=title)
    assert host.put(f"/api/v1/tours/{trip['public_id']}/itinerary", json={"items": [{"day": 2, "title": "Sunrise at Konglak, bring jackets", "starts_at": "05:30"}]}).status_code == 200
    stranger = verified(client, postgres_session, fake, "ics-stranger@example.com", "203.0.113.58")
    assert stranger.get(f"/api/v1/tours/{trip['public_id']}/calendar.ics").status_code == 404
    response = host.get(f"/api/v1/tours/{trip['public_id']}/calendar.ics")
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/calendar")
    assert response.headers["cache-control"] == "no-store" and "attachment" in response.headers["content-disposition"]
    raw = response.content
    assert raw.endswith(b"\r\n") and b"\n" not in raw.replace(b"\r\n", b"")  # CRLF only
    assert all(len(line) <= 75 for line in raw.split(b"\r\n"))
    text = raw.decode("utf-8").replace("\r\n ", "")  # unfold
    start = date.fromisoformat(trip["start_date"])
    assert f"DTSTART;VALUE=DATE:{start.strftime('%Y%m%d')}" in text
    assert f"DTEND;VALUE=DATE:{(start + timedelta(days=3)).strftime('%Y%m%d')}" in text  # exclusive end
    assert f"SUMMARY:{title}" in text and "TZID:Asia/Dhaka" in text
    assert f"DTSTART;TZID=Asia/Dhaka:{(start + timedelta(days=1)).strftime('%Y%m%d')}T053000" in text
    assert "SUMMARY:Sunrise at Konglak\\, bring jackets" in text
    assert text.count("BEGIN:VEVENT") == text.count("END:VEVENT") == 2
