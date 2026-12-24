"""Web Push delivery (TM-F27, FR-TM-24, AC-TM-18).

Safety-critical tour notices reach a closed app: ``tour.sos``, ``tour.checkin_requested``, ``tour.confirmed`` and
``tour.cancelled``. The in-app notification is still the record; a push is only a wake-up.

1. ``queue`` runs inside the outbox transaction that creates the notification: one ``push_deliveries`` row per
   subscription of the recipient (unique per notification and subscription, so a re-processed event adds none).
2. ``send_due`` claims due rows with ``FOR UPDATE SKIP LOCKED``, commits, then calls the push services with no
   transaction open, and records the outcome. The worker runs it every pass (2 s by default), well inside the
   30-second target of AC-TM-18.

Outcomes: 2xx sent; 404 or 410 the browser dropped the subscription, so it is deleted; 429, 5xx or a network
error is retried (30 s, 2, 10, 30 min, honouring ``Retry-After`` up to an hour); anything else fails. A
subscription that fails five pushes in a row is deleted. Every push carries the notification id as its ``tag``, so
the rare duplicate after a crash replaces the first one on screen instead of showing twice.
"""

import json
import logging
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Any

import httpx
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import crypto, fieldcrypt
from app.config import get_settings
from app.errors import ApiError
from app.models import Notification, PushDelivery, PushSubscription
from app.notify import webpush

logger = logging.getLogger(__name__)

SessionFactory = Callable[[], Session]
Sender = Callable[[str, dict[str, str], bytes], tuple[int | None, dict[str, str]]]

ENDPOINT_LABEL = "abhijatri:push-endpoint:v1"
# kind -> (Urgency header, TTL seconds). SOS and check-ins are useless after an hour; the rest keep a day.
PUSH_KINDS: dict[str, tuple[str, int]] = {
    "tour.sos": ("high", 3600),
    "tour.checkin_requested": ("high", 3600),
    "tour.confirmed": ("normal", 86400),
    "tour.cancelled": ("normal", 86400),
}
RETRY_DELAYS = (30, 120, 600, 1800)
MAX_ATTEMPTS = len(RETRY_DELAYS) + 1
MAX_FAILURES = 5
LEASE = timedelta(minutes=2)
BATCH = 50


def _now() -> datetime:
    return datetime.now(UTC)


@lru_cache(maxsize=4)
def _vapid(public: str, private: str, subject: str) -> webpush.Vapid:
    return webpush.Vapid.load(public, private, subject)


def vapid() -> webpush.Vapid | None:
    settings = get_settings()
    if not (settings.vapid_public_key and settings.vapid_private_key):
        return None
    return _vapid(settings.vapid_public_key, settings.vapid_private_key, settings.vapid_subject)


def enabled() -> bool:
    return "web_push" in get_settings().enabled_features and vapid() is not None


def _aad(subscription_id: uuid.UUID) -> str:
    return f"push_subscription:{subscription_id}"


def _find(session: Session, endpoint: str) -> PushSubscription | None:
    hashes = [value for _, value in crypto.candidate_digests(ENDPOINT_LABEL, endpoint)]
    return session.scalar(select(PushSubscription).where(PushSubscription.endpoint_hash.in_(hashes)).with_for_update())


def _invalid(field: str, code: str = "INVALID_VALUE") -> ApiError:
    return ApiError("VALIDATION_FAILED", field_errors=[{"field": field, "code": code}])


def subscribe(session: Session, user_id: uuid.UUID, endpoint: str, p256dh: str, auth: str) -> tuple[PushSubscription, bool]:
    """Store or refresh a browser subscription. Returns ``(row, created)``.

    One endpoint is one browser: if another account signed in on it before, the subscription moves to this one,
    so a shared computer never shows the previous person's alerts. The oldest subscriptions beyond the limit go.
    """
    try:
        origin = webpush.check_endpoint(endpoint)
    except ValueError as error:
        raise _invalid("endpoint", "NOT_A_PUSH_SERVICE") from error
    try:
        webpush.public_key(webpush.b64decode(p256dh))
    except webpush.PushKeyError as error:
        raise _invalid("keys.p256dh") from error
    try:
        if len(webpush.b64decode(auth)) != 16:
            raise _invalid("keys.auth")
    except webpush.PushKeyError as error:
        raise _invalid("keys.auth") from error
    secret = json.dumps({"endpoint": endpoint, "p256dh": p256dh, "auth": auth})
    row = _find(session, endpoint)
    created = row is None
    if row is None:
        row = PushSubscription(id=uuid.uuid4(), user_id=user_id, origin=origin, created_at=_now())
        session.add(row)
    row.user_id, row.origin, row.failures = user_id, origin, 0
    row.endpoint_hash = crypto.digest(ENDPOINT_LABEL, crypto.current_key_id(), endpoint)
    row.sealed = fieldcrypt.seal(secret, aad=_aad(row.id))
    session.flush()
    limit = get_settings().push_max_subscriptions
    extra = session.scalars(
        select(PushSubscription.id).where(PushSubscription.user_id == user_id)
        .order_by(PushSubscription.created_at.desc(), PushSubscription.id.desc()).offset(limit)
    ).all()
    if extra:
        session.execute(delete(PushSubscription).where(PushSubscription.id.in_(extra)))
    return row, created


def unsubscribe(session: Session, user_id: uuid.UUID, endpoint: str) -> bool:
    row = _find(session, endpoint)
    if row is None or row.user_id != user_id:
        return False  # never reveal whether somebody else's browser is subscribed
    session.delete(row)
    return True


