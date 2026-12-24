/**
 * Community dialogs (Community-Frontend 3.14). Each sends its request itself, keeps one idempotency key per unchanged
 * request, and reports the result through `onDone`. They render only while open, so their state starts fresh.
 */

import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  blockPerson,
  invite,
  listCommunities,
  reportContent,
  type CommunitySummary,
  type ReasonCode,
} from '../../api/community';
import { Notice } from '../../components/auth/AccountUi';
import { useLanguage } from '../../context/LanguageContext';
import { useIdempotencyKeys } from '../../hooks/useIdempotencyKeys';
import { currentDisplayDate } from '../../utils/format';
import { addDays, LIMITS, textLength } from './composer';
import { communityName, field } from './components';
import { communityError, REPORT_REASONS } from './text';
import { cacheDrop } from './logic';

const Frame: React.FC<{ title: string; description?: string; busy: boolean; onClose: () => void; children: React.ReactNode }> = ({ title, description, busy, onClose, children }) => (
  <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      {children}
    </DialogContent>
  </Dialog>
);

const Counter: React.FC<{ id: string; text: string; max: number }> = ({ id, text, max }) => {
  const n = textLength(text);
  return <span id={id} className={`text-xs ${n > max ? 'text-error-alert' : 'text-muted-foreground'}`}>{n}/{max}</span>;
};

/* ---------- confirm ---------- */

