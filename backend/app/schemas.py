import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app import review_parameters as rp
from app.config import get_settings
from app.models import (
    AdvisorySeverity,
    ComfortTier,
    ContactKind,
    GuideCategory,
    ReviewCategory,
    ReviewLanguage,
    ReviewStatus,
    SourceType,
    TravellerType,
)
from app.planner.schemas import PackCosts


class StrictRequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


CategoryScore = Annotated[int, Field(ge=rp.RATING_MIN, le=rp.RATING_MAX)]
# #151: spaces are trimmed before the length is counted, so a title of three spaces or a note of one is refused.
ReviewTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=rp.TITLE_MIN, max_length=rp.TITLE_MAX)]
ReviewNote = Annotated[str, StringConstraints(strip_whitespace=True, min_length=rp.NOTE_MIN, max_length=rp.NOTE_MAX)]


def check_consent_version(value: str) -> str:
    if value not in rp.CONSENT_VERSIONS:
        raise ValueError("consent_version must be a consent text the server has published")
    return value


def check_visit_month(value: date) -> date:
    if value.day != 1:
        raise ValueError("visit_month must use the first day of its month")
    display_tz = get_settings().display_tz
    current_month = datetime.now(display_tz).date().replace(day=1)
    if value > current_month:
        raise ValueError(f"visit_month cannot be in the future in {display_tz.key}")
    earliest = current_month.replace(year=current_month.year - rp.VISIT_MONTH_YEARS_BACK)
    if value < earliest:
        raise ValueError(f"visit_month cannot be more than {rp.VISIT_MONTH_YEARS_BACK} years ago")
    return value


class ReviewContent(StrictRequestModel):
    """What every review carries, from a guest or a signed-in member (Review.md 3.1)."""

    destination_id: uuid.UUID
    client_draft_id: uuid.UUID
    receipt_secret: str = Field(min_length=1, max_length=100, repr=False)
    language: ReviewLanguage
    traveller_type: TravellerType
    comfort_tier: ComfortTier
    visit_month: date
    title: ReviewTitle
    # The reviewer's free-text note: always required (Review.md 3.1, A2).
    body: ReviewNote
    # Review.md A6 (2026-11-11): the overall rating is calculated from the seven category ratings. A client
    # may still send it; it is refused when it differs from the calculated value, and filled in when omitted.
    overall_rating: int | None = Field(default=None, ge=rp.RATING_MIN, le=rp.RATING_MAX)
    # All seven categories are required; "not applicable" no longer exists.
    category_ratings: dict[ReviewCategory, CategoryScore] = Field(max_length=7)
    consent_version: str = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def overall_is_calculated(self) -> "ReviewContent":
        missing = [c.value for c in ReviewCategory if c not in self.category_ratings]
        if missing:
            raise ValueError("all seven category ratings are required; missing: " + ", ".join(missing))
        calculated = rp.overall_from_categories(self.category_ratings)
        if self.overall_rating is not None and self.overall_rating != calculated:
            raise ValueError(f"overall_rating must equal the calculated value {calculated} (mean of the seven categories)")
        self.overall_rating = calculated
        return self

    @field_validator("visit_month")
    @classmethod
    def first_day_of_month(cls, value: date) -> date:
        return check_visit_month(value)

    @field_validator("consent_version")
    @classmethod
    def known_consent(cls, value: str) -> str:
        return check_consent_version(value)


class GuestReviewCreate(ReviewContent):
    guest_scope_secret: str = Field(min_length=43, max_length=200, repr=False)
    turnstile_token: str | None = Field(default=None, max_length=2048, repr=False)
    guest_display_name: str = Field(min_length=1, max_length=rp.DISPLAY_NAME_MAX)


class MemberReviewCreate(ReviewContent):
    """A signed-in member's review: the author and public name come from the session (Review.md 3.3)."""


class GuestReviewCreated(BaseModel):
    review_id: uuid.UUID
    status: ReviewStatus
    version: int
    duplicate_recovered: bool


class ModerationRequest(StrictRequestModel):
    expected_version: int = Field(ge=1)
    decision: Literal["PUBLISH", "REJECT", "HIDE", "RESTORE", "REQUEST_CHANGES"]
    reason_code: str = Field(min_length=2, max_length=60)
    note: str | None = Field(default=None, max_length=500)


