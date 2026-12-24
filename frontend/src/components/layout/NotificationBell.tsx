import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { getNotifications, markAllRead, markRead, subscribeToNotifications } from '../../api/account';
import { DecisionDetails } from '../common/DecisionDetails';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import type { AppNotification } from '../../types';
import { formatNumber, formatTimestamp } from '../../utils/format';
import { NOTIFICATIONS_CHANGED, linkTarget, mergeNewest } from '../../utils/notifications';

export const STAFF_BASE_URL: string = (import.meta.env.VITE_STAFF_BASE_URL || 'http://localhost:5175').replace(/\/+$/, '');

/**
 * The bell with the latest notifications (Notification spec 12). New items arrive live over
 * Server-Sent Events; that is only a hint, so after a dropped connection the inbox is refetched.
 * The full inbox, archive and email preferences live at /account/notifications.
 */
export const NotificationBell: React.FC = () => {
  const { t, language } = useLanguage();
  const { session, refresh } = useSession();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [offline, setOffline] = useState(false);
  const [flash, setFlash] = useState<AppNotification | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const member = session.kind === 'member';

  const load = useCallback(() => {
    getNotifications({ limit: 10 })
      .then((answer) => {
        setItems(answer.items);
        setUnread(answer.unread);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!member) return undefined;
    load();
    return subscribeToNotifications({
      onUnread: setUnread,
      onNotification: (item, count) => {
        setItems((current) => mergeNewest(current, [item], 10));
        setUnread(count);
        setFlash(item);
        if (item.kind.startsWith('verification.') || item.kind.startsWith('staff.role')) void refresh(); // badge or role may have changed
      },
      onDisconnect: () => setOffline(true),
      onReconnect: () => {
        setOffline(false);
        load(); // events sent while the connection was down are not replayed
      },
    });
  }, [member, refresh, load]);

  // The inbox page changed something (read, archived, all read): show the same here (M1-22).
  useEffect(() => {
    if (!member) return undefined;
    window.addEventListener(NOTIFICATIONS_CHANGED, load);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, load);
  }, [member, load]);

  useEffect(() => {
    if (!flash) return undefined;
    const timer = window.setTimeout(() => setFlash(null), 6000);
    return () => window.clearTimeout(timer);
  }, [flash]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const read = useCallback(async (item: AppNotification) => {
    if (item.read) return;
    const answer = await markRead(item.id).catch(() => null);
    if (answer) {
      setUnread(answer.unread);
      setItems((current) => current.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    }
  }, []);

  if (!member) return null;
  const lang = language === 'bn' ? 'bn' : 'en';

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={t(`বিজ্ঞপ্তি, ${formatNumber(unread, 'bn')} টি অপঠিত`, `Notifications, ${unread} unread`)}
        className="relative min-w-11 min-h-11 flex items-center justify-center rounded-md text-on-surface dark:text-on-dark hover:bg-surface-sage dark:hover:bg-dark-surface-1"
      >
        <Bell size={18} aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-error-alert dark:bg-red-700 text-white text-[10px] font-bold leading-[18px] text-center">
            {unread > 99 ? `${formatNumber(99, language)}+` : formatNumber(unread, language)}
          </span>
        )}
      </button>

      {/* M1-14: on a phone the bell sits far from the right edge, so a box hung from it would run off the
          left side; below sm both boxes are pinned to the screen under the 64 px header instead. */}
      {flash && !open && (
        <div role="status" className="fixed inset-x-3 top-[4.25rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-72 p-3 rounded-md bg-card border border-surface-muted text-xs z-40">
          <p className="font-bold text-on-surface dark:text-on-dark">{flash.title[lang]}</p>
          <p className="text-on-surface-variant dark:text-on-dark-muted">{flash.body[lang]}</p>
        </div>
      )}

      {open && (
        <div className="fixed inset-x-3 top-[4.25rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-80 max-h-[70vh] overflow-auto rounded-md bg-card border border-surface-muted z-40">
          <div className="flex items-center justify-between px-4 py-3 border-b border-surface-muted/30 dark:border-dark-surface-2">
            <span className="text-sm font-bold font-title text-on-surface dark:text-on-dark">{t('বিজ্ঞপ্তি', 'Notifications')}</span>
            {unread > 0 && (
              <button
                type="button"
                className="text-xs font-bold text-forest-primary dark:text-neon-lime"
                onClick={() => void markAllRead().then(() => { setUnread(0); setItems((c) => c.map((n) => ({ ...n, read: true }))); })}
              >
                {t('সব পঠিত', 'Mark all read')}
              </button>
            )}
          </div>
          {offline && (
            <p role="status" className="px-4 py-2 text-[11px] bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {t('লাইভ সংযোগ নেই; আবার সংযোগের চেষ্টা চলছে। তালিকা পুরোনো হতে পারে।', 'Live updates paused; reconnecting. The list may be out of date.')}
            </p>
          )}
          {items.length === 0 && <p className="px-4 py-6 text-xs text-on-surface-variant dark:text-on-dark-muted">{t('এখনো কোনো বিজ্ঞপ্তি নেই।', 'No notifications yet.')}</p>}
          <ul>
            {items.map((item) => {
              const content = (
                <>
                  <span className="flex items-center gap-2">
                    {!item.read && <span role="img" className="w-2 h-2 rounded-full bg-forest-primary dark:bg-neon-lime shrink-0" aria-label={t('অপঠিত', 'unread')} />}
                    <span className="font-bold text-on-surface dark:text-on-dark">{item.title[lang]}</span>
                  </span>
                  <span className="block text-on-surface-variant dark:text-on-dark-muted">{item.body[lang]}</span>
                  {item.about && <span className="block text-on-surface dark:text-on-dark mt-1"><DecisionDetails about={item.about} said={item.body[lang]} /></span>}
                  <span className="block text-[10px] text-on-surface-variant dark:text-on-dark-muted mt-1">{formatTimestamp(item.created_at, language)}</span>
                </>
              );
              const target = linkTarget(item.link, STAFF_BASE_URL);
              const itemClass = 'block w-full text-left px-4 py-3 text-xs hover:bg-surface-sage/40 dark:hover:bg-dark-surface-2';
              return (
                <li key={item.id} className="border-b border-surface-muted/20 dark:border-dark-surface-2 last:border-0">
                  {target && 'internal' in target ? (
                    <Link to={target.internal} onClick={() => { void read(item); setOpen(false); }} className={itemClass}>
                      {content}
                    </Link>
                  ) : target ? (
                    <a href={target.external} target="_blank" rel="noopener noreferrer" onClick={() => void read(item)} className={itemClass}>
                      {content}
                    </a>
                  ) : (
                    <button type="button" onClick={() => void read(item)} className={itemClass}>
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <Link
            to="/account/notifications"
            onClick={() => setOpen(false)}
            className="block px-4 py-3 text-xs font-bold text-center text-forest-primary dark:text-neon-lime border-t border-surface-muted/30 dark:border-dark-surface-2"
          >
            {t('সব বিজ্ঞপ্তি ও ইমেইল সেটিংস', 'All notifications and email settings')}
          </Link>
        </div>
      )}
    </div>
  );
};
