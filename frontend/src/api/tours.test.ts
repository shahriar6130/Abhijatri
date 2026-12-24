/** FE-02: one Idempotency-Key per tour action until it succeeds (Tourmate-Frontend 5.1). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const call = vi.fn();
vi.mock('./auth', () => ({ call: (...args: unknown[]) => call(...args) }));

const { approveJoinRequest, declineJoinRequest, raiseSos, requestCheckin } = await import('./tours');

const keyOf = (n: number): string => (call.mock.calls[n][1] as { idempotencyKey: string }).idempotencyKey;
const lost = () => Promise.reject(new TypeError('Failed to fetch'));

describe('tour writes keep one idempotency key per action (FE-02)', () => {
  beforeEach(() => {
    call.mockReset();
  });

  it('a retry after a lost answer sends the same key, so the server replays instead of acting twice', async () => {
    call.mockImplementationOnce(lost).mockResolvedValueOnce({});
    await expect(raiseSos('TR-0001', 'help')).rejects.toThrow();
    await raiseSos('TR-0001', 'help');
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('a double tap while the first is still running shares the key', async () => {
    call.mockResolvedValue({});
    await Promise.all([approveJoinRequest('TR-0001', 'r1'), approveJoinRequest('TR-0001', 'r1')]);
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('after success the same action again is a new action with a new key', async () => {
    call.mockResolvedValue({});
    await requestCheckin('TR-0001', 'সবাই ঠিক আছেন?');
    await requestCheckin('TR-0001', 'সবাই ঠিক আছেন?');
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('a different body or tour is a different action', async () => {
    call.mockImplementation(lost);
    await expect(declineJoinRequest('TR-0001', 'r1', 'FULL')).rejects.toThrow();
    await expect(declineJoinRequest('TR-0001', 'r1', 'OTHER')).rejects.toThrow();
    await expect(declineJoinRequest('TR-0002', 'r1', 'FULL')).rejects.toThrow();
    expect(new Set([keyOf(0), keyOf(1), keyOf(2)]).size).toBe(3);
  });

  it('a server refusal keeps the key too: only 2xx answers are stored, so the retry runs again', async () => {
    call.mockRejectedValueOnce(Object.assign(new Error('full'), { status: 409 })).mockResolvedValueOnce({});
    await expect(approveJoinRequest('TR-0003', 'r9')).rejects.toThrow();
    await approveJoinRequest('TR-0003', 'r9');
    expect(keyOf(1)).toBe(keyOf(0));
  });
});
