import { useCallback, useEffect, useRef, useState } from 'react';
import { listAllDestinations } from '../api/destinations';
import { failureKind } from '../components/common/StatusViews';
import { savedDestinations } from '../offline/savedDestinations';
import { listPacks } from '../offline/packStore';
import { packToSummary } from '../offline/packAdapter';
import { dhakaToday } from '../offline/advisoryState';
import type { DestinationSummary } from '../types';
import type { ApiResource } from './useApiResource';
import { useOnlineStatus } from './useNetworkState';

export interface DestinationCatalog {
  items: DestinationSummary[];
  /** True when the list shows only destinations saved on this device (offline). */
  saved: boolean;
}

/** How long the shared live list counts as current before a page asks the server again (quietly). */
export const DESTINATION_LIST_FRESH_MS = 5 * 60_000;

let live: { items: DestinationSummary[]; at: number } | null = null;
let pending: Promise<DestinationSummary[]> | null = null;

/**
 * The live destination list, fetched once and shared by every page in this tab (owner, 30 Nov 2026:
 * do not load it again each time a page opens). It asks the server again only when `force` is set
 * ("Try again", a connection change) or the copy is older than five minutes; pages asking at the same
 * moment share one request.
 */
export function sharedDestinationList(force = false, now: () => number = Date.now): Promise<DestinationSummary[]> {
  if (!force && live && now() - live.at < DESTINATION_LIST_FRESH_MS) return Promise.resolve(live.items);
  if (pending) return pending;
  pending = listAllDestinations()
    .then((items) => {
      live = { items, at: now() };
      return items;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** The shared list if one has been loaded, without asking the server. */
export const peekDestinationList = (): DestinationSummary[] | null => live?.items ?? null;

const listIsFresh = (now: number = Date.now()) => live !== null && now - live.at < DESTINATION_LIST_FRESH_MS;

/**
 * The server did not answer. With saved guides, show them. With none, a device that is online gets the error
 * view with "Try again" ("the server cannot be reached"), not a message about saving guides (#157); a device
 * that is offline is told how to save guides for next time.
 */
export function showSavedInstead(savedCount: number, deviceOnline: boolean): boolean {
  return savedCount > 0 || !deviceOnline;
}

/** Tests only: forget the shared list. */
export function forgetDestinationListForTests(): void {
  live = null;
  pending = null;
}

/** Downloaded packs and opened pages, one entry per destination; when both exist the pack wins (guideline 3). */
async function offlineCatalog(): Promise<DestinationSummary[]> {
  const today = dhakaToday();
  const [opened, packs] = await Promise.all([savedDestinations(), listPacks()]);
  const byId = new Map(opened.map((s) => [s.summary.id, s.summary]));
  if (packs.ok) for (const stored of packs.value) byId.set(stored.destination_id, packToSummary(stored, today));
  return [...byId.values()].sort((a, b) => a.name_en.localeCompare(b.name_en));
}

/**
 * The destination list for Overview, Destinations and the review form (Frontend-Implemented 5i).
 * Online: the shared live list, shown at once when this tab already has it (no loading state), and
 * refreshed in the background only when it is older than five minutes. Offline, or when the network
 * fails: only destinations this device has saved, so every card shown can actually be opened.
 * Loads again when the connection changes; `reload` (Try again) always asks the server.
 */
export function useDestinationCatalog(): ApiResource<DestinationCatalog> {
  const online = useOnlineStatus();
  const firstCopy = online ? peekDestinationList() : null;
  const [data, setData] = useState<DestinationCatalog | null>(firstCopy ? { items: firstCopy, saved: false } : null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(firstCopy === null);
  const [attempt, setAttempt] = useState(0);
  const forced = useRef(false);
  const lastOnline = useRef(online);

  useEffect(() => {
    let active = true;
    // "Try again", or the connection changed while this page was open: always ask the server.
    const force = forced.current || lastOnline.current !== online;
    forced.current = false;
    lastOnline.current = online;
    const shown = online ? peekDestinationList() : null;
    // A list is already on screen: refresh it quietly, or not at all while it is fresh.
    const quiet = shown !== null && !force;
    if (shown) setData({ items: shown, saved: false });
    if (quiet && listIsFresh()) {
      setLoading(false);
      setError(null);
      return undefined;
    }
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    (async (): Promise<DestinationCatalog> => {
      if (!online) return { items: await offlineCatalog(), saved: true };
      try {
        return { items: await sharedDestinationList(force), saved: false };
      } catch (failure) {
        const kind = failureKind(failure);
        if (kind !== 'offline' && kind !== 'timeout') throw failure;
        const items = await offlineCatalog();
        if (!showSavedInstead(items.length, typeof navigator === 'undefined' || navigator.onLine !== false)) throw failure;
        return { items, saved: true };
      }
    })()
      .then((result) => {
        if (!active) return;
        setData(result);
        setError(null);
      })
      .catch((failure: unknown) => {
        // A quiet refresh that fails keeps the list on screen; a first load shows the error.
        if (active && !quiet) {
          setData(null);
          setError(failure);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [online, attempt]);

  const reload = useCallback(() => {
    forced.current = true;
    setAttempt((n) => n + 1);
  }, []);
  return { data, error, loading, reload };
}