def count(session: Session, user_id: uuid.UUID) -> int:
    return session.scalar(select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user_id)) or 0


def queue(session: Session, notification_id: uuid.UUID, recipient: uuid.UUID, kind: str, now: datetime) -> int:
    """Called in the outbox transaction. Returns how many pushes it queued."""
    if kind not in PUSH_KINDS or not enabled():
        return 0
    queued = 0
    for subscription_id in session.scalars(select(PushSubscription.id).where(PushSubscription.user_id == recipient)).all():
        queued += session.execute(
            insert(PushDelivery)
            .values(id=uuid.uuid4(), notification_id=notification_id, subscription_id=subscription_id, status="queued", next_attempt_at=now)
            .on_conflict_do_nothing(constraint="uq_push_deliveries_identity")
            .returning(PushDelivery.id)
        ).first() is not None
    return queued


def payload(notification: Notification) -> bytes:
    """What the service worker shows: both languages, the in-app link and the notification id as the tag."""
    body: dict[str, Any] = {
        "id": str(notification.id), "kind": notification.kind, "tag": str(notification.id),
        "title_bn": notification.title_bn, "title_en": notification.title_en,
        "body_bn": notification.body_bn, "body_en": notification.body_en,
        "url": notification.link or "/account/notifications", "urgent": PUSH_KINDS.get(notification.kind, ("normal", 0))[0] == "high",
    }
    data = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(data) > webpush.MAX_PLAINTEXT:  # the app shows the full text; the push only has to wake it
        body["body_bn"] = body["body_en"] = ""
        data = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return data


def http_sender(transport: httpx.BaseTransport | None = None) -> Sender:
    def send(endpoint: str, headers: dict[str, str], body: bytes) -> tuple[int | None, dict[str, str]]:
        try:
            with httpx.Client(timeout=10, transport=transport, follow_redirects=False) as client:
                response = client.post(endpoint, headers=headers, content=body)
                return response.status_code, dict(response.headers)
        except httpx.HTTPError as error:
            logger.warning("push send failed: %s", type(error).__name__)
            return None, {}

    return send


def _claim(sessions: SessionFactory, now: datetime) -> list[uuid.UUID]:
    with sessions() as session:
        rows = session.scalars(
            select(PushDelivery)
            .where(or_(
                and_(PushDelivery.status == "queued", PushDelivery.next_attempt_at <= now),
                and_(PushDelivery.status == "sending", PushDelivery.lease_until < now),
            ))
            .order_by(PushDelivery.next_attempt_at)
            .limit(BATCH)
            .with_for_update(skip_locked=True)
        ).all()
        for row in rows:
            row.status, row.lease_until, row.attempts = "sending", now + LEASE, row.attempts + 1
        session.commit()
        return [row.id for row in rows]


def _retry_after(headers: dict[str, str]) -> int | None:
    value = {k.lower(): v for k, v in headers.items()}.get("retry-after")
    if value and value.strip().isdigit():
        return min(int(value), 3600)
    return None


def send_due(sessions: SessionFactory, sender: Sender | None = None, now: datetime | None = None) -> int:
    """Send due pushes. Returns how many push services accepted."""
    keys = vapid()
    if keys is None:
        return 0
    send = sender or http_sender()
    sent = 0
    for delivery_id in _claim(sessions, now or _now()):
        with sessions() as session:
            delivery = session.get(PushDelivery, delivery_id)
            notification = session.get(Notification, delivery.notification_id) if delivery else None
            subscription = session.get(PushSubscription, delivery.subscription_id) if delivery else None
            if delivery is None or notification is None or subscription is None:
                continue
            subscription_id = subscription.id
            secret = json.loads(fieldcrypt.open_text(subscription.sealed, aad=_aad(subscription_id)) or "{}")
            endpoint = secret["endpoint"]
            urgency, ttl = PUSH_KINDS.get(notification.kind, ("normal", 86400))
            message = payload(notification)
            session.commit()  # no transaction is held across the network call
            headers = {
                "Authorization": keys.authorization(endpoint), "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream", "TTL": str(ttl), "Urgency": urgency,
            }
            status, response_headers = send(endpoint, headers, webpush.encrypt(message, secret["p256dh"], secret["auth"]))
            moment = _now()
            delivery = session.get(PushDelivery, delivery_id, with_for_update=True)
            subscription = session.get(PushSubscription, subscription_id, with_for_update=True)
            if delivery is None or subscription is None:  # the person unsubscribed meanwhile
                session.commit()
                continue
            delivery.last_status, delivery.lease_until = status, None
            if status is not None and 200 <= status < 300:
                delivery.status, delivery.sent_at = "sent", moment
                subscription.last_ok_at, subscription.failures = moment, 0
                sent += 1
            elif status in (404, 410):
                session.delete(subscription)  # the browser dropped it; its deliveries go with it
            elif (status is None or status == 429 or status >= 500) and delivery.attempts < MAX_ATTEMPTS:
                wait = _retry_after(response_headers) or RETRY_DELAYS[min(delivery.attempts, len(RETRY_DELAYS)) - 1]
                delivery.status, delivery.next_attempt_at = "queued", moment + timedelta(seconds=wait)
            else:
                delivery.status = "failed"
                subscription.failures += 1
                if status in (401, 403):
                    logger.error("push service refused the VAPID credentials (%s)", status)
                if subscription.failures >= MAX_FAILURES:
                    session.delete(subscription)
            session.commit()
    return sent
