/**
 * Community (Docs/api/API.md 5.26; Docs/Frontend/Community-Frontend.md 5). Types use the server's field names unchanged.
 *
 * Every call carries the session cookie; writes add `X-CSRF-Token` and take the caller's `Idempotency-Key`, so a retry
 * after a lost answer gets the stored result. Creates also carry a permanent `client_id`. The share token is only ever
 * sent in a JSON body, never in a URL.
 */

import { call, rememberCsrfToken } from './auth';

const API = '/api/v1';
const id = encodeURIComponent;

export type CommunityKind = 'DESTINATION' | 'TOPIC' | 'PRIVATE';
export type MemberRole = 'OWNER' | 'MODERATOR' | 'MEMBER';
export type MemberStatus = 'ACTIVE' | 'MUTED' | 'LEFT' | 'REMOVED';
export type PostKind = 'QUESTION' | 'TIP' | 'FIELD_REPORT';
export type ReportSubject = 'ROAD' | 'WEATHER' | 'CROWD' | 'PRICE' | 'CLOSURE' | 'SAFETY';
export type ContentLanguage = 'BN' | 'EN' | 'MIXED';
export type ContentStatus = 'PENDING' | 'PUBLISHED' | 'HIDDEN' | 'REJECTED' | 'WITHDRAWN' | 'DELETED';
export type CommunityPermission = 'community.read' | 'community.post' | 'community.join' | 'community.leave' | 'community.moderate' | 'community.manage';
export type ItemAction = 'edit' | 'withdraw' | 'accept_answer' | 'reply' | 'report' | 'block_author' | 'moderate';
export type ContentDecision = 'PUBLISH' | 'REJECT' | 'HIDE' | 'RESTORE' | 'DELETE';
export type MemberDecision = 'MUTE' | 'UNMUTE' | 'REMOVE_MEMBER';
export type QueueReason = 'PRE_MODERATION' | 'REPORTED' | 'AUTO_HIDDEN';

export interface Page<T> { items: T[]; next_cursor: string | null }

export interface Membership { role: MemberRole; status: MemberStatus; muted_until: string | null }
export interface CommunitySummary {
  id: string; slug: string; kind: CommunityKind;
  destination: { id: string; name_bn: string; name_en: string } | null;
  name_bn: string | null; name_en: string | null; description_bn: string | null; description_en: string | null;
  status: 'ACTIVE' | 'ARCHIVED'; member_count: number;
  my_membership: Membership | null;
  permissions: CommunityPermission[];
}
export interface CommunityDetail extends CommunitySummary {
  version: number; created_at: string;
  moderators: { user_id: string; display_name: string; role: 'OWNER' | 'MODERATOR' }[];
  pending_counts: { queue: number; join_requests: number } | null;
}
/** `user_id` is null for a deleted account (CD-5): no block, invite or report-person action then. */
export interface Author { user_id: string | null; display_name: string; verified_member: boolean; reviewed_this_place: boolean; is_you: boolean }
export interface Freshness { age_days: number; stale: boolean; stale_after_days: number }
export interface PostMedia { id: string; width: number | null; height: number | null; alt_text: string }
/** Why something was decided, in words for the author (#208). */
export interface DecisionReason { code: string; bn: string; en: string }
export interface DecisionView { decision: string; reason_code: string; reason?: DecisionReason | null; note?: string | null; decided_at: string; appeal_until: string | null }
export interface Post {
  id: string; community_id: string; community: CommunityLabel; kind: PostKind; report_subject: ReportSubject | null; observed_on: string | null;
  freshness: Freshness | null; title: string | null; body: string | null; language: ContentLanguage; status: ContentStatus;
  author: Author; accepted_reply_id: string | null; reply_count: number; media: PostMedia[];
  created_at: string; published_at: string | null; version: number; actions: ItemAction[];
  decision?: DecisionView | null;
}
export interface Reply {
  id: string; post_id: string; body: string | null; status: ContentStatus; author: Author; is_accepted: boolean;
  created_at: string; published_at: string | null; version: number; actions: ItemAction[];
}
export interface CommunityLabel { slug: string; name_bn: string | null; name_en: string | null }
export interface Invitation {
  id: string; community: CommunityLabel & { description_bn: string | null; description_en: string | null }; invited_by: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED'; created_at: string; expires_at: string;
  invitee?: { user_id: string; display_name: string };
}
export type JoinStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
export interface JoinRequest { id: string; user: { user_id: string; display_name: string }; message: string | null; status: JoinStatus; created_at: string }
export interface MyJoinRequest { id: string; status: JoinStatus; created_at: string; community: CommunityLabel | null }
export interface Member { user_id: string; display_name: string; role: MemberRole; status: MemberStatus | null; muted_until: string | null; joined_at: string; version: number | null }
export interface QueueReport { id: string; reason: string; details: string | null; created_at: string }
export interface QueueItem {
  target_kind: 'POST' | 'REPLY'; id: string; community: CommunityLabel; reason: QueueReason;
  reports: QueueReport[]; content: Post | Reply; version: number;
  /** Exactly the decisions this person may take now; show these buttons and no others. */
  decisions: ContentDecision[];
  flags: string[];
}
export interface ReasonCode { code: string; bn: string; en: string }
export interface QueuePage extends Page<QueueItem> { reason_codes: Record<string, ReasonCode[]> }
export interface MemberDecisionResult { target_kind: 'MEMBERSHIP'; id: string; content: Member; version: number }
export interface MediaIntent { media_id: string; kind: 'image'; upload_url: string; max_bytes: number }
export interface BlockedPerson { user_id: string; display_name: string; created_at: string | null }

