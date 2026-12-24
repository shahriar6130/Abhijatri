import type { PackCosts } from './planner';

export type Language = 'bn' | 'en';
export type Theme = 'light' | 'dark';

// ---------------------------------------------------------------------------
// API contract types (Docs/api/API.md sections 2, 5 and 8; backend app/schemas.py)
// ---------------------------------------------------------------------------

export interface FieldError {
  field: string;
  code: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    request_id: string;
    field_errors: FieldError[];
    /** Recovery data some errors add (API.md 2): `{ current }`, `{ owed_paisa }`, `{ remaining }`. */
    details?: Record<string, unknown>;
  };
}

export type SourceType = 'OFFICIAL' | 'TEAM_RESEARCH' | 'OPEN_LICENCE' | 'VENDOR_LICENSED' | 'OTHER';
export type GuideCategory = 'ATTRACTION' | 'ACCOMMODATION' | 'FOOD' | 'TRANSPORT' | 'LOCAL_PRACTICE';
export type AdvisorySeverity = 'INFO' | 'CAUTION' | 'WARNING' | 'CRITICAL';
export type AdvisoryState = 'NOT_YET_EFFECTIVE' | 'CURRENT' | 'STALE' | 'EXPIRED';
export type ContactKind =
  | 'POLICE'
  | 'TOURIST_POLICE'
  | 'AMBULANCE'
  | 'FIRE'
  | 'HOSPITAL'
  | 'COAST_GUARD'
  | 'FOREST_OFFICE'
  | 'LOCAL_GUIDE'
  | 'OTHER';

export interface Provenance {
  source_type: SourceType;
  source_ref: string;
  publisher: string;
  effective_on: string;
  verified_on: string;
  next_review_on: string | null;
  licence: string;
}

/** Mean of one category's ratings for one audience (API.md 5.8, 5.12). */
export interface CategoryAverage {
  category: ReviewCategory;
  average: number;
  count: number;
}

export interface RatingSummary {
  average: number | null;
  count: number;
  /** Counted categories only, in Review.md order. Absent from older API builds. */
  category_averages?: CategoryAverage[];
  /** Community Rating only: server Bayesian score, null below five reviews (Review.md 6.1, 6.4). */
  score?: number | null;
  seeded_selection?: boolean;
}

export interface DestinationSummary {
  id: string;
  name_bn: string;
  name_en: string;
  region_bn: string | null;
  region_en: string | null;
  summary_bn: string | null;
  summary_en: string | null;
  latitude: number | null;
  longitude: number | null;
  community_rating: RatingSummary;
  guest_feedback: RatingSummary;
  active_advisory_count: number;
  last_updated: string;
}

export interface DestinationList {
  items: DestinationSummary[];
  next_cursor: string | null;
}

export interface GuideItem {
  id: string;
  category: GuideCategory;
  title_bn: string;
  title_en: string;
  body_bn: string;
  body_en: string;
  sort_order: number;
  provenance: Provenance;
  /**
   * Planned (Handoff-Phase1-Updates, 1 Dec 2026): a licensed photo of the place. Until the API sends
   * one, the "Places to see" slide shows its category colour instead.
   */
  image_url?: string | null;
}

export interface Advisory {
  id: string;
  severity: AdvisorySeverity;
  title_bn: string;
  title_en: string;
  text_bn: string;
  text_en: string;
  effective_on: string;
  valid_until: string;
  state: AdvisoryState;
  provenance: Provenance;
  /**
   * Client only: the advisory comes from an offline pack past its `expires_at`, so it is never shown as
   * current safety guidance (Security 7.4, PF 18.4; Handoff F1).
   */
  from_expired_pack?: boolean;
}

export interface Contact {
  id: string;
  kind: ContactKind;
  name_bn: string;
  name_en: string;
  phone: string;
  address_bn: string | null;
  address_en: string | null;
  latitude: number | null;
  longitude: number | null;
  provenance: Provenance;
}

