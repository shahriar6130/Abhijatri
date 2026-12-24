import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BookMarked, Calculator, CloudOff, Copy, FlaskConical, Loader2, Pencil, Phone, Printer, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useBriefOwner } from '../hooks/useBriefOwner';
import { ApiError } from '../api/client';
import { copyTripBrief, deleteTripBrief, getTripBrief, listAllTripBriefs, recalculateTripBrief, updateTripBrief } from '../api/tripBriefs';
import { forgetBrief, keepBrief, pruneBriefs, readBrief, readBriefs } from '../offline/briefStore';
import { EmptyState, ErrorState, LoadingState, describeError, failureKind } from '../components/common/StatusViews';
import { SignInLink } from '../components/common/SignInLink';
import { EstimateResult } from '../components/planner/EstimateResult';
import { BriefEditor } from '../components/planner/BriefEditor';
import { TripLinks } from '../components/planner/TripLinks';
import { formatCalendarDate, formatDateTime, formatNumber, localDigits, pick, pickLang } from '../utils/format';
import { TIER_NAMES, formatTaka, plannerFormToParams, tripToPlannerForm } from '../utils/planner';
import { briefBody, tripEnd, type BriefDraft } from '../utils/tripBriefs';
import type { TripBrief, TripBriefSummary } from '../types/planner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const muted = 'text-on-surface-variant dark:text-on-dark-muted';
const noticeClass = 'flex gap-2 items-start rounded-xl border p-3 text-sm';
const amberNotice = `${noticeClass} bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-100 dark:border-amber-800`;
const errorNotice = `${noticeClass} bg-red-50 border-red-200 text-red-900 dark:bg-red-950/30 dark:border-red-900/50 dark:text-red-200`;

const CONFIDENCE: Record<TripBriefSummary['confidence_label'], [string, string]> = {
  High: ['উচ্চ', 'High'],
  Medium: ['মাঝারি', 'Medium'],
  Low: ['কম', 'Low'],
};

/** No answer from the server (offline, timeout, gateway): the device copy is shown instead. */
const unreachable = (error: unknown) => ['offline', 'timeout'].includes(failureKind(error));

const Header: React.FC<{ title: [string, string]; summary: [string, string] }> = ({ title, summary }) => {
  const { language, t } = useLanguage();
  return (
    <div>
      <div className={`flex items-center gap-2 text-forest-primary dark:text-neon-lime text-xs font-bold mb-1${language === 'en' ? ' uppercase tracking-wider' : ''}`}>
        <BookMarked size={16} aria-hidden="true" />
        <span>{t('সংরক্ষিত ভ্রমণ', 'Saved trips')}</span>
      </div>
      <h1 className="text-2xl sm:text-3xl font-bold font-title text-on-surface dark:text-on-dark tracking-tight">{t(...title)}</h1>
      <p className={`text-sm font-body mt-1 ${muted}`}>{t(...summary)}</p>
    </div>
  );
};

const GuestView: React.FC = () => {
  const { t } = useLanguage();
  return (
    <div className="tonal-card p-6 flex flex-col gap-2">
      <p className="text-base font-bold font-title text-on-surface dark:text-on-dark">{t('সাইন ইন প্রয়োজন', 'Sign in required')}</p>
      <p className={`text-sm ${muted}`}>
        {t('ভ্রমণ সংক্ষেপ আপনার অ্যাকাউন্টে সংরক্ষিত থাকে। দেখতে সাইন ইন করুন।', 'Trip briefs are saved to your account. Sign in to see them.')}
      </p>
      <SignInLink className="self-start min-h-11 inline-flex items-center text-sm font-semibold text-primary underline underline-offset-4">
        {t('সাইন ইন করুন', 'Sign in')}
      </SignInLink>
    </div>
  );
};

const OfflineCopyNotice: React.FC = () => {
  const { t } = useLanguage();
  return (
    <p role="status" className={`${noticeClass} bg-muted border-border`}>
      <CloudOff size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      {t(
        'সার্ভারে পৌঁছানো যাচ্ছে না। এই ডিভাইসে রাখা কপি দেখানো হচ্ছে; বদলাতে ইন্টারনেট লাগবে।',
        'The server cannot be reached. Showing the copy kept on this device; changes need a connection.',
      )}
    </p>
  );
};

