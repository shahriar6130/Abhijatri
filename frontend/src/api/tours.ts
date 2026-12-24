/** Typed client for Verified Members' Tours and TourMates workspace. */
import { call } from './auth';
import type { TourChange } from '../features/tours/changes';
import type { ItineraryItem, ItineraryItemInput } from '../features/tours/itinerary';
import { newIdempotencyKey } from './client';
import { stableStringify } from './idempotency';

export interface TourAccess { access: boolean; reason: string | null; restricted?: boolean; features?: string[] }
export interface MatchScore { score: number | null; factors_used: number; factors_total: number; reasons: { part: string; bn: string; en: string }[] }
export interface TourCard {
  public_id: string; title: string; lifecycle: string; recruitment: string; is_at_risk: boolean; suspended: boolean;
  labels: string[]; policy: string; destinations: { id: string; name_bn: string; name_en: string }[];
  start_date: string; end_date: string; recruit_deadline: string;
  members: { approved: number; minimum: number; maximum: number };
  budget: { min: number | null; max: number | null; basis?: string | null }; style: string | null; pace: string | null;
  activities: string[]; departure_city: string | null; match?: MatchScore;
}
export interface TourAdvisory { destination_id: string; severity: 'INFO' | 'CAUTION' | 'WARNING' | 'CRITICAL'; title_bn: string; title_en: string; valid_until: string }
export interface TourMemberView { member_id: string | null; name: string; first_name: string; role: string; state: string; verified: boolean; seats: number; is_you: boolean }
/** Who is asking to join (#222). A field is null when the privacy rules keep it from this organiser. */
export interface JoinRequestView {
  id: string; first_name: string; verified: boolean; age_band: string | null; gender: string | null; home_division: string | null;
  shared_communities: { slug: string; name_bn: string | null; name_en: string | null }[];
  answer: string | null; message: string | null; seats: number; companions: { first_name: string; age_band: string; relationship: string }[];
  completed_tours: number; created_at: string; match: MatchScore; can_be_approved: boolean; problem: string | null; public_id?: string; title?: string;
}
export interface TourWorkspace extends TourCard {
  open_to_you: boolean; description: string | null; rules: string[]; custom_rules: string[]; join_question: string | null;
  transport: string | null; budget_includes: string[]; meeting_area: string | null; members_list: TourMemberView[];
  is_member: boolean; your_role: string | null; your_member_id: string; your_state: string; your_request: { id: string; state: string } | null;
  can_request: boolean; request_blocker: string | null; version: number; code: string | null; private_link: string | null;
  confirmed_at: string | null; modules: Record<'overview' | 'tourmates' | 'itinerary' | 'discussion' | 'budget' | 'safety', boolean>;
  permissions: string[]; pending_requests?: JoinRequestView[]; pending_invitations?: { id: string; name: string; expires_at: string }[];
  /** Until when members may leave without a mark after a key change (spec 7.6); null when no window is open. */
  /** Published advisories for the tour's destinations that are in effect today (#221). */
  advisories?: TourAdvisory[];
  change_window_until?: string | null; changes?: TourChange[]; pinned?: { seq: number; body: string | null; pinned_at: string | null }[];
}
/** `GET /tours/{id}/summary` or `/tours/by-code/{code}` for someone who may not join: title and dates only (spec 6.3, #219). */
export interface ClosedTourSummary { public_id: string; title: string; start_date: string; end_date: string; open_to_you: false }
/** Details only members get: the summary for anyone else leaves them out (#218). */
export type MembersOnlyField = 'your_member_id' | 'your_state' | 'version' | 'code' | 'private_link' | 'confirmed_at' | 'modules' | 'permissions';
/** The same answers for someone who may ask to join, or is a member: the request screen (spec 8.1). */
export type OpenTourSummary = Omit<TourWorkspace, MembersOnlyField> & Partial<Pick<TourWorkspace, MembersOnlyField>> & { open_to_you: true };
export type TourSummary = ClosedTourSummary | OpenTourSummary;
export interface TourDashboard {
  alerts: { kind: string; public_id: string; title: string; count?: number }[]; my_tours: TourCard[]; drafts: TourCard[];
  requests: { sent: SentRequest[]; to_review: JoinRequestView[] };
  invitations: TourInvitation[]; suggested: TourCard[]; preferences_completion: number; discoverable: boolean;
}
/** A join request you sent; `decline_reason` is the organisers' reason in both languages once declined. */
export interface SentRequest { id: string; state: string; public_id: string; title: string; created_at: string; decline_reason?: { bn: string; en: string } | null }
export interface TourInvitation { id: string; expires_at: string; from: string; tour: TourCard }
export interface ChatMessage { seq: number; id: string; client_msg_id: string | null; kind: string; sender: string | null; is_you: boolean; body: string | null; /** Set only on the automatic lines (#235). */ body_bn?: string | null; status: string; edited: boolean; pinned: boolean; collapsed: boolean; seen_by: number; created_at: string }
export interface ChatView { items: ChatMessage[]; last_seq: number; writable: boolean; muted: boolean; last_read_seq: number }
export interface ItineraryView { days: number; start_date: string; can_edit: boolean; items: ItineraryItem[]; suggestions: { id: string; by: string; proposal: Record<string, string | null>; created_at: string }[] }
export interface SafetyView {
  lifecycle: string; mine: { contact: { name: string; relationship: string; phone: string } | null; medical_notes: string | null; required_by: string };
  members: { member_id: string; name: string; role: string; has_contact: boolean }[]; reveal_open: boolean;
  meeting_points: { id: string; title: string; meet_at: string | null; map_url: string | null; notes: string | null }[];
  checkins: { id: string; message: string; created_at: string; you_answered: boolean; answered: number; total: number; not_answered: string[] }[];
  sos: { contacts: { name_bn: string; name_en: string; phone: string; kind: string }[]; active: boolean }; can_manage: boolean;
}

