/**
 * Staff API client (Docs/api/API.md 5.17 and 5.18).
 *
 * The session lives in HttpOnly cookies the page cannot read; every call sends them with
 * `credentials: 'include'`. Writes carry the synchronizer token from `GET /auth/csrf` (refetched once
 * if the server rejects it). Decisions carry an `Idempotency-Key` so a retry cannot apply twice.
 */

import type {
  AuditPage,
  DecidedReview,
  ReasonCatalogue,
  AuditItem,
  EnforcementCase,
  DecisionInput,
  Enrollment,
  QueueItem,
  ReportTransitionInput,
  Session,
  StaffMember,
  DeliveryDetail,
  DeliveryRow,
  InboxItem,
  OutboxRow,
  ReviewMedia,
  SuppressionRow,
  TemplateKey,
  TemplateVersion,
  Summary,
  Task,
  UserHit,
  StaffTourCard,
  StaffTourDetail,
  VerificationDetails,
} from './types';

/**
 * Empty in the deployed build: the API serves this app itself at its secret address (`make staff-bundle`), so
 * `/api/*` is same-origin and the session and staff-gate cookies are never cross-site.
 */
export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000').replace(/\/+$/, '');

export class StaffError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly fieldErrors: { field: string; code: string }[] = [],
  ) {
    super(code);
  }
}

let csrfToken: string | null = null;
export const setCsrfToken = (token: string | null): void => {
  csrfToken = token;
};

interface CallOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
  idempotencyKey?: string;
  /** False for the one write made before a session exists (sign-in); the API checks `Origin` instead. */
  csrf?: boolean;
}

async function send<T>(path: string, { method = 'GET', body, query, idempotencyKey, csrf = true }: CallOptions): Promise<T> {
  const url = new URL(`${API_BASE}${path}`, globalThis.location?.origin ?? 'http://localhost');
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrf) {
    if (csrfToken === null) csrfToken = (await send<{ csrf_token: string }>('/api/v1/auth/csrf', {})).csrf_token;
    headers['X-CSRF-Token'] = csrfToken;
  }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      credentials: 'include',
      cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new StaffError(0, 'NETWORK_ERROR');
  }
  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    let fieldErrors: { field: string; code: string }[] = [];
    try {
      const parsed = (await response.json()) as { error?: { code?: string; field_errors?: { field: string; code: string }[] } };
      code = parsed.error?.code ?? code;
      fieldErrors = parsed.error?.field_errors ?? [];
    } catch {
      // not a JSON error body
    }
    throw new StaffError(response.status, code, fieldErrors);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** A write that retries once with a fresh CSRF token if the server says the token is stale. */
async function write<T>(path: string, options: CallOptions): Promise<T> {
  const method = options.method && options.method !== 'GET' ? options.method : 'POST';
  try {
    return await send<T>(path, { ...options, method });
  } catch (error) {
    if (error instanceof StaffError && error.code === 'CSRF_INVALID') {
      csrfToken = null;
      return send<T>(path, { ...options, method });
    }
    throw error;
  }
}

// ---- sign-in ----

export const getSession = () => send<Session>('/api/v1/auth/session', {});

export async function login(email: string, password: string): Promise<Session> {
  const session = await write<Session>('/api/v1/auth/login', { body: { email, password }, csrf: false });
  csrfToken = null;
  return session;
}

export async function logout(): Promise<void> {
  try {
    await write<void>('/api/v1/auth/logout', {});
  } finally {
    csrfToken = null;
  }
}

export const mfaEnroll = () => write<Enrollment>('/api/v1/auth/mfa/enroll', {});

export async function mfaVerify(factorId: string, code: string): Promise<void> {
  const answer = await write<{ csrf_token: string }>('/api/v1/auth/mfa/verify', { body: { factor_id: factorId, code } });
  csrfToken = answer.csrf_token;
}

export async function reauth(password: string, code?: string): Promise<void> {
  const answer = await write<{ csrf_token: string }>('/api/v1/auth/reauth', { body: { password, code: code || undefined } });
  csrfToken = answer.csrf_token;
}