export const ConfirmDialog: React.FC<{
  title: string; description: string; confirm: string; danger?: boolean; onClose: () => void; onConfirm: () => Promise<void>;
  /** Extra friction for irreversible changes: the person types this text first. */
  typeToConfirm?: string;
}> = ({ title, description, confirm, danger, onClose, onConfirm, typeToConfirm }) => {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const ready = !typeToConfirm || typed.trim() === typeToConfirm.trim();
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (problem) {
      setError(communityError(t, problem));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title={title} description={description} busy={busy} onClose={onClose}>
      {typeToConfirm && (
        <label className="flex flex-col gap-1 text-sm">
          <span>{t(`নিশ্চিত করতে লিখুন: ${typeToConfirm}`, `Type ${typeToConfirm} to confirm`)}</span>
          <input className={field} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <DialogFooter className="flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t('বাতিল', 'Cancel')}</Button>
        <Button type="button" variant={danger ? 'destructive' : 'default'} disabled={busy || !ready} onClick={() => void go()}>{busy ? t('অপেক্ষা করুন…', 'Please wait…') : confirm}</Button>
      </DialogFooter>
    </Frame>
  );
};

/* ---------- report ---------- */

export const ReportDialog: React.FC<{ target: { kind: 'POST' | 'REPLY'; id: string }; onClose: () => void; onDone: (hidesAtOnce: boolean) => void }> = ({ target, onClose, onDone }) => {
  const { t } = useLanguage();
  const keys = useIdempotencyKeys();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooLong = textLength(details) > LIMITS.details[1];
  const send = async () => {
    if (!reason || tooLong) {
      setError(t('একটি কারণ বেছে নিন।', 'Choose a reason.'));
      return;
    }
    const body = { target_kind: target.kind, target_id: target.id, reason, details: details.trim() || null };
    setBusy(true);
    setError(null);
    try {
      await reportContent(body, keys.keyFor(body));
      cacheDrop('feed:'); // three reasons hide the item at once
      onDone(REPORT_REASONS.find((r) => r.code === reason)?.hidesAtOnce ?? false);
      onClose();
    } catch (problem) {
      setError(communityError(t, problem));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title={t('রিপোর্ট করুন', 'Report')} description={t('মডারেটররা দেখবেন। আপনার নাম লেখককে জানানো হবে না।', "Moderators will look at it. The author isn't told who reported.")} busy={busy} onClose={onClose}>
      <fieldset className="flex flex-col gap-1">
        <legend className="font-semibold">{t('কারণ', 'Reason')}</legend>
        {REPORT_REASONS.map((r) => (
          <label key={r.code} className="flex items-center gap-2 min-h-11">
            <input type="radio" name="report-reason" value={r.code} checked={reason === r.code} onChange={() => setReason(r.code)} />
            {t(r.label[0], r.label[1])}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1">
        <span>{t('বিস্তারিত (ঐচ্ছিক)', 'Details (optional)')}</span>
        <textarea className={field} rows={3} value={details} aria-describedby="report-count" onChange={(e) => setDetails(e.target.value)} />
        <Counter id="report-count" text={details} max={LIMITS.details[1]} />
      </label>
      {error && <Notice tone="error">{error}</Notice>}
      <DialogFooter className="flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t('বাতিল', 'Cancel')}</Button>
        <Button type="button" disabled={busy} onClick={() => void send()}>{busy ? t('পাঠানো হচ্ছে…', 'Sending…') : t('পাঠান', 'Send')}</Button>
      </DialogFooter>
    </Frame>
  );
};

/* ---------- block ---------- */

export const BlockDialog: React.FC<{ person: { user_id: string; display_name: string }; onClose: () => void; onDone: () => void }> = ({ person, onClose, onDone }) => {
  const { t } = useLanguage();
  const keys = useIdempotencyKeys();
  return (
    <ConfirmDialog
      title={t(`${person.display_name}-কে ব্লক করবেন?`, `Block ${person.display_name}?`)}
      description={t('আপনারা কেউ কারও পোস্ট বা উত্তর দেখবেন না, আর তিনি আপনার পোস্টে উত্তর দিতে পারবেন না। তাঁকে জানানো হবে না।', "You won't see each other's posts or replies, and they can't reply to your posts. They won't be told.")}
      confirm={t('ব্লক করুন', 'Block')}
      danger
      onClose={onClose}
      onConfirm={async () => {
        await blockPerson(person.user_id, keys.keyFor(person.user_id));
        cacheDrop('feed:');
        onDone();
      }}
    />
  );
};

/* ---------- moderation decision ---------- */

const MUTE_DAYS = [1, 3, 7, 30] as const;

/**
 * The red button of a decision against someone (#209). The dark theme keeps the light theme's red, because white text
 * on the dark theme's lighter red is 2.9:1 (4.8:1 on this one), as on account deletion (#135).
 */
const DANGER_BUTTON =
  'inline-flex min-h-9 items-center justify-center rounded-md px-4 text-sm font-semibold text-white bg-destructive hover:opacity-90 dark:bg-[oklch(0.577_0.245_27.325)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive disabled:pointer-events-none disabled:opacity-50';

export const DecisionDialog: React.FC<{
  title: string; reasons: ReasonCode[]; withMute?: boolean; busyLabel?: string;
  /** The author of the post or reply reads the note (#208), so the field says so. */
  noteForAuthor?: boolean;
  /**
   * A decision against someone (reject, hide, delete, mute, remove): no reason is chosen for the moderator, Confirm
   * stays disabled until one is, and the button is red and says what it does (#209, as #135 did for deletion).
   */
  danger?: boolean;
  /** The button's words, for example "Reject post"; "Confirm" when not given. */
  confirmLabel?: string;
  onClose: () => void; onDecide: (choice: { reason_code: string; note: string | null; muted_until: string | null }) => Promise<void>;
}> = ({ title, reasons, withMute, noteForAuthor, danger, confirmLabel, onClose, onDecide }) => {
  const { t, language } = useLanguage();
  const [reason, setReason] = useState(danger ? '' : reasons[0]?.code ?? '');
  const [note, setNote] = useState('');
  const [days, setDays] = useState<number>(3);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = currentDisplayDate();
  const decide = async () => {
    let until: string | null = null;
    if (withMute) {
      const date = custom || addDays(today, days);
      if (custom && (custom <= today || custom > addDays(today, 90))) {
        setError(t('শেষের তারিখ আগামীকাল থেকে ৯০ দিনের মধ্যে হতে হবে।', 'The end date must be between tomorrow and 90 days from now.'));
        return;
      }
      until = new Date(`${date}T00:00:00+06:00`).toISOString();
    }
    if (!reason) {
      setError(t('একটি কারণ বেছে নিন।', 'Choose a reason.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onDecide({ reason_code: reason, note: note.trim() || null, muted_until: until });
      onClose();
    } catch (problem) {
      setError(communityError(t, problem));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title={title} busy={busy} onClose={onClose}>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('কারণ', 'Reason')}</span>
        <select className={field} value={reason} onChange={(e) => { setReason(e.target.value); setError(null); }}>
          {danger && <option value="" disabled>{t('একটি কারণ বেছে নিন', 'Choose a reason')}</option>}
          {reasons.map((r) => <option key={r.code} value={r.code}>{language === 'bn' ? r.bn : r.en}</option>)}
        </select>
      </label>
      {withMute && (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">{t('কত দিন', 'For how long')}</legend>
          <div className="flex flex-wrap gap-2">
            {MUTE_DAYS.map((d) => (
              <label key={d} className="flex items-center gap-1 min-h-11">
                <input type="radio" name="mute-days" checked={!custom && days === d} onChange={() => { setDays(d); setCustom(''); }} />
                {t(`${d} দিন`, `${d} day${d === 1 ? '' : 's'}`)}
              </label>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('অথবা শেষের তারিখ (সর্বোচ্চ ৯০ দিন)', 'Or an end date (up to 90 days)')}</span>
            <input type="date" className={field} value={custom} min={addDays(today, 1)} max={addDays(today, 90)} onChange={(e) => setCustom(e.target.value)} />
          </label>
        </fieldset>
      )}
      <label className="flex flex-col gap-1">
        <span>{noteForAuthor ? t('নোট (ঐচ্ছিক; লেখক দেখবেন)', 'Note (optional; the author sees it)') : t('নোট (ঐচ্ছিক)', 'Note (optional)')}</span>
        <textarea className={field} rows={2} value={note} aria-describedby="decision-count" onChange={(e) => setNote(e.target.value)} />
        <Counter id="decision-count" text={note} max={LIMITS.note[1]} />
      </label>
      {error && <Notice tone="error">{error}</Notice>}
      <DialogFooter className="flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t('বাতিল', 'Cancel')}</Button>
        {danger
          ? <button type="button" className={DANGER_BUTTON} disabled={busy || !reason} onClick={() => void decide()}>{busy ? t('অপেক্ষা করুন…', 'Please wait…') : confirmLabel ?? t('নিশ্চিত করুন', 'Confirm')}</button>
          : <Button type="button" disabled={busy} onClick={() => void decide()}>{busy ? t('অপেক্ষা করুন…', 'Please wait…') : confirmLabel ?? t('নিশ্চিত করুন', 'Confirm')}</Button>}
      </DialogFooter>
    </Frame>
  );
};

/* ---------- invite (CD-2: only from places where both people already are) ---------- */

export const InviteDialog: React.FC<{ person: { user_id: string; display_name: string }; onClose: () => void }> = ({ person, onClose }) => {
  const { t, language } = useLanguage();
  const keys = useIdempotencyKeys();
  const [mine, setMine] = useState<CommunitySummary[] | null>(null);
  const [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    listCommunities({ mine: true, kind: 'PRIVATE', limit: 50 }, controller.signal)
      .then((page) => {
        const usable = page.items.filter((c) => c.status === 'ACTIVE' && c.permissions.includes('community.moderate'));
        setMine(usable);
        setSlug(usable[0]?.slug ?? '');
      })
      .catch((problem) => { if (!controller.signal.aborted) setError(communityError(t, problem)); });
    return () => controller.abort();
  }, [t]);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await invite(slug, person.user_id, keys.keyFor({ slug, user: person.user_id }));
      setDone(true);
    } catch (problem) {
      setError(communityError(t, problem));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title={t(`${person.display_name}-কে আমন্ত্রণ`, `Invite ${person.display_name}`)} description={t('আপনার প্রাইভেট কমিউনিটিতে। তিনি ১৪ দিনের মধ্যে গ্রহণ করতে পারবেন।', 'To one of your private communities. They have 14 days to accept.')} busy={busy} onClose={onClose}>
      {mine === null && !error && <p>{t('লোড হচ্ছে…', 'Loading…')}</p>}
      {mine && mine.length === 0 && <p>{t('আপনি এমন কোনো প্রাইভেট কমিউনিটির মালিক বা মডারেটর নন।', "You don't own or moderate a private community.")}</p>}
      {mine && mine.length > 0 && !done && (
        <select className={field} value={slug} onChange={(e) => setSlug(e.target.value)} aria-label={t('কমিউনিটি', 'Community')}>
          {mine.map((c) => <option key={c.slug} value={c.slug}>{communityName(language, c)}</option>)}
        </select>
      )}
      {done && <Notice tone="success">{t('আমন্ত্রণ পাঠানো হয়েছে।', 'Invitation sent.')}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <DialogFooter className="flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{done ? t('বন্ধ করুন', 'Close') : t('বাতিল', 'Cancel')}</Button>
        {!done && <Button type="button" disabled={busy || !slug} onClick={() => void send()}>{busy ? t('পাঠানো হচ্ছে…', 'Sending…') : t('আমন্ত্রণ পাঠান', 'Send invitation')}</Button>}
      </DialogFooter>
    </Frame>
  );
};