class ModerationResult(BaseModel):
    review_id: uuid.UUID
    status: ReviewStatus
    version: int
    counted_rating: int | None


class ModerationQueueItem(ModerationResult):
    """A queued review with the content a moderator has to read before deciding."""

    destination_id: uuid.UUID
    guest_display_name: str | None
    guest_tag: str | None = None
    overall_rating: int
    title: str
    body: str
    category_ratings: dict[ReviewCategory, int]
    created_at: datetime


class ConflictFlagRequest(StrictRequestModel):
    expected_version: int = Field(ge=1)
    conflict_declared: bool
    reason_code: str = Field(min_length=2, max_length=60)
    note: str | None = Field(default=None, max_length=500)


class ReasonLabel(BaseModel):
    """A reason code with the sentence staff chose, in Bangla and English (#160)."""

    code: str
    bn: str
    en: str


class ReceiptStatusRequest(StrictRequestModel):
    review_id: uuid.UUID
    receipt_secret: str = Field(min_length=1, max_length=100, repr=False)


class ReceiptStatus(BaseModel):
    review_id: uuid.UUID
    status: ReviewStatus
    version: int
    published_at: datetime | None
    decision_reason: str | None
    # The same reason as a sentence in both languages, for the author to read (#160).
    decision_reason_label: ReasonLabel | None = None
    appeal_deadline: datetime | None
    # State of the appeal against the rejection (received, in_review, upheld, overturned), else null.
    appeal_state: str | None = None


class WithdrawRequest(StrictRequestModel):
    expected_version: int = Field(ge=1)
    # A Guest proves ownership with the receipt; a signed-in member omits it and uses the session.
    receipt_secret: str | None = Field(default=None, min_length=1, max_length=100, repr=False)


class ReviewEdit(StrictRequestModel):
    """Changes to an unpublished review (API.md 5.5). Omitted fields keep their current value;
    a sent ``category_ratings`` replaces the whole set and ``{}`` clears it. The destination,
    the draft id and the receipt cannot change."""

    expected_version: int = Field(ge=1)
    # A Guest proves ownership with the receipt; a signed-in member omits it and uses the session.
    receipt_secret: str | None = Field(default=None, min_length=1, max_length=100, repr=False)
    language: ReviewLanguage | None = None
    traveller_type: TravellerType | None = None
    comfort_tier: ComfortTier | None = None
    visit_month: date | None = None
    title: ReviewTitle | None = None
    body: ReviewNote | None = None
    overall_rating: int | None = Field(default=None, ge=rp.RATING_MIN, le=rp.RATING_MAX)
    category_ratings: dict[ReviewCategory, CategoryScore] | None = Field(default=None, max_length=7)
    consent_version: str | None = Field(default=None, min_length=1, max_length=40)

    @field_validator("visit_month")
    @classmethod
    def first_day_of_month(cls, value: date | None) -> date | None:
        return None if value is None else check_visit_month(value)

    @field_validator("consent_version")
    @classmethod
    def known_consent(cls, value: str | None) -> str | None:
        return None if value is None else check_consent_version(value)

    @model_validator(mode="after")
    def something_changes(self) -> "ReviewEdit":
        content = self.model_dump(exclude={"expected_version", "receipt_secret"}, exclude_unset=True)
        if not content:
            raise ValueError("at least one field to change is required")
        if any(value is None for key, value in content.items() if key != "category_ratings"):
            raise ValueError("a field cannot be set to null; omit it to keep its value")
        if "category_ratings" in content:
            ratings = content["category_ratings"] or {}
            missing = [c.value for c in ReviewCategory if c not in ratings]
            if missing:
                raise ValueError("all seven category ratings are required; missing: " + ", ".join(missing))
            calculated = rp.overall_from_categories(ratings)
            if self.overall_rating is not None and self.overall_rating != calculated:
                raise ValueError(f"overall_rating must equal the calculated value {calculated}")
            self.overall_rating = calculated
            self.__pydantic_fields_set__.add("overall_rating")
        elif "overall_rating" in content:
            raise ValueError("overall_rating is calculated; send all seven category_ratings instead")
        return self


class ReviewEdited(BaseModel):
    review_id: uuid.UUID
    status: ReviewStatus
    version: int
    revision: int


