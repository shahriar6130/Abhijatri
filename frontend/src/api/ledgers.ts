/**
 * Cost Splitter ledgers (Docs/api/API.md 5.25; Features/Cost-Splitter-System-Design.md 12).
 *
 * Every write takes the caller's `idempotencyKey`: one user action keeps one key across its retries, so
 * a retry after a lost response gets the stored answer instead of adding a second expense (fixes B2).
 * Creates also carry a permanent `client_id`, which recovers the same row after the 72-hour key window.
 * Amounts go out as decimal strings, never JSON numbers with a fraction.
 */

import type { ManualPlan } from '../features/ledgers/budget';
import { call } from './auth';

const BASE = '/api/v1/ledgers';
const id = encodeURIComponent;
type Bilingual = { bn: string; en: string };
export interface Money { amount: string; currency: 'BDT' }

export type LedgerRole = 'OWNER' | 'ORGANISER' | 'PARTICIPANT' | 'FORMER';
export type SettlementState = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'VOIDED';
export type CorrectionState = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED' | 'SUPERSEDED';

export interface LedgerHeader {
  id: string; kind: 'STANDALONE' | 'TOUR'; title: string; state: 'OPEN' | 'CLOSED' | 'ARCHIVED';
  start_date: string | null; end_date: string | null; currency: 'BDT'; seq: number; version: number;
  tour_public_id: string | null; owner_participant_id: string | null; closed_at: string | null; created_at: string | null; updated_at: string | null;
}
export interface ParticipantView {
  id: string; label: string; kind: 'MEMBER' | 'PLACEHOLDER' | 'COMPANION'; role: LedgerRole; active: boolean; former: boolean;
  account_deleted: boolean; position: number; include_in_new: boolean; default_weight: number;
  responsible_participant_id: string | null; is_you: boolean;
  paid_paisa: number; share_paisa: number; confirmed_sent_paisa: number; confirmed_received_paisa: number;
  confirmed_balance_paisa: number; confirmed_balance: Money; pending_incoming_paisa: number; pending_outgoing_paisa: number;
  own_share_paisa?: number;
}
export interface TransferView { from: string; to: string; from_name: string; to_name: string; amount_paisa: number; amount: Money; waiting_paisa: number }
export interface SettlementView {
  id: string; client_id: string | null; state: SettlementState; from: string; to: string; from_name: string; to_name: string;
  amount_paisa: number; amount: Money; method_label: string | null; note: string | null; paid_on: string | null;
  recorded_by: string; confirmed_by: string | null; confirmed_at: string | null; void_requested_by: string | null;
  version: number; created_at: string; to_you: boolean; from_you?: boolean;
  history?: { action: string; actor_name: string | null; reason: string | null; migrated: boolean; at: string }[];
}
export interface PlanSummary { source: string | null; basis: string | null; min?: string; max?: string; party_size?: number | null; low?: string | null; expected_total?: string | null; high?: string | null }
export interface LedgerSummary {
  ledger: LedgerHeader;
  you: { participant_id: string; role: LedgerRole; kind: string; confirmed_balance_paisa: number; pending_outgoing_paisa: number; pending_incoming_paisa: number; share_paisa: number; paid_paisa: number };
  participants: ParticipantView[]; transfers: TransferView[]; transfers_optimal: boolean;
  pending_settlements: SettlementView[]; open_corrections: number;
  totals: { spent_paisa: number; spent: Money; expense_count: number; flagged: number; next_rotation?: number };
  plan: PlanSummary | null; permissions: string[]; notice: Bilingual;
}
export interface LedgerListItem {
  id: string; kind: 'STANDALONE' | 'TOUR'; title: string; state: string; tour_public_id: string | null; role: LedgerRole;
  my_confirmed_balance_paisa: number; my_pending_incoming_paisa: number; my_pending_outgoing_paisa: number;
  total_paisa: number; needs_my_confirmation: number; participant_count: number; start_date: string | null; end_date: string | null; updated_at: string | null; seq: number;
}
export interface ExpenseView {
  id: string; client_id: string | null; version: number; description: string; category: string; category_label: Bilingual;
  amount: Money; amount_paisa: number; incurred_on: string | null; note: string | null;
  payers: { participant_id: string; name: string; amount_paisa: number }[];
  split: { method: 'EQUAL' | 'EXACT' | 'PERCENT' | 'SHARES'; extra_paisa_to: string[]; rotation?: number; shares: { participant_id: string; name: string; share_paisa: number; input: string | null }[] };
  author_participant_id: string; author_name: string; author_is_you: boolean; flag_state: string | null; deleted: boolean;
  deleted_at: string | null; has_receipt: boolean;
  original: { amount_minor: number; currency: string; exponent: number; rate: string; source: string; at: string | null } | null;
  created_at: string | null; updated_at: string | null;
}
export interface RevisionView { version: number; action: string; actor: string | null; actor_name: string | null; correction_id: string | null; migrated: boolean; created_at?: string; at?: string; snapshot?: Record<string, unknown> }
export interface CorrectionView {
  id: string; expense_id: string; base_version: number; state: CorrectionState; approval_rule: 'AUTHOR' | 'FALLBACK';
  requested_by: string; requested_by_name: string; justification: string; changes: Record<string, unknown>;
  preview: { changed_balances: ChangedBalance[] };
  approvals: { participant_id: string; name: string; decision: string; reason: string | null; decided_at: string | null }[];
  approvers_needed: { participant_id: string; name: string }[]; you_can_answer: boolean; you_can_withdraw: boolean;
  expires_at: string; decided_at: string | null; created_at: string; version: number;
}
export interface LedgerBrief { seq: number; version: number; my_confirmed_balance_paisa: number; my_pending_outgoing_paisa: number; my_pending_incoming_paisa: number; total_paisa: number }
export interface ChangedBalance { participant_id: string; before_paisa: number; after_paisa: number }