export interface DestinationProfile {
  id: string;
  name_bn: string;
  name_en: string;
  region_bn: string | null;
  region_en: string | null;
  summary_bn: string | null;
  summary_en: string | null;
  seasonality_bn: string | null;
  seasonality_en: string | null;
  restrictions_bn: string | null;
  restrictions_en: string | null;
  latitude: number | null;
  longitude: number | null;
  community_rating: RatingSummary;
  guest_feedback: RatingSummary;
  guide_items: GuideItem[];
  advisories: Advisory[];
  contacts: Contact[];
  content_licence: string | null;
  content_verified_on: string | null;
  as_of: string;
  stale_after_days: number;
  last_updated: string;
}

export type ReviewStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'PUBLISHED'
  | 'HIDDEN'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'DELETED';
export type ReviewLanguage = 'BN' | 'EN' | 'MIXED';
export type TravellerType = 'SOLO' | 'STUDENT' | 'COUPLE' | 'FAMILY' | 'GROUP';
export type ComfortTier = 'ECONOMY' | 'STANDARD' | 'PREMIUM';
/** Review.md 3.1: the seven frozen rating categories. */
export type ReviewCategory =
  | 'CLEANLINESS'
  | 'ACCESSIBILITY'
  | 'HOSPITALITY'
  | 'FOOD'
  | 'TRANSPORT'
  | 'SAFETY_PERCEPTION'
  | 'VALUE';
/** Each category is optional (not applicable) or an integer from 1 to 5. */
export type CategoryRatings = Partial<Record<ReviewCategory, number>>;

export interface PublicReview {
  id: string;
  /** A guest's typed name is never public; a guest review shows only "Anonymous guest · tag". */
  author_type: 'GUEST' | 'MEMBER';
  /** "1C669-J0TDY"; null for member reviews and guest reviews written before the tag existed. */
  guest_tag: string | null;
  status: ReviewStatus;
  overall_rating: number;
  published_at: string;
  title: string;
  body: string;
  category_ratings?: CategoryRatings;
  /** A member's public display name; null for guests. */
  author_display_name?: string | null;
  /** Approved photos and video only. `url` is a signed link that works for about an hour. */
  media?: PublicMedia[];
}

export interface PublicMedia {
  id: string;
  kind: 'image' | 'video';
  content_type: string;
  url: string;
  alt_text: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
}

export interface ReviewFeed {
  items: PublicReview[];
  next_cursor: string | null;
  guest_rating_average: number | null;
  guest_rating_count: number;
  guest_category_averages?: CategoryAverage[];
}

export interface LocalizedText {
  bn: string;
  en: string;
}

export interface TextParameter {
  field: string;
  required: boolean;
  min_length: number;
  max_length: number;
}

/** `GET /review-parameters` (API.md 5.15): the form and rating rules, defined by the server. */
export interface ReviewParameters {
  version: string;
  overall_rating: { required: boolean; min: number; max: number };
  categories: {
    code: ReviewCategory;
    name: LocalizedText;
    prompt: LocalizedText;
    required: boolean;
    min: number;
    max: number;
  }[];
  note: TextParameter;
  title: TextParameter;
  display_name: TextParameter;
  traveller_types: { value: TravellerType; label: LocalizedText }[];
  comfort_tiers: { value: ComfortTier; label: LocalizedText }[];
  languages: { value: ReviewLanguage; label: LocalizedText }[];
  rating_rules: {
    guest_feedback: string;
    community_rating: string;
    category_averages: string;
    community_prior_mean: number;
    community_prior_weight: number;
    community_min_reviews: number;
  };
}

/** `POST /guest-visits` (API.md 5.14). Nothing about the guest is sent or stored. */
export interface GuestReviewCreate {
  destination_id: string;
  client_draft_id: string;
  guest_scope_secret: string;
  receipt_secret: string;
  turnstile_token?: string | null;
  guest_display_name: string;
  language: ReviewLanguage;
  traveller_type: TravellerType;
  comfort_tier: ComfortTier;
  visit_month: string;
  title: string;
  body: string;
  overall_rating: number;
  /** API.md 5.2: optional; sent when VITE_REVIEW_CATEGORY_RATINGS is true. */
  category_ratings?: CategoryRatings;
  consent_version: string;
}

