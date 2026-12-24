import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ArchiveRestore, BellRing, Check, Mail } from 'lucide-react';
import {
  getNotificationPreferences,
  getNotifications,
  markAllRead,
  saveNotificationPreferences,
  updateNotification,
} from '../api/account';
import { Notice, accountErrorMessage, inputClass, linkClass, primaryButtonClass } from '../components/auth/AccountUi';
import { EmptyState, ErrorState, LoadingState, SlowNetworkHint, AccountNeedsConnection } from '../components/common/StatusViews';
import { DecisionDetails } from '../components/common/DecisionDetails';
import { STAFF_BASE_URL } from '../components/layout/NotificationBell';
import { useLanguage } from '../context/LanguageContext';
import { useSession } from '../context/SessionContext';
import type { AppNotification, NotificationPreferences } from '../types';
import { formatNumber, formatTimestamp } from '../utils/format';
import { CATEGORY_LABEL, announceNotificationsChanged, categoryOf, linkTarget } from '../utils/notifications';
import { SignInLink } from '../components/common/SignInLink';

type View = 'all' | 'unread' | 'archived';

const PRIORITY_TEXT: Record<string, [string, string]> = {
  critical: ['গুরুত্বপূর্ণ', 'Important'],
  high: ['জরুরি', 'Urgent'],
};

