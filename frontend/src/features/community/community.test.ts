/** Pure Community rules (Community-Frontend 12.1): composer, freshness, list updates, share links, cache, errors. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Post, Reply } from '../../api/community';
import { ApiError, NETWORK_ERROR } from '../../api/client';
import { addDays, buildPost, draftProblems, lengthProblem, LIMITS, observedWindow, photoProblem, textLength, type Draft } from './composer';
import {
  ageWords,
  buildShareLink,
  cacheDrop,
  cacheGet,
  cachePut,
  cacheSize,
  clearCommunityCache,
  isStale,
  leavingTo,
  type LinkClick,
  markAccepted,
  mergeById,
  newAtTop,
  parseShareFragment,
  removeAuthor,
  removeById,
  replaceById,
  SAVED_LIST_MS,
  savedListKey,
} from './logic';
import { communityError, confirmLabel, decisionLabel, fieldErrors, KNOWN_ERROR_CODES, PUNITIVE_DECISIONS, REPORT_REASONS } from './text';

const t = (_bn: string, en: string) => en;
const bn = (b: string) => b;
const NOON_DHAKA = new Date('2026-12-20T06:00:00Z');

const draft = (over: Partial<Draft> = {}): Draft => ({ kind: 'QUESTION', title: 'Is the road open?', body: 'Is the road to Sajek open after the rain last night?', language: 'EN', report_subject: '', observed_on: '', ...over });

describe('composer', () => {
  it('counts code points after NFC and trimming, like the server', () => {
    expect(textLength('  abc  ')).toBe(3);
    expect(textLength('কি')).toBe(2); // two code points: ক and ি
    expect(textLength('e\u0301')).toBe(1); // NFC folds e + accent into é
    expect(textLength('😀')).toBe(1);
  });

  it('applies the server limits', () => {
    expect(lengthProblem('', LIMITS.title)).toBe('REQUIRED');
    expect(lengthProblem('abcd', LIMITS.title)).toBe('TOO_SHORT');
    expect(lengthProblem('a'.repeat(121), LIMITS.title)).toBe('TOO_LONG');
    expect(lengthProblem('a'.repeat(120), LIMITS.title)).toBeNull();
    expect(lengthProblem('', LIMITS.description, false)).toBeNull();
  });

  it('keeps field-report dates within today and the 30 days before, on the Dhaka date', () => {
    expect(observedWindow(NOON_DHAKA)).toEqual({ min: '2026-11-20', max: '2026-12-20' });
    // 20:30 UTC on 19 Dec is already 20 Dec in Dhaka
    expect(observedWindow(new Date('2026-12-19T20:30:00Z')).max).toBe('2026-12-20');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    const report = draft({ kind: 'FIELD_REPORT', report_subject: 'ROAD' });
    expect(draftProblems({ ...report, observed_on: '2026-12-21' }, NOON_DHAKA).observed_on).toBe('INVALID');
    expect(draftProblems({ ...report, observed_on: '2026-11-19' }, NOON_DHAKA).observed_on).toBe('INVALID');
    expect(draftProblems({ ...report, observed_on: '2026-11-20' }, NOON_DHAKA)).toEqual({});
    expect(draftProblems({ ...report, report_subject: '' }, NOON_DHAKA).report_subject).toBe('REQUIRED');
  });

  it('sends a subject and a date only for field reports, and the photo flag', () => {
    const question = buildPost(draft({ report_subject: 'ROAD', observed_on: '2026-12-20' }), 'c1', false);
    expect(question).toMatchObject({ kind: 'QUESTION', report_subject: null, observed_on: null, with_images: false, client_id: 'c1' });
    const report = buildPost(draft({ kind: 'FIELD_REPORT', report_subject: 'ROAD', observed_on: '2026-12-20', title: '  Road open  ' }), 'c2', true);
    expect(report).toMatchObject({ report_subject: 'ROAD', observed_on: '2026-12-20', with_images: true, title: 'Road open' });
  });

  it('accepts only the photo types the server takes', () => {
    expect(photoProblem({ type: 'image/png', size: 10 }, 100)).toBeNull();
    expect(photoProblem({ type: 'image/gif', size: 10 }, 100)).toBe('TYPE');
    expect(photoProblem({ type: 'image/jpeg', size: 101 }, 100)).toBe('TOO_LARGE');
  });
});

describe('freshness', () => {
  it('words the age from the server value and labels stale only when the server says so', () => {
    expect(ageWords(t, 'en', { age_days: 0, stale: false, stale_after_days: 3 })).toBe('today');
    expect(ageWords(t, 'en', { age_days: 1, stale: false, stale_after_days: 3 })).toBe('1 day ago');
    expect(ageWords(t, 'en', { age_days: 5, stale: true, stale_after_days: 3 })).toBe('5 days ago');
    expect(ageWords(bn, 'bn', { age_days: 12, stale: true, stale_after_days: 7 })).toBe('১২ দিন আগে');
    expect(isStale({ age_days: 9, stale: false, stale_after_days: 30 })).toBe(false);
    expect(isStale({ age_days: 4, stale: true, stale_after_days: 3 })).toBe(true);
    expect(isStale(null)).toBe(false);
  });
});

const author = (user_id: string | null) => ({ user_id, display_name: 'X', verified_member: true, reviewed_this_place: false, is_you: false });
const post = (id: string, who: string | null = 'u1') => ({ id, author: author(who) }) as unknown as Post;
const reply = (id: string, accepted = false) => ({ id, author: author('u2'), is_accepted: accepted }) as unknown as Reply;

describe('list updates', () => {
  it('merges pages by id, replaces and removes in place', () => {
    expect(mergeById([post('a'), post('b')], [post('b'), post('c')]).map((p) => p.id)).toEqual(['a', 'b', 'c']);
    const changed = { ...post('b'), title: 'new' } as Post;
    expect(replaceById([post('a'), post('b'), post('c')], changed)[1]).toBe(changed);
    expect(removeById([post('a'), post('b')], 'a').map((p) => p.id)).toEqual(['b']);
  });

  it('removes everything a blocked person wrote, and nothing of deleted members by accident', () => {
    const items = [post('a', 'u1'), post('b', 'u9'), post('c', null), post('d', 'u1')];
    expect(removeAuthor(items, 'u1').map((p) => p.id)).toEqual(['b', 'c']);
  });

  it('moves the accepted label to one reply only', () => {
    const replies = [reply('r1', true), reply('r2'), reply('r3')];
    expect(markAccepted(replies, 'r3').map((r) => r.is_accepted)).toEqual([false, false, true]);
    expect(markAccepted(replies, null).every((r) => !r.is_accepted)).toBe(true);
    expect(markAccepted(replies, 'r1')[1]).toBe(replies[1]); // unchanged items keep their identity (memo)
  });
});

describe('share links', () => {
  const token = 'Ab_cd-EF0123456789abcdefGHIJKLMNOPQRSTUVWXy';

  it('puts the token in the fragment only', () => {
    const link = buildShareLink('https://abhijatri.example', 'p-abcde12345', token);
    const url = new URL(link);
    expect(url.pathname).toBe('/communities/join');
    expect(url.search).toBe('');
    expect(url.hash).toBe(`#p-abcde12345.${token}`);
    expect(parseShareFragment(url.hash)).toEqual({ slug: 'p-abcde12345', token });
  });

  it('refuses malformed fragments', () => {
    for (const bad of ['', '#', '#p-abc', '#.token', `#P-UPPER.${token}`, '#p-abcde12345.short', `#p-a b.${token}`, `#p-abcde12345.${token}<script>`]) {
      expect(parseShareFragment(bad), bad).toBeNull();
    }
  });
});

describe('in-memory cache', () => {
  it('belongs to one person, expires, evicts the oldest past 50 and clears on sign-out', () => {
    clearCommunityCache();
    cachePut('u1', 'detail:x', 1, 1000);
    expect(cacheGet('u1', 'detail:x', 60_000, 2000)).toBe(1);
    expect(cacheGet('u2', 'detail:x', 60_000, 2000)).toBeUndefined();
    expect(cacheGet('u1', 'detail:x', 500, 2000)).toBeUndefined();
    cachePut('u2', 'detail:y', 2, 3000); // another person: the first person's entries go
    expect(cacheGet('u1', 'detail:x', 60_000, 3000)).toBeUndefined();
    for (let i = 0; i < 60; i += 1) cachePut('u2', `k${i}`, i, 4000 + i);
    expect(cacheSize()).toBe(50);
    expect(cacheGet('u2', 'k0', 60_000, 5000)).toBeUndefined();
    expect(cacheGet('u2', 'k59', 60_000, 5000)).toBe(59);
    cacheDrop('k5');
    expect(cacheGet('u2', 'k55', 60_000, 5000)).toBeUndefined();
    clearCommunityCache();
    expect(cacheSize()).toBe(0);
  });
});

describe('saved feed for Back (CF 7.6)', () => {
  it('is kept five minutes and goes with every drop of its feed', () => {
    clearCommunityCache();
    const key = savedListKey('feed:sajek:');
    cachePut('u1', key, { items: [], nextCursor: null, spot: { y: 900, anchor: { id: 'p30', top: 120 } } }, 1000);
    expect(cacheGet('u1', key, SAVED_LIST_MS, 1000 + SAVED_LIST_MS)).toBeDefined();
    expect(cacheGet('u1', key, SAVED_LIST_MS, 1001 + SAVED_LIST_MS)).toBeUndefined();
    for (const prefix of ['feed:', 'feed:sajek']) {
      cachePut('u1', key, { items: [], nextCursor: null, spot: { y: 900, anchor: { id: 'p30', top: 120 } } }, 1000);
      cacheDrop(prefix); // after posting, reporting, blocking, withdrawing or accepting
      expect(cacheGet('u1', key, SAVED_LIST_MS, 1000)).toBeUndefined();
    }
    cachePut('u1', key, { items: [], nextCursor: null, spot: { y: 900, anchor: { id: 'p30', top: 120 } } }, 1000);
    cacheDrop('feed:bandarban');
    expect(cacheGet('u1', key, SAVED_LIST_MS, 1000)).toBeDefined();
    clearCommunityCache();
  });
});

describe('new posts found on return (CF 6.4, 7.6)', () => {
  const item = (id: string, replies = 0) => ({ id, replies });
  it('offers only the posts above the first one on screen, and updates the rest in place', () => {
    const shown = [item('p3'), item('p2'), item('p1')];
    const found = newAtTop(shown, { items: [item('p5'), item('p4'), item('p3', 2), item('p2')], next_cursor: 'c' });
    expect(found.fresh.map((x) => x.id)).toEqual(['p5', 'p4']);
    expect(found.gap).toBe(false);
    expect(found.shown).toEqual([item('p3', 2), item('p2'), item('p1')]); // same order, new reply count
  });
  it('finds nothing new when the first page starts with what is on screen', () => {
    const found = newAtTop([item('p2'), item('p1')], { items: [item('p2'), item('p1')], next_cursor: null });
    expect(found.fresh).toEqual([]);
  });
  it('marks a gap when more arrived than one page holds', () => {
    const page = { items: [item('p40'), item('p39')], next_cursor: 'c' };
    expect(newAtTop([item('p2'), item('p1')], page)).toMatchObject({ gap: true, fresh: page.items });
    expect(newAtTop([item('p2'), item('p1')], { ...page, next_cursor: null }).gap).toBe(false); // the page reaches the end: no gap
  });
});

describe('leaving the composer (CF 3.5)', () => {
  const here = { origin: 'https://abhijatri.app', path: '/communities/sajek/new' };
  const click = (href: string | null, over: Partial<LinkClick> = {}, link: Partial<NonNullable<LinkClick['link']>> = {}): LinkClick => ({
    button: 0,
    modified: false,
    defaultPrevented: false,
    link: href === null ? null : { href, target: '', download: false, ...link },
    ...over,
  });
  it('holds a plain click on a link to another page of the app', () => {
    expect(leavingTo(click('/trips'), here)).toBe('/trips');
    expect(leavingTo(click('/communities/sajek'), here)).toBe('/communities/sajek');
    expect(leavingTo(click('https://abhijatri.app/ledgers?x=1#top'), here)).toBe('/ledgers?x=1#top');
    expect(leavingTo(click('/communities/sajek/new#photos'), here)).toBeNull(); // same page
  });
  it('lets the browser handle new tabs, downloads, other sites and other buttons', () => {
    expect(leavingTo(click(null), here)).toBeNull();
    expect(leavingTo(click('/trips', { modified: true }), here)).toBeNull();
    expect(leavingTo(click('/trips', { button: 1 }), here)).toBeNull();
    expect(leavingTo(click('/trips', { defaultPrevented: true }), here)).toBeNull();
    expect(leavingTo(click('/trips', {}, { target: '_blank' }), here)).toBeNull();
    expect(leavingTo(click('/trips', {}, { target: '_self' }), here)).toBe('/trips');
    expect(leavingTo(click('/guide.pdf', {}, { download: true }), here)).toBeNull();
    expect(leavingTo(click('https://example.com/'), here)).toBeNull();
    expect(leavingTo(click('mailto:help@example.com'), here)).toBeNull();
  });
});

describe('words', () => {
  it('has both languages for every community error code the backend defines', () => {
    const errors = readFileSync(fileURLToPath(new URL('../../../../backend/app/errors.py', import.meta.url)), 'utf-8');
    const codes = [
      'COMMUNITY_MEMBERSHIP_REQUIRED', 'COMMUNITY_MUTED', 'BLOCKED_BY_AUTHOR', 'ACCOUNT_DELETION_BLOCKED', 'COMMUNITY_FULL', 'PRIVATE_COMMUNITY_LIMIT',
      'INVITATION_NOT_PENDING', 'FIELD_REPORT_DATE_INVALID', 'ALREADY_MEMBER', 'OWNER_MUST_TRANSFER', 'INVITATION_NOT_ALLOWED', 'DUPLICATE_OPEN_REPORT', 'SELF_MODERATION_FORBIDDEN',
    ];
    for (const code of codes) {
      expect(errors, `${code} is a backend code`).toMatch(new RegExp(`^\\s+"${code}": \\(\\s*\\d{3},`, 'm'));
      expect(KNOWN_ERROR_CODES, code).toContain(code);
      const error = new ApiError(409, code, 'server words');
      expect(communityError((b) => b, error)).not.toBe('server words');
      expect(communityError(t, error)).not.toBe(communityError((b) => b, error));
    }
  });

  it('a decision that takes something away names it on its button; the rest stay Confirm (#209)', () => {
    expect(confirmLabel(t, 'REJECT', 'POST')).toBe('Reject post');
    expect(confirmLabel(t, 'REJECT', 'REPLY')).toBe('Reject reply');
    expect(confirmLabel(t, 'DELETE', 'REPLY')).toBe('Delete reply');
    expect(confirmLabel(t, 'MUTE')).toBe('Mute member');
    expect(confirmLabel(t, 'REJECT_JOIN')).toBe('Reject request');
    expect(confirmLabel(t, 'PUBLISH', 'POST')).toBe('Confirm');
    expect(confirmLabel((b) => b, 'REJECT', 'POST')).toBe('পোস্টটি প্রকাশ করবেন না');
    for (const decision of PUNITIVE_DECISIONS) expect(confirmLabel(t, decision, 'POST'), decision).not.toBe('Confirm');
    for (const decision of ['PUBLISH', 'RESTORE', 'APPROVE_JOIN', 'UNMUTE']) expect(PUNITIVE_DECISIONS.has(decision), decision).toBe(false);
  });

  it('maps both verification codes to the same notice and falls back to the server message', () => {
    expect(communityError(t, new ApiError(403, 'VERIFICATION_REQUIRED', ''))).toBe(communityError(t, new ApiError(403, 'VERIFIED_MEMBER_REQUIRED', '')));
    expect(communityError(t, new ApiError(400, 'SOMETHING_NEW', 'Server sentence.'))).toBe('Server sentence.');
    expect(communityError(t, new ApiError(0, NETWORK_ERROR, ''))).toMatch(/connection/i);
    expect(communityError(t, new ApiError(429, 'RATE_LIMITED', '', undefined, [], 150))).toBe('Too many attempts. Try again in 3 minutes.');
  });

  it('puts server field errors and the date error on their fields', () => {
    const error = new ApiError(422, 'VALIDATION_FAILED', '', undefined, [{ field: 'title', code: 'TOO_SHORT' }, { field: 'body', code: 'REQUIRED' }]);
    expect(fieldErrors(t, error)).toEqual({ title: 'This is too short.', body: 'This is required.' });
    expect(fieldErrors(t, new ApiError(422, 'FIELD_REPORT_DATE_INVALID', '')).observed_on).toBeTruthy();
  });

  it('words a decision on reported content as keeping or confirming', () => {
    expect(decisionLabel(t, 'RESTORE', 'PUBLISHED', true)).toBe('Keep it, dismiss the report');
    expect(decisionLabel(t, 'HIDE', 'HIDDEN', true)).toBe('Keep it hidden');
    expect(decisionLabel(t, 'RESTORE', 'HIDDEN', true)).toBe('Restore');
  });

  it('lists the report reasons in the order of the backend, and the three that hide at once', () => {
    // Windows checkouts have CRLF line endings; the slice below looks for ")\n".
    const source = readFileSync(fileURLToPath(new URL('../../../../backend/app/report_reasons.py', import.meta.url)), 'utf-8').replace(/\r\n/g, '\n');
    const order = [...source.slice(source.indexOf('REASONS:'), source.indexOf(')\n')).matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(REPORT_REASONS.map((r) => r.code)).toEqual(order);
    expect(REPORT_REASONS.filter((r) => r.hidesAtOnce).map((r) => r.code).sort()).toEqual(['harassment', 'privacy', 'safety_misinformation']);
  });
});

describe('nothing stored on the device (CF-14)', () => {
  it('the service worker never matches a community or account path', () => {
    const sw = readFileSync(fileURLToPath(new URL('../../sw.ts', import.meta.url)), 'utf-8');
    expect(sw).not.toMatch(/communit/i);
    const patterns = [...sw.matchAll(/=\s*(\/\^[^\n]+?\/[a-z]*);/g)].map((m) => new Function(`return ${m[1]}`)() as RegExp);
    expect(patterns.length).toBeGreaterThan(0);
    for (const path of ['/api/v1/communities', '/api/v1/communities/p-abc/posts', '/api/v1/community-posts/1', '/api/v1/community-blocks', '/api/v1/me/deletion']) {
      for (const pattern of patterns) expect(pattern.test(path), `${pattern} ${path}`).toBe(false);
    }
  });

  it('the community code writes nothing to localStorage, IndexedDB or the Cache API', () => {
    const folder = fileURLToPath(new URL('.', import.meta.url));
    for (const name of ['CommunityPages.tsx', 'CommunityPost.tsx', 'CommunityComposer.tsx', 'CommunityModeration.tsx', 'CommunityManage.tsx', 'components.tsx', 'dialogs.tsx', 'logic.ts', 'useItemMenu.tsx']) {
      const code = readFileSync(`${folder}/${name}`, 'utf-8');
      expect(code, name).not.toMatch(/localStorage|indexedDB|caches\.|idb/);
      // the one hand-off across a sign-in (CF 3.8) is the only sessionStorage use, and it is removed on read
      if (name !== 'CommunityPages.tsx') expect(code, name).not.toMatch(/sessionStorage/);
    }
  });
});