// ---- queue and claims ----

/** One page of open tasks; `next_cursor` reaches the next page and `total_open` counts them all (#152). */
export const getQueue = (taskType?: string, after?: string) =>
  send<{ items: QueueItem[]; next_cursor?: string | null; total_open?: number; generated_at: string }>('/api/v1/admin/queue', {
    query: { task_type: taskType, limit: 100, after },
  });

export const claimTask = (id: string) => write<Task>(`/api/v1/admin/tasks/${id}/claim`, {});
export const heartbeatTask = (id: string, leaseToken: string) => write<Task>(`/api/v1/admin/tasks/${id}/heartbeat`, { body: { lease_token: leaseToken } });
export const releaseTask = (id: string, leaseToken: string) => write<Task>(`/api/v1/admin/tasks/${id}/release`, { body: { lease_token: leaseToken } });
export const escalateTask = (id: string, leaseToken: string, reason: string) =>
  write<Task>(`/api/v1/admin/tasks/${id}/escalate`, { body: { lease_token: leaseToken, reason } });

export const decide = (reviewId: string, input: DecisionInput, idempotencyKey: string) =>
  write<{ review_id: string; status: string; version: number }>(`/api/v1/admin/submissions/${reviewId}/moderation-actions`, {
    body: {
      task_id: input.taskId,
      lease_token: input.leaseToken,
      expected_version: input.expectedVersion,
      decision: input.decision,
      reason_code: input.reasonCode,
      note: input.note || undefined,
      ...(input.rejectedMediaIds?.length ? { rejected_media_ids: input.rejectedMediaIds } : {}),
    },
    idempotencyKey,
  });

export interface StaffMediaItem extends ReviewMedia {
  state: 'pending' | 'approved' | 'rejected';
  review_id: string;
  review_status: string;
  destination_id: string;
  decided_at: string | null;
}

export const listMedia = (state?: 'pending' | 'approved' | 'rejected') =>
  send<{ items: StaffMediaItem[] }>('/api/v1/admin/media', { query: { state, limit: 50 } });

export const decideMedia = (mediaId: string, decision: 'approve' | 'reject', reasonCode: string) =>
  write<ReviewMedia & { state: string }>(`/api/v1/admin/media/${mediaId}/decision`, { body: { decision, reason_code: reasonCode } });

export const assignTask = (taskId: string, userId: string | null) =>
  write<Task>(`/api/v1/admin/tasks/${taskId}/assign`, { body: { user_id: userId } });

// ---- notifications (API.md 5.21) ----

export const getInbox = (cursor?: string | null) =>
  send<{ items: InboxItem[]; next_cursor: string | null; unread: number }>('/api/v1/notifications', { query: { limit: 30, cursor } });
export const markInboxRead = (id: string) => write<InboxItem>(`/api/v1/notifications/${id}`, { method: 'PATCH', body: { read: true } });
export const markInboxAllRead = () => write<{ unread: number }>('/api/v1/notifications/mark-all-read', {});

export const getDeliveries = (status?: string) =>
  send<{ items: DeliveryRow[]; counts: Record<string, number> }>('/api/v1/admin/notification-deliveries', { query: { status, limit: 50 } });
export const getDelivery = (id: string) => send<DeliveryDetail>(`/api/v1/admin/notification-deliveries/${id}`, {});
export const retryDelivery = (id: string, reason: string) => write<DeliveryRow>(`/api/v1/admin/notification-deliveries/${id}/retry`, { body: { reason } });
export const getOutbox = (status?: string) =>
  send<{ items: OutboxRow[]; counts: Record<string, number>; oldest_unprocessed_at: string | null }>('/api/v1/admin/notification-outbox', { query: { status, limit: 50 } });
export const getSuppressions = () => send<{ items: SuppressionRow[] }>('/api/v1/admin/notification-suppressions', {});
export const addSuppression = (email: string, reasonCode: string) =>
  write<SuppressionRow>('/api/v1/admin/notification-suppressions', { body: { email, channel: 'email', reason_code: reasonCode } });