export const isPost = (content: Post | Reply): content is Post => 'kind' in content;

/* ---------- reads ---------- */

const query = (params: Record<string, string | number | boolean | null | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== null && value !== undefined && value !== '') search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : '';
};
const get = <T>(path: string, signal?: AbortSignal) => call<T>(`${API}${path}`, { method: 'GET', signal });

export const listCommunities = (p: { kind?: CommunityKind | null; mine?: boolean; q?: string; destination_id?: string; after?: string | null; limit?: number }, signal?: AbortSignal) =>
  get<Page<CommunitySummary>>(`/communities${query({ ...p, mine: p.mine ? true : undefined })}`, signal);
export const getCommunity = (slug: string, signal?: AbortSignal) => get<CommunityDetail>(`/communities/${id(slug)}`, signal);
export const listPosts = (slug: string, p: { kind?: PostKind | null; after?: string | null; limit?: number }, signal?: AbortSignal) =>
  get<Page<Post>>(`/communities/${id(slug)}/posts${query(p)}`, signal);
export const listMyPosts = (slug: string, after: string | null, signal?: AbortSignal, limit?: number) => get<Page<Post>>(`/communities/${id(slug)}/my-posts${query({ after, limit })}`, signal);
export const getPost = (postId: string, signal?: AbortSignal) => get<Post>(`/community-posts/${id(postId)}`, signal);
export const listReplies = (postId: string, after: string | null, signal?: AbortSignal) => get<Page<Reply>>(`/community-posts/${id(postId)}/replies${query({ after, limit: 50 })}`, signal);
export const getPhoto = (postId: string, mediaId: string, signal?: AbortSignal) => get<{ url: string; expires_at: string }>(`/community-posts/${id(postId)}/media/${id(mediaId)}`, signal);
export const listBlocks = (signal?: AbortSignal) => get<{ items: BlockedPerson[] }>('/community-blocks', signal);
export const listMyInvitations = (after: string | null, signal?: AbortSignal) => get<Page<Invitation>>(`/community-invitations${query({ after })}`, signal);
export const listMyJoinRequests = (signal?: AbortSignal) => get<{ items: MyJoinRequest[] }>('/community-join-requests/mine', signal);
export const listMembers = (slug: string, after: string | null, signal?: AbortSignal) => get<Page<Member>>(`/communities/${id(slug)}/members${query({ after })}`, signal);
export const getQueue = (slug: string, reason: QueueReason | null, after: string | null, signal?: AbortSignal) =>
  get<QueuePage>(`/communities/${id(slug)}/moderation/queue${query({ reason, after })}`, signal);