class GuestAppealRequest(StrictRequestModel):
    review_id: uuid.UUID
    receipt_secret: str = Field(min_length=1, max_length=100, repr=False)
    statement: str = Field(min_length=20, max_length=2000)


class GuestAppealCreated(BaseModel):
    appeal_id: uuid.UUID
    status: Literal["OPEN"]
    deadline_at: datetime


class RevisionInfo(BaseModel):
    sequence: int
    status: str
    created_at: datetime


class OwnerMedia(BaseModel):
    id: uuid.UUID
    kind: Literal["image", "video"]
    state: str
    alt_text: str
    caption: str | None = None


class ReviewSummary(BaseModel):
    """One row of a member's own history."""

    id: uuid.UUID
    destination_id: uuid.UUID
    status: ReviewStatus
    version: int
    overall_rating: int
    title: str
    visit_month: date
    created_at: datetime
    published_at: datetime | None
    appeal_deadline: datetime | None
    # True once someone reported this review and a moderator has decided the report. Never the
    # reporter or the report text (Decisions 2026-11-11, P4c).
    reported: bool = False


class GuestMineRequest(StrictRequestModel):
    """A Guest lists the reviews written from this browser: the scope secret is the read credential for
    status only. Edit, withdraw and appeal still need the receipt (Decisions 2026-11-12, P4a)."""

    guest_scope_secret: str = Field(min_length=43, max_length=200, repr=False)
    status: ReviewStatus | None = None
    destination_id: uuid.UUID | None = None
    q: str | None = Field(default=None, max_length=100)
    reported: bool | None = None
    after: str | None = Field(default=None, max_length=200)
    limit: int = Field(default=20, ge=1, le=50)


class MyReviews(BaseModel):
    items: list[ReviewSummary]
    next_cursor: str | None


class ReviewDetail(BaseModel):
    """The owner's (or a moderator's) full view of one review. Never cached."""

    id: uuid.UUID
    destination_id: uuid.UUID
    author_type: Literal["GUEST", "MEMBER"]
    status: ReviewStatus
    version: int
    rating_eligibility: str
    language: ReviewLanguage
    traveller_type: TravellerType
    comfort_tier: ComfortTier
    visit_month: date
    title: str
    body: str
    overall_rating: int
    category_ratings: dict[ReviewCategory, int] = Field(default_factory=dict)
    consent_version: str
    created_at: datetime
    published_at: datetime | None
    withdrawn_at: datetime | None
    decision_reason: str | None
    # The same reason as a sentence in both languages, for the author to read (#160).
    decision_reason_label: ReasonLabel | None = None
    appeal_deadline: datetime | None
    appeal_state: str | None
    revisions: list[RevisionInfo]
    media: list[OwnerMedia] = Field(default_factory=list)
    # Staff only; null for the owner.
    guest_display_name: str | None = None
    author_user_id: uuid.UUID | None = None
    conflict_declared: bool | None = None


