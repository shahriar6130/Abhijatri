"""Who may do what in a ledger (Features/Cost-Splitter-System-Design.md 14.2).

Gate order on every ledger route: feature on -> participant of this ledger (current, or former within the
window of CS-A6) -> role allows the action -> state of the resource. A person who is not a participant
gets ``404 NOT_FOUND`` so a ledger's existence is never revealed; a participant whose role does not allow
an action gets ``403 FORBIDDEN``.

The same table serves standalone and tour-linked ledgers (constraint 5). For a tour-linked ledger the
tour's Creator is the Owner and its Co-organizers are Organisers (``tour_link.role_for``); roles there
change only through the tour.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from app.config import get_settings
from app.errors import ApiError

OWNER, ORGANISER, PARTICIPANT, FORMER = "OWNER", "ORGANISER", "PARTICIPANT", "FORMER"
ROLES = (OWNER, ORGANISER, PARTICIPANT, FORMER)

# 14.2: the fifteen policy actions. "settlement.answer" is further limited to the receiver by the service,
# "expense.edit_own" to the author and "expense.flag" to people the expense affects (or organisers).
PERMISSIONS: dict[str, frozenset[str]] = {
    "ledger.edit": frozenset({OWNER, ORGANISER}),
    "ledger.invite": frozenset({OWNER, ORGANISER}),
    "ledger.roles": frozenset({OWNER}),
    "ledger.participants": frozenset({OWNER, ORGANISER}),
    "expense.add": frozenset({OWNER, ORGANISER, PARTICIPANT}),
    "expense.edit_own": frozenset({OWNER, ORGANISER, PARTICIPANT}),
    "expense.flag": frozenset({OWNER, ORGANISER, PARTICIPANT, FORMER}),
    "correction.request": frozenset({OWNER, ORGANISER}),
    "correction.approve": frozenset({OWNER, ORGANISER, PARTICIPANT, FORMER}),
    "settlement.record_self": frozenset({OWNER, ORGANISER, PARTICIPANT, FORMER}),
    "settlement.record_others": frozenset({OWNER, ORGANISER}),
    "settlement.answer": frozenset({OWNER, ORGANISER, PARTICIPANT, FORMER}),
    "plan.set": frozenset({OWNER, ORGANISER}),
    "ledger.close": frozenset({OWNER, ORGANISER}),
    "ledger.reopen": frozenset({OWNER}),
}

FEATURE = "ledgers"
OPEN_LEDGER_LIMIT = 20  # per Member (CS-A9)
PARTICIPANT_LIMIT = 30
EXPENSE_LIMIT = 5_000
SETTLEMENT_LIMIT = 2_000
FORMER_WINDOW = timedelta(days=90)  # CS-A6
FALLBACK_AFTER = timedelta(days=7)  # 7.2.1: author has not answered
CORRECTION_LIFETIME = timedelta(days=30)
INVITATION_DAYS = 7
# Receipt upload (Phase 5) is not built. Until it is, a receipt_object is refused and none is reported (#185); when it
# ships, accept only an upload this caller made for this ledger through app/media.py, after quarantine.
RECEIPTS_ENABLED = False
DATE_SLACK = timedelta(days=7)  # CS-B2: incurred within the ledger dates +- 7 days


def now() -> datetime:
    return datetime.now(UTC)


def dhaka_today(at: datetime | None = None) -> date:
    return (at or now()).astimezone(get_settings().display_tz).date()


def feature_on() -> bool:
    return FEATURE in get_settings().enabled_features


def can(role: str, action: str) -> bool:
    if action not in PERMISSIONS:  # a typo must fail loudly in tests, not grant anything
        raise KeyError(action)
    return role in PERMISSIONS[action]


def require(role: str, action: str) -> None:
    if not can(role, action):
        raise ApiError("FORBIDDEN")


def role_of(participant_role: str | None, left_at: datetime | None) -> str:
    """The effective policy role of a member row."""
    if left_at is not None:
        return FORMER
    return participant_role if participant_role in (OWNER, ORGANISER, PARTICIPANT) else PARTICIPANT


def former_may_see(closed_at: datetime | None, balance_paisa: int, at: datetime | None = None) -> bool:
    """CS-A6: until the confirmed balance is zero or 90 days after the ledger closes, whichever is later."""
    if balance_paisa != 0 or closed_at is None:
        return True
    return (at or now()) < closed_at + FORMER_WINDOW