const query = (path: string, values: Record<string, string | number | null | undefined>) => {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => { if (value !== null && value !== undefined && value !== '') params.set(key, String(value)); });
  return `${path}${params.size ? `?${params}` : ''}`;
};
/**
 * One key per action until it succeeds (Tourmate-Frontend 5.1, FE-02). A retry, a double tap or a second
 * click after a lost answer sends the same path and body, so it reuses the key and the server replays its
 * stored answer instead of acting twice. Only 2xx answers are stored, so keeping the key after an error is
 * safe: the retry simply runs again. After success the key is dropped and a deliberate repeat gets a new one.
 */
const pendingKeys = new Map<string, string>();
const PENDING_LIMIT = 50;
const keyFor = (action: string): string => {
  let key = pendingKeys.get(action);
  if (!key) {
    if (pendingKeys.size >= PENDING_LIMIT) pendingKeys.delete(pendingKeys.keys().next().value as string);
    key = newIdempotencyKey();
    pendingKeys.set(action, key);
  }
  return key;
};
const write = async <T>(path: string, body: unknown = {}, method: 'POST' | 'PUT' = 'POST') => {
  const action = stableStringify({ method, path, body });
  const idempotencyKey = keyFor(action);
  const answer = await call<T>(path, { method, body, session: true, idempotencyKey });
  if (pendingKeys.get(action) === idempotencyKey) pendingKeys.delete(action);
  return answer;
};

/*
 * Request bodies (FE-10). Each interface mirrors a backend schema in app/tours/schemas.py field for field;
 * api/requestBodies.test.ts compares the names, so a renamed or new server field fails the tests.
 */
/** `TourFields`: the wizard and `PATCH /tours/{id}`. Every field is optional; a PATCH sends only what changed. */
export interface TourFieldsInput {
  title?: string; description?: string; destinations?: string[]; start_date?: string; end_date?: string; recruit_deadline?: string | null;
  min_members?: number; max_members?: number; policy?: string; join_question?: string | null; rules?: string[]; custom_rules?: string[];
  budget_min_bdt?: number | null; budget_max_bdt?: number | null; budget_basis?: 'PER_PERSON_PER_DAY' | 'PER_PERSON_TRIP' | 'GROUP_TRIP' | null; budget_includes?: string[];
  style?: string | null; pace?: string | null; transport?: string | null; activities?: string[]; departure_city?: string | null; meeting_area?: string | null; itinerary_outline?: string | null;
}
/** `CompanionIn`: a child on a family tour. */
export interface CompanionInput { first_name: string; age_band: string | null; relationship: string }
/** `JoinRequestIn`. */
export interface JoinRequestInput { answer?: string | null; message?: string | null; accept_rules?: boolean; companions?: CompanionInput[] | null; code?: string | null }
/** `DateRangeIn`. */
export interface DateRangeInput { from: string; to: string }
/** `PreferencesIn`. */
export interface TravelPreferencesInput {
  date_ranges?: DateRangeInput[] | null; flexible_dates?: boolean; budget_min_bdt?: number | null; budget_max_bdt?: number | null; destinations?: string[] | null; regions?: string[] | null;
  style?: string | null; pace?: string | null; activities?: string[] | null; languages?: string[] | null; smoking?: string | null; must_no_smoking?: boolean;
}
/**
 * The saved preferences as a PUT body. The PUT replaces every field, so the form sends back what it loaded with its
 * own edits on top; this copies exactly the `PreferencesIn` fields and nothing else.
 */
