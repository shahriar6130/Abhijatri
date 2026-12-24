"""The Cost Splitter service (Features/Cost-Splitter-System-Design.md 7, 10.4, 11.6, 12, 13).

One service for standalone and tour-linked ledgers (constraint 5). Every write:

1. locks the ledger row (``SELECT ... FOR UPDATE``), so writes are serialised per ledger and ``seq`` is
   totally ordered (11.6);
2. checks participation (404 for strangers), the role (14.2) and the state;
3. validates the input with the engine (integer paisa, 11.3) before inserting anything;
4. writes the change, an expense revision or settlement event where one applies, one ``ledger_events``
   row, and any notification through the outbox, all in the caller's transaction.

Balances are computed on read from aggregated SQL (B10) and the pure engine; nothing derived is stored.
"""

from __future__ import annotations

import base64
import hashlib
import json
import re
import unicodedata
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.ledgers import engine, feed, names, policy, tour_link
from app.ledgers.models import (
    CATEGORIES,
    FORMER_LABEL,
    LEGACY_CATEGORIES,
    Ledger,
    LedgerCorrection,
    LedgerCorrectionApproval,
    LedgerEvent,
    LedgerExpense,
    LedgerExpensePayer,
    LedgerExpenseRevision,
    LedgerExpenseShare,
    LedgerParticipant,
    LedgerSettlement,
    LedgerSettlementEvent,
    utcnow,
)
from app.models import User
from app.notify import events as notify
from app.planner import rules as planner_rules
from app.planner import texts as planner_texts

NOTICE = {
    "bn": "অভিযাত্রী কখনো টাকা লেনদেন, জমা বা চায় না। অ্যাপের বাইরে (বিকাশ, নগদ, নগদ টাকা) পরিশোধ করুন; যিনি টাকা পেয়েছেন তিনি নিশ্চিত করলে তবেই তা হিসাবে ধরা হয়।",
    "en": "Abhijatri never moves, holds or asks for money. Pay each other outside the app (bKash, Nagad, cash); a payment counts once the person who received it confirms it.",
}
LEGACY_LABELS = {
    "TRANSPORT": ("যাতায়াত", "Transport"),
    "STAY": ("থাকার জায়গা", "Accommodation"),
    "FOOD": ("খাবার", "Food"),
    "ENTRY": ("প্রবেশ ফি ও অনুমতি", "Entry fees and permits"),
    "OTHER": ("অন্যান্য", "Other"),
}
ACCOUNT_NUMBER = re.compile(r"(?:\d[\s\-.]?){10}\d")  # 11+ digits in a row: a bKash or bank number (14.1)
_BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
DIGEST_WINDOW_SECONDS = 1800  # 10.10: at most one digest per ledger and person per 30 minutes


# ---------------------------------------------------------------- small helpers


def invalid(field_name: str, code: str = "INVALID_VALUE") -> ApiError:
    return ApiError("VALIDATION_FAILED", field_errors=[{"field": field_name, "code": code}])


def _input(error: engine.InputError) -> ApiError:
    return invalid(error.field, error.code)


def clean_text(value: str | None, field_name: str, *, minimum: int, maximum: int, required: bool = True) -> str | None:
    """NFC, trimmed, length-limited text (14.3). Control characters are refused."""
    if value is None or not value.strip():
        if required:
            raise invalid(field_name, "REQUIRED")
        return None
    text = unicodedata.normalize("NFC", value).strip()
    if any(unicodedata.category(ch) == "Cc" and ch not in "\n\t" for ch in text):
        raise invalid(field_name)
    if len(text) < minimum:
        raise invalid(field_name, "TOO_SHORT")
    if len(text) > maximum:
        raise invalid(field_name, "TOO_LONG")
    return text


def category_label(category: str) -> dict[str, str]:
    if category in LEGACY_LABELS:
        bn, en = LEGACY_LABELS[category]
        return {"bn": bn, "en": en}
    text = planner_texts.CATEGORY[planner_rules.Category(category)]
    return {"bn": text["bn"], "en": text["en"]}


def _iso(value: datetime | date | None) -> str | None:
    return value.isoformat() if value is not None else None


def _fingerprint(payload: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()


def _cursor(created_at: datetime, row_id: uuid.UUID) -> str:
    return base64.urlsafe_b64encode(f"{created_at.isoformat()}|{row_id}".encode()).decode().rstrip("=")


def _uncursor(value: str | None) -> tuple[datetime, uuid.UUID] | None:
    if not value:
        return None
    try:
        raw = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4)).decode()
        stamp, row_id = raw.split("|", 1)
        return datetime.fromisoformat(stamp), uuid.UUID(row_id)
    except (ValueError, UnicodeDecodeError) as error:
        raise invalid("after") from error


def _notify(session: Session, topic: str, ledger: Ledger, payload: dict[str, Any], *, dedupe_key: str | None = None) -> None:
    body = {"ledger_id": str(ledger.id), "ledger_title": ledger.title, **payload}
    notify.emit(session, topic, ledger.id, body, aggregate_type="ledger", aggregate_version=ledger.seq, dedupe_key=dedupe_key)


def _digest_key(topic: str, ledger_id: uuid.UUID, user_id: uuid.UUID) -> str:
    window = int(utcnow().timestamp()) // DIGEST_WINDOW_SECONDS
    return f"{topic}:{ledger_id}:{user_id}:{window}"


# ---------------------------------------------------------------- access (14.2)


@dataclass
class Actor:
    ledger: Ledger
    me: LedgerParticipant
    role: str
    user_id: uuid.UUID

    @property
    def former(self) -> bool:
        return self.role == policy.FORMER


def _load_ledger(session: Session, ledger_id: uuid.UUID, *, lock: bool) -> Ledger:
    query = select(Ledger).where(Ledger.id == ledger_id)
    if lock:
        query = query.with_for_update()
    ledger = session.scalars(query).first()
    if ledger is None:
        raise ApiError("NOT_FOUND")
    return ledger


def open_ledger(session: Session, user_id: uuid.UUID, ledger_id: uuid.UUID, *, lock: bool = False) -> Actor:
    """The participant gate. Strangers, and former participants past their window (CS-A6), get 404."""
    if not policy.feature_on():
        raise ApiError("NOT_FOUND")
    ledger = _load_ledger(session, ledger_id, lock=lock)
    me = session.scalars(
        select(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger.id, LedgerParticipant.user_id == user_id)
    ).first()
    if me is None:
        raise ApiError("NOT_FOUND")
    if ledger.kind == "TOUR" and not tour_link.viewer_allowed(session, user_id, ledger.tour_id):
        raise ApiError("NOT_FOUND")  # the tour's Verified Member and adult gates (7.1.3)
    role = policy.role_of(me.role, me.left_at)
    if role == policy.FORMER:
        balance = load_state(session, ledger).position(me.id).balance
        if not policy.former_may_see(ledger.closed_at, balance):
            raise ApiError("NOT_FOUND")
    return Actor(ledger=ledger, me=me, role=role, user_id=user_id)


def _writable(actor: Actor) -> None:
    if actor.ledger.state != "OPEN":
        raise ApiError("LEDGER_CLOSED")


def _check_version(current: int, expected: int | None) -> None:
    if expected is not None and expected != current:
        raise ApiError("STALE_VERSION", details={"current": current})


# ---------------------------------------------------------------- state: participants and balances


@dataclass
class State:
    ledger: Ledger
    participants: list[LedgerParticipant]
    names: dict[uuid.UUID, str]
    table: dict[str, engine.Position]
    guardian_of: dict[str, str]
    pending: list[LedgerSettlement] = field(default_factory=list)
    raw_shares: dict[str, int] = field(default_factory=dict)  # a companion's own share, shown under the companion

    @property
    def by_id(self) -> dict[uuid.UUID, LedgerParticipant]:
        return {p.id: p for p in self.participants}

    def position(self, participant_id: uuid.UUID) -> engine.Position:
        return self.table.get(str(participant_id), engine.Position())

    @property
    def net(self) -> dict[str, int]:
        return {pid: p.balance for pid, p in self.table.items() if pid not in self.guardian_of}

    @property
    def order(self) -> dict[str, int]:
        return {str(p.id): p.position for p in self.participants}

    def transfers(self) -> tuple[list[engine.Transfer], bool]:
        return engine.minimise_transfers(self.net, self.order)


def names_for(session: Session, participants: list[LedgerParticipant]) -> dict[uuid.UUID, str]:
    """First names of members as they are now; the stored label for placeholders, companions and anyone
    whose account is gone ("Former participant", CS-A7). Never two identical names in one ledger (#184)."""
    return names.display_names(session, participants)


def load_state(session: Session, ledger: Ledger) -> State:
    """Aggregated SQL (B10): one query each for paid, shares and settlements, then the engine."""
    participants = list(session.scalars(select(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger.id).order_by(LedgerParticipant.position)))
    live = and_(LedgerExpense.ledger_id == ledger.id, LedgerExpense.deleted_at.is_(None))
    paid = {
        str(pid): int(total)
        for pid, total in session.execute(
            select(LedgerExpensePayer.participant_id, func.sum(LedgerExpensePayer.amount_paisa))
            .join(LedgerExpense, LedgerExpense.id == LedgerExpensePayer.expense_id)
            .where(live)
            .group_by(LedgerExpensePayer.participant_id)
        ).tuples()
    }
    shares = {
        str(pid): int(total)
        for pid, total in session.execute(
            select(LedgerExpenseShare.participant_id, func.sum(LedgerExpenseShare.share_paisa))
            .join(LedgerExpense, LedgerExpense.id == LedgerExpenseShare.expense_id)
            .where(live)
            .group_by(LedgerExpenseShare.participant_id)
        ).tuples()
    }
    settlements = [
        engine.SettlementFigures(str(a), str(b), int(total), state)
        for a, b, state, total in session.execute(
            select(LedgerSettlement.from_participant_id, LedgerSettlement.to_participant_id, LedgerSettlement.state, func.sum(LedgerSettlement.amount_paisa))
            .where(LedgerSettlement.ledger_id == ledger.id, LedgerSettlement.state.in_(("CONFIRMED", "PENDING")))
            .group_by(LedgerSettlement.from_participant_id, LedgerSettlement.to_participant_id, LedgerSettlement.state)
        ).tuples()
    ]
    guardian_of = {str(p.id): str(p.responsible_participant_id) for p in participants if p.kind == "COMPANION" and p.responsible_participant_id}
    table = engine.positions([str(p.id) for p in participants], [engine.ExpenseFigures(paid, shares)], settlements, guardian_of)
    pending = list(session.scalars(select(LedgerSettlement).where(LedgerSettlement.ledger_id == ledger.id, LedgerSettlement.state == "PENDING").order_by(LedgerSettlement.created_at)))
    return State(ledger=ledger, participants=participants, names=names_for(session, participants), table=table, guardian_of=guardian_of, pending=pending, raw_shares=shares)


def participant_view(state: State, p: LedgerParticipant, me_id: uuid.UUID | None) -> dict[str, Any]:
    position = state.position(p.id)
    view: dict[str, Any] = {
        "id": str(p.id),
        "label": state.names[p.id],
        "kind": p.kind,
        "role": p.role,
        "active": p.left_at is None,
        "former": p.left_at is not None,
        "account_deleted": p.kind == "MEMBER" and p.user_id is None,
        "position": p.position,
        "include_in_new": p.include_in_new,
        "default_weight": p.default_weight,
        "responsible_participant_id": str(p.responsible_participant_id) if p.responsible_participant_id else None,
        "is_you": me_id is not None and p.id == me_id,
        "paid_paisa": position.paid,
        "share_paisa": position.share,
        "confirmed_sent_paisa": position.confirmed_sent,
        "confirmed_received_paisa": position.confirmed_received,
        "confirmed_balance_paisa": position.balance,
        "confirmed_balance": engine.money(position.balance),
        "pending_incoming_paisa": position.pending_incoming,
        "pending_outgoing_paisa": position.pending_outgoing,
    }
    if p.kind == "COMPANION":
        view["own_share_paisa"] = state.raw_shares.get(str(p.id), 0)
        view["counted_in"] = str(p.responsible_participant_id)
    return view


