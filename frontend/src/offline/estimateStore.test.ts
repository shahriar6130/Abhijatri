import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { DB_NAME, resetDbForTests } from './db';
import { clearMemberEstimates, estimateOwner, forgetEstimate, KEEP_ESTIMATES, keepEstimate, readEstimate, readEstimates } from './estimateStore';
import type { Estimate, EstimateRequest } from '../types/planner';

const estimate = (destination: string, total = '5000'): Estimate =>
  ({ destination: { id: destination, name: { bn: 'সাজেক', en: 'Sajek' } }, total: { low: total, expected: total, high: total } }) as unknown as Estimate;
const request = { destination_id: 'd1', party: 4 } as unknown as EstimateRequest;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 22, 10, minute));

afterEach(async () => {
  await resetDbForTests();
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  });
});

describe('estimates kept on the device (#181)', () => {
  it('a guest reopens the last estimate for a destination, with its request', async () => {
    expect(await keepEstimate('guest:ABCDE-12345', estimate('d1'), request)).toBe(true);
    const kept = await readEstimate('guest:ABCDE-12345', 'd1');
    expect(kept?.estimate.total.expected).toBe('5000');
    expect(kept?.request.party).toBe(4);
  });

  it('a newer estimate for the same destination replaces the old one', async () => {
    await keepEstimate('guest:A', estimate('d1', '5000'), request, at(1));
    await keepEstimate('guest:A', estimate('d1', '7000'), request, at(2));
    const rows = await readEstimates('guest:A');
    expect(rows).toHaveLength(1);
    expect(rows[0].estimate.total.expected).toBe('7000');
  });

  it('keeps one per destination, newest first, up to the limit', async () => {
    for (let i = 0; i < KEEP_ESTIMATES + 2; i++) await keepEstimate('guest:A', estimate(`d${i}`), request, at(i));
    const rows = await readEstimates('guest:A');
    expect(rows).toHaveLength(KEEP_ESTIMATES);
    expect(rows[0].destination_id).toBe(`d${KEEP_ESTIMATES + 1}`);
  });

  it('nobody sees another owner’s copy', async () => {
    await keepEstimate('guest:A', estimate('d1'), request);
    expect(await readEstimates('guest:B')).toEqual([]);
    expect(await readEstimates('member:u1')).toEqual([]);
  });

  it('sign-out removes members’ copies and keeps guests’', async () => {
    await keepEstimate('guest:A', estimate('d1'), request);
    await keepEstimate('member:u1', estimate('d2'), request);
    await clearMemberEstimates();
    expect(await readEstimates('member:u1')).toEqual([]);
    expect(await readEstimates('guest:A')).toHaveLength(1);
  });

  it('can forget one copy', async () => {
    await keepEstimate('guest:A', estimate('d1'), request);
    await forgetEstimate('guest:A', 'd1');
    expect(await readEstimate('guest:A', 'd1')).toBeNull();
  });

  it('names the owner from the session, and nobody without a tag or id', () => {
    expect(estimateOwner({ kind: 'guest', guestTag: 'ABCDE-12345' })).toBe('guest:ABCDE-12345');
    expect(estimateOwner({ kind: 'member', userId: 'u1' })).toBe('member:u1');
    expect(estimateOwner({ kind: 'guest', guestTag: null })).toBeNull();
  });
});