export const preferencesInput = (saved: TravelPreferencesInput): TravelPreferencesInput => ({
  date_ranges: saved.date_ranges ?? [], flexible_dates: !!saved.flexible_dates, budget_min_bdt: saved.budget_min_bdt ?? null, budget_max_bdt: saved.budget_max_bdt ?? null,
  destinations: saved.destinations ?? [], regions: saved.regions ?? [], style: saved.style ?? null, pace: saved.pace ?? null, activities: saved.activities ?? [],
  languages: saved.languages ?? [], smoking: saved.smoking ?? null, must_no_smoking: !!saved.must_no_smoking,
});
/** `GET /me/travel-preferences`: the saved fields plus discovery settings and the completion score. */
export interface TravelPreferencesView extends Required<TravelPreferencesInput> { discoverable: boolean; audience: string; completion: number; divisions: string[] }
/** `ContactIn` and `SafetyIn`. */
export interface ContactInput { name: string; relationship: string; phone: string }
export interface SafetyInput { contact?: ContactInput | null; medical_notes?: string | null }

export const getTourAccess = () => call<TourAccess>('/api/v1/tours/access', { method: 'GET' });
export const getTourDashboard = () => call<TourDashboard>('/api/v1/me/tours', { method: 'GET' });
export const findTours = (filters: Record<string, string>) => call<{ items: TourCard[]; total: number; next_offset: number | null; preferences_completion: number }>(query('/api/v1/tours/search', filters), { method: 'GET' });
export const findPeople = (filters: Record<string, string>) => call<{ items: { user_id: string; first_name: string; age_band: string; division: string; languages: string[]; style: string | null; pace: string | null; destinations: string[]; completed_tours: number; match: MatchScore | null }[] }>(query('/api/v1/people/search', filters), { method: 'GET' });
export const getTourByCode = (code: string) => call<TourSummary>(`/api/v1/tours/by-code/${encodeURIComponent(code)}`, { method: 'GET' });
export const getTourSummary = (id: string) => call<TourSummary>(`/api/v1/tours/${encodeURIComponent(id)}/summary`, { method: 'GET' });
export const getTourWorkspace = (id: string) => call<TourWorkspace>(`/api/v1/tours/${encodeURIComponent(id)}`, { method: 'GET' });
export const createTour = (body: TourFieldsInput) => write<TourWorkspace>('/api/v1/tours', body);
export const editTour = (id: string, version: number, body: TourFieldsInput) => call<TourWorkspace>(`/api/v1/tours/${id}`, { method: 'PATCH', body, session: true, headers: { 'If-Match': String(version) } });
export const publishTour = (id: string, acceptRules: boolean) => write<TourWorkspace>(`/api/v1/tours/${id}/publish`, { accept_rules: acceptRules });
export const requestToJoin = (id: string, body: JoinRequestInput) => write<{ id: string; state: string }>(`/api/v1/tours/${id}/requests`, body);
export const withdrawJoinRequest = (id: string) => call(`/api/v1/me/requests/${id}`, { method: 'DELETE', session: true });
export const approveJoinRequest = (tour: string, request: string) => write(`/api/v1/tours/${tour}/requests/${request}/approve`);
export const declineJoinRequest = (tour: string, request: string, reason_code = 'OTHER') => write(`/api/v1/tours/${tour}/requests/${request}/decline`, { reason_code });
export const leaveTour = (id: string, safe_checkout = false) => write(`/api/v1/tours/${id}/leave`, { safe_checkout });
export const setMemberRole = (tour: string, member: string, role: string) => write(`/api/v1/tours/${tour}/members/${member}/role`, { role });
export const removeTourMember = (tour: string, member: string, reason_code: string) => write(`/api/v1/tours/${tour}/members/${member}/remove`, { reason_code });
export const setRecruitment = (id: string, state: 'OPEN' | 'PAUSED' | 'CLOSED') => write<TourCard>(`/api/v1/tours/${id}/recruitment`, { state });
export const lowerMinimum = (id: string, min_members: number) => write<TourCard>(`/api/v1/tours/${id}/minimum`, { min_members });
export const transferOwnership = (id: string, member_id: string) => write<TourCard>(`/api/v1/tours/${id}/ownership`, { member_id });
export const regenerateTourCode = (id: string) => write<{ code: string; version: number }>(`/api/v1/tours/${id}/code/regenerate`);
export const cancelTour = (id: string, reason: string) => write(`/api/v1/tours/${id}/cancel`, { reason: reason.trim() || null });