/** The full inbox and email preferences (Notification spec 9 and 12). */
export const NotificationsPage: React.FC = () => {
  const { t, language } = useLanguage();
  const { session, status, refresh } = useSession();
  const [view, setView] = useState<View>('all');
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [prefsError, setPrefsError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const lang = language === 'bn' ? 'bn' : 'en';
  // M1-22: each load of a tab gets a number; an answer for an older one (another tab, or "Load more"
  // started before the switch) is dropped instead of landing in the list on screen.
  const loads = useRef(0);

  const load = useCallback(async () => {
    const run = ++loads.current;
    setError(null);
    setItems(null);
    setCursor(null);
    setLoadingMore(false);
    try {
      const page = await getNotifications({ archived: view === 'archived', unreadOnly: view === 'unread' });
      if (run !== loads.current) return;
      setItems(page.items);
      setCursor(page.next_cursor);
      setUnread(page.unread);
    } catch (failure) {
      if (run === loads.current) setError(failure);
    }
  }, [view]);

  useEffect(() => {
    if (session.kind !== 'member') return;
    void load();
  }, [session.kind, load]);

  // The email settings: a failure shows an error with Try again, not a spinner for ever (M1-22).
  const loadPrefs = useCallback(() => {
    setPrefsError(null);
    getNotificationPreferences().then(setPrefs).catch(setPrefsError);
  }, []);
  useEffect(() => {
    if (session.kind !== 'member') return;
    loadPrefs();
  }, [session.kind, loadPrefs]);

  if (status === 'loading') return <LoadingState />; // the session is still being read; do not ask to sign in yet

  if (status === 'unreachable') return <AccountNeedsConnection onRetry={() => void refresh()} />;
  if (session.kind !== 'member') {
    return (
      <div className="max-w-xl py-6">
        <Notice tone="info">
          {t('বিজ্ঞপ্তি দেখতে সাইন ইন করুন।', 'Sign in to see your notifications.')}{' '}
          <SignInLink className={linkClass}>
            {t('সাইন ইন', 'Sign in')}
          </SignInLink>
        </Notice>
      </div>
    );
  }

  const more = async () => {
    if (!cursor || loadingMore) return;
    const run = loads.current;
    setLoadingMore(true);
    try {
      const page = await getNotifications({ cursor, archived: view === 'archived', unreadOnly: view === 'unread' });
      if (run !== loads.current) return; // another tab is showing now
      setItems((current) => [...(current ?? []), ...page.items.filter((n) => !(current ?? []).some((c) => c.id === n.id))]);
      setCursor(page.next_cursor);
    } catch (failure) {
      if (run === loads.current) setMessage({ tone: 'error', text: accountErrorMessage(failure, t) });
    } finally {
      if (run === loads.current) setLoadingMore(false);
    }
  };

  const change = async (item: AppNotification, patch: { read?: boolean; archived?: boolean }) => {
    const run = loads.current; // the tab on screen when this started
    try {
      const answer = await updateNotification(item.id, patch);
      setUnread(answer.unread);
      if (run === loads.current) {
        setItems((current) => {
          const next = (current ?? []).map((n) => (n.id === item.id ? { ...n, read: answer.read, archived: answer.archived } : n));
          // An archived item leaves the normal list, and an unarchived one leaves the archive; on the
          // Unread tab a read item leaves too (M1-22).
          const leaves = patch.archived !== undefined || (view === 'unread' && answer.read);
          return leaves ? next.filter((n) => n.id !== item.id) : next;
        });
      }
      announceNotificationsChanged();
    } catch (failure) {
      setMessage({ tone: 'error', text: accountErrorMessage(failure, t) });
    }
  };

  /** Opening an item marks it read (an unread one only). */
  const opened = (item: AppNotification) => {
    if (!item.read) void change(item, { read: true });
  };

  const readAll = async () => {
    if (markingAll) return;
    const run = loads.current;
    setMarkingAll(true);
    setMessage(null);
    try {
      await markAllRead();
      setUnread(0);
      if (run === loads.current) {
        setItems((current) => (view === 'unread' ? [] : (current ?? []).map((n) => ({ ...n, read: true }))));
        if (view === 'unread') setCursor(null);
      }
      announceNotificationsChanged();
    } catch (failure) {
      setMessage({ tone: 'error', text: accountErrorMessage(failure, t) });
    } finally {
      setMarkingAll(false);
    }
  };

  const savePrefs = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!prefs) return;
    setSaving(true);
    setMessage(null);
    try {
      setPrefs(await saveNotificationPreferences(prefs));
      setMessage({ tone: 'success', text: t('ইমেইল সেটিংস সংরক্ষিত হয়েছে।', 'Email settings saved.') });
    } catch (failure) {
      setMessage({ tone: 'error', text: accountErrorMessage(failure, t) });
    } finally {
      setSaving(false);
    }
  };

  const tabs: [View, string][] = [
    ['all', t('সব', 'All')],
    ['unread', t(`অপঠিত (${formatNumber(unread, 'bn')})`, `Unread (${unread})`)],
    ['archived', t('আর্কাইভ', 'Archived')],
  ];

  return (
    <div className="flex flex-col gap-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-bold font-title text-on-surface dark:text-on-dark flex items-center gap-2">
          <BellRing size={24} aria-hidden="true" className="text-forest-primary dark:text-neon-lime" />
          {t('বিজ্ঞপ্তি', 'Notifications')}
        </h1>
        {unread > 0 && view !== 'archived' && (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs font-bold text-forest-primary dark:text-neon-lime disabled:opacity-50"
            disabled={markingAll}
            onClick={() => void readAll()}
          >
            <Check size={14} aria-hidden="true" />
            {t('সব পঠিত চিহ্নিত করুন', 'Mark all read')}
          </button>
        )}
      </div>

      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      <div role="tablist" className="flex gap-2">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={`min-h-[40px] px-4 rounded-full text-xs font-bold font-title ${
              view === id ? 'bg-forest-primary text-white dark:bg-neon-lime dark:text-dark-bg-base' : 'bg-surface-sage dark:bg-dark-surface-2 text-on-surface dark:text-on-dark'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {items === null && !error && <LoadingState label={t('বিজ্ঞপ্তি লোড হচ্ছে…', 'Loading notifications…')} />}
      {error !== null && <ErrorState error={error} onRetry={() => void load()} />}
      {items !== null && items.length === 0 && (
        <EmptyState
          title={view === 'archived' ? t('আর্কাইভ খালি', 'The archive is empty') : t('কোনো বিজ্ঞপ্তি নেই', 'No notifications')}
          hint={t('রিভিউ, যাচাই ও আপিলের সিদ্ধান্ত এখানে আসবে।', 'Decisions about your reviews, verification and appeals appear here.')}
        />
      )}

      {items !== null && items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const target = linkTarget(item.link, STAFF_BASE_URL);
            const category = CATEGORY_LABEL[categoryOf(item)];
            const priority = item.priority ? PRIORITY_TEXT[item.priority] : undefined;
            return (
              <li key={item.id} className="tonal-card p-4 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-on-surface-variant dark:text-on-dark-muted">
                  {!item.read && <span role="img" className="w-2 h-2 rounded-full bg-forest-primary dark:bg-neon-lime" aria-label={t('অপঠিত', 'unread')} />}
                  {category && <span className="px-2 py-0.5 rounded-full bg-surface-sage dark:bg-dark-surface-2 font-bold">{t(...category)}</span>}
                  {priority && <span className="px-2 py-0.5 rounded-full bg-error-container text-red-900 dark:bg-red-950/40 dark:text-red-200 font-bold">{t(...priority)}</span>}
                  <span className="ml-auto">{formatTimestamp(item.created_at, language)}</span>
                </div>
                <p className="text-sm font-bold text-on-surface dark:text-on-dark">{item.title[lang]}</p>
                <p className="text-sm text-on-surface-variant dark:text-on-dark-muted">{item.body[lang]}</p>
                {item.about && <div className="text-sm text-on-surface dark:text-on-dark"><DecisionDetails about={item.about} said={item.body[lang]} /></div>}
                <div className="flex flex-wrap gap-4 text-xs">
                  {target && 'internal' in target && (
                    <Link to={target.internal} onClick={() => opened(item)} className={linkClass}>
                      {t('দেখুন', 'Open')}
                    </Link>
                  )}
                  {target && 'external' in target && (
                    <a href={target.external} target="_blank" rel="noopener noreferrer" onClick={() => opened(item)} className={linkClass}>
                      {t('কর্মী ড্যাশবোর্ডে খুলুন', 'Open in the staff dashboard')}
                    </a>
                  )}
                  <button type="button" className={linkClass} onClick={() => void change(item, { read: !item.read })}>
                    {item.read ? t('অপঠিত করুন', 'Mark unread') : t('পঠিত করুন', 'Mark read')}
                  </button>
                  <button type="button" className={`${linkClass} inline-flex items-center gap-1`} onClick={() => void change(item, { archived: !item.archived })}>
                    {item.archived ? <ArchiveRestore size={12} aria-hidden="true" /> : <Archive size={12} aria-hidden="true" />}
                    {item.archived ? t('আর্কাইভ থেকে ফেরান', 'Unarchive') : t('আর্কাইভ', 'Archive')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {cursor && (
        <button type="button" onClick={() => void more()} disabled={loadingMore} className="self-center text-xs font-bold text-forest-primary dark:text-neon-lime">
          {loadingMore ? t('লোড হচ্ছে…', 'Loading…') : t('আরও দেখুন', 'Load more')}
        </button>
      )}

      <form onSubmit={(event) => void savePrefs(event)} className="tonal-card p-5 flex flex-col gap-4">
        <h2 className="text-lg font-bold font-title text-on-surface dark:text-on-dark flex items-center gap-2">
          <Mail size={18} aria-hidden="true" />
          {t('ইমেইল', 'Email')}
        </h2>
        <p className="text-xs text-on-surface-variant dark:text-on-dark-muted">
          {t(
            'গুরুত্বপূর্ণ ও জরুরি বিজ্ঞপ্তি (যেমন রিভিউ বাতিল, আপিলের সিদ্ধান্ত, অ্যাকাউন্টের ব্যবস্থা) সবসময় সাথে সাথে ইমেইলে যায়। নিচের সেটিং বাকিগুলোর জন্য।',
            'Important and urgent notices (a rejected review, an appeal decision, an account action) are always emailed at once. The setting below is for the rest.',
          )}
        </p>
        {prefs === null && prefsError !== null ? (
          <ErrorState error={prefsError} onRetry={loadPrefs} />
        ) : prefs === null ? (
          <LoadingState />
        ) : (
          <>
            <fieldset className="flex flex-col gap-2 text-sm text-on-surface dark:text-on-dark">
              {(
                [
                  ['immediate', t('সাথে সাথে', 'At once')],
                  ['digest', t('দিনে একবার সারসংক্ষেপ', 'A daily summary')],
                  ['off', t('ইমেইল নয় (শুধু এখানে)', 'No email (only here)')],
                ] as [NotificationPreferences['standard_email_mode'], string][]
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 min-h-[36px]">
                  <input
                    type="radio"
                    name="email-mode"
                    checked={prefs.standard_email_mode === value}
                    onChange={() => setPrefs({ ...prefs, standard_email_mode: value })}
                    className="accent-forest-primary dark:accent-neon-lime"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            {prefs.standard_email_mode === 'digest' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs font-bold text-on-surface-variant dark:text-on-dark-muted">
                  {t('সারসংক্ষেপের সময়', 'Summary time')}
                  <input
                    type="time"
                    value={prefs.digest_local_time}
                    onChange={(e) => setPrefs({ ...prefs, digest_local_time: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-bold text-on-surface-variant dark:text-on-dark-muted">
                  {t('সময় অঞ্চল', 'Time zone')}
                  <input
                    value={prefs.digest_timezone}
                    onChange={(e) => setPrefs({ ...prefs, digest_timezone: e.target.value })}
                    placeholder="Asia/Dhaka"
                    className={inputClass}
                  />
                </label>
              </div>
            )}
            <button type="submit" disabled={saving} className={`${primaryButtonClass} self-start`}>
              {saving ? t('সংরক্ষণ হচ্ছে…', 'Saving…') : t('সংরক্ষণ করুন', 'Save')}
            </button>
            <SlowNetworkHint active={saving} />
          </>
        )}
      </form>
    </div>
  );
};
