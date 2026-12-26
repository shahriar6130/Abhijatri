/**
 * Cost Splitter offline copies and queue (Features/Cost-Splitter-System-Design.md 15, CS-04).
 *
 * - Device copies (`ledger_cache`) hold only ledgers the signed-in member may see; they are removed at
 *   sign-out and for one ledger when the server answers 404 (access ended, CST-X10).
 * - The queue (`ledger_outbox`) keeps each write with an idempotency key made once and reused on every
 *   retry (B2), and a permanent `client_id` on creates, so a retry never adds a second row (CST-X02, X03).
 * - Sending runs oldest first, one at a time per ledger; a queued edit of a queued create is merged into
 *   the create (CST-X05). Network failures back off 2, 4, 8 … 60 s. A conflict is never resolved
 *   automatically: it waits as NEEDS_ATTENTION with both versions (15.5, CST-X04).
 * - Numbers worked out from queued writes are provisional; a queued settlement confirmation is "will be
 *   sent", never "confirmed" (CST-X06).
 */

import { ApiError, NETWORK_ERROR, TIMEOUT_ERROR } from '../../api/client';
import * as api from '../../api/ledgers';
import type { ExpenseView, LedgerSummary, SettlementView } from '../../api/ledgers';
import { withDb, type LedgerOpKind, type LedgerOutboxRecord, type StoredLedger } from '../../offline/db';
import { minimiseTransfers, positions, split, type SplitMethod } from './engine';
import { parseMoney } from './money';

export type { LedgerOutboxRecord, StoredLedger } from '../../offline/db';

const PERSIST_KEY = 'ledger_storage_persisted';
export const BACKOFF_SECONDS = [2, 4, 8, 16, 32, 60];

const now = () => new Date().toISOString();
let lastQueued = 0;
/** Queue time, strictly increasing within this page, so writes made in one millisecond keep their order. */
const queuedAt = () => {
  lastQueued = Math.max(Date.now(), lastQueued + 1);
  return new Date(lastQueued).toISOString();
};
const uuid = () => crypto.randomUUID();

// ---------------------------------------------------------------- device copies

export async function readLedger(userId: string, ledgerId: string): Promise<StoredLedger | null> {
  const result = await withDb((db) => db.get('ledger_cache', ledgerId));
  if (!result.ok || !result.value || result.value.user_id !== userId) return null;
  return result.value;
}

export async function readLedgers(userId: string): Promise<StoredLedger[]> {
  const result = await withDb((db) => db.getAllFromIndex('ledger_cache', 'by_user', userId));
  return result.ok ? result.value : [];
}

type Row = Record<string, unknown>;
type NamedPart = { participant_id: string; name: string | null };

/**
 * Kept rows with everyone's name as the server shows it now (#312). The change feed only sends rows that changed,
 * and a new name changes no row, so old rows would keep the old name. Someone not in the summary keeps theirs.
 */
function withCurrentNames(rows: Record<string, Row>, summary: LedgerSummary): Record<string, Row> {
  const names = new Map(summary.participants.map((p) => [p.id, p.label]));
  const name = (id: unknown, old: unknown) => names.get(String(id)) ?? old;
  const people = (parts: unknown) => (Array.isArray(parts) ? (parts as NamedPart[]).map((p) => ({ ...p, name: name(p.participant_id, p.name) })) : parts);
  return Object.fromEntries(Object.entries(rows).map(([id, row]) => {
    const next: Row = { ...row };
    if ('payers' in row) next.payers = people(row.payers);
    if (row.split) next.split = { ...(row.split as Row), shares: people((row.split as Row).shares) };
    if ('author_name' in row) next.author_name = name(row.author_participant_id, row.author_name);
    if ('from_name' in row) next.from_name = name(row.from, row.from_name);
    if ('to_name' in row) next.to_name = name(row.to, row.to_name);
    return [id, next];
  }));
}

