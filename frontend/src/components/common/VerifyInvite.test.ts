/** #197: the Overview card: who sees which card, and the 7-day snooze that stops after three closes. */
import { describe, expect, it } from 'vitest';
import { dismissInvite, inviteCard, inviteSnoozed, readInvite } from './VerifyInvite';
import type { VerificationMine } from '../../types';

const now = new Date('2026-12-23T10:00:00Z');
const mine = (over: Partial<VerificationMine> = {}): VerificationMine => ({
  verified_member: false, verification: null, attributes: null, emergency_contact: null, email_verified: true, cooldown_until: null, banned_until: null, case: null, ...over,
});
const openCase = (state: string, steps: Record<string, boolean> = {}) => ({ state, required_steps: ['eligibility', 'personal', 'phone'], steps }) as unknown as VerificationMine['case'];

describe('inviteCard', () => {
  it('invites an unverified member with no application', () => {
    expect(inviteCard(mine())).toEqual({ kind: 'invite' });
  });
  it('shows nothing to a Verified Member, or while a ban, cooldown or revocation stands', () => {
    expect(inviteCard(mine({ verified_member: true }))).toBeNull();
    expect(inviteCard(mine({ banned_until: '2027-01-01' }))).toBeNull();
    expect(inviteCard(mine({ cooldown_until: '2027-01-01' }))).toBeNull();
    expect(inviteCard(mine({ verification: { state: 'revoked', decided_at: null, renewal_due_at: null } }))).toBeNull();
  });
  it('shows an open application\'s state instead of the invitation', () => {
    expect(inviteCard(mine({ case: openCase('draft', { eligibility: true, personal: true }) }))).toEqual({ kind: 'continue', done: 2, total: 3 });
    expect(inviteCard(mine({ case: openCase('in_review') }))).toEqual({ kind: 'review' });
    expect(inviteCard(mine({ case: openCase('needs_clarification') }))).toEqual({ kind: 'answer' });
    expect(inviteCard(mine({ case: openCase('withdrawn') }))).toEqual({ kind: 'invite' });
  });
});

describe('snooze', () => {
  it('a close hides it for 7 days, then it returns', () => {
    const once = dismissInvite(null, now);
    expect(once.count).toBe(1);
    expect(inviteSnoozed(once, new Date('2026-12-30T09:59:00Z'))).toBe(true);
    expect(inviteSnoozed(once, new Date('2026-12-30T10:01:00Z'))).toBe(false);
  });
  it('after the third close it stays hidden', () => {
    const third = dismissInvite(dismissInvite(dismissInvite(null, now), now), now);
    expect(inviteSnoozed(third, new Date('2027-06-01T00:00:00Z'))).toBe(true);
  });
  it('ignores broken stored values', () => {
    expect(readInvite('not json')).toBeNull();
    expect(readInvite('{"count":"x"}')).toBeNull();
    expect(readInvite(JSON.stringify({ until: '2026-12-30T10:00:00Z', count: 1 }))).toEqual({ until: '2026-12-30T10:00:00Z', count: 1 });
  });
});
