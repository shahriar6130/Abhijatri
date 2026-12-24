/**
 * One way for every tour button to run its action (Tourmate-Frontend 5.1, rule 5). The button is disabled while
 * its action runs, so a double tap sends nothing twice. A failure re-enables it and shows the reason right under
 * that action, so the member knows to try again; a retry reuses the same idempotency key (FE-02).
 */
import { useCallback, useRef, useState } from 'react';
import { Notice, accountErrorMessage } from '../../components/auth/AccountUi';
import { useLanguage } from '../../context/LanguageContext';
import { ApiError } from '../../api/client';
import { serverProblems } from './createForm';
import { formProblemText } from './text';

export interface ActionResult { id: string; tone: 'error' | 'success'; text: string }

export interface ActionSteps {
  /** Ids of actions now running. */
  running: Set<string>;
  setBusy: (id: string, busy: boolean) => void;
  setResult: (result: ActionResult | null) => void;
  errorText: (error: unknown) => string;
}

/**
 * Run one action: refuse a second start while it runs, clear the old message, then show the error, or the success
 * text if there is one. `after` (usually a reload) runs only after success. Returns true on success.
 */
export async function performAction(steps: ActionSteps, id: string, work: () => Promise<unknown>, after?: () => unknown, success?: string): Promise<boolean> {
  if (steps.running.has(id)) return false;
  steps.running.add(id);
  steps.setBusy(id, true);
  steps.setResult(null);
  try {
    try {
      await work();
    } catch (error) {
      steps.setResult({ id, tone: 'error', text: steps.errorText(error) });
      return false;
    }
    if (success) steps.setResult({ id, tone: 'success', text: success });
    // The action is done; a failed reload is the screen's own loading error, not this action's.
    try { await after?.(); } catch { /* shown by the screen */ }
    return true;
  } finally {
    steps.running.delete(id);
    steps.setBusy(id, false);
  }
}

/**
 * The message for a refused tour action. A refusal that names tour details (publishing a draft whose start is now too
 * soon: `start_date: TOO_SOON`) is told with the same sentences the Create form shows under its boxes, whatever the
 * code (#223); a refusal about anything else keeps the general message.
 */
export function tourErrorText(error: unknown, t: (bn: string, en: string) => string): string {
  const named = error instanceof ApiError ? serverProblems(error.fieldErrors) : [];
  return named.length ? named.map((item) => formProblemText(item, t)).join(' ') : accountErrorMessage(error, t);
}

export function useTourAction() {
  const { t } = useLanguage();
  const running = useRef(new Set<string>());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [result, setResult] = useState<ActionResult | null>(null);
  const run = useCallback(
    (id: string, work: () => Promise<unknown>, after?: () => unknown, success?: string) =>
      performAction(
        {
          running: running.current,
          setBusy: (key, busy) => setBusyIds((old) => { const next = new Set(old); if (busy) next.add(key); else next.delete(key); return next; }),
          setResult,
          errorText: (error) => tourErrorText(error, t),
        },
        id, work, after, success,
      ),
    [t],
  );
  const busy = useCallback((id: string) => busyIds.has(id), [busyIds]);
  /** The message of the action with this id, if it was the last one run. */
  const message = (id: string) => (result?.id === id ? <ActionMessage result={result} /> : null);
  return { run, busy, message };
}

function ActionMessage({ result }: { result: ActionResult }) {
  return <Notice tone={result.tone}>{result.text}</Notice>;
}
