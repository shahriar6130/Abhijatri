import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, X } from 'lucide-react';
import { getMyVerification } from '../../api/account';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import type { VerificationMine } from '../../types';
import { localDigits } from '../../utils/format';
import { readStored, writeStored } from '../../utils/safeStorage';
import { buttonVariants } from '@/components/ui/button';

/**
 * #197: tells a signed-in member who is not verified what a Verified Member check unlocks, on Overview.
 * Closing it hides it for 7 days; after the third close it stays away and only the quiet hints remain
 * (the sidebar marks, the gates inside Community and Tours). Kept on this device, per account (owner, 23 Dec 2026).
 * An open application shows its state instead, and that card is not dismissible.
 */
export const SNOOZE_DAYS = 7;
export const MAX_DISMISSALS = 3;
export type InviteMemory = { until: string; count: number };

export const inviteKey = (userId: string) => `abhijatri_verify_invite:${userId}`;

export function readInvite(raw: string | null): InviteMemory | null {
  try {
    const value = raw ? JSON.parse(raw) as Partial<InviteMemory> : null;
    return value && typeof value.until === 'string' && typeof value.count === 'number' ? { until: value.until, count: value.count } : null;
  } catch { return null; }
}

export function inviteSnoozed(memory: InviteMemory | null, now: Date): boolean {
  if (!memory) return false;
  return memory.count >= MAX_DISMISSALS || new Date(memory.until).getTime() > now.getTime();
}

export function dismissInvite(memory: InviteMemory | null, now: Date): InviteMemory {
  return { count: (memory?.count ?? 0) + 1, until: new Date(now.getTime() + SNOOZE_DAYS * 24 * 60 * 60 * 1000).toISOString() };
}

export type InviteCard =
  | { kind: 'invite' }
  | { kind: 'continue'; done: number; total: number }
  | { kind: 'review' }
  | { kind: 'answer' };

/** Which card, if any: none for Verified Members, for a ban or cooldown, or for a revoked verification. */
export function inviteCard(mine: VerificationMine | null): InviteCard | null {
  if (!mine || mine.verified_member) return null;
  const open = mine.case;
  if (open?.state === 'draft') {
    return { kind: 'continue', done: open.required_steps.filter((name) => open.steps[name]).length, total: open.required_steps.length };
  }
  if (open && ['submitted', 'in_review', 'escalated'].includes(open.state)) return { kind: 'review' };
  if (open?.state === 'needs_clarification') return { kind: 'answer' };
  if (mine.banned_until || mine.cooldown_until || mine.verification?.state === 'revoked') return null;
  return { kind: 'invite' };
}

export const VerifyInvite: React.FC = () => {
  const { t, language } = useLanguage();
  const { session, isVerifiedMember } = useSession();
  const userId = session.kind === 'member' ? session.userId : null;
  const [mine, setMine] = useState<VerificationMine | null>(null);
  const [memory, setMemory] = useState<InviteMemory | null>(null);

  useEffect(() => {
    if (!userId || isVerifiedMember) { setMine(null); return undefined; }
    setMemory(readInvite(readStored(inviteKey(userId))));
    let live = true;
    getMyVerification().then((value) => { if (live) setMine(value); }).catch(() => undefined); // quiet: this card is optional
    return () => { live = false; };
  }, [userId, isVerifiedMember]);

  const card = isVerifiedMember ? null : inviteCard(mine);
  if (!userId || !card || (card.kind === 'invite' && inviteSnoozed(memory, new Date()))) return null;

  const n = (value: number) => localDigits(String(value), language);
  const close = () => {
    const next = dismissInvite(memory, new Date());
    writeStored(inviteKey(userId), JSON.stringify(next));
    setMemory(next);
    document.getElementById('content')?.focus({ preventScroll: true }); // the card is gone; keep focus in the page
  };
  const text = card.kind === 'invite'
    ? {
      title: t('যাচাইকৃত সদস্য হোন', 'Become a Verified Member'),
      body: t('পরিচয় যাচাই হলে আপনি ট্যুর তৈরি করতে ও যোগ দিতে, কমিউনিটিতে পোস্ট করতে পারবেন, আর আপনার রিভিউ কমিউনিটি রেটিংয়ে গোনা হবে।', 'With a verified identity you can create and join tours and post in Community, and your reviews count towards the Community Rating.'),
      action: t('যাচাই শুরু করুন', 'Get verified'),
    }
    : card.kind === 'continue'
      ? {
        title: t('আপনার আবেদন চালিয়ে যান', 'Continue your application'),
        body: t(`${n(card.total)}টি ধাপের ${n(card.done)}টি সম্পন্ন। খসড়া সংরক্ষিত আছে।`, `${card.done} of ${card.total} steps done. Your draft is saved.`),
        action: t('চালিয়ে যান', 'Continue'),
      }
      : card.kind === 'review'
        ? {
          title: t('আবেদন পর্যালোচনায় আছে', 'Your application is under review'),
          body: t('একজন মডারেটর সাধারণত ৪৮ ঘণ্টার মধ্যে দেখেন। সিদ্ধান্ত হলে নোটিফিকেশন ও ইমেইল পাবেন।', 'A moderator usually reviews it within 48 hours. You get a notification and an email when it is decided.'),
          action: t('আবেদন দেখুন', 'View application'),
        }
        : {
          title: t('আপনার উত্তর দরকার', 'Your answer is needed'),
          body: t('মডারেটর আপনার আবেদন নিয়ে একটি প্রশ্ন করেছেন।', 'A moderator has a question about your application.'),
          action: t('উত্তর দিন', 'Answer'),
        };

  return (
    <section aria-labelledby="verify-invite-title" className="relative rounded-xl border border-forest-primary/30 bg-forest-primary/5 dark:bg-neon-lime/5 dark:border-neon-lime/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3">
      <BadgeCheck size={28} className="text-forest-primary dark:text-neon-lime shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-0 pe-10 sm:pe-0">
        <h2 id="verify-invite-title" className="font-bold">{text.title}</h2>
        <p className="text-sm text-on-surface-variant dark:text-on-dark-muted">{text.body}</p>
      </div>
      <Link to="/verify" className={`${buttonVariants({ size: 'lg' })} self-start sm:self-center shrink-0`}>{text.action}</Link>
      {card.kind === 'invite' && (
        <button
          type="button" onClick={close}
          aria-label={t('এখন নয়: যাচাইয়ের আমন্ত্রণ বন্ধ করুন', 'Not now: close the verification invitation')}
          className="absolute top-2 end-2 size-11 inline-flex items-center justify-center rounded-full hover:bg-surface-container focus-visible:ring-2 focus-visible:ring-ring sm:static sm:order-last"
        ><X size={18} aria-hidden="true" /></button>
      )}
    </section>
  );
};
