import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigationType } from 'react-router-dom';
import type { Page } from '../../api/community';
import { cacheGet, cachePut, mergeById, SAVED_LIST_MS, savedListKey, type SavedList, type ScrollSpot } from './logic';

export interface CursorList<X> {
  items: X[];
  nextCursor: string | null;
  loading: boolean;
  loadingMore: boolean;
  error: unknown;
  moreError: unknown;
  loadMore: () => void;
  reload: () => void;
  update: (change: (items: X[]) => X[]) => void;
  /** Where the page was when this list was last left, if it came back from memory; otherwise null. */
  restoredSpot: ScrollSpot | null;
}

/** Items a saved list can come back to carry `data-keep-id` with their id. */
export const KEEP_ID = 'data-keep-id';

/** Reads where the page is now (see ScrollSpot). */
export function readScrollSpot(): ScrollSpot {
  for (const element of document.querySelectorAll<HTMLElement>(`[${KEEP_ID}]`)) {
    const box = element.getBoundingClientRect();
    if (box.bottom > 0) return { y: window.scrollY, anchor: { id: element.getAttribute(KEEP_ID) ?? '', top: box.top } };
  }
  return { y: window.scrollY, anchor: null };
}

/**
 * Puts the page back at `spot` and holds it there while the page settles (it is drawn in stages, and fades in),
 * until it has stayed put for a few frames or `limitMs` passes. Stops at once if the person scrolls or presses a
 * key; either way `onDone` runs. Returns a function that cancels it without calling `onDone`.
 */
export function scrollBackTo(spot: ScrollSpot, onDone: () => void, limitMs = 1500): () => void {
  const started = performance.now();
  const inputs = ['wheel', 'touchstart', 'keydown'] as const;
  let frame = 0;
  let still = 0;
  const detach = () => {
    cancelAnimationFrame(frame);
    for (const name of inputs) window.removeEventListener(name, finish);
  };
  function finish() {
    detach();
    onDone();
  }
  for (const name of inputs) window.addEventListener(name, finish, { passive: true });
  const step = () => {
    const anchor = spot.anchor ? [...document.querySelectorAll<HTMLElement>(`[${KEEP_ID}]`)].find((e) => e.getAttribute(KEEP_ID) === spot.anchor?.id) : undefined;
    const target = anchor && spot.anchor ? window.scrollY + anchor.getBoundingClientRect().top - spot.anchor.top : spot.y;
    const reachable = document.documentElement.scrollHeight - window.innerHeight >= target - 1;
    if (Math.abs(window.scrollY - target) > 1) {
      if (reachable) window.scrollTo(0, target);
      still = 0;
    } else still += 1;
    if (still >= 10 || performance.now() - started > limitMs) {
      if (still < 10) window.scrollTo(0, target);
      finish();
    } else frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return detach;
}

export interface KeepOptions {
  /** The signed-in person's id. The list and scroll position are kept in memory for them only; empty means off. */
  keepFor: string;
}

/**
 * One paginated list (Community-Frontend 6.2). Changing `key` aborts the request in flight, so an older answer never
 * overwrites a newer one; "Show more" cannot send two requests for the same cursor.
 *
 * With `keep`, leaving the page saves the loaded pages and the scroll position in memory, and coming back with the
 * browser's Back (a POP) within five minutes shows them again without a request (CF 7.6). Any other way in loads
 * afresh. Nothing goes to the device (CM 7).
 */
export function useCursorList<X extends { id: string }>(
  key: string,
  load: (after: string | null, signal: AbortSignal) => Promise<Page<X>>,
  keep?: KeepOptions,
): CursorList<X> {
  const keepFor = keep?.keepFor ?? '';
  const navigation = useNavigationType();
  const [restored] = useState<SavedList<X> | null>(() =>
    keepFor && navigation === 'POP' ? cacheGet<SavedList<X>>(keepFor, savedListKey(key), SAVED_LIST_MS) ?? null : null,
  );
  /** The key whose saved copy is on screen; the first load for it is skipped. Cleared once the key moves on. */
  const restoredKey = useRef(restored ? key : null);
  const [items, setItems] = useState<X[]>(restored?.items ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(restored?.nextCursor ?? null);
  const [loading, setLoading] = useState(restored === null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [moreError, setMoreError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const busy = useRef(false);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    if (restoredKey.current === key && attempt === 0) return undefined; // the saved copy is showing
    restoredKey.current = null;
    const controller = new AbortController();
    const mine = ++generation.current;
    busy.current = false;
    setLoading(true);
    setError(null);
    setMoreError(null);
    loader.current(null, controller.signal)
      .then((page) => {
        if (generation.current !== mine) return;
        setItems(page.items);
        setNextCursor(page.next_cursor);
      })
      .catch((problem: unknown) => {
        if (generation.current === mine && !controller.signal.aborted) setError(problem);
      })
      .finally(() => {
        if (generation.current === mine) setLoading(false);
      });
    return () => controller.abort();
  }, [key, attempt]);

  const loadMore = useCallback(() => {
    if (busy.current || nextCursor === null) return;
    busy.current = true;
    const mine = generation.current;
    setLoadingMore(true);
    setMoreError(null);
    loader.current(nextCursor, new AbortController().signal)
      .then((page) => {
        if (generation.current !== mine) return;
        setItems((current) => mergeById(current, page.items));
        setNextCursor(page.next_cursor);
      })
      .catch((problem: unknown) => {
        if (generation.current === mine) setMoreError(problem);
      })
      .finally(() => {
        busy.current = false;
        if (generation.current === mine) setLoadingMore(false);
      });
  }, [nextCursor]);

  // Saved as the page goes away. A layout-effect cleanup runs before the next page replaces this one, so the
  // position read here is still this page's.
  const latest = useRef({ key, items, nextCursor, failed: false, keepFor });
  latest.current = { key, items, nextCursor, failed: error !== null, keepFor };
  useLayoutEffect(() => () => {
    const last = latest.current;
    if (!last.keepFor || last.failed || last.items.length === 0) return;
    const saved: SavedList<X> = { items: last.items, nextCursor: last.nextCursor, spot: readScrollSpot() };
    cachePut(last.keepFor, savedListKey(last.key), saved);
  }, []);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const update = useCallback((change: (items: X[]) => X[]) => setItems((current) => change(current)), []);
  return { items, nextCursor, loading, loadingMore, error, moreError, loadMore, reload, update, restoredSpot: restored?.spot ?? null };
}
