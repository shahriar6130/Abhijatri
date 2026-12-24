/**
 * Delete my account (Docs/api/API.md 5.27, decision CD-5). It happens at once and cannot be undone, so the page shows
 * what will happen, lists what has to be settled first, asks for the password, and needs the word DELETE typed.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { confirmPassword, deleteMyAccount, getDeletionStatus, type DeletionBlocker } from '../api/community';
import { Notice, inputClass } from '../components/auth/AccountUi';
import { SignInLink } from '../components/common/SignInLink';
import { ErrorState, LoadingState } from '../components/common/StatusViews';
import { useLanguage } from '../context/LanguageContext';
import { useSession } from '../context/SessionContext';
import { BLOCKER_LABEL, communityError } from '../features/community/text';

/**
 * The irreversible button is red, never the primary green (#135). One background utility only; the dark theme keeps
 * the light theme's red, because white text on the dark theme's lighter red is 2.9:1 (4.8:1 on this one).
 */
const DELETE_BUTTON =
  'inline-flex min-h-11 items-center justify-center self-start rounded-xl px-5 text-sm font-bold text-white bg-destructive hover:opacity-90 dark:bg-[oklch(0.577_0.245_27.325)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive disabled:cursor-not-allowed disabled:opacity-50';

export const AccountDeletionPage: React.FC = () => {
  const { t } = useLanguage();
  const { session, status, signOut } = useSession();
  const navigate = useNavigate();
  const [state, setState] = useState<{ can_delete: boolean; blockers: DeletionBlocker[] } | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setLoadError(null);
    getDeletionStatus().then(setState).catch(setLoadError);
  }, []);
  useEffect(() => {
    if (session.kind === 'member') load();
  }, [session.kind, load]);
  if (status === 'loading') return <LoadingState />;
  if (session.kind !== 'member') {
    return <div className="tonal-card p-5 max-w-xl"><SignInLink className="underline font-semibold">{t('সাইন ইন করুন', 'Sign in')}</SignInLink></div>;
  }
  const remove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (typed.trim() !== 'DELETE' || !password) return;
    setBusy(true);
    setError(null);
    try {
      await confirmPassword(password);
      await deleteMyAccount();
      await signOut().catch(() => undefined);
      navigate('/', { replace: true, state: { accountDeleted: true } });
    } catch (problem) {
      // A retry after a lost answer meets a closed account: the deletion went through.
      if (problem instanceof ApiError && (problem.code === 'ACCOUNT_DISABLED' || problem.code === 'AUTH_REQUIRED')) {
        await signOut().catch(() => undefined);
        navigate('/', { replace: true });
        return;
      }
      setError(communityError(t, problem));
      if (problem instanceof ApiError && problem.code === 'ACCOUNT_DELETION_BLOCKED') load();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-2xl flex flex-col gap-4 pb-12">
      <h1 className="text-3xl font-bold">{t('অ্যাকাউন্ট মুছুন', 'Delete my account')}</h1>
      <div className="tonal-card p-5 flex flex-col gap-2">
        <p className="font-semibold">{t('যা হবে:', 'What happens:')}</p>
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li>{t('আপনার নাম, ইমেইল, ফোন নম্বর, যাচাইয়ের কাগজ, পছন্দ, সংরক্ষিত ভ্রমণ ও বিজ্ঞপ্তি মুছে যাবে।', 'Your name, email, phone number, verification documents, preferences, saved trips and notifications are deleted.')}</li>
          <li>{t('প্রকাশিত রিভিউ, পোস্ট ও উত্তর থেকে যাবে, কিন্তু লেখক হিসেবে দেখাবে "মুছে ফেলা সদস্য"। আপনার রিভিউয়ের রেটিং আর গোনা হবে না।', 'Published reviews, posts and replies stay, but show "Deleted member" as the author. Your reviews no longer count in ratings.')}</li>
          <li>{t('অপেক্ষমাণ রিভিউ ও পোস্ট প্রত্যাহার হবে। আপনার প্রাইভেট কমিউনিটি একজন মডারেটরের কাছে যাবে, নইলে আর্কাইভ হবে।', 'Pending reviews and posts are withdrawn. Your private communities pass to a moderator, or are archived.')}</li>
          <li>{t('খরচের খাতার হিসাব বদলাবে না; আপনার নাম "সাবেক অংশগ্রহণকারী" হবে।', 'Ledger balances do not change; you appear as "Former participant".')}</li>
          <li>{t('এটি সঙ্গে সঙ্গে হয় এবং ফেরানো যায় না।', 'It happens at once and cannot be undone.')}</li>
        </ul>
      </div>
      {!state && !loadError && <LoadingState />}
      {loadError !== null && <ErrorState error={loadError} onRetry={load} />}
      {state && !state.can_delete && (
        <Notice tone="error">
          <p className="font-semibold">{t('আগে এগুলো মেটাতে হবে:', 'First settle these:')}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {state.blockers.map((b) => (
              <li key={b.code}>
                {t(BLOCKER_LABEL[b.code][0], BLOCKER_LABEL[b.code][1])}
                {b.tours.length > 0 && (
                  <ul className="list-disc pl-5">
                    {b.tours.map((tour) => <li key={tour.public_id}><Link to={`/tours/${tour.public_id}`} className="underline">{tour.title}</Link></li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {state?.can_delete && (
        <form className="tonal-card p-5 flex flex-col gap-3" onSubmit={(e) => void remove(e)}>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">{t('পাসওয়ার্ড', 'Password')}</span>
            <input type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">{t('নিশ্চিত করতে DELETE লিখুন', 'Type DELETE to confirm')}</span>
            <input className={inputClass} value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          </label>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="submit" disabled={busy || typed.trim() !== 'DELETE' || !password} className={DELETE_BUTTON}>
            {busy ? t('মোছা হচ্ছে…', 'Deleting…') : t('চিরতরে মুছে ফেলুন', 'Delete permanently')}
          </button>
        </form>
      )}
    </div>
  );
};
