/** Offline queue and device copies (design 15; CST-X01..X10 on the client side). */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR } from '../../api/client';
import type { LedgerSummary } from '../../api/ledgers';
import { DB_NAME, resetDbForTests } from '../../offline/db';
import {
  clearLedgerStores, exportOps, flushLedger, importOps, keepLedger, listOps, provisionalView, queueOp, readLedger, resendOp, waitingCount,
  type LedgerOutboxRecord,
} from './offlineStore';

afterEach(async () => {
  await resetDbForTests();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
});

const person = (id: string, position: number, extra: Record<string, unknown> = {}) => ({
  id, label: id, kind: 'MEMBER', role: 'PARTICIPANT', active: true, former: false, account_deleted: false, position,
  include_in_new: true, default_weight: 1, responsible_participant_id: null, is_you: id === 'rafi', ...extra,
});
const summary = (seq = 3): LedgerSummary => ({
  ledger: { id: 'L1', kind: 'STANDALONE', title: 'Sylhet', state: 'OPEN', seq, version: 1 },
  you: { participant_id: 'rafi', role: 'OWNER' },
  participants: [person('rafi', 0), person('nila', 1)],
  transfers: [], pending_settlements: [], permissions: [],
} as unknown as LedgerSummary);

const expense = { description: 'Dinner', amount: '2400', category: 'food' };

describe('queue (15.3, 15.4)', () => {
  it('CST-X01/X02: a queued create keeps its client_id and key across retries, and is removed once sent', async () => {
    const op = await queueOp('rafi', 'L1', { kind: 'expense.create', body: expense });
    expect(op?.client_id).toBeTruthy();
    expect(op?.body.client_id).toBe(op?.client_id);
    const offline = vi.fn().mockRejectedValue(new ApiError(0, NETWORK_ERROR, 'offline'));
    const first = await flushLedger('rafi', 'L1', offline, () => 0);
    expect(first).toMatchObject({ sent: 0, waiting: 1 });
    const [waiting] = await listOps('rafi', 'L1');
    expect(waiting.state).toBe('WAITING');
    expect(waiting.next_attempt_at).toBe(new Date(2000).toISOString()); // backoff 2 s
    const keys: string[] = [];
    const online = vi.fn(async (sent: LedgerOutboxRecord) => { keys.push(sent.idempotency_key); return {}; });
    expect(await flushLedger('rafi', 'L1', online, () => 1000)).toMatchObject({ sent: 0, waiting: 1 }); // not yet due
    expect(await flushLedger('rafi', 'L1', online, () => 3000)).toMatchObject({ sent: 1 });
    expect(keys).toEqual([op?.idempotency_key]);
    expect(await waitingCount('rafi')).toBe(0);
  });

  it('CST-X05: an edit of a queued create is merged into the create, a delete removes it', async () => {
    const op = await queueOp('rafi', 'L1', { kind: 'expense.create', body: expense });
    await queueOp('rafi', 'L1', { kind: 'expense.edit', target_id: op?.client_id, body: { expected_version: 1, amount: '2500' } });
    const ops = await listOps('rafi', 'L1');
    expect(ops).toHaveLength(1);
    expect(ops[0].body).toMatchObject({ amount: '2500', description: 'Dinner' });
    expect(ops[0].body).not.toHaveProperty('expected_version');
    await queueOp('rafi', 'L1', { kind: 'expense.delete', target_id: op?.client_id, body: { expected_version: 1, delete: true } });
    expect(await listOps('rafi', 'L1')).toEqual([]);
  });

  it('CST-X04: a conflict waits with both versions and is never resolved automatically', async () => {
    await queueOp('rafi', 'L1', { kind: 'expense.edit', target_id: 'e1', base_version: 1, body: { expected_version: 1, amount: '500' } });
    await queueOp('rafi', 'L1', { kind: 'expense.create', body: expense });
    const stale = new ApiError(409, 'STALE_VERSION', 'changed', undefined, [], undefined, { current: 2 });
    const send = vi.fn().mockRejectedValueOnce(stale).mockResolvedValue({});
    const result = await flushLedger('rafi', 'L1', send);
    expect(result).toMatchObject({ sent: 1, attention: 1 }); // later independent writes still go
    const [held] = await listOps('rafi', 'L1');
    expect(held.state).toBe('NEEDS_ATTENTION');
    expect(held.last_error).toMatchObject({ code: 'STALE_VERSION', details: { current: 2 } });
    await resendOp(held, 2); // "Apply mine again"
    const [again] = await listOps('rafi', 'L1');
    expect(again).toMatchObject({ state: 'WAITING', base_version: 2, body: { expected_version: 2 } });
    expect(again.idempotency_key).not.toBe(held.idempotency_key);
  });

  it('a confirmation the recorder voided meanwhile is dropped with a notice', async () => {
    await queueOp('rafi', 'L1', { kind: 'settlement.answer', target_id: 's1', body: { answer: 'CONFIRM', expected_version: 1 } });
    const result = await flushLedger('rafi', 'L1', vi.fn().mockRejectedValue(new ApiError(409, 'INVALID_TRANSITION', 'gone')));
    expect(result.discarded.map((d) => d.code)).toEqual(['INVALID_TRANSITION']);
    expect(await listOps('rafi', 'L1')).toEqual([]);
  });

  it('CST-X10: access ended removes the device copy but keeps unsynced writes for export', async () => {
    await keepLedger('rafi', summary());
    await queueOp('rafi', 'L1', { kind: 'expense.create', body: expense });
    const result = await flushLedger('rafi', 'L1', vi.fn().mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'gone')));
    expect(result.accessEnded).toBe(true);
    expect(await readLedger('rafi', 'L1')).toBeNull();
    expect((await exportOps('rafi')).ops).toHaveLength(1);
  });

  it('CST-X08: importing the same export twice queues each write once', async () => {
    await queueOp('rafi', 'L1', { kind: 'expense.create', body: expense });
    const file = JSON.parse(JSON.stringify(await exportOps('rafi')));
    await clearLedgerStores();
    expect(await importOps('rafi', file)).toBe(1);
    expect(await importOps('rafi', file)).toBe(0);
    const ops = await listOps('rafi');
    expect(ops).toHaveLength(1);
    expect(ops[0].client_id).toBe(file.ops[0].client_id);
    await expect(importOps('rafi', { format: 'other' })).rejects.toThrow();
  });

  it('CST-X07: sign-out clears copies and the queue; another member never sees them', async () => {
    await keepLedger('rafi', summary());
    await queueOp('rafi', 'L1', { kind: 'expense.create', body: expense });
    expect(await readLedger('nila', 'L1')).toBeNull();
    expect(await listOps('nila')).toEqual([]);
    await clearLedgerStores();
    expect(await readLedger('rafi', 'L1')).toBeNull();
    expect(await waitingCount('rafi')).toBe(0);
  });
});