/** Keep the server's latest answer for one ledger. Lists replace the copy's rows when given. */
export async function keepLedger(
  userId: string,
  summary: LedgerSummary,
  rows: { expenses?: ExpenseView[]; settlements?: SettlementView[]; comparison?: api.Comparison | null; seq?: number } = {},
): Promise<void> {
  const ledgerId = summary.ledger.id;
  const before = await readLedger(userId, ledgerId);
  const record: StoredLedger = {
    ledger_id: ledgerId,
    user_id: userId,
    // The copy's seq moves only with its rows; a summary alone must not make the change feed skip rows.
    seq: rows.seq ?? (rows.expenses ? summary.ledger.seq : (before?.seq ?? 0)),
    summary: summary as unknown as Record<string, unknown>,
    expenses: withCurrentNames(rows.expenses ? Object.fromEntries(rows.expenses.map((e) => [e.id, e as unknown as Row])) : (before?.expenses ?? {}), summary),
    settlements: withCurrentNames(rows.settlements ? Object.fromEntries(rows.settlements.map((s) => [s.id, s as unknown as Row])) : (before?.settlements ?? {}), summary),
    comparison: rows.comparison !== undefined ? (rows.comparison as unknown as Record<string, unknown> | null) : (before?.comparison ?? null),
    synced_at: now(),
  };
  await withDb((db) => db.put('ledger_cache', record));
  await askForPersistence();
}

/** Access ended (404): the device copy goes; unsynced writes stay for export first (CST-X10). */
export async function forgetLedger(ledgerId: string): Promise<void> {
  await withDb((db) => db.delete('ledger_cache', ledgerId));
}

/** Sign-out: every ledger copy and queued write on this device is removed (15.2 rule 1, CST-X07). */
export async function clearLedgerStores(): Promise<void> {
  await withDb(async (db) => {
    await db.clear('ledger_cache');
    await db.clear('ledger_outbox');
  });
}

/** A member signed in: another member's copies and queue on this device are removed. */
export async function claimLedgers(userId: string): Promise<void> {
  await withDb(async (db) => {
    for (const row of await db.getAll('ledger_cache')) if (row.user_id !== userId) await db.delete('ledger_cache', row.ledger_id);
    for (const row of await db.getAll('ledger_outbox')) if (row.user_id !== userId) await db.delete('ledger_outbox', row.op_id);
  });
}

// ---------------------------------------------------------------- persistent storage (15.2 rule 2)

export type PersistState = 'persisted' | 'refused' | 'unsupported' | 'unknown';

export async function askForPersistence(): Promise<PersistState> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storage?.persist) return 'unsupported';
  try {
    const already = storage.persisted ? await storage.persisted() : false;
    const granted = already || (await storage.persist());
    await withDb((db) => db.put('meta', granted, PERSIST_KEY));
    return granted ? 'persisted' : 'refused';
  } catch {
    return 'unknown';
  }
}

/** What screen 12 shows; never overstated (CST-X09). */
export async function persistenceState(): Promise<PersistState> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storage?.persisted) return 'unsupported';
  try {
    return (await storage.persisted()) ? 'persisted' : 'refused';
  } catch {
    return 'unknown';
  }
}

// ---------------------------------------------------------------- the queue

export async function listOps(userId: string, ledgerId?: string): Promise<LedgerOutboxRecord[]> {
  const result = await withDb((db) => (ledgerId ? db.getAllFromIndex('ledger_outbox', 'by_ledger', ledgerId) : db.getAllFromIndex('ledger_outbox', 'by_user', userId)));
  if (!result.ok) return [];
  return result.value.filter((op) => op.user_id === userId).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.op_id.localeCompare(b.op_id));
}

export async function waitingCount(userId: string): Promise<number> {
  return (await listOps(userId)).filter((op) => op.state !== 'SENT').length;
}

export interface QueueInput {
  kind: LedgerOpKind;
  body: Record<string, unknown>;
  target_id?: string | null;
  base_version?: number | null;
  client_id?: string | null;
  /** The key an online attempt already used, so a request that did reach the server is not repeated. */
  idempotency_key?: string;
}

/**
 * Queue one write. A create gets a `client_id` (kept in the body). An edit or delete of a create that is
 * still waiting changes that create instead of queueing a second operation (CST-X05).
 */
