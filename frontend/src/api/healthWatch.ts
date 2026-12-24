import { onServerRecovered } from '../offline/serverReachability';

/** Every 5 minutes while the page is shown, the dot in the header is refreshed. */
export const HEALTH_EVERY_MS = 5 * 60_000;
/** Showing the tab again checks at once, unless a check ran in the last minute. */
export const HEALTH_MIN_GAP_MS = 60_000;

interface Environment {
  win: Pick<Window, 'addEventListener' | 'removeEventListener' | 'setInterval' | 'clearInterval'>;
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
  now: () => number;
  onRecovered: (listener: () => void) => () => void;
}

/**
 * When the header asks whether the server answers (#234): once at start, when the device comes back online or another
 * request finds the server again, when the tab is shown after a while, and every 5 minutes while it is shown. Never on
 * a page change: that sent `/health` and `/health/ready` on every navigation (20 requests for 10 page changes).
 * `offline` is told at once when the device loses its network. Returns the function that stops watching.
 */
export function watchServerHealth(
  check: () => void,
  offline: () => void,
  env: Environment = { win: window, doc: document, now: Date.now, onRecovered: onServerRecovered },
): () => void {
  let last = Number.NEGATIVE_INFINITY;
  const run = () => { last = env.now(); check(); };
  const ifDue = () => { if (env.doc.visibilityState === 'visible' && env.now() - last >= HEALTH_MIN_GAP_MS) run(); };
  run();
  const timer = env.win.setInterval(ifDue, HEALTH_EVERY_MS);
  env.win.addEventListener('online', run);
  env.win.addEventListener('offline', offline);
  env.doc.addEventListener('visibilitychange', ifDue);
  const stopRecovered = env.onRecovered(run);
  return () => {
    env.win.clearInterval(timer);
    env.win.removeEventListener('online', run);
    env.win.removeEventListener('offline', offline);
    env.doc.removeEventListener('visibilitychange', ifDue);
    stopRecovered();
  };
}
