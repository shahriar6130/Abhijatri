"""Invitations to standalone ledgers (Features/Cost-Splitter-System-Design.md 12.4, 14.7).

- A token is 256 random bits (43 base64url characters), returned **once** at creation. Only its SHA-256
  is stored; the share link carries it in the URL fragment (``/ledgers/join#<token>``), and the page posts
  it in a request body, so it reaches no server log.
- ``LINK`` invitations admit up to ``max_uses`` people; ``PERSONAL`` ones are single-use and claim a
  placeholder, keeping all of its history (CS-A2).
- Every invalid token (unknown, expired, revoked, used up) gives the same ``404 INVITATION_INVALID``, so
  tokens cannot be probed. Accepting is rate-limited per member by the route.
- Tour-linked ledgers refuse invitations: people join them through the tour.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.ledgers import feed, policy
from app.ledgers import names as names_module
from app.ledgers.models import Ledger, LedgerInvitation, LedgerParticipant, utcnow
from app.ledgers.service import Actor, _new_participant, _writable, invalid, names_for, summary
from app.models import User

INVITATIONS_PER_DAY = 20


def _hash(token: str) -> bytes:
    return hashlib.sha256(token.encode("ascii", "ignore")).digest()


def invitation_view(row: LedgerInvitation, names: dict[uuid.UUID, str]) -> dict[str, Any]:
    now = utcnow()
    state = "REVOKED" if row.revoked_at else ("EXPIRED" if row.expires_at <= now else ("USED_UP" if row.uses >= row.max_uses else "ACTIVE"))
    return {
        "id": str(row.id),
        "kind": row.kind,
        "state": state,
        "uses": row.uses,
        "max_uses": row.max_uses,
        "expires_at": row.expires_at.isoformat(),
        "placeholder_participant_id": str(row.placeholder_participant_id) if row.placeholder_participant_id else None,
        "placeholder_label": names.get(row.placeholder_participant_id) if row.placeholder_participant_id else None,
        "created_at": row.created_at.isoformat(),
    }


def create(session: Session, actor: Actor, body: Any) -> dict[str, Any]:
    ledger = actor.ledger
    policy.require(actor.role, "ledger.invite")
    if ledger.kind == "TOUR":
        raise ApiError("TOUR_LEDGER_USES_TOUR_MEMBERSHIP")
    _writable(actor)
    today = session.scalar(
        select(func.count()).select_from(LedgerInvitation).where(LedgerInvitation.ledger_id == ledger.id, LedgerInvitation.created_at >= utcnow() - timedelta(days=1))
    ) or 0
    if today >= INVITATIONS_PER_DAY:
        raise ApiError("RATE_LIMITED", headers={"Retry-After": "3600"})  # 14.6: 20 per day per ledger
    placeholder_id = None
    if body.kind == "PERSONAL":
        placeholder = session.get(LedgerParticipant, body.placeholder_participant_id) if body.placeholder_participant_id else None
        if placeholder is None or placeholder.ledger_id != ledger.id or placeholder.kind != "PLACEHOLDER" or placeholder.left_at is not None:
            raise invalid("placeholder_participant_id")
        placeholder_id = placeholder.id
        max_uses = 1
    else:
        if body.placeholder_participant_id is not None:
            raise invalid("placeholder_participant_id")
        max_uses = body.max_uses or 10
    token = secrets.token_urlsafe(32)
    row = LedgerInvitation(
        ledger_id=ledger.id,
        kind=body.kind,
        token_hash=_hash(token),
        placeholder_participant_id=placeholder_id,
        max_uses=max_uses,
        expires_at=utcnow() + timedelta(days=body.expires_in_days or policy.INVITATION_DAYS),
        created_by=actor.me.id,
    )
    session.add(row)
    session.flush()
    feed.bump(session, ledger, "invitation.created", actor=actor.me.id, subject=row.id)
    names = names_for(session, list(session.scalars(select(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger.id))))
    return {"invitation_id": str(row.id), "token": token, "expires_at": row.expires_at.isoformat(), "invitation": invitation_view(row, names)}


def list_for(session: Session, actor: Actor) -> dict[str, Any]:
    policy.require(actor.role, "ledger.invite")
    rows = list(session.scalars(select(LedgerInvitation).where(LedgerInvitation.ledger_id == actor.ledger.id).order_by(LedgerInvitation.created_at.desc()).limit(100)))
    names = names_for(session, list(session.scalars(select(LedgerParticipant).where(LedgerParticipant.ledger_id == actor.ledger.id))))
    return {"items": [invitation_view(r, names) for r in rows]}


def revoke(session: Session, actor: Actor, invitation_id: uuid.UUID) -> dict[str, Any]:
    policy.require(actor.role, "ledger.invite")
    row = session.scalars(select(LedgerInvitation).where(LedgerInvitation.id == invitation_id, LedgerInvitation.ledger_id == actor.ledger.id).with_for_update()).first()
    if row is None:
        raise ApiError("NOT_FOUND")
    if row.revoked_at is not None:
        raise ApiError("INVALID_TRANSITION")
    row.revoked_at = utcnow()
    feed.bump(session, actor.ledger, "invitation.revoked", actor=actor.me.id, subject=row.id)
    session.flush()
    return {"invitation": invitation_view(row, {})}


def _usable(session: Session, token: str, *, lock: bool) -> LedgerInvitation:
    query = select(LedgerInvitation).where(LedgerInvitation.token_hash == _hash(token))
    if lock:
        query = query.with_for_update()
    row = session.scalars(query).first()
    if row is None or row.revoked_at is not None or row.expires_at <= utcnow() or row.uses >= row.max_uses:
        raise ApiError("INVITATION_INVALID")
    return row


def preview(session: Session, token: str) -> dict[str, Any]:
    """The ledger title and the inviter's first name, nothing else (12.2)."""
    if not policy.feature_on():
        raise ApiError("NOT_FOUND")
    row = _usable(session, token, lock=False)
    ledger = session.get(Ledger, row.ledger_id)
    if ledger is None or ledger.kind != "STANDALONE":
        raise ApiError("INVITATION_INVALID")
    people = [p for p in (session.get(LedgerParticipant, row.created_by) if row.created_by else None, session.get(LedgerParticipant, row.placeholder_participant_id) if row.placeholder_participant_id else None) if p]
    names = names_for(session, people)
    return {
        "ledger_title": ledger.title,
        "inviter_first_name": names.get(row.created_by) if row.created_by else None,
        "kind": row.kind,
        "placeholder_label": names.get(row.placeholder_participant_id) if row.placeholder_participant_id else None,
        "ledger_state": ledger.state,
    }