export const listCommunityInvitations = (slug: string, after: string | null, signal?: AbortSignal) => get<Page<Invitation>>(`/communities/${id(slug)}/invitations${query({ after })}`, signal);
export const listJoinRequests = (slug: string, after: string | null, signal?: AbortSignal) => get<Page<JoinRequest>>(`/communities/${id(slug)}/join-requests${query({ status: 'PENDING', after })}`, signal);

/* ---------- writes ---------- */

const write = <T>(path: string, body: unknown, key: string | undefined, method: 'POST' | 'PUT' | 'PATCH' = 'POST') =>
  call<T>(`${API}${path}`, { method, body: body ?? {}, session: true, idempotencyKey: key });

export interface CommunityInput { name_bn?: string | null; name_en?: string | null; description_bn?: string | null; description_en?: string | null; destination_id?: string | null }
export const createCommunity = (body: CommunityInput, key?: string) => write<CommunityDetail>('/communities', body, key);
export const joinCommunity = (slug: string, key?: string) => write<CommunityDetail>(`/communities/${id(slug)}/membership`, {}, key);
export const leaveCommunity = (slug: string, key?: string) => write<{ left: boolean }>(`/communities/${id(slug)}/membership/leave`, {}, key);

export interface PostInput {
  kind: PostKind; title: string; body: string; language: ContentLanguage;
  report_subject: ReportSubject | null; observed_on: string | null; with_images: boolean; client_id: string;
}
export const createPost = (slug: string, body: PostInput, key?: string) => write<Post>(`/communities/${id(slug)}/posts`, body, key);
export interface PostEditInput { expected_version: number; title?: string; body?: string; language?: ContentLanguage; report_subject?: ReportSubject | null; observed_on?: string | null }
export const editPendingPost = (postId: string, body: PostEditInput, key?: string) => write<Post>(`/community-posts/${id(postId)}/pending`, body, key, 'PATCH');
export const withdrawPost = (postId: string, expectedVersion: number, key?: string) => write<Post>(`/community-posts/${id(postId)}/withdraw`, { expected_version: expectedVersion }, key);
export const setAcceptedReply = (postId: string, replyId: string | null, expectedVersion: number, key?: string) =>
  write<Post>(`/community-posts/${id(postId)}/accepted-reply`, { reply_id: replyId, expected_version: expectedVersion }, key, 'PUT');
export const createReply = (postId: string, body: { body: string; client_id: string }, key?: string) => write<Reply>(`/community-posts/${id(postId)}/replies`, body, key);
export const withdrawReply = (replyId: string, expectedVersion: number, key?: string) => write<Reply>(`/community-replies/${id(replyId)}/withdraw`, { expected_version: expectedVersion }, key);

export const createPhotoIntent = (postId: string, body: { content_type: string; size_bytes: number; alt_text: string; caption?: string | null; ownership_declared: true }, key?: string) =>
  write<MediaIntent>(`/community-posts/${id(postId)}/media-intents`, body, key);
export const completePhoto = (postId: string, mediaId: string, key?: string) => write<{ id: string; state: string }>(`/community-posts/${id(postId)}/media/${id(mediaId)}/complete`, {}, key);
export const removePhoto = (postId: string, mediaId: string, key?: string) => write<void>(`/community-posts/${id(postId)}/media/${id(mediaId)}/remove`, {}, key);

export const reportContent = (body: { target_kind: 'POST' | 'REPLY'; target_id: string; reason: string; details?: string | null }, key?: string) =>
  write<{ id: string; status: string }>('/community-reports', body, key);
export const blockPerson = (userId: string, key?: string) => write<{ blocked: boolean }>('/community-blocks', { user_id: userId }, key);
export const unblockPerson = (userId: string, key?: string) => write<{ blocked: boolean }>(`/community-blocks/${id(userId)}/remove`, {}, key);