export interface GuestReviewCreated {
  review_id: string;
  status: ReviewStatus;
  version: number;
  duplicate_recovered: boolean;
}

/** State of the appeal against a decision on a review (API.md 5.3, 5.6). */
export type ReviewAppealState = 'received' | 'in_review' | 'upheld' | 'overturned';

export interface ReceiptStatus {
  review_id: string;
  status: ReviewStatus;
  version: number;
  published_at: string | null;
  decision_reason: string | null;
  /** The reason as the sentence staff chose, in both languages (#160). Older servers leave it out. */
  decision_reason_label?: { code: string; bn: string; en: string } | null;
  appeal_deadline: string | null;
  /** null until an appeal is filed. */
  appeal_state?: ReviewAppealState | null;
}

/** One row of `GET /reviews/mine` (API.md 5.5a). */
export interface ReviewSummary {
  id: string;
  destination_id: string;
  status: ReviewStatus;
  version: number;
  overall_rating: number;
  title: string;
  visit_month: string;
  created_at: string;
  published_at: string | null;
  appeal_deadline: string | null;
  /** True once someone reported it and a moderator decided the report (never who or why). */
  reported?: boolean;
}

export interface MyReviews {
  items: ReviewSummary[];
  next_cursor: string | null;
}

export interface OwnerMedia {
  id: string;
  kind: 'image' | 'video';
  state: string;
  alt_text: string;
  caption: string | null;
}

export interface RevisionInfo {
  sequence: number;
  status: string;
  created_at: string;
}

/** `GET /reviews/{id}`: the author's (or a moderator's) full view; never cached. */
export interface ReviewDetail {
  id: string;
  destination_id: string;
  author_type: 'GUEST' | 'MEMBER';
  status: ReviewStatus;
  version: number;
  rating_eligibility: string;
  language: ReviewLanguage;
  traveller_type: TravellerType;
  comfort_tier: ComfortTier;
  /** `YYYY-MM-DD`, always the first of the month. */
  visit_month: string;
  title: string;
  body: string;
  overall_rating: number;
  category_ratings: CategoryRatings;
  consent_version: string;
  created_at: string;
  published_at: string | null;
  withdrawn_at: string | null;
  decision_reason: string | null;
  /** The reason as the sentence staff chose, in both languages (#160). Older servers leave it out. */
  decision_reason_label?: { code: string; bn: string; en: string } | null;
  appeal_deadline: string | null;
  appeal_state: ReviewAppealState | null;
  revisions: RevisionInfo[];
  media: OwnerMedia[];
}

/** Changed fields only (API.md 5.5); omitted means "keep". `null` is never sent. */
export interface ReviewEditChanges {
  language?: ReviewLanguage;
  traveller_type?: TravellerType;
  comfort_tier?: ComfortTier;
  visit_month?: string;
  title?: string;
  body?: string;
  overall_rating?: number;
  /** When present it replaces the whole set; `{}` clears it. */
  category_ratings?: CategoryRatings;
}

export interface ReviewEdited {
  review_id: string;
  status: ReviewStatus;
  version: number;
  revision: number;
}

export interface GuestAppealCreated {
  appeal_id: string;
  status: 'OPEN';
  deadline_at: string;
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

export interface HealthStatus {
  status: string;
  database?: string;
  latencyMs?: number;
  timestamp?: string;
  urlChecked?: string;
  error?: string;
}

/** API.md 5.17: the signed-in member as the server describes them. */
export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
  email_verified: boolean;
}

export type StaffRole = 'moderator' | 'superadmin';

export type AuthSession =
  | { authenticated: false }
  | {
      authenticated: true;
      user: AuthUser;
      role: StaffRole | null;
      verified_member: boolean;
      aal: 'aal1' | 'aal2';
      mfa_factors: { id: string; type: string }[];
      auth_time: string;
    };