export interface Comparison {
  plan: Record<string, unknown> | null;
  normalised: { group_total: { low: string; high: string } | null; per_person_trip: { low: string; high: string } | null; per_person_day: { low: string; high: string } | null } | null;
  actual: Record<string, string>; remaining: Record<string, string> | null; status: 'below_range' | 'within_range' | 'above_range' | null;
  by_category: { group: string; label: Bilingual; planned: { low: string; expected: string; high: string }; actual: string; status: string }[] | null;
  warnings: string[];
}
export interface ChangesFeed {
  seq: number; full_resync: boolean; expenses: ExpenseView[]; settlements: SettlementView[]; corrections: CorrectionView[];
  participants: ParticipantView[]; ledger: LedgerHeader | null;
}

const q = (values: Record<string, string | number | boolean | null | undefined>) => {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => { if (value !== null && value !== undefined && value !== '') params.set(key, String(value)); });
  return params.size ? `?${params}` : '';
};
const write = <T>(path: string, body: unknown, idempotencyKey?: string, method: 'POST' | 'PATCH' | 'PUT' = 'POST') =>
  call<T>(path, { method, body, session: true, idempotencyKey, timeoutMs: 30_000 });

// ---------------------------------------------------------------- ledgers
export const listLedgers = (state?: string, after?: string | null) =>
  call<{ items: LedgerListItem[]; next: string | null; open_count: number; open_limit: number }>(`${BASE}${q({ state, after })}`, { method: 'GET' });
export const getLedger = (ledgerId: string) => call<LedgerSummary>(`${BASE}/${id(ledgerId)}`, { method: 'GET' });
export const createLedger = (body: { client_id: string; title: string; start_date?: string | null; end_date?: string | null; placeholders?: { label: string }[]; plan?: ManualPlan | null }, key: string) =>
  write<LedgerSummary>(BASE, body, key);
export const patchLedger = (ledgerId: string, body: Record<string, unknown>) => write<LedgerSummary>(`${BASE}/${id(ledgerId)}`, body, undefined, 'PATCH');
export const closeLedger = (ledgerId: string, confirm_unsettled: boolean) => write<LedgerSummary>(`${BASE}/${id(ledgerId)}/close`, { confirm_unsettled });
export const reopenLedger = (ledgerId: string) => write<LedgerSummary>(`${BASE}/${id(ledgerId)}/reopen`, {});
export const getActivity = (ledgerId: string, before_seq?: number) =>
  call<{ items: { seq: number; kind: string; actor_name: string | null; subject_id: string | null; at: string }[] }>(`${BASE}/${id(ledgerId)}/activity${q({ before_seq })}`, { method: 'GET' });

// ---------------------------------------------------------------- participants and invitations
export const addParticipant = (ledgerId: string, body: { kind: 'PLACEHOLDER' | 'COMPANION'; label: string; responsible_participant_id?: string }) =>
  write<{ participant: ParticipantView }>(`${BASE}/${id(ledgerId)}/participants`, body);
