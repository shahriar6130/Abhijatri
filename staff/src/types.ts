/** Shapes returned by `/api/v1/auth/*` and `/api/v1/admin/*` (Docs/api/API.md 5.17 and 5.18). */

export type Lang = 'bn' | 'en';
export type Role = 'moderator' | 'superadmin';

export interface SessionUser {
  id: string;
  email: string;
  display_name: string;
  email_verified: boolean;
}

export type Session =
  | { authenticated: false }
  | {
      authenticated: true;
      user: SessionUser;
      role: Role | null;
      aal: 'aal1' | 'aal2';
      mfa_factors: { id: string; type: string }[];
      auth_time: string;
    };

export type SignedIn = Extract<Session, { authenticated: true }>;

export interface Enrollment {
  factor_id: string;
  secret: string;
  uri: string;
  qr_code: string;
}

/** A community task in the general queue: a summary only. It is decided in the Community section (`/admin/community`). */
export interface CommunityTaskSubject {
  kind: 'community_content' | 'community_report';
  target_kind: 'POST' | 'REPLY';
  id: string;
  status: string;
  version: number;
  title: string | null;
  body: string | null;
  created_at: string;
}

export type TaskType = 'review_moderation' | 'report' | 'verification' | 'appeal' | 'enforcement' | 'tour_report' | 'chat_report' | 'tour_safety' | 'community_content' | 'community_report';

export interface SubjectDestination {
  id: string;
  name_bn: string;
  name_en: string;
}

export interface ReviewSubject {
  kind: 'review';
  review_id: string;
  status: string;
  version: number;
  overall_rating: number;
  title: string;
  body: string;
  author: 'member' | 'guest';
  /** The place the review is about (#165). */
  destination?: SubjectDestination | null;
  guest_display_name: string | null;
  guest_tag?: string | null;
  /** The category ratings the overall rating is calculated from (seven since 12 Nov 2026). */
  category_ratings?: Record<string, number>;
  author_display_name?: string | null;
  /** Checked photos and video waiting for this decision (API.md 5.20). */
  media?: ReviewMedia[];
  created_at: string;
}

export interface ReviewMedia {
  id: string;
  kind: 'image' | 'video';
  content_type: string;
  alt_text: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  size_bytes: number | null;
}

export interface ReportSubject {
  kind: 'report';
  report_id: string;
  state: 'open' | 'in_review' | 'actioned' | 'dismissed';
  version: number;
  reason_code: string;
  reason_label?: { bn: string; en: string };
  /** `member` or `anonymous`; an anonymous report may carry a contact for a follow-up (staff only). */
  source?: 'member' | 'anonymous';
  /** 2 for serious reasons (privacy, safety, impersonation, copyright, harassment, removal request), otherwise 1. */
  priority?: number;
  contact?: string | null;
  details: string | null;
  review_id: string;
  review_status: string | null;
  review_version: number | null;
  review_title: string | null;
  review_author?: 'member' | 'guest' | null;
  destination?: SubjectDestination | null;
  review_body: string | null;
  created_at: string;
}

export interface ReasonGroup {
  /** A strict group is enforced by the server: any other code is refused. */
  strict: boolean;
  reasons: { code: string; bn: string; en: string }[];
}
export type ReasonCatalogue = Record<string, ReasonGroup>;

/** A review in the Rejected or Hidden list (`GET /admin/reviews`). */
export interface DecidedReview {
  review_id: string;
  destination_id: string;
  status: 'REJECTED' | 'HIDDEN';
  version: number;
  author: 'member' | 'guest';
  title: string;
  overall_rating: number;
  counted_rating: number | null;
  decided_at: string;
  reason_code: string | null;
  purged: boolean;
  /** Only a rejected review whose text still exists has a deadline (30 days). */
  recoverable_until: string | null;
}

export interface AuditPage {
  items: AuditItem[];
  next_cursor: string | null;
  next_before: string | null;
}

export interface QueueItem {
  id: string;
  assigned_to?: string | null;
  task_type: TaskType;
  subject_id: string;
  status: string;
  required_role: Role;
  escalated: boolean;
  priority: number;
  claimed_by: string | null;
  lease_expires_at: string | null;
  lease_token?: string | null;
  version: number;
  created_at: string;
  claimable: boolean;
  lease_active: boolean;
  subject: ReviewSubject | ReportSubject | VerificationSubject | AppealSubject | EnforcementSubject | TourReportSubject | CommunityTaskSubject | null;
}

