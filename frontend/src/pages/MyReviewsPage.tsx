import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FilePenLine, Flag, Loader2, PenSquare, Search, Undo2, WifiOff } from 'lucide-react';
import { ApiError, NETWORK_ERROR } from '../api/client';
import { sharedDestinationList } from '../hooks/useDestinationCatalog';
import { detectReviewLanguage, getGuestReviews, getMyReviews, withdrawMemberReview } from '../api/reviews';
import { useIdempotencyKeys } from '../hooks/useIdempotencyKeys';
import { Notice, linkClass } from '../components/auth/AccountUi';
import { EmptyState, LoadingState, describeError, AccountNeedsConnection } from '../components/common/StatusViews';
import { STATUS_LABEL, reviewTextLang } from '../components/reviews/reviewLabels';
import { StatusChip } from '../components/reviews/StatusChip';
import { useLanguage } from '../context/LanguageContext';
import { useSession } from '../context/SessionContext';
import type { DestinationSummary, ReviewStatus, ReviewSummary } from '../types';
import { formatCalendarDate, formatNumber, formatTimestamp, pick } from '../utils/format';
import { canEdit, canWithdraw } from '../utils/reviewAuthor';

const PAGE_SIZE = 20;
const STATUSES = Object.keys(STATUS_LABEL) as ReviewStatus[];