export const patchParticipant = (ledgerId: string, participantId: string, body: Record<string, unknown>) =>
  write<{ participant: ParticipantView }>(`${BASE}/${id(ledgerId)}/participants/${id(participantId)}`, body, undefined, 'PATCH');
export const getBalanceBreakdown = (ledgerId: string, participantId: string) =>
  call<{ participant: ParticipantView; equation: { paid_paisa: number; share_paisa: number; sent_paisa: number; received_paisa: number; net_paisa: number }; expenses: { expense_id: string; description: string; incurred_on: string | null; category: string; category_label: Bilingual; method: string; amount_paisa: number; paid_paisa: number; share_paisa: number; got_extra_paisa: boolean }[]; settlements: SettlementView[]; transfers: TransferView[] }>(
    `${BASE}/${id(ledgerId)}/participants/${id(participantId)}/balance`, { method: 'GET' });
export const createInvitation = (ledgerId: string, body: { kind: 'LINK' | 'PERSONAL'; max_uses?: number; expires_in_days?: number; placeholder_participant_id?: string }) =>
  write<{ invitation_id: string; token: string; expires_at: string }>(`${BASE}/${id(ledgerId)}/invitations`, body);
export const listInvitations = (ledgerId: string) =>
  call<{ items: { id: string; kind: 'LINK' | 'PERSONAL'; state: 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'USED_UP'; uses: number; max_uses: number; expires_at: string; placeholder_participant_id: string | null; placeholder_label: string | null; created_at: string }[] }>(`${BASE}/${id(ledgerId)}/invitations`, { method: 'GET' });
export const revokeInvitation = (ledgerId: string, invitationId: string) => write(`${BASE}/${id(ledgerId)}/invitations/${id(invitationId)}`, { revoke: true }, undefined, 'PATCH');
export const previewInvitation = (token: string) =>
  write<{ ledger_title: string; inviter_first_name: string; kind: string; placeholder_label: string | null; ledger_state: string }>('/api/v1/ledger-invitations/preview', { token });
export const acceptInvitation = (token: string, key: string) =>
  write<{ ledger_id: string; participant_id: string; claimed_placeholder: boolean; summary: LedgerSummary }>('/api/v1/ledger-invitations/accept', { token }, key);

// ---------------------------------------------------------------- expenses, flags, corrections
export interface ExpenseBody {
  client_id?: string; description: string; amount: string; currency?: 'BDT'; category: string; incurred_on?: string | null;
  payers?: { participant_id: string; amount: string }[];
  split?: { method: 'EQUAL' | 'EXACT' | 'PERCENT' | 'SHARES'; entries: { participant_id: string; value?: string | null }[] };
  note?: string | null; original?: { amount: string; currency: string; exponent: number; rate: string; source?: string } | null;
}
export const listExpenses = (ledgerId: string, filters: Record<string, string | boolean | undefined> = {}) =>
  call<{ items: ExpenseView[]; next: string | null; seq: number }>(`${BASE}/${id(ledgerId)}/expenses${q(filters)}`, { method: 'GET' });
export const getExpense = (ledgerId: string, expenseId: string) =>
  call<{ expense: ExpenseView; revisions: RevisionView[]; corrections: CorrectionView[]; flags: { seq: number; kind: string; actor_name: string | null; reason: string | null; created_at: string }[]; can_edit: boolean; can_request_correction: boolean }>(`${BASE}/${id(ledgerId)}/expenses/${id(expenseId)}`, { method: 'GET' });
export const addLedgerExpense = (ledgerId: string, body: ExpenseBody, key: string) =>
  write<{ expense: ExpenseView; ledger: LedgerBrief; duplicate_recovered?: boolean }>(`${BASE}/${id(ledgerId)}/expenses`, body, key);
export const editLedgerExpense = (ledgerId: string, expenseId: string, body: Partial<ExpenseBody> & { expected_version: number; delete?: boolean; restore?: boolean }, key: string) =>
  write<{ expense: ExpenseView; ledger: LedgerBrief; changed_balances: ChangedBalance[] }>(`${BASE}/${id(ledgerId)}/expenses/${id(expenseId)}`, body, key, 'PATCH');
