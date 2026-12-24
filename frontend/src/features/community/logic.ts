/**
 * Pure rules of the Community screens (Community-Frontend 4.1): freshness wording, list updates, share links and the
 * in-memory cache. No React here, so all of it is tested in Node.
 */

import type { Freshness, Page, Post, Reply } from '../../api/community';
import { formatNumber } from '../../utils/format';

type T = (bn: string, en: string) => string;
type Language = 'bn' | 'en';

/* ---------- freshness: from the server's numbers only, never from the device clock (CM 5) ---------- */

export function ageWords(t: T, language: Language, freshness: Freshness): string {
  const days = freshness.age_days;
  if (days <= 0) return t('আজ', 'today');
  if (days === 1) return t('১ দিন আগে', '1 day ago');
  return t(`${formatNumber(days, language)} দিন আগে`, `${days} days ago`);
}

export const isStale = (freshness: Freshness | null): boolean => Boolean(freshness?.stale);

/* ---------- list updates ---------- */

interface Identified { id: string }

/** Appends a page, dropping items already shown (a page boundary can shift while reading). */
export function mergeById<X extends Identified>(current: readonly X[], incoming: readonly X[]): X[] {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...incoming.filter((item) => !seen.has(item.id))];
}

/** Replaces one item in place, keeping the order. */
export const replaceById = <X extends Identified>(items: readonly X[], next: X): X[] => items.map((item) => (item.id === next.id ? next : item));

export const removeById = <X extends Identified>(items: readonly X[], itemId: string): X[] => items.filter((item) => item.id !== itemId);

/** After a block, the other person's posts and replies leave every loaded list (CF 3.14). */
export const removeAuthor = <X extends Post | Reply>(items: readonly X[], userId: string): X[] => items.filter((item) => item.author.user_id !== userId);

/** Accepting an answer moves the label at once (the one optimistic update, CF 10.4). */
export const markAccepted = (replies: readonly Reply[], replyId: string | null): Reply[] =>
  replies.map((reply) => (reply.is_accepted === (reply.id === replyId) ? reply : { ...reply, is_accepted: reply.id === replyId }));

/* ---------- share links: the token lives in the fragment, never in a path or query (CF 3.8) ---------- */

const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;

export function buildShareLink(origin: string, slug: string, token: string): string {
  return `${origin}/communities/join#${slug}.${token}`;
}

