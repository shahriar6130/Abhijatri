/** #234: the header's server check runs at start, on reconnect, on showing the tab and on a timer, not per page. */
import { describe, expect, it } from 'vitest';
import { HEALTH_EVERY_MS, HEALTH_MIN_GAP_MS, watchServerHealth } from './healthWatch';

function fakeEnvironment() {
  const listeners = new Map<string, Set<() => void>>();
  const on = (name: string, fn: () => void) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(fn); };
  const off = (name: string, fn: () => void) => { listeners.get(name)?.delete(fn); };
  const fire = (name: string) => [...(listeners.get(name) ?? [])].forEach((fn) => fn());
  let tick: (() => void) | null = null;
  let recovered: (() => void) | null = null;
  const env = {
    clock: 0,
    doc: { visibilityState: 'visible' as DocumentVisibilityState, addEventListener: on, removeEventListener: off },
    win: {
      addEventListener: on, removeEventListener: off,
      setInterval: (fn: () => void, ms: number) => { expect(ms).toBe(HEALTH_EVERY_MS); tick = fn; return 1; },
      clearInterval: () => { tick = null; },
    },
    now: () => env.clock,
    onRecovered: (fn: () => void) => { recovered = fn; return () => { recovered = null; }; },
  };
  return { env, fire, tick: () => tick?.(), recover: () => recovered?.(), listening: () => [...listeners.values()].reduce((n, s) => n + s.size, 0) + (tick ? 1 : 0) + (recovered ? 1 : 0) };
}

describe('watchServerHealth', () => {
  it('checks once at start, then on reconnect and when another request finds the server again', () => {
    const fake = fakeEnvironment();
    let checks = 0; let offline = 0;
    watchServerHealth(() => { checks += 1; }, () => { offline += 1; }, fake.env as never);
    expect(checks).toBe(1);
    fake.fire('online');
    fake.recover();
    expect(checks).toBe(3);
    fake.fire('offline');
    expect(offline).toBe(1);
  });

  it('showing the tab checks only when the last check is a minute old; the timer only while the tab is shown', () => {
    const fake = fakeEnvironment();
    let checks = 0;
    watchServerHealth(() => { checks += 1; }, () => undefined, fake.env as never);
    fake.env.clock = HEALTH_MIN_GAP_MS - 1;
    fake.fire('visibilitychange');
    expect(checks).toBe(1);
    fake.env.clock = HEALTH_MIN_GAP_MS;
    fake.fire('visibilitychange');
    expect(checks).toBe(2);
    fake.env.doc.visibilityState = 'hidden';
    fake.env.clock += HEALTH_EVERY_MS;
    fake.tick();
    expect(checks).toBe(2);
    fake.env.doc.visibilityState = 'visible';
    fake.tick();
    expect(checks).toBe(3);
  });

  it('stopping removes every listener and the timer', () => {
    const fake = fakeEnvironment();
    const stop = watchServerHealth(() => undefined, () => undefined, fake.env as never);
    expect(fake.listening()).toBe(5);
    stop();
    expect(fake.listening()).toBe(0);
  });
});
