import React, { useState } from 'react';
import { playHandoff, useEnterApp } from '../components/common/HandoffCurtain';
import { sharedDestinationList } from '../hooks/useDestinationCatalog';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, LogOut, UserRound } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useSession } from '../context/SessionContext';
import { GUEST_NAME_MAX, normalizeGuestName } from '../api/guests';
import { LoadingState, SlowNetworkHint } from '../components/common/StatusViews';
import { buttonVariants } from '@/components/ui/button';
import { inputClass } from '../components/auth/AccountUi';
import { useGuardedSignOut } from '../components/reviews/useGuardedSignOut';

/**
 * Guest entry (Review.md 3.2 step 1): the guest gives a name, which stays on this device for 30 days
 * after the last visit, and then goes straight to the app (`/overview`). The name and the browser's
 * guest tag such as `1C669-J0TDY` (Guest-Identity-and-Visits 3.3) show in the header's user card.
 *
 * This is an entry point, never a gate: every app route still opens directly for guests.
 */
// shadcn Button variants. Text may contain a person's name of any length; Button wraps it.
const primaryButton = buttonVariants({ size: 'lg' });
const outlineButton = buttonVariants({ variant: 'outline', size: 'lg' });

export const GuestEntryPage: React.FC = () => {
  const { t } = useLanguage();
  const { session, status, setGuestName } = useSession();
  // A member with unsent review drafts is asked first whether to keep them (guideline 6.7).
  const guardedSignOut = useGuardedSignOut();
  const navigate = useNavigate();
  const enterApp = useEnterApp();
  const storedName = session.kind === 'guest' ? session.displayName : null;
  const guestTag = session.kind === 'guest' ? session.guestTag : null;

  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizeGuestName(name)) {
      setError(t('আপনার নাম লিখুন।', 'Please enter your name.'));
      return;
    }
    setError(null);
    // Same hand-over as signing in: fade out, "Loading… hang tight", then the dashboard fades in.
    void playHandoff(() => {
      setGuestName(name);
      navigate('/overview', { replace: true });
    }, sharedDestinationList());
  };

  const tagBadge = guestTag && (
    <p className="inline-flex items-center gap-2 text-sm font-semibold text-forest-container dark:text-neon-lime">
      <UserRound size={16} aria-hidden="true" />
      {t('আপনি অতিথি', 'You are Guest')}{' '}
      <code className="px-1.5 py-0.5 rounded-sm bg-surface-container dark:bg-dark-surface-2 font-mono tracking-wide">{guestTag}</code>
    </p>
  );

  // Until the server says who this is, show neither the guest form nor the member choice.
  if (status === 'loading') return <LoadingState />;

  // A signed-in member cannot be a guest at the same time: the server keeps treating this browser
  // as the member while the session cookie exists. Offer the two honest choices instead of a guest
  // form that could never take effect.
  if (session.kind === 'member') {
    const leaveAccount = async () => {
      setLeaving(true);
      try {
        await guardedSignOut.request(); // the page then re-renders as a guest and shows the name form
      } finally {
        setLeaving(false);
      }
    };
    return (
      <div className="max-w-md mx-auto px-4 sm:px-6 py-4 lg:py-[clamp(0.5rem,2vh,1.5rem)] flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl sm:text-3xl font-bold font-title text-on-surface dark:text-on-dark">
            {t('অতিথি হিসেবে প্রবেশ', 'Continue as a guest')}
          </h1>
          <p className="text-sm text-on-surface-variant dark:text-on-dark-muted wrap-anywhere">
            {t(
              `আপনি ${session.displayName} হিসেবে সাইন ইন করা আছেন। অতিথি হতে হলে আগে সাইন আউট করতে হবে; সাইন আউটের পর আপনার রিভিউ ও অ্যাকাউন্ট আগের মতোই থাকবে।`,
              `You are signed in as ${session.displayName}. To use guest mode, sign out first; your account and reviews stay as they are.`,
            )}
          </p>
        </div>
        <div className="tonal-card p-6 flex flex-col gap-3">
          <Link
            to="/overview"
            onClick={enterApp()}
            className={primaryButton}
          >
            {t(`${session.displayName} হিসেবে চালিয়ে যান`, `Continue as ${session.displayName}`)}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => void leaveAccount()}
            disabled={leaving}
            aria-busy={leaving}
            className={outlineButton}
          >
            <LogOut size={16} aria-hidden="true" />
            {leaving ? t('সাইন আউট হচ্ছে…', 'Signing out…') : t('সাইন আউট করে অতিথি হিসেবে চালিয়ে যান', 'Sign out and continue as a guest')}
          </button>
          <SlowNetworkHint active={leaving} />
        </div>
        {guardedSignOut.dialog}
      </div>
    );
  }

  if (!storedName) {
    return (
      <div className="max-w-md mx-auto px-4 sm:px-6 py-4 lg:py-[clamp(0.5rem,2vh,1.5rem)] flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl sm:text-3xl font-bold font-title text-on-surface dark:text-on-dark">
            {t('অতিথি হিসেবে প্রবেশ', 'Continue as a guest')}
          </h1>
          <p className="text-sm text-on-surface-variant dark:text-on-dark-muted wrap-anywhere">
            {t(
              'কোনো অ্যাকাউন্ট লাগবে না। নামটি শুধু এই ডিভাইসে ৩০ দিন থাকে; সার্ভারে পাঠানো হয় না।',
              'No account needed. Your name stays on this device for 30 days and is never sent to the server.',
            )}
          </p>
          {tagBadge}
        </div>
        <form onSubmit={handleSubmit} noValidate className="tonal-card p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="guest-name" className="text-xs font-bold text-on-surface-variant dark:text-on-dark-muted">
              {t('আপনার নাম', 'Your name')}
            </label>
            <input
              id="guest-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={GUEST_NAME_MAX}
              autoComplete="nickname"
              autoFocus
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'guest-name-error' : undefined}
              // Same field style as the sign-in and account forms, so the border shows in both themes.
              className={inputClass}
            />
            {error && (
              <p id="guest-name-error" className="text-xs text-error-alert dark:text-red-400">
                {error}
              </p>
            )}
          </div>
          <button
            type="submit"
            className={primaryButton}
          >
            {t('প্রবেশ করুন', 'Continue')}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </form>
      </div>
    );
  }

  // A guest who already has a name goes straight to the app: the welcome panel and review guide that
  // used to show here were removed (owner, 30 Nov 2026).
  return <Navigate to="/overview" replace />;
};