def settlement_view(s: LedgerSettlement, names: dict[uuid.UUID, str], me_id: uuid.UUID | None) -> dict[str, Any]:
    return {
        "id": str(s.id),
        "client_id": str(s.client_id) if s.client_id else None,
        "state": s.state,
        "from": str(s.from_participant_id),
        "to": str(s.to_participant_id),
        "from_name": names.get(s.from_participant_id),
        "to_name": names.get(s.to_participant_id),
        "amount_paisa": s.amount_paisa,
        "amount": engine.money(s.amount_paisa),
        "method_label": s.method_label,
        "note": s.note,
        "paid_on": _iso(s.paid_on),
        "recorded_by": str(s.recorded_by_participant_id),
        "confirmed_by": str(s.confirmed_by_participant_id) if s.confirmed_by_participant_id else None,
        "confirmed_at": _iso(s.confirmed_at),
        "void_requested_by": str(s.void_requested_by_participant_id) if s.void_requested_by_participant_id else None,
        "version": s.version,
        "created_at": _iso(s.created_at),
        "to_you": me_id is not None and s.to_participant_id == me_id,
        "from_you": me_id is not None and s.from_participant_id == me_id,
    }


def plan_summary(ledger: Ledger) -> dict[str, Any] | None:
    if ledger.plan_source is None:
        return None
    out: dict[str, Any] = {"source": ledger.plan_source, "basis": ledger.budget_basis}
    if ledger.plan_source == "TRIP_BRIEF" and ledger.plan_snapshot:
        total = (ledger.plan_snapshot.get("total") or {})
        out |= {"basis": "GROUP_PER_TRIP", "low": total.get("low"), "expected_total": total.get("expected"), "high": total.get("high")}
    elif ledger.budget_min_paisa is not None and ledger.budget_max_paisa is not None:
        out |= {"min": engine.paisa_text(ledger.budget_min_paisa), "max": engine.paisa_text(ledger.budget_max_paisa), "party_size": ledger.budget_party_size}
    return out


def ledger_header(session: Session, ledger: Ledger) -> dict[str, Any]:
    public_id = tour_link.public_ids(session, [ledger.tour_id]).get(ledger.tour_id) if ledger.tour_id else None
    return {
        "id": str(ledger.id),
        "kind": ledger.kind,
        "tour_public_id": public_id,
        "title": ledger.title,
        "state": ledger.state,
        "seq": ledger.seq,
        "version": ledger.version,
        "start_date": _iso(ledger.start_date),
        "end_date": _iso(ledger.end_date),
        "currency": ledger.currency,
        "owner_participant_id": str(ledger.owner_participant_id) if ledger.owner_participant_id else None,
        "closed_at": _iso(ledger.closed_at),
        "created_at": _iso(ledger.created_at),
        "updated_at": _iso(ledger.updated_at),
    }


def summary(session: Session, actor: Actor, state: State | None = None) -> dict[str, Any]:
    """12.9. Transfers come from confirmed balances only; pending amounts are reported beside them (CS-03)."""
    state = state or load_state(session, actor.ledger)
    ledger = actor.ledger
    me = state.position(actor.me.id)
    transfers, optimal = state.transfers()
    totals = session.execute(
        select(func.coalesce(func.sum(LedgerExpense.amount_paisa), 0), func.count(), func.count().filter(LedgerExpense.flag_state == "OPEN"))
        .where(LedgerExpense.ledger_id == ledger.id, LedgerExpense.deleted_at.is_(None))
    ).one()
    pending = state.pending if not actor.former else [s for s in state.pending if actor.me.id in (s.from_participant_id, s.to_participant_id)]
    open_corrections = session.scalar(select(func.count()).select_from(LedgerCorrection).where(LedgerCorrection.ledger_id == ledger.id, LedgerCorrection.state == "PENDING")) or 0
    pending_pairs: dict[tuple[str, str], int] = defaultdict(int)
    for s in state.pending:
        pending_pairs[(str(s.from_participant_id), str(s.to_participant_id))] += s.amount_paisa
    return {
        "ledger": ledger_header(session, ledger),
        "you": {
            "participant_id": str(actor.me.id),
            "role": actor.role,
            "kind": actor.me.kind,
            "confirmed_balance_paisa": me.balance,
            "pending_outgoing_paisa": me.pending_outgoing,
            "pending_incoming_paisa": me.pending_incoming,
            "share_paisa": me.share,
            "paid_paisa": me.paid,
        },
        "participants": [participant_view(state, p, actor.me.id) for p in state.participants],
        "transfers": [
            {
                "from": t.from_id,
                "to": t.to_id,
                "from_name": state.names.get(uuid.UUID(t.from_id)),
                "to_name": state.names.get(uuid.UUID(t.to_id)),
                "amount_paisa": t.amount,
                "amount": engine.money(t.amount),
                "waiting_paisa": min(t.amount, pending_pairs.get((t.from_id, t.to_id), 0)),
            }
            for t in transfers
        ],
        "transfers_optimal": optimal,
        "pending_settlements": [settlement_view(s, state.names, actor.me.id) for s in pending],
        "open_corrections": open_corrections,
        "totals": {"spent_paisa": int(totals[0]), "spent": engine.money(int(totals[0])), "expense_count": int(totals[1]), "flagged": int(totals[2]), "next_rotation": _next_rotation(session, ledger)},
        "plan": plan_summary(ledger),
        "permissions": sorted(action for action in policy.PERMISSIONS if policy.can(actor.role, action)),
        "notice": NOTICE,
    }


# ---------------------------------------------------------------- ledgers (12.3)


def _check_dates(start: date | None, end: date | None) -> None:
    if (start is None) != (end is None):
        raise invalid("end_date" if end is None else "start_date", "REQUIRED")
    if start is not None and end is not None:
        if end < start:
            raise invalid("end_date", "BEFORE_START")
        if (end - start).days > 365:
            raise invalid("end_date", "OUT_OF_RANGE")


def _open_count(session: Session, user_id: uuid.UUID) -> int:
    return session.scalar(
        select(func.count())
        .select_from(LedgerParticipant)
        .join(Ledger, Ledger.id == LedgerParticipant.ledger_id)
        .where(LedgerParticipant.user_id == user_id, LedgerParticipant.left_at.is_(None), Ledger.state == "OPEN", Ledger.kind == "STANDALONE")
    ) or 0


def _new_participant(session: Session, ledger: Ledger, **values: Any) -> LedgerParticipant:
    count = session.scalar(select(func.count()).select_from(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger.id)) or 0
    if count >= policy.PARTICIPANT_LIMIT:
        raise ApiError("LEDGER_FULL")
    last = session.scalar(select(func.max(LedgerParticipant.position)).where(LedgerParticipant.ledger_id == ledger.id))
    row = LedgerParticipant(ledger_id=ledger.id, position=0 if last is None else last + 1, **values)
    session.add(row)
    session.flush()
    return row


def create_ledger(session: Session, user: User, body: Any) -> dict[str, Any]:
    """12.3: any Member with a verified email address (CS-01); the creator is the Owner."""
    if not policy.feature_on():
        raise ApiError("NOT_FOUND")
    if getattr(user, "email_verified_at", None) is None:
        raise ApiError("EMAIL_NOT_VERIFIED")
    title = clean_text(body.title, "title", minimum=2, maximum=80)
    _check_dates(body.start_date, body.end_date)
    # Serialise this member's creations so the open-ledger limit cannot be raced past.
    session.execute(select(User.id).where(User.id == user.id).with_for_update())
    if _open_count(session, user.id) >= policy.OPEN_LEDGER_LIMIT:
        raise ApiError("LEDGER_LIMIT")
    labels = [clean_text(p.label, f"placeholders[{i}].label", minimum=1, maximum=60) for i, p in enumerate(body.placeholders)]
    ledger = Ledger(kind="STANDALONE", title=title, start_date=body.start_date, end_date=body.end_date, state="OPEN")
    session.add(ledger)
    session.flush()
    owner = _new_participant(session, ledger, kind="MEMBER", user_id=user.id, role="OWNER", label=(user.display_name or "").strip().split(" ")[0][:60] or "Traveller")
    ledger.owner_participant_id = owner.id
    repeat = names.first_repeat([label or "" for label in labels], {names.name_key(owner.label)})
    if repeat is not None:
        raise names.duplicate_name(f"placeholders[{repeat}].label")  # two "Rafi"s cannot be told apart (#184)
    feed.bump(session, ledger, "ledger.created", actor=owner.id, subject=ledger.id)
    for label in labels:
        row = _new_participant(session, ledger, kind="PLACEHOLDER", label=label)
        feed.bump(session, ledger, "participant.added", actor=owner.id, subject=row.id)
    if body.plan is not None and body.plan.source != "NONE":
        from app.ledgers import plan as plan_module

        plan_module.apply_plan(session, Actor(ledger, owner, policy.OWNER, user.id), body.plan, creating=True)
    session.flush()
    return summary(session, Actor(ledger, owner, policy.OWNER, user.id))


def list_ledgers(session: Session, user_id: uuid.UUID, *, state: str | None, after: str | None, limit: int) -> dict[str, Any]:
    if not policy.feature_on():
        raise ApiError("NOT_FOUND")
    query = (
        select(Ledger, LedgerParticipant)
        .join(LedgerParticipant, LedgerParticipant.ledger_id == Ledger.id)
        .where(LedgerParticipant.user_id == user_id)
        .order_by(Ledger.updated_at.desc(), Ledger.id.desc())
    )
    if state:
        if state not in ("OPEN", "CLOSED", "ARCHIVED"):
            raise invalid("state")
        query = query.where(Ledger.state == state)
    cursor = _uncursor(after)
    if cursor:
        query = query.where(or_(Ledger.updated_at < cursor[0], and_(Ledger.updated_at == cursor[0], Ledger.id < cursor[1])))
    rows = list(session.execute(query.limit(limit + 1)).tuples())
    page, more = rows[:limit], len(rows) > limit
    tours = tour_link.public_ids(session, [g.tour_id for g, _ in page if g.tour_id])
    items = []
    for ledger, me in page:
        if ledger.kind == "TOUR" and not tour_link.viewer_allowed(session, user_id, ledger.tour_id):
            continue
        state_now = load_state(session, ledger)
        position = state_now.position(me.id)
        role = policy.role_of(me.role, me.left_at)
        if role == policy.FORMER and not policy.former_may_see(ledger.closed_at, position.balance):
            continue
        total = session.scalar(select(func.coalesce(func.sum(LedgerExpense.amount_paisa), 0)).where(LedgerExpense.ledger_id == ledger.id, LedgerExpense.deleted_at.is_(None))) or 0
        items.append({
            "id": str(ledger.id), "kind": ledger.kind, "title": ledger.title, "state": ledger.state,
            "tour_public_id": tours.get(ledger.tour_id) if ledger.tour_id else None,
            "start_date": _iso(ledger.start_date), "end_date": _iso(ledger.end_date), "role": role,
            "participant_count": len([p for p in state_now.participants if p.left_at is None]),
            "my_confirmed_balance_paisa": position.balance, "my_pending_incoming_paisa": position.pending_incoming,
            "my_pending_outgoing_paisa": position.pending_outgoing, "total_paisa": int(total),
            "needs_my_confirmation": sum(1 for s in state_now.pending if s.to_participant_id == me.id),
            "updated_at": _iso(ledger.updated_at), "seq": ledger.seq,
        })
    last = page[-1][0] if page else None
    return {"items": items, "next": _cursor(last.updated_at, last.id) if more and last else None, "open_count": _open_count(session, user_id), "open_limit": policy.OPEN_LEDGER_LIMIT}


