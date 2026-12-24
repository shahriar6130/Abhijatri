/**
 * Refreshing an open tour screen (FE-05). The chat gateway is not reachable in production yet (backend B-08), so
 * screens poll; this keeps the cost down: no requests while the page is hidden (another tab, a locked phone), and
 * one at once when it is shown again or the connection returns, so nothing is missed.
 */
type Env = {
  document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  window: Pick<Window, 'setInterval' | 'clearInterval' | 'addEventListener' | 'removeEventListener'>;
};

/** Runs `run` now and every `every` ms while the page is visible; returns the function that stops it. */
export function startPolling(run: () => void, every: number, env: Env = { document, window }): () => void {
  let timer: number | undefined;
  const stopTimer = () => { if (timer !== undefined) env.window.clearInterval(timer); timer = undefined; };
  const startTimer = () => { stopTimer(); timer = env.window.setInterval(run, every); };
  const visibility = () => {
    if (env.document.visibilityState === 'hidden') stopTimer();
    else { run(); startTimer(); }
  };
  const back = () => { if (env.document.visibilityState !== 'hidden') run(); };
  run();
  if (env.document.visibilityState !== 'hidden') startTimer();
  env.document.addEventListener('visibilitychange', visibility);
  env.window.addEventListener('online', back);
  env.window.addEventListener('focus', back);
  return () => {
    stopTimer();
    env.document.removeEventListener('visibilitychange', visibility);
    env.window.removeEventListener('online', back);
    env.window.removeEventListener('focus', back);
  };
}