describe('names in kept rows (#312)', () => {
  const spent = {
    id: 'e1', deleted: false, author_participant_id: 'rafi', author_name: 'Md.',
    payers: [{ participant_id: 'rafi', name: 'Md.', amount_paisa: 200 }, { participant_id: 'gone', name: 'Karim', amount_paisa: 0 }],
    split: { method: 'EQUAL', shares: [{ participant_id: 'rafi', name: 'Md.', share_paisa: 100 }, { participant_id: 'nila', name: 'a@b.c', share_paisa: 100 }] },
  };
  const paid = { id: 's1', from: 'nila', to: 'rafi', from_name: 'a@b.c', to_name: 'Md.', amount_paisa: 100, state: 'PENDING' };

  it('a new summary renames rows that did not change, and leaves amounts, seq and unknown people alone', async () => {
    await keepLedger('rafi', summary(), { expenses: [spent as never], settlements: [paid as never] });
    const renamed = { ...summary(), participants: [person('rafi', 0, { label: 'Abdullah' }), person('nila', 1, { label: 'Member' })] } as unknown as LedgerSummary;
    await keepLedger('rafi', renamed);
    const copy = (await readLedger('rafi', 'L1'))!;
    expect(copy.seq).toBe(3);
    expect(copy.expenses.e1).toEqual({
      ...spent, author_name: 'Abdullah',
      payers: [{ participant_id: 'rafi', name: 'Abdullah', amount_paisa: 200 }, { participant_id: 'gone', name: 'Karim', amount_paisa: 0 }],
      split: { method: 'EQUAL', shares: [{ participant_id: 'rafi', name: 'Abdullah', share_paisa: 100 }, { participant_id: 'nila', name: 'Member', share_paisa: 100 }] },
    });
    expect(copy.settlements.s1).toEqual({ ...paid, from_name: 'Member', to_name: 'Abdullah' });
  });
});

describe('provisional view (15.3 display)', () => {
  it('counts queued expenses with the shared engine and labels them provisional', async () => {
    await keepLedger('rafi', summary(), { expenses: [], settlements: [] });
    await queueOp('rafi', 'L1', { kind: 'expense.create', body: expense });
    const copy = await readLedger('rafi', 'L1');
    const view = provisionalView(copy!, await listOps('rafi', 'L1'));
    expect(view.provisional).toBe(true);
    expect(view.balances).toEqual({ rafi: 120000, nila: -120000 });
    expect(view.transfers).toEqual([{ from: 'nila', to: 'rafi', amount: 120000 }]);
  });

  it('CST-X06: a queued confirmation is "will be sent", never confirmed', async () => {
    const pending = { id: 's1', from: 'nila', to: 'rafi', amount_paisa: 120000, state: 'PENDING' };
    const spent = { id: 'e1', deleted: false, payers: [{ participant_id: 'rafi', amount_paisa: 240000 }], split: { shares: [{ participant_id: 'rafi', share_paisa: 120000 }, { participant_id: 'nila', share_paisa: 120000 }] } };
    await keepLedger('rafi', summary(), { expenses: [spent as never], settlements: [pending as never] });
    await queueOp('rafi', 'L1', { kind: 'settlement.answer', target_id: 's1', body: { answer: 'CONFIRM', expected_version: 1 } });
    const view = provisionalView((await readLedger('rafi', 'L1'))!, await listOps('rafi', 'L1'));
    expect(view.balances.nila).toBe(-120000); // unchanged until the server accepts it
    expect(view.pendingOutgoing.nila).toBe(120000);
    expect(view.confirmationsWaiting.has('s1')).toBe(true);
  });
});