export const acceptInvitation = (invitationId: string, key?: string) => write<CommunityDetail>(`/community-invitations/${id(invitationId)}/accept`, {}, key);
export const declineInvitation = (invitationId: string, key?: string) => write<Invitation>(`/community-invitations/${id(invitationId)}/decline`, {}, key);
export const revokeInvitation = (invitationId: string, key?: string) => write<Invitation>(`/community-invitations/${id(invitationId)}/revoke`, {}, key);
export const invite = (slug: string, userId: string, key?: string) => write<Invitation>(`/communities/${id(slug)}/invitations`, { invitee_user_id: userId }, key);

/** The token goes in the body only (CF 3.8): never in a path, a query or a log. */
/** What a working share link opens (#210). The token goes in the body, never in an address. */
export interface SharePreview {
  name_bn: string | null; name_en: string | null; description_bn: string | null; description_en: string | null;
  destination: { name_bn: string; name_en: string } | null; member_count: number;
  owner: { display_name: string; verified_member: boolean }; my_status: 'MEMBER' | 'PENDING' | null;
}
export const previewShareLink = (slug: string, shareToken: string) => write<SharePreview>(`/communities/${id(slug)}/share-link/preview`, { share_token: shareToken }, undefined);
export const requestToJoin = (slug: string, shareToken: string, message: string | null, key?: string) =>
  write<{ id: string; status: JoinStatus }>(`/communities/${id(slug)}/join-requests`, { share_token: shareToken, message: message || null }, key);
export const withdrawJoinRequest = (requestId: string, key?: string) => write<{ id: string; status: JoinStatus }>(`/community-join-requests/${id(requestId)}/withdraw`, {}, key);
export const decideJoinRequest = (requestId: string, body: { decision: 'APPROVE_JOIN' | 'REJECT_JOIN'; reason_code: string; note?: string | null }, key?: string) =>
  write<JoinRequest>(`/community-join-requests/${id(requestId)}/decisions`, body, key);

export interface DecisionInput {
  decision: ContentDecision | MemberDecision; reason_code: string; note?: string | null; expected_version: number;
  muted_until?: string | null; report_id?: string | null;
}
export const decide = (slug: string, targetKind: 'POST' | 'REPLY' | 'MEMBERSHIP', targetId: string, body: DecisionInput, key?: string) =>
  write<QueueItem | MemberDecisionResult>(`/communities/${id(slug)}/moderation/${targetKind}/${id(targetId)}/decisions`, body, key);

export const setModerators = (slug: string, userIds: string[], expectedVersion: number, key?: string) =>
  write<CommunityDetail>(`/communities/${id(slug)}/moderators`, { moderator_user_ids: userIds, expected_version: expectedVersion }, key, 'PUT');
export const transferOwnership = (slug: string, userId: string, expectedVersion: number, key?: string) =>
  write<CommunityDetail>(`/communities/${id(slug)}/owner-transfer`, { new_owner_user_id: userId, expected_version: expectedVersion }, key);
export const archiveCommunity = (slug: string, expectedVersion: number, reasonCode: string, key?: string) =>
  write<CommunityDetail>(`/communities/${id(slug)}/archive`, { expected_version: expectedVersion, reason_code: reasonCode }, key);
/** Shown once. Not replayed by the server, so a lost answer means making a new link. */
export const rotateShareLink = (slug: string) => write<{ share_token: string; rotated_at: string }>(`/communities/${id(slug)}/share-link`, {}, undefined);

/* ---------- deleting an account (API.md 5.27) ---------- */

export interface DeletionBlocker { code: 'STAFF_ROLE' | 'TOUR_CREATOR' | 'ONGOING_TOUR'; tours: { public_id: string; title: string }[] }
export const getDeletionStatus = (signal?: AbortSignal) => get<{ can_delete: boolean; blockers: DeletionBlocker[] }>('/me/deletion', signal);
/** Re-enters the password. The server rotates the CSRF token here, so the answer's token replaces the cached one (#136). */
export async function confirmPassword(password: string): Promise<{ status?: string }> {
  const answer = await call<{ status?: string; csrf_token?: string }>('/api/v1/auth/reauth', { body: { password }, session: true });
  rememberCsrfToken(answer?.csrf_token);
  return answer;
}
export const deleteMyAccount = () => write<{ status: 'deleted' }>('/me/deletion', { confirmation: 'DELETE' }, undefined);