export async function queueOp(userId: string, ledgerId: string, input: QueueInput): Promise<LedgerOutboxRecord | null> {
  const ops = await listOps(userId, ledgerId);
  if (input.kind === 'expense.edit' || input.kind === 'expense.delete') {
    const create = ops.find((op) => op.kind === 'expense.create' && op.client_id === input.target_id && op.state === 'WAITING');
    if (create) {
      if (input.kind === 'expense.delete') {
        await withDb((db) => db.delete('ledger_outbox', create.op_id));
        return null;
      }
      const { expected_version: _ignored, ...changes } = input.body;
      void _ignored;
      const merged: LedgerOutboxRecord = { ...create, body: { ...create.body, ...changes } };
      await withDb((db) => db.put('ledger_outbox', merged));
      return merged;
    }
  }
  const creates = input.kind === 'expense.create' || input.kind === 'settlement.create';
  const clientId = creates ? (input.client_id ?? (input.body.client_id as string | undefined) ?? uuid()) : null;
  const record: LedgerOutboxRecord = {
    op_id: uuid(),
    ledger_id: ledgerId,
    user_id: userId,
    kind: input.kind,
    client_id: clientId,
    target_id: input.target_id ?? null,
    base_version: input.base_version ?? null,
    body: creates ? { ...input.body, client_id: clientId } : input.body,
    idempotency_key: input.idempotency_key ?? uuid(),
    state: 'WAITING',
    attempts: 0,
    last_error: null,
    next_attempt_at: null,
    created_at: queuedAt(),
  };
  await withDb((db) => db.put('ledger_outbox', record));
  return record;
}

export async function discardOp(opId: string): Promise<void> {
  await withDb((db) => db.delete('ledger_outbox', opId));
}

/** "Apply mine again" after a conflict: same change against the server's current version, new key. */
export async function resendOp(op: LedgerOutboxRecord, currentVersion?: number): Promise<void> {
  const body = currentVersion !== undefined && 'expected_version' in op.body ? { ...op.body, expected_version: currentVersion } : op.body;
  await withDb((db) => db.put('ledger_outbox', {
    ...op, body, base_version: currentVersion ?? op.base_version, state: 'WAITING', attempts: 0, last_error: null, next_attempt_at: null, idempotency_key: uuid(),
  }));
}

// ---------------------------------------------------------------- sending

export type Sender = (op: LedgerOutboxRecord) => Promise<unknown>;

/** The request for one queued write. A queued edit of a create sent earlier targets its server id. */
export const sendOp: Sender = (op) => {
  const key = op.idempotency_key;
  const body = op.body as never;
  switch (op.kind) {
    case 'expense.create': return api.addLedgerExpense(op.ledger_id, body, key);
    case 'expense.edit':
    case 'expense.delete':
    case 'expense.restore': return api.editLedgerExpense(op.ledger_id, String(op.target_id), body, key);
    case 'expense.flag': return api.flagExpense(op.ledger_id, String(op.target_id), (op.body.action as 'FLAG' | 'RESOLVE') ?? 'FLAG', String(op.body.reason ?? ''));
    case 'settlement.create': return api.recordSettlement(op.ledger_id, body, key);
    case 'settlement.answer': {
      const b = op.body as { answer: 'CONFIRM' | 'REJECT' | 'VOID' | 'KEEP'; expected_version: number; reason?: string | null };
      return api.answerSettlement(op.ledger_id, String(op.target_id), b.answer, b.expected_version, b.reason ?? null, key);
    }
    default: return Promise.reject(new Error(`unknown op ${String(op.kind)}`));
  }
};

const retryable = (error: unknown) =>
  !(error instanceof ApiError) || error.status === 0 || error.code === NETWORK_ERROR || error.code === TIMEOUT_ERROR || error.status >= 500 || error.status === 429 || error.code === 'IDEMPOTENCY_REQUEST_IN_PROGRESS';

export interface FlushResult { sent: number; waiting: number; attention: number; discarded: { op: LedgerOutboxRecord; code: string }[]; accessEnded: boolean }

/**
 * Send this ledger's waiting writes, oldest first, one at a time (15.3). Stops at the first network
 * failure (later writes may depend on it). `send` is injectable for tests.
 */