export interface Task {
  id: string;
  assigned_to?: string | null;
  lease_token?: string | null;
  lease_expires_at: string | null;
  claimed_by: string | null;
  required_role: Role;
  escalated: boolean;
  status: string;
  version: number;
}

export interface AuditItem {
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  actor_role: string | null;
  action: string;
  target_type: string;
  target_id: string;
  request_id: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
}

export interface StaffMember {
  user_id: string;
  display_name: string;
  email: string;
  role: Role;
  granted_at: string;
}

export interface UserHit {
  user_id: string;
  display_name: string;
  email: string;
  status: string;
  role: Role | null;
}

export interface Summary {
  generated_at: string;
  outbox_failed: number;
  oldest_pending_event_age_seconds: number | null;
  emails_failed_or_ambiguous: number;
  open_verification_cases: number;
  open_appeals: number;
  emergency_overdue: number;
  active_sanctions: number;
  queue_depth: number;
  oldest_open_task_age_seconds: number | null;
  escalated_open: number;
  expired_claims: number;
  open_reports: number;
  outbox_pending: number;
  denied_last_24h: number;
}

export interface DecisionInput {
  taskId: string;
  leaseToken: string;
  expectedVersion: number;
  decision: 'PUBLISH' | 'REJECT' | 'HIDE' | 'RESTORE' | 'REQUEST_CHANGES';
  reasonCode: string;
  note?: string;
  /** PUBLISH only: photos or videos to reject; the others are approved with the review. */
  rejectedMediaIds?: string[];
}

export interface ReportTransitionInput {
  taskId: string;
  leaseToken: string;
  expectedVersion: number;
  to: 'in_review' | 'actioned' | 'dismissed';
  reasonCode: string;
  note?: string;
}

export interface VerificationSubject {
  kind: 'verification';
  case_id: string;
  state: 'submitted' | 'in_review' | 'needs_clarification' | 'approved' | 'rejected' | 'escalated' | 'withdrawn';
  version: number;
  purpose: 'initial' | 'renewal' | 'student_update';
  statement: string | null;
  applicant: { display_name: string; email: string } | null;
  evidence: { id: string; content_type: string; kind: string; flags: string[] }[];
  doc_type: string | null;
  occupation: string | null;
  is_student: boolean;
  risk_flags: string[];
  legacy: boolean;
  submitted_at: string | null;
  created_at: string;
}

export interface VerificationDetails {
  case_id: string;
  state: VerificationSubject['state'];
  purpose: VerificationSubject['purpose'];
  version: number;
  applicant: { user_id: string; display_name: string; email: string; joined_at: string } | null;
  personal: { legal_name_en: string | null; legal_name_bn: string | null; date_of_birth: string | null; gender: string | null; home_district: string | null; home_division: string | null; current_area: string | null; occupation: string | null };
  phone: { last4: string; verified: boolean } | null;
  document: { doc_type: string; number: string | null; last4: string; expiry: string | null } | null;
  student: { institution: string | null; study_end: string | null; email_verified: boolean; max_student_until: string } | null;
  liveness: { code: string; gesture: string; gesture_en: string } | null;
  evidence: { id: string; kind: string; flags: string[]; challenge: string | null; created_at: string; sealed: boolean }[];
  risk_flags: string[];
  required_checks: string[];
  previous_rejections: number;
  statement: string | null;
  submitted_at: string | null;
  clarification_steps: string[];
}

export interface AppealSubject {
  kind: 'appeal';
  appeal_id: string;
  reference: string;
  state: 'received' | 'in_review' | 'upheld' | 'overturned' | 'withdrawn';
  version: number;
  reason: string;
  target_type: string;
  target_id: string;
  original_decider_is_you: boolean;
  deadline_at: string;
  submitted_at: string;
  /** For an appeal against a community decision: what was decided (backend app/community/appeals.py summary). */
  community?: {
    target_kind: 'POST' | 'REPLY'; id: string; status: string; title: string | null; body: string | null;
    decision: string; reason_code: string; decided_by: string;
    community: { slug: string; name_bn: string | null; name_en: string | null } | null;
  } | null;
}

