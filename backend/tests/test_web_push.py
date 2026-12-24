"""Web Push (TM-F27, FR-TM-24, AC-TM-18): message encryption, VAPID, subscriptions and the delivery worker.

The push services are replaced by a recorder that plays the browser: it decrypts every body with the browser's
private key, so the tests prove what a real browser would read, not only that bytes were sent.
"""

import json
import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
import test_auth as support
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker
from test_tours import create_and_publish, destination, join_and_approve, verified

from app.config import Settings, get_settings
from app.models import PushDelivery, PushSubscription
from app.notify import push, webpush, worker
from app.notify import webpush as W

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001

PUBLIC, PRIVATE = W.generate_keys()
FCM = "https://fcm.googleapis.com/fcm/send/"


class Browser:
    """One browser profile: its push keys and the endpoint its push service gave it."""

    def __init__(self, host: str = FCM) -> None:
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.auth = W.b64encode(uuid.uuid4().bytes)
        self.endpoint = host + uuid.uuid4().hex
        self.p256dh = W.b64encode(W._point(self.key.public_key()))  # noqa: SLF001

    def subscription(self) -> dict[str, Any]:
        return {"endpoint": self.endpoint, "expirationTime": None, "keys": {"p256dh": self.p256dh, "auth": self.auth}}

    def read(self, body: bytes) -> dict[str, Any]:
        return json.loads(W.decrypt(body, self.key, self.auth))


class PushServices:
    """Answers every push with the next queued status (201 when none is queued) and keeps what it received."""

    def __init__(self) -> None:
        self.statuses: list[int | None] = []
        self.received: list[tuple[str, dict[str, str], bytes]] = []

    def __call__(self, endpoint: str, headers: dict[str, str], body: bytes) -> tuple[int | None, dict[str, str]]:
        self.received.append((endpoint, headers, body))
        return (self.statuses.pop(0) if self.statuses else 201), {}


@pytest.fixture()
def keys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VAPID_PUBLIC_KEY", PUBLIC)
    monkeypatch.setenv("VAPID_PRIVATE_KEY", PRIVATE)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


# ---------------------------------------------------------------- RFC 8291 and RFC 8292 (no database)


