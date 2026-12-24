"""TourMate completion: pure checks that need no database (Docs/Backend/Tourmate-Backend.md 15).

C-01 body parsing, the TM-D14 version rule, the B-03 "is anything due" check, B-04 budget normalisation,
search escaping, AC-TM-19 payment-number patterns and the AC-TM-20 calendar text rules.
"""

import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from pydantic import ValidationError

from app.errors import ApiError
from app.tours import planning, policy, routes, search, service
from app.tours import schemas as S
from app.tours.models import Tour


def _tour(**values: object) -> Tour:
    start = values.pop("start_date", date(2027, 3, 10))
    assert isinstance(start, date)
    base: dict[str, object] = {
        "id": uuid.uuid4(), "public_id": "T-2027-AAAAA", "creator_id": uuid.uuid4(), "title": "A careful plan", "lifecycle": "RECRUITING",
        "mode": "OPEN_TOUR", "policy": "OPEN", "start_date": start, "end_date": start + timedelta(days=2), "recruit_deadline": policy.start_instant(start) - timedelta(days=3),
        "min_members": 3, "max_members": 5, "seats_taken": 1, "recruitment": "OPEN", "is_at_risk": False, "budget_basis": "PER_PERSON_PER_DAY",
        "suspended_at": None, "completed_at": None, "cancelled_at": None, "confirmed_at": None,
    }
    base.update(values)
    return Tour(**base)


# ---------------------------------------------------------------- C-01: bodies


def test_false_strings_are_false_and_bad_numbers_are_validation_errors() -> None:
    assert S.PublishIn.model_validate({"accept_rules": "false"}).accept_rules is False
    assert S.PublishIn.model_validate({"accept_rules": "true"}).accept_rules is True
    assert S.LeaveIn.model_validate({"safe_checkout": "0"}).safe_checkout is False
    with pytest.raises(ValidationError):
        S.TourPatch.model_validate({"min_members": "five"})
    with pytest.raises(ValidationError):
        S.MinimumIn.model_validate({})
    with pytest.raises(ValidationError):
        S.OwnershipIn.model_validate({"member_id": "not-a-uuid"})


def test_old_routes_ignore_unknown_fields_and_new_routes_refuse_them() -> None:
    patch = S.TourPatch.model_validate({"title": "Sajek weekend", "destination": "x"})  # what today's wizard sends
    assert patch.fields() == {"title": "Sajek weekend"}  # only what was sent: unset fields stay unset
    with pytest.raises(ValidationError) as caught:
        S.BookingIn.model_validate({"kind": "STAY", "title": "Hotel", "price": 5000})
    assert caught.value.errors()[0]["type"] == "extra_forbidden"


def test_reason_codes_are_normalised_and_checked() -> None:
    assert S.DeclineIn.model_validate({"reason_code": " dates "}).reason_code == "DATES"
    assert S.DeclineIn.model_validate({}).reason_code == "OTHER"
    with pytest.raises(ValidationError):
        S.RemoveIn.model_validate({"reason_code": "I_SAID_SO"})
    with pytest.raises(ValidationError):
        S.RoleIn.model_validate({"role": "CREATOR"})  # ownership moves only through /ownership


def test_preferences_keep_the_from_alias() -> None:
    body = S.PreferencesIn.model_validate({"date_ranges": [{"from": "2027-01-01", "to": "2027-01-05"}]})
    assert body.fields()["date_ranges"] == [{"from": "2027-01-01", "to": "2027-01-05"}]


def test_trip_bodies_need_the_adult_declaration_and_bounded_values() -> None:
    with pytest.raises(ValidationError):
        S.TripCreateIn.model_validate({"title": "Trip", "destinations": ["x"], "start_date": "2027-01-01", "end_date": "2027-01-02"})
    with pytest.raises(ValidationError):
        S.InviteLinkIn.model_validate({"max_uses": 31})
    with pytest.raises(ValidationError):
        S.PollCreateIn.model_validate({"options": [{"start_date": "2027-01-01", "end_date": "2027-01-02"}]})


# ---------------------------------------------------------------- C-02 / TM-D14


def test_expected_version_from_body_or_if_match_and_they_must_agree() -> None:
    assert routes._expected(None, None) is None  # noqa: SLF001
    assert routes._expected('"4"', None) == 4  # noqa: SLF001
    assert routes._expected('W/"4"', None) == 4  # noqa: SLF001
    assert routes._expected(None, 7) == 7  # noqa: SLF001
    assert routes._expected("7", 7) == 7  # noqa: SLF001
    with pytest.raises(ApiError) as conflict:
        routes._expected("6", 7)  # noqa: SLF001
    assert conflict.value.field_errors == [{"field": "expected_version", "code": "CONFLICTS_WITH_IF_MATCH"}]
    with pytest.raises(ApiError):
        routes._expected("abc", None)  # noqa: SLF001


def test_stale_version_tells_the_client_the_current_version() -> None:
    error = service.stale(9)
    assert error.code == "STALE_VERSION" and error.status_code == 409 and error.details == {"current_version": 9}


# ---------------------------------------------------------------- B-03: due checks