def patch_ledger(session: Session, actor: Actor, body: Any) -> dict[str, Any]:
    ledger = actor.ledger
    policy.require(actor.role, "ledger.edit")
    _writable(actor)
    _check_version(ledger.version, body.expected_version)
    changed: list[str] = []
    if body.title is not None:
        if ledger.kind == "TOUR":
            raise ApiError("TOUR_LEDGER_USES_TOUR_MEMBERSHIP")  # title and dates follow the tour
        ledger.title = clean_text(body.title, "title", minimum=2, maximum=80) or ledger.title
        changed.append("title")
    if body.clear_dates or body.start_date is not None or body.end_date is not None:
        if ledger.kind == "TOUR":
            raise ApiError("TOUR_LEDGER_USES_TOUR_MEMBERSHIP")
        start, end = (None, None) if body.clear_dates else (body.start_date or ledger.start_date, body.end_date or ledger.end_date)
        _check_dates(start, end)
        if start is None and ledger.budget_basis == "PER_PERSON_PER_DAY":
            raise invalid("start_date", "DATES_REQUIRED")
        ledger.start_date, ledger.end_date = start, end
        changed.append("dates")
    if body.owner_participant_id is not None:
        policy.require(actor.role, "ledger.roles")
        if ledger.kind == "TOUR":
            raise ApiError("TOUR_LEDGER_USES_TOUR_MEMBERSHIP")
        target = session.scalars(select(LedgerParticipant).where(LedgerParticipant.id == body.owner_participant_id, LedgerParticipant.ledger_id == ledger.id).with_for_update()).first()
        if target is None or target.kind != "MEMBER" or target.left_at is not None or target.user_id is None:
            raise invalid("owner_participant_id")
        if target.id != actor.me.id:
            actor.me.role = "ORGANISER"
            session.flush()
            target.role = "OWNER"
            ledger.owner_participant_id = target.id
            changed.append("owner")
    if changed:
        ledger.version += 1
        feed.bump(session, ledger, "ledger.changed", actor=actor.me.id, subject=ledger.id, payload={"fields": changed})
    session.flush()
    return summary(session, Actor(ledger, actor.me, policy.role_of(actor.me.role, actor.me.left_at), actor.user_id))


def close_ledger(session: Session, actor: Actor, body: Any) -> dict[str, Any]:
    """CS-A8: closing with non-zero balances needs confirmation and shows the remaining debts."""
    ledger = actor.ledger
    policy.require(actor.role, "ledger.close")
    _check_version(ledger.version, body.expected_version)
    if ledger.state != "OPEN":
        raise ApiError("INVALID_TRANSITION")
    state = load_state(session, ledger)
    transfers, _ = state.transfers()
    if transfers and not body.confirm_unsettled:
        raise ApiError(
            "INVALID_TRANSITION",
            field_errors=[{"field": "confirm_unsettled", "code": "REQUIRED"}],
            details={"remaining": [{"from": t.from_id, "to": t.to_id, "amount_paisa": t.amount} for t in transfers]},
        )
    ledger.state, ledger.closed_at, ledger.closed_by = "CLOSED", utcnow(), actor.me.id
    ledger.version += 1
    feed.bump(session, ledger, "ledger.closed", actor=actor.me.id, subject=ledger.id, payload={"unsettled": len(transfers)})
    session.flush()
    return summary(session, actor, state)


def reopen_ledger(session: Session, actor: Actor) -> dict[str, Any]:
    ledger = actor.ledger
    policy.require(actor.role, "ledger.reopen")
    if ledger.state != "CLOSED":
        raise ApiError("INVALID_TRANSITION")
    ledger.state, ledger.closed_at, ledger.closed_by = "OPEN", None, None
    ledger.version += 1
    feed.bump(session, ledger, "ledger.reopened", actor=actor.me.id, subject=ledger.id)
    session.flush()
    return summary(session, actor)


# ---------------------------------------------------------------- participants (12.2, 7.1)


def add_participant(session: Session, actor: Actor, body: Any) -> dict[str, Any]:
    ledger = actor.ledger
    policy.require(actor.role, "ledger.participants")
    _writable(actor)
    label = clean_text(body.label, "label", minimum=1, maximum=60)
    names.require_unique(session, ledger.id, label or "", "label")  # #184
    if body.kind == "PLACEHOLDER":
        if ledger.kind == "TOUR":
            raise ApiError("TOUR_LEDGER_USES_TOUR_MEMBERSHIP")  # tours have no placeholders (7.1.3)
        row = _new_participant(session, ledger, kind="PLACEHOLDER", label=label)
    else:
        guardian = session.get(LedgerParticipant, body.responsible_participant_id) if body.responsible_participant_id else None
        if guardian is None or guardian.ledger_id != ledger.id or guardian.kind != "MEMBER" or guardian.left_at is not None:
            raise invalid("responsible_participant_id")
        row = _new_participant(session, ledger, kind="COMPANION", label=label, responsible_participant_id=guardian.id)
    feed.bump(session, ledger, "participant.added", actor=actor.me.id, subject=row.id)
    session.flush()
    return summary(session, actor)


def patch_participant(session: Session, actor: Actor, participant_id: uuid.UUID, body: Any) -> dict[str, Any]:
    ledger = actor.ledger
    target = session.scalars(select(LedgerParticipant).where(LedgerParticipant.id == participant_id, LedgerParticipant.ledger_id == ledger.id).with_for_update()).first()
    if target is None:
        raise ApiError("NOT_FOUND")
    _writable(actor)
    self_edit = target.id == actor.me.id
    if body.role is not None:
        policy.require(actor.role, "ledger.roles")
        if ledger.kind == "TOUR":
            raise ApiError("TOUR_LEDGER_USES_TOUR_MEMBERSHIP")
        if target.kind != "MEMBER" or target.role == "OWNER" or target.left_at is not None:
            raise invalid("role")
        target.role = body.role
    if body.include_in_new is not None or body.default_weight is not None or body.label is not None:
        # Organisers only, on anyone's row including their own (design 8, 12.2). A participant who could switch off
        # their own inclusion would quietly move their part of every new default split onto the others (#122).
        policy.require(actor.role, "ledger.participants")
        if body.include_in_new is not None:
            if body.include_in_new and target.left_at is not None:
                raise invalid("include_in_new", "PARTICIPANT_INACTIVE")
            target.include_in_new = body.include_in_new
        if body.default_weight is not None:
            target.default_weight = body.default_weight
        if body.label is not None:
            if target.kind == "MEMBER":
                raise invalid("label")  # members are named by their account
            new_label = clean_text(body.label, "label", minimum=1, maximum=60) or target.label
            names.require_unique(session, ledger.id, new_label, "label", except_id=target.id)  # #184
            target.label = new_label
    if body.remove:
        if ledger.kind == "TOUR":
            raise ApiError("TOUR_LEDGER_USES_TOUR_MEMBERSHIP")  # leaving happens in the tour
        if target.left_at is not None:
            raise ApiError("INVALID_TRANSITION")
        if target.role == "OWNER":
            raise ApiError("OWNER_MUST_TRANSFER")
        if not self_edit:
            policy.require(actor.role, "ledger.participants")
        dependants = session.scalar(select(func.count()).select_from(LedgerParticipant).where(LedgerParticipant.responsible_participant_id == target.id, LedgerParticipant.left_at.is_(None))) or 0
        if dependants:
            raise invalid("remove", "HAS_COMPANIONS")
        target.left_at, target.include_in_new = utcnow(), False  # balances stay (CS-A6)
    target.updated_at = utcnow()
    session.flush()
    feed.bump(session, ledger, "participant.left" if body.remove else "participant.changed", actor=actor.me.id, subject=target.id)
    if self_edit and body.remove:
        return {"left": True, "ledger_id": str(ledger.id)}
    return summary(session, Actor(ledger, actor.me, policy.role_of(actor.me.role, actor.me.left_at), actor.user_id))


# ---------------------------------------------------------------- expenses (12.5, 12.6, 13.1, 13.2)


@dataclass
class Draft:
    """A fully validated expense, ready to store."""

    description: str
    amount: int
    category: str
    incurred_on: date
    note: str | None
    method: str
    payers: dict[uuid.UUID, int]
    shares: dict[uuid.UUID, int]
    inputs: dict[uuid.UUID, str | None]
    extra_paisa_to: list[str]
    original: dict[str, Any] | None = None
    receipt_object: str | None = None

    def snapshot(self) -> dict[str, Any]:
        return {
            "description": self.description,
            "amount_paisa": self.amount,
            "category": self.category,
            "incurred_on": self.incurred_on.isoformat(),
            "note": self.note,
            "split_method": self.method,
            "payers": {str(k): v for k, v in self.payers.items()},
            "shares": {str(k): v for k, v in self.shares.items()},
            "inputs": {str(k): v for k, v in self.inputs.items()},
            "extra_paisa_to": self.extra_paisa_to,
            "original": self.original,
            "receipt": policy.RECEIPTS_ENABLED and bool(self.receipt_object),
        }


def _eligible(p: LedgerParticipant | None, incurred_on: date, editing: bool) -> str | None:
    """None when the participant can be in this expense; otherwise the field code (13.11, CS-A5)."""
    if p is None:
        return "INVALID_VALUE"
    if p.left_at is None:
        return None
    # A former participant may stay in an author's edit or a correction of an expense dated before they left.
    if editing and incurred_on <= policy.dhaka_today(p.left_at):
        return None
    return "PARTICIPANT_INACTIVE"


def _check_incurred(ledger: Ledger, incurred_on: date) -> None:
    """CS-B2: within the ledger dates +- 7 days when dates are set; otherwise not in the future."""
    if ledger.start_date is not None and ledger.end_date is not None:
        earliest, latest = ledger.start_date - policy.DATE_SLACK, ledger.end_date + policy.DATE_SLACK
    else:
        earliest, latest = date(2000, 1, 1), policy.dhaka_today() + timedelta(days=1)
    if not earliest <= incurred_on <= latest:
        raise invalid("incurred_on", "OUT_OF_RANGE")


def _foreign(body: Any) -> tuple[int, dict[str, Any]] | None:
    """Phase 5 (CS-E2): convert once at the traveller's rate, half up to the paisa."""
    if body is None:
        return None
    if body.currency == "BDT":
        raise invalid("original.currency")
    try:
        rate = Decimal(str(body.rate).translate(_BANGLA_DIGITS).replace(",", ""))
    except InvalidOperation as error:
        raise invalid("original.rate") from error
    if not rate.is_finite() or rate <= 0 or rate > Decimal("100000") or -rate.as_tuple().exponent > 10:  # type: ignore[operator]
        raise invalid("original.rate", "OUT_OF_RANGE")
    try:
        value = engine.parse_decimal(body.amount, places=body.exponent, field_name="original.amount")
        minor = int(value * (10 ** body.exponent))
        paisa = engine.convert(minor, body.exponent, rate)
    except engine.InputError as error:
        raise _input(error) from error
    source = clean_text(body.source, "original.source", minimum=1, maximum=40) or "manual"
    return paisa, {"amount_minor": minor, "currency": body.currency, "exponent": body.exponent, "rate": str(rate), "source": source}


