"""#163: an itinerary day of 0 is refused, not moved to day 1; a missing day still means day 1."""

from datetime import date
from types import SimpleNamespace
from typing import Any

import pytest

from app.errors import ApiError
from app.tours.workspace import _clean_item

TOUR: Any = SimpleNamespace(start_date=date(2027, 1, 10), end_date=date(2027, 1, 12))  # three days


def _field_errors(raw: dict[str, Any]) -> list[dict[str, str]]:
    with pytest.raises(ApiError) as caught:
        _clean_item(None, TOUR, raw, 0)  # type: ignore[arg-type]
    assert caught.value.code == "VALIDATION_FAILED"
    return caught.value.field_errors


@pytest.mark.parametrize("day", [0, "0", -1, 4])
def test_a_day_outside_the_tour_is_out_of_range(day: Any) -> None:
    assert _field_errors({"day": day, "title": "Sunrise walk"}) == [{"field": "day", "code": "OUT_OF_RANGE"}]


def test_a_day_that_is_not_a_number_is_invalid() -> None:
    assert _field_errors({"day": "first", "title": "Sunrise walk"}) == [{"field": "day", "code": "INVALID_VALUE"}]


@pytest.mark.parametrize(("raw_day", "stored"), [(None, 1), ("", 1), (1, 1), (3, 3), ("2", 2)])
def test_a_missing_day_means_day_one_and_a_valid_day_is_kept(raw_day: Any, stored: int) -> None:
    raw: dict[str, Any] = {"title": "Sunrise walk"}
    if raw_day is not None:
        raw["day"] = raw_day
    assert _clean_item(None, TOUR, raw, 0)["day"] == stored  # type: ignore[arg-type]