def test_is_due_matches_each_transition() -> None:
    start = date(2027, 3, 10)
    deadline = policy.start_instant(start) - timedelta(days=3)
    recruiting = _tour(start_date=start)
    assert not service.is_due(recruiting, deadline - timedelta(minutes=1))
    assert service.is_due(recruiting, deadline)  # recruitment ended: cancel
    private = _tour(start_date=start, mode="PRIVATE_TRIP", policy="INVITE_ONLY")
    assert not service.is_due(private, deadline + timedelta(days=2))  # no deadline rule for a private trip
    assert service.is_due(private, policy.start_instant(start))  # it starts on its start date
    at_risk = _tour(start_date=start, lifecycle="CONFIRMED", recruitment="EXPIRED", is_at_risk=True, confirmed_at=deadline)
    cancel_at = policy.start_instant(start) - timedelta(hours=24)
    assert not service.is_due(at_risk, cancel_at - timedelta(hours=49))
    assert service.is_due(at_risk, cancel_at - timedelta(hours=47))  # the 48-hour warning window
    ongoing = _tour(start_date=start, lifecycle="ONGOING")
    assert not service.is_due(ongoing, policy.end_instant(start + timedelta(days=2)) - timedelta(minutes=1))
    assert service.is_due(ongoing, policy.end_instant(start + timedelta(days=2)))
    finished = _tour(start_date=start, lifecycle="COMPLETED", completed_at=datetime(2027, 3, 13, tzinfo=UTC))
    assert not service.is_due(finished, datetime(2027, 6, 10, tzinfo=UTC))
    assert service.is_due(finished, datetime(2027, 6, 11, tzinfo=UTC))  # archived after 90 days


def test_frozen_clock_moves_every_tours_module_and_restores() -> None:
    moment = datetime(2030, 1, 1, 18, 30, tzinfo=UTC)  # 00:30 on 2 January in Dhaka
    with policy.frozen_clock(moment):
        assert policy.now() == moment and policy.dhaka_today() == date(2030, 1, 2)
    assert policy.now() != moment


# ---------------------------------------------------------------- B-04: budget basis


def test_budget_is_compared_per_person_per_day() -> None:
    three_days = {"start_date": date(2027, 3, 10), "budget_min_bdt": 9000, "budget_max_bdt": 12000}
    assert search.per_person_per_day(_tour(**three_days)) == (9000, 12000)
    assert search.per_person_per_day(_tour(**three_days, budget_basis="PER_PERSON_TRIP")) == (3000, 4000)
    assert search.per_person_per_day(_tour(**three_days, budget_basis="GROUP_TRIP", max_members=5)) == (600, 800)
    assert search.per_person_per_day(_tour(start_date=date(2027, 3, 10))) is None


def test_search_text_is_matched_literally() -> None:
    assert search._like("100%") == "%100\\%%"  # noqa: SLF001
    assert search._like("camp_trip") == "%camp\\_trip%"  # noqa: SLF001
    assert search._like("a\\b") == "%a\\\\b%"  # noqa: SLF001


# ---------------------------------------------------------------- AC-TM-19: payment numbers


@pytest.mark.parametrize(
    "text",
    ["01712345678", "+8801712345678", "4111 1111 1111 1111", "4111-1111-1111-1111", "0123456789", "Acct 1234.5678.9012", "০১৭১২৩৪৫৬৭৮"],
)
def test_card_bank_and_wallet_numbers_are_refused(text: str) -> None:
    with pytest.raises(ApiError) as refused:
        planning._no_payment_numbers("reference", text)  # noqa: SLF001
    assert refused.value.field_errors == [{"field": "reference", "code": "LOOKS_LIKE_ACCOUNT_NUMBER"}]


@pytest.mark.parametrize("text", ["PNR AB12CD", "Seat 14B, coach 3", "Green Line 0815", "Room 302", None, ""])
def test_ordinary_booking_codes_are_kept(text: str | None) -> None:
    planning._no_payment_numbers("reference", text)  # noqa: SLF001


# ---------------------------------------------------------------- AC-TM-20: calendar text


def test_calendar_text_is_escaped_and_folded_by_octets() -> None:
    assert planning._escape("a,b;c\\d\ne") == "a\\,b\\;c\\\\d\\ne"  # noqa: SLF001
    line = "SUMMARY:" + "সাজেক ভ্যালি ভ্রমণ " * 6
    folded = planning._fold(line)  # noqa: SLF001
    parts = folded.split("\r\n")
    assert all(len(part.encode("utf-8")) <= 75 for part in parts)
    assert all(part.startswith(" ") for part in parts[1:])
    assert "".join([parts[0], *(p[1:] for p in parts[1:])]) == line  # unfolding gives the line back, no broken character


def test_code_matches_is_the_single_tour_code_check() -> None:
    """The visibility gate and the join blockers both call this; only the exact code (in any accepted form) passes."""
    assert policy.code_matches("ABH-K7Q2XZ", "ABH-K7Q2XZ")
    assert policy.code_matches("ABH-K7Q2XZ", " abh-k7q2xz ")
    assert policy.code_matches("ABH-K7Q2XZ", "K7Q2XZ")
    assert policy.code_matches("ABH-K7Q2XZ", "https://abhijatri.example/t/ABH-K7Q2XZ/")
    assert not policy.code_matches("ABH-K7Q2XZ", "ABH-WRONG1")
    assert not policy.code_matches("ABH-K7Q2XZ", "")
    assert not policy.code_matches("ABH-K7Q2XZ", None)
    assert not policy.code_matches(None, "ABH-K7Q2XZ")