def build_draft(
    session: Session,
    ledger: Ledger,
    participants: dict[uuid.UUID, LedgerParticipant],
    body: Any,
    *,
    author: LedgerParticipant,
    rotation: int,
    existing: Draft | None = None,
) -> Draft:
    """Validate a create, an edit or a correction against the ledger's participants (12.5, 14.3)."""
    editing = existing is not None
    fields = body.model_fields_set if hasattr(body, "model_fields_set") else set()

    def given(name: str) -> bool:
        return not editing or name in fields

    description = clean_text(body.description, "description", minimum=2, maximum=200) if given("description") else existing.description  # type: ignore[union-attr]
    foreign = _foreign(getattr(body, "original", None)) if given("original") else None
    original = foreign[1] if foreign else (existing.original if existing is not None and not given("original") else None)
    if foreign:
        amount = foreign[0]
    elif given("amount") and body.amount is not None:
        try:
            amount = engine.parse_money(body.amount)
        except engine.InputError as error:
            raise _input(error) from error
    elif editing:
        amount = existing.amount  # type: ignore[union-attr]
    else:
        raise invalid("amount", "REQUIRED")
    if given("category"):
        category = body.category
        if category not in CATEGORIES and not (editing and category == existing.category and category in LEGACY_CATEGORIES):  # type: ignore[union-attr]
            raise invalid("category")
    else:
        category = existing.category  # type: ignore[union-attr]
    incurred_on = (body.incurred_on or policy.dhaka_today()) if given("incurred_on") else existing.incurred_on  # type: ignore[union-attr]
    if given("incurred_on") or not editing:
        _check_incurred(ledger, incurred_on)
    note = clean_text(body.note, "note", minimum=0, maximum=500, required=False) if given("note") else existing.note  # type: ignore[union-attr]

    positions = {str(pid): p.position for pid, p in participants.items()}
    # Payers (CS-B4): default the author with the full amount; one payer follows an amount change.
    if given("payers") and body.payers is not None:
        rows = []
        for index, payer in enumerate(body.payers):
            p = participants.get(payer.participant_id)
            problem = _eligible(p, incurred_on, editing)
            if problem or (p is not None and p.kind == "COMPANION"):
                raise invalid(f"payers[{index}].participant_id", problem or "INVALID_VALUE")
            rows.append({"participant_id": str(payer.participant_id), "amount": payer.amount})
        try:
            payer_amounts = {uuid.UUID(k): v for k, v in engine.payers(amount, rows, positions).items()}
        except engine.InputError as error:
            raise _input(error) from error
    elif editing and existing is not None and amount == existing.amount:
        payer_amounts = dict(existing.payers)
    elif editing and existing is not None and len(existing.payers) == 1:
        payer_amounts = {next(iter(existing.payers)): amount}
    elif editing:
        raise invalid("payers", "MUST_ADD_UP")
    else:
        if author.kind == "COMPANION":
            raise invalid("payers", "REQUIRED")
        payer_amounts = {author.id: amount}

    # Split (CS-B3): default equal among everyone included in new expenses.
    if given("split") and body.split is not None:
        method = body.split.method
        entries = [{"participant_id": str(e.participant_id), "value": e.value} for e in body.split.entries]
    elif editing and existing is not None:
        method = existing.method
        if method == "EXACT" and amount != existing.amount:
            raise invalid("split.entries", "MUST_ADD_UP")
        entries = [{"participant_id": str(pid), "value": existing.inputs.get(pid) if method != "EXACT" else engine.paisa_text(existing.shares[pid])} for pid in existing.shares]
    else:
        method = "EQUAL"
        entries = [{"participant_id": str(p.id)} for p in sorted(participants.values(), key=lambda p: p.position) if p.include_in_new and p.left_at is None]
        if not entries:
            raise invalid("split.entries", "EMPTY")
    for index, entry in enumerate(entries):
        problem = _eligible(participants.get(uuid.UUID(entry["participant_id"])), incurred_on, editing)
        if problem:
            raise invalid(f"split.entries[{index}].participant_id", problem)
    try:
        allocation = engine.split(amount, method, entries, positions, rotation)
    except engine.InputError as error:
        raise _input(error) from error
    if given("receipt_object") and getattr(body, "receipt_object", None) is not None and not policy.RECEIPTS_ENABLED:
        raise invalid("receipt_object", "NOT_SUPPORTED")  # no upload pipeline yet: nothing to point at (#185)
    receipt = getattr(body, "receipt_object", None) if given("receipt_object") else (existing.receipt_object if existing else None)
    return Draft(
        description=description or "",
        amount=amount,
        category=category,
        incurred_on=incurred_on,
        note=note,
        method=method,
        payers=payer_amounts,
        shares={uuid.UUID(k): v for k, v in allocation.shares.items()},
        inputs={uuid.UUID(k): v for k, v in allocation.inputs.items()},
        extra_paisa_to=allocation.extra_paisa_to,
        original=original,
        receipt_object=receipt,
    )


def _participants(session: Session, ledger: Ledger) -> dict[uuid.UUID, LedgerParticipant]:
    return {p.id: p for p in session.scalars(select(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger.id))}


def _rows_of(session: Session, expense_ids: list[uuid.UUID]) -> tuple[dict[uuid.UUID, dict[uuid.UUID, int]], dict[uuid.UUID, dict[uuid.UUID, tuple[int, Decimal | None]]]]:
    payers: dict[uuid.UUID, dict[uuid.UUID, int]] = defaultdict(dict)
    shares: dict[uuid.UUID, dict[uuid.UUID, tuple[int, Decimal | None]]] = defaultdict(dict)
    if not expense_ids:
        return payers, shares
    for row in session.scalars(select(LedgerExpensePayer).where(LedgerExpensePayer.expense_id.in_(expense_ids))):
        payers[row.expense_id][row.participant_id] = row.amount_paisa
    for share in session.scalars(select(LedgerExpenseShare).where(LedgerExpenseShare.expense_id.in_(expense_ids))):
        shares[share.expense_id][share.participant_id] = (share.share_paisa, share.input_value)
    return payers, shares


def _input_text(method: str, value: Decimal | None) -> str | None:
    if value is None or method == "EQUAL":
        return None
    if method == "SHARES":
        return str(int(value))
    return str(value.quantize(Decimal("0.01")))


def draft_of(session: Session, expense: LedgerExpense) -> Draft:
    payers, shares = _rows_of(session, [expense.id])
    original = None
    if expense.original_currency:
        original = {"amount_minor": expense.original_amount_minor, "currency": expense.original_currency, "exponent": expense.original_exponent, "rate": str(expense.fx_rate), "source": expense.fx_source}
    return Draft(
        description=expense.description,
        amount=expense.amount_paisa,
        category=expense.category,
        incurred_on=expense.incurred_on,
        note=expense.note,
        method=expense.split_method,
        payers=dict(payers[expense.id]),
        shares={pid: v[0] for pid, v in shares[expense.id].items()},
        inputs={pid: _input_text(expense.split_method, v[1]) for pid, v in shares[expense.id].items()},
        extra_paisa_to=[],
        original=original,
        receipt_object=expense.receipt_object,
    )


def _store_rows(session: Session, expense: LedgerExpense, draft: Draft, *, replace: bool) -> None:
    if replace:
        session.execute(delete(LedgerExpensePayer).where(LedgerExpensePayer.expense_id == expense.id))
        session.execute(delete(LedgerExpenseShare).where(LedgerExpenseShare.expense_id == expense.id))
    for pid, paid in draft.payers.items():
        session.add(LedgerExpensePayer(expense_id=expense.id, participant_id=pid, amount_paisa=paid))
    for pid, share in draft.shares.items():
        value = draft.inputs.get(pid)
        session.add(LedgerExpenseShare(expense_id=expense.id, participant_id=pid, share_paisa=share, input_value=Decimal(value) if value is not None else None))


def _apply_draft(expense: LedgerExpense, draft: Draft) -> None:
    expense.description, expense.amount_paisa, expense.category = draft.description, draft.amount, draft.category
    expense.incurred_on, expense.note, expense.split_method = draft.incurred_on, draft.note, draft.method
    expense.receipt_object = draft.receipt_object
    if draft.original:
        expense.original_amount_minor, expense.original_currency = draft.original["amount_minor"], draft.original["currency"]
        expense.original_exponent, expense.fx_rate = draft.original["exponent"], Decimal(draft.original["rate"])
        expense.fx_source, expense.fx_at = draft.original["source"], expense.fx_at or utcnow()
    else:
        expense.original_amount_minor = expense.original_currency = expense.original_exponent = None
        expense.fx_rate = expense.fx_source = expense.fx_at = None


def expense_view(expense: LedgerExpense, payers: dict[uuid.UUID, int], shares: dict[uuid.UUID, tuple[int, Decimal | None]], names: dict[uuid.UUID, str], me_id: uuid.UUID | None, *, extra: list[str] | None = None) -> dict[str, Any]:
    return {
        "id": str(expense.id),
        "client_id": str(expense.client_id) if expense.client_id else None,
        "version": expense.version,
        "description": expense.description,
        "category": expense.category,
        "category_label": category_label(expense.category),
        "amount": engine.money(expense.amount_paisa),
        "amount_paisa": expense.amount_paisa,
        "incurred_on": _iso(expense.incurred_on),
        "note": expense.note,
        "payers": [{"participant_id": str(pid), "name": names.get(pid), "amount_paisa": paid} for pid, paid in payers.items()],
        "split": {
            "method": expense.split_method,
            "extra_paisa_to": extra or [],
            "rotation": expense.rotation,
            "shares": [{"participant_id": str(pid), "name": names.get(pid), "share_paisa": v[0], "input": _input_text(expense.split_method, v[1])} for pid, v in shares.items()],
        },
        "author_participant_id": str(expense.author_participant_id),
        "author_name": names.get(expense.author_participant_id),
        "author_is_you": me_id is not None and expense.author_participant_id == me_id,
        "flag_state": expense.flag_state,
        "deleted": expense.deleted_at is not None,
        "deleted_at": _iso(expense.deleted_at),
        "original": {"amount_minor": expense.original_amount_minor, "currency": expense.original_currency, "exponent": expense.original_exponent, "rate": str(expense.fx_rate), "source": expense.fx_source, "at": _iso(expense.fx_at)} if expense.original_currency else None,
        "has_receipt": policy.RECEIPTS_ENABLED and bool(expense.receipt_object),  # #185
        "created_at": _iso(expense.created_at),
        "updated_at": _iso(expense.updated_at),
    }


def _next_rotation(session: Session, ledger: Ledger) -> int:
    """The tie-break offset the next expense gets: every expense counts, deleted ones too, so a client can preview it."""
    return session.scalar(select(func.count()).select_from(LedgerExpense).where(LedgerExpense.ledger_id == ledger.id)) or 0


def _ledger_brief(session: Session, actor: Actor) -> dict[str, Any]:
    state = load_state(session, actor.ledger)
    me = state.position(actor.me.id)
    total = session.scalar(select(func.coalesce(func.sum(LedgerExpense.amount_paisa), 0)).where(LedgerExpense.ledger_id == actor.ledger.id, LedgerExpense.deleted_at.is_(None))) or 0
    return {"seq": actor.ledger.seq, "version": actor.ledger.version, "my_confirmed_balance_paisa": me.balance, "my_pending_outgoing_paisa": me.pending_outgoing, "my_pending_incoming_paisa": me.pending_incoming, "total_paisa": int(total)}


def _one_expense(session: Session, expense: LedgerExpense, me_id: uuid.UUID | None, names: dict[uuid.UUID, str], extra: list[str] | None = None) -> dict[str, Any]:
    payers, shares = _rows_of(session, [expense.id])
    return expense_view(expense, payers[expense.id], shares[expense.id], names, me_id, extra=extra)


def _request_fingerprint(body: Any) -> str:
    return _fingerprint(body.model_dump(mode="json", exclude={"client_id"}, exclude_none=True))


def add_expense(session: Session, actor: Actor, body: Any) -> tuple[dict[str, Any], int]:
    """12.5. Returns ``(response, status)``: 201 for a new expense, 200 when ``client_id`` recovers one."""
    ledger = actor.ledger
    policy.require(actor.role, "expense.add")
    _writable(actor)
    fingerprint = _request_fingerprint(body)
    if body.client_id is not None:
        found = session.scalars(select(LedgerExpense).where(LedgerExpense.ledger_id == ledger.id, LedgerExpense.client_id == body.client_id)).first()
        if found is not None:
            first = session.scalars(select(LedgerExpenseRevision).where(LedgerExpenseRevision.expense_id == found.id, LedgerExpenseRevision.version == 1)).first()
            if first is None or first.snapshot.get("request_fingerprint") != fingerprint:
                raise ApiError("DUPLICATE_CLIENT_ID")
            names = names_for(session, list(_participants(session, ledger).values()))
            return {"expense": _one_expense(session, found, actor.me.id, names), "ledger": _ledger_brief(session, actor), "duplicate_recovered": True}, 200
    count = _next_rotation(session, ledger)
    if count >= policy.EXPENSE_LIMIT:
        raise ApiError("LEDGER_FULL")
    participants = _participants(session, ledger)
    draft = build_draft(session, ledger, participants, body, author=actor.me, rotation=count)
    expense = LedgerExpense(ledger_id=ledger.id, client_id=body.client_id, author_participant_id=actor.me.id, rotation=count, version=1)
    _apply_draft(expense, draft)
    session.add(expense)
    session.flush()
    _store_rows(session, expense, draft, replace=False)
    session.add(LedgerExpenseRevision(expense_id=expense.id, version=1, action="CREATED", actor_participant_id=actor.me.id, snapshot=draft.snapshot() | {"request_fingerprint": fingerprint}))
    feed.bump(session, ledger, "expense.created", actor=actor.me.id, subject=expense.id)
    session.flush()
    names = names_for(session, list(participants.values()))
    for pid in set(draft.shares) - {actor.me.id}:
        user_id = participants[pid].user_id
        if user_id:
            _notify(session, "ledger.expense_added", ledger, {"user_id": str(user_id)}, dedupe_key=_digest_key("ledger.expense_added", ledger.id, user_id))
    return {"expense": _one_expense(session, expense, actor.me.id, names, draft.extra_paisa_to), "ledger": _ledger_brief(session, actor)}, 201


def _locked_expense(session: Session, ledger: Ledger, expense_id: uuid.UUID) -> LedgerExpense:
    expense = session.scalars(select(LedgerExpense).where(LedgerExpense.id == expense_id, LedgerExpense.ledger_id == ledger.id).with_for_update()).first()
    if expense is None:
        raise ApiError("NOT_FOUND")
    return expense