export const removeSuppression = (id: string, removalReason: string) =>
  write<SuppressionRow>(`/api/v1/admin/notification-suppressions/${id}`, { method: 'DELETE', body: { removal_reason: removalReason } });
export const getTemplates = () => send<{ items: TemplateKey[] }>('/api/v1/admin/notification-templates', {});
export const getTemplateVersions = (key: string) => send<{ items: TemplateVersion[] }>(`/api/v1/admin/notification-templates/${key}/versions`, {});
export const createTemplateVersion = (key: string, input: { channel: 'in_app' | 'email'; locale: 'bn' | 'en'; title_template?: string; subject_template?: string; body_template: string }) =>
  write<TemplateVersion>(`/api/v1/admin/notification-templates/${key}/versions`, { body: input });
export const activateTemplateVersion = (key: string, version: number, channel: 'in_app' | 'email', locale: 'bn' | 'en') =>
  write<TemplateVersion>(`/api/v1/admin/notification-templates/${key}/versions/${version}/activate`, { body: { channel, locale } });
export const updateRule = (key: string, change: { priority?: string; email?: boolean; enabled?: boolean }) =>
  write<{ template_key: string; priority: string; email: boolean; enabled: boolean }>(`/api/v1/admin/notification-rules/${key}`, { method: 'PATCH', body: change });

/** A five-minute link to a checked photo or video of a review in the queue. */
export const reviewMediaUrl = (reviewId: string, mediaId: string) =>
  write<{ url: string; expires_in: number }>(`/api/v1/admin/submissions/${reviewId}/media/${mediaId}/url`, {});

export const transitionReport = (reportId: string, input: ReportTransitionInput) =>
  write<{ report_id: string; state: string; version: number }>(`/api/v1/admin/reports/${reportId}/transition`, {
    body: {
      task_id: input.taskId,
      lease_token: input.leaseToken,
      expected_version: input.expectedVersion,
      to: input.to,
      reason_code: input.reasonCode,
      note: input.note || undefined,
    },
  });

// ---- audit, staff, monitoring ----

export interface AuditFilters {
  action?: string;
  target_type?: string;
  target_id?: string;
  actor_role?: string;
  request_id?: string;
  /** Inclusive start and exclusive end, as ISO timestamps. */
  from?: string;
  to?: string;
}

export const getAuditEvents = (filters: AuditFilters, cursor?: string | null) =>
  send<AuditPage>('/api/v1/admin/audit-events', { query: { ...filters, cursor, limit: 50 } });

export const getAuditActions = () => send<{ actions: string[]; denied_prefix: string }>('/api/v1/admin/audit-events/actions', {});

/** The CSV for the same filters (superadmin). Returned as text; the caller offers it as a download. */
export async function exportAuditCsv(filters: AuditFilters): Promise<{ csv: string; rows: number; truncated: boolean }> {
  const url = new URL(`${API_BASE}/api/v1/admin/audit-events/export`, globalThis.location?.origin ?? 'http://localhost');
  for (const [key, value] of Object.entries(filters)) if (value) url.searchParams.set(key, String(value));
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'include', cache: 'no-store', headers: { Accept: 'text/csv' } });
  } catch {
    throw new StaffError(0, 'NETWORK_ERROR');
  }
  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    try {
      code = ((await response.json()) as { error?: { code?: string } }).error?.code ?? code;
    } catch {
      // not a JSON error body
    }
    throw new StaffError(response.status, code);
  }
  return { csv: await response.text(), rows: Number(response.headers.get('X-Row-Count') ?? 0), truncated: response.headers.get('X-Truncated') === 'true' };
}

export const getReasonCodes = () => send<{ groups: ReasonCatalogue }>('/api/v1/admin/reason-codes', {});

// ---- hide pending a decision, Rejected and Hidden lists, reopen (R11) ----

export const hidePending = (
  reportId: string,
  input: { expectedVersion: number; reasonCode: string; countsTowardRating: boolean; taskId: string; leaseToken: string },
) =>
  write<{ report_id: string; state: string; version: number; case_id: string; review_status: string; counted_rating: number | null }>(
    `/api/v1/admin/reports/${reportId}/hide-pending`,
    {
      body: {
        expected_version: input.expectedVersion,
        reason_code: input.reasonCode,
        counts_toward_rating: input.countsTowardRating,
        task_id: input.taskId,
        lease_token: input.leaseToken,
      },
    },
  );