/** The signed-in member's own reviews: filters, newest first, "Show more" paging (Review.md 9.3, Gantt R09). */
export const MyReviewsPage: React.FC = () => {
  const { t, language } = useLanguage();
  // A retried action reuses its Idempotency-Key, so a lost response is replayed, not repeated (R16).
  const withdrawKeys = useIdempotencyKeys();
  const { session, status: sessionStatus, status, refresh } = useSession();
  const [params, setParams] = useSearchParams();
  const statusFilter = (STATUSES.includes(params.get('status') as ReviewStatus) ? params.get('status') : '') as ReviewStatus | '';
  const destinationFilter = params.get('destination') ?? '';
  const keyword = params.get('q') ?? '';
  const reportedOnly = params.get('reported') === 'true';
  const isGuest = session.kind === 'guest';
  const [draftKeyword, setDraftKeyword] = useState(keyword);
  // The box follows the address: "Clear filters", Back and Forward all show the keyword in use.
  useEffect(() => setDraftKeyword(keyword), [keyword]);
  const fetchPage = isGuest ? getGuestReviews : getMyReviews;

  const [items, setItems] = useState<ReviewSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [moreError, setMoreError] = useState<unknown>(null);
  const [destinations, setDestinations] = useState<DestinationSummary[]>([]);
  const [announce, setAnnounce] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  // The shared list (fetched once per tab, useDestinationCatalog), for the destination filter.
  useEffect(() => {
    let active = true;
    sharedDestinationList()
      .then((items) => {
        if (active) setDestinations(items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // A new filter starts again from the newest page: the old cursor belongs to the old listing.
  useEffect(() => {
    if (sessionStatus !== 'ready') return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCursor(null);
    fetchPage({ status: statusFilter, destinationId: destinationFilter, q: keyword, reported: reportedOnly, limit: PAGE_SIZE })
      .then((page) => {
        if (cancelled) return;
        setItems(page.items);
        setCursor(page.next_cursor);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionStatus, isGuest, statusFilter, destinationFilter, keyword, reportedOnly, attempt]);

  const loadMore = useCallback(async () => {
    if (!cursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await fetchPage({ status: statusFilter, destinationId: destinationFilter, q: keyword, reported: reportedOnly, after: cursor, limit: PAGE_SIZE });
      const fresh = page.items.filter((item) => !items.some((have) => have.id === item.id));
      setItems((prev) => [...prev, ...fresh]);
      setCursor(page.next_cursor);
      setAnnounce(t(`আরও ${formatNumber(fresh.length, 'bn')}টি রিভিউ লোড হয়েছে।`, `${fresh.length} more reviews loaded.`));
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === 'INVALID_CURSOR') setAttempt((n) => n + 1); // start the list again
      else setMoreError(err);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, statusFilter, destinationFilter, keyword, reportedOnly, fetchPage, items, t]);

  const setFilter = (key: 'status' | 'destination' | 'q' | 'reported', value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const withdraw = async (review: ReviewSummary) => {
    setBusyId(review.id);
    setMessage(null);
    try {
      const key = withdrawKeys.keyFor({ review: review.id, version: review.version });
      const result = await withdrawMemberReview(review.id, review.version, key);
      withdrawKeys.reset();
      setItems((prev) => prev.map((item) => (item.id === review.id ? { ...item, status: result.status, version: result.version } : item)));
      setMessage({ tone: 'success', text: t('রিভিউ প্রত্যাহার করা হয়েছে।', 'Review withdrawn.') });
      setConfirming(null);
    } catch (err: unknown) {
      const conflict = err instanceof ApiError && err.code === 'REVIEW_VERSION_CONFLICT';
      setMessage({ tone: 'error', text: conflict ? t('রিভিউটি বদলে গেছে। তালিকা রিলোড করা হচ্ছে।', 'The review changed. Reloading the list.') : describeError(err, t) });
      if (conflict) setAttempt((n) => n + 1);
    } finally {
      setBusyId(null);
    }
  };

  const destinationName = (id: string): string => {
    const found = destinations.find((d) => d.id === id);
    return found ? pick(language, found.name_bn, found.name_en) : id.slice(0, 8);
  };

  if (sessionStatus === 'loading') return <LoadingState />;
  if (status === 'unreachable') return <AccountNeedsConnection onRetry={() => void refresh()} />;

  const offlineFailure = error instanceof ApiError && error.code === NETWORK_ERROR;

  return (
    <div className="flex flex-col gap-5 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 ref={heading} className="text-2xl font-bold font-title text-on-surface dark:text-on-dark">{t('আমার রিভিউ', 'My reviews')}</h1>
        <Link to="/reviews/write" className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full bg-surface-sage dark:bg-dark-surface-2 text-forest-primary dark:text-neon-lime text-xs font-bold font-title">
          <PenSquare size={16} aria-hidden="true" />
          {t('নতুন রিভিউ লিখুন', 'Write a review')}
        </Link>
      </div>

      <form role="search" aria-label={t('রিভিউ ফিল্টার', 'Review filters')} className="flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); setFilter('q', draftKeyword.trim()); }}>
        <div className="flex flex-col gap-1">
          <label htmlFor="my-status" className="text-xs font-bold text-on-surface-variant dark:text-on-dark-muted">{t('অবস্থা', 'Status')}</label>
          <select id="my-status" value={statusFilter} onChange={(e) => setFilter('status', e.target.value)} className="min-h-[44px] px-3 rounded-xl bg-surface-sage/40 dark:bg-dark-surface-2 text-sm">
            <option value="">{t('সব অবস্থা', 'All statuses')}</option>
            {STATUSES.map((s) => (<option key={s} value={s}>{t(...STATUS_LABEL[s])}</option>))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="my-destination" className="text-xs font-bold text-on-surface-variant dark:text-on-dark-muted">{t('গন্তব্য', 'Destination')}</label>
          <select id="my-destination" value={destinationFilter} onChange={(e) => setFilter('destination', e.target.value)} className="min-h-[44px] px-3 rounded-xl bg-surface-sage/40 dark:bg-dark-surface-2 text-sm">
            <option value="">{t('সব গন্তব্য', 'All destinations')}</option>
            {destinations.map((d) => (<option key={d.id} value={d.id}>{pick(language, d.name_bn, d.name_en)}</option>))}
          </select>
        </div>
        <div className="flex flex-col gap-1 grow basis-48">
          <label htmlFor="my-keyword" className="text-xs font-bold text-on-surface-variant dark:text-on-dark-muted">{t('শব্দ দিয়ে খুঁজুন', 'Search by keyword')}</label>
          <div className="flex gap-2">
            <input
              id="my-keyword"
              type="search"
              value={draftKeyword}
              maxLength={100}
              onChange={(e) => setDraftKeyword(e.target.value)}
              placeholder={t('শিরোনাম বা লেখা', 'Title or text')}
              className="min-h-[44px] grow min-w-0 px-3 rounded-xl bg-surface-sage/40 dark:bg-dark-surface-2 text-sm"
            />
            <button type="button" onClick={() => setFilter('q', draftKeyword.trim())} className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-full bg-forest-primary text-white dark:bg-neon-lime dark:text-dark-bg-base text-xs font-bold">
              <Search size={14} aria-hidden="true" />{t('খুঁজুন', 'Search')}
            </button>
          </div>
        </div>
        <label className="self-end min-h-[44px] inline-flex items-center gap-2 text-xs font-bold">
          <input type="checkbox" checked={reportedOnly} onChange={(e) => setFilter('reported', e.target.checked ? 'true' : '')} className="size-4" />
          {t('রিপোর্ট করা (মডারেটর সিদ্ধান্ত নিয়েছেন)', 'Reported (a moderator decided)')}
        </label>
        {(statusFilter || destinationFilter || keyword || reportedOnly) && (
          <button type="button" onClick={() => { setDraftKeyword(''); setParams(new URLSearchParams(), { replace: true }); }} className="self-end min-h-[44px] px-4 text-xs font-bold underline">
            {t('ফিল্টার মুছুন', 'Clear filters')}
          </button>
        )}
      </form>

      {!online && (
        <Notice tone="info">
          <span className="inline-flex items-center gap-2"><WifiOff size={16} aria-hidden="true" />{t('আপনি অফলাইনে আছেন। অনলাইনে ফিরলে রিভিউ দেখা যাবে।', 'You are offline. Your reviews load when you reconnect.')}</span>
        </Notice>
      )}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      {loading && <LoadingState label={t('রিভিউ লোড হচ্ছে…', 'Loading your reviews…')} />}
      {!loading && error !== null && (
        <div role="alert" className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-200 text-sm flex flex-col gap-2">
          <p>{offlineFailure ? t('সার্ভারের সাথে সংযোগ করা যায়নি।', 'Could not reach the server.') : describeError(error, t)}</p>
          {error instanceof ApiError && error.requestId && <p className="text-[11px]">{t('রেফারেন্স', 'Reference')}: <span className="font-mono">{error.requestId}</span></p>}
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="self-start min-h-[44px] px-4 rounded-full border border-red-700 text-xs font-bold">{t('আবার চেষ্টা করুন', 'Retry')}</button>
        </div>
      )}
      {!loading && !error && items.length === 0 && (
        <EmptyState
          variant={statusFilter || destinationFilter || keyword || reportedOnly ? 'no-results' : 'empty'}
          title={statusFilter || destinationFilter || keyword || reportedOnly ? t('এই ফিল্টারে কোনো রিভিউ নেই', 'No reviews match these filters') : t('আপনি এখনও কোনো রিভিউ লেখেননি', 'You have not written a review yet')}
          action={
            statusFilter || destinationFilter || keyword || reportedOnly ? (
              <button type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })} className={`${linkClass} min-h-[44px]`}>
                {t('ফিল্টার মুছুন', 'Clear filters')}
              </button>
            ) : (
              <Link to="/destinations" className={linkClass}>{t('গন্তব্য দেখুন', 'Browse destinations')}</Link>
            )
          }
        />
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label={t('আপনার রিভিউ', 'Your reviews')}>
          {items.map((review) => (
            <li key={review.id} className="tonal-card p-4 flex flex-col gap-2" data-review-id={review.id}>
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <p className="text-sm font-bold font-title">{destinationName(review.destination_id)} · <span className="font-normal">{formatCalendarDate(review.visit_month, language)}</span></p>
                <span className="inline-flex items-center gap-2">
                  {review.reported && <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-full bg-amber-100 text-amber-900"><Flag size={12} aria-hidden="true" />{t('রিপোর্ট হয়েছিল', 'Was reported')}</span>}
                  <StatusChip status={review.status} />
                </span>
              </div>
              {/* The list has no declared language, so the title's script decides (as in the public feed; M1-28). */}
              <p lang={reviewTextLang(detectReviewLanguage(review.title))} className="text-base font-semibold">{review.title}</p>
              <p className="text-xs text-on-surface-variant dark:text-on-dark-muted"><span role="img" aria-label={t(`৫-এর মধ্যে ${formatNumber(review.overall_rating, 'bn')} তারকা`, `${review.overall_rating} out of 5 stars`)}>{'★'.repeat(review.overall_rating)}{'☆'.repeat(5 - review.overall_rating)}</span> · {formatTimestamp(review.created_at, language)}</p>
              {review.status === 'REJECTED' && review.appeal_deadline && (
                <p className="text-xs">{t('আপিলের শেষ সময়', 'Appeal deadline')}: {formatTimestamp(review.appeal_deadline, language)}</p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {isGuest ? (
                  <Link to="/reviews/receipt" className="min-h-[44px] inline-flex items-center px-4 rounded-full border text-xs font-bold">{t('রিসিপ্ট দিয়ে পরিচালনা করুন', 'Manage with receipt')}</Link>
                ) : (
                  <Link to={`/account/reviews/${review.id}`} className="min-h-[44px] inline-flex items-center px-4 rounded-full border text-xs font-bold">{t('দেখুন', 'View')}</Link>
                )}
                {!isGuest && canEdit(review.status) && (
                  <Link to={`/account/reviews/${review.id}/edit`} className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-full bg-forest-primary text-white dark:bg-neon-lime dark:text-dark-bg-base text-xs font-bold">
                    <FilePenLine size={14} aria-hidden="true" />{t('সম্পাদনা', 'Edit')}
                  </Link>
                )}
                {!isGuest && review.status === 'REJECTED' && (
                  <Link to="/account/appeals" className="min-h-[44px] inline-flex items-center px-4 rounded-full border text-xs font-bold">{t('আপিল', 'Appeal')}</Link>
                )}
                {!isGuest && canWithdraw(review.status) &&
                  (confirming === review.id ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-xs">{t('প্রত্যাহার করলে রিভিউটি সরে যাবে। নিশ্চিত?', 'Withdrawing removes the review. Are you sure?')}</span>
                      <button type="button" disabled={busyId === review.id} onClick={() => void withdraw(review)} className="min-h-[44px] px-4 rounded-full bg-red-700 text-white text-xs font-bold disabled:opacity-60">{t('হ্যাঁ, প্রত্যাহার করুন', 'Yes, withdraw')}</button>
                      <button type="button" onClick={() => setConfirming(null)} className="min-h-[44px] px-4 rounded-full border text-xs font-bold">{t('বাতিল', 'Cancel')}</button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirming(review.id)} className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-full border border-red-300 text-red-700 dark:text-red-300 text-xs font-bold">
                      <Undo2 size={14} aria-hidden="true" />{t('প্রত্যাহার', 'Withdraw')}
                    </button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {moreError !== null && <p role="alert" className="text-xs text-error-alert dark:text-red-400">{describeError(moreError, t)}</p>}
      {!loading && !error && items.length > 0 && (cursor ? (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="self-center inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full border border-surface-muted dark:border-dark-surface-2 text-xs font-bold font-title text-forest-primary dark:text-neon-lime disabled:opacity-60">
          {loadingMore && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
          {t('আরও রিভিউ দেখুন', 'Show more reviews')}
        </button>
      ) : (
        <p className="text-center text-xs text-on-surface-variant dark:text-on-dark-muted">{t('এটাই আপনার সব রিভিউ।', 'That is all your reviews.')}</p>
      ))}
      {!isGuest && (
      <>
      {/* A review written as a guest belongs to its receipt, not to the account, so it is not in this list. */}
      <p className="text-center text-xs text-on-surface-variant dark:text-on-dark-muted">
        {t('অ্যাকাউন্ট খোলার আগে অতিথি হিসেবে রিভিউ দিয়েছিলেন? ', 'Wrote a review as a guest, before you had an account? ')}
        <Link to="/reviews/receipt" className="font-semibold underline underline-offset-2 text-forest-primary dark:text-neon-lime">
          {t('রিসিপ্ট দিয়ে দেখুন', 'Check it with its receipt')}
        </Link>
      </p>
      </>
      )}
      {isGuest && <p className="text-center text-xs text-on-surface-variant dark:text-on-dark-muted">{t('এই তালিকা শুধু এই ব্রাউজারে লেখা রিভিউ দেখায়। সম্পাদনা, প্রত্যাহার বা আপিলের জন্য রিসিপ্ট লাগবে।', 'This list shows reviews written from this browser. Editing, withdrawing or appealing needs the receipt.')}</p>}
      <div className="sr-only" role="status" aria-live="polite">{announce}</div>
    </div>
  );
};