export async function flushLedger(userId: string, ledgerId: string, send: Sender = sendOp, clock: () => number = Date.now): Promise<FlushResult> {
  const result: FlushResult = { sent: 0, waiting: 0, attention: 0, discarded: [], accessEnded: false };
  for (const op of await listOps(userId, ledgerId)) {
    if (op.state === 'NEEDS_ATTENTION') { result.attention += 1; continue; }
    if (op.next_attempt_at && Date.parse(op.next_attempt_at) > clock()) { result.waiting += 1; break; }
    await withDb((db) => db.put('ledger_outbox', { ...op, state: 'SENDING' }));
    try {
      await send(op);
      await withDb((db) => db.delete('ledger_outbox', op.op_id));
      result.sent += 1;
    } catch (error) {
      if (retryable(error)) {
        const attempts = op.attempts + 1;
        const wait = BACKOFF_SECONDS[Math.min(attempts - 1, BACKOFF_SECONDS.length - 1)];
        await withDb((db) => db.put('ledger_outbox', { ...op, state: 'WAITING', attempts, next_attempt_at: new Date(clock() + wait * 1000).toISOString() }));
        result.waiting += 1;
        break;
      }
      const apiError = error as ApiError;
      if (apiError.status === 404 && apiError.code === 'NOT_FOUND') {
        // Access ended: drop the device copy, keep the queued writes for export (CST-X10).
        await forgetLedger(ledgerId);
        result.accessEnded = true;
      }
      if (op.kind === 'settlement.answer' && apiError.code === 'INVALID_TRANSITION') {
        await discardOp(op.op_id); // the recorder voided it meanwhile: nothing left to confirm (15.5)
        result.discarded.push({ op, code: apiError.code });
        continue;
      }
      await withDb((db) => db.put('ledger_outbox', {
        ...op, state: 'NEEDS_ATTENTION', attempts: op.attempts + 1,
        last_error: { code: apiError.code, message: apiError.message, details: apiError.details },
      }));
      result.attention += 1;
      if (result.accessEnded) break;
    }
  }
  return result;
}

/**
 * Bring the device copy up to date after the queue is empty: the change feed after the copy's seq, or a
 * full reload when the server says so (15.3). Returns the fresh summary, or null when access ended.
 */
export async function pullLedger(userId: string, ledgerId: string): Promise<LedgerSummary | null> {
  try {
    const copy = await readLedger(userId, ledgerId);
    const summary = await api.getLedger(ledgerId);
    if (!copy) {
      const [expenses, settlements] = await Promise.all([api.listExpenses(ledgerId, { limit: '100' }), api.listSettlements(ledgerId)]);
      await keepLedger(userId, summary, { expenses: expenses.items, settlements: settlements.items });
      return summary;
    }
    const feed = await api.getChanges(ledgerId, copy.seq);
    if (feed.full_resync || copy.seq === 0) {
      const [expenses, settlements] = await Promise.all([api.listExpenses(ledgerId, { limit: '100' }), api.listSettlements(ledgerId)]);
      await keepLedger(userId, summary, { expenses: expenses.items, settlements: settlements.items });
      return summary;
    }
    const expenses = { ...copy.expenses };
    feed.expenses.forEach((e) => { expenses[e.id] = e as unknown as Record<string, unknown>; });
    const settlements = { ...copy.settlements };
    feed.settlements.forEach((s) => { settlements[s.id] = s as unknown as Record<string, unknown>; });
    await keepLedger(userId, summary, {
      expenses: Object.values(expenses) as unknown as ExpenseView[],
      settlements: Object.values(settlements) as unknown as SettlementView[],
      seq: feed.seq,
    });
    return summary;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      await forgetLedger(ledgerId);
      return null;
    }
    throw error;
  }
}

// ---------------------------------------------------------------- export and import (15.6, CST-X08)

export interface OutboxExport { format: 'abhijatri-ledger-outbox'; version: 1; exported_at: string; ledgers: Record<string, string>; ops: LedgerOutboxRecord[] }

export async function exportOps(userId: string): Promise<OutboxExport> {
  const ops = await listOps(userId);
  const titles: Record<string, string> = {};
  for (const copy of await readLedgers(userId)) titles[copy.ledger_id] = String((copy.summary as { ledger?: { title?: string } }).ledger?.title ?? '');
  return { format: 'abhijatri-ledger-outbox', version: 1, exported_at: now(), ledgers: titles, ops };
}

/** Re-queue exported writes with their original ids: importing twice queues each write once. */
export async function importOps(userId: string, data: unknown): Promise<number> {
  const parsed = data as Partial<OutboxExport>;
  if (parsed?.format !== 'abhijatri-ledger-outbox' || !Array.isArray(parsed.ops)) throw new Error('not a ledger export');
  const existing = new Set((await listOps(userId)).map((op) => op.op_id));
  let added = 0;
  for (const op of parsed.ops) {
    if (!op || typeof op.op_id !== 'string' || existing.has(op.op_id)) continue;
    await withDb((db) => db.put('ledger_outbox', { ...op, user_id: userId, state: 'WAITING', attempts: 0, next_attempt_at: null, last_error: null }));
    existing.add(op.op_id);
    added += 1;
  }
  return added;
}