export const getDecidedReviews = (status: 'REJECTED' | 'HIDDEN', after?: string | null) =>
  send<{ items: DecidedReview[]; next_cursor: string | null }>('/api/v1/admin/reviews', { query: { status, after, limit: 50 } });

export const reopenReview = (reviewId: string, input: { expectedVersion: number; reasonCode: string; note?: string }) =>
  write<{ review_id: string; status: string; version: number }>(`/api/v1/admin/reviews/${reviewId}/reopen`, {
    body: { expected_version: input.expectedVersion, reason_code: input.reasonCode, note: input.note || undefined },
  });

export const getAuditEvent = (id: string) => send<AuditItem>(`/api/v1/admin/audit-events/${id}`, {});
export const getStaff = () => send<{ items: StaffMember[] }>('/api/v1/admin/staff', {});
export const searchUsers = (q: string) => send<{ items: UserHit[] }>('/api/v1/admin/users', { query: { q } });
export const setRole = (userId: string, role: 'moderator' | 'superadmin' | null, reason: string) =>
  write<{ user_id: string; role: string | null }>(`/api/v1/admin/staff/${userId}/role`, { body: { role, reason } });
export const getSummary = () => send<Summary>('/api/v1/admin/monitoring/summary', {});

// ---- verification, enforcement, appeals ----

export const transitionVerification = (
  caseId: string,
  input: {
    to: string; expectedVersion: number; reasonCode: string; note?: string; taskId: string; leaseToken: string;
    checklist?: string[]; attributes?: { gender: string; birth_year: number; is_student: boolean; student_until?: string };
    steps?: string[];
  },
) =>
  write<{ case_id: string; state: string; version: number }>(`/api/v1/admin/verification-cases/${caseId}/transition`, {
    body: {
      to: input.to, expected_version: input.expectedVersion, reason_code: input.reasonCode,
      note: input.note || undefined, task_id: input.taskId, lease_token: input.leaseToken,
      checklist: input.checklist, attributes: input.attributes, steps: input.steps,
    },
  });

export const getVerificationDetails = (caseId: string) => send<VerificationDetails>(`/api/v1/admin/verification-cases/${caseId}`, {});

export const evidenceUrl = (caseId: string, evidenceId: string) =>
  write<{ url: string; expires_in: number; content_type: string }>(`/api/v1/admin/verification-cases/${caseId}/evidence/${evidenceId}/url`, {});

export const decideAppeal = (appealId: string, input: { outcome: 'upheld' | 'overturned'; expectedVersion: number; note: string; taskId: string; leaseToken: string }) =>
  write<{ appeal_id: string; state: string; version: number }>(`/api/v1/admin/appeals/${appealId}/decision`, {
    body: { outcome: input.outcome, expected_version: input.expectedVersion, note: input.note, task_id: input.taskId, lease_token: input.leaseToken },
  });

export const getEnforcementCases = (state?: string) => send<{ items: EnforcementCase[] }>('/api/v1/admin/enforcement-cases', { query: { state } });

export interface OpenEnforcementInput {
  review_id?: string;
  user_id?: string;
  reason_code: string;
  note?: string;
  emergency: boolean;
  counts_toward_rating: boolean;
  sanction?: { kind: 'warning' | 'posting_restriction' | 'suspension'; ends_at?: string; review_on?: string };
}

export const openEnforcement = (input: OpenEnforcementInput) => write<EnforcementCase>('/api/v1/admin/enforcement-cases', { body: input });

export const enforcementAction = (
  caseId: string,
  input: { action: 'remove' | 'restore' | 'close' | 'reverse_sanction'; expected_version: number; reason_code: string; note?: string; counts_toward_rating?: boolean; sanction_id?: string },
) => write<{ case_id: string; state: string; version: number }>(`/api/v1/admin/enforcement-cases/${caseId}/actions`, { body: input });

