import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Compass, Lock } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { buttonVariants } from '@/components/ui/button';
import { formatNumber } from '../../utils/format';
import { useGuardedSignOut } from '../reviews/useGuardedSignOut';
import { useMedia } from '../../hooks/useMedia';
import { PreferenceToggles } from './PreferenceToggles';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
  /** Unsent review drafts on this device, shown on "Write a review" (R15). */
  unsentDrafts?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose, unsentDrafts = 0 }) => {
  const { language, t } = useLanguage();
  const { session, status, isVerifiedMember } = useSession();
  // Warns first when a member has unsent review drafts on this device (guideline 6.7).
  const guardedSignOut = useGuardedSignOut();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // The Reviews group opens by itself whenever one of its pages is showing.
  const inReviews = pathname.startsWith('/reviews') || pathname.startsWith('/account/reviews');
  const [reviewsOpen, setReviewsOpen] = useState(inReviews);
  useEffect(() => {
    if (inReviews) setReviewsOpen(true);
  }, [inReviews]);

  // M1-15: below lg the sidebar is a drawer. Closed, it is out of reach (inert, hidden from screen
  // readers) so Tab goes straight to the page; opened, focus moves into it, Escape closes it, and focus
  // goes back to the control that opened it (the menu button).
  const wide = useMedia('(min-width: 1024px)');
  const drawerClosed = !wide && !isOpen;
  const drawerOpen = !wide && Boolean(isOpen);
  const aside = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = useRef(onClose); // the layout passes a new function each render
  close.current = onClose;
  useEffect(() => {
    if (!drawerOpen) return undefined;
    opener.current = document.activeElement as HTMLElement | null;
    aside.current?.querySelector<HTMLElement>('nav a, nav button')?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // Back to the menu button however it closed (Escape, the backdrop, a link): focus must not stay
      // in the drawer once it is out of reach.
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    };
  }, [drawerOpen]);

  const handleSignOut = (everywhere = false) => {
    void guardedSignOut.request(() => {
      onClose?.();
      navigate('/');
    }, everywhere);
  };

  // Text-only menu: the icons beside every item were decoration (owner's UI checks, 30 Nov 2026).
  type NavChild = { to: string; labelBn: string; labelEn: string; count?: number };
  const navItems: { to: string; labelBn: string; labelEn: string; soon?: boolean; verifiedOnly?: boolean; children?: NavChild[] }[] = [
    {
      to: '/overview',
      labelBn: 'সারসংক্ষেপ',
      labelEn: 'Overview',
    },
    {
      to: '/destinations',
      labelBn: 'গন্তব্য ও গাইড',
      labelEn: 'Destinations & Guides',
    },
    {
      to: '/planner',
      labelBn: 'খরচ পরিকল্পনা',
      labelEn: 'Cost Planner',
    },
    {
      to: '/offline-packs',
      labelBn: 'অফলাইন প্যাক',
      labelEn: 'Offline Packs',
    },
    {
      to: '/trips',
      labelBn: 'সংরক্ষিত ভ্রমণ',
      labelEn: 'Saved Trips',
    },
    {
      to: '/tours',
      labelBn: 'ট্যুর ও ট্যুরমেটস',
      labelEn: 'Tours & TourMates',
      verifiedOnly: true, // #197: browsing is open; creating and joining need a Verified Member check
    },
    // Cost Splitter: signed-in Members only (design 8.2).
    ...(session.kind === 'member' ? [{ to: '/ledgers', labelBn: 'খরচের খাতা', labelEn: 'Ledgers' }] : []),
    // Community: signed-in Members only; guests can read nothing there (Community-Frontend 4.2, CM 3).
    ...(session.kind === 'member' ? [{ to: '/communities', labelBn: 'কমিউনিটি', labelEn: 'Community', verifiedOnly: true }] : []),
    {
      to: '/reviews',
      labelBn: 'রিভিউ',
      labelEn: 'Reviews',
      children: [
        { to: '/reviews/write', labelBn: 'রিভিউ লিখুন', labelEn: 'Write a review', count: unsentDrafts },
        // A member finds their reviews in a list; only a guest, who has no account, needs the
        // review ID and receipt (Phase 1 update 4, Decisions 2026-11-11).
        { to: '/account/reviews', labelBn: 'আমার রিভিউ', labelEn: 'My reviews' },
      ],
    },
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar Container */}
      <aside
        ref={aside}
        {...(drawerClosed ? ({ inert: '', 'aria-hidden': true } as object) : {})}
        className={`fixed top-0 bottom-0 left-0 z-50 w-[263px] overflow-y-auto overscroll-contain bg-background border-r border-surface-muted/30 dark:border-dark-surface-2 flex flex-col justify-between gap-6 py-6 px-4 transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col gap-6">
          {/* Brand only, not a link: it used to lead to the front page, out of the app (owner, 30 Nov 2026). */}
          <div className="flex items-center gap-3 px-3 py-1">
            <div className="w-10 h-10 rounded-md bg-forest-primary dark:bg-neon-lime flex items-center justify-center text-white dark:text-dark-bg-base">
              <Compass size={24} aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="font-title font-bold text-xl text-forest-primary dark:text-neon-lime leading-tight">
                অভিযাত্রী
              </span>
              <span className="text-[11px] font-semibold text-on-surface-variant dark:text-on-dark-muted">
                {t('ভ্রমণ সঙ্গী', 'Travel Companion')}
              </span>
            </div>
          </div>

          {/* Navigation Menu */}
          <nav className="flex flex-col gap-1.5">
            {navItems.map((item) => {
              if (item.children) {
                const groupId = 'sidebar-group-reviews';
                return (
                  <div key={item.to} className="flex flex-col gap-1">
                    {/* A disclosure button, not a link: it shows the two review pages below it. */}
                    <button
                      type="button"
                      aria-expanded={reviewsOpen}
                      aria-controls={groupId}
                      onClick={() => setReviewsOpen((open) => !open)}
                      className={`flex w-full items-center gap-3 px-3.5 py-2.5 min-h-11 rounded-md font-medium text-sm text-left cursor-pointer transition-colors ${
                        inReviews
                          ? 'text-forest-primary dark:text-neon-lime font-semibold'
                          : 'text-on-surface-variant dark:text-on-dark'
                      } hover:bg-surface-container dark:hover:bg-dark-surface-2`}
                    >
                      <span className="font-title text-[15px]">{t(item.labelBn, item.labelEn)}</span>
                      {!reviewsOpen && unsentDrafts > 0 && (
                        <span
                          role="img"
                          className="ml-auto min-w-6 px-1.5 py-0.5 rounded bg-foreground text-background text-[11px] font-bold text-center"
                          aria-label={t(`${formatNumber(unsentDrafts, 'bn')}টি না পাঠানো খসড়া`, `${unsentDrafts} unsent draft${unsentDrafts === 1 ? '' : 's'}`)}
                        >
                          {formatNumber(unsentDrafts, language)}
                        </span>
                      )}
                      <ChevronDown
                        size={16}
                        aria-hidden="true"
                        className={`${!reviewsOpen && unsentDrafts > 0 ? 'ml-1' : 'ml-auto'} shrink-0 motion-safe:transition-transform ${reviewsOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {/* The submenu fades and slides open and closed instead of appearing in one frame (owner,
                        1 Dec 2026); closed it stays in the page but is out of reach (inert). */}
                    <div
                      className={`grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ${reviewsOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
                      {...(reviewsOpen ? {} : ({ inert: '' } as object))}
                    >
                      <ul id={groupId} className="min-h-0 overflow-hidden ml-5 pl-3 border-l border-border flex flex-col gap-1">
                        {item.children.map((child) => {
                          return (
                            <li key={child.to}>
                              <NavLink
                                to={child.to}
                                onClick={onClose}
                                className={({ isActive }) =>
                                  `flex items-center gap-2.5 px-3 py-2 min-h-11 rounded-md text-sm transition-colors ${
                                    isActive
                                      ? 'bg-forest-primary text-white dark:bg-neon-lime dark:text-dark-bg-base font-semibold'
                                      : 'text-on-surface-variant dark:text-on-dark hover:bg-surface-container dark:hover:bg-dark-surface-2'
                                  }`
                                }
                              >
                                <span className="font-title">{t(child.labelBn, child.labelEn)}</span>
                                {Boolean(child.count) && (
                                  <span
                                    role="img"
                                    className="ml-auto min-w-6 px-1.5 py-0.5 rounded bg-foreground text-background text-[11px] font-bold text-center"
                                    aria-label={t(`${formatNumber(child.count!, 'bn')}টি না পাঠানো খসড়া`, `${child.count} unsent draft${child.count === 1 ? '' : 's'}`)}
                                  >
                                    {formatNumber(child.count!, language)}
                                  </span>
                                )}
                              </NavLink>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                );
              }
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 min-h-11 rounded-md font-medium text-sm transition-colors ${
                      isActive
                        ? 'bg-forest-primary text-white dark:bg-neon-lime dark:text-dark-bg-base font-semibold'
                        : 'text-on-surface-variant dark:text-on-dark hover:bg-surface-container dark:hover:bg-dark-surface-2'
                    }`
                  }
                >
                  <span className="font-title text-[15px]">
                    {t(item.labelBn, item.labelEn)}
                  </span>
                  {/* #197: a quiet, permanent hint for a signed-in member who is not verified yet. */}
                  {item.verifiedOnly && session.kind === 'member' && !isVerifiedMember && (
                    <span className="ml-auto inline-flex items-center" title={t('পোস্ট করা ও যোগ দেওয়ার জন্য যাচাইকৃত সদস্য হতে হয়', 'Posting and joining need a Verified Member check')}>
                      <Lock size={13} aria-hidden="true" />
                      <span className="sr-only">{t(' (পোস্ট ও যোগ দিতে যাচাই দরকার)', ' (verification needed to post and join)')}</span>
                    </span>
                  )}
                  {item.soon && (
                    <span className="ml-auto px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-bold">
                      {t('শীঘ্রই', 'Soon')}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Offline status card returns with the PWA and IndexedDB work (R12, R13); no claim until then. */}
        {/* Session buttons only: the name, guest ID and account links moved to the user card in the
            header (UserMenu, owner 30 Nov 2026). */}
        <div className="flex flex-col gap-3">
          {/* On a phone or tablet the menu also has language and theme: with large text the header has no room for them (#240). */}
          <div className="lg:hidden"><PreferenceToggles /></div>
          {status !== 'unreachable' && session.kind === 'guest' && (
          <Link
            to="/login"
            onClick={onClose}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}
          >
            {t('সাইন ইন', 'Sign in')}
          </Link>
          )}
          {/* A member signs out of an account. A named guest has no account, so the same control is
              labelled "Exit" (it forgets the name). An anonymous guest has nothing to leave. */}
          {(session.kind === 'member' || session.displayName) && (
          <button
            type="button"
            onClick={() => handleSignOut()}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}
          >
            {session.kind === 'member' ? t('সাইন আউট', 'Sign out') : t('বের হোন', 'Exit')}
          </button>
          )}
          {/* Sign out above ends this device only; this ends the member's sessions everywhere (#170). */}
          {session.kind === 'member' && (
          <button
            type="button"
            onClick={() => handleSignOut(true)}
            className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'w-full' })}
          >
            {t('সব ডিভাইস থেকে সাইন আউট', 'Sign out on all devices')}
          </button>
          )}
        {/* Versioned legal pages linked inside the app shell (Security.md 3.4, 10.2). */}
        <nav aria-label={t('আইনি লিংক', 'Legal links')} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-1 text-xs text-muted-foreground">
          <Link to="/privacy" onClick={onClose} className="hover:text-foreground hover:underline underline-offset-4">
            {t('গোপনীয়তা', 'Privacy')}
          </Link>
          <Link to="/terms" onClick={onClose} className="hover:text-foreground hover:underline underline-offset-4">
            {t('শর্তাবলি', 'Terms')}
          </Link>
          <Link to="/takedown" onClick={onClose} className="hover:text-foreground hover:underline underline-offset-4">
            {t('অপসারণ', 'Takedown')}
          </Link>
        </nav>
        {/* Copyright line under Privacy (owner, 30 Nov 2026); the team name is the same in both languages. */}
        <p className="-mt-2 px-1 text-[11px] text-muted-foreground" lang="en">© 2026 Team ChoturMatra</p>
        </div>
      </aside>
      {guardedSignOut.dialog}
    </>
  );
};
