import React, { useCallback, useEffect, useState } from 'react';
import { Scale } from 'lucide-react';
import { getMyAppeals, submitAppeal, withdrawAppeal } from '../api/account';
import { Notice, accountErrorMessage, linkClass, primaryButtonClass } from '../components/auth/AccountUi';
import { DecisionDetails } from '../components/common/DecisionDetails';
import { LoadingState, AccountNeedsConnection } from '../components/common/StatusViews';
import { useLanguage } from '../context/LanguageContext';
import { useSession } from '../context/SessionContext';
import type { AppealView, AppealableDecision } from '../types';
import { formatNumber, formatTimestamp, pick } from '../utils/format';
import { SignInLink } from '../components/common/SignInLink';

/**
 * The API's `label` for an appealable decision is a machine string ("review rejected", "enforcement
 * taken_down"; backend admin/cases.py appealable_decisions), so it is shown as words in the page
 * language instead (M1-23). An unknown one falls back to the kind of decision.
 */
const DECISION_TEXT: Record<string, [string, string]> = {
  'review rejected': ['আপনার রিভিউ প্রত্যাখ্যাত হয়েছে', 'Your review was rejected'],
  'review hidden': ['আপনার রিভিউ লুকানো হয়েছে', 'Your review was hidden'],
  'verification rejected': ['আপনার যাচাইয়ের আবেদন প্রত্যাখ্যাত হয়েছে', 'Your verification was rejected'],
  'enforcement taken_down': ['আপনার কনটেন্ট সরিয়ে নেওয়া হয়েছে', 'Your content was taken down'],
  'enforcement removed': ['আপনার কনটেন্ট মুছে ফেলা হয়েছে', 'Your content was removed'],
  'enforcement open': ['আপনার কনটেন্টের বিরুদ্ধে ব্যবস্থার মামলা খোলা হয়েছে', 'An enforcement case about your content is open'],
  // Community decisions (backend app/community/appeals.py: "community {post|reply} {status}").
  'community post rejected': ['কমিউনিটিতে আপনার পোস্ট প্রকাশ করা হয়নি', 'Your community post was not published'],
  'community post hidden': ['কমিউনিটিতে আপনার পোস্ট লুকানো হয়েছে', 'Your community post was hidden'],
  'community post deleted': ['কমিউনিটিতে আপনার পোস্ট সরানো হয়েছে', 'Your community post was removed'],
  'community reply hidden': ['কমিউনিটিতে আপনার উত্তর লুকানো হয়েছে', 'Your community reply was hidden'],
  'community reply deleted': ['কমিউনিটিতে আপনার উত্তর সরানো হয়েছে', 'Your community reply was removed'],
};
const TARGET_TEXT: Record<AppealableDecision['target_type'], [string, string]> = {
  moderation_action: ['মডারেশনের সিদ্ধান্ত', 'A moderation decision'],
  enforcement_case: ['ব্যবস্থা গ্রহণের সিদ্ধান্ত', 'An enforcement decision'],
  verification_case: ['যাচাইয়ের সিদ্ধান্ত', 'A verification decision'],
  community_action: ['কমিউনিটির সিদ্ধান্ত', 'A community decision'],
};
const decisionText = (decision: AppealableDecision): [string, string] =>
  DECISION_TEXT[decision.label] ?? TARGET_TEXT[decision.target_type] ?? ['একটি সিদ্ধান্ত', 'A decision'];

const STATE_TEXT: Record<AppealView['state'], [string, string]> = {
  received: ['গৃহীত', 'Received'],
  in_review: ['পর্যালোচনা চলছে', 'Under review'],
  upheld: ['মূল সিদ্ধান্ত বহাল', 'Original decision stands'],
  overturned: ['মূল সিদ্ধান্ত বাতিল', 'Original decision reversed'],
  withdrawn: ['প্রত্যাহার', 'Withdrawn'],
};

