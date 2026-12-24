"""Typed request bodies for the Tours API (Docs/Backend/Tourmate-Backend.md C-01).

Shape checks live here, so a missing or malformed field is a ``422 VALIDATION_FAILED`` with
``field_errors`` instead of a 500, and ``"false"`` is false. Business rules (lengths after cleaning, enum
membership with tour-specific codes, dates against the tour) stay in the services, which keep their exact
field-error codes.

Compatibility rule: bodies of routes that existed before these models (``_Lenient``) ignore unknown fields,
as the untyped routes did, so no current client breaks. Bodies of new routes (``_Strict``) refuse unknown
fields with ``UNKNOWN_FIELD``, like the ledger and community APIs.
"""

import uuid
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class _Lenient(BaseModel):
    model_config = ConfigDict(extra="ignore")

    def fields(self) -> dict[str, Any]:
        """Only the fields the client sent: services tell "not sent" from an explicit null."""
        return self.model_dump(mode="json", exclude_unset=True, by_alias=True)


class _Strict(_Lenient):
    model_config = ConfigDict(extra="forbid")


Body = _Lenient  # every request body of this module


class EmptyIn(_Strict):
    pass


# ---------------------------------------------------------------- the wizard (TM 9.2)


class TourFields(_Lenient):
    """Every wizard field. Dates and the deadline stay text so the service answers ``INVALID_FORMAT``."""

    title: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    destinations: list[str] | None = Field(default=None, max_length=50)
    start_date: str | None = Field(default=None, max_length=40, description="YYYY-MM-DD")
    end_date: str | None = Field(default=None, max_length=40, description="YYYY-MM-DD")
    recruit_deadline: str | None = Field(default=None, max_length=40, description="ISO 8601; without an offset it is Asia/Dhaka time")
    min_members: int | None = None
    max_members: int | None = None
    policy: str | None = Field(default=None, max_length=20)
    join_question: str | None = Field(default=None, max_length=1000)
    rules: list[str] | None = Field(default=None, max_length=20)
    custom_rules: list[str] | None = Field(default=None, max_length=20)
    budget_min_bdt: int | None = None
    budget_max_bdt: int | None = None
    budget_basis: Literal["PER_PERSON_PER_DAY", "PER_PERSON_TRIP", "GROUP_TRIP"] | None = None
    budget_includes: list[str] | None = Field(default=None, max_length=20)
    style: str | None = Field(default=None, max_length=20)
    pace: str | None = Field(default=None, max_length=20)
    transport: str | None = Field(default=None, max_length=20)
    activities: list[str] | None = Field(default=None, max_length=20)
    departure_city: str | None = Field(default=None, max_length=200)
    meeting_area: str | None = Field(default=None, max_length=400)
    itinerary_outline: str | None = Field(default=None, max_length=4000)


class TourPatch(TourFields):
    """``PATCH /tours/{id}``: ``expected_version`` in the body, or ``If-Match`` for one release (TM-D14)."""

    expected_version: int | None = Field(default=None, ge=1)


class PublishIn(_Lenient):
    accept_rules: bool = False


# ---------------------------------------------------------------- preferences and discovery


class DateRangeIn(_Lenient):
    model_config = ConfigDict(extra="ignore", populate_by_name=True)

    from_: str = Field(alias="from", max_length=40)
    to: str = Field(max_length=40)


class PreferencesIn(_Lenient):
    date_ranges: list[DateRangeIn] | None = Field(default=None, max_length=10)
    flexible_dates: bool = False
    budget_min_bdt: int | None = Field(default=None, ge=0, le=1_000_000)
    budget_max_bdt: int | None = Field(default=None, ge=0, le=1_000_000)
    destinations: list[str] | None = Field(default=None, max_length=50)
    regions: list[str] | None = Field(default=None, max_length=20)
    style: str | None = Field(default=None, max_length=20)
    pace: str | None = Field(default=None, max_length=20)
    activities: list[str] | None = Field(default=None, max_length=20)
    languages: list[str] | None = Field(default=None, max_length=20)
    smoking: str | None = Field(default=None, max_length=20)
    must_no_smoking: bool = False


class DiscoveryIn(_Lenient):
    discoverable: bool = False
    audience: str | None = Field(default=None, max_length=10)


# ---------------------------------------------------------------- requests, members, organiser tools


class CompanionIn(_Lenient):
    first_name: str = Field(default="", max_length=200)
    age_band: str | None = Field(default=None, max_length=10)
    relationship: str = Field(default="", max_length=200)