// ---- Tour Operations (Verified Users Interface 16) ----

export const searchStaffTours = (filters: { q?: string; lifecycle?: string; flag?: string }) =>
  send<{ items: StaffTourCard[] }>('/api/v1/admin/tours', { query: filters });
export const getStaffTour = (publicId: string) => send<StaffTourDetail>(`/api/v1/admin/tours/${publicId}`, {});
export const suspendStaffTour = (publicId: string, reasonCode: string, note?: string) =>
  write<StaffTourCard>(`/api/v1/admin/tours/${publicId}/suspend`, { body: { reason_code: reasonCode, note } });
export const restoreStaffTour = (publicId: string, reasonCode: string) =>
  write<StaffTourCard>(`/api/v1/admin/tours/${publicId}/restore`, { body: { reason_code: reasonCode } });
export const cancelStaffTour = (publicId: string, reasonCode: string, note?: string) =>
  write<{ state: string; action_id?: string; public_id?: string }>(`/api/v1/admin/tours/${publicId}/cancel`, { body: { reason_code: reasonCode, note } });
export const removeStaffTourMember = (publicId: string, memberId: string, reasonCode: string) =>
  write<StaffTourCard>(`/api/v1/admin/tours/${publicId}/members/${memberId}/remove`, { body: { reason_code: reasonCode } });
export const restrictTourUser = (userId: string, reasonCode: string, days: number) =>
  write<{ restricted: boolean; until: string }>(`/api/v1/admin/tours/users/${userId}/restrict`, { body: { reason_code: reasonCode, days } });
export const grantTourBreakglass = (publicId: string, reason: string, scope: string[]) =>
  write<{ id: string; scope: string[]; expires_at: string }>(`/api/v1/admin/tours/${publicId}/breakglass`, { body: { reason, scope } });
export const getTourPrivateView = (publicId: string, scope: 'chat' | 'safety' | 'expenses') =>
  send<{ scope: string; items: unknown }>(`/api/v1/admin/tours/${publicId}/private/${scope}`, {});

export type TourReportAction = 'dismiss' | 'noted' | 'hide_message' | 'suspend_tour' | 'restrict_user';
export const resolveTourReport = (reportId: string, body: { action: TourReportAction; reason_code: string; note: string; days: number; task_id: string; lease_token: string }) =>
  write<{ report_id: string; state: string; action: string }>(`/api/v1/admin/tours/reports/${reportId}/resolve`, { body });

// ---- Community (Docs/api/API.md 5.26, staff part) ----

export type CommunityKind = 'DESTINATION' | 'TOPIC' | 'PRIVATE';
export type CommunityDecision = 'PUBLISH' | 'REJECT' | 'HIDE' | 'RESTORE' | 'DELETE';
export interface CommunityReasonCode { code: string; bn: string; en: string }
export interface CommunityAuthor { user_id: string | null; display_name: string; verified_member: boolean }
export interface CommunityContent {
  id: string; post_id?: string; kind?: 'QUESTION' | 'TIP' | 'FIELD_REPORT'; report_subject?: string | null; observed_on?: string | null;
  freshness?: { age_days: number; stale: boolean; stale_after_days: number } | null;
  title?: string | null; body: string | null; status: string; author: CommunityAuthor; created_at: string; version: number;
  media?: { id: string; width: number | null; height: number | null; alt_text: string }[];
}
export interface CommunityQueueItem {
  target_kind: 'POST' | 'REPLY'; id: string; community: { slug: string; name_bn: string | null; name_en: string | null };
  reason: 'PRE_MODERATION' | 'REPORTED' | 'AUTO_HIDDEN';
  reports: { id: string; reason: string; details: string | null; created_at: string; reporter?: { user_id: string; display_name: string }; community_decided_at?: string | null }[];
  content: CommunityContent; version: number; decisions: CommunityDecision[]; flags: string[];
  task: { id: string; task_type: string; priority: number; claimed_by_me: boolean; lease_active: boolean; lease_expires_at: string | null; lease_token: string | null };
}
export interface CommunityRow {
  id: string; slug: string; kind: CommunityKind; name_bn: string | null; name_en: string | null; status: 'ACTIVE' | 'ARCHIVED';
  member_count: number; version: number; created_at: string; owner: { user_id: string; display_name: string } | null;
  destination: { id: string; name_bn: string; name_en: string } | null;
}
export interface Promotion {
  id: string; post_id: string; target: 'ADVISORY_CANDIDATE' | 'PRICE_CANDIDATE'; status: 'OPEN' | 'ACCEPTED' | 'DECLINED';
  result_ref: string | null; note: string | null; created_at: string; decided_at: string | null;
  post?: { title: string | null; body: string | null; status: string; report_subject: string | null; observed_on: string | null };
  community?: { slug: string; name_bn: string | null; name_en: string | null };
}
interface CommunityPage<T> { items: T[]; next_cursor: string | null }

