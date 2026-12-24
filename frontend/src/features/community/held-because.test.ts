/** #215: queue cards say why an item is held, and a decision says what was done. */
import { describe, expect, it } from 'vitest';
import type { QueueItem } from '../../api/community';
import { decidedMessage, heldBecause } from './text';

const en = (_bn: string, english: string) => english;
const post = (over: Record<string, unknown> = {}) => ({ kind: 'QUESTION', report_subject: null, media: [], ...over }) as unknown as QueueItem['content'];
const reply = { post_id: 'p' } as unknown as QueueItem['content'];
const item = (over: Partial<QueueItem>): Pick<QueueItem, 'reason' | 'reports' | 'flags' | 'content'> => ({ reason: 'PRE_MODERATION', reports: [], flags: [], content: post(), ...over });
const words = (pairs: readonly (readonly [string, string])[]) => pairs.map((pair) => pair[1]);

describe('heldBecause', () => {
  it('names the rule that held a new post', () => {
    expect(words(heldBecause(item({ content: post({ report_subject: 'SAFETY' }) })))).toEqual(['Safety report']);
    expect(words(heldBecause(item({ content: post({ report_subject: 'CLOSURE', media: [{ id: 'm' }] }) })))).toEqual(['Closure report', 'Has photos']);
    expect(words(heldBecause(item({ flags: ['PHONE_NUMBER'] })))).toEqual(['May contain a phone number']);
  });
  it('says "New poster here" only when no other rule applies', () => {
    expect(words(heldBecause(item({})))).toEqual(['New poster here']);
  });
  it('counts reports, for posts and replies', () => {
    const reports = [{ id: '1', reason: 'SPAM', details: null, created_at: '' }, { id: '2', reason: 'SPAM', details: null, created_at: '' }];
    expect(words(heldBecause(item({ reason: 'REPORTED', reports, content: reply })))).toEqual(['Reported (2)']);
    expect(words(heldBecause(item({ reason: 'AUTO_HIDDEN', reports: reports.slice(0, 1) })))).toEqual(['Reported (1)']);
  });
});

describe('decidedMessage', () => {
  it('says what was done, to which post, and why', () => {
    expect(decidedMessage(en, 'PUBLISH', 'Road to Jaflong open', undefined, 'en')).toBe('Published “Road to Jaflong open”.');
    expect(decidedMessage(en, 'REJECT', 'Cheap tickets!!', { code: 'SPAM', bn: 'স্প্যাম', en: 'Spam' }, 'en')).toBe('Rejected “Cheap tickets!!”: Spam.');
    expect(decidedMessage(en, 'HIDE', null, undefined, 'en')).toBe('Reply hidden.');
  });
});