def _supersede(session: Session, expense: LedgerExpense) -> None:
    """A new expense version leaves every pending correction based on an older one SUPERSEDED (7.2.1)."""
    session.execute(
        update(LedgerCorrection)
        .where(LedgerCorrection.expense_id == expense.id, LedgerCorrection.state == "PENDING", LedgerCorrection.base_version != expense.version)
        .values(state="SUPERSEDED", decided_at=utcnow(), version=LedgerCorrection.version + 1)
    )


def _changed(before: dict[str, int], after: dict[str, int]) -> list[dict[str, Any]]:
    return [{"participant_id": pid, "before_paisa": before.get(pid, 0), "after_paisa": after.get(pid, 0)} for pid in sorted(set(before) | set(after)) if before.get(pid, 0) != after.get(pid, 0)]


def _tell_changed(session: Session, ledger: Ledger, changed: list[dict[str, Any]], participants: dict[uuid.UUID, LedgerParticipant], skip: uuid.UUID | None) -> None:
    for row in changed:
        p = participants.get(uuid.UUID(row["participant_id"]))
        if p is not None and p.user_id and p.id != skip:
            _notify(session, "ledger.expense_changed", ledger, {"user_id": str(p.user_id)}, dedupe_key=_digest_key("ledger.expense_changed", ledger.id, p.user_id))


def write_revision(session: Session, ledger: Ledger, actor_id: uuid.UUID | None, expense: LedgerExpense, draft: Draft, action: str, correction_id: uuid.UUID | None = None) -> None:
    expense.version += 1
    expense.updated_at = utcnow()
    session.add(LedgerExpenseRevision(expense_id=expense.id, version=expense.version, action=action, actor_participant_id=actor_id, correction_id=correction_id, snapshot=draft.snapshot() | {"deleted": expense.deleted_at is not None}))
    _supersede(session, expense)
    feed.bump(session, ledger, f"expense.{action.lower()}", actor=actor_id, subject=expense.id)


def edit_expense(session: Session, actor: Actor, expense_id: uuid.UUID, body: Any) -> dict[str, Any]:
    """12.6, CS-B7: only the author edits, deletes or restores; anyone else files a correction (CS-02)."""
    ledger = actor.ledger
    expense = _locked_expense(session, ledger, expense_id)
    if expense.author_participant_id != actor.me.id:
        raise ApiError("NOT_AUTHOR")
    policy.require(actor.role, "expense.edit_own")
    _writable(actor)
    _check_version(expense.version, body.expected_version)
    before = load_state(session, ledger).net
    participants = _participants(session, ledger)
    current = draft_of(session, expense)
    edits = body.model_fields_set - {"expected_version", "delete", "restore"}
    if body.delete and body.restore:
        raise invalid("delete")
    if body.delete:
        if expense.deleted_at is not None or edits:
            raise ApiError("INVALID_TRANSITION")
        expense.deleted_at, expense.deleted_by_participant_id = utcnow(), actor.me.id
        draft, action = current, "DELETED"
    elif body.restore:
        if expense.deleted_at is None or edits:
            raise ApiError("INVALID_TRANSITION")
        expense.deleted_at, expense.deleted_by_participant_id = None, None
        draft, action = current, "RESTORED"
    else:
        if expense.deleted_at is not None:
            raise ApiError("INVALID_TRANSITION")
        if not edits:
            raise invalid("expected_version", "NOTHING_TO_CHANGE")
        draft = build_draft(session, ledger, participants, body, author=actor.me, rotation=expense.rotation, existing=current)
        _apply_draft(expense, draft)
        session.flush()
        _store_rows(session, expense, draft, replace=True)
        action = "EDITED"
    write_revision(session, ledger, actor.me.id, expense, draft, action)
    session.flush()
    after = load_state(session, ledger).net
    changed = _changed(before, after)
    _tell_changed(session, ledger, changed, participants, actor.me.id)
    names = names_for(session, list(participants.values()))
    return {"expense": _one_expense(session, expense, actor.me.id, names, draft.extra_paisa_to), "ledger": _ledger_brief(session, actor), "changed_balances": changed}


def _visible_expense_filter(actor: Actor) -> Any:
    """A former participant sees only their own lines (14.2)."""
    if not actor.former:
        return None
    me = actor.me.id
    return or_(
        LedgerExpense.id.in_(select(LedgerExpensePayer.expense_id).where(LedgerExpensePayer.participant_id == me)),
        LedgerExpense.id.in_(select(LedgerExpenseShare.expense_id).where(LedgerExpenseShare.participant_id == me)),
    )


def list_expenses(session: Session, actor: Actor, *, after: str | None, limit: int, category: str | None, payer: uuid.UUID | None, participant: uuid.UUID | None, day: date | None, include_deleted: bool) -> dict[str, Any]:
    query = select(LedgerExpense).where(LedgerExpense.ledger_id == actor.ledger.id).order_by(LedgerExpense.created_at.desc(), LedgerExpense.id.desc())
    if not include_deleted:
        query = query.where(LedgerExpense.deleted_at.is_(None))
    if category:
        if category not in CATEGORIES + LEGACY_CATEGORIES:
            raise invalid("category")
        query = query.where(LedgerExpense.category == category)
    if payer:
        query = query.where(LedgerExpense.id.in_(select(LedgerExpensePayer.expense_id).where(LedgerExpensePayer.participant_id == payer)))
    if participant:
        query = query.where(LedgerExpense.id.in_(select(LedgerExpenseShare.expense_id).where(LedgerExpenseShare.participant_id == participant, LedgerExpenseShare.share_paisa > 0)))
    if day:
        query = query.where(LedgerExpense.incurred_on == day)
    own = _visible_expense_filter(actor)
    if own is not None:
        query = query.where(own)
    cursor = _uncursor(after)
    if cursor:
        query = query.where(or_(LedgerExpense.created_at < cursor[0], and_(LedgerExpense.created_at == cursor[0], LedgerExpense.id < cursor[1])))
    rows = list(session.scalars(query.limit(limit + 1)))
    page, more = rows[:limit], len(rows) > limit
    payers, shares = _rows_of(session, [e.id for e in page])
    names = names_for(session, list(_participants(session, actor.ledger).values()))
    return {
        "items": [expense_view(e, payers[e.id], shares[e.id], names, actor.me.id) for e in page],
        "next": _cursor(page[-1].created_at, page[-1].id) if more and page else None,
        "seq": actor.ledger.seq,
    }


def _decimal_or_none(value: str | None) -> Decimal | None:
    return Decimal(value) if value is not None else None


def _extra_of(expense: LedgerExpense, participants: dict[uuid.UUID, LedgerParticipant], draft: Draft) -> list[str]:
    """Who received the extra paisa (CS-C6), recomputed from the stored inputs and rotation."""
    if draft.method == "EXACT":
        return []
    positions = {str(pid): p.position for pid, p in participants.items()}
    entries = [{"participant_id": str(pid), "value": draft.inputs.get(pid)} for pid in draft.shares]
    try:
        return engine.split(draft.amount, draft.method, entries, positions, expense.rotation).extra_paisa_to
    except engine.InputError:
        return []  # migrated rows have no inputs to replay


def expense_detail(session: Session, actor: Actor, expense_id: uuid.UUID) -> dict[str, Any]:
    query = select(LedgerExpense).where(LedgerExpense.id == expense_id, LedgerExpense.ledger_id == actor.ledger.id)
    own = _visible_expense_filter(actor)
    if own is not None:
        query = query.where(own)
    expense = session.scalars(query).first()
    if expense is None:
        raise ApiError("NOT_FOUND")
    participants = _participants(session, actor.ledger)
    names = names_for(session, list(participants.values()))
    draft = draft_of(session, expense)
    revisions = list(session.scalars(select(LedgerExpenseRevision).where(LedgerExpenseRevision.expense_id == expense.id).order_by(LedgerExpenseRevision.version)))
    corrections = list(session.scalars(select(LedgerCorrection).where(LedgerCorrection.expense_id == expense.id).order_by(LedgerCorrection.created_at.desc())))
    flags = list(session.scalars(select(LedgerEvent).where(LedgerEvent.ledger_id == actor.ledger.id, LedgerEvent.subject_id == expense.id, LedgerEvent.kind.in_(("expense.flagged", "expense.flag_resolved"))).order_by(LedgerEvent.seq)))
    return {
        "expense": expense_view(expense, draft.payers, {pid: (v, _decimal_or_none(draft.inputs.get(pid))) for pid, v in draft.shares.items()}, names, actor.me.id, extra=_extra_of(expense, participants, draft)),
        "revisions": [
            {
                "version": r.version,
                "action": r.action,
                "actor": str(r.actor_participant_id) if r.actor_participant_id else None,
                "actor_name": names.get(r.actor_participant_id) if r.actor_participant_id else None,
                "correction_id": str(r.correction_id) if r.correction_id else None,
                "migrated": r.migrated,
                "snapshot": {k: v for k, v in r.snapshot.items() if k != "request_fingerprint"},
                "created_at": _iso(r.created_at),
            }
            for r in revisions
        ],
        "corrections": [correction_view(session, c, names, actor) for c in corrections],
        "flags": [{"seq": f.seq, "kind": f.kind, "actor_name": names.get(f.actor_participant_id) if f.actor_participant_id else None, "reason": f.payload.get("reason"), "created_at": _iso(f.created_at)} for f in flags],
        "can_edit": expense.author_participant_id == actor.me.id and policy.can(actor.role, "expense.edit_own") and actor.ledger.state == "OPEN",
        "can_request_correction": expense.author_participant_id != actor.me.id and policy.can(actor.role, "correction.request") and actor.ledger.state == "OPEN",
    }


# ---------------------------------------------------------------- flags (CS-B8)


def flag_expense(session: Session, actor: Actor, expense_id: uuid.UUID, body: Any) -> dict[str, Any]:
    ledger = actor.ledger
    expense = _locked_expense(session, ledger, expense_id)
    draft = draft_of(session, expense)
    affected = actor.me.id in draft.payers or actor.me.id in draft.shares
    organiser = actor.role in (policy.OWNER, policy.ORGANISER)
    reason = clean_text(body.reason, "reason", minimum=3, maximum=500, required=body.action == "FLAG")
    if body.action == "FLAG":
        policy.require(actor.role, "expense.flag")
        if not (affected or organiser):
            raise ApiError("FORBIDDEN")
        if expense.flag_state == "OPEN":
            raise ApiError("INVALID_TRANSITION")
        expense.flag_state = "OPEN"
        feed.bump(session, ledger, "expense.flagged", actor=actor.me.id, subject=expense.id, payload={"reason": reason})
        participants = _participants(session, ledger)
        names = names_for(session, list(participants.values()))
        told = {participants[expense.author_participant_id].user_id} | {p.user_id for p in participants.values() if p.role in ("OWNER", "ORGANISER") and p.left_at is None}
        told.discard(None)
        told.discard(actor.user_id)
        if told:
            _notify(session, "ledger.expense_flagged", ledger, {"user_ids": sorted(str(u) for u in told), "name": names[actor.me.id]})
    else:
        if expense.flag_state != "OPEN":
            raise ApiError("INVALID_TRANSITION")
        if not (expense.author_participant_id == actor.me.id or organiser):
            raise ApiError("FORBIDDEN")
        expense.flag_state = "RESOLVED"
        feed.bump(session, ledger, "expense.flag_resolved", actor=actor.me.id, subject=expense.id, payload={"reason": reason} if reason else {})
    expense.updated_at = utcnow()
    session.flush()
    return expense_detail(session, actor, expense.id)


# ---------------------------------------------------------------- corrections (CS-02, 7.2.1, 12.7)


def _author_available(author: LedgerParticipant) -> bool:
    return author.kind == "MEMBER" and author.user_id is not None and author.left_at is None