/** API.md 5.21: one item of the notification inbox. */
/** Which post a community decision was about, and why, for its author (#208). */
export interface DecisionAbout {
  subject: { kind: 'POST' | 'REPLY'; post_id: string | null; post_title: string | null; community: { slug: string; name_bn: string | null; name_en: string | null } | null };
  decision: string;
  reason: { code: string; bn: string; en: string } | null;
  note: string | null;
}

export interface AppNotification {
  id: string;
  kind: string;
  /** The first part of the kind: content, account, verification, appeal, report, moderation, staff, security, notification. */
  category?: string;
  priority?: 'critical' | 'high' | 'normal' | 'low';
  critical: boolean;
  audience?: 'member' | 'staff';
  title: { bn: string; en: string };
  body: { bn: string; en: string };
  link: string | null;
  about?: DecisionAbout | null;
  created_at: string;
  read: boolean;
  archived?: boolean;
}

/** API.md 5.21: how standard (non-critical) email arrives. Critical and high-priority notices are always immediate. */
export interface NotificationPreferences {
  standard_email_mode: 'immediate' | 'digest' | 'off';
  digest_timezone: string;
  digest_local_time: string;
  always_immediate: string[];
}

export interface VerificationCaseView {
  id: string;
  state: 'draft' | 'submitted' | 'in_review' | 'needs_clarification' | 'approved' | 'rejected' | 'escalated' | 'withdrawn' | 'expired';
  purpose: 'initial' | 'renewal' | 'student_update';
  version: number;
  required_steps: VerificationStep[];
  steps: Record<VerificationStep, boolean>;
  personal: {
    legal_name_en: string | null;
    legal_name_bn: string | null;
    date_of_birth: string | null;
    gender: 'FEMALE' | 'MALE' | 'THIRD' | null;
    home_district: string | null;
    home_division: string | null;
    current_area: string | null;
    occupation: 'STUDENT' | 'EMPLOYED' | 'SELF_EMPLOYED' | 'NOT_WORKING' | 'OTHER' | null;
  };
  phone: { last4: string; verified: boolean } | null;
  document: { doc_type: 'NID' | 'BIRTH_CERTIFICATE' | 'PASSPORT' | 'DRIVING_LICENCE'; last4: string; expiry: string | null } | null;
  student: { institution_id: string | null; institution_name: string | null; study_end: string | null; email_verified: boolean } | null;
  liveness: { code: string; gesture: string; gesture_bn: string; gesture_en: string; issued_at: string; valid_until: string } | null;
  evidence: Partial<Record<VerificationEvidenceKind, { id: string; created_at: string }>>;
  clarification_steps: VerificationStep[];
  decision_note: string | null;
  decision_reason: { code: string; bn: string; en: string } | null;
  clarification_due_at: string | null;
  draft_expires_at: string | null;
  submitted_at: string | null;
  created_at: string;
  decided_at: string | null;
}

export type VerificationStep = 'eligibility' | 'personal' | 'phone' | 'document' | 'student' | 'selfie' | 'emergency';
export type VerificationEvidenceKind = 'DOC_FRONT' | 'DOC_BACK' | 'SELFIE' | 'STUDENT_CARD';

export interface VerificationMine {
  verified_member: boolean;
  verification: { state: 'active' | 'renewal_due' | 'lapsed' | 'revoked'; decided_at: string | null; renewal_due_at: string | null } | null;
  attributes: { gender: string; birth_year: number; is_student: boolean; student_until: string | null; home_district: string } | null;
  emergency_contact: { name: string; relationship: string; phone: string } | null;
  email_verified: boolean;
  cooldown_until: string | null;
  banned_until: string | null;
  case: VerificationCaseView | null;
}