export interface EnforcementCase {
  case_id: string;
  case_kind: 'takedown' | 'account';
  state: 'taken_down' | 'removed' | 'restored' | 'open' | 'closed';
  version: number;
  emergency: boolean;
  counts_toward_rating: boolean;
  follow_up_due_at: string | null;
  reason_code: string;
  note: string | null;
  review: { id: string; status: string; title: string | null } | null;
  user: { id: string; display_name: string; email: string; status: string } | null;
  sanctions: { id: string; kind: string; state: string; ends_at: string | null; review_on: string | null }[];
  created_at: string;
}

export interface EnforcementSubject extends EnforcementCase {
  kind: 'enforcement';
}

export interface StaffTourCard {
  public_id: string;
  title: string;
  lifecycle: string;
  recruitment: string;
  is_at_risk: boolean;
  suspended: boolean;
  policy: string;
  destinations: { id: string; name_bn: string; name_en: string }[];
  start_date: string;
  end_date: string;
  members: { approved: number; minimum: number; maximum: number } | StaffTourMember[];
}

export interface StaffTourMember {
  member_id: string;
  user_id: string;
  name: string;
  first_name: string;
  role: string;
  state: string;
  seats: number;
  joined_at: string | null;
}

export interface StaffTourDetail extends Omit<StaffTourCard, 'members'> {
  members: StaffTourMember[];
  reports: { id: string; subject_kind: string; reason_code: string; state: string; created_at: string }[];
  changes: { kind: string; key_change: boolean; before: Record<string, unknown>; after: Record<string, unknown>; at: string }[];
}
// ---- notifications (API.md 5.21) ----

export interface InboxItem {
  id: string;
  kind: string;
  category: string;
  priority: 'critical' | 'high' | 'normal' | 'low';
  critical: boolean;
  audience: 'member' | 'staff';
  title: { bn: string; en: string };
  body: { bn: string; en: string };
  link: string | null;
  created_at: string;
  read: boolean;
  archived: boolean;
}

export interface DeliveryRow {
  id: string;
  notification_id: string | null;
  digest_id: string | null;
  kind: string | null;
  channel: string;
  status: string;
  attempt_count: number;
  next_attempt_at: string | null;
  provider: string | null;
  destination_ref: string | null;
  last_error_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeliveryDetail extends DeliveryRow {
  provider_message_id: string | null;
  last_error_summary: string | null;
  attempts: { attempt_number: number; outcome: string; started_at: string; finished_at: string | null; error_class: string | null; error_code: string | null; redacted_error_summary: string | null }[];
}

export interface OutboxRow {
  id: string;
  event_type: string;
  aggregate_type: string | null;
  aggregate_id: string;
  status: string;
  attempts: number;
  next_attempt_at: string;
  last_error_code: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface SuppressionRow {
  id: string;
  destination_ref: string;
  channel: string;
  reason_code: string;
  created_by: string | null;
  created_at: string;
  removed_at: string | null;
  removal_reason: string | null;
}

export interface TemplateKey {
  template_key: string;
  variables: string[];
  audience: 'member' | 'staff' | null;
  priority: string | null;
  email: boolean | null;
  enabled: boolean;
  active_versions: Record<string, number>;
}

export interface TemplateVersion {
  id: string;
  template_key: string;
  channel: 'in_app' | 'email';
  locale: 'bn' | 'en';
  version: number;
  status: 'draft' | 'active' | 'retired';
  subject_template: string | null;
  title_template: string | null;
  body_template: string;
  created_at: string;
  activated_at: string | null;
}

/** Queue subject for tour_report, chat_report and tour_safety (SOS) tasks. */
export interface TourReportSubject {
  kind: 'tour_report';
  task_type: 'tour_report' | 'chat_report' | 'tour_safety';
  report_id: string;
  state: 'open' | 'in_review' | 'actioned' | 'dismissed';
  version: number;
  subject_kind: string;
  reason_code: string;
  details: string | null;
  reporter: string | null;
  reported_user: { id: string; display_name: string } | null;
  message: { id: string; seq: number; hidden: boolean } | null;
  context: { seq: number; sender: string | null; body: string | null; kind: string; at: string; reported: boolean }[];
  tour: { public_id: string; title: string; lifecycle: string; suspended: boolean; start_date: string; end_date: string } | null;
  created_at: string;
}