class PublicReview(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    # A guest's typed name is never public (owner, 22 Oct 2026): a guest review is shown only as
    # "Anonymous guest · 1C669-J0TDY". The name stays visible to moderators in the queue.
    author_type: Literal["GUEST", "MEMBER"]
    # Null for member reviews and for guest reviews written before the tag existed.
    guest_tag: str | None = None
    status: ReviewStatus
    overall_rating: int
    published_at: datetime
    title: str
    body: str
    category_ratings: dict[ReviewCategory, int] = Field(default_factory=dict)
    # A member's public display name; null for guests (who stay anonymous).
    author_display_name: str | None = None
    media: list["PublicMedia"] = Field(default_factory=list)


class PublicMedia(BaseModel):
    """An approved photo or video. `url` is a signed link that works for about an hour."""

    id: uuid.UUID
    kind: Literal["image", "video"]
    content_type: str
    url: str
    alt_text: str
    caption: str | None = None
    width: int | None = None
    height: int | None = None
    duration_ms: int | None = None


PublicReview.model_rebuild()


class MediaIntentRequest(StrictRequestModel):
    content_type: str = Field(max_length=40)
    size_bytes: int = Field(ge=1)
    alt_text: str = Field(min_length=1, max_length=250)
    caption: str | None = Field(default=None, max_length=300)
    # The uploader confirms they made the photo or video and may publish it (Review.md 8).
    ownership_declared: Literal[True]


class MediaIntent(BaseModel):
    media_id: uuid.UUID
    kind: Literal["image", "video"]
    upload_url: str
    max_bytes: int


class MediaStatus(BaseModel):
    id: uuid.UUID
    kind: Literal["image", "video"]
    state: str
    content_type: str
    width: int | None = None
    height: int | None = None
    duration_ms: int | None = None
    size_bytes: int | None = None


class CategoryAverage(BaseModel):
    category: ReviewCategory
    average: float
    count: int


class ReviewFeed(BaseModel):
    items: list[PublicReview]
    next_cursor: str | None
    guest_rating_average: float | None
    guest_rating_count: int
    guest_category_averages: list[CategoryAverage] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str


class LocalizedText(BaseModel):
    bn: str
    en: str


class RatingParameter(BaseModel):
    required: bool
    min: int
    max: int


class CategoryParameter(BaseModel):
    code: ReviewCategory
    name: LocalizedText
    prompt: LocalizedText
    required: bool
    min: int
    max: int


class TextParameter(BaseModel):
    field: str
    required: bool
    min_length: int
    max_length: int


class ChoiceOption(BaseModel):
    value: str
    label: LocalizedText


class RatingRules(BaseModel):
    overall_rating: str
    guest_feedback: str
    community_rating: str
    community_prior_mean: float
    community_prior_weight: int
    community_min_reviews: int
    category_averages: str


class ReviewParameters(BaseModel):
    """Everything a client needs to render the review form and explain the scores."""

    version: str
    overall_rating: RatingParameter
    categories: list[CategoryParameter]
    note: TextParameter
    title: TextParameter
    display_name: TextParameter
    traveller_types: list[ChoiceOption]
    comfort_tiers: list[ChoiceOption]
    languages: list[ChoiceOption]
    rating_rules: RatingRules


class GuestVisitRequest(StrictRequestModel):
    """Exactly one boolean (Guest-Identity-and-Visits 4.2). Any other field, such as a name, tag,
    secret or device id, is a 422 ``UNKNOWN_FIELD``."""

    first_visit: bool


AdvisoryState = Literal["NOT_YET_EFFECTIVE", "CURRENT", "STALE", "EXPIRED"]


class Provenance(BaseModel):
    """Public source metadata. Researcher and reviewer names stay internal."""

    model_config = ConfigDict(from_attributes=True)

    source_type: SourceType
    source_ref: str
    publisher: str
    effective_on: date
    verified_on: date
    next_review_on: date | None
    licence: str


class CommunityRatingSummary(BaseModel):
    average: float | None
    count: int
    category_averages: list[CategoryAverage] = Field(default_factory=list)
    # Bayesian score (Review.md 6.1); null until five eligible reviews (6.4).
    score: float | None = None
    seeded_selection: bool = True


class GuestFeedbackSummary(BaseModel):
    average: float | None
    count: int
    category_averages: list[CategoryAverage] = Field(default_factory=list)


class DestinationSummary(BaseModel):
    id: uuid.UUID
    name_bn: str
    name_en: str
    region_bn: str | None
    region_en: str | None
    summary_bn: str | None
    summary_en: str | None
    latitude: float | None
    longitude: float | None
    community_rating: CommunityRatingSummary
    guest_feedback: GuestFeedbackSummary
    active_advisory_count: int
    last_updated: datetime


class DestinationList(BaseModel):
    items: list[DestinationSummary]
    next_cursor: str | None


class GuideItem(BaseModel):
    id: uuid.UUID
    category: GuideCategory
    title_bn: str
    title_en: str
    body_bn: str
    body_en: str
    sort_order: int
    provenance: Provenance


class Advisory(BaseModel):
    id: uuid.UUID
    severity: AdvisorySeverity
    title_bn: str
    title_en: str
    text_bn: str
    text_en: str
    effective_on: date
    valid_until: date
    state: AdvisoryState
    provenance: Provenance


class Contact(BaseModel):
    id: uuid.UUID
    kind: ContactKind
    name_bn: str
    name_en: str
    phone: str
    address_bn: str | None
    address_en: str | None
    latitude: float | None
    longitude: float | None
    provenance: Provenance


class DestinationProfile(BaseModel):
    id: uuid.UUID
    name_bn: str
    name_en: str
    region_bn: str | None
    region_en: str | None
    summary_bn: str | None
    summary_en: str | None
    seasonality_bn: str | None
    seasonality_en: str | None
    restrictions_bn: str | None
    restrictions_en: str | None
    latitude: float | None
    longitude: float | None
    community_rating: CommunityRatingSummary
    guest_feedback: GuestFeedbackSummary
    guide_items: list[GuideItem]
    advisories: list[Advisory]
    contacts: list[Contact]
    content_licence: str | None
    content_verified_on: date | None
    as_of: date
    stale_after_days: int
    last_updated: datetime


# Offline destination packs (R14, PF 18.4, Security 7.4). A pack carries only public content:
# no researcher or reviewer names, no account or receipt data, and no signed media links.

PackFreshnessStatus = Literal["AVAILABLE", "WITHDRAWN", "NOT_FOUND"]


class PackMedia(BaseModel):
    """An approved photo or video, described without a link: it opens only when online."""

    id: uuid.UUID
    kind: Literal["image", "video"]
    alt_text: str
    caption: str | None


class PackReview(BaseModel):
    id: uuid.UUID
    author_type: Literal["GUEST", "MEMBER"]
    guest_tag: str | None
    author_display_name: str | None
    overall_rating: int
    category_ratings: dict[ReviewCategory, int]
    published_at: datetime
    title: str
    body: str
    media: list[PackMedia]


class PackReviewSnapshot(BaseModel):
    limit: int
    count: int
    items: list[PackReview]


class PackAdvisory(BaseModel):
    """Raw dates travel with the advisory so a device recomputes its state offline (Dhaka date)."""

    id: uuid.UUID
    severity: AdvisorySeverity
    title_bn: str
    title_en: str
    text_bn: str
    text_en: str
    effective_on: date
    valid_until: date
    provenance: Provenance


class PackDestination(BaseModel):
    id: uuid.UUID
    name_bn: str
    name_en: str
    region_bn: str | None
    region_en: str | None
    summary_bn: str | None
    summary_en: str | None
    seasonality_bn: str | None
    seasonality_en: str | None
    restrictions_bn: str | None
    restrictions_en: str | None
    latitude: float | None
    longitude: float | None
    content_licence: str | None
    content_verified_on: date | None
    community_rating: CommunityRatingSummary
    guest_feedback: GuestFeedbackSummary


class PackContent(BaseModel):
    """Everything whose change makes a new content version. Nothing here depends on the clock."""

    schema_version: int
    languages: list[Literal["bn", "en"]]
    stale_after_days: int
    destination: PackDestination
    guide_items: list[GuideItem]
    advisories: list[PackAdvisory]
    contacts: list[Contact]
    reviews: PackReviewSnapshot
    # Published planner prices (#181, FR10); null when the destination has no price list. Added without a
    # schema_version change: older readers ignore it.
    costs: PackCosts | None = None


class PackAdvisoryStateAtGeneration(BaseModel):
    id: uuid.UUID
    state: AdvisoryState


class PackDocument(PackContent):
    """The pack body. Its exact bytes are what ``sha256`` in the manifest covers."""

    destination_id: uuid.UUID
    pack_version: int
    content_version: str
    generated_at: datetime
    generated_on: date  # the Asia/Dhaka date used for ``advisory_states``
    expires_at: datetime
    max_age_seconds: int
    advisories_verified_on: date | None
    advisory_states: list[PackAdvisoryStateAtGeneration]


class PackReviewCount(BaseModel):
    count: int
    limit: int


class PackManifest(BaseModel):
    schema_version: int
    destination_id: uuid.UUID
    pack_version: int
    content_version: str
    sha256: str
    size_bytes: int
    generated_at: datetime
    expires_at: datetime
    max_age_seconds: int
    stale_after_days: int
    advisories_verified_on: date | None
    languages: list[Literal["bn", "en"]]
    review_snapshot: PackReviewCount
    pack_url: str


class PackFreshnessItem(BaseModel):
    destination_id: uuid.UUID
    status: PackFreshnessStatus
    pack_version: int | None = None
    content_version: str | None = None
    sha256: str | None = None
    size_bytes: int | None = None
    generated_at: datetime | None = None
    expires_at: datetime | None = None
    pack_url: str | None = None


class PackFreshness(BaseModel):
    items: list[PackFreshnessItem]