export interface AppealView {
  id: string;
  reference: string;
  state: 'received' | 'in_review' | 'upheld' | 'overturned' | 'withdrawn';
  target_type: string | null;
  target_id: string | null;
  reason: string;
  submitted_at: string;
  deadline_at: string;
  decided_at: string | null;
  decision_note: string | null;
}

/** A community decision also carries `DecisionAbout` (#208). */
export interface AppealableDecision extends Partial<DecisionAbout> {
  target_type: 'moderation_action' | 'enforcement_case' | 'verification_case' | 'community_action';
  target_id: string;
  label: string;
  decided_at: string;
  deadline_at: string;
  open: boolean;
  appeal_state: string | null;
}
// ---------------------------------------------------------------------------
// Offline destination packs (R13; API.md 5.23; checked against the live API on 7 Nov 2026)
// ---------------------------------------------------------------------------

/** `GET /destinations/{id}/pack/manifest`. */
export interface PackManifest {
  schema_version: number;
  destination_id: string;
  pack_version: number;
  /** SHA-256 (hex) of the canonical content; changes exactly when something a reader sees changes. */
  content_version: string;
  /** SHA-256 (hex) of the exact pack bytes. */
  sha256: string;
  size_bytes: number;
  generated_at: string;
  expires_at: string;
  max_age_seconds: number;
  stale_after_days: number;
  /** Oldest verification date of the included advisories; null when there are none. */
  advisories_verified_on: string | null;
  languages: Language[];
  review_snapshot: { count: number; limit: number };
  pack_url: string;
}

/** Pack advisories carry no `state`: it is recomputed on the device from the dates (API.md 5.13). */
export type PackAdvisory = Omit<Advisory, 'state'>;

/** Pack media has no link: it opens only when online (RV 7.4). */
export interface PackMedia {
  id: string;
  kind: 'image' | 'video';
  alt_text: string;
  caption: string | null;
}

export interface PackReview {
  id: string;
  author_type: 'GUEST' | 'MEMBER';
  guest_tag: string | null;
  author_display_name: string | null;
  overall_rating: number;
  category_ratings: CategoryRatings;
  published_at: string;
  title: string;
  body: string;
  media: PackMedia[];
}

export type PackDestination = Pick<
  DestinationProfile,
  | 'id'
  | 'name_bn'
  | 'name_en'
  | 'region_bn'
  | 'region_en'
  | 'summary_bn'
  | 'summary_en'
  | 'seasonality_bn'
  | 'seasonality_en'
  | 'restrictions_bn'
  | 'restrictions_en'
  | 'latitude'
  | 'longitude'
  | 'content_licence'
  | 'content_verified_on'
  | 'community_rating'
  | 'guest_feedback'
>;

/** `GET /destinations/{id}/pack?version=N`: the stored bytes, parsed. */
export interface PackDocument {
  schema_version: number;
  destination_id: string;
  pack_version: number;
  content_version: string;
  generated_at: string;
  /** Asia/Dhaka date of generation; `advisory_states` was evaluated on it. */
  generated_on: string;
  expires_at: string;
  max_age_seconds: number;
  stale_after_days: number;
  advisories_verified_on: string | null;
  languages: Language[];
  destination: PackDestination;
  guide_items: GuideItem[];
  advisories: PackAdvisory[];
  advisory_states: { id: string; state: AdvisoryState }[];
  contacts: Contact[];
  reviews: { limit: number; count: number; items: PackReview[] };
  /** Published planner prices (#181); null without a price list, absent in packs built before 22 Dec 2026. */
  costs?: PackCosts | null;
}

export type PackFreshnessStatus = 'AVAILABLE' | 'WITHDRAWN' | 'NOT_FOUND';

/** One item of `GET /packs/freshness`; every field but the first two is null unless AVAILABLE. */
export interface PackFreshnessItem {
  destination_id: string;
  status: PackFreshnessStatus;
  pack_version: number | null;
  content_version: string | null;
  sha256: string | null;
  size_bytes: number | null;
  generated_at: string | null;
  expires_at: string | null;
  pack_url: string | null;
}