export const getTravelPreferences = () => call<TravelPreferencesView>('/api/v1/me/travel-preferences', { method: 'GET' });
export const saveTravelPreferences = (body: TravelPreferencesInput) => call<TravelPreferencesView>('/api/v1/me/travel-preferences', { method: 'PUT', body, session: true });
export const saveDiscovery = (discoverable: boolean, audience: string) => call('/api/v1/me/discovery', { method: 'PUT', body: { discoverable, audience }, session: true });
export const invitePerson = (tour: string, invitee_id: string) => write(`/api/v1/tours/${tour}/invitations`, { invitee_id });
export const getMyInvitations = () => call<{ items: TourInvitation[] }>('/api/v1/me/invitations', { method: 'GET' });
export const acceptInvitation = (id: string) => write(`/api/v1/me/invitations/${id}/accept`);
export const declineInvitation = (id: string, dont_invite_again = false) => write(`/api/v1/me/invitations/${id}/decline`, { dont_invite_again });

/** People you blocked (one platform-wide list). Blocking hides you from each other in people search and stops either joining a tour with the other. */
export interface BlockedPerson { user_id: string; first_name: string }
export const getBlocks = () => call<{ items: BlockedPerson[] }>('/api/v1/me/blocks', { method: 'GET' });
export const blockPerson = (userId: string) => write<{ blocked: boolean }>(`/api/v1/me/blocks/${encodeURIComponent(userId)}`);
export const unblockPerson = (userId: string) => call<{ blocked: boolean }>(`/api/v1/me/blocks/${encodeURIComponent(userId)}`, { method: 'DELETE', session: true });

export const getItinerary = (id: string) => call<ItineraryView>(`/api/v1/tours/${id}/itinerary`, { method: 'GET' });
export const saveItinerary = (id: string, items: ItineraryItemInput[]) => write<ItineraryView>(`/api/v1/tours/${id}/itinerary`, { items }, 'PUT');
export const suggestItineraryItem = (id: string, item: ItineraryItemInput) => write<ItineraryView>(`/api/v1/tours/${id}/itinerary/suggestions`, item);
export const decideSuggestion = (id: string, suggestionId: string, accept: boolean) => write<ItineraryView>(`/api/v1/tours/${id}/itinerary/suggestions/${suggestionId}`, { accept });
// The Budget tab moved to the Cost Splitter: see api/ledgers.ts (getTourLedger).
export const getSafety = (id: string) => call<SafetyView>(`/api/v1/tours/${id}/safety`, { method: 'GET' });
export const saveSafety = (id: string, body: SafetyInput) => call<SafetyView>(`/api/v1/tours/${id}/safety/me`, { method: 'PUT', body, session: true });
export interface MeetingPointInput { title: string; meet_at: string | null; map_url: string | null; notes: string | null }
export const addMeetingPoint = (id: string, body: MeetingPointInput) => write<SafetyView>(`/api/v1/tours/${id}/safety/meeting-points`, body);
export const deleteMeetingPoint = (id: string, pointId: string) => call<SafetyView>(`/api/v1/tours/${id}/safety/meeting-points/${encodeURIComponent(pointId)}`, { method: 'DELETE', session: true });
export const requestCheckin = (id: string, message: string) => write<SafetyView>(`/api/v1/tours/${id}/checkins`, { message });
export const answerCheckin = (tour: string, id: string) => write<SafetyView>(`/api/v1/tours/${tour}/checkins/${id}/answer`);
export const raiseSos = (id: string, message: string) => write<SafetyView>(`/api/v1/tours/${id}/sos`, { message });
export const getMessages = (id: string, after = 0) => call<ChatView>(`/api/v1/tours/${id}/messages?after_seq=${after}`, { method: 'GET' });
export const postMessage = (id: string, body: string, client_msg_id: string = crypto.randomUUID()) => write<{ seq: number; duplicate: boolean; message: ChatMessage }>(`/api/v1/tours/${id}/messages`, { body, client_msg_id });
export const markMessagesRead = (id: string, seq: number) => write(`/api/v1/tours/${id}/messages/read`, { seq });
export const reportTour = (id: string, reason_code: string, details: string) => write(`/api/v1/tours/${id}/reports`, { subject_kind: 'TOUR', reason_code, details: details.trim() || null });
