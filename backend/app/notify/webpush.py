"""Web Push without a third-party push library (TM-F27; RFC 8030, RFC 8291, RFC 8292).

- ``encrypt`` is the RFC 8291 ``aes128gcm`` message encryption: an ephemeral P-256 key per message, ECDH with the
  browser's ``p256dh`` key, HKDF with the browser's ``auth`` secret, one AES-128-GCM record.
- ``vapid_authorization`` is the RFC 8292 header: an ES256 JWT for the push service's origin, valid for at most
  12 hours, with the server's public key.
- ``check_endpoint`` accepts only HTTPS endpoints of known browser push services, so a subscription can never make
  the server call an address somebody typed (SSRF).

Keys are base64url without padding, the format browsers and other Web Push libraries use: the public key is the
65-byte uncompressed point, the private key the 32-byte scalar.
"""

import base64
import hashlib
import hmac
import os
import time
from dataclasses import dataclass
from urllib.parse import urlsplit

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

RECORD_SIZE = 4096
MAX_PLAINTEXT = 3800  # one record; push services accept at least 4096 bytes of body
JWT_LIFETIME = 12 * 3600
# Browser push services (Chrome/Edge via FCM, Firefox, Safari, Windows). Matched as the host or a subdomain of it.
PUSH_HOSTS = (
    "fcm.googleapis.com",
    "android.googleapis.com",
    "updates.push.services.mozilla.com",
    "push.services.mozilla.com",
    "web.push.apple.com",
    "push.apple.com",
    "notify.windows.com",
)


class PushKeyError(ValueError):
    """A key or subscription value is not a valid P-256 key of the expected size."""


def b64decode(value: str) -> bytes:
    try:
        return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    except (ValueError, TypeError) as error:
        raise PushKeyError("not base64url") from error


def b64encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _point(public: ec.EllipticCurvePublicKey) -> bytes:
    return public.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def public_key(raw: bytes) -> ec.EllipticCurvePublicKey:
    if len(raw) != 65 or raw[0] != 4:
        raise PushKeyError("expected a 65-byte uncompressed P-256 point")
    try:
        return ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)
    except ValueError as error:
        raise PushKeyError("not a point on P-256") from error


def private_key(raw: bytes) -> ec.EllipticCurvePrivateKey:
    if len(raw) != 32:
        raise PushKeyError("expected a 32-byte P-256 private key")
    try:
        return ec.derive_private_key(int.from_bytes(raw, "big"), ec.SECP256R1())
    except ValueError as error:
        raise PushKeyError("not a valid P-256 private key") from error


def generate_keys() -> tuple[str, str]:
    """A new VAPID key pair as ``(public, private)``, both base64url."""
    key = ec.generate_private_key(ec.SECP256R1())
    return b64encode(_point(key.public_key())), b64encode(key.private_numbers().private_value.to_bytes(32, "big"))


def public_for(private_b64: str) -> str:
    return b64encode(_point(private_key(b64decode(private_b64)).public_key()))


def _hmac(key: bytes, data: bytes) -> bytes:
    return hmac.new(key, data, hashlib.sha256).digest()


def encrypt(plaintext: bytes, ua_public_b64: str, auth_b64: str, *, salt: bytes | None = None,
            sender: ec.EllipticCurvePrivateKey | None = None) -> bytes:
    """RFC 8291 section 3: the request body for one push message. ``salt`` and ``sender`` are for the RFC test."""
    if len(plaintext) > MAX_PLAINTEXT:
        raise ValueError("push payload too large")
    ua_raw, auth = b64decode(ua_public_b64), b64decode(auth_b64)
    if len(auth) != 16:
        raise PushKeyError("the auth secret must be 16 bytes")
    receiver = public_key(ua_raw)
    sender = sender or ec.generate_private_key(ec.SECP256R1())
    salt = salt if salt is not None else os.urandom(16)
    as_raw = _point(sender.public_key())
    shared = sender.exchange(ec.ECDH(), receiver)
    prk_key = _hmac(auth, shared)
    ikm = _hmac(prk_key, b"WebPush: info\x00" + ua_raw + as_raw + b"\x01")
    prk = _hmac(salt, ikm)
    cek = _hmac(prk, b"Content-Encoding: aes128gcm\x00\x01")[:16]
    nonce = _hmac(prk, b"Content-Encoding: nonce\x00\x01")[:12]
    record = AESGCM(cek).encrypt(nonce, plaintext + b"\x02", None)  # 0x02: the last (only) record, no padding
    return salt + RECORD_SIZE.to_bytes(4, "big") + bytes([len(as_raw)]) + as_raw + record


def decrypt(body: bytes, ua_private: ec.EllipticCurvePrivateKey, auth_b64: str) -> bytes:
    """The browser's side, used by tests to prove ``encrypt`` round-trips."""
    salt, idlen = body[:16], body[20]
    as_raw, record = body[21:21 + idlen], body[21 + idlen:]
    ua_raw = _point(ua_private.public_key())
    shared = ua_private.exchange(ec.ECDH(), public_key(as_raw))
    ikm = _hmac(_hmac(b64decode(auth_b64), shared), b"WebPush: info\x00" + ua_raw + as_raw + b"\x01")
    prk = _hmac(salt, ikm)
    cek = _hmac(prk, b"Content-Encoding: aes128gcm\x00\x01")[:16]
    nonce = _hmac(prk, b"Content-Encoding: nonce\x00\x01")[:12]
    padded = AESGCM(cek).decrypt(nonce, record, None)
    return padded.rstrip(b"\x00")[:-1]


def check_endpoint(endpoint: str) -> str:
    """The endpoint's origin, or ``ValueError`` unless it is HTTPS on a known push service with no credentials."""
    if len(endpoint) > 1000:
        raise ValueError("endpoint too long")
    parts = urlsplit(endpoint)
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or parts.username or parts.password or parts.port not in (None, 443):
        raise ValueError("endpoint must be https without credentials or a port")
    if not any(host == allowed or host.endswith("." + allowed) for allowed in PUSH_HOSTS):
        raise ValueError("endpoint is not a known push service")
    return f"https://{host}"


@dataclass(frozen=True)
class Vapid:
    public_b64: str
    private: ec.EllipticCurvePrivateKey
    subject: str

    @classmethod
    def load(cls, public_b64: str, private_b64: str, subject: str) -> "Vapid":
        if public_for(private_b64) != public_b64.rstrip("="):
            raise PushKeyError("VAPID_PUBLIC_KEY does not belong to VAPID_PRIVATE_KEY")
        if not (subject.startswith("mailto:") or subject.startswith("https://")):
            raise PushKeyError("VAPID_SUBJECT must be a mailto: or https: URL")
        return cls(public_b64.rstrip("="), private_key(b64decode(private_b64)), subject)

    def authorization(self, endpoint: str, now: float | None = None) -> str:
        claims = {"aud": check_endpoint(endpoint), "exp": int((now or time.time()) + JWT_LIFETIME), "sub": self.subject}
        token = jwt.encode(claims, self.private, algorithm="ES256", headers={"typ": "JWT"})
        return f"vapid t={token}, k={self.public_b64}"