def correction_view(session: Session, c: LedgerCorrection, names: dict[uuid.UUID, str], actor: Actor) -> dict[str, Any]:
    approvals = list(session.scalars(select(LedgerCorrectionApproval).where(LedgerCorrectionApproval.correction_id == c.id)))
    need = _approvers(session, actor.ledger, c)
    return {
        "id": str(c.id),
        "expense_id": str(c.expense_id),
        "base_version": c.base_version,
        "state": c.state,
        "approval_rule": _effective_rule(session, c),
        "requested_by": str(c.requested_by_participant_id),
        "requested_by_name": names.get(c.requested_by_participant_id),
        "justification": c.justification,
        "changes": c.changes,
        "preview": {"changed_balances": c.changes.get("_preview", [])},
        "approvals": [{"participant_id": str(a.participant_id), "name": names.get(a.participant_id), "decision": a.decision, "reason": a.reason, "decided_at": _iso(a.decided_at)} for a in approvals],
        "approvers_needed": [{"participant_id": str(pid), "name": names.get(pid)} for pid in need["eligible"]],
        "you_can_answer": c.state == "PENDING" and actor.me.id in need["eligible"] and actor.me.id not in {a.participant_id for a in approvals},
        "you_can_withdraw": c.state == "PENDING" and c.requested_by_participant_id == actor.me.id,
        "expires_at": _iso(c.expires_at),
        "decided_at": _iso(c.decided_at),
        "version": c.version,
        "created_at": _iso(c.created_at),
    }


def _effective_rule(session: Session, c: LedgerCorrection) -> str:
    if c.approval_rule == "FALLBACK":
        return "FALLBACK"
    expense = session.get(LedgerExpense, c.expense_id)
    author = session.get(LedgerParticipant, expense.author_participant_id) if expense else None
    if author is None or not _author_available(author) or utcnow() >= c.created_at + policy.FALLBACK_AFTER:
        return "FALLBACK"
    return "AUTHOR"


def _approvers(session: Session, ledger: Ledger, c: LedgerCorrection) -> dict[str, Any]:
    """Who may answer, and what completes the approval (7.2.1).

    AUTHOR: the author alone. FALLBACK: the owner plus one other organiser or affected participant, never
    the requester; with no second organiser, every participant whose balance changes.
    """
    participants = _participants(session, ledger)
    expense = session.get(LedgerExpense, c.expense_id)
    requester = c.requested_by_participant_id
    if _effective_rule(session, c) == "AUTHOR" and expense is not None:
        return {"rule": "AUTHOR", "eligible": [expense.author_participant_id] if expense.author_participant_id != requester else []}
    affected = {uuid.UUID(row["participant_id"]) for row in c.changes.get("_preview", [])}

    def reachable(pid: uuid.UUID) -> bool:
        p = participants.get(pid)
        return p is not None and p.kind == "MEMBER" and p.user_id is not None and p.left_at is None and pid != requester

    organisers = [p.id for p in participants.values() if p.role in ("OWNER", "ORGANISER") and reachable(p.id)]
    owner = ledger.owner_participant_id if ledger.owner_participant_id and reachable(ledger.owner_participant_id) else None
    others = sorted({pid for pid in organisers if pid != owner} | {pid for pid in affected if reachable(pid) and pid != owner})
    if owner is not None and others and len(organisers) >= 2:
        return {"rule": "FALLBACK", "mode": "OWNER_PLUS_ONE", "owner": owner, "eligible": [owner, *others]}
    everyone = sorted(pid for pid in affected if reachable(pid))
    if owner is not None and not everyone:
        everyone = [owner]
    return {"rule": "FALLBACK", "mode": "ALL_AFFECTED", "eligible": everyone}


def _correction_draft(session: Session, ledger: Ledger, expense: LedgerExpense, changes: Any) -> Draft:
    participants = _participants(session, ledger)
    author = participants[expense.author_participant_id]
    return build_draft(session, ledger, participants, changes, author=author, rotation=expense.rotation, existing=draft_of(session, expense))


def _preview(session: Session, ledger: Ledger, expense: LedgerExpense, draft: Draft) -> list[dict[str, Any]]:
    """The engine's before and after for a correction, without applying anything (12.7)."""
    state = load_state(session, ledger)
    before = state.net
    current = draft_of(session, expense)
    after = dict(before)
    if expense.deleted_at is None:
        for pid, paid in current.payers.items():
            key = state.guardian_of.get(str(pid), str(pid))
            after[key] = after.get(key, 0) - paid
        for pid, share in current.shares.items():
            key = state.guardian_of.get(str(pid), str(pid))
            after[key] = after.get(key, 0) + share
        for pid, paid in draft.payers.items():
            key = state.guardian_of.get(str(pid), str(pid))
            after[key] = after.get(key, 0) + paid
        for pid, share in draft.shares.items():
            key = state.guardian_of.get(str(pid), str(pid))
            after[key] = after.get(key, 0) - share
    return _changed(before, after)


def request_correction(session: Session, actor: Actor, expense_id: uuid.UUID, body: Any) -> dict[str, Any]:
    ledger = actor.ledger
    policy.require(actor.role, "correction.request")
    _writable(actor)
    expense = _locked_expense(session, ledger, expense_id)
    if expense.author_participant_id == actor.me.id:
        raise ApiError("INVALID_TRANSITION")  # the author edits directly
    if expense.version != body.base_version:
        raise ApiError("CORRECTION_SUPERSEDED", details={"current": expense.version})
    justification = clean_text(body.justification, "justification", minimum=10, maximum=500)
    if not (body.changes.model_fields_set):
        raise invalid("changes", "REQUIRED")
    draft = _correction_draft(session, ledger, expense, body.changes)
    preview = _preview(session, ledger, expense, draft)
    participants = _participants(session, ledger)
    author = participants[expense.author_participant_id]
    correction = LedgerCorrection(
        ledger_id=ledger.id,
        expense_id=expense.id,
        base_version=expense.version,
        requested_by_participant_id=actor.me.id,
        justification=justification or "",
        changes=body.changes.model_dump(mode="json", exclude_unset=True) | {"_preview": preview},
        approval_rule="AUTHOR" if _author_available(author) else "FALLBACK",
        expires_at=utcnow() + policy.CORRECTION_LIFETIME,
    )
    session.add(correction)
    session.flush()
    feed.bump(session, ledger, "correction.requested", actor=actor.me.id, subject=correction.id, payload={"expense_id": str(expense.id)})
    need = _approvers(session, ledger, correction)
    names = names_for(session, list(participants.values()))
    users = sorted(str(participants[pid].user_id) for pid in need["eligible"] if participants[pid].user_id)
    if users:
        _notify(session, "ledger.correction_requested", ledger, {"user_ids": users, "name": names[actor.me.id]})
    return {"correction": correction_view(session, correction, names, actor)}


def _complete(session: Session, ledger: Ledger, c: LedgerCorrection) -> str | None:
    """APPROVED or REJECTED once the rule is met, else None (still pending)."""
    approvals = {a.participant_id: a.decision for a in session.scalars(select(LedgerCorrectionApproval).where(LedgerCorrectionApproval.correction_id == c.id))}
    need = _approvers(session, ledger, c)
    eligible = set(need["eligible"])
    if any(decision == "REJECT" and pid in eligible for pid, decision in approvals.items()):
        return "REJECTED"
    approved = {pid for pid, decision in approvals.items() if decision == "APPROVE" and pid in eligible}
    if need["rule"] == "AUTHOR":
        return "APPROVED" if approved else None
    if need.get("mode") == "OWNER_PLUS_ONE":
        return "APPROVED" if need["owner"] in approved and len(approved) >= 2 else None
    return "APPROVED" if eligible and approved >= eligible else None


def answer_correction(session: Session, actor: Actor, correction_id: uuid.UUID, body: Any) -> dict[str, Any]:
    ledger = actor.ledger
    c = session.scalars(select(LedgerCorrection).where(LedgerCorrection.id == correction_id, LedgerCorrection.ledger_id == ledger.id).with_for_update()).first()
    if c is None:
        raise ApiError("NOT_FOUND")
    participants = _participants(session, ledger)
    names = names_for(session, list(participants.values()))
    if c.state == "SUPERSEDED":
        raise ApiError("CORRECTION_SUPERSEDED")
    if c.state != "PENDING":
        raise ApiError("INVALID_TRANSITION")
    if utcnow() >= c.expires_at:
        raise ApiError("INVALID_TRANSITION")  # the nightly job marks it EXPIRED
    reason = clean_text(body.reason, "reason", minimum=1, maximum=500, required=False)
    if body.decision == "WITHDRAW":
        if c.requested_by_participant_id != actor.me.id:
            raise ApiError("FORBIDDEN")
        c.state, c.decided_at = "WITHDRAWN", utcnow()
        c.version += 1
        feed.bump(session, ledger, "correction.withdrawn", actor=actor.me.id, subject=c.id)
        session.flush()
        return {"correction": correction_view(session, c, names, actor)}
    policy.require(actor.role, "correction.approve")
    _writable(actor)
    if actor.me.id == c.requested_by_participant_id:
        raise ApiError("FORBIDDEN")  # the requester never approves their own request (14.1)
    expense = _locked_expense(session, ledger, c.expense_id)
    if expense.version != c.base_version:
        c.state, c.decided_at = "SUPERSEDED", utcnow()
        c.version += 1
        session.flush()
        raise ApiError("CORRECTION_SUPERSEDED", details={"current": expense.version})
    if actor.me.id not in set(_approvers(session, ledger, c)["eligible"]):
        raise ApiError("FORBIDDEN")
    existing = session.get(LedgerCorrectionApproval, (c.id, actor.me.id))
    if existing is not None:
        raise ApiError("INVALID_TRANSITION")
    session.add(LedgerCorrectionApproval(correction_id=c.id, participant_id=actor.me.id, decision="APPROVE" if body.decision == "APPROVE" else "REJECT", reason=reason))
    session.flush()
    outcome = _complete(session, ledger, c)
    changed: list[dict[str, Any]] = []
    if outcome == "APPROVED":
        before = load_state(session, ledger).net
        changes = {k: v for k, v in c.changes.items() if not k.startswith("_")}
        from app.ledgers.schemas import CorrectionChanges

        draft = _correction_draft(session, ledger, expense, CorrectionChanges.model_validate(changes))
        _apply_draft(expense, draft)
        session.flush()
        _store_rows(session, expense, draft, replace=True)
        c.state, c.decided_at = "APPROVED", utcnow()
        c.version += 1
        write_revision(session, ledger, actor.me.id, expense, draft, "CORRECTED", correction_id=c.id)
        session.flush()
        changed = _changed(before, load_state(session, ledger).net)
    elif outcome == "REJECTED":
        c.state, c.decided_at = "REJECTED", utcnow()
        c.version += 1
        feed.bump(session, ledger, "correction.rejected", actor=actor.me.id, subject=c.id)
    else:
        c.version += 1
        feed.bump(session, ledger, "correction.answered", actor=actor.me.id, subject=c.id)
    if outcome:
        told = {participants[c.requested_by_participant_id].user_id} | {participants[uuid.UUID(r["participant_id"])].user_id for r in changed if uuid.UUID(r["participant_id"]) in participants}
        told.discard(None)
        if told:
            _notify(session, "ledger.correction_decided", ledger, {"user_ids": sorted(str(u) for u in told), "outcome": outcome})
    session.flush()
    return {"correction": correction_view(session, c, names, actor), "changed_balances": changed}


def list_corrections(session: Session, actor: Actor, state: str | None) -> dict[str, Any]:
    query = select(LedgerCorrection).where(LedgerCorrection.ledger_id == actor.ledger.id).order_by(LedgerCorrection.created_at.desc()).limit(200)
    if state:
        query = query.where(LedgerCorrection.state == state)
    names = names_for(session, list(_participants(session, actor.ledger).values()))
    return {"items": [correction_view(session, c, names, actor) for c in session.scalars(query)]}


def expire_corrections(session: Session, moment: datetime) -> int:
    """Nightly: PENDING corrections older than 30 days become EXPIRED (7.2.1)."""
    due = list(session.execute(select(LedgerCorrection.id, LedgerCorrection.ledger_id).where(LedgerCorrection.state == "PENDING", LedgerCorrection.expires_at <= moment).limit(200)).tuples())
    expired = 0
    for correction_id, ledger_id in due:
        ledger = _load_ledger(session, ledger_id, lock=True)  # lock order: ledger, then correction (11.6)
        c = session.scalars(select(LedgerCorrection).where(LedgerCorrection.id == correction_id).with_for_update()).first()
        if c is None or c.state != "PENDING":
            continue
        expired += 1
        c.state, c.decided_at = "EXPIRED", moment
        c.version += 1
        feed.bump(session, ledger, "correction.expired", subject=c.id)
        requester = session.get(LedgerParticipant, c.requested_by_participant_id)
        if requester is not None and requester.user_id:
            _notify(session, "ledger.correction_decided", ledger, {"user_ids": [str(requester.user_id)], "outcome": "EXPIRED"})
    return expired