/** "14 Jan – 16 Jan 2027 · 4 travellers · Standard" */
const tripLine = (brief: Pick<TripBriefSummary, 'start_date' | 'days' | 'party' | 'tier'>, language: 'bn' | 'en', t: (bn: string, en: string) => string) =>
  `${formatCalendarDate(brief.start_date, language)} – ${formatCalendarDate(tripEnd(brief.start_date, brief.days), language)} · ${t(
    `${formatNumber(brief.party, language)} জন`,
    `${brief.party} ${brief.party === 1 ? 'traveller' : 'travellers'}`,
  )} · ${t(...TIER_NAMES[brief.tier])}`;

/** Saved Trip Briefs list (E09, `/trips`): from the server when it answers, else the copies on this device. */
export const SavedTripsPage: React.FC = () => {
  const { language, t } = useLanguage();
  const location = useLocation();
  const { owner, online, loading } = useBriefOwner();
  const [items, setItems] = useState<TripBriefSummary[] | null>(null);
  const [onDevice, setOnDevice] = useState<Set<string>>(new Set());
  const [fromDevice, setFromDevice] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const deleted = (location.state as { deleted?: string } | null)?.deleted;

  useEffect(() => {
    if (loading || !owner) return;
    let active = true;
    setError(null);
    void (async () => {
      const local = await readBriefs(owner);
      if (!active) return;
      setOnDevice(new Set(local.map((b) => b.id)));
      if (!online) {
        setItems(local);
        setFromDevice(true);
        return;
      }
      try {
        const server = await listAllTripBriefs();
        if (!active) return;
        await pruneBriefs(owner, new Set(server.map((b) => b.id)));
        setOnDevice(new Set(local.filter((b) => server.some((s) => s.id === b.id)).map((b) => b.id)));
        setItems(server);
        setFromDevice(false);
      } catch (err) {
        if (!active) return;
        if (unreachable(err)) {
          setItems(local);
          setFromDevice(true);
        } else {
          setError(err);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [owner, online, loading, attempt]);

  return (
    <div className="flex flex-col gap-6 pb-12 max-w-3xl">
      <Header
        title={['ভ্রমণ সংক্ষেপ', 'Trip briefs']}
        summary={[
          'খরচের হিসাব, নোট ও প্রয়োজনীয় যোগাযোগ একসাথে। যা সংরক্ষণ করেন বা খোলেন তা এই ডিভাইসেও থাকে, তাই ইন্টারনেট ছাড়াও খোলা যায়।',
          'Your estimates with notes and useful contacts. Briefs you save or open are also kept on this device, so they open without internet.',
        ]}
      />
      {deleted && (
        <p role="status" className={`${noticeClass} bg-muted border-border`}>
          {t(`"${deleted}" মুছে ফেলা হয়েছে।`, `"${deleted}" was deleted.`)}
        </p>
      )}
      {loading ? (
        <LoadingState />
      ) : !owner ? (
        <GuestView />
      ) : error ? (
        <ErrorState error={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : items === null ? (
        <LoadingState label={t('ভ্রমণ সংক্ষেপ আনা হচ্ছে…', 'Loading trip briefs…')} />
      ) : (
        <>
          {fromDevice && <OfflineCopyNotice />}
          {items.length === 0 ? (
            <EmptyState
              title={fromDevice ? t('এই ডিভাইসে কোনো ভ্রমণ সংক্ষেপ রাখা নেই', 'No trip briefs are kept on this device') : t('এখনো কোনো ভ্রমণ সংক্ষেপ নেই', 'No trip briefs yet')}
              hint={t('খরচ পরিকল্পনায় হিসাব করে "সংরক্ষণ করুন" চাপুন।', 'Calculate an estimate in the cost planner and press "Save".')}
              action={
                fromDevice ? undefined : (
                  <Link to="/planner" className={buttonVariants({ size: 'default' })}>
                    {t('খরচ পরিকল্পনা খুলুন', 'Open the cost planner')}
                  </Link>
                )
              }
            />
          ) : (
            <ul className="flex flex-col gap-3">
              {items.map((brief) => (
                <li key={brief.id}>
                  <Link to={`/trips/${brief.id}`} className="tonal-card p-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                    <div className="min-w-0 flex flex-col gap-1">
                      <p className="text-base font-bold font-title text-on-surface dark:text-on-dark [overflow-wrap:anywhere]">{brief.title}</p>
                      <p className={`text-sm ${muted}`}>
                        <span lang={pickLang(language, brief.destination.name.bn, brief.destination.name.en)}>
                          {pick(language, brief.destination.name.bn, brief.destination.name.en)}
                        </span>{' '}
                        · {tripLine(brief, language, t)}
                      </p>
                      <p className="flex flex-wrap gap-2 text-[11px] font-bold">
                        <span className="rounded-full border border-border px-2 py-0.5">
                          {t('নির্ভরযোগ্যতা', 'Confidence')}: {t(...CONFIDENCE[brief.confidence_label])}
                        </span>
                        {brief.is_demo && (
                          <span className="rounded-full border px-2 py-0.5 bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800">
                            {t('নমুনা দাম', 'Demo prices')}
                          </span>
                        )}
                        {brief.catalogue_changed && (
                          <span className="rounded-full border px-2 py-0.5 bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800">
                            {t('দাম বদলেছে', 'Prices changed')}
                          </span>
                        )}
                        {onDevice.has(brief.id) && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5">
                            <Smartphone size={11} aria-hidden="true" />
                            {t('ডিভাইসে রাখা', 'On this device')}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="shrink-0 sm:text-right">
                      <p className="text-lg font-bold text-on-surface dark:text-on-dark">{formatTaka(brief.display_total_expected, (n) => formatNumber(n, language))}</p>
                      <p className={`text-xs ${muted}`}>
                        {t('জনপ্রতি', 'Per person')} {formatTaka(brief.display_per_person_expected, (n) => formatNumber(n, language))}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};

/** One saved brief (E09, `/trips/:briefId`): the estimate snapshot, notes and contacts; edit, recalculate, copy, delete. */
export const TripBriefPage: React.FC = () => {
  const { briefId = '' } = useParams();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const { owner, online, loading } = useBriefOwner();
  const [brief, setBrief] = useState<TripBrief | null>(null);
  const [fromDevice, setFromDevice] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<null | 'save' | 'recalculate' | 'copy' | 'delete'>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canChange = online && !fromDevice;

  useEffect(() => {
    if (loading || !owner) return;
    let active = true;
    setError(null);
    setNotFound(false);
    void (async () => {
      const local = await readBrief(owner, briefId);
      if (!active) return;
      if (local) {
        setBrief(local);
        setFromDevice(true);
      }
      if (!online) {
        if (!local) setNotFound(true);
        return;
      }
      try {
        const server = await getTripBrief(briefId);
        if (!active) return;
        await keepBrief(owner, server);
        setBrief(server);
        setFromDevice(false);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          await forgetBrief(briefId);
          setBrief(null);
          setNotFound(true);
        } else if (!(local && unreachable(err))) {
          setError(err);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [owner, online, loading, briefId, attempt]);

  const keep = async (next: TripBrief) => {
    if (owner) await keepBrief(owner, next);
    setBrief(next);
    setFromDevice(false);
  };

  /** A failed change: a newer version elsewhere is reloaded; anything else is said in words. */
  const failed = (err: unknown) => {
    if (err instanceof ApiError && err.code === 'EDIT_CONFLICT') {
      setMessage({ tone: 'error', text: t('এই সংক্ষেপটি অন্য কোথাও বদলানো হয়েছে। সর্বশেষ সংস্করণ আনা হলো; আবার চেষ্টা করুন।', 'This brief was changed elsewhere. The latest version has been loaded; try again.') });
      setEditing(false);
      setAttempt((n) => n + 1);
    } else if (err instanceof ApiError && err.status === 404) {
      setNotFound(true);
    } else {
      setMessage({ tone: 'error', text: describeError(err, t) });
    }
  };

  const save = async (draft: BriefDraft) => {
    if (!brief) return;
    setBusy('save');
    setMessage(null);
    try {
      await keep(await updateTripBrief(brief.id, brief.version, briefBody(draft)));
      setEditing(false);
      setMessage({ tone: 'ok', text: t('পরিবর্তন সংরক্ষিত হয়েছে।', 'Changes saved.') });
    } catch (err) {
      failed(err);
    } finally {
      setBusy(null);
    }
  };

  const recalculate = async () => {
    if (!brief) return;
    setBusy('recalculate');
    setMessage(null);
    try {
      const result = await recalculateTripBrief(brief.id, brief.version);
      await keep(result.brief);
      const before = result.previous_display_total.expected;
      const after = result.brief.estimate.display_total.expected;
      const taka = (n: number) => formatTaka(n, (v) => formatNumber(v, language));
      setMessage({
        tone: 'ok',
        text: !result.changed
          ? t('দামের তালিকা বদলায়নি; হিসাব একই আছে।', 'The price list has not changed; the estimate is the same.')
          : before === after
            ? t(`বর্তমান দামে আবার হিসাব হয়েছে; মোট একই আছে (${taka(after)})।`, `Recalculated with current prices; the total is unchanged (${taka(after)}).`)
            : t(`বর্তমান দামে আবার হিসাব হয়েছে: মোট ${taka(before)} থেকে ${taka(after)}।`, `Recalculated with current prices: the total went from ${taka(before)} to ${taka(after)}.`),
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        setMessage({ tone: 'error', text: t('ভ্রমণের তারিখ পেরিয়ে গেছে, তাই আবার হিসাব করা যাবে না। নতুন তারিখে খরচ পরিকল্পনায় হিসাব করুন।', 'The trip date has passed, so it cannot be recalculated. Make a new estimate with new dates in the cost planner.') });
      } else if (err instanceof ApiError && err.code === 'PLANNER_NO_CATALOGUE') {
        setMessage({ tone: 'error', text: t('এই গন্তব্যের দামের তালিকা এখন নেই; সংরক্ষিত হিসাবটিই রইল।', 'This destination has no price list now; the saved estimate is kept.') });
      } else {
        failed(err);
      }
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    if (!brief) return;
    setBusy('copy');
    setMessage(null);
    try {
      const created = await copyTripBrief(brief.id);
      await keep(created);
      setEditing(false);
      navigate(`/trips/${created.id}`);
      setMessage({ tone: 'ok', text: t('একটি কপি তৈরি হয়েছে; এখন কপিটি দেখছেন।', 'A copy was made; you are now looking at the copy.') });
      requestAnimationFrame(() => heading.current?.focus());
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TRIP_BRIEF_LIMIT') {
        setMessage({ tone: 'error', text: t('আপনার ৫০টি ভ্রমণ সংক্ষেপ আছে। কপি করতে একটি মুছে দিন।', 'You have 50 trip briefs. Delete one to make a copy.') });
      } else {
        failed(err);
      }
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!brief) return;
    setBusy('delete');
    setMessage(null);
    try {
      await deleteTripBrief(brief.id, brief.version);
      await forgetBrief(brief.id);
      navigate('/trips', { state: { deleted: brief.title } });
    } catch (err) {
      failed(err);
      setBusy(null);
    }
  };

  // Export (E13): the browser's print dialog, where "Save as PDF" is one of the printers. It prints the
  // copy on screen, so it works offline. The page prints light whatever the theme (AppLayout hides the
  // navigation in print).
  useEffect(() => {
    const root = document.documentElement;
    let wasDark = false;
    const before = () => {
      wasDark = root.classList.contains('dark');
      root.classList.remove('dark');
    };
    const after = () => {
      if (wasDark) root.classList.add('dark');
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  const exportBrief = () => window.print();

  const back = (
    <Link to="/trips" className="self-start print:hidden inline-flex items-center gap-1.5 min-h-11 text-sm font-semibold text-primary underline-offset-4 hover:underline">
      <ArrowLeft size={14} aria-hidden="true" />
      {t('সব ভ্রমণ সংক্ষেপ', 'All trip briefs')}
    </Link>
  );

  if (loading || (owner && !brief && !notFound && !error)) {
    return (
      <div className="flex flex-col gap-6 pb-12 max-w-3xl">
        {back}
        <LoadingState label={t('ভ্রমণ সংক্ষেপ আনা হচ্ছে…', 'Loading the trip brief…')} />
      </div>
    );
  }
  if (!owner) {
    return (
      <div className="flex flex-col gap-6 pb-12 max-w-3xl">
        {back}
        <GuestView />
      </div>
    );
  }
  if (notFound) {
    return (
      <div className="flex flex-col gap-6 pb-12 max-w-3xl">
        {back}
        <EmptyState
          title={t('ভ্রমণ সংক্ষেপটি পাওয়া যায়নি', 'Trip brief not found')}
          hint={
            online
              ? t('এটি মুছে ফেলা হয়েছে, অথবা আপনার অ্যাকাউন্টের নয়।', 'It was deleted, or it does not belong to your account.')
              : t('এটি এই ডিভাইসে রাখা নেই। ইন্টারনেট ফিরলে আবার চেষ্টা করুন।', 'It is not kept on this device. Try again when you are online.')
          }
        />
      </div>
    );
  }
  if (error || !brief) {
    return (
      <div className="flex flex-col gap-6 pb-12 max-w-3xl">
        {back}
        <ErrorState error={error} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-12 max-w-3xl">
      {back}
      <div className="flex flex-col gap-1">
        <h1 ref={heading} tabIndex={-1} className="text-2xl sm:text-3xl font-bold font-title text-on-surface dark:text-on-dark tracking-tight outline-none [overflow-wrap:anywhere]">
          {brief.title}
        </h1>
        <p className={`text-sm ${muted}`}>
          <span lang={pickLang(language, brief.destination.name.bn, brief.destination.name.en)}>{pick(language, brief.destination.name.bn, brief.destination.name.en)}</span> ·{' '}
          {tripLine(brief, language, t)}
        </p>
        <p className={`text-xs ${muted}`}>
          {t('শেষ পরিবর্তন', 'Last changed')} {formatDateTime(brief.updated_at, language)}
        </p>
      </div>

      {fromDevice && (
        <div className="print:hidden">
          <OfflineCopyNotice />
        </div>
      )}
      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`${message.tone === 'error' ? errorNotice : `${noticeClass} bg-primary/10 border-primary/30`} print:hidden`}>
          {message.text}
        </p>
      )}
      {brief.catalogue_changed === true && (
        <p className={amberNotice}>
          <RefreshCw size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t('সংরক্ষণের পর দামের তালিকা বদলেছে। বর্তমান দামে দেখতে "আবার হিসাব করুন" চাপুন।', 'Prices have changed since this was saved. Press "Recalculate" to see it with current prices.')}
        </p>
      )}
      {brief.catalogue_changed === null && !fromDevice && (
        <p className={amberNotice}>
          <FlaskConical size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t('এই গন্তব্যের দামের তালিকা এখন নেই; সংরক্ষিত হিসাবটি দেখানো হচ্ছে।', 'This destination has no price list now; the saved estimate is shown.')}
        </p>
      )}

      <div className="flex flex-wrap gap-2 print:hidden">
        <Button type="button" variant="outline" disabled={editing} onClick={exportBrief}>
          <Printer aria-hidden="true" />
          {t('এক্সপোর্ট (প্রিন্ট বা PDF)', 'Export (print or PDF)')}
        </Button>
        <Button type="button" variant="outline" disabled={!canChange || busy !== null} onClick={() => setEditing(true)}>
          <Pencil aria-hidden="true" />
          {t('নাম, নোট ও যোগাযোগ বদলান', 'Edit title, notes and contacts')}
        </Button>
        <Button type="button" variant="outline" disabled={!canChange || busy !== null} onClick={() => void recalculate()}>
          {busy === 'recalculate' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
          {t('আবার হিসাব করুন', 'Recalculate')}
        </Button>
        {/* #261: change dates, group or choices in the planner, starting from this brief's trip; saving there makes a new brief. */}
        <Link
          to={`/planner?${plannerFormToParams(tripToPlannerForm(brief.destination.id, brief.estimate.trip)).toString()}`}
          className={buttonVariants({ variant: 'outline' })}
        >
          <Calculator aria-hidden="true" />
          {t('খরচ পরিকল্পনায় ভ্রমণ বদলান', 'Change the trip in the planner')}
        </Link>
        <Button type="button" variant="outline" disabled={!canChange || busy !== null} onClick={() => void copy()}>
          {busy === 'copy' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {t('কপি করুন', 'Copy')}
        </Button>
        <Dialog>
          <DialogTrigger asChild>
            <Button type="button" variant="ghost" disabled={!canChange || busy !== null} className="text-destructive hover:text-destructive">
              {busy === 'delete' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
              {t('মুছুন', 'Delete')}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t(`"${brief.title}" মুছবেন?`, `Delete "${brief.title}"?`)}</DialogTitle>
              <DialogDescription>
                {t(
                  'ভ্রমণ সংক্ষেপ, এর নোট ও যোগাযোগ স্থায়ীভাবে মুছে যাবে, এই ডিভাইস থেকেও। এটি ফেরানো যাবে না।',
                  'The brief, its notes and contacts are deleted for good, from this device too. This cannot be undone.',
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  {t('বাতিল', 'Cancel')}
                </Button>
              </DialogClose>
              <DialogClose asChild>
                <Button type="button" variant="destructive" onClick={() => void remove()}>
                  <Trash2 aria-hidden="true" />
                  {t('মুছুন', 'Delete')}
                </Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      {!canChange && (
        <p className={`text-xs ${muted} print:hidden`}>
          {t('বদলানো, আবার হিসাব, কপি ও মোছার জন্য ইন্টারনেট লাগবে। এক্সপোর্ট ইন্টারনেট ছাড়াও হয়।', 'Editing, recalculating, copying and deleting need a connection. Export works without one.')}
        </p>
      )}

      <section aria-labelledby="brief-notes-heading" className="tonal-card p-6 flex flex-col gap-4">
        <h2 id="brief-notes-heading" className="text-base font-bold font-title text-on-surface dark:text-on-dark">
          {t('নোট ও যোগাযোগ', 'Notes and contacts')}
        </h2>
        {editing ? (
          <BriefEditor brief={brief} busy={busy === 'save'} onSave={(draft) => void save(draft)} onCancel={() => setEditing(false)} />
        ) : (
          <>
            {brief.notes ? (
              <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere] text-on-surface dark:text-on-dark">{brief.notes}</p>
            ) : (
              <p className={`text-sm ${muted}`}>{t('কোনো নোট নেই।', 'No notes.')}</p>
            )}
            {brief.contacts.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {brief.contacts.map((contact, index) => (
                  <li key={index} className="rounded-lg border border-border p-3 flex flex-col gap-0.5">
                    <p className="text-sm font-semibold text-on-surface dark:text-on-dark [overflow-wrap:anywhere]">{contact.name}</p>
                    {contact.phone && (
                      <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="self-start inline-flex items-center gap-1.5 min-h-8 text-sm font-semibold text-primary underline underline-offset-2">
                        <Phone size={14} aria-hidden="true" />
                        {language === 'bn' ? localDigits(contact.phone, 'bn') : contact.phone}
                      </a>
                    )}
                    {contact.note && <p className={`text-xs ${muted} [overflow-wrap:anywhere]`}>{contact.note}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`text-sm ${muted}`}>{t('কোনো যোগাযোগ যোগ করা হয়নি।', 'No contacts added.')}</p>
            )}
          </>
        )}
      </section>

      <EstimateResult estimate={brief.estimate} outdated={false} />
      <TripLinks destination={brief.destination} offlinePack />
      <p className={`hidden print:block text-xs ${muted}`}>
        {t(`অভিযাত্রী থেকে এক্সপোর্ট করা, ${formatDateTime(new Date().toISOString(), language)}। দাম বদলাতে পারে; ভ্রমণের আগে মিলিয়ে নিন।`, `Exported from Abhijatri on ${formatDateTime(new Date().toISOString(), language)}. Prices can change; check them before you travel.`)}
      </p>
    </div>
  );
};