class JoinRequestIn(_Lenient):
    """Client values such as a gender are ignored: eligibility reads verified attributes only (AC-04)."""

    answer: str | None = Field(default=None, max_length=2000)
    message: str | None = Field(default=None, max_length=2000)
    accept_rules: bool = False
    companions: list[CompanionIn] | None = Field(default=None, max_length=10)
    code: str | None = Field(default=None, max_length=200)


class _Upper(_Lenient):
    @field_validator("reason_code", "role", "state", mode="before", check_fields=False)
    @classmethod
    def _upper(cls, value: Any) -> Any:
        return value.strip().upper() if isinstance(value, str) else value


class DeclineIn(_Upper):
    reason_code: Literal["NOT_A_FIT", "GROUP_COMPOSITION", "DATES", "OTHER"] = "OTHER"


class RemoveIn(_Upper):
    reason_code: Literal["NO_SHOW", "RULE_BREAK", "SAFETY", "PLAN_CHANGED", "OTHER"] = "OTHER"


class LeaveIn(_Lenient):
    safe_checkout: bool = False


class RoleIn(_Upper):
    role: Literal["CO_ORGANIZER", "TOURMATE"] = "TOURMATE"


class OwnershipIn(_Lenient):
    member_id: uuid.UUID


class RecruitmentIn(_Upper):
    state: Literal["OPEN", "PAUSED", "CLOSED"] = "OPEN"


class MinimumIn(_Lenient):
    min_members: int = Field(ge=2, le=30)


class CancelIn(_Lenient):
    reason: str | None = Field(default=None, max_length=500)


class InviteIn(_Lenient):
    invitee_id: uuid.UUID


class InvitationDeclineIn(_Lenient):
    dont_invite_again: bool = False


# ---------------------------------------------------------------- itinerary


class ItineraryItemIn(_Lenient):
    day: int | None = None
    kind: str | None = Field(default=None, max_length=20)
    title: str | None = Field(default=None, max_length=400)
    destination_id: str | None = Field(default=None, max_length=60)
    starts_at: str | None = Field(default=None, max_length=20)
    notes: str | None = Field(default=None, max_length=2000)


class ItineraryIn(_Lenient):
    items: list[ItineraryItemIn] = Field(default_factory=list, max_length=200)


class SuggestionDecisionIn(_Lenient):
    accept: bool = False


# ---------------------------------------------------------------- safety


class ContactIn(_Lenient):
    name: str = Field(default="", max_length=200)
    relationship: str = Field(default="", max_length=200)
    phone: str = Field(default="", max_length=40)


class SafetyIn(_Lenient):
    contact: ContactIn | None = None
    medical_notes: str | None = Field(default=None, max_length=2000)


class MeetingPointIn(_Lenient):
    title: str = Field(default="", max_length=400)
    meet_at: str | None = Field(default=None, max_length=40, description="ISO 8601; without an offset it is Asia/Dhaka time")
    map_url: str | None = Field(default=None, max_length=600)
    notes: str | None = Field(default=None, max_length=1000)


class CheckinIn(_Lenient):
    message: str | None = Field(default=None, max_length=600)


class SosIn(_Lenient):
    message: str | None = Field(default=None, max_length=1000)


# ---------------------------------------------------------------- chat and reports


class MessageIn(_Lenient):
    client_msg_id: uuid.UUID
    body: str = Field(default="", max_length=8000)
    reply_to: int | None = Field(default=None, ge=1)
    announcement: bool = False


class MessageEditIn(_Lenient):
    body: str = Field(default="", max_length=8000)


class PinIn(_Lenient):
    pinned: bool = True


class ReadIn(_Lenient):
    seq: int = Field(default=0, ge=0)


class MuteIn(_Lenient):
    muted: bool = False


class _Reason(_Lenient):
    @field_validator("reason_code", mode="before", check_fields=False)
    @classmethod
    def _lower(cls, value: Any) -> Any:
        return value.strip().lower() if isinstance(value, str) else value


class ReportIn(_Reason):
    subject_kind: str = Field(default="TOUR", max_length=20)
    subject_id: uuid.UUID | None = None
    reason_code: str = Field(default="other", max_length=40)
    details: str | None = Field(default=None, max_length=4000)


class MessageReportIn(_Reason):
    reason_code: str = Field(default="other", max_length=40)
    details: str | None = Field(default=None, max_length=4000)


# ---------------------------------------------------------------- staff (Tour Operations)


class ResolveIn(_Lenient):
    task_id: uuid.UUID
    lease_token: uuid.UUID
    action: str = Field(default="dismiss", max_length=30)
    reason_code: str = Field(default="other", max_length=60)
    note: str | None = Field(default=None, max_length=1000)
    days: int = Field(default=7, ge=1, le=3650)