# ---------------------------------------------------------------- settlements (CS-03, 12.8, 13.5, 13.8)


def _note(value: str | None) -> str | None:
    note = clean_text(value, "note", minimum=1, maximum=140, required=False)
    if note and ACCOUNT_NUMBER.search(note.translate(_BANGLA_DIGITS)):
        raise invalid("note", "LOOKS_LIKE_ACCOUNT_NUMBER")  # never store a wallet or account number (14.1)
    return note


def _party(participants: dict[uuid.UUID, LedgerParticipant], pid: uuid.UUID | None, field_name: str) -> LedgerParticipant:
    p = participants.get(pid) if pid else None
    if p is None:
        raise invalid(field_name, "REQUIRED" if pid is None else "INVALID_VALUE")
    if p.kind == "COMPANION":
        p = participants[p.responsible_participant_id]  # type: ignore[index]  # CS-C8: a companion's money goes through the guardian
    return p


def record_settlement(session: Session, actor: Actor, body: Any) -> tuple[dict[str, Any], int]:
    ledger = actor.ledger
    participants = _participants(session, ledger)
    names = names_for(session, list(participants.values()))
    if body.client_id is not None:
        found = session.scalars(select(LedgerSettlement).where(LedgerSettlement.ledger_id == ledger.id, LedgerSettlement.client_id == body.client_id)).first()
        if found is not None:
            event = session.scalars(select(LedgerSettlementEvent).where(LedgerSettlementEvent.settlement_id == found.id, LedgerSettlementEvent.action == "RECORDED")).first()
            if event is None or (event.reason or "") != _request_fingerprint(body):
                raise ApiError("DUPLICATE_CLIENT_ID")
            return {"settlement": settlement_view(found, names, actor.me.id), "ledger": _ledger_brief(session, actor), "duplicate_recovered": True}, 200
    try:
        amount = engine.parse_money(body.amount)
    except engine.InputError as error:
        raise _input(error) from error
    if body.direction is not None:
        policy.require(actor.role, "settlement.record_self")
        if body.from_participant_id is not None or body.to_participant_id is not None:
            raise invalid("direction")
        other = _party(participants, body.counterparty_id, "counterparty_id")
        if other.id == actor.me.id:
            raise invalid("counterparty_id", "SELF")
        source, target = (actor.me, other) if body.direction == "PAID" else (other, actor.me)
        confirmed = body.direction == "RECEIVED"  # the receiver's own record is the confirmation (CS-C7)
    else:
        policy.require(actor.role, "settlement.record_others")
        source = _party(participants, body.from_participant_id, "from_participant_id")
        target = _party(participants, body.to_participant_id, "to_participant_id")
        if source.id == target.id:
            raise invalid("to_participant_id", "SELF")
        confirmed = False
    if ledger.state != "OPEN" and not confirmed:
        raise ApiError("LEDGER_CLOSED")  # a closed ledger only takes "I received" (13.11)
    count = session.scalar(select(func.count()).select_from(LedgerSettlement).where(LedgerSettlement.ledger_id == ledger.id)) or 0
    if count >= policy.SETTLEMENT_LIMIT:
        raise ApiError("LEDGER_FULL")
    paid_on = body.paid_on or policy.dhaka_today()
    if paid_on > policy.dhaka_today() + timedelta(days=1) or paid_on < date(2000, 1, 1):
        raise invalid("paid_on", "OUT_OF_RANGE")
    note = _note(body.note)
    state = load_state(session, ledger)
    transfers, _ = state.transfers()
    owed = engine.overpays(amount, str(source.id), str(target.id), state.net, transfers)
    if owed is not None and not body.acknowledge_overpay:
        raise ApiError("OVERPAY_NOT_ACKNOWLEDGED", details={"owed_paisa": owed})
    settlement = LedgerSettlement(
        ledger_id=ledger.id, client_id=body.client_id, from_participant_id=source.id, to_participant_id=target.id,
        amount_paisa=amount, state="CONFIRMED" if confirmed else "PENDING", recorded_by_participant_id=actor.me.id,
        confirmed_by_participant_id=actor.me.id if confirmed else None, confirmed_at=utcnow() if confirmed else None,
        method_label=body.method_label, note=note, paid_on=paid_on,
    )
    session.add(settlement)
    session.flush()
    session.add(LedgerSettlementEvent(settlement_id=settlement.id, action="RECORDED", actor_participant_id=actor.me.id, reason=_request_fingerprint(body)))
    if confirmed:
        session.add(LedgerSettlementEvent(settlement_id=settlement.id, action="CONFIRMED", actor_participant_id=actor.me.id))
    feed.bump(session, ledger, "settlement.recorded", actor=actor.me.id, subject=settlement.id)
    session.flush()
    if not confirmed and target.user_id and target.id != actor.me.id:
        _notify(session, "ledger.settlement_to_confirm", ledger, {"user_id": str(target.user_id), "name": names[source.id], "amount": engine.paisa_text(amount)})
    warning = "REVERSE_BALANCE" if owed is not None else None
    return {"settlement": settlement_view(settlement, names, actor.me.id), "ledger": _ledger_brief(session, actor), "warning": warning}, 201


def answer_settlement(session: Session, actor: Actor, settlement_id: uuid.UUID, body: Any) -> dict[str, Any]:
    """13.8: CONFIRM or REJECT by the receiver from PENDING; VOID by the recorder from PENDING; from
    CONFIRMED, VOID needs both people of the payment (one side can never undo a confirmed payment).

    - When the other side has no account (a placeholder, or a member who deleted the account), nobody could ever
      agree, so the side with an account decides alone, whoever recorded the payment (#120).
    - REJECT is allowed on a closed ledger too: it only ends a pending claim and never changes a balance (#121).
    - KEEP answers an open cancel request: the person who asked withdraws it, the other side declines it (#123).
    """
    ledger = actor.ledger
    s = session.scalars(select(LedgerSettlement).where(LedgerSettlement.id == settlement_id, LedgerSettlement.ledger_id == ledger.id).with_for_update()).first()
    if s is None:
        raise ApiError("NOT_FOUND")
    policy.require(actor.role, "settlement.answer")
    _check_version(s.version, body.expected_version)
    reason = clean_text(body.reason, "reason", minimum=1, maximum=500, required=False)
    if reason and ACCOUNT_NUMBER.search(reason.translate(_BANGLA_DIGITS)):
        raise invalid("reason", "LOOKS_LIKE_ACCOUNT_NUMBER")
    me = actor.me.id
    participants = _participants(session, ledger)
    names = names_for(session, list(participants.values()))
    action: str
    if body.answer in ("CONFIRM", "REJECT"):
        if s.to_participant_id != me:
            raise ApiError("FORBIDDEN")  # receiver only (CS-03)
        if s.state != "PENDING":
            raise ApiError("INVALID_TRANSITION")
        if body.answer == "CONFIRM":
            s.state, s.confirmed_by_participant_id, s.confirmed_at = "CONFIRMED", me, utcnow()
            action = "CONFIRMED"
        else:
            s.state, action = "REJECTED", "REJECTED"
    elif body.answer == "KEEP":
        if me not in (s.from_participant_id, s.to_participant_id):
            raise ApiError("FORBIDDEN")
        if s.state != "CONFIRMED" or s.void_requested_by_participant_id is None:
            raise ApiError("INVALID_TRANSITION")  # there is no cancel request to answer
        action = "VOID_WITHDRAWN" if s.void_requested_by_participant_id == me else "VOID_DECLINED"
        s.void_requested_by_participant_id = None
    else:
        if s.state == "PENDING":
            if s.recorded_by_participant_id != me:
                raise ApiError("FORBIDDEN")
            s.state, action = "VOIDED", "VOIDED"
        elif s.state == "CONFIRMED":
            if me not in (s.from_participant_id, s.to_participant_id):
                raise ApiError("FORBIDDEN")
            other = s.to_participant_id if me == s.from_participant_id else s.from_participant_id
            alone = participants[other].user_id is None
            if alone:
                s.state, action = "VOIDED", "VOIDED"
            elif s.void_requested_by_participant_id is None:
                s.void_requested_by_participant_id, action = me, "VOID_REQUESTED"
            elif s.void_requested_by_participant_id == me:
                raise ApiError("INVALID_TRANSITION")  # waiting for the other person
            else:
                s.state, action = "VOIDED", "VOIDED"
        else:
            raise ApiError("INVALID_TRANSITION")
    s.version += 1
    s.updated_at = utcnow()
    session.add(LedgerSettlementEvent(settlement_id=s.id, action=action, actor_participant_id=me, reason=reason))
    feed.bump(session, ledger, f"settlement.{action.lower()}", actor=me, subject=s.id)
    session.flush()
    if action != "VOIDED" or s.confirmed_at is not None:  # withdrawing a payment nobody confirmed needs no message
        if action in ("VOID_REQUESTED", "VOID_WITHDRAWN", "VOID_DECLINED"):
            # Only the other side of the payment can answer a cancel request, so only they are asked (#123).
            other = s.to_participant_id if me == s.from_participant_id else s.from_participant_id
            told = {participants[other].user_id}
        else:
            told = {participants[s.recorded_by_participant_id].user_id, participants[s.from_participant_id].user_id}
            if action == "VOIDED":
                told.add(participants[s.to_participant_id].user_id)
        told.discard(None)
        told.discard(actor.user_id)
        if told:
            _notify(session, "ledger.settlement_answered", ledger, {"user_ids": sorted(str(u) for u in told), "amount": engine.paisa_text(s.amount_paisa), "outcome": action})
    return {"settlement": settlement_view(s, names, me), "ledger": _ledger_brief(session, actor)}


def list_settlements(session: Session, actor: Actor, state: str | None) -> dict[str, Any]:
    query = select(LedgerSettlement).where(LedgerSettlement.ledger_id == actor.ledger.id).order_by(LedgerSettlement.created_at.desc()).limit(500)
    if state:
        if state not in ("PENDING", "CONFIRMED", "REJECTED", "VOIDED"):
            raise invalid("state")
        query = query.where(LedgerSettlement.state == state)
    if actor.former:
        query = query.where(or_(LedgerSettlement.from_participant_id == actor.me.id, LedgerSettlement.to_participant_id == actor.me.id))
    rows = list(session.scalars(query))
    names = names_for(session, list(_participants(session, actor.ledger).values()))
    history: dict[uuid.UUID, list[dict[str, Any]]] = defaultdict(list)
    if rows:
        for e in session.scalars(select(LedgerSettlementEvent).where(LedgerSettlementEvent.settlement_id.in_([s.id for s in rows])).order_by(LedgerSettlementEvent.created_at)):
            history[e.settlement_id].append({
                "action": e.action, "actor_name": names.get(e.actor_participant_id) if e.actor_participant_id else None,
                "reason": e.reason if e.action != "RECORDED" else None, "migrated": e.migrated, "at": _iso(e.created_at),
            })
    return {"items": [settlement_view(s, names, actor.me.id) | {"history": history[s.id]} for s in rows], "seq": actor.ledger.seq}


def remind_settlements(session: Session, moment: datetime) -> int:
    """Once, 3 days after recording: remind the receiver of a pending settlement (13.8)."""
    rows = list(session.scalars(select(LedgerSettlement).where(LedgerSettlement.state == "PENDING", LedgerSettlement.reminded_at.is_(None), LedgerSettlement.created_at <= moment - timedelta(days=3)).with_for_update(skip_locked=True).limit(200)))
    for s in rows:
        s.reminded_at = moment
        receiver = session.get(LedgerParticipant, s.to_participant_id)
        payer = session.get(LedgerParticipant, s.from_participant_id)
        ledger = session.get(Ledger, s.ledger_id)
        if receiver is not None and receiver.user_id and ledger is not None and payer is not None:
            name = names_for(session, [payer])[payer.id]
            _notify(session, "ledger.settlement_to_confirm", ledger, {"user_id": str(receiver.user_id), "name": name, "amount": engine.paisa_text(s.amount_paisa)}, dedupe_key=f"ledger.settlement_reminder:{s.id}")
    return len(rows)


