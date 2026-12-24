"""Request bodies of the ledger API (Features/Cost-Splitter-System-Design.md 12).

Every model refuses unknown fields (``422 VALIDATION_FAILED`` / ``UNKNOWN_FIELD``). Money is text (or a
whole number) and is parsed by ``engine.parse_money``; a JSON float is refused because it cannot hold paisa
exactly (B1). Free text is NFC-normalised and trimmed by the service.
"""

from __future__ import annotations

import uuid
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr

Amount = StrictStr | StrictInt


class _Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PlanIn(_Body):
    """``PUT /ledgers/{id}/plan`` and the ``plan`` of ``POST /ledgers`` (12.10, CS-05)."""

    expected_version: int | None = None
    source: Literal["MANUAL", "TOUR_RANGE", "TRIP_BRIEF", "NONE"]
    basis: Literal["PER_PERSON_PER_DAY", "PER_PERSON_PER_TRIP", "GROUP_PER_TRIP"] | None = None
    min: Amount | None = None
    max: Amount | None = None
    party_size: int | None = Field(default=None, ge=1, le=30)
    brief_id: uuid.UUID | None = None


class PlaceholderIn(_Body):
    label: StrictStr


class LedgerCreate(_Body):
    client_id: uuid.UUID | None = None
    title: StrictStr
    start_date: date | None = None
    end_date: date | None = None
    placeholders: list[PlaceholderIn] = Field(default_factory=list, max_length=29)
    plan: PlanIn | None = None


class LedgerPatch(_Body):
    expected_version: int
    title: StrictStr | None = None
    start_date: date | None = None
    end_date: date | None = None
    clear_dates: bool = False
    owner_participant_id: uuid.UUID | None = None


class CloseIn(_Body):
    expected_version: int | None = None
    confirm_unsettled: bool = False


class ParticipantCreate(_Body):
    kind: Literal["PLACEHOLDER", "COMPANION"]
    label: StrictStr
    responsible_participant_id: uuid.UUID | None = None


class ParticipantPatch(_Body):
    role: Literal["ORGANISER", "PARTICIPANT"] | None = None
    include_in_new: bool | None = None
    default_weight: int | None = Field(default=None, ge=1, le=99)
    remove: bool = False
    label: StrictStr | None = None


class InvitationCreate(_Body):
    kind: Literal["LINK", "PERSONAL"]
    max_uses: int | None = Field(default=None, ge=1, le=30)
    expires_in_days: int | None = Field(default=None, ge=1, le=30)
    placeholder_participant_id: uuid.UUID | None = None


class InvitationPatch(_Body):
    revoke: Literal[True]


class TokenIn(_Body):
    token: StrictStr = Field(min_length=20, max_length=200)


class PayerIn(_Body):
    participant_id: uuid.UUID
    amount: Amount


class EntryIn(_Body):
    participant_id: uuid.UUID
    value: Amount | None = None


class SplitIn(_Body):
    method: Literal["EQUAL", "EXACT", "PERCENT", "SHARES"]
    entries: list[EntryIn] = Field(min_length=1, max_length=30)


class ForeignIn(_Body):
    """Phase 5 (CS-E2): the amount as paid abroad, with the traveller's own rate (BDT per unit)."""

    amount: Amount
    currency: StrictStr = Field(pattern=r"^[A-Z]{3}$")
    exponent: int = Field(ge=0, le=4)
    rate: StrictStr = Field(max_length=24)
    source: StrictStr = Field(default="manual", max_length=40)


class ExpenseCreate(_Body):
    client_id: uuid.UUID | None = None
    description: StrictStr
    amount: Amount | None = None
    currency: Literal["BDT"] = "BDT"
    category: StrictStr
    incurred_on: date | None = None
    payers: list[PayerIn] | None = Field(default=None, max_length=30)
    split: SplitIn | None = None
    note: StrictStr | None = None
    original: ForeignIn | None = None
    receipt_object: StrictStr | None = Field(default=None, max_length=200, description="Refused (422 NOT_SUPPORTED) until receipt upload ships (#185).")


class ExpenseEdit(_Body):
    expected_version: int
    delete: bool = False
    restore: bool = False
    description: StrictStr | None = None
    amount: Amount | None = None
    currency: Literal["BDT"] | None = None
    category: StrictStr | None = None
    incurred_on: date | None = None
    payers: list[PayerIn] | None = Field(default=None, max_length=30)
    split: SplitIn | None = None
    note: StrictStr | None = None
    original: ForeignIn | None = None
    receipt_object: StrictStr | None = Field(default=None, max_length=200, description="Refused (422 NOT_SUPPORTED) until receipt upload ships (#185).")


class FlagIn(_Body):
    action: Literal["FLAG", "RESOLVE"] = "FLAG"
    reason: StrictStr | None = None


class CorrectionChanges(_Body):
    description: StrictStr | None = None
    amount: Amount | None = None
    category: StrictStr | None = None
    incurred_on: date | None = None
    payers: list[PayerIn] | None = Field(default=None, max_length=30)
    split: SplitIn | None = None
    note: StrictStr | None = None


class CorrectionCreate(_Body):
    base_version: int
    justification: StrictStr
    changes: CorrectionChanges


class CorrectionAnswer(_Body):
    decision: Literal["APPROVE", "REJECT", "WITHDRAW"]
    reason: StrictStr | None = None


class SettlementCreate(_Body):
    client_id: uuid.UUID | None = None
    direction: Literal["PAID", "RECEIVED"] | None = None
    counterparty_id: uuid.UUID | None = None
    from_participant_id: uuid.UUID | None = None
    to_participant_id: uuid.UUID | None = None
    amount: Amount
    method_label: Literal["BKASH", "NAGAD", "ROCKET", "CASH", "BANK", "OTHER"] | None = None
    paid_on: date | None = None
    note: StrictStr | None = None
    acknowledge_overpay: bool = False


class SettlementAnswer(_Body):
    answer: Literal["CONFIRM", "REJECT", "VOID", "KEEP"]
    expected_version: int
    reason: StrictStr | None = None


class FeedbackIn(_Body):
    """Phase 5 (16.6): an organiser offers, every participant answers."""

    action: Literal["OFFER", "AGREE", "DECLINE"]


class LinkTourIn(_Body):
    """Phase 5 (7.1.3, U-7): link this standalone ledger to a tour the owner created."""

    tour_public_id: StrictStr = Field(max_length=20)
    expected_version: int
