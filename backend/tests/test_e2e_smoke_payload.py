"""The live smoke script's guest review must stay valid as the review rules change (#180).

`scripts/e2e_smoke.py` needs the whole local stack, so it is not run in CI. This checks the part that
drifted: the request it builds is fed the published categories and consent version and must pass
`GuestReviewCreate`, the same validation `POST /reviews/guest` applies.
"""

import importlib.util
import uuid
from pathlib import Path

from app import review_parameters as rp
from app.models import ReviewCategory
from app.schemas import GuestReviewCreate

ROOT = Path(__file__).resolve().parents[1]


def _load_smoke():
    spec = importlib.util.spec_from_file_location("e2e_smoke", ROOT / "scripts" / "e2e_smoke.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_smoke_guest_review_passes_current_validation() -> None:
    categories = [
        category.value for category in rp.CATEGORY_LABELS
    ]  # what GET /review-parameters lists
    payload = _load_smoke().guest_review_payload(
        str(uuid.uuid4()), "abc12345", categories, max(rp.CONSENT_VERSIONS)
    )

    review = GuestReviewCreate.model_validate(payload)

    assert set(review.category_ratings) == set(ReviewCategory)
    assert review.overall_rating == 5
    assert review.consent_version in rp.CONSENT_VERSIONS