def accept(session: Session, user: User, token: str) -> dict[str, Any]:
    """Join, or claim a placeholder. Locks the ledger first, then the invitation (11.6)."""
    if not policy.feature_on():
        raise ApiError("NOT_FOUND")
    peek = _usable(session, token, lock=False)
    ledger = session.scalars(select(Ledger).where(Ledger.id == peek.ledger_id).with_for_update()).first()
    row = _usable(session, token, lock=True)
    if ledger is None or row.ledger_id != ledger.id:
        raise ApiError("INVITATION_INVALID")
    if ledger.kind != "STANDALONE":
        raise ApiError("TOUR_LEDGER_USES_TOUR_MEMBERSHIP")
    if ledger.state != "OPEN":
        raise ApiError("LEDGER_CLOSED")
    existing = session.scalars(select(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger.id, LedgerParticipant.user_id == user.id).with_for_update()).first()
    if existing is not None and existing.left_at is None:
        raise ApiError("ALREADY_PARTICIPANT")
    first_name = ((user.display_name or "").strip().split(" ")[0] or "Traveller")[:60]
    claimed = False
    if row.kind == "PERSONAL":
        if existing is not None:
            raise ApiError("ALREADY_PARTICIPANT")  # one account cannot hold two rows of the same ledger
        placeholder = session.scalars(select(LedgerParticipant).where(LedgerParticipant.id == row.placeholder_participant_id).with_for_update()).first()
        if placeholder is None or placeholder.kind != "PLACEHOLDER" or placeholder.left_at is not None:
            raise ApiError("INVITATION_INVALID")
        placeholder.kind, placeholder.user_id, placeholder.role = "MEMBER", user.id, "PARTICIPANT"
        # A joining member is never refused for their own name: they become "Rafi (2)" when "Rafi" is taken (#184).
        placeholder.label = names_module.member_label(session, ledger.id, first_name, except_id=placeholder.id)
        placeholder.claimed_from_placeholder_at = utcnow()
        placeholder.updated_at = utcnow()
        participant, claimed = placeholder, True
        kind = "participant.claimed"
    elif existing is not None:
        existing.left_at, existing.include_in_new, existing.updated_at = None, True, utcnow()  # a former participant rejoins
        participant, kind = existing, "participant.rejoined"
    else:
        participant = _new_participant(session, ledger, kind="MEMBER", user_id=user.id, role="PARTICIPANT", label=names_module.member_label(session, ledger.id, first_name))
        kind = "participant.joined"
    row.uses += 1
    session.flush()
    feed.bump(session, ledger, kind, actor=participant.id, subject=participant.id)
    session.flush()
    return {"ledger_id": str(ledger.id), "participant_id": str(participant.id), "claimed_placeholder": claimed, "summary": summary(session, Actor(ledger, participant, policy.PARTICIPANT, user.id))}

