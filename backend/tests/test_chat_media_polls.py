"""Chat photos, short videos and polls (TM-F28; VUI 14.1.4, 14.3) against real PostgreSQL and an in-memory store."""

import io
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
import test_auth as support
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker
from test_media import MediaStorage, jpeg_with_location, mp4
from test_tours import create_and_publish, destination, join_and_approve, verified

from app import scheduler
from app.storage import CHAT_MEDIA_BUCKET, get_storage
from app.tours import chat_extras, policy
from app.tours.models import ChatAttachment, ChatPoll, Tour

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
_reset_limiter = support._reset_limiter  # noqa: SLF001
pytestmark = pytest.mark.integration


@pytest.fixture()
def storage() -> MediaStorage:
    return MediaStorage()


@pytest.fixture()
def client(auth_env: None, postgres_session: Session, fake: support.FakeGoTrue, redis_fake: Any, storage: MediaStorage) -> TestClient:
    base = support.make_client(postgres_session, fake, redis_fake)
    base.app.dependency_overrides[get_storage] = lambda: storage  # type: ignore[attr-defined]
    return base


def _group(client: TestClient, session: Session, fake: support.FakeGoTrue, prefix: str, ip: int) -> tuple[TestClient, TestClient, str]:
    owner = verified(client, session, fake, f"{prefix}-owner@example.com", f"203.0.113.{ip}")
    mate = verified(client, session, fake, f"{prefix}-mate@example.com", f"203.0.113.{ip + 1}")
    tour = create_and_publish(owner, destination(session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    return owner, mate, tour["public_id"]


def _send(member: TestClient, storage: MediaStorage, public_id: str, data: bytes, content_type: str = "image/jpeg", **body: Any) -> Any:
    intent = member.post(f"/api/v1/tours/{public_id}/messages/uploads", json={"content_type": content_type, "size_bytes": len(data)})
    assert intent.status_code == 201, intent.text
    attachment_id = intent.json()["attachment_id"]
    storage.objects[(CHAT_MEDIA_BUCKET, f"quarantine/{_tour_id(member, public_id)}/{attachment_id}")] = data
    payload = {"client_msg_id": str(uuid.uuid4())} | body
    return attachment_id, member.post(f"/api/v1/tours/{public_id}/messages/uploads/{attachment_id}/complete", json=payload)


_IDS: dict[str, str] = {}


def _tour_id(member: TestClient, public_id: str) -> str:
    return _IDS[public_id]


@pytest.fixture(autouse=True)
def _remember_ids(postgres_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    original = chat_extras.create_upload

    def remember(session: Session, storage: Any, viewer: Any, tour: Tour, **kwargs: Any) -> dict[str, Any]:
        _IDS[tour.public_id] = str(tour.id)
        return original(session, storage, viewer, tour, **kwargs)

    monkeypatch.setattr(chat_extras, "create_upload", remember)


# ---------------------------------------------------------------- photos and videos


def test_a_photo_is_checked_cleaned_resized_and_then_posted(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, storage: MediaStorage) -> None:
    owner, mate, public_id = _group(client, postgres_session, fake, "photo", 70)
    attachment_id, posted = _send(mate, storage, public_id, jpeg_with_location(3000, 2000), caption="Sunrise at Konglak")
    assert posted.status_code == 201, posted.text
    message = posted.json()["message"]
    assert message["kind"] == "MEDIA" and message["body"] == "Sunrise at Konglak"
    assert message["attachment"] | {"size_bytes": 0} == {"id": attachment_id, "kind": "image", "content_type": "image/webp", "size_bytes": 0,
                                                         "width": 1080, "height": 720, "duration_ms": None, "has_preview": True}
    tour_id = _IDS[public_id]
    assert (CHAT_MEDIA_BUCKET, f"quarantine/{tour_id}/{attachment_id}") not in storage.objects  # the original is gone
    full = storage.objects[(CHAT_MEDIA_BUCKET, f"processed/{tour_id}/{attachment_id}.webp")]
    with Image.open(io.BytesIO(full)) as picture:
        assert picture.size == (1080, 720) and not picture.getexif()  # no camera data, no GPS
    assert b"PhoneMaker" not in full
    with Image.open(io.BytesIO(storage.objects[(CHAT_MEDIA_BUCKET, f"processed/{tour_id}/{attachment_id}-320.webp")])) as preview:
        assert max(preview.size) == 320
    # the other member sees it in history and gets a short-lived link; low-data mode asks for the preview
    seen = owner.get(f"/api/v1/tours/{public_id}/messages").json()["items"]
    assert any(m["attachment"] and m["attachment"]["id"] == attachment_id for m in seen)
    link = owner.get(f"/api/v1/tours/{public_id}/media/{attachment_id}")
    assert link.status_code == 200 and link.json()["expires_in"] == 600 and link.json()["url"].endswith(".webp?expires=600")
    assert owner.get(f"/api/v1/tours/{public_id}/media/{attachment_id}", params={"preview": True}).json()["url"].endswith("-320.webp?expires=600")
    outsider = verified(client, postgres_session, fake, "photo-outsider@example.com", "203.0.113.72")
    assert outsider.get(f"/api/v1/tours/{public_id}/media/{attachment_id}").status_code == 404


def test_a_retry_returns_the_same_message_and_a_file_is_used_once(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, storage: MediaStorage) -> None:
    owner, mate, public_id = _group(client, postgres_session, fake, "retry", 73)
    key = str(uuid.uuid4())
    attachment_id, first = _send(mate, storage, public_id, jpeg_with_location(), client_msg_id=key)
    again = mate.post(f"/api/v1/tours/{public_id}/messages/uploads/{attachment_id}/complete", json={"client_msg_id": key})
    assert again.status_code == 201 and again.json()["duplicate"] is True and again.json()["seq"] == first.json()["seq"]
    reuse = mate.post(f"/api/v1/tours/{public_id}/messages/uploads/{attachment_id}/complete", json={"client_msg_id": str(uuid.uuid4())})
    assert reuse.status_code == 422 and reuse.json()["error"]["code"] == "TRANSITION_NOT_ALLOWED"
    stolen = owner.post(f"/api/v1/tours/{public_id}/messages/uploads/{attachment_id}/complete", json={"client_msg_id": str(uuid.uuid4())})
    assert stolen.status_code == 404  # only the uploader can post their file


def test_videos_within_60_seconds_are_posted_and_longer_ones_refused(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, storage: MediaStorage) -> None:
    _, mate, public_id = _group(client, postgres_session, fake, "video", 74)
    attachment_id, posted = _send(mate, storage, public_id, mp4(duration_ms=45_000), content_type="video/mp4")
    assert posted.status_code == 201, posted.text
    assert posted.json()["message"]["attachment"]["duration_ms"] == 45_000
    stored = storage.objects[(CHAT_MEDIA_BUCKET, f"processed/{_IDS[public_id]}/{attachment_id}.mp4")]
    assert b"+23.8000+090.4000" not in stored  # the phone's location box is neutralised
    long_id, refused = _send(mate, storage, public_id, mp4(duration_ms=90_000), content_type="video/mp4")
    assert refused.status_code == 422 and refused.json()["error"]["field_errors"][0]["field"] == "file"
    postgres_session.expire_all()
    assert postgres_session.get(ChatAttachment, uuid.UUID(long_id)).state == "removed"  # type: ignore[union-attr]


def test_uploads_are_checked_before_and_after(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, storage: MediaStorage) -> None:
    owner, mate, public_id = _group(client, postgres_session, fake, "checks", 75)
    base = f"/api/v1/tours/{public_id}/messages/uploads"
    gif = mate.post(base, json={"content_type": "image/gif", "size_bytes": 100})
    assert gif.status_code == 422 and gif.json()["error"]["field_errors"] == [{"field": "content_type", "code": "TYPE"}]
    big = mate.post(base, json={"content_type": "image/jpeg", "size_bytes": 11 * 1024 * 1024})
    assert big.status_code == 422 and big.json()["error"]["field_errors"] == [{"field": "size_bytes", "code": "TOO_LARGE"}]
    assert mate.post(base, json={"content_type": "image/jpeg", "size_bytes": 10, "path": "../x"}).status_code == 422  # strict body
    intent = mate.post(base, json={"content_type": "image/png", "size_bytes": 100}).json()
    missing = mate.post(f"{base}/{intent['attachment_id']}/complete", json={"client_msg_id": str(uuid.uuid4())})
    assert missing.status_code == 422 and missing.json()["error"]["field_errors"] == [{"field": "file", "code": "NOT_UPLOADED"}]
    _, broken = _send(mate, storage, public_id, b"\x89PNG\r\n\x1a\nnot really a picture", content_type="image/png")
    assert broken.status_code == 422 and broken.json()["error"]["field_errors"] == [{"field": "file", "code": "BROKEN"}]
    assert owner.post(f"/api/v1/tours/{public_id}/cancel", json={"reason": "Weather"}).status_code == 200
    closed = mate.post(base, json={"content_type": "image/jpeg", "size_bytes": 100})
    assert closed.status_code == 409 and closed.json()["error"]["code"] == "CHAT_READ_ONLY"


def test_the_daily_upload_quota(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, monkeypatch: pytest.MonkeyPatch) -> None:
    _, mate, public_id = _group(client, postgres_session, fake, "quota", 76)
    monkeypatch.setattr(chat_extras, "UPLOADS_PER_DAY", 2)
    codes = [mate.post(f"/api/v1/tours/{public_id}/messages/uploads", json={"content_type": "image/jpeg", "size_bytes": 100}).status_code for _ in range(3)]
    assert codes == [201, 201, 429]


def test_deleted_and_abandoned_files_are_purged(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, storage: MediaStorage) -> None:
    owner, mate, public_id = _group(client, postgres_session, fake, "purge", 77)
    attachment_id, posted = _send(mate, storage, public_id, jpeg_with_location())
    abandoned = mate.post(f"/api/v1/tours/{public_id}/messages/uploads", json={"content_type": "image/jpeg", "size_bytes": 100}).json()["attachment_id"]
    assert mate.delete(f"/api/v1/tours/{public_id}/messages/{posted.json()['seq']}").status_code == 200
    assert owner.get(f"/api/v1/tours/{public_id}/media/{attachment_id}").status_code == 404
    sessions = sessionmaker(bind=postgres_session.get_bind(), expire_on_commit=False)
    assert chat_extras.purge_files(sessions, storage, datetime.now(UTC)) == 1  # the abandoned upload is not 24 hours old yet
    assert not any(key[1].startswith(f"processed/{_IDS[public_id]}/{attachment_id}") for key in storage.objects)
    assert chat_extras.purge_files(sessions, storage, datetime.now(UTC) + timedelta(hours=25)) == 1
    postgres_session.expire_all()
    assert postgres_session.get(ChatAttachment, uuid.UUID(abandoned)).state == "purged"  # type: ignore[union-attr]


def test_archive_removes_chat_files_and_polls(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, storage: MediaStorage) -> None:
    owner, mate, public_id = _group(client, postgres_session, fake, "archive", 78)
    attachment_id, _ = _send(mate, storage, public_id, jpeg_with_location())
    poll = owner.post(f"/api/v1/tours/{public_id}/messages/polls", json={"client_msg_id": str(uuid.uuid4()), "question": "Dinner?", "options": ["Rice", "Noodles"]})
    assert poll.status_code == 201
    assert owner.post(f"/api/v1/tours/{public_id}/cancel", json={"reason": "Weather"}).status_code == 200
    tour = postgres_session.scalar(select(Tour).where(Tour.public_id == public_id))
    assert tour is not None and tour.cancelled_at is not None
    sessions = sessionmaker(bind=postgres_session.get_bind(), expire_on_commit=False)
    at = tour.cancelled_at + timedelta(days=91)
    with policy.frozen_clock(at):
        scheduler.run_once(sessions, now=at)
    postgres_session.expire_all()
    assert postgres_session.get(Tour, tour.id).lifecycle == "ARCHIVED"  # type: ignore[union-attr]
    assert postgres_session.get(ChatAttachment, uuid.UUID(attachment_id)).state == "removed"  # type: ignore[union-attr]
    assert postgres_session.scalar(select(ChatPoll).where(ChatPoll.tour_id == tour.id)) is None


# ---------------------------------------------------------------- polls


def test_polls_count_votes_without_names_and_close(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner, mate, public_id = _group(client, postgres_session, fake, "poll", 79)
    base = f"/api/v1/tours/{public_id}/messages/polls"
    for options, code in ((["Rice", "rice"], "DUPLICATE"), (["Rice", " "], "LENGTH")):
        bad = mate.post(base, json={"client_msg_id": str(uuid.uuid4()), "question": "Dinner?", "options": options})
        assert bad.status_code == 422 and bad.json()["error"]["field_errors"] == [{"field": "options", "code": code}], bad.text
    assert mate.post(base, json={"client_msg_id": str(uuid.uuid4()), "question": "Dinner?", "options": [str(i) for i in range(7)]}).status_code == 422
    key = str(uuid.uuid4())
    made = mate.post(base, json={"client_msg_id": key, "question": "Dinner tonight?", "options": ["Rice and fish", "Noodles", "Kebab"]})
    assert made.status_code == 201, made.text
    again = mate.post(base, json={"client_msg_id": key, "question": "Dinner tonight?", "options": ["Rice and fish", "Noodles", "Kebab"]})
    assert again.json()["duplicate"] is True and again.json()["seq"] == made.json()["seq"]
    poll = made.json()["message"]["poll"]
    assert made.json()["message"]["kind"] == "POLL" and poll["open"] and poll["total_votes"] == 0 and poll["is_author"]
    vote = f"{base}/{poll['id']}/vote"
    assert owner.post(vote, json={"option": 0}).json()["poll"]["your_vote"] == 0
    assert mate.post(vote, json={"option": 0}).json()["poll"]["options"][0]["votes"] == 2
    changed = owner.post(vote, json={"option": 2}).json()["poll"]
    assert [o["votes"] for o in changed["options"]] == [1, 0, 1] and changed["your_vote"] == 2
    withdrawn = owner.post(vote, json={"option": None}).json()["poll"]
    assert withdrawn["total_votes"] == 1 and withdrawn["your_vote"] is None
    assert owner.post(vote, json={"option": 3}).status_code == 422  # only three options
    assert "voters" not in str(owner.get(f"/api/v1/tours/{public_id}/messages").json())
    edit = mate.patch(f"/api/v1/tours/{public_id}/messages/{made.json()['seq']}", json={"body": "Lunch?"})
    assert edit.status_code == 422  # a question with votes is not rewritten
    closed = owner.post(f"{base}/{poll['id']}/close")  # an organiser may close anyone's poll
    assert closed.status_code == 200 and closed.json()["poll"]["open"] is False
    late = mate.post(vote, json={"option": 1})
    assert late.status_code == 409 and late.json()["error"]["code"] == "POLL_CLOSED"


def test_a_tourmate_closes_only_their_own_poll_and_deadlines_close_polls(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    owner, mate, public_id = _group(client, postgres_session, fake, "pollrules", 81)
    base = f"/api/v1/tours/{public_id}/messages/polls"
    organisers = owner.post(base, json={"client_msg_id": str(uuid.uuid4()), "question": "Start at 6?", "options": ["Yes", "No"], "closes_in_hours": 2}).json()
    poll_id = organisers["message"]["poll"]["id"]
    assert mate.post(f"{base}/{poll_id}/close").status_code == 403
    with policy.frozen_clock(datetime.now(UTC) + timedelta(hours=3)):
        late = mate.post(f"{base}/{poll_id}/vote", json={"option": 0})
        assert late.status_code == 409 and late.json()["error"]["code"] == "POLL_CLOSED"
        shown = next(m for m in mate.get(f"/api/v1/tours/{public_id}/messages").json()["items"] if m["kind"] == "POLL")
        assert shown["poll"]["open"] is False
    mine = mate.post(base, json={"client_msg_id": str(uuid.uuid4()), "question": "Tea stop?", "options": ["Yes", "No"]}).json()
    assert mate.post(f"{base}/{mine['message']['poll']['id']}/close").status_code == 200
    deleted = mate.delete(f"/api/v1/tours/{public_id}/messages/{mine['seq']}")
    assert deleted.status_code == 200 and deleted.json()["poll"] is None  # a deleted message shows nothing of its poll