def remind_unsettled(session: Session, moment: datetime) -> int:
    """10.10: debtors are reminded once 3 days and once 14 days after the end date."""
    today = policy.dhaka_today(moment)
    sent = 0
    for days in (3, 14):
        for ledger in session.scalars(select(Ledger).where(Ledger.state == "OPEN", Ledger.end_date == today - timedelta(days=days)).limit(500)):
            state = load_state(session, ledger)
            for p in state.participants:
                balance = state.position(p.id).balance
                if p.user_id and balance < 0 and str(p.id) not in state.guardian_of and _notify_once(session, ledger, p, balance, days):
                    sent += 1
    return sent


def _notify_once(session: Session, ledger: Ledger, p: LedgerParticipant, balance: int, days: int) -> bool:
    body = {"ledger_id": str(ledger.id), "ledger_title": ledger.title, "user_id": str(p.user_id), "amount": engine.paisa_text(-balance)}
    return notify.emit(session, "ledger.reminder_unsettled", ledger.id, body, aggregate_type="ledger", dedupe_key=f"ledger.reminder_unsettled:{ledger.id}:{p.id}:{days}")


def check_invariants(session: Session, moment: datetime) -> int:
    """13.10 rule 4: recompute every open ledger from raw rows; a mismatch is logged as an operations alert."""
    import logging

    logger = logging.getLogger("abhijatri.ledgers")
    problems = 0
    for ledger in session.scalars(select(Ledger).where(Ledger.state == "OPEN").limit(5000)):
        try:
            state = load_state(session, ledger)
            raw: dict[str, int] = defaultdict(int)
            for e in session.scalars(select(LedgerExpense).where(LedgerExpense.ledger_id == ledger.id, LedgerExpense.deleted_at.is_(None))):
                d = draft_of(session, e)
                if sum(d.payers.values()) != e.amount_paisa or sum(d.shares.values()) != e.amount_paisa:
                    raise engine.LedgerInvariantError("expense rows do not add up")
                for pid, v in d.payers.items():
                    raw[state.guardian_of.get(str(pid), str(pid))] += v
                for pid, v in d.shares.items():
                    raw[state.guardian_of.get(str(pid), str(pid))] -= v
            for s in session.scalars(select(LedgerSettlement).where(LedgerSettlement.ledger_id == ledger.id, LedgerSettlement.state == "CONFIRMED")):
                raw[str(s.from_participant_id)] += s.amount_paisa
                raw[str(s.to_participant_id)] -= s.amount_paisa
            nets = state.net
            if any(raw.get(pid, 0) != nets.get(pid, 0) for pid in set(raw) | set(nets)):
                raise engine.LedgerInvariantError("aggregated and raw balances differ")
            state.transfers()
        except engine.LedgerInvariantError as error:
            problems += 1
            logger.error("ledger invariant failed", extra={"ledger_id": str(ledger.id), "check": str(error)})
    return problems


# ---------------------------------------------------------------- balance breakdown (13.6, screen 7)


def balance_breakdown(session: Session, actor: Actor, participant_id: uuid.UUID) -> dict[str, Any]:
    ledger = actor.ledger
    participants = _participants(session, ledger)
    target = participants.get(participant_id)
    if target is None:
        raise ApiError("NOT_FOUND")
    if actor.former and target.id != actor.me.id:
        raise ApiError("NOT_FOUND")
    state = load_state(session, ledger)
    names = state.names
    counted = [pid for pid, guardian in state.guardian_of.items() if guardian == str(target.id)]
    ids = [target.id, *[uuid.UUID(c) for c in counted]]
    lines = []
    paid_total = share_total = 0
    query = (
        select(LedgerExpense)
        .where(LedgerExpense.ledger_id == ledger.id, LedgerExpense.deleted_at.is_(None))
        .where(or_(
            LedgerExpense.id.in_(select(LedgerExpensePayer.expense_id).where(LedgerExpensePayer.participant_id.in_(ids))),
            LedgerExpense.id.in_(select(LedgerExpenseShare.expense_id).where(LedgerExpenseShare.participant_id.in_(ids))),
        ))
        .order_by(LedgerExpense.incurred_on, LedgerExpense.created_at)
    )
    expenses = list(session.scalars(query))
    payers, shares = _rows_of(session, [e.id for e in expenses])
    for e in expenses:
        paid = sum(v for pid, v in payers[e.id].items() if pid in ids)
        share = sum(v[0] for pid, v in shares[e.id].items() if pid in ids)
        draft = draft_of(session, e)
        extra = _extra_of(e, participants, draft)
        paid_total += paid
        share_total += share
        lines.append({
            "expense_id": str(e.id), "description": e.description, "incurred_on": _iso(e.incurred_on), "category": e.category,
            "category_label": category_label(e.category), "method": e.split_method, "amount_paisa": e.amount_paisa,
            "paid_paisa": paid, "share_paisa": share, "got_extra_paisa": any(pid in extra for pid in map(str, ids)),
        })
    sent = received = 0
    settlement_lines = []
    for s in session.scalars(select(LedgerSettlement).where(LedgerSettlement.ledger_id == ledger.id, LedgerSettlement.state.in_(("CONFIRMED", "PENDING")), or_(LedgerSettlement.from_participant_id == target.id, LedgerSettlement.to_participant_id == target.id)).order_by(LedgerSettlement.created_at)):
        if s.state == "CONFIRMED":
            if s.from_participant_id == target.id:
                sent += s.amount_paisa
            else:
                received += s.amount_paisa
        settlement_lines.append(settlement_view(s, names, actor.me.id))
    net = paid_total - share_total + sent - received
    if net != state.position(target.id).balance:
        raise engine.LedgerInvariantError("breakdown does not reproduce the balance")
    transfers, optimal = state.transfers()
    mine = [t for t in transfers if str(target.id) in (t.from_id, t.to_id)]
    return {
        "participant": participant_view(state, target, actor.me.id),
        "equation": {"paid_paisa": paid_total, "share_paisa": share_total, "sent_paisa": sent, "received_paisa": received, "net_paisa": net},
        "expenses": lines,
        "settlements": settlement_lines,
        "transfers": [
            {
                "from": t.from_id, "to": t.to_id, "from_name": names.get(uuid.UUID(t.from_id)), "to_name": names.get(uuid.UUID(t.to_id)),
                "amount_paisa": t.amount,
                "direct": _transacted(session, ledger.id, uuid.UUID(t.from_id), uuid.UUID(t.to_id)),
                "from_net_paisa": state.net.get(t.from_id, 0), "to_net_paisa": state.net.get(t.to_id, 0),
            }
            for t in mine
        ],
        "transfers_optimal": optimal,
    }


def _transacted(session: Session, ledger_id: uuid.UUID, a: uuid.UUID, b: uuid.UUID) -> bool:
    """13.6: did these two ever share an expense where one paid? Used for the "saves a payment" note."""
    paid_by_b = select(LedgerExpensePayer.expense_id).where(LedgerExpensePayer.participant_id == b)
    shared_by_a = select(LedgerExpenseShare.expense_id).where(LedgerExpenseShare.participant_id == a, LedgerExpenseShare.share_paisa > 0)
    return session.scalar(select(func.count()).select_from(LedgerExpense).where(LedgerExpense.ledger_id == ledger_id, LedgerExpense.deleted_at.is_(None), LedgerExpense.id.in_(paid_by_b), LedgerExpense.id.in_(shared_by_a))) != 0


# ---------------------------------------------------------------- sync feed (12.11, 15.3)

FEED_DAYS = 30


def changes(session: Session, actor: Actor, after_seq: int) -> dict[str, Any]:
    ledger = actor.ledger
    if after_seq < 0 or after_seq > ledger.seq:
        raise invalid("after_seq", "OUT_OF_RANGE")
    events = list(session.scalars(select(LedgerEvent).where(LedgerEvent.ledger_id == ledger.id, LedgerEvent.seq > after_seq).order_by(LedgerEvent.seq).limit(2001)))
    too_old = bool(events) and events[0].created_at < utcnow() - timedelta(days=FEED_DAYS)
    full = after_seq == 0 or too_old or len(events) > 2000 or any(e.kind == "ledger.migrated" for e in events)
    if full:
        return {"seq": ledger.seq, "full_resync": True, "expenses": [], "settlements": [], "corrections": [], "participants": [], "ledger": None}
    subjects: dict[str, set[uuid.UUID]] = defaultdict(set)
    for e in events:
        if e.subject_id is None:
            continue
        subjects[e.kind.split(".", 1)[0]].add(e.subject_id)
    names = names_for(session, list(_participants(session, ledger).values()))
    expense_ids = list(subjects["expense"])
    own = _visible_expense_filter(actor)
    expense_query = select(LedgerExpense).where(LedgerExpense.id.in_(expense_ids), LedgerExpense.ledger_id == ledger.id)
    if own is not None:
        expense_query = expense_query.where(own)
    expenses = list(session.scalars(expense_query)) if expense_ids else []
    payers, shares = _rows_of(session, [e.id for e in expenses])
    settlement_ids = list(subjects["settlement"])
    settlement_query = select(LedgerSettlement).where(LedgerSettlement.id.in_(settlement_ids), LedgerSettlement.ledger_id == ledger.id)
    if actor.former:
        settlement_query = settlement_query.where(or_(LedgerSettlement.from_participant_id == actor.me.id, LedgerSettlement.to_participant_id == actor.me.id))
    settlements = list(session.scalars(settlement_query)) if settlement_ids else []
    correction_ids = list(subjects["correction"])
    corrections = list(session.scalars(select(LedgerCorrection).where(LedgerCorrection.id.in_(correction_ids), LedgerCorrection.ledger_id == ledger.id))) if correction_ids and not actor.former else []
    ledger_changed = any(e.kind.split(".", 1)[0] in ("ledger", "participant", "plan") for e in events)
    return {
        "seq": ledger.seq,
        "full_resync": False,
        "expenses": [expense_view(e, payers[e.id], shares[e.id], names, actor.me.id) for e in expenses],
        "settlements": [settlement_view(s, names, actor.me.id) for s in settlements],
        "corrections": [correction_view(session, c, names, actor) for c in corrections],
        "participants": summary(session, actor)["participants"] if ledger_changed else [],
        "ledger": ledger_header(session, ledger) if ledger_changed else None,
    }


def activity(session: Session, actor: Actor, *, before_seq: int | None, limit: int) -> dict[str, Any]:
    """The ledger event feed as an activity list (10.11): who did what, without amounts or notes."""
    query = select(LedgerEvent).where(LedgerEvent.ledger_id == actor.ledger.id).order_by(LedgerEvent.seq.desc()).limit(limit)
    if before_seq is not None:
        query = query.where(LedgerEvent.seq < before_seq)
    if actor.former:
        query = query.where(LedgerEvent.actor_participant_id == actor.me.id)
    names = names_for(session, list(_participants(session, actor.ledger).values()))
    rows = list(session.scalars(query))
    return {"items": [{"seq": e.seq, "kind": e.kind, "actor_name": names.get(e.actor_participant_id) if e.actor_participant_id else None, "subject_id": str(e.subject_id) if e.subject_id else None, "at": _iso(e.created_at)} for e in rows]}


# ---------------------------------------------------------------- tour Budget tab (12.2, AM-7)


def tour_budget(session: Session, user_id: uuid.UUID, tour_id: uuid.UUID, confirmed: bool) -> dict[str, Any]:
    """``GET /tours/{public_id}/budget``: ``{ledger_id, locked, summary}``; locked before confirmation."""
    ledger = tour_link.ledger_for_tour(session, tour_id) if confirmed else None
    if ledger is None:
        return {"ledger_id": None, "locked": True, "summary": None}
    actor = open_ledger(session, user_id, ledger.id)
    return {"ledger_id": str(ledger.id), "locked": False, "summary": summary(session, actor)}


def staff_expenses(session: Session, tour_id: uuid.UUID) -> dict[str, Any]:
    """Break-glass read (14.1) of a tour's ledger for the tour operations view; audited by the caller."""
    ledger = tour_link.ledger_for_tour(session, tour_id)
    if ledger is None:
        return {"ledger_id": None, "items": []}
    state = load_state(session, ledger)
    rows = list(session.scalars(select(LedgerExpense).where(LedgerExpense.ledger_id == ledger.id).order_by(LedgerExpense.created_at.desc()).limit(500)))
    payers, shares = _rows_of(session, [e.id for e in rows])
    return {
        "ledger_id": str(ledger.id),
        "items": [expense_view(e, payers[e.id], shares[e.id], state.names, None) for e in rows],
        "participants": [participant_view(state, p, None) for p in state.participants],
    }


__all__ = ["FORMER_LABEL", "Actor", "open_ledger"]
