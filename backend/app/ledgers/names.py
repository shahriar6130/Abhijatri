"""Participant names that tell people apart in one ledger (#184).

Two participants called "Rafi" make "who owes whom", the payer picker, settlement history and the CSV ambiguous, so a
payment could be recorded against the wrong person. Names are compared as the frontend compares them
(``frontend/src/features/ledgers/names.ts``): NFC, trimmed, inner spaces collapsed, case-folded. Everyone who has
been in the ledger counts, former participants included, because their balances and history stay visible.

- An organiser adding or renaming a placeholder or companion, or creating a ledger with placeholders, is refused
  with ``409 DUPLICATE_NAME`` naming the field.
- A member who joins (invitation, claimed placeholder, tour membership) cannot be refused for their own name, so
  they get the first free "Name (2)", "Name (3)" ... instead. The label stays at most 60 characters.
- Members are shown by their account's current first name, which can change after they join. ``display_names``
  therefore makes every name shown in one ledger distinct: the earlier participant (by position) keeps the name and
  a later one is shown as "Name (2)". Balances, transfers, the payer picker, settlements and the CSV all use it.
"""

from __future__ import annotations

import unicodedata
import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.ledgers.models import LedgerParticipant
from app.models import User

MAX_LABEL = 60


def name_key(label: str) -> str:
    """The form two names are compared in: NFC, trimmed, inner whitespace collapsed, case-folded."""
    return " ".join(unicodedata.normalize("NFC", label).split()).casefold()


def display_names(session: Session, participants: list[LedgerParticipant]) -> dict[uuid.UUID, str]:
    """The name each participant is shown by, distinct within the ledger.

    Members: the first word of their account's display name as it is now; placeholders, companions and anyone whose
    account is gone: the stored label ("Former participant", CS-A7). Clashes are resolved by position.
    """
    user_ids = [p.user_id for p in participants if p.user_id]
    current = {uid: name for uid, name in session.execute(select(User.id, User.display_name).where(User.id.in_(user_ids)))} if user_ids else {}
    out: dict[uuid.UUID, str] = {}
    seen: set[str] = set()
    for p in sorted(participants, key=lambda row: (row.position, str(row.id))):
        if p.kind == "MEMBER" and p.user_id is None:
            # A deleted account is anonymised as "Former participant" (CS-A7); every such row keeps exactly that
            # label, so no suffix hints at which person it was. The name stays taken for everyone else.
            out[p.id] = p.label
            seen.add(name_key(p.label))
            continue
        base = p.label
        if p.user_id and current.get(p.user_id):
            base = (current[p.user_id].strip().split(" ")[0] or p.label)[:MAX_LABEL]
        shown = distinct_label(base, seen)
        seen.add(name_key(shown))
        out[p.id] = shown
    return out


def taken_names(session: Session, ledger_id: uuid.UUID, *, except_id: uuid.UUID | None = None) -> set[str]:
    """Name keys of everyone who has been in the ledger (left participants included), as shown, minus ``except_id``."""
    rows = list(session.scalars(select(LedgerParticipant).where(LedgerParticipant.ledger_id == ledger_id)))
    return {name_key(shown) for pid, shown in display_names(session, rows).items() if pid != except_id}


def duplicate_name(field: str) -> ApiError:
    return ApiError("DUPLICATE_NAME", field_errors=[{"field": field, "code": "DUPLICATE_NAME"}])


def require_unique(session: Session, ledger_id: uuid.UUID, label: str, field: str, *, except_id: uuid.UUID | None = None) -> None:
    if name_key(label) in taken_names(session, ledger_id, except_id=except_id):
        raise duplicate_name(field)


def first_repeat(labels: Iterable[str], taken: set[str]) -> int | None:
    """Index of the first label that repeats ``taken`` or an earlier label of the list; ``None`` when all differ."""
    seen = set(taken)
    for index, label in enumerate(labels):
        key = name_key(label)
        if key in seen:
            return index
        seen.add(key)
    return None


def distinct_label(label: str, taken: set[str]) -> str:
    """``label`` if nobody has it yet, otherwise the first free ``label (n)``, n from 2, within 60 characters."""
    if name_key(label) not in taken:
        return label
    n = 2
    while True:
        suffix = f" ({n})"
        candidate = label[: MAX_LABEL - len(suffix)].rstrip() + suffix
        if name_key(candidate) not in taken:
            return candidate
        n += 1


def member_label(session: Session, ledger_id: uuid.UUID, label: str, *, except_id: uuid.UUID | None = None) -> str:
    """The label for a member who joins: their first name, made distinct when it is already taken."""
    return distinct_label(label, taken_names(session, ledger_id, except_id=except_id))