class StaffReasonIn(_Lenient):
    reason_code: str | None = Field(default=None, max_length=60)
    note: str | None = Field(default=None, max_length=1000)


class HideIn(_Lenient):
    report_id: uuid.UUID
    reason_code: str = Field(default="harassment", max_length=60)


class RestrictIn(_Lenient):
    reason_code: str = Field(default="abuse", max_length=60)
    days: int = Field(default=7, ge=1, le=3650)


class BreakglassIn(_Lenient):
    reason: str = Field(default="", max_length=1000)
    scope: list[str] = Field(default_factory=list, max_length=5)


# ---------------------------------------------------------------- private trips (TM-F20) -- new routes: strict


class TripCreateIn(_Strict):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    destinations: list[str] = Field(min_length=1, max_length=10)
    start_date: str = Field(max_length=40, description="YYYY-MM-DD")
    end_date: str = Field(max_length=40, description="YYYY-MM-DD")
    max_members: int = Field(default=10, ge=2, le=30)
    confirm_adult: bool = Field(description="The creator declares they are 18 or over (TM-D1: creators stay 18+).")


class InviteLinkIn(_Strict):
    expires_in_days: int = Field(default=7, ge=1, le=30)
    max_uses: int = Field(default=10, ge=1, le=30)


class TokenIn(_Strict):
    token: str = Field(min_length=20, max_length=200)


# ---------------------------------------------------------------- chat media and polls (TM-F28) -- new routes: strict


class ChatUploadIn(_Strict):
    content_type: str = Field(min_length=5, max_length=40)
    size_bytes: int = Field(ge=1, le=50 * 1024 * 1024)


class ChatMediaIn(_Strict):
    client_msg_id: uuid.UUID
    caption: str | None = Field(default=None, max_length=500)
    reply_to: int | None = Field(default=None, ge=1)


class ChatPollIn(_Strict):
    client_msg_id: uuid.UUID
    question: str = Field(min_length=1, max_length=200)
    options: list[str] = Field(min_length=2, max_length=6)
    closes_in_hours: int | None = Field(default=None, ge=1, le=168)


class ChatVoteIn(_Strict):
    option: int | None = Field(ge=0, le=5)  # null withdraws the vote


# ---------------------------------------------------------------- planning tools (TM 9.9) -- new routes: strict


class EstimateIn(_Strict):
    """The planner inputs for this trip (``POST /planner/estimates`` body without ``destination_id`` rules
    changing): validated by the planner's own ``EstimateRequest``."""

    trip: dict[str, Any]
    expected_version: int | None = Field(default=None, ge=1)


class RecalculateIn(_Strict):
    expected_version: int | None = Field(default=None, ge=1)


class PollOptionIn(_Strict):
    start_date: date
    end_date: date


class PollCreateIn(_Strict):
    question: str | None = Field(default=None, max_length=200)
    options: list[PollOptionIn] = Field(min_length=2, max_length=5)


class VoteIn(_Strict):
    option_id: uuid.UUID
    vote: Literal["YES", "MAYBE", "NO"]


class PollCloseIn(_Strict):
    apply: bool = False
    option_id: uuid.UUID | None = None
    expected_version: int | None = Field(default=None, ge=1, description="The trip's version, when applying dates")


class BookingIn(_Strict):
    kind: Literal["TRANSPORT", "STAY", "ACTIVITY", "OTHER"]
    title: str = Field(max_length=120)
    assignee_member_id: uuid.UUID | None = None
    status: Literal["TODO", "BOOKED", "CANCELLED"] = "TODO"
    reference: str | None = Field(default=None, max_length=60)
    for_date: date | None = None


class BookingPatch(_Strict):
    expected_version: int = Field(ge=1)
    kind: Literal["TRANSPORT", "STAY", "ACTIVITY", "OTHER"] | None = None
    title: str | None = Field(default=None, max_length=120)
    assignee_member_id: uuid.UUID | None = None
    status: Literal["TODO", "BOOKED", "CANCELLED"] | None = None
    reference: str | None = Field(default=None, max_length=60)
    for_date: date | None = None


class ChecklistIn(_Strict):
    title: str = Field(max_length=120)
    shared: bool = False


class ChecklistPatch(_Strict):
    expected_version: int = Field(ge=1)
    title: str | None = Field(default=None, max_length=120)
    done: bool | None = None
    position: int | None = Field(default=None, ge=0, le=1000)