export function parseShareFragment(fragment: string): { slug: string; token: string } | null {
  const text = fragment.replace(/^#/, '');
  const dot = text.indexOf('.');
  if (dot < 1) return null;
  const slug = text.slice(0, dot);
  const token = text.slice(dot + 1);
  return SLUG.test(slug) && TOKEN.test(token) ? { slug, token } : null;
}

/* ---------- in-memory cache, per signed-in person; never on disk (CF 6.3, CM 7) ---------- */

const LIMIT = 50;
let owner: string | null = null;
const entries = new Map<string, { at: number; value: unknown }>();

export function cacheGet<V>(userId: string, key: string, maxAgeMs: number, now: number = Date.now()): V | undefined {
  if (owner !== userId) return undefined;
  const found = entries.get(key);
  if (!found || now - found.at > maxAgeMs) return undefined;
  return found.value as V;
}

export function cachePut(userId: string, key: string, value: unknown, now: number = Date.now()): void {
  if (owner !== userId) {
    entries.clear();
    owner = userId;
  }
  entries.delete(key);
  entries.set(key, { at: now, value });
  while (entries.size > LIMIT) entries.delete(entries.keys().next().value as string);
}

export function cacheDrop(prefix: string): void {
  for (const key of [...entries.keys()]) if (key.startsWith(prefix)) entries.delete(key);
}

/** A list as it was when the person left its page, so Back returns to the same place (CF 7.6). Memory only. */
export interface SavedList<X> {
  items: X[];
  nextCursor: string | null;
  spot: ScrollSpot;
}

/**
 * Where the page was: the first item still on screen and how far it sat from the top of the window, plus the raw
 * scroll offset for when that item is gone. The item is what matters: the page can lay out a little differently
 * on the way back, so the same offset would land on another post.
 */
export interface ScrollSpot {
  y: number;
  anchor: { id: string; top: number } | null;
}

export const SAVED_LIST_MS = 5 * 60_000;

/**
 * The saved copy sits under the list's own key with a suffix, so every cacheDrop that clears a list's prefix
 * (`feed:`, `feed:<slug>`) clears its saved copy too, and a stale feed never comes back after a change.
 */
export function savedListKey(key: string): string {
  return `${key}#saved`;
}

/** Called on sign-out and when the session ends (SessionContext). */
export function clearCommunityCache(): void {
  entries.clear();
  owner = null;
}

export const cacheSize = (): number => entries.size;

/* ---------- pages ---------- */

export const emptyPage = <X>(): Page<X> => ({ items: [], next_cursor: null });

/* ---------- leaving a form with unsent text (CF 3.5) ---------- */

export interface LinkClick {
  button: number;
  modified: boolean; // Ctrl, Cmd, Shift or Alt: the browser opens a new tab or window
  defaultPrevented: boolean;
  /** The clicked link, or null when the click was not on a link. */
  link: { href: string; target: string; download: boolean } | null;
}

/**
 * Where a click is about to take this tab inside the app, or null when it is not an in-app page change (another
 * tab, a download, another site, the same page). The app uses BrowserRouter, which has no navigation blocker, so
 * the composer checks link clicks itself; the browser's own Back button and closing the tab are not covered here.
 */
export function leavingTo(click: LinkClick, here: { origin: string; path: string }): string | null {
  const { link } = click;
  if (!link || click.defaultPrevented || click.button !== 0 || click.modified) return null;
  if (link.download || (link.target && link.target !== '_self')) return null;
  let url: URL;
  try {
    url = new URL(link.href, here.origin);
  } catch {
    return null;
  }
  if (url.origin !== here.origin) return null;
  const to = `${url.pathname}${url.search}${url.hash}`;
  return url.pathname + url.search === here.path ? null : to;
}

/* ---------- new posts found on return (CF 6.4, 7.6) ---------- */

export interface NewAtTop<X> {
  /** Posts newer than everything on screen, newest first, ready to go above the list. */
  fresh: X[];
  /** The fresh page does not reach the posts on screen: more arrived than one page holds, so merging would leave a gap. */
  gap: boolean;
  /** The posts already on screen with what the server says now (reply counts, accepted answers), in the same order. */
  shown: X[];
}

/**
 * Compares a freshly fetched first page (newest first) with the posts on screen. Only posts above the first one the
 * reader already has count as new; nothing is inserted here, the page offers them behind a "{n} new posts" button.
 */
export function newAtTop<X extends Identified>(shown: readonly X[], firstPage: Page<X>): NewAtTop<X> {
  const onScreen = new Set(shown.map((item) => item.id));
  const overlap = firstPage.items.findIndex((item) => onScreen.has(item.id));
  const fresh = overlap === -1 ? [...firstPage.items] : firstPage.items.slice(0, overlap);
  const latest = new Map(firstPage.items.map((item) => [item.id, item]));
  return {
    fresh,
    gap: overlap === -1 && firstPage.next_cursor !== null && shown.length > 0,
    shown: shown.map((item) => latest.get(item.id) ?? item),
  };
}

/** A post or community id from the address: the server only knows UUIDs, so anything else is Not found (#134). */
/**
 * #213: replies that arrived since the page loaded, from a fresh first page. Only while the whole thread fits in one
 * page (no "Show more" pending, and the server has no further page): past that, "Show more" brings the rest.
 */
export const REPLY_POLL_MS = 25_000;
export function freshReplies<X extends Identified>(shown: readonly X[], shownHasMore: boolean, page: Page<X>): X[] {
  if (shownHasMore || page.next_cursor !== null) return [];
  const seen = new Set(shown.map((item) => item.id));
  return page.items.filter((item) => !seen.has(item.id));
}

/** #211: how many of my own posts here still wait for a moderator, from the newest page of "My posts here". */
export const WAITING_PAGE = 50;
export function waitingMine(page: Page<Post>): { count: number; more: boolean } {
  const count = page.items.filter((post) => post.status === 'PENDING').length;
  return { count, more: count === page.items.length && page.next_cursor !== null };
}

export const isUuid = (value: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
