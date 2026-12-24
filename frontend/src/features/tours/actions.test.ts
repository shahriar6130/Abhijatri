/** Tour buttons: busy while running, a message on failure, reload only after success (Tourmate-Frontend 5.1 rule 5). */
import { describe, expect, it, vi } from 'vitest';
import { performAction, type ActionResult, type ActionSteps } from './actions';

function steps() {
  const log: string[] = [];
  let result: ActionResult | null = null;
  const s: ActionSteps = {
    running: new Set(),
    setBusy: (id, busy) => log.push(`${busy ? 'busy' : 'free'}:${id}`),
    setResult: (value) => { result = value; },
    errorText: (error) => `failed: ${(error as Error).message}`,
  };
  return { s, log, result: () => result };
}

describe('performAction', () => {
  it('a failure re-enables the button and shows why; nothing is reloaded', async () => {
    const { s, log, result } = steps();
    const after = vi.fn();
    expect(await performAction(s, 'approve-r1', () => Promise.reject(new Error('Failed to fetch')), after)).toBe(false);
    expect(log).toEqual(['busy:approve-r1', 'free:approve-r1']);
    expect(result()).toEqual({ id: 'approve-r1', tone: 'error', text: 'failed: Failed to fetch' });
    expect(after).not.toHaveBeenCalled();
  });

  it('success reloads and shows the success text when there is one', async () => {
    const { s, result } = steps();
    const after = vi.fn();
    expect(await performAction(s, 'code', () => Promise.resolve({}), after, 'নতুন কোড তৈরি হয়েছে।')).toBe(true);
    expect(after).toHaveBeenCalledOnce();
    expect(result()).toEqual({ id: 'code', tone: 'success', text: 'নতুন কোড তৈরি হয়েছে।' });
  });

  it('a second tap while it runs sends nothing', async () => {
    const { s } = steps();
    let finish: () => void = () => {};
    const work = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const first = performAction(s, 'sos', work);
    expect(await performAction(s, 'sos', work)).toBe(false);
    finish();
    await first;
    expect(work).toHaveBeenCalledOnce();
  });

  it('a failed reload after a done action is not reported as the action failing', async () => {
    const { s, result } = steps();
    expect(await performAction(s, 'leave', () => Promise.resolve(), () => Promise.reject(new Error('offline')))).toBe(true);
    expect(result()).toBeNull();
  });
});
