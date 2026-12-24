/** FE-05: tour screens stop polling while hidden and catch up when shown or back online. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPolling } from './polling';

function fakeEnv(state: 'visible' | 'hidden') {
  const listeners: Record<string, () => void> = {};
  const target = {
    addEventListener: (name: string, fn: () => void) => { listeners[name] = fn; },
    removeEventListener: (name: string) => { delete listeners[name]; },
  };
  const doc = { visibilityState: state as DocumentVisibilityState, ...target };
  const win = { setInterval: (fn: () => void, ms: number) => setInterval(fn, ms) as unknown as number, clearInterval: (id: number) => clearInterval(id), ...target };
  return { env: { document: doc, window: win } as unknown as Parameters<typeof startPolling>[2], doc, listeners };
}

describe('polling (FE-05)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('asks now and then on every interval while visible', () => {
    const run = vi.fn(); const { env } = fakeEnv('visible');
    const stop = startPolling(run, 5000, env);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    expect(run).toHaveBeenCalledTimes(4);
    stop();
    vi.advanceTimersByTime(15_000);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it('sends nothing while hidden and asks once when shown again', () => {
    const run = vi.fn(); const { env, doc, listeners } = fakeEnv('visible');
    startPolling(run, 5000, env);
    doc.visibilityState = 'hidden'; listeners.visibilitychange();
    vi.advanceTimersByTime(60_000);
    expect(run).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'visible'; listeners.visibilitychange();
    expect(run).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5000);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('asks at once when the connection returns, but not while hidden', () => {
    const run = vi.fn(); const { env, doc, listeners } = fakeEnv('visible');
    startPolling(run, 5000, env);
    listeners.online();
    expect(run).toHaveBeenCalledTimes(2);
    doc.visibilityState = 'hidden'; listeners.visibilitychange();
    listeners.online();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('a page opened in the background waits until it is shown', () => {
    const run = vi.fn(); const { env } = fakeEnv('hidden');
    startPolling(run, 5000, env);
    vi.advanceTimersByTime(30_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