/** Appeal a decision on your own content or account within 30 days (Moderation spec 6.5). */
export const AppealsPage: React.FC = () => {
  const { t, language } = useLanguage();
  const { session, status, refresh } = useSession();
  const [data, setData] = useState<{ appeals: AppealView[]; appealable: AppealableDecision[] } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getMyAppeals());
    } catch (error) {
      setMessage({ tone: 'error', text: accountErrorMessage(error, t) });
    }
  }, [t]);

  useEffect(() => {
    if (session.kind === 'member') void load();
  }, [session.kind, load]);

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      setMessage({ tone: 'success', text: done });
      await load();
    } catch (error) {
      setMessage({ tone: 'error', text: accountErrorMessage(error, t) });
    } finally {
      setBusy(false);
    }
  };

  if (status === 'loading') return <LoadingState />; // still reading the session

  if (status === 'unreachable') return <AccountNeedsConnection onRetry={() => void refresh()} />;
  if (session.kind !== 'member') {
    return (
      <div className="max-w-xl py-6">
        <Notice tone="info">
          {t('আপিল করতে সাইন ইন করুন।', 'Sign in to appeal a decision.')} <SignInLink className={linkClass}>{t('সাইন ইন', 'Sign in')}</SignInLink>
        </Notice>
      </div>
    );
  }

  const openDecisions = data?.appealable.filter((d) => d.open) ?? [];

  return (
    <div className="flex flex-col gap-5 pb-12">
      <h1 className="text-2xl font-bold font-title text-on-surface dark:text-on-dark">{t('আপিল', 'Appeals')}</h1>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold font-title">{t('আপিলযোগ্য সিদ্ধান্ত', 'Decisions you can appeal')}</h2>
        {data && openDecisions.length === 0 && <p className="text-sm text-on-surface-variant dark:text-on-dark-muted">{t('এখন কোনো আপিলযোগ্য সিদ্ধান্ত নেই।', 'Nothing to appeal right now.')}</p>}
        {openDecisions.map((decision) => (
          <div key={decision.target_id} className="tonal-card p-4 flex flex-col gap-2">
            <p className="text-sm font-bold">{t(...decisionText(decision))}</p>
            {decision.decision && (
              <blockquote className="border-s-4 border-forest-primary/50 ps-3 text-sm flex flex-col gap-0.5">
                <DecisionDetails about={{ subject: decision.subject, decision: decision.decision, reason: decision.reason ?? null, note: decision.note ?? null }} />
                {decision.subject?.community && <span><span className="font-semibold">{t('কমিউনিটি', 'Community')}:</span> {pick(language, decision.subject.community.name_bn, decision.subject.community.name_en)}</span>}
              </blockquote>
            )}
            <p className="text-xs text-on-surface-variant dark:text-on-dark-muted">
              {t('সিদ্ধান্ত', 'Decided')}: {formatTimestamp(decision.decided_at, language)} · {t('শেষ সময়', 'Deadline')}: {formatTimestamp(decision.deadline_at, language)}
            </p>
            <label htmlFor={`reason-${decision.target_id}`} className="text-xs font-bold">{t('কেন সিদ্ধান্তটি ভুল (কমপক্ষে ১০ অক্ষর)', 'Why the decision is wrong (at least 10 characters)')}</label>
            <textarea
              id={`reason-${decision.target_id}`}
              rows={3}
              maxLength={1000}
              value={drafts[decision.target_id] ?? ''}
              onChange={(e) => setDrafts({ ...drafts, [decision.target_id]: e.target.value })}
              aria-describedby={`reason-count-${decision.target_id}`}
              className="rounded-xl p-3 bg-surface-sage/40 dark:bg-dark-surface-2"
            />
            {(() => {
              // The button stays disabled below 10 characters; say why instead of leaving it silent.
              const length = [...(drafts[decision.target_id] ?? '').trim()].length;
              return (
                <p id={`reason-count-${decision.target_id}`} aria-live="polite" className={`text-xs ${length > 0 && length < 10 ? 'text-amber-800 dark:text-amber-300' : 'text-on-surface-variant dark:text-on-dark-muted'}`}>
                  {length < 10
                    ? t(`আরও ${formatNumber(10 - length, language)}টি অক্ষর লিখুন (${formatNumber(length, language)}/১০০০)`, `${10 - length} more character${10 - length === 1 ? '' : 's'} needed (${length}/1000)`)
                    : t(`${formatNumber(length, language)}/১০০০`, `${length}/1000`)}
                </p>
              );
            })()}
            <button
              type="button"
              disabled={busy || (drafts[decision.target_id] ?? '').trim().length < 10}
              className={`${primaryButtonClass} px-5 self-start`}
              onClick={() => void run(() => submitAppeal(decision.target_type, decision.target_id, (drafts[decision.target_id] ?? '').trim()), t('আপিল জমা হয়েছে।', 'Appeal submitted.'))}
            >
              <Scale size={16} aria-hidden="true" />
              {t('আপিল করুন', 'Appeal')}
            </button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold font-title">{t('আমার আপিল', 'My appeals')}</h2>
        {data?.appeals.length === 0 && <p className="text-sm text-on-surface-variant dark:text-on-dark-muted">{t('কোনো আপিল নেই।', 'No appeals.')}</p>}
        {data?.appeals.map((appeal) => (
          <div key={appeal.id} className="tonal-card p-4 flex flex-col gap-1 text-sm">
            <p className="font-bold">
              #{appeal.reference} · {t(...STATE_TEXT[appeal.state])}
            </p>
            <p className="text-xs text-on-surface-variant dark:text-on-dark-muted">{appeal.reason}</p>
            {appeal.decision_note && <p className="text-xs">{t('সিদ্ধান্তের কারণ', 'Reason for the decision')}: {appeal.decision_note}</p>}
            {(appeal.state === 'received' || appeal.state === 'in_review') && (
              <button type="button" disabled={busy} className={`${linkClass} text-xs self-start`} onClick={() => void run(() => withdrawAppeal(appeal.id), t('প্রত্যাহার করা হয়েছে।', 'Withdrawn.'))}>
                {t('প্রত্যাহার করুন', 'Withdraw')}
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  );
};