def test_encryption_matches_the_rfc_8291_example() -> None:
    sender = W.private_key(W.b64decode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
    body = W.encrypt(
        b"When I grow up, I want to be a watermelon",
        "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        "BTBZMqHH6r4Tts7J_aSIgg", salt=W.b64decode("DGv6ra1nlYgDCS1FRnbzlw"), sender=sender,
    )
    assert W.b64encode(body) == (
        "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_"
        "yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
    )


def test_every_message_uses_a_fresh_key_and_salt_and_round_trips() -> None:
    browser = Browser()
    text = "জরুরি SOS: সেফটি ট্যাব দেখুন".encode()
    first, second = W.encrypt(text, browser.p256dh, browser.auth), W.encrypt(text, browser.p256dh, browser.auth)
    assert first[:16] != second[:16] and first[21:86] != second[21:86]  # salt and sender key differ
    assert W.decrypt(first, browser.key, browser.auth) == text
    with pytest.raises(ValueError):
        W.encrypt(b"x" * (W.MAX_PLAINTEXT + 1), browser.p256dh, browser.auth)
    with pytest.raises(W.PushKeyError):
        W.encrypt(b"x", browser.p256dh, W.b64encode(b"short"))
    with pytest.raises(W.PushKeyError):
        W.encrypt(b"x", W.b64encode(b"\x04" + b"\x01" * 64), browser.auth)  # not a point on the curve


def test_vapid_token_is_es256_for_the_push_origin_and_short_lived() -> None:
    vapid = W.Vapid.load(PUBLIC, PRIVATE, "mailto:security@abhijatri.app")
    now = time.time()
    header = vapid.authorization(FCM + "abc", now=now)
    token = header.split("t=")[1].split(",")[0]
    assert header.endswith(f"k={PUBLIC}")
    public = W.public_key(W.b64decode(PUBLIC))
    claims = jwt.decode(token, public, algorithms=["ES256"], audience="https://fcm.googleapis.com")
    assert claims["sub"] == "mailto:security@abhijatri.app" and now < claims["exp"] <= now + 12 * 3600 + 1
    assert jwt.get_unverified_header(token)["typ"] == "JWT"


def test_key_pairs_must_match_and_come_in_twos() -> None:
    other_public, _ = W.generate_keys()
    with pytest.raises(W.PushKeyError):
        W.Vapid.load(other_public, PRIVATE, "mailto:a@b.c")
    with pytest.raises(W.PushKeyError):
        W.Vapid.load(PUBLIC, PRIVATE, "a@b.c")
    assert W.public_for(PRIVATE) == PUBLIC
    with pytest.raises(ValueError, match="together"):
        Settings(app_env="test", vapid_public_key=PUBLIC)
    with pytest.raises(ValueError, match="does not belong"):
        Settings(app_env="test", vapid_public_key=other_public, vapid_private_key=PRIVATE)


@pytest.mark.parametrize("endpoint", [
    "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://web.push.apple.com/QF", "https://wns2-par02p.notify.windows.com/w/?token=x",
])
def test_known_push_services_are_accepted(endpoint: str) -> None:
    assert W.check_endpoint(endpoint).startswith("https://")


@pytest.mark.parametrize("endpoint", [
    "http://fcm.googleapis.com/fcm/send/x",  # not https
    "https://fcm.googleapis.com.evil.example/x",  # suffix trick
    "https://evilfcm.googleapis.com.example/x",
    "https://169.254.169.254/latest/meta-data",  # cloud metadata
    "https://localhost/x",
    "https://user:pass@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:8443/x",
    "https://example.com/" + "a" * 1000,
])
def test_anything_else_is_refused_so_the_server_cannot_be_aimed_elsewhere(endpoint: str) -> None:
    with pytest.raises(ValueError):
        W.check_endpoint(endpoint)


# ---------------------------------------------------------------- subscriptions (PostgreSQL)


@pytest.mark.integration
def test_subscribe_refresh_move_and_unsubscribe(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, keys: None) -> None:
    first = verified(client, postgres_session, fake, "push-1@example.com", "203.0.113.60")
    second = verified(client, postgres_session, fake, "push-2@example.com", "203.0.113.61")
    status = first.get("/api/v1/me/push-subscriptions").json()
    assert status["enabled"] is True and status["public_key"] == PUBLIC and status["subscriptions"] == 0
    assert "tour.sos" in status["kinds"]
    browser = Browser()
    made = first.post("/api/v1/me/push-subscriptions", json=browser.subscription())
    assert made.status_code == 201 and made.json()["created"] is True
    again = first.post("/api/v1/me/push-subscriptions", json=browser.subscription())
    assert again.status_code == 200 and again.json()["id"] == made.json()["id"]
    row = postgres_session.scalar(select(PushSubscription))
    assert row is not None and browser.endpoint.encode() not in row.sealed and row.origin == "https://fcm.googleapis.com"
    # the same browser, now signed in as somebody else: the alerts follow the person at the keyboard
    moved = second.post("/api/v1/me/push-subscriptions", json=browser.subscription())
    assert moved.status_code == 200
    assert first.get("/api/v1/me/push-subscriptions").json()["subscriptions"] == 0
    assert first.request("DELETE", "/api/v1/me/push-subscriptions", json={"endpoint": browser.endpoint}).status_code == 200
    assert second.get("/api/v1/me/push-subscriptions").json()["subscriptions"] == 1  # not theirs to remove
    assert second.request("DELETE", "/api/v1/me/push-subscriptions", json={"endpoint": browser.endpoint}).status_code == 200
    assert second.get("/api/v1/me/push-subscriptions").json()["subscriptions"] == 0


@pytest.mark.integration
def test_bad_subscriptions_are_refused_and_the_oldest_beyond_the_limit_go(
    client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, keys: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    member = verified(client, postgres_session, fake, "push-bad@example.com", "203.0.113.62")
    aimed = Browser("https://169.254.169.254/")
    refused = member.post("/api/v1/me/push-subscriptions", json=aimed.subscription())
    assert refused.status_code == 422 and refused.json()["error"]["field_errors"] == [{"field": "endpoint", "code": "NOT_A_PUSH_SERVICE"}]
    broken = Browser().subscription()
    broken["keys"]["p256dh"] = "B" + "A" * 86
    assert member.post("/api/v1/me/push-subscriptions", json=broken).json()["error"]["field_errors"] == [{"field": "keys.p256dh", "code": "INVALID_VALUE"}]
    assert member.post("/api/v1/me/push-subscriptions", json={"endpoint": FCM + "x"}).status_code == 422
    monkeypatch.setenv("PUSH_MAX_SUBSCRIPTIONS", "2")
    get_settings.cache_clear()
    for _ in range(3):
        assert member.post("/api/v1/me/push-subscriptions", json=Browser().subscription()).status_code == 201
    assert member.get("/api/v1/me/push-subscriptions").json()["subscriptions"] == 2


@pytest.mark.integration
def test_push_is_off_without_keys_or_without_the_flag(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, monkeypatch: pytest.MonkeyPatch) -> None:
    member = verified(client, postgres_session, fake, "push-off@example.com", "203.0.113.63")
    monkeypatch.delenv("VAPID_PUBLIC_KEY", raising=False)
    monkeypatch.delenv("VAPID_PRIVATE_KEY", raising=False)
    monkeypatch.setattr(Settings, "model_config", {**Settings.model_config, "env_file": None})
    get_settings.cache_clear()
    assert member.get("/api/v1/me/push-subscriptions").json() | {"subscriptions": 0} == {"enabled": False, "public_key": None, "subscriptions": 0, "kinds": sorted(push.PUSH_KINDS)}
    assert member.post("/api/v1/me/push-subscriptions", json=Browser().subscription()).status_code == 404
    monkeypatch.setenv("VAPID_PUBLIC_KEY", PUBLIC)
    monkeypatch.setenv("VAPID_PRIVATE_KEY", PRIVATE)
    monkeypatch.setenv("FEATURE_FLAGS", "tours_core")
    get_settings.cache_clear()
    assert member.post("/api/v1/me/push-subscriptions", json=Browser().subscription()).status_code == 404
    get_settings.cache_clear()


# ---------------------------------------------------------------- delivery (AC-TM-18)


@pytest.mark.integration
def test_an_sos_reaches_every_subscribed_member_in_the_same_worker_pass(
    client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, keys: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner = verified(client, postgres_session, fake, "sos-owner@example.com", "203.0.113.64")
    mate = verified(client, postgres_session, fake, "sos-mate@example.com", "203.0.113.65")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    services = PushServices()
    monkeypatch.setattr(push, "http_sender", lambda transport=None: services)
    sessions = sessionmaker(bind=postgres_session.get_bind(), expire_on_commit=False)
    while worker.run_once(sessions, None)["events"]:  # the tour's earlier events, before anyone subscribed
        pass
    phone, laptop = Browser(), Browser("https://updates.push.services.mozilla.com/wpush/v2/")
    assert owner.post("/api/v1/me/push-subscriptions", json=phone.subscription()).status_code == 201
    assert owner.post("/api/v1/me/push-subscriptions", json=laptop.subscription()).status_code == 201
    assert services.received == []
    assert mate.post(f"/api/v1/tours/{tour['public_id']}/sos", json={"message": "Twisted ankle near the waterfall"}).status_code == 201
    started = time.monotonic()
    result = worker.run_once(sessions, None)
    assert result["pushes"] == 2 and time.monotonic() - started < 30  # AC-TM-18, without the network
    by_endpoint = {endpoint: (headers, body) for endpoint, headers, body in services.received}
    headers, body = by_endpoint[phone.endpoint]
    shown = phone.read(body)
    assert shown["kind"] == "tour.sos" and shown["urgent"] is True and shown["url"] == f"/tours/{tour['public_id']}/safety"
    assert shown["title_en"] == "Emergency SOS" and "999" in shown["body_en"] and "waterfall" not in json.dumps(shown)  # the SOS text stays in the app
    assert headers["Urgency"] == "high" and headers["TTL"] == "3600" and headers["Content-Encoding"] == "aes128gcm"
    assert headers["Authorization"].startswith("vapid t=")
    assert laptop.read(by_endpoint[laptop.endpoint][1])["tag"] == shown["tag"]
    assert worker.run_once(sessions, None)["pushes"] == 0  # sent once


@pytest.mark.integration
def test_retry_gone_and_failed_subscriptions(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue, keys: None, monkeypatch: pytest.MonkeyPatch) -> None:
    owner = verified(client, postgres_session, fake, "retry-owner@example.com", "203.0.113.66")
    mate = verified(client, postgres_session, fake, "retry-mate@example.com", "203.0.113.67")
    tour = create_and_publish(owner, destination(postgres_session), minimum=2)
    join_and_approve(owner, mate, tour["public_id"])
    services = PushServices()
    monkeypatch.setattr(push, "http_sender", lambda transport=None: services)
    sessions = sessionmaker(bind=postgres_session.get_bind(), expire_on_commit=False)
    while worker.run_once(sessions, None)["events"]:
        pass
    busy, dropped = Browser(), Browser()
    for browser in (busy, dropped):
        assert owner.post("/api/v1/me/push-subscriptions", json=browser.subscription()).status_code == 201
    assert mate.post(f"/api/v1/tours/{tour['public_id']}/sos", json={}).status_code == 201
    worker.process_event(sessions, worker.claim_events(sessions)[0])

    def answer(endpoint: str, headers: dict[str, str], body: bytes) -> tuple[int | None, dict[str, str]]:
        services.received.append((endpoint, headers, body))
        return (503 if endpoint == busy.endpoint else 410), {}

    assert push.send_due(sessions, answer) == 0
    postgres_session.expire_all()
    rows = postgres_session.scalars(select(PushDelivery)).all()
    assert len(rows) == 1 and rows[0].status == "queued" and rows[0].last_status == 503  # the busy one waits
    assert rows[0].next_attempt_at > datetime.now(UTC) + timedelta(seconds=20)
    assert postgres_session.scalar(select(func.count()).select_from(PushSubscription)) == 1  # the dropped one is gone
    assert push.send_due(sessions, answer) == 0  # not due yet
    later = datetime.now(UTC) + timedelta(hours=1)
    assert push.send_due(sessions, services, now=later) == 1
    postgres_session.expire_all()
    assert postgres_session.scalars(select(PushDelivery.status)).all() == ["sent"]
    assert postgres_session.scalar(select(PushSubscription.last_ok_at)) is not None


def test_payload_drops_long_bodies_but_keeps_the_wake_up() -> None:
    from app.models import Notification

    notification = Notification(id=uuid.uuid4(), kind="tour.sos", title_bn="জরুরি", title_en="SOS", body_bn="অ" * 600, body_en="x" * 600, link="/tours/T/safety")
    assert len(push.payload(notification)) <= W.MAX_PLAINTEXT
    small = Notification(id=uuid.uuid4(), kind="tour.cancelled", title_bn="বাতিল", title_en="Cancelled", body_bn="ছোট", body_en="short", link=None)
    assert json.loads(push.payload(small))["body_en"] == "short" and json.loads(push.payload(small))["url"] == "/account/notifications"


assert webpush.RECORD_SIZE == 4096