export const getCommunityQueue = (reason?: string | null, after?: string | null) =>
  send<CommunityPage<CommunityQueueItem> & { reason_codes: Record<string, CommunityReasonCode[]> }>('/api/v1/admin/community/queue', { query: { reason, after } });
/** Posts and replies need the lease of their open task (claim it first); a stale version is refused. */
export const decideCommunityContent = (
  kind: 'POST' | 'REPLY',
  id: string,
  input: { decision: CommunityDecision; reason_code: string; note?: string | null; expected_version: number; task_id: string; lease_token: string },
  idempotencyKey: string,
) => write<CommunityQueueItem>(`/api/v1/admin/community/${kind}/${id}/decisions`, { body: input, idempotencyKey });
export const communityPhotoUrl = (postId: string, mediaId: string) => send<{ url: string; expires_at: string }>(`/api/v1/admin/community/posts/${postId}/media/${mediaId}`, {});
export const listStaffCommunities = (filters: { kind?: string; status?: string; q?: string; after?: string | null }) =>
  send<CommunityPage<CommunityRow>>('/api/v1/admin/community/communities', { query: filters });
export const createOpenCommunity = (input: { kind: 'DESTINATION' | 'TOPIC'; slug: string; name_bn?: string | null; name_en?: string | null; description_bn?: string | null; description_en?: string | null; destination_id?: string | null }, idempotencyKey: string) =>
  write<CommunityRow>('/api/v1/admin/community/communities', { body: input, idempotencyKey });
export const setCommunityModerators = (communityId: string, userIds: string[], expectedVersion: number, idempotencyKey: string) =>
  write<CommunityRow>(`/api/v1/admin/community/communities/${communityId}/moderators`, { method: 'PUT', body: { moderator_user_ids: userIds, expected_version: expectedVersion }, idempotencyKey });
export const transferCommunity = (communityId: string, userId: string, expectedVersion: number, idempotencyKey: string) =>
  write<CommunityRow>(`/api/v1/admin/community/communities/${communityId}/owner-transfer`, { body: { new_owner_user_id: userId, expected_version: expectedVersion }, idempotencyKey });
export const archiveStaffCommunity = (communityId: string, expectedVersion: number, reasonCode: string, idempotencyKey: string) =>
  write<CommunityRow>(`/api/v1/admin/community/communities/${communityId}/archive`, { body: { expected_version: expectedVersion, reason_code: reasonCode }, idempotencyKey });
export const listPromotions = (status?: string | null, after?: string | null) => send<CommunityPage<Promotion>>('/api/v1/admin/community/promotions', { query: { status, after } });
export const createPromotion = (postId: string, input: { target: Promotion['target']; note?: string | null }, idempotencyKey: string) =>
  write<Promotion>(`/api/v1/admin/community/posts/${postId}/promotions`, { body: input, idempotencyKey });
/** ACCEPTED needs `result_ref`: the id of the advisory or price record staff made by hand. Nothing is written there. */
export const decidePromotion = (promotionId: string, input: { decision: 'ACCEPTED' | 'DECLINED'; result_ref?: string | null; note?: string | null }, idempotencyKey: string) =>
  write<Promotion>(`/api/v1/admin/community/promotions/${promotionId}/decisions`, { body: input, idempotencyKey });