export const flagExpense = (ledgerId: string, expenseId: string, action: 'FLAG' | 'RESOLVE', reason: string | null) =>
  write(`${BASE}/${id(ledgerId)}/expenses/${id(expenseId)}/flag`, { action, reason });
export const requestCorrection = (ledgerId: string, expenseId: string, body: { base_version: number; justification: string; changes: Partial<ExpenseBody> }, key: string) =>
  write<{ correction: CorrectionView }>(`${BASE}/${id(ledgerId)}/expenses/${id(expenseId)}/corrections`, body, key);
export const listCorrections = (ledgerId: string, state?: CorrectionState) =>
  call<{ items: CorrectionView[] }>(`${BASE}/${id(ledgerId)}/corrections${q({ state })}`, { method: 'GET' });
export const answerCorrection = (ledgerId: string, correctionId: string, decision: 'APPROVE' | 'REJECT' | 'WITHDRAW', reason: string | null, key: string) =>
  write<{ correction: CorrectionView; changed_balances: ChangedBalance[] }>(`${BASE}/${id(ledgerId)}/corrections/${id(correctionId)}/answer`, { decision, reason }, key);

// ---------------------------------------------------------------- settlements
export interface SettlementBody {
  client_id?: string; direction?: 'PAID' | 'RECEIVED'; counterparty_id?: string; from_participant_id?: string; to_participant_id?: string;
  amount: string; method_label?: 'BKASH' | 'NAGAD' | 'ROCKET' | 'CASH' | 'BANK' | 'OTHER' | null; paid_on?: string | null; note?: string | null; acknowledge_overpay?: boolean;
}
export const recordSettlement = (ledgerId: string, body: SettlementBody, key: string) =>
  write<{ settlement: SettlementView; ledger: LedgerBrief; warning?: string | null; duplicate_recovered?: boolean }>(`${BASE}/${id(ledgerId)}/settlements`, body, key);
export const answerSettlement = (ledgerId: string, settlementId: string, answer: 'CONFIRM' | 'REJECT' | 'VOID' | 'KEEP', expected_version: number, reason: string | null, key: string) =>
  write<{ settlement: SettlementView; ledger: LedgerBrief }>(`${BASE}/${id(ledgerId)}/settlements/${id(settlementId)}/answer`, { answer, expected_version, reason }, key);
export const listSettlements = (ledgerId: string, state?: SettlementState) =>
  call<{ items: SettlementView[]; seq: number }>(`${BASE}/${id(ledgerId)}/settlements${q({ state })}`, { method: 'GET' });

// ---------------------------------------------------------------- plan, sync, reports
export const savePlan = (ledgerId: string, body: { expected_version?: number; source: 'MANUAL' | 'TOUR_RANGE' | 'TRIP_BRIEF' | 'NONE'; basis?: string; min?: string; max?: string; party_size?: number; brief_id?: string }, key?: string) =>
  write<Comparison>(`${BASE}/${id(ledgerId)}/plan`, body, key, 'PUT');
export const getComparison = (ledgerId: string) => call<Comparison>(`${BASE}/${id(ledgerId)}/plan/comparison`, { method: 'GET' });
export const getChanges = (ledgerId: string, after_seq: number) => call<ChangesFeed>(`${BASE}/${id(ledgerId)}/changes?after_seq=${after_seq}`, { method: 'GET' });
export const exportUrl = (ledgerId: string) => `${BASE}/${id(ledgerId)}/export.csv`;
export const getReport = (ledgerId: string) =>
  call<{ by_category: { category: string; label: Bilingual; amount_paisa: number }[]; by_group: { group: string; label: Bilingual; amount_paisa: number }[]; by_day: { day: string; amount_paisa: number }[]; total_paisa: number }>(`${BASE}/${id(ledgerId)}/report`, { method: 'GET' });
export const sendFeedback = (ledgerId: string, action: 'OFFER' | 'AGREE' | 'DECLINE') => write(`${BASE}/${id(ledgerId)}/feedback`, { action });
export const linkTour = (ledgerId: string, tour_public_id: string, expected_version: number) => write<LedgerSummary>(`${BASE}/${id(ledgerId)}/link-tour`, { tour_public_id, expected_version });
export const getTourLedger = (publicId: string) =>
  call<{ ledger_id: string | null; locked: boolean; summary: LedgerSummary | null }>(`/api/v1/tours/${id(publicId)}/budget`, { method: 'GET' });