// ---------------------------------------------------------------- provisional view (15.3 display)

export interface ProvisionalView {
  /** Confirmed balance per participant, counting queued expenses (provisional when `provisional`). */
  balances: Record<string, number>;
  pendingOutgoing: Record<string, number>;
  transfers: { from: string; to: string; amount: number }[];
  provisional: boolean;
  /** Settlements the member confirmed offline: shown as "will be sent", never confirmed (CST-X06). */
  confirmationsWaiting: Set<string>;
}

/**
 * Recompute the summary from the device copy plus queued writes with the shared engine. Queued settlements
 * count as pending; a queued confirmation changes nothing until the server accepts it.
 */
export function provisionalView(copy: StoredLedger, ops: LedgerOutboxRecord[]): ProvisionalView {
  const summary = copy.summary as unknown as LedgerSummary;
  const people = summary.participants;
  const order = Object.fromEntries(people.map((p) => [p.id, p.position]));
  const guardianOf = Object.fromEntries(people.filter((p) => p.kind === 'COMPANION' && p.responsible_participant_id).map((p) => [p.id, String(p.responsible_participant_id)]));
  const live = (Object.values(copy.expenses) as unknown as ExpenseView[]).filter((e) => !e.deleted);
  const edits = new Map(ops.filter((op) => op.kind === 'expense.delete').map((op) => [String(op.target_id), true]));
  const figures = live.filter((e) => !edits.has(e.id)).map((e) => ({
    payers: Object.fromEntries(e.payers.map((p) => [p.participant_id, p.amount_paisa])),
    shares: Object.fromEntries(e.split.shares.map((s) => [s.participant_id, s.share_paisa])),
  }));
  let provisional = edits.size > 0;
  let rotation = summary.totals?.next_rotation ?? live.length; // each queued expense takes the next tie-break offset
  for (const op of ops) {
    if (op.kind !== 'expense.create' || op.state === 'NEEDS_ATTENTION') continue;
    try {
      const body = op.body as unknown as api.ExpenseBody;
      const amount = parseMoney(body.amount);
      const active = people.filter((p) => p.active && p.include_in_new).map((p) => ({ participant_id: p.id, value: null }));
      const result = split(amount, (body.split?.method ?? 'EQUAL') as SplitMethod, body.split?.entries ?? active, order, rotation);
      rotation += 1;
      const payer = body.payers?.length
        ? Object.fromEntries(body.payers.map((p) => [p.participant_id, parseMoney(p.amount)]))
        : { [summary.you.participant_id]: amount };
      figures.push({ payers: payer, shares: result.shares });
      provisional = true;
    } catch {
      // A queued write the engine cannot read is left out of the preview; the server decides.
    }
  }
  const settlements = (Object.values(copy.settlements) as unknown as SettlementView[]).map((s) => ({ from: s.from, to: s.to, amount: s.amount_paisa, state: s.state as string }));
  for (const op of ops) {
    if (op.kind !== 'settlement.create' || op.state === 'NEEDS_ATTENTION') continue;
    const body = op.body as unknown as api.SettlementBody;
    try {
      const amount = parseMoney(body.amount);
      const me = summary.you.participant_id;
      const other = body.counterparty_id ?? '';
      const [from, to] = body.direction === 'RECEIVED' ? [other, me] : [body.from_participant_id ?? me, body.to_participant_id ?? other];
      settlements.push({ from, to, amount, state: 'PENDING' }); // offline, even "I received" waits for the server
      provisional = true;
    } catch {
      // left out of the preview
    }
  }
  const table = positions(people.map((p) => p.id), figures, settlements, guardianOf);
  const balances = Object.fromEntries(Object.entries(table).map(([id, p]) => [id, p.balance]));
  const [transfers] = minimiseTransfers(balances, order);
  const confirmationsWaiting = new Set(ops.filter((op) => op.kind === 'settlement.answer' && (op.body as { answer?: string }).answer === 'CONFIRM').map((op) => String(op.target_id)));
  return {
    balances,
    pendingOutgoing: Object.fromEntries(Object.entries(table).map(([id, p]) => [id, p.pendingOutgoing])),
    transfers,
    provisional,
    confirmationsWaiting,
  };
}
