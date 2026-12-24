import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, CalendarDays, MapPin, MessageCircle, Plus, Search, Shield, Users } from 'lucide-react';
import { sharedDestinationList } from '../hooks/useDestinationCatalog';
import {
  acceptInvitation, addMeetingPoint, answerCheckin, approveJoinRequest, blockPerson, cancelTour, deleteMeetingPoint, createTour, declineInvitation,
  declineJoinRequest, editTour, findPeople, findTours, getItinerary, decideSuggestion, saveItinerary, suggestItineraryItem, getMessages, getSafety, getTourAccess,
  getBlocks, getMyInvitations, getTourByCode, getTourDashboard, getTourSummary, getTourWorkspace, getTravelPreferences, invitePerson,
  leaveTour, lowerMinimum, markMessagesRead, publishTour, raiseSos, regenerateTourCode, removeTourMember,
  reportTour, requestCheckin, requestToJoin, saveDiscovery, saveSafety, saveTravelPreferences, setMemberRole, setRecruitment, transferOwnership, unblockPerson, withdrawJoinRequest,
  type BlockedPerson, type TourInvitation,
  type ChatView, type ItineraryView, type TravelPreferencesInput, preferencesInput, type SafetyView, type TourAccess, type TourCard,
  type ClosedTourSummary, type TourDashboard, type TourWorkspace,
} from '../api/tours';
import { ApiError } from '../api/client';
import { getTourLedger } from '../api/ledgers';
import { LedgerView } from '../features/ledgers/LedgerView';
import { RequestCard } from '../features/tours/RequestCard';
import { Notice, accountErrorMessage, primaryButtonClass } from '../components/auth/AccountUi';
import { ErrorState, LoadingState } from '../components/common/StatusViews';
import { useLanguage } from '../context/LanguageContext';
import { useSession } from '../context/SessionContext';
import { ACTIVITY, ALERT, blockerText, BUDGET_BASIS, BUDGET_INCLUDES, COMPANION_AGE, DECLINE_REASON, DIVISION, formProblemText, ITEM_KIND, label, LIFECYCLE, MESSAGE_SENDER, PACE, POLICY, RECRUITMENT, REMOVE_REASON, REPORT_REASON, REQUEST_STATE, ROLE, SORT, STYLE, TRANSPORT } from '../features/tours/text';
import { addDays, changedBody, checkTourEdit, checkTourForm, formFromTour, lockedFields, defaultDeadline, dhakaNow, emptyTourForm, JOIN_QUESTION_MAX, latestDeadline, MAX_DESTINATIONS, serverProblems, toggle, tourBody, type CreateTourForm, type FormProblem } from '../features/tours/createForm';
import { RULE, rulesBody, STANDARD_RULES, tourRules } from '../features/tours/rules';
import { openTab, tourTabPath } from '../features/tours/tabs';
import { useTourAction } from '../features/tours/actions';
import { TourAtAGlance } from '../features/tours/AtAGlance';
import { isClosedTour, summaryAsWorkspace } from '../features/tours/summary';
import { keyChangeLines, tourLabel } from '../features/tours/changes';
import { chatLines } from '../features/tours/chatLines';
import { startPolling } from '../features/tours/polling';
import { dayDate, draftFrom, ITEM_KINDS, listBody, moveWithinDay, NOTES_MAX, ordered, proposalItem, readDraft, TITLE_MAX, TITLE_MIN, type ItineraryDraft, type ItineraryItem, type ItineraryItemInput } from '../features/tours/itinerary';
import { usePageTitle } from '../utils/pageTitle';
import { cacheChat, cachedChat, chatEpoch, flushChatOutbox, pendingChat, queueChat } from '../offline/tourChat';
import type { DestinationSummary } from '../types';
import { currentDisplayDate, formatCalendarDate, formatDateTime, formatNumber, localDigits } from '../utils/format';

/** Tab names of a tour (#153). */
const TAB: Record<string, readonly [string, string]> = {
  overview: ['সারসংক্ষেপ', 'Overview'],
  tourmates: ['ট্যুরমেট', 'Tourmates'],
  itinerary: ['ভ্রমণসূচি', 'Itinerary'],
  discussion: ['আলোচনা', 'Discussion'],
  budget: ['খরচ', 'Budget'],
  safety: ['নিরাপত্তা', 'Safety'],
};

const field = 'w-full rounded-xl border border-surface-muted/40 bg-white/70 dark:bg-dark-surface-2 px-3 py-2.5 text-sm';
const panel = 'tonal-card p-5 flex flex-col gap-3';

function useAccess() {
  const [access, setAccess] = useState<TourAccess | null>(null);
  // The failure itself, not its text: the shared error view words it, offers sign-in or Try again (#158).
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError(null);
    void getTourAccess().then((value) => { if (active) setAccess(value); }).catch((reason: unknown) => { if (active) setError(reason); });
    return () => { active = false; };
  }, [attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { access, error, retry };
}

function AccessBoundary({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const { access, error, retry } = useAccess();
  if (!access && error === null) return <LoadingState />;
  if (error !== null) return <div className="max-w-xl py-6"><ErrorState error={error} onRetry={retry} offlineHint={t('Tours খুলতে ইন্টারনেট সংযোগ লাগে। সংযোগ ফিরলে আবার চেষ্টা করুন।', 'Tours needs a connection. Try again when you are back online.')} /></div>;
  if (access?.reason === 'FEATURE_OFF') return <div className="max-w-xl py-6 flex flex-col gap-4"><Shield size={34} /><h1 className="text-2xl font-bold">{t('Tours এখনো চালু হয়নি', 'Tours is not open yet')}</h1><p>{t('Tours ও ট্যুরমেট এখনো সবার জন্য চালু করা হয়নি। চালু হলে এখানেই দেখতে পাবেন।', 'Tours and Tourmate have not been switched on yet. They will appear here once they are.')}</p></div>;
  if (!access?.access) return <div className="max-w-xl py-6 flex flex-col gap-4"><Shield size={34} /><h1 className="text-2xl font-bold">{t('Tours শুধু যাচাইকৃত প্রাপ্তবয়স্ক সদস্যদের জন্য', 'Tours is for verified adult members')}</h1><p>{access?.reason === 'NOT_VERIFIED' ? t('পরিচয় যাচাই সম্পন্ন করলে ট্যুর তৈরি ও সঙ্গী খুঁজতে পারবেন।', 'Complete identity verification to create tours and find travel companions.') : access?.reason === 'UNDER_18' ? t('Tours শুধু ১৮ বছর বা তার বেশি বয়সীদের জন্য।', 'Tours is only for members aged 18 or over.') : t('এই অ্যাকাউন্টে Tours এখন উপলভ্য নয়।', 'Tours is not available for this account.')}</p>{access?.reason === 'NOT_VERIFIED' && <Link to="/verify" className={`${primaryButtonClass} px-5 self-start`}>{t('যাচাই শুরু করুন', 'Start verification')}</Link>}</div>;
  return <>{children}</>;
}

/** "21 Jan 2027 – 23 Jan 2027" in the reader's language and digits (#153). */
function dateRange(start: string, end: string, language: 'bn' | 'en'): string {
  return `${formatCalendarDate(start, language)} – ${formatCalendarDate(end, language)}`;
}

/** "Starts in 5 days" and similar labels as small chips (FE-14). */
export function TourLabels({ labels }: { labels: string[] }) {
  const { t, language } = useLanguage();
  const words = labels.map((code) => tourLabel(code, t, language)).filter((text): text is string => !!text);
  if (!words.length) return null;
  return <ul className="flex flex-wrap gap-2" aria-label={t('ট্যুরের অবস্থা', 'Tour status')}>{words.map((text) => <li key={text} className="rounded-full bg-muted px-3 py-1 text-xs font-bold">{text}</li>)}</ul>;
}

function TourCardView({ tour, action }: { tour: TourCard; action?: React.ReactNode }) {
  const { t, language } = useLanguage();
  return <article className={panel}>
    <div className="flex justify-between gap-3"><div><p className="text-xs font-bold text-forest-primary">{tour.public_id} · {label(LIFECYCLE, tour.lifecycle, t)}</p><h3 className="text-lg font-bold">{tour.title}</h3></div>{tour.match?.score != null && <span className="rounded-full bg-forest-primary text-primary-foreground px-3 py-1 h-fit text-sm font-bold">{formatNumber(tour.match.score, language)}%</span>}</div>
    <TourLabels labels={tour.labels ?? []} />
    <p className="text-sm flex gap-2"><MapPin size={16} />{tour.destinations.map((item) => t(item.name_bn, item.name_en)).join(' · ')}</p>
    <p className="text-sm flex gap-2"><CalendarDays size={16} />{dateRange(tour.start_date, tour.end_date, language)}</p>
    <p className="text-sm flex gap-2"><Users size={16} />{formatNumber(tour.members.approved, language)}/{formatNumber(tour.members.maximum, language)} · {t(`ন্যূনতম ${formatNumber(tour.members.minimum, language)}`, `minimum ${tour.members.minimum}`)} · {label(POLICY, tour.policy, t)}</p>
    {tour.is_at_risk && <Notice tone="info">{t('ন্যূনতম সদস্য না হলে এই ট্যুর বাতিল হতে পারে।', 'This tour is at risk of cancellation unless it reaches its minimum.')}</Notice>}
    <div className="flex flex-wrap gap-2"><Link className={`${primaryButtonClass} px-4`} to={`/tours/${tour.public_id}`}>{t('খুলুন', 'Open')}</Link>{action}</div>
  </article>;
}

export const ToursPage: React.FC = () => <AccessBoundary><ToursDashboard /></AccessBoundary>;

function ToursDashboard() {
  const { t, language } = useLanguage();
  const [data, setData] = useState<TourDashboard | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => getTourDashboard().then(setData).catch((reason) => setError(accountErrorMessage(reason, t))), [t]);
  useEffect(() => { void load(); }, [load]);
  const action = useTourAction();
  if (!data && !error) return <LoadingState />;
  const completion = data?.preferences_completion ?? 0;
  const firstVisit = !!data && !data.my_tours.length && !data.drafts.length && !data.requests.sent.length && !data.invitations.length;
  return <div className="flex flex-col gap-7 pb-12">
    <div className="flex flex-wrap justify-between gap-3"><div><h1 className="text-3xl font-bold">{t('Tours ও TourMates', 'Tours & TourMates')}</h1><p>{t('পরিকল্পনা করুন, যাচাইকৃত সঙ্গী খুঁজুন, নিরাপদে সমন্বয় করুন।', 'Plan together, find verified companions, and coordinate safely.')}</p></div><div className="flex gap-2"><Link to="/tours/find" className={`${primaryButtonClass} px-4`}><Search size={16} />{t('ট্যুর খুঁজুন', 'Find tours')}</Link><Link to="/tours/new" className={`${primaryButtonClass} px-4`}><Plus size={16} />{t('ট্যুর তৈরি করুন', 'Create')}</Link></div></div>
    {error && <Notice tone="error">{error}</Notice>}
    {data?.alerts.map((item) => <Notice key={`${item.kind}-${item.public_id}`} tone="info"><AlertTriangle size={15} className="inline" /> {item.title}: {label(ALERT, item.kind, t)} {item.count ? `(${formatNumber(item.count, language)})` : ''}</Notice>)}
    <section><h2 className="text-xl font-bold mb-3">{t('আমার ট্যুর', 'My tours')}</h2><div className="grid md:grid-cols-2 gap-4">{data?.my_tours.map((tour) => <TourCardView key={tour.public_id} tour={tour} />)}{!data?.my_tours.length && (firstVisit
      // A member with nothing here yet gets how TourMate works and its two ways in (#225).
      ? <div className="md:col-span-2 flex flex-col gap-2 text-sm"><p>{t('অন্য কারও ট্যুরে যোগ দিন, অথবা নিজের ট্যুর তৈরি করে যাচাইকৃত সঙ্গী খুঁজুন।', "Join someone's tour, or create your own and find verified companions.")}</p><p className="flex flex-wrap gap-x-4"><Link to="/tours/find" className="font-semibold underline underline-offset-2 min-h-11 inline-flex items-center">{t('ট্যুর খুঁজুন', 'Find a tour')}</Link><Link to="/tours/new" className="font-semibold underline underline-offset-2 min-h-11 inline-flex items-center">{t('ট্যুর তৈরি করুন', 'Create a tour')}</Link></p></div>
      : <p className="text-sm">{t('এখনো কোনো চলমান ট্যুর নেই।', 'No active tours yet.')}</p>)}</div></section>
    {/* Only when there are drafts: an empty heading looked like content that failed to load (#225). */}
    {!!data?.drafts.length && <section><h2 className="text-xl font-bold mb-3">{t('খসড়া', 'Drafts')}</h2><div className="grid md:grid-cols-2 gap-4">{data.drafts.map((tour) => <TourCardView key={tour.public_id} tour={tour} />)}</div></section>}
    {!!data?.requests.to_review.length && <section><h2 className="text-xl font-bold mb-3">{t('যোগ দেওয়ার অনুরোধ', 'Join requests')}</h2><div className="grid md:grid-cols-2 gap-3">{data.requests.to_review.map((request) => <RequestCard key={request.id} request={request} tour={<Link to={`/tours/${request.public_id}/tourmates`} className="font-semibold underline underline-offset-2">{request.title}</Link>}><button className={`${primaryButtonClass} px-4`} disabled={!request.can_be_approved || action.busy(`req-${request.id}`)} onClick={() => void action.run(`req-${request.id}`, () => approveJoinRequest(request.public_id!, request.id), load)}>{t('গ্রহণ করুন', 'Approve')}</button><DeclineRequest tourId={request.public_id!} requestId={request.id} after={load} />{action.message(`req-${request.id}`)}</RequestCard>)}</div></section>}
    {!!data?.invitations.length && <section><h2 className="text-xl font-bold mb-3">{t('আমন্ত্রণ', 'Invitations')}</h2>{data.invitations.map((invitation) => <div className={`${panel} mb-3`} key={invitation.id}><strong>{t(`${invitation.from} আপনাকে "${invitation.tour.title}" ট্যুরে আমন্ত্রণ জানিয়েছেন`, `${invitation.from} invited you to ${invitation.tour.title}`)}</strong><div className="flex gap-3"><button className={`${primaryButtonClass} px-4`} disabled={action.busy(`inv-${invitation.id}`)} onClick={() => void action.run(`inv-${invitation.id}`, () => acceptInvitation(invitation.id), load)}>{t('গ্রহণ করুন', 'Accept')}</button><button className="min-h-11 px-2" disabled={action.busy(`inv-${invitation.id}`)} onClick={() => void action.run(`inv-${invitation.id}`, () => declineInvitation(invitation.id), load)}>{t('ফিরিয়ে দিন', 'Decline')}</button></div>{action.message(`inv-${invitation.id}`)}</div>)}</section>}
    <section><div className="flex justify-between"><h2 className="text-xl font-bold">{t('আপনার জন্য প্রস্তাবিত', 'Suggested')}</h2><Link to="/tours/preferences" className="font-bold text-forest-primary min-h-11 inline-flex items-center">{t(`পছন্দ: ${formatNumber(completion, language)}% দেওয়া`, `Preferences: ${completion}% filled in`)}</Link></div>
      {data?.suggested.length
        ? <div className="grid md:grid-cols-3 gap-4 mt-3">{data.suggested.map((tour) => <TourCardView key={tour.public_id} tour={tour} />)}</div>
        // Suggestions come from the preferences, so an empty list says how to get some (#225).
        : <p className="text-sm mt-2">{completion < 100
          ? <>{t('বাজেট ও ভ্রমণের গতি জানালে আপনার জন্য ট্যুর প্রস্তাব করা হবে।', 'Tell us your budget and pace to get tour suggestions.')} <Link to="/tours/preferences" className="font-semibold underline underline-offset-2">{t(`পছন্দ দিন (${formatNumber(completion, language)}% দেওয়া)`, `Set preferences (${completion}% done)`)}</Link></>
          : <>{t('এখন আপনার পছন্দের সাথে মেলে এমন কোনো ট্যুর নেই।', 'No tour matches your preferences right now.')} <Link to="/tours/find" className="font-semibold underline underline-offset-2">{t('সব ট্যুর দেখুন', 'See all tours')}</Link></>}</p>}
    </section>
  </div>;
}

export const FindToursPage: React.FC = () => <AccessBoundary><TourFinder /></AccessBoundary>;
function TourFinder() {
  const { t, language } = useLanguage();
  const blank = { q: '', destination: '', date_from: '', date_to: '', starts_within: '', policy: '', status: '', style: '', pace: '', budget_min: '', budget_max: '', seats_left: '', sort: 'BEST' };
  const [filters, setFilters] = useState(blank);
  const [items, setItems] = useState<TourCard[] | null>(null);
  const [total, setTotal] = useState(0); const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState(''); const [loadingMore, setLoadingMore] = useState(false);
  const [destinations, setDestinations] = useState<DestinationSummary[]>([]);
  useEffect(() => { void sharedDestinationList().then(setDestinations).catch(() => undefined); }, []);
  // The filters of the list on screen: "Load more" continues that search, not what is typed since (FE-06).
  const shown = useRef(blank);
  const search = useRef(0);
  // #237: on a phone the results start below the filters; after Search the count line takes the focus, which brings it
  // into view and reads it out. The first list on opening the page does not move anything.
  const count = useRef<HTMLParagraphElement>(null);
  const jump = useRef(false);
  useEffect(() => {
    if (items === null || !jump.current) return;
    jump.current = false;
    count.current?.focus({ preventScroll: true });
    count.current?.scrollIntoView({ block: 'start' });
  }, [items]);
  const run = useCallback(async (values: typeof blank, offset: number) => {
    const ticket = ++search.current;
    const query: Record<string, string> = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ''));
    if (offset) query.offset = String(offset);
    try {
      const result = await findTours(query);
      if (ticket !== search.current) return;
      setError(''); setTotal(result.total); setNext(result.next_offset);
      setItems((old) => (offset ? [...(old ?? []), ...result.items.filter((item) => !(old ?? []).some((o) => o.public_id === item.public_id))] : result.items));
    } catch (reason) {
      if (ticket === search.current) setError(accountErrorMessage(reason, t));
    }
  }, [t]);
  useEffect(() => { void run(blank, 0); }, []); // the first list; the form decides later searches
  const submit = (event: React.FormEvent) => { event.preventDefault(); shown.current = filters; jump.current = true; setItems(null); void run(filters, 0); };
  const more = async () => { if (next === null) return; setLoadingMore(true); await run(shown.current, next); setLoadingMore(false); };
  const set = (key: keyof typeof blank) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFilters({ ...filters, [key]: event.target.value });
  const fieldLabel = 'flex flex-col gap-1 text-sm font-semibold';
  const datesWrong = !!filters.date_from && !!filters.date_to && filters.date_to < filters.date_from;
  const budgetWrong = !!filters.budget_min && !!filters.budget_max && Number(filters.budget_max) < Number(filters.budget_min);
  return <div className="pb-12"><h1 className="text-3xl font-bold mb-4">{t('ট্যুর খুঁজুন', 'Find tours')}</h1>
    <form className={`${panel} mb-5`} onSubmit={submit}>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className={`${fieldLabel} sm:col-span-2`}>{t('নাম বা জায়গা দিয়ে খুঁজুন', 'Search by name or place')}<input className={field} type="search" maxLength={80} value={filters.q} onChange={set('q')} /></label>
        <label className={fieldLabel}>{t('গন্তব্য', 'Destination')}<select className={field} value={filters.destination} onChange={set('destination')}><option value="">{t('যেকোনো গন্তব্য', 'Any destination')}</option>{destinations.map((item) => <option key={item.id} value={item.id}>{t(item.name_bn, item.name_en)}</option>)}</select></label>
        <label className={fieldLabel}>{t('কবে শুরু', 'Starts within')}<select className={field} value={filters.starts_within} onChange={set('starts_within')}><option value="">{t('যেকোনো সময়', 'Any time')}</option>{[7, 14, 30, 60].map((days) => <option key={days} value={days}>{t(`${formatNumber(days, language)} দিনের মধ্যে`, `${days} days`)}</option>)}</select></label>
        <label className={fieldLabel}>{t('যাত্রার শুরু (থেকে)', 'Starts from')}<input className={field} type="date" value={filters.date_from} onChange={set('date_from')} /></label>
        <label className={fieldLabel}>{t('যাত্রার শেষ (পর্যন্ত)', 'Ends by')}<input className={field} type="date" value={filters.date_to} min={filters.date_from || undefined} onChange={set('date_to')} aria-invalid={datesWrong} /></label>
        <label className={fieldLabel}>{t('কারা যেতে পারবেন', 'Who can join')}<select className={field} value={filters.policy} onChange={set('policy')}><option value="">{t('যেকোনো দল', 'Any group')}</option>{['OPEN', 'WOMEN', 'MEN', 'STUDENTS', 'FAMILY'].map((code) => <option key={code} value={code}>{label(POLICY, code, t)}</option>)}</select></label>
        <label className={fieldLabel}>{t('অবস্থা', 'Status')}<select className={field} value={filters.status} onChange={set('status')}><option value="">{t('যেকোনো অবস্থা', 'Any status')}</option>{['RECRUITING', 'CONFIRMED'].map((code) => <option key={code} value={code}>{label(LIFECYCLE, code, t)}</option>)}</select></label>
      </div>
      <details className="mt-3"><summary className="min-h-11 flex items-center font-semibold cursor-pointer">{t('আরও ফিল্টার', 'More filters')}</summary>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <label className={fieldLabel}>{t('ভ্রমণের ধরন', 'Travel style')}<select className={field} value={filters.style} onChange={set('style')}><option value="">{t('যেকোনো', 'Any')}</option>{Object.keys(STYLE).map((code) => <option key={code} value={code}>{label(STYLE, code, t)}</option>)}</select></label>
          <label className={fieldLabel}>{t('গতি', 'Pace')}<select className={field} value={filters.pace} onChange={set('pace')}><option value="">{t('যেকোনো', 'Any')}</option>{Object.keys(PACE).map((code) => <option key={code} value={code}>{label(PACE, code, t)}</option>)}</select></label>
          <label className={fieldLabel}>{t('দৈনিক বাজেট, কমপক্ষে (৳/জন)', 'Daily budget from (৳ per person)')}<input className={field} type="number" inputMode="numeric" min={0} max={1000000} value={filters.budget_min} onChange={set('budget_min')} /></label>
          <label className={fieldLabel}>{t('দৈনিক বাজেট, সর্বোচ্চ (৳/জন)', 'Daily budget up to (৳ per person)')}<input className={field} type="number" inputMode="numeric" min={0} max={1000000} value={filters.budget_max} onChange={set('budget_max')} aria-invalid={budgetWrong} /></label>
          <label className={fieldLabel}>{t('ফাঁকা আসন', 'Free seats')}<select className={field} value={filters.seats_left} onChange={set('seats_left')}><option value="">{t('যেকোনো', 'Any')}</option>{[1, 2, 4].map((n) => <option key={n} value={n}>{t(`কমপক্ষে ${formatNumber(n, language)}টি`, `At least ${n}`)}</option>)}</select></label>
          <label className={fieldLabel}>{t('সাজানো', 'Sort by')}<select className={field} value={filters.sort} onChange={set('sort')}>{Object.keys(SORT).map((code) => <option key={code} value={code}>{label(SORT, code, t)}</option>)}</select></label>
        </div>
      </details>
      {datesWrong && <p className="text-sm text-red-700 dark:text-error-alert">{t('শেষের তারিখ শুরুর আগে হতে পারে না।', "The end date can't be before the start date.")}</p>}
      {budgetWrong && <p className="text-sm text-red-700 dark:text-error-alert">{t('সর্বোচ্চ বাজেট সর্বনিম্নের চেয়ে কম হতে পারে না।', "The highest budget can't be below the lowest.")}</p>}
      <div className="flex flex-wrap gap-3 mt-3"><button className={`${primaryButtonClass} px-5`} disabled={datesWrong || budgetWrong}><Search size={16} />{t('খুঁজুন', 'Search')}</button><button type="button" className="underline min-h-11 px-2" onClick={() => { setFilters(blank); shown.current = blank; setItems(null); void run(blank, 0); }}>{t('সব ফিল্টার মুছুন', 'Clear filters')}</button></div>
    </form>
    {error && <Notice tone="error">{error}</Notice>}
    {items === null && !error && <LoadingState />}
    {items !== null && <p ref={count} tabIndex={-1} role="status" className="mb-3 text-sm scroll-mt-20 focus:outline-none">{t(`${formatNumber(total, language)}টি ট্যুর পাওয়া গেছে`, `${total} tour${total === 1 ? '' : 's'} found`)}</p>}
    {items?.length === 0 && <p>{t('এই ফিল্টারে কোনো ট্যুর নেই। কিছু ফিল্টার সরিয়ে দেখুন, বা নিজেই একটি ট্যুর তৈরি করুন।', 'No tours match these filters. Remove some, or create a tour yourself.')} <Link to="/tours/new" className="underline font-semibold">{t('ট্যুর তৈরি করুন', 'Create a tour')}</Link></p>}
    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">{items?.map((tour) => <TourCardView key={tour.public_id} tour={tour} />)}</div>
    {next !== null && <button type="button" className={`${primaryButtonClass} px-5 mt-5`} disabled={loadingMore} onClick={() => void more()}>{loadingMore ? t('লোড হচ্ছে…', 'Loading…') : t('আরও ট্যুর দেখুন', 'Show more tours')}</button>}
  </div>;
}


export const CreateTourPage: React.FC = () => <AccessBoundary><TourCreator /></AccessBoundary>;

/** #220: an organiser changes a saved tour with the Create form, filled in; only what changed is sent. */
export const EditTourPage: React.FC = () => <AccessBoundary><TourEditor /></AccessBoundary>;
function TourEditor() {
  const { t } = useLanguage();
  const { publicId = '' } = useParams();
  const [tour, setTour] = useState<TourWorkspace | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { void getTourWorkspace(publicId).then(setTour).catch((reason) => setError(accountErrorMessage(reason, t))); }, [publicId, t]);
  usePageTitle(tour ? t(`বদলান: ${tour.title}`, `Edit: ${tour.title}`) : t('ট্যুর বদলান', 'Edit tour'), t);
  if (error) return <div className="max-w-2xl"><Notice tone="error">{error}</Notice></div>;
  if (!tour) return <LoadingState />;
  if (!canEditTour(tour)) return <div className="max-w-2xl flex flex-col gap-3"><Notice tone="info">{t('এই ট্যুর এখন বদলানো যায় না।', 'This tour cannot be changed now.')}</Notice><Link to={`/tours/${tour.public_id}`} className="underline min-h-11 inline-flex items-center">{t('ট্যুরে ফিরুন', 'Back to the tour')}</Link></div>;
  return <TourCreator editing={tour} />;
}

/** Who may open Edit: an organiser of a draft or a live tour that is not suspended (service.py `update_draft`). */
export const canEditTour = (tour: Pick<TourWorkspace, 'lifecycle' | 'suspended' | 'your_role'>) =>
  ['CREATOR', 'CO_ORGANIZER'].includes(tour.your_role ?? '') && !tour.suspended && ['DRAFT', 'RECRUITING', 'CONFIRMED', 'ONGOING'].includes(tour.lifecycle);

function TourCreator({ editing }: { editing?: TourWorkspace }) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [destinations, setDestinations] = useState<DestinationSummary[]>([]);
  const [original] = useState<CreateTourForm>(() => (editing ? formFromTour(editing) : emptyTourForm()));
  const [form, setForm] = useState<CreateTourForm>(original);
  const live = Boolean(editing && editing.lifecycle !== 'DRAFT');
  const locks = editing ? lockedFields(editing) : {};
  // The creator picks the rules; nothing is chosen for them (#155).
  const [rules, setRules] = useState<string[]>(editing?.rules ?? []);
  const [customRules, setCustomRules] = useState((editing?.custom_rules ?? []).join('\n'));
  const [problems, setProblems] = useState<FormProblem[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void sharedDestinationList().then(setDestinations).catch(() => undefined); }, []);
  // Changing a box clears its own problem; the others stay listed until the next submit (#223).
  const set = <K extends keyof CreateTourForm>(key: K, value: CreateTourForm[K]) => { setForm((current) => ({ ...current, [key]: value })); setProblems((current) => current.filter((item) => item.field !== key)); };
  const placeName = (id: string) => { const item = destinations.find((d) => d.id === id); return item ? (language === 'bn' ? item.name_bn || item.name_en : item.name_en) : id; };
  const today = currentDisplayDate();
  const now = dhakaNow();
  // Shown under the box it belongs to; `aria-describedby` points the box at it (FE-01).
  const problemOf = (key: keyof CreateTourForm) => problems.find((item) => item.field === key);
  // The summary at the top announces the problems; each box's own note is read with the box (aria-describedby).
  const note = (key: keyof CreateTourForm) => { const found = problemOf(key); return found ? <p id={`tour-${key}-problem`} className="text-sm text-error-alert">{formProblemText(found, t)}</p> : null; };
  const invalid = (key: keyof CreateTourForm) => problemOf(key) ? { 'aria-invalid': true, 'aria-describedby': `tour-${key}-problem` } : {};
  const focusBox = (key: keyof CreateTourForm) => document.getElementById(`tour-${key}`)?.focus();
  const show = (found: FormProblem[]) => { setProblems(found); if (found.length) window.setTimeout(() => focusBox(found[0].field), 0); };
  const fieldLabel = 'flex flex-col gap-1 text-sm font-semibold';
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    // Every problem at once, and the first box is focused (#223).
    const found = editing ? checkTourEdit(original, form, live, new Date()) : checkTourForm(form, new Date());
    show(found);
    if (found.length) return;
    let request: Promise<TourWorkspace>;
    if (editing) {
      const before = rulesBody(editing.rules ?? [], (editing.custom_rules ?? []).join('\n'));
      const after = rulesBody(rules, customRules);
      const body = { ...changedBody(original, form), ...(JSON.stringify(before) === JSON.stringify(after) ? {} : after) };
      if (!Object.keys(body).length) { setError(t('কিছুই বদলানো হয়নি।', 'Nothing has changed.')); return; }
      request = editTour(editing.public_id, editing.version, body);
    } else request = createTour({ ...tourBody(form), ...rulesBody(rules, customRules) });
    setBusy(true);
    setError('');
    void request
      .then((tour) => navigate(`/tours/${tour.public_id}`))
      .catch((reason) => {
        // A refusal that names a box is shown under that box; anything else stays a general message.
        const named = reason instanceof ApiError ? serverProblems(reason.fieldErrors) : [];
        if (reason instanceof ApiError && reason.code === 'STALE_VERSION') setError(t('এর মধ্যে ট্যুরটি অন্য কেউ বদলেছেন। পাতা আবার খুলে সর্বশেষ তথ্য দেখে বদলান।', 'Someone changed the tour meanwhile. Open this page again to see the latest details, then make your change.'));
        else if (reason instanceof ApiError && reason.code === 'POLICY_NOT_MET') show([{ field: 'policy', code: 'POLICY_NOT_MET' }]);
        else if (named.length) show(named); else setError(accountErrorMessage(reason, t));
      })
      .finally(() => setBusy(false));
  };
  // Why a box can't be changed, read with the box.
  const lockNote = (key: keyof CreateTourForm) => locks[key] ? <p id={`tour-${key}-lock`} className="text-xs text-on-surface-variant">{locks[key] === 'STARTED' ? t('ট্যুর শুরু হয়ে গেছে, তাই তারিখ বদলানো যায় না।', 'The tour has started, so its dates cannot change.') : t('শুধু ট্যুরের নির্মাতা এটি বদলাতে পারেন।', 'Only the tour creator can change this.')}</p> : null;
  const lockProps = (key: keyof CreateTourForm) => locks[key] ? { disabled: true, 'aria-describedby': `tour-${key}-lock` } : {};
  const remaining = destinations.filter((item) => !form.destinations.includes(item.id));
  const deadlineMax = form.start_date ? latestDeadline(form.start_date) : undefined;
  return <div className="max-w-2xl pb-12">
    <h1 className="text-3xl font-bold mb-5">{editing ? t('ট্যুরের তথ্য বদলান', 'Edit tour details') : t('নতুন ট্যুর তৈরি করুন', 'Create a tour')}</h1>
    <form className={panel} noValidate onSubmit={submit}>
      {error && <Notice tone="error">{error}</Notice>}
      {live && editing?.your_role === 'CREATOR' && <Notice tone="info">{t('তারিখ, গন্তব্য, দলের আকার, যোগ দেওয়ার শেষ সময় বা কারা যেতে পারবেন বদলালে সব সদস্যকে জানানো হবে, আলোচনায় একটি বার্তা যাবে, আর তাঁরা ৭২ ঘণ্টার মধ্যে কোনো দাগ ছাড়াই ট্যুর ছাড়তে পারবেন।', 'Changing the dates, destinations, group size, joining deadline or who can join tells every member, posts a note in the discussion, and lets members leave within 72 hours without a mark.')}</Notice>}
      {problems.length > 0 && <div role="alert" aria-labelledby="tour-problems-h" className="rounded-xl border-2 border-error-alert p-3 flex flex-col gap-1">
        <h2 id="tour-problems-h" className="font-bold">{problems.length === 1 ? t('পাঠানোর আগে ১টি বিষয় ঠিক করুন', 'Fix 1 thing before saving') : t(`পাঠানোর আগে ${formatNumber(problems.length, language)}টি বিষয় ঠিক করুন`, `Fix ${problems.length} things before saving`)}</h2>
        <ul className="list-disc ps-5 text-sm">{problems.map((item) => <li key={item.field}><a href={`#tour-${item.field}`} className="underline underline-offset-2 inline-flex min-h-11 items-center" onClick={(event) => { event.preventDefault(); focusBox(item.field); }}>{formProblemText(item, t)}</a></li>)}</ul>
      </div>}
      <label className={fieldLabel}>{t('শিরোনাম', 'Title')}
        <input id="tour-title" className={field} minLength={8} maxLength={80} required value={form.title} onChange={(e) => set('title', e.target.value)} {...invalid('title')} />
      </label>
      {note('title')}

      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="font-semibold">{t('গন্তব্য', 'Destinations')}</legend>
        {form.destinations.length > 0 && <ol className="flex flex-col gap-1">
          {form.destinations.map((id, index) => <li key={id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-muted/10 px-3 py-2">
            <span>{localDigits(String(index + 1), language)}. {placeName(id)}{index === 0 && <>{' '}<span className="ml-1 text-xs font-bold text-forest-primary">{t('প্রধান', 'Main')}</span></>}</span>
            {!locks.destinations && <button type="button" className="text-sm font-semibold underline" onClick={() => set('destinations', form.destinations.filter((item) => item !== id))}>{t('সরান', 'Remove')}<span className="sr-only"> {placeName(id)}</span></button>}
          </li>)}
        </ol>}
        {form.destinations.length < MAX_DESTINATIONS && !locks.destinations && <label className={fieldLabel}>{form.destinations.length ? t('আরেকটি গন্তব্য যোগ করুন', 'Add another destination') : t('গন্তব্য বেছে নিন', 'Choose a destination')}
          <select id="tour-destinations" className={field} value="" onChange={(e) => { if (e.target.value) set('destinations', [...form.destinations, e.target.value]); }} {...invalid('destinations')}>
            <option value="">{t('বেছে নিন', 'Choose')}</option>
            {remaining.map((item) => <option value={item.id} key={item.id}>{language === 'bn' ? item.name_bn || item.name_en : item.name_en}</option>)}
          </select>
        </label>}
        <p className="text-xs text-on-surface-variant">{t('প্রথমটি প্রধান গন্তব্য। সর্বোচ্চ ১০টি।', 'The first one is the main destination. Up to 10.')}</p>
        {lockNote('destinations')}
      </fieldset>
      {note('destinations')}

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1"><label className={fieldLabel}>{t('শুরু', 'Start')}
          <input id="tour-start_date" className={field} type="date" required min={addDays(today, live ? 1 : 3)} value={form.start_date} onChange={(e) => set('start_date', e.target.value)} {...invalid('start_date')} {...lockProps('start_date')} /></label>{note('start_date')}{lockNote('start_date')}</div>
        <div className="flex flex-col gap-1"><label className={fieldLabel}>{t('শেষ', 'End')}
          <input id="tour-end_date" className={field} type="date" required min={form.start_date || undefined} max={form.start_date ? addDays(form.start_date, 30) : undefined} value={form.end_date} onChange={(e) => set('end_date', e.target.value)} {...invalid('end_date')} {...lockProps('end_date')} /></label>{note('end_date')}{lockNote('end_date')}</div>
      </div>
      <label className={fieldLabel}>{t('যোগ দেওয়ার শেষ সময় (বাংলাদেশ সময়)', 'Last time to ask to join (Bangladesh time)')}
        <input id="tour-recruit_deadline" className={field} type="datetime-local" min={now} max={deadlineMax} value={form.recruit_deadline} onChange={(e) => set('recruit_deadline', e.target.value)} disabled={Boolean(locks.recruit_deadline)} aria-describedby={[problemOf('recruit_deadline') && 'tour-recruit_deadline-problem', 'tour-deadline-hint', locks.recruit_deadline && 'tour-recruit_deadline-lock'].filter(Boolean).join(' ')} aria-invalid={problemOf('recruit_deadline') ? true : undefined} />
      </label>
      <p id="tour-deadline-hint" className="-mt-2 text-xs text-on-surface-variant">{form.start_date
        ? t(`খালি রাখলে শুরুর ৩ দিন আগে (${formatDateTime(`${defaultDeadline(form.start_date)}:00+06:00`, language)})। শুরুর অন্তত ২৪ ঘণ্টা আগে হতে হবে।`, `Leave empty for 3 days before the start (${formatDateTime(`${defaultDeadline(form.start_date)}:00+06:00`, language)}). It must be at least 24 hours before the start.`)
        : t('খালি রাখলে শুরুর ৩ দিন আগে। শুরুর অন্তত ২৪ ঘণ্টা আগে হতে হবে।', 'Leave empty for 3 days before the start. It must be at least 24 hours before the start.')}</p>
      {note('recruit_deadline')}{lockNote('recruit_deadline')}

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1"><label className={fieldLabel}>{t('ন্যূনতম সদস্য', 'Minimum members')}
          <input id="tour-min_members" className={field} type="number" min={2} max={30} value={form.min_members} onChange={(e) => set('min_members', Number(e.target.value))} {...invalid('min_members')} {...lockProps('min_members')} /></label>{note('min_members')}{lockNote('min_members')}</div>
        <div className="flex flex-col gap-1"><label className={fieldLabel}>{t('সর্বোচ্চ সদস্য', 'Maximum members')}
          <input id="tour-max_members" className={field} type="number" min={2} max={30} value={form.max_members} onChange={(e) => set('max_members', Number(e.target.value))} {...invalid('max_members')} {...lockProps('max_members')} /></label>{note('max_members')}{lockNote('max_members')}</div>
      </div>
      <label className={fieldLabel}>{t('কারা যেতে পারবেন', 'Who can join')}
        <select id="tour-policy" className={field} value={form.policy} onChange={(e) => set('policy', e.target.value)} {...invalid('policy')} {...lockProps('policy')}>{Object.keys(POLICY).map((code) => <option key={code} value={code}>{label(POLICY, code, t)}</option>)}</select>
      </label>
      {note('policy')}{lockNote('policy')}
      <label className={fieldLabel}>{t('যোগ দিতে চাওয়া মানুষদের জন্য প্রশ্ন (ঐচ্ছিক)', 'A question for people who ask to join (optional)')}
        <textarea id="tour-join_question" className={field} rows={2} maxLength={JOIN_QUESTION_MAX} value={form.join_question} onChange={(e) => set('join_question', e.target.value)} {...invalid('join_question')} />
        <span className="text-xs font-normal text-on-surface-variant">{t('যে-ই যোগ দিতে চাইবেন তাঁকে এর উত্তর দিতে হবে। সর্বোচ্চ ২০০ অক্ষর।', 'Everyone who asks to join has to answer it. Up to 200 characters.')}</span>
      </label>
      {note('join_question')}
      <RulesFields rules={rules} setRules={setRules} customRules={customRules} setCustomRules={setCustomRules} />

      <fieldset className="flex flex-col gap-3 text-sm">
        <legend className="font-semibold">{t('ভ্রমণের ধরন (ঐচ্ছিক)', 'Kind of trip (optional)')}</legend>
        <div className="grid sm:grid-cols-3 gap-3">
          {([['style', STYLE, t('খরচের ধরন', 'Style')], ['pace', PACE, t('গতি', 'Pace')], ['transport', TRANSPORT, t('যাতায়াত', 'Transport')]] as const).map(([key, map, name]) => <label key={key} className={fieldLabel}>{name}
            <select className={field} value={form[key]} onChange={(e) => set(key, e.target.value)}>
              <option value="">{t('ঠিক করা নেই', 'Not set')}</option>
              {Object.keys(map).map((code) => <option key={code} value={code}>{label(map, code, t)}</option>)}
            </select>
          </label>)}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">{t('কী কী করা হবে', 'Activities')}</legend>
          <div className="flex flex-wrap gap-x-5">{Object.keys(ACTIVITY).map((code) => <label key={code} className="flex items-center gap-2 min-h-11 font-normal">
            <input type="checkbox" className="size-5" checked={form.activities.includes(code)} onChange={() => set('activities', toggle(form.activities, code))} />{label(ACTIVITY, code, t)}
          </label>)}</div>
        </fieldset>
      </fieldset>

      <fieldset className="flex flex-col gap-3 text-sm">
        <legend className="font-semibold">{t('বাজেট (ঐচ্ছিক, টাকায়)', 'Budget (optional, in taka)')}</legend>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1"><label className={fieldLabel}>{t('সর্বনিম্ন', 'Lowest')}
            <input id="tour-budget_min" className={field} inputMode="numeric" autoComplete="off" value={form.budget_min} onChange={(e) => set('budget_min', e.target.value)} {...invalid('budget_min')} /></label>{note('budget_min')}</div>
          <div className="flex flex-col gap-1"><label className={fieldLabel}>{t('সর্বোচ্চ', 'Highest')}
            <input id="tour-budget_max" className={field} inputMode="numeric" autoComplete="off" value={form.budget_max} onChange={(e) => set('budget_max', e.target.value)} {...invalid('budget_max')} /></label>{note('budget_max')}</div>
        </div>
        <label className={fieldLabel}>{t('হিসাবের ভিত্তি', 'Counted')}
          <select className={field} value={form.budget_basis} onChange={(e) => set('budget_basis', e.target.value as CreateTourForm['budget_basis'])}>{Object.keys(BUDGET_BASIS).map((code) => <option key={code} value={code}>{label(BUDGET_BASIS, code, t)}</option>)}</select>
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">{t('বাজেটে যা ধরা আছে', 'The budget covers')}</legend>
          <div className="flex flex-wrap gap-x-5">{Object.keys(BUDGET_INCLUDES).map((code) => <label key={code} className="flex items-center gap-2 min-h-11 font-normal">
            <input type="checkbox" className="size-5" checked={form.budget_includes.includes(code)} onChange={() => set('budget_includes', toggle(form.budget_includes, code))} />{label(BUDGET_INCLUDES, code, t)}
          </label>)}</div>
        </fieldset>
      </fieldset>

      <label className={fieldLabel}>{t('যাত্রা শুরুর শহর', 'Departure city')}
        <input className={field} maxLength={60} value={form.departure_city} onChange={(e) => set('departure_city', e.target.value)} />
      </label>
      <label className={fieldLabel}>{t('বিবরণ', 'Description')}
        <textarea className={field} rows={4} maxLength={1000} value={form.description} onChange={(e) => set('description', e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy} className={`${primaryButtonClass} px-6`}>{editing ? t('পরিবর্তন সংরক্ষণ করুন', 'Save changes') : t('খসড়া সংরক্ষণ করুন', 'Save draft')}</button>
        {editing && <Link to={`/tours/${editing.public_id}`} className="underline underline-offset-2 min-h-11 inline-flex items-center px-2">{t('বাতিল', 'Cancel')}</Link>}
      </div>
    </form>
  </div>;
}

export const TourCodePage: React.FC = () => {
  const { t } = useLanguage();
  const { code = '' } = useParams(); const navigate = useNavigate(); const [error, setError] = useState('');
  useEffect(() => { void getTourByCode(code).then((tour) => navigate(`/tours/${tour.public_id}?code=${encodeURIComponent(code)}`, { replace: true })).catch((reason) => setError(accountErrorMessage(reason, t))); }, [code, navigate, t]);
  return <AccessBoundary>{error ? <div className="max-w-xl py-6"><Notice tone="error">{error}</Notice></div> : <LoadingState />}</AccessBoundary>;
};

/** The tabs this tour has: modules the organisers switched off have none. */
const tourTabs = (tour: TourWorkspace): string[] => ['overview', 'tourmates', ...(tour.modules?.itinerary ? ['itinerary'] : []), ...(tour.modules?.discussion ? ['discussion'] : []), ...(tour.modules?.budget ? ['budget'] : []), ...(tour.modules?.safety ? ['safety'] : [])];

export const TourDetailPage: React.FC = () => <AccessBoundary><TourDetail /></AccessBoundary>;
function TourDetail() {
  const { t, language } = useLanguage();
  const { publicId = '', tab: routeTab = 'overview' } = useParams(); const [params] = useSearchParams(); const code = params.get('code'); const [tour, setTour] = useState<TourWorkspace | null>(null); const [error, setError] = useState('');
  // Set when this member may not join the tour: the summary then has only the title and dates (#219).
  const [closed, setClosed] = useState<ClosedTourSummary | null>(null);
  const navigate = useNavigate(); const tabNav = useRef<HTMLElement>(null);
  // Depends on the code, not on the search object: a new tab is a new address but the same tour (#159).
  // A member gets the workspace; anyone else the summary, which has no members-only details (#218), or only the
  // title and dates when they may not join (#219).
  const load = useCallback(async () => {
    try {
      const summary = code ? await getTourByCode(code) : await getTourSummary(publicId);
      if (isClosedTour(summary)) { setClosed(summary); setTour(null); return; }
      setClosed(null);
      setTour(summary.is_member ? await getTourWorkspace(publicId) : summaryAsWorkspace(summary));
    } catch (reason) { setError(accountErrorMessage(reason, t)); }
  }, [publicId, code, t]);
  // Staff actions (suspend, restore, cancel) and members joining change the tour: refresh while it is open and
  // shown; a hidden page asks nothing and catches up when shown (FE-05).
  useEffect(() => startPolling(() => void load(), 15_000), [load]);
  const hasTour = tour !== null;
  // An address for a tab this tour does not have (a typo, a module switched off) becomes the tour's own address.
  useEffect(() => {
    if (tour && !tourTabs(tour).includes(routeTab)) navigate(tourTabPath(tour.public_id, 'overview', code ? `?code=${encodeURIComponent(code)}` : ''), { replace: true });
  }, [tour, routeTab, code, navigate]);
  // The open tab is scrolled into the tab bar, also after a reload on a tab past the edge of a phone screen.
  useEffect(() => {
    const bar = tabNav.current; const open = bar?.querySelector<HTMLElement>('[aria-current=page]');
    if (!bar || !open) return;
    const a = open.getBoundingClientRect(); const b = bar.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right) bar.scrollLeft += a.left - b.left - 16;
  }, [routeTab, hasTour]);
  usePageTitle(tour?.title ?? closed?.title ?? t('ট্যুর', 'Tour'), t);
  if (closed) return <ClosedTour tour={closed} />;
  if (!tour && !error) return <LoadingState />;
  if (!tour) return <div className="max-w-xl py-6"><Notice tone="error">{error}</Notice></div>;
  const tabs = tourTabs(tour);
  // The open tab comes from the address (#159).
  const tab = openTab(routeTab, tabs);
  const search = params.get('code') ? `?code=${encodeURIComponent(params.get('code')!)}` : '';
  return <div className="flex flex-col gap-5 pb-12"><div><p className="text-xs font-bold text-forest-primary">{tour.public_id} · {label(LIFECYCLE, tour.lifecycle, t)}</p><h1 className="text-3xl font-bold">{tour.title}</h1><TourLabels labels={tour.labels ?? []} /><p>{dateRange(tour.start_date, tour.end_date, language)} · {label(POLICY, tour.policy, t)} · {t(`${formatNumber(tour.members.maximum, language)} জনের মধ্যে ${formatNumber(tour.members.approved, language)} জন যোগ দিয়েছেন`, `${tour.members.approved} of ${tour.members.maximum} joined`)}</p></div>{tour.suspended && <Notice tone="error">{t('একটি অভিযোগ যাচাইয়ের সময় অভিযাত্রীর নিরাপত্তা দল এই ট্যুর সাময়িক বন্ধ রেখেছে। আলোচনা এখন শুধু পড়া যাবে এবং নতুন অনুরোধ বন্ধ। সদস্যদের জানানো হয়েছে।', 'This tour is suspended by Abhijatri safety staff while a report is reviewed. The discussion is read-only and new requests are paused. Members have been notified.')}</Notice>}{tour.is_at_risk && !tour.suspended && <Notice tone="info">{t('এই ট্যুরে ন্যূনতম সদস্য হয়নি। পূর্ণ না হলে বাতিল হতে পারে।', 'This tour is below its minimum size. It may be cancelled if it does not fill up.')}</Notice>}{error && <Notice tone="error">{error}</Notice>}<nav ref={tabNav} aria-label={t('ট্যুরের অংশ', 'Tour sections')} className="flex gap-2 overflow-x-auto">{tabs.map((name) => <Link key={name} to={tourTabPath(tour.public_id, name, search)} aria-current={tab === name ? 'page' : undefined} className={`rounded-full px-4 py-2 text-sm font-bold whitespace-nowrap ${tab === name ? 'bg-forest-primary text-primary-foreground' : 'bg-surface-container'}`}>{label(TAB, name, t)}</Link>)}</nav>
    {tab === 'overview' && <OverviewTab tour={tour} code={params.get('code')} reload={load} setError={setError} />}{tab === 'tourmates' && <TourmatesTab tour={tour} reload={load} />}{tab === 'itinerary' && <ItineraryTab tour={tour} />}{tab === 'discussion' && <ChatTab tour={tour} />}{tab === 'budget' && <BudgetTab tour={tour} />}{tab === 'safety' && <SafetyTab tour={tour} />}
  </div>;
}

/**
 * A tour this member may not join (#219): who may join is limited by the organisers (women only, men only, students,
 * family groups). The server sends only the title and dates (spec 6.3), so the page says that kindly and offers a way on,
 * instead of failing on details it does not have.
 */
function ClosedTour({ tour }: { tour: ClosedTourSummary }) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/tours'));
  return <div className="max-w-xl py-6 flex flex-col gap-4">
    <div><h1 ref={heading} tabIndex={-1} className="text-3xl font-bold">{tour.title}</h1><p>{dateRange(tour.start_date, tour.end_date, language)}</p></div>
    <Notice tone="info">{t('আপনি এই ট্যুরে যোগ দিতে পারবেন না। আয়োজকেরা ঠিক করেছেন কারা যোগ দিতে পারবেন, যেমন শুধু নারী, শুধু পুরুষ, শিক্ষার্থী বা পরিবার।', "You can't join this tour. Its organisers chose who may join, for example women only, men only, students or families.")}</Notice>
    <div className="flex flex-wrap gap-3">
      <Link to="/tours/find" className="rounded-xl bg-forest-primary text-primary-foreground px-4 min-h-11 inline-flex items-center font-bold">{t('অন্য ট্যুর খুঁজুন', 'Find other tours')}</Link>
      <button type="button" className="rounded-xl border border-border px-4 min-h-11 font-bold" onClick={back}>{t('ফিরে যান', 'Back')}</button>
    </div>
  </div>;
}

/** The rule choices on the create form and on a draft (#155). Nothing is ticked for the creator. */
function RulesFields({ rules, setRules, customRules, setCustomRules, hideLegend = false }: { rules: string[]; setRules: (value: string[]) => void; customRules: string; setCustomRules: (value: string) => void; hideLegend?: boolean }) {
  const { t } = useLanguage();
  return <fieldset className="flex flex-col gap-2 text-sm"><legend className={hideLegend ? 'sr-only' : 'font-semibold'}>{t('ট্যুরের নিয়ম', 'Tour rules')}</legend>{STANDARD_RULES.map((code) => <label key={code} className="flex items-center gap-2 min-h-11"><input type="checkbox" className="size-5" checked={rules.includes(code)} onChange={(e) => setRules(e.target.checked ? [...rules, code] : rules.filter((item) => item !== code))} />{label(RULE, code, t)}</label>)}<label className="flex flex-col gap-1 font-semibold">{t('নিজের নিয়ম (প্রতি লাইনে একটি, ঐচ্ছিক)', 'Your own rules (one per line, optional)')}<textarea className={field} rows={3} maxLength={2400} value={customRules} onChange={(e) => setCustomRules(e.target.value)} /></label></fieldset>;
}

function OverviewTab({ tour, code, reload, setError }: { tour: TourWorkspace; code: string | null; reload: () => Promise<void>; setError: (value: string) => void }) {
  const { t, language } = useLanguage();
  const [publishAccepted, setPublishAccepted] = useState(false);
  // The creator can still change the rules of a draft before publishing (#155); a change asks for the tick again.
  const [editingRules, setEditingRules] = useState(false); const [rules, setRules] = useState<string[]>([]); const [customRules, setCustomRules] = useState(''); const [savingRules, setSavingRules] = useState(false);
  const editRules = () => { setRules(tour.rules ?? []); setCustomRules((tour.custom_rules ?? []).join('\n')); setEditingRules(true); };
  const saveRules = () => { setSavingRules(true); void editTour(tour.public_id, tour.version, rulesBody(rules, customRules)).then(async () => { setEditingRules(false); setPublishAccepted(false); await reload(); }).catch((reason) => { if (reason instanceof ApiError && reason.code === 'STALE_VERSION') { setEditingRules(false); setError(t('এর মধ্যে ট্যুরটি বদলে গেছে। নতুন নিয়মগুলো দেখে আবার বদলান।', 'The tour changed meanwhile. Check the latest rules and change them again.')); void reload(); } else setError(accountErrorMessage(reason, t)); }).finally(() => setSavingRules(false)); }; const shownRules = tourRules(tour, t); const organiser = ['CREATOR', 'CO_ORGANIZER'].includes(tour.your_role || '');
  // Leaving can't be undone (a member who left may not ask again, backend service.py 7.5): ask first (#148).
  const [leaving, setLeaving] = useState(false);
  const action = useTourAction();
  return <section className={panel}><KeyChanges tour={tour} /><TourAtAGlance tour={tour} />{canEditTour(tour) && <Link to={`/tours/${tour.public_id}/edit`} className="self-start rounded-xl border border-border px-4 min-h-11 inline-flex items-center font-semibold">{t('ট্যুরের তথ্য বদলান', 'Edit tour details')}</Link>}{!!tour.pinned?.length && tour.modules.discussion && <section aria-labelledby="pinned-h" className="rounded-xl border border-border p-3 flex flex-col gap-1"><h3 id="pinned-h" className="font-bold">{t('পিন করা বার্তা', 'Pinned messages')}</h3><ul className="flex flex-col gap-1 text-sm">{tour.pinned.filter((item) => item.body).map((item) => <li key={item.seq}>{item.body}</li>)}</ul><Link to={tourTabPath(tour.public_id, 'discussion')} className="underline font-semibold min-h-11 inline-flex items-center self-start">{t('আলোচনায় যান', 'Go to the discussion')}</Link></section>}<p>{tour.description || t('এখনো কোনো বিবরণ নেই।', 'No description yet.')}</p><p><MapPin size={16} className="inline" /> {tour.destinations.map((item) => t(item.name_bn, item.name_en)).join(' · ')}</p>{tour.match?.score != null && <p><BadgeCheck size={16} className="inline" /> {t(`${formatNumber(tour.match.factors_used, language)}টি বিষয়ে মিল ${formatNumber(tour.match.score, language)}%`, `Match ${tour.match.score}% using ${tour.match.factors_used} factors`)}</p>}{tour.request_blocker && <Notice tone="info">{blockerText(tour.request_blocker, t)}</Notice>}
    {!tour.is_member && tour.can_request && <JoinRequestForm tour={tour} code={code} reload={reload} />}
    {tour.your_request && <Notice tone="info">{t(`আপনার অনুরোধ: ${label(REQUEST_STATE, tour.your_request.state, t)}।`, `Your request is ${label(REQUEST_STATE, tour.your_request.state, t)}.`)}</Notice>}
    {organiser && tour.lifecycle === 'DRAFT' && <section aria-labelledby="publish-rules" className="flex flex-col gap-2"><h3 id="publish-rules" className="font-bold">{t('ট্যুরের নিয়ম', 'Tour rules')}</h3>{shownRules.length > 0 ? <ul className="list-disc ps-5 text-sm">{shownRules.map((rule) => <li key={rule}>{rule}</li>)}</ul> : <p className="text-sm">{t('এই ট্যুরে আলাদা কোনো নিয়ম নেই।', 'This tour has no extra rules.')}</p>}{editingRules ? <form className="flex flex-col gap-2" onSubmit={(event) => { event.preventDefault(); saveRules(); }}><RulesFields rules={rules} setRules={setRules} customRules={customRules} setCustomRules={setCustomRules} hideLegend /><div className="flex flex-wrap gap-2"><button type="submit" disabled={savingRules} className={`${primaryButtonClass} px-5`}>{t('নিয়ম সংরক্ষণ করুন', 'Save rules')}</button><button type="button" className="underline min-h-11 px-2" onClick={() => setEditingRules(false)}>{t('বাতিল', 'Cancel')}</button></div></form> : <button type="button" className="underline min-h-11 px-2 self-start text-sm font-semibold" onClick={editRules}>{t('নিয়ম বদলান', 'Change rules')}</button>}<label className="flex items-center gap-2 min-h-11 text-sm font-semibold"><input type="checkbox" className="size-5" checked={publishAccepted} onChange={(e) => setPublishAccepted(e.target.checked)} />{t('আমি নিয়মগুলো দেখেছি এবং ট্যুরটি প্রকাশ করতে চাই', 'I have checked these rules and want to publish the tour')}</label><button className={`${primaryButtonClass} px-5 self-start`} disabled={!publishAccepted || editingRules || action.busy('publish')} onClick={() => void action.run('publish', () => publishTour(tour.public_id, publishAccepted), reload)}>{t('ট্যুর প্রকাশ করুন', 'Publish tour')}</button>{action.message('publish')}</section>}
    {organiser && tour.code && <div className="rounded-xl bg-surface-container p-3"><strong>{t('ব্যক্তিগত কোড', 'Private code')}: {tour.code}</strong><p className="text-xs">{tour.private_link}</p><button className="text-sm font-bold text-foreground underline underline-offset-2 min-h-11 self-start" disabled={action.busy('code')} onClick={() => void action.run('code', () => regenerateTourCode(tour.public_id), reload, t('নতুন কোড তৈরি হয়েছে। পুরোনো কোড ও লিংক আর কাজ করবে না।', 'A new code is ready. The old code and link no longer work.'))}>{t('নতুন কোড বানান', 'Regenerate code')}</button>{action.message('code')}</div>}
    {['RECRUITING', 'CONFIRMED'].includes(tour.lifecycle) && !tour.suspended && (tour.permissions.includes('tour.recruitment') || tour.permissions.includes('tour.edit_key_details')) && <OrganiserControls tour={tour} reload={reload} />}
    {/* The creator is not offered a report on their own tour (#220). */}
    {tour.is_member && tour.your_role !== 'CREATOR' && <ReportTour tour={tour} />}
    {tour.your_role === 'CREATOR' && ['RECRUITING', 'CONFIRMED', 'ONGOING'].includes(tour.lifecycle) && <CancelTour tour={tour} reload={reload} />}
    {tour.is_member && tour.your_role !== 'CREATOR' && <div className="mt-4 border-t border-surface-muted/40 pt-4">
      {!leaving
        ? <button className="text-error-alert font-semibold min-h-11" onClick={() => setLeaving(true)}>{t('ট্যুর ছেড়ে দিন…', 'Leave tour…')}</button>
        : <div role="alertdialog" aria-labelledby="leave-tour-h" className="rounded-xl border-2 border-error-alert p-3 flex flex-col gap-2">
          <strong id="leave-tour-h">{t('এই ট্যুর ছেড়ে দেবেন?', 'Leave this tour?')}</strong>
          <p className="text-sm">{t('ছেড়ে দিলে আর ফেরা যাবে না: এই ট্যুরে আবার যোগ দেওয়ার অনুরোধ পাঠাতে পারবেন না।', "This can't be undone: you won't be able to ask to join this tour again.")}</p>
          <div className="flex gap-3">{/* The dark theme's lighter red gives white text 2.9:1; keep the light theme's red (4.8:1), as #135 does. */}<button className="rounded-xl bg-error-alert dark:bg-[oklch(0.577_0.245_27.325)] text-white px-4 min-h-11 font-bold" onClick={() => void leaveTour(tour.public_id, tour.lifecycle === 'ONGOING').then(() => location.assign('/tours')).catch((reason) => { setLeaving(false); setError(accountErrorMessage(reason, t)); })}>{t('হ্যাঁ, ট্যুর ছেড়ে দিন', 'Yes, leave the tour')}</button><button autoFocus className="underline min-h-11 px-2" onClick={() => setLeaving(false)}>{t('থাকুন', 'Stay')}</button></div>
        </div>}
    </div>}
  </section>;
}

interface Companion { first_name: string; age_band: string; relationship: string }

/**
 * Ask to join (FE-08): the organisers' question is answered when they set one (the server requires it), and on a
 * Family groups tour up to four children under 18 can come along, each on their own seat (spec 8.3).
 */
function JoinRequestForm({ tour, code, reload }: { tour: TourWorkspace; code: string | null; reload: () => Promise<void> }) {
  const { t, language } = useLanguage();
  const action = useTourAction();
  const [message, setMessage] = useState(''); const [answer, setAnswer] = useState(''); const [accepted, setAccepted] = useState(false);
  const [companions, setCompanions] = useState<Companion[]>([]);
  const family = tour.policy === 'FAMILY';
  const rules = tourRules(tour, t);
  const free = Math.max(0, tour.members.maximum - tour.members.approved);
  const seats = 1 + companions.length;
  const companionsOk = companions.every((c) => c.first_name.trim() && c.age_band && c.relationship.trim().length >= 2);
  const ready = accepted && (!tour.join_question || answer.trim().length > 0) && companionsOk && seats <= free;
  const change = (index: number, patch: Partial<Companion>) => setCompanions((list) => list.map((item, n) => (n === index ? { ...item, ...patch } : item)));
  const send = (event: React.FormEvent) => {
    event.preventDefault();
    void action.run('join', () => requestToJoin(tour.public_id, { message: message.trim() || null, answer: answer.trim() || null, accept_rules: accepted, ...(companions.length ? { companions: companions.map((c) => ({ first_name: c.first_name.trim(), age_band: c.age_band, relationship: c.relationship.trim() })) } : {}), ...(code ? { code } : {}) }), reload);
  };
  return <form onSubmit={send} className="flex flex-col gap-3">
    {tour.join_question && <label className="flex flex-col gap-1 text-sm font-semibold">{t('আয়োজকদের প্রশ্ন', "The organisers' question")}: {tour.join_question}<textarea className={field} required maxLength={500} value={answer} onChange={(e) => setAnswer(e.target.value)} /></label>}
    <label className="flex flex-col gap-1 text-sm font-semibold">{t('আয়োজকদের জন্য বার্তা (ঐচ্ছিক)', 'Message to the organisers (optional)')}<textarea className={field} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
    {family && <fieldset className="flex flex-col gap-2"><legend className="font-bold">{t('সঙ্গে আসা শিশু (১৮ বছরের কম)', 'Children coming with you (under 18)')}</legend>
      <p className="text-sm">{t(`প্রত্যেকে একটি করে আসন নেবে। আপনি সহ ${formatNumber(seats, language)}টি আসন; ট্যুরে ফাঁকা ${formatNumber(free, language)}টি।`, `Each takes a seat. ${seats} seat${seats === 1 ? '' : 's'} with you; ${free} free on this tour.`)}</p>
      {companions.map((item, index) => <div key={index} className="rounded-xl border border-border p-3 grid gap-2 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">{t('নামের প্রথম অংশ', 'First name')}<input className={field} required maxLength={40} value={item.first_name} onChange={(e) => change(index, { first_name: e.target.value })} /></label>
        <label className="flex flex-col gap-1 text-sm font-semibold">{t('বয়স', 'Age')}<select className={field} required value={item.age_band} onChange={(e) => change(index, { age_band: e.target.value })}><option value="">{t('বেছে নিন', 'Choose')}</option>{Object.entries(COMPANION_AGE).map(([band, pair]) => <option key={band} value={band}>{t(pair[0], pair[1])}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-sm font-semibold">{t('আপনার সঙ্গে সম্পর্ক', 'Relationship to you')}<input className={field} required minLength={2} maxLength={30} value={item.relationship} onChange={(e) => change(index, { relationship: e.target.value })} /></label>
        <button type="button" className="underline min-h-11 px-2 self-start text-sm" onClick={() => setCompanions((list) => list.filter((_, n) => n !== index))}>{t(item.first_name ? `${item.first_name}-কে সরান` : 'এই শিশুকে সরান', `Remove ${item.first_name || 'this child'}`)}</button>
      </div>)}
      {companions.length < 4 && <button type="button" className="underline min-h-11 px-2 self-start text-sm font-semibold" onClick={() => setCompanions((list) => [...list, { first_name: '', age_band: '', relationship: '' }])}>{t('একটি শিশু যোগ করুন', 'Add a child')}</button>}
      {seats > free && <p className="text-sm text-red-700 dark:text-error-alert">{t('এত আসন ফাঁকা নেই।', "There aren't that many free seats.")}</p>}
    </fieldset>}
    <section aria-labelledby="join-rules" className="flex flex-col gap-2"><h3 id="join-rules" className="font-bold">{t('ট্যুরের নিয়ম', 'Tour rules')}</h3>{rules.length > 0 ? <ul className="list-disc ps-5 text-sm">{rules.map((rule) => <li key={rule}>{rule}</li>)}</ul> : <p className="text-sm">{t('এই ট্যুরে আলাদা কোনো নিয়ম নেই।', 'This tour has no extra rules.')}</p>}<label className="flex items-center gap-2 min-h-11 text-sm font-semibold"><input type="checkbox" className="size-5" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />{t('আমি এই ট্যুরের নিয়ম মেনে চলব', 'I agree to follow these tour rules')}</label></section>
    {action.message('join')}
    <button type="submit" className={`${primaryButtonClass} px-5 self-start`} disabled={!ready || action.busy('join')}>{t('যোগ দেওয়ার অনুরোধ পাঠান', 'Request to join')}</button>
  </form>;
}

/** Decline a join request with a reason the server knows (FE-08). The person only learns it was declined. */
function DeclineRequest({ tourId, requestId, after }: { tourId: string; requestId: string; after: () => unknown }) {
  const { t } = useLanguage();
  const action = useTourAction();
  const [open, setOpen] = useState(false); const [reason, setReason] = useState('OTHER');
  if (!open) return <button type="button" className="text-red-700 dark:text-error-alert min-h-11 px-2" onClick={() => setOpen(true)}>{t('ফিরিয়ে দিন…', 'Decline…')}</button>;
  return <div className="basis-full flex flex-col gap-2 rounded-xl border border-border p-3">
    <label className="flex flex-col gap-1 text-sm font-semibold">{t('কেন? (শুধু আয়োজকরা দেখবেন)', 'Why? (only organisers see this)')}<select className={field} value={reason} onChange={(e) => setReason(e.target.value)}>{Object.entries(DECLINE_REASON).map(([value, pair]) => <option key={value} value={value}>{t(pair[0], pair[1])}</option>)}</select></label>
    {action.message('decline')}
    <div className="flex flex-wrap gap-3"><button type="button" className={`${primaryButtonClass} px-4`} disabled={action.busy('decline')} onClick={() => void action.run('decline', () => declineJoinRequest(tourId, requestId, reason), () => { setOpen(false); return after(); })}>{t('ফিরিয়ে দিন', 'Decline')}</button><button type="button" className="underline min-h-11 px-2" onClick={() => setOpen(false)}>{t('বাতিল', 'Cancel')}</button></div>
  </div>;
}

/** Remove a member, with a reason and a clear warning (FE-08). Someone removed can't ask to join again. */
function RemoveMember({ tourId, memberId, name, after }: { tourId: string; memberId: string; name: string; after: () => unknown }) {
  const { t } = useLanguage();
  const action = useTourAction();
  const [open, setOpen] = useState(false); const [reason, setReason] = useState('');
  if (!open) return <button type="button" className="text-red-700 dark:text-error-alert min-h-11 px-2" onClick={() => setOpen(true)}>{t('সরিয়ে দিন…', 'Remove…')}</button>;
  return <div role="alertdialog" aria-labelledby={`remove-${memberId}`} className="basis-full rounded-xl border-2 border-error-alert p-3 flex flex-col gap-2">
    <strong id={`remove-${memberId}`}>{t(`${name}-কে ট্যুর থেকে সরাবেন?`, `Remove ${name} from the tour?`)}</strong>
    <p className="text-sm">{t('সরিয়ে দিলে তিনি আর এই ট্যুরে যোগ দেওয়ার অনুরোধ পাঠাতে পারবেন না।', "Once removed, they can't ask to join this tour again.")}</p>
    <label className="flex flex-col gap-1 text-sm font-semibold">{t('কারণ', 'Reason')}<select className={field} required value={reason} onChange={(e) => setReason(e.target.value)}><option value="">{t('বেছে নিন', 'Choose')}</option>{Object.entries(REMOVE_REASON).map(([value, pair]) => <option key={value} value={value}>{t(pair[0], pair[1])}</option>)}</select></label>
    {action.message('remove')}
    <div className="flex flex-wrap gap-3"><button type="button" className="rounded-xl bg-error-alert dark:bg-[oklch(0.577_0.245_27.325)] text-white px-4 min-h-11 font-bold" disabled={!reason || action.busy('remove')} onClick={() => void action.run('remove', () => removeTourMember(tourId, memberId, reason), () => { setOpen(false); return after(); })}>{t('হ্যাঁ, সরিয়ে দিন', 'Yes, remove')}</button><button type="button" autoFocus className="underline min-h-11 px-2" onClick={() => setOpen(false)}>{t('রাখুন', 'Keep')}</button></div>
  </div>;
}

/**
 * Organisers decide whether the tour takes new members, and the creator can lower the minimum group size (FE-13,
 * TM-F16). The server allows both only while the tour is recruiting or confirmed.
 */
function OrganiserControls({ tour, reload }: { tour: TourWorkspace; reload: () => Promise<void> }) {
  const { t, language } = useLanguage();
  const action = useTourAction();
  const lowest = Math.max(2, tour.members.approved);
  const [minimum, setMinimum] = useState(String(Math.max(lowest, tour.members.minimum - 1)));
  const canRecruit = tour.permissions.includes('tour.recruitment') && tour.recruitment !== 'EXPIRED';
  const canLower = tour.permissions.includes('tour.edit_key_details') && tour.members.minimum > lowest;
  const choices: ['OPEN' | 'PAUSED' | 'CLOSED', string, string][] = [
    ['OPEN', 'নতুন সদস্য নেওয়া চালু করুন', 'Take new members'],
    ['PAUSED', 'কিছুদিনের জন্য থামান', 'Pause for now'],
    ['CLOSED', 'নতুন সদস্য নেওয়া বন্ধ করুন', 'Stop taking new members'],
  ];
  const value = Number(minimum);
  const minimumOk = Number.isInteger(value) && value >= lowest && value < tour.members.minimum;
  if (!canRecruit && !canLower && !action.message('minimum')) return null;
  return <section aria-labelledby="organise-h" className="rounded-xl border border-border p-3 flex flex-col gap-3">
    <h3 id="organise-h" className="font-bold">{t('আয়োজকের নিয়ন্ত্রণ', 'Organiser controls')}</h3>
    {canRecruit && <div className="flex flex-col gap-2">
      <p className="text-sm">{t('এখন', 'Now')}: <strong>{label(RECRUITMENT, tour.recruitment, t)}</strong>{tour.recruitment === 'FULL' && ` ${t('(কেউ ছেড়ে গেলে আপনার বেছে নেওয়া অবস্থা ফিরে আসবে)', '(if someone leaves, your choice below applies again)')}`}</p>
      <div className="flex flex-wrap gap-2">{choices.filter(([state]) => state !== tour.recruitment).map(([state, bn, en]) => <button key={state} type="button" className="underline min-h-11 px-2 font-semibold" disabled={action.busy('recruitment')} onClick={() => void action.run('recruitment', () => setRecruitment(tour.public_id, state), reload)}>{t(bn, en)}</button>)}</div>
      {action.message('recruitment')}
    </div>}
    {canLower && <form className="flex flex-col gap-2" onSubmit={(event) => { event.preventDefault(); if (minimumOk) void action.run('minimum', () => lowerMinimum(tour.public_id, value), reload, t('সর্বনিম্ন সদস্যসংখ্যা কমানো হয়েছে।', 'The minimum group size is lower now.')); }}>
      <label className="flex flex-col gap-1 text-sm font-semibold">{t(`সর্বনিম্ন সদস্যসংখ্যা কমান (এখন ${formatNumber(tour.members.minimum, language)}, ${formatNumber(lowest, language)} পর্যন্ত কমানো যায়)`, `Lower the minimum group size (now ${tour.members.minimum}; down to ${lowest})`)}<input type="number" inputMode="numeric" className={field} min={lowest} max={tour.members.minimum - 1} value={minimum} onChange={(e) => setMinimum(e.target.value)} /></label>
      <button type="submit" className={`${primaryButtonClass} px-4 self-start`} disabled={!minimumOk || action.busy('minimum')}>{t('সর্বনিম্ন সংখ্যা কমান', 'Lower the minimum')}</button>
    </form>}
    {action.message('minimum')}
  </section>;
}

/** The creator hands the tour to a co-organiser and becomes a co-organiser (FE-13). */
function TransferOwnership({ tour, memberId, name, reload }: { tour: TourWorkspace; memberId: string; name: string; reload: () => Promise<void> }) {
  const { t } = useLanguage();
  const action = useTourAction();
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="min-h-11 px-2 underline" onClick={() => setOpen(true)}>{t('মালিকানা দিন…', 'Make owner…')}</button>;
  return <div role="alertdialog" aria-labelledby={`owner-${memberId}`} className="basis-full rounded-xl border-2 border-border p-3 flex flex-col gap-2">
    <strong id={`owner-${memberId}`}>{t(`ট্যুরের মালিকানা ${name}-কে দেবেন?`, `Make ${name} the owner of this tour?`)}</strong>
    <p className="text-sm">{t('তিনি নির্মাতা হবেন, আপনি সহ-আয়োজক হবেন। ট্যুর বাতিল, মালিকানা দেওয়া আর সহ-আয়োজক বাছাই তখন শুধু তিনিই পারবেন।', 'They become the creator and you become a co-organiser. Only they can then cancel the tour, hand it on or choose co-organisers.')}</p>
    {action.message('owner')}
    <div className="flex flex-wrap gap-3"><button type="button" className={`${primaryButtonClass} px-4`} disabled={action.busy('owner')} onClick={() => void action.run('owner', () => transferOwnership(tour.public_id, memberId), () => { setOpen(false); return reload(); })}>{t('হ্যাঁ, মালিকানা দিন', 'Yes, make them owner')}</button><button type="button" autoFocus className="underline min-h-11 px-2" onClick={() => setOpen(false)}>{t('বাতিল', 'Cancel')}</button></div>
  </div>;
}

/**
 * After the organisers change a key detail, members see what changed and, while the 72-hour window is open, that they
 * can leave without a mark (spec 7.6, FE-14).
 */
export function KeyChanges({ tour }: { tour: TourWorkspace }) {
  const { t, language } = useLanguage();
  const [places, setPlaces] = useState<Record<string, readonly [string, string]>>({});
  const lines = keyChangeLines(tour.changes ?? [], t, language, places).slice(0, 8);
  useEffect(() => {
    if (!(tour.changes ?? []).some((change) => change.key_change && 'destinations' in change.after)) return;
    void sharedDestinationList().then((list) => setPlaces(Object.fromEntries(list.map((item) => [item.id, [item.name_bn, item.name_en] as const])))).catch(() => undefined);
  }, [tour.changes]);
  if (!lines.length && !tour.change_window_until) return null;
  return <section aria-labelledby="changes-h" className="rounded-xl border-2 border-border p-3 flex flex-col gap-2">
    <h3 id="changes-h" className="font-bold">{t('ট্যুরের মূল তথ্য বদলেছে', 'Key details of this tour changed')}</h3>
    {tour.change_window_until && tour.is_member && tour.your_role !== 'CREATOR' && <p className="text-sm">{t(`পরিবর্তন পছন্দ না হলে ${formatDateTime(tour.change_window_until, language)} পর্যন্ত কোনো দাগ ছাড়াই ট্যুর ছেড়ে যেতে পারবেন।`, `If the change doesn't suit you, you can leave without any mark until ${formatDateTime(tour.change_window_until, language)}.`)}</p>}
    {!!lines.length && <ul className="text-sm flex flex-col gap-1">{lines.map((line) => <li key={`${line.at}-${line.field}`}>{line.text} <span className="text-muted-foreground">· {formatDateTime(line.at, language)}</span></li>)}</ul>}
  </section>;
}

/** Report a tour to staff with a reason the server knows (FE-04: no window.prompt, no fixed "other"). */
function ReportTour({ tour }: { tour: TourWorkspace }) {
  const { t } = useLanguage();
  const action = useTourAction();
  const [open, setOpen] = useState(false); const [reason, setReason] = useState(''); const [details, setDetails] = useState('');
  if (!open) return <div>{action.message('report')}<button className="min-h-11 px-2 -ms-2 underline underline-offset-2 font-semibold self-start" onClick={() => setOpen(true)}>{t('ট্যুরটি নিয়ে অভিযোগ করুন…', 'Report this tour…')}</button></div>;
  const send = (event: React.FormEvent) => { event.preventDefault(); void action.run('report', () => reportTour(tour.public_id, reason, details), () => { setOpen(false); setReason(''); setDetails(''); }, t('অভিযোগ পাঠানো হয়েছে। অভিযাত্রীর কর্মীরা দেখবেন; কে অভিযোগ করেছেন তা কাউকে জানানো হবে না।', "Report sent. Abhijatri staff will review it; nobody is told who reported.")); };
  return <form onSubmit={send} className="rounded-xl border border-border p-3 flex flex-col gap-3" aria-labelledby="report-tour-h">
    <strong id="report-tour-h">{t('ট্যুরটি নিয়ে অভিযোগ', 'Report this tour')}</strong>
    <fieldset className="flex flex-col gap-1"><legend className="text-sm font-semibold mb-1">{t('কী সমস্যা?', "What's wrong?")}</legend>
      {Object.entries(REPORT_REASON).map(([code, pair]) => <label key={code} className="flex items-center gap-2 min-h-11 text-sm"><input type="radio" name="report-reason" className="size-5" required checked={reason === code} onChange={() => setReason(code)} />{t(pair[0], pair[1])}</label>)}
    </fieldset>
    <label className="flex flex-col gap-1 text-sm font-semibold">{t('বিস্তারিত (ঐচ্ছিক)', 'Details (optional)')}<textarea className={field} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} /></label>
    {action.message('report')}
    <div className="flex flex-wrap gap-3"><button type="submit" className={`${primaryButtonClass} px-5`} disabled={!reason || action.busy('report')}>{t('অভিযোগ পাঠান', 'Send report')}</button><button type="button" className="underline min-h-11 px-2" onClick={() => setOpen(false)}>{t('বাতিল', 'Cancel')}</button></div>
  </form>;
}

/** The creator cancels a live tour after a clear warning (FE-04). The server keeps the first 60 characters of the reason. */
function CancelTour({ tour, reload }: { tour: TourWorkspace; reload: () => Promise<void> }) {
  const { t } = useLanguage();
  const action = useTourAction();
  const [open, setOpen] = useState(false); const [reason, setReason] = useState('');
  if (!open) return <button className="text-error-alert font-semibold min-h-11 self-start" onClick={() => setOpen(true)}>{t('ট্যুর বাতিল করুন…', 'Cancel tour…')}</button>;
  return <div role="alertdialog" aria-labelledby="cancel-tour-h" aria-describedby="cancel-tour-p" className="rounded-xl border-2 border-error-alert p-3 flex flex-col gap-2">
    <strong id="cancel-tour-h">{t('এই ট্যুর বাতিল করবেন?', 'Cancel this tour?')}</strong>
    <p id="cancel-tour-p" className="text-sm">{t('সব সদস্যকে জানানো হবে, অপেক্ষায় থাকা অনুরোধগুলো বন্ধ হবে, আর ট্যুরটি আবার চালু করা যাবে না।', "Every member is told, waiting requests are closed, and the tour can't be reopened.")}</p>
    <label className="flex flex-col gap-1 text-sm font-semibold">{t('সদস্যদের জন্য কারণ (ঐচ্ছিক)', 'Reason for the members (optional)')}<input className={field} maxLength={60} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
    {action.message('cancel')}
    <div className="flex flex-wrap gap-3"><button className="rounded-xl bg-error-alert dark:bg-[oklch(0.577_0.245_27.325)] text-white px-4 min-h-11 font-bold" disabled={action.busy('cancel')} onClick={() => void action.run('cancel', () => cancelTour(tour.public_id, reason), reload)}>{t('হ্যাঁ, ট্যুর বাতিল করুন', 'Yes, cancel the tour')}</button><button autoFocus className="underline min-h-11 px-2" onClick={() => setOpen(false)}>{t('ট্যুর রাখুন', 'Keep the tour')}</button></div>
  </div>;
}

function TourmatesTab({ tour, reload }: { tour: TourWorkspace; reload: () => Promise<void> }) {
  const { t, language } = useLanguage();
  const action = useTourAction();
  const coOrganisers = tour.members_list.filter((member) => member.role === 'CO_ORGANIZER').length;
  return <section className="flex flex-col gap-4">
    {!!tour.pending_requests?.length && <section aria-labelledby="tour-requests-h" className="flex flex-col gap-3"><h2 id="tour-requests-h" className="text-xl font-bold">{t(`অনুরোধ (${formatNumber(tour.pending_requests.length, language)})`, `Requests (${tour.pending_requests.length})`)}</h2><div className="grid md:grid-cols-2 gap-3">{tour.pending_requests.map((request) => <RequestCard key={request.id} request={request} question={tour.join_question}>
      <button disabled={!request.can_be_approved || action.busy(`req-${request.id}`)} className={`${primaryButtonClass} px-4`} onClick={() => void action.run(`req-${request.id}`, () => approveJoinRequest(tour.public_id, request.id), reload)}>{t('গ্রহণ করুন', 'Approve')}</button><DeclineRequest tourId={tour.public_id} requestId={request.id} after={reload} />{action.message(`req-${request.id}`)}
    </RequestCard>)}</div></section>}
    {!!tour.pending_requests?.length && <h2 className="text-xl font-bold">{t('সদস্য', 'Members')}</h2>}
    {coOrganisers >= 3 && tour.permissions.includes('tour.appoint') && <p className="text-sm">{t('এই ট্যুরে ইতিমধ্যে ৩ জন সহ-আয়োজক আছেন, এর বেশি রাখা যায় না।', 'This tour already has 3 co-organisers, the most allowed.')}</p>}<div className="grid sm:grid-cols-2 gap-3">{tour.members_list.map((member) => <article className={panel} key={member.member_id || member.name}><strong>{member.name} {member.is_you ? t('(আপনি)', '(you)') : ''}</strong><p>{label(ROLE, member.role, t)} · {t(`${formatNumber(member.seats, language)}টি আসন`, `${member.seats} seat${member.seats === 1 ? '' : 's'}`)}</p>{!member.is_you && member.member_id && tour.permissions.includes('tour.appoint') && <div className="flex gap-3">{member.role === 'TOURMATE'
          ? <button className="min-h-11 px-2 underline" disabled={coOrganisers >= 3 || action.busy(`member-${member.member_id}`)} title={coOrganisers >= 3 ? t('সর্বোচ্চ ৩ জন সহ-আয়োজক থাকতে পারেন।', 'A tour can have at most 3 co-organisers.') : undefined} onClick={() => void action.run(`member-${member.member_id}`, () => setMemberRole(tour.public_id, member.member_id!, 'CO_ORGANIZER'), reload)}>{t('সহ-আয়োজক করুন', 'Make co-organiser')}</button>
          : <button className="min-h-11 px-2 underline" disabled={action.busy(`member-${member.member_id}`)} onClick={() => void action.run(`member-${member.member_id}`, () => setMemberRole(tour.public_id, member.member_id!, 'TOURMATE'), reload)}>{t('সহ-আয়োজক থেকে সরান', 'Remove as co-organiser')}</button>}
        {member.role === 'CO_ORGANIZER' && tour.permissions.includes('tour.transfer') && <TransferOwnership tour={tour} memberId={member.member_id} name={member.name} reload={reload} />}<RemoveMember tourId={tour.public_id} memberId={member.member_id} name={member.name} after={reload} /></div>}{action.message(`member-${member.member_id}`)}</article>)}</div></section>;
}

/**
 * The itinerary by day (FE-07, TM-F11). Organisers add, edit, reorder within a day and delete items; each change
 * saves the whole list. Tourmates suggest items, and organisers accept or reject them.
 */
function ItineraryTab({ tour }: { tour: TourWorkspace }) {
  const { t, language } = useLanguage();
  const action = useTourAction();
  const [data, setData] = useState<ItineraryView | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const load = useCallback(() => { setFailed(false); void getItinerary(tour.public_id).then(setData).catch(() => setFailed(true)); }, [tour.public_id]);
  useEffect(load, [load]);
  if (!data) return <section className={panel}><h2 className="text-xl font-bold">{t('ভ্রমণসূচি', 'Itinerary')}</h2>{failed ? <><Notice tone="error">{t('ভ্রমণসূচি আনা যায়নি।', 'The itinerary could not be loaded.')}</Notice><button type="button" className="underline min-h-11 self-start" onClick={load}>{t('আবার চেষ্টা করুন', 'Try again')}</button></> : <p>{t('লোড হচ্ছে…', 'Loading…')}</p>}</section>;
  const items = ordered(data.items);
  const live = ['RECRUITING', 'CONFIRMED', 'ONGOING'].includes(tour.lifecycle) && !tour.suspended;
  const canSuggest = !data.can_edit && tour.your_role === 'TOURMATE' && live;
  // Every save replaces the whole list and the server answers with new item ids, so saves share one key (one at a
  // time) and their message sits above the list rather than on an item that no longer exists.
  const save = (next: (ItineraryItem | ItineraryItemInput)[], success: string) =>
    void action.run('list', async () => setData(await saveItinerary(tour.public_id, listBody(next))), () => { setOpen(null); setDeleting(null); }, success);
  const place = (id: string | null) => { const found = tour.destinations.find((item) => item.id === id); return found ? t(found.name_bn, found.name_en) : null; };
  const dayName = (day: number) => `${t(`দিন ${formatNumber(day, language)}`, `Day ${day}`)} · ${formatCalendarDate(dayDate(data.start_date, day), language)}`;
  const form = (key: string, initial: ItineraryDraft, submit: string, done: (item: ItineraryItemInput) => void) =>
    <ItineraryItemForm key={key} days={data.days} dayName={dayName} destinations={tour.destinations} initial={initial} submit={submit} busy={action.busy(key === 'suggest' ? 'suggest' : 'list')} onSubmit={done} onCancel={() => setOpen(null)} />;
  return <section className={panel} aria-labelledby="itinerary-h">
    <h2 id="itinerary-h" className="text-xl font-bold">{t('ভ্রমণসূচি', 'Itinerary')}</h2>
    {action.message('list')}
    {!items.length && <p>{t('ভ্রমণসূচিতে এখনো কিছু নেই।', 'No itinerary items yet.')}</p>}
    {Array.from({ length: data.days }, (_, index) => index + 1).filter((day) => items.some((item) => item.day === day)).map((day) => {
      const dayItems = items.filter((item) => item.day === day);
      return <section key={day} aria-labelledby={`day-${day}`} className="flex flex-col gap-2">
        <h3 id={`day-${day}`} className="font-bold">{dayName(day)}</h3>
        <ol className="flex flex-col gap-2">{dayItems.map((item, index) => <li key={item.id} className="rounded-xl border border-border p-3 flex flex-col gap-1 text-sm">
          {open === item.id ? form(`edit-${item.id}`, draftFrom(item), t('পরিবর্তন সংরক্ষণ করুন', 'Save changes'), (next) => save(items.map((other) => other.id === item.id ? { ...other, ...next, position: next.day === item.day ? item.position : 10_000 } : other), t('পরিবর্তন সংরক্ষিত।', 'Changes saved.'))) : <>
            <p className="font-semibold">{item.starts_at && <span>{localDigits(item.starts_at.slice(0, 5), language)} · </span>}<span className="text-muted-foreground">{label(ITEM_KIND, item.kind, t)}</span> · {item.title}</p>
            {place(item.destination_id) && <p className="flex gap-1 items-center"><MapPin size={14} aria-hidden="true" />{place(item.destination_id)}</p>}
            {item.notes && <p>{item.notes}</p>}
            {data.can_edit && <div className="flex flex-wrap gap-x-3">
              <button type="button" className="underline min-h-11" onClick={() => setOpen(item.id)}>{t('সম্পাদনা', 'Edit')}<span className="sr-only"> {item.title}</span></button>
              {index > 0 && <button type="button" className="underline min-h-11" disabled={action.busy('list')} onClick={() => save(moveWithinDay(items, item.id, -1), t('ক্রম বদলানো হয়েছে।', 'Order changed.'))}>{t('উপরে নিন', 'Move up')}<span className="sr-only"> {item.title}</span></button>}
              {index < dayItems.length - 1 && <button type="button" className="underline min-h-11" disabled={action.busy('list')} onClick={() => save(moveWithinDay(items, item.id, 1), t('ক্রম বদলানো হয়েছে।', 'Order changed.'))}>{t('নিচে নিন', 'Move down')}<span className="sr-only"> {item.title}</span></button>}
              {deleting === item.id
                ? <><button type="button" className="underline min-h-11 text-red-700 dark:text-error-alert font-semibold" disabled={action.busy('list')} onClick={() => save(items.filter((other) => other.id !== item.id), t('মুছে ফেলা হয়েছে।', 'Deleted.'))}>{t(`হ্যাঁ, "${item.title}" মুছুন`, `Yes, delete "${item.title}"`)}</button><button type="button" className="underline min-h-11" onClick={() => setDeleting(null)}>{t('রাখুন', 'Keep it')}</button></>
                : <button type="button" className="underline min-h-11 text-red-700 dark:text-error-alert" onClick={() => setDeleting(item.id)}>{t('মুছুন', 'Delete')}<span className="sr-only"> {item.title}</span></button>}
            </div>}
          </>}
                  </li>)}</ol>
      </section>;
    })}
    {!!data.suggestions.length && <section aria-labelledby="suggestions-h" className="flex flex-col gap-2">
      <h3 id="suggestions-h" className="font-bold">{data.can_edit ? t('সদস্যদের প্রস্তাব', 'Suggestions from members') : t('অপেক্ষমাণ প্রস্তাব', 'Suggestions waiting for the organisers')}</h3>
      <ul className="flex flex-col gap-2">{data.suggestions.map((suggestion) => { const proposed = proposalItem(suggestion.proposal); return <li key={suggestion.id} className="rounded-xl border border-border p-3 flex flex-col gap-1 text-sm">
        <p className="font-semibold">{dayName(proposed.day)}{proposed.starts_at && ` · ${localDigits(proposed.starts_at, language)}`} · {label(ITEM_KIND, proposed.kind, t)} · {proposed.title}</p>
        {proposed.notes && <p>{proposed.notes}</p>}
        <p className="text-muted-foreground">{t(`প্রস্তাব করেছেন ${suggestion.by}`, `Suggested by ${suggestion.by}`)}</p>
        {data.can_edit && <div className="flex flex-wrap gap-3">
          <button type="button" className={`${primaryButtonClass} px-4`} disabled={action.busy('list')} onClick={() => void action.run('list', async () => setData(await decideSuggestion(tour.public_id, suggestion.id, true)), undefined, t('ভ্রমণসূচিতে যোগ হয়েছে।', 'Added to the itinerary.'))}>{t('যোগ করুন', 'Add it')}<span className="sr-only"> {proposed.title}</span></button>
          <button type="button" className="underline min-h-11" disabled={action.busy('list')} onClick={() => void action.run('list', async () => setData(await decideSuggestion(tour.public_id, suggestion.id, false)), undefined, t('প্রস্তাবটি বাদ দেওয়া হয়েছে।', 'Suggestion turned down.'))}>{t('বাদ দিন', 'Turn down')}<span className="sr-only"> {proposed.title}</span></button>
        </div>}

      </li>; })}</ul>
    </section>}
    {action.message('suggest')}
    {data.can_edit && (open === 'new'
      ? form('add-item', draftFrom(), t('যোগ করুন', 'Add'), (next) => save([...items, next], t('ভ্রমণসূচিতে যোগ হয়েছে।', 'Added to the itinerary.')))
      : <button type="button" className="underline min-h-11 self-start font-semibold" onClick={() => setOpen('new')}>{t('ভ্রমণসূচিতে যোগ করুন…', 'Add to the itinerary…')}</button>)}
    {canSuggest && (open === 'suggest'
      ? form('suggest', draftFrom(), t('প্রস্তাব পাঠান', 'Send suggestion'), (next) => void action.run('suggest', async () => setData(await suggestItineraryItem(tour.public_id, next)), () => setOpen(null), t('প্রস্তাব আয়োজকদের কাছে পাঠানো হয়েছে।', 'Suggestion sent to the organisers.')))
      : <button type="button" className="underline min-h-11 self-start font-semibold" onClick={() => setOpen('suggest')}>{t('ভ্রমণসূচিতে কিছু প্রস্তাব করুন…', 'Suggest something for the itinerary…')}</button>)}
  </section>;
}

export function ItineraryItemForm({ days, dayName, destinations, initial, submit, busy, onSubmit, onCancel }: {
  days: number; dayName: (day: number) => string; destinations: TourWorkspace['destinations']; initial: ItineraryDraft; submit: string; busy: boolean; onSubmit: (item: ItineraryItemInput) => void; onCancel: () => void;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(initial);
  const [wrong, setWrong] = useState<string | null>(null);
  const set = (key: keyof ItineraryDraft) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => { setWrong(null); setDraft({ ...draft, [key]: event.target.value }); };
  const send = (event: React.FormEvent) => {
    event.preventDefault();
    const read = readDraft(draft, days);
    if ('field' in read) { setWrong(read.field); return; }
    onSubmit(read.item);
  };
  const problem: Record<string, string> = {
    title: t(`শিরোনাম ${TITLE_MIN}–${TITLE_MAX} অক্ষরের হতে হবে।`, `The title must be ${TITLE_MIN}–${TITLE_MAX} characters.`),
    day: t('ট্যুরের দিনগুলোর একটি বেছে নিন।', 'Choose one of the tour days.'),
    starts_at: t('সময়টি ঠিক নেই।', 'The time is not valid.'),
    notes: t(`নোট ${NOTES_MAX} অক্ষরের মধ্যে রাখুন।`, `Keep notes within ${NOTES_MAX} characters.`),
  };
  return <form onSubmit={send} noValidate className="rounded-xl border border-border p-3 flex flex-col gap-2 text-sm">
    <label className="flex flex-col gap-1 font-semibold">{t('শিরোনাম', 'Title')}<input className={field} maxLength={TITLE_MAX} value={draft.title} onChange={set('title')} aria-invalid={wrong === 'title'} placeholder={t('যেমন: কংলাক পাহাড়ে সূর্যোদয়', 'For example: sunrise at Konglak hill')} /></label>
    <div className="grid grid-cols-2 gap-2">
      <label className="flex flex-col gap-1 font-semibold">{t('দিন', 'Day')}<select className={field} value={draft.day} onChange={set('day')} aria-invalid={wrong === 'day'}>{Array.from({ length: days }, (_, index) => <option key={index + 1} value={index + 1}>{dayName(index + 1)}</option>)}</select></label>
      <label className="flex flex-col gap-1 font-semibold">{t('ধরন', 'Kind')}<select className={field} value={draft.kind} onChange={set('kind')}>{ITEM_KINDS.map((kind) => <option key={kind} value={kind}>{label(ITEM_KIND, kind, t)}</option>)}</select></label>
    </div>
    <label className="flex flex-col gap-1 font-semibold">{t('সময় (ঐচ্ছিক)', 'Time (optional)')}<input type="time" className={field} value={draft.starts_at} onChange={set('starts_at')} aria-invalid={wrong === 'starts_at'} /></label>
    {!!destinations.length && <label className="flex flex-col gap-1 font-semibold">{t('গন্তব্য (ঐচ্ছিক)', 'Destination (optional)')}<select className={field} value={draft.destination_id} onChange={set('destination_id')}><option value="">{t('কোনোটি নয়', 'None')}</option>{destinations.map((place) => <option key={place.id} value={place.id}>{t(place.name_bn, place.name_en)}</option>)}</select></label>}
    <label className="flex flex-col gap-1 font-semibold">{t('নোট (ঐচ্ছিক)', 'Notes (optional)')}<textarea className={field} maxLength={NOTES_MAX} value={draft.notes} onChange={set('notes')} aria-invalid={wrong === 'notes'} /></label>
    {wrong && <p role="alert" className="text-red-700 dark:text-error-alert">{problem[wrong]}</p>}
    <div className="flex flex-wrap gap-3"><button type="submit" className={`${primaryButtonClass} px-4`} disabled={busy}>{submit}</button><button type="button" className="underline min-h-11 px-2" onClick={onCancel}>{t('বাতিল', 'Cancel')}</button></div>
  </form>;
}

function ChatTab({ tour }: { tour: TourWorkspace }) {
  const { t, language } = useLanguage();
  const { session } = useSession();
  // Waiting messages belong to the member who wrote them (#146); the Tours pages are for members only.
  const userId = session.kind === 'member' ? session.userId : '';
  const [data, setData] = useState<ChatView | null>(null); const [body, setBody] = useState(''); const [error, setError] = useState(''); const [queued, setQueued] = useState(0);
  // #242: the list opens at the newest message and follows new ones while the reader is at the bottom; scrolled up, a
  // "New messages" button appears instead. Sending always goes to the bottom, and Send says so while it works.
  const list = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [newBelow, setNewBelow] = useState(false);
  const [sending, setSending] = useState(false);
  const lastSeq = data?.items[data.items.length - 1]?.seq ?? 0;
  const toBottom = () => { const box = list.current; if (box) box.scrollTop = box.scrollHeight; atBottom.current = true; setNewBelow(false); };
  useEffect(() => {
    if (!lastSeq) return;
    if (atBottom.current) toBottom(); else setNewBelow(true);
  }, [lastSeq]);
  const onScroll = () => {
    const box = list.current; if (!box) return;
    atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
    if (atBottom.current) setNewBelow(false);
  };
  const load = useCallback(async () => {
    let refused = '';
    if (navigator.onLine) {
      try { await flushChatOutbox(tour.public_id, userId); } catch (reason) { if (reason instanceof ApiError) refused = accountErrorMessage(reason, t); }
    }
    try {
      // Taken before asking: if the member signs out while the answer is on its way, it is not saved (#147).
      const since = chatEpoch();
      const result = await getMessages(tour.public_id);
      setData({ ...result, items: chatLines(result.items, t) }); await cacheChat(tour.public_id, userId, result.items, since);
      if (result.last_seq) void markMessagesRead(tour.public_id, result.last_seq);
      setError(refused ? `${t('পাঠানো যায়নি', 'Not sent')}: ${refused}` : '');
    } catch (reason) {
      const saved = await cachedChat(tour.public_id, userId);
      setData((current) => ({ items: chatLines(saved, t), last_seq: saved[saved.length - 1]?.seq || 0, writable: true, muted: current?.muted || false, last_read_seq: current?.last_read_seq || 0 }));
      setError(t('অফলাইন: সংরক্ষিত বার্তা দেখানো হচ্ছে। সংযোগ ফিরলে নতুন বার্তা পাঠানো হবে।', 'Offline: showing saved messages. New messages will send when the connection returns.'));
    }
    setQueued((await pendingChat(tour.public_id, userId)).length);
  }, [tour.public_id, userId, t]);
  // Every 5 seconds while the discussion is shown; nothing while hidden (FE-05; the socket waits on backend B-08).
  useEffect(() => startPolling(() => void load(), 5000), [load]);
  const send = async (text: string) => {
    if (!userId) return;
    setSending(true); atBottom.current = true;
    try { await deliver(text); } finally { setSending(false); toBottom(); }
  };
  const deliver = async (text: string) => {
    const row = await queueChat(tour.public_id, userId, text);
    if (navigator.onLine) {
      try { await flushChatOutbox(tour.public_id, userId); } catch (reason) { if (reason instanceof ApiError) { setQueued((await pendingChat(tour.public_id, userId)).length); setError(`${t('পাঠানো যায়নি', 'Not sent')}: ${accountErrorMessage(reason, t)}`); return; } }
    }
    setQueued((await pendingChat(tour.public_id, userId)).length);
    if (navigator.onLine) await load();
    else setError(t(`অফলাইন: “${row.body.slice(0, 30)}” পাঠানোর অপেক্ষায় আছে।`, `Offline: “${row.body.slice(0, 30)}” is queued.`));
  };
  return <section className={panel}><h2 className="text-xl font-bold flex gap-2"><MessageCircle />{t('আলোচনা', 'Discussion')}</h2>{queued > 0 && <Notice tone="info">{t(`${formatNumber(queued, language)}টি বার্তা পাঠানোর অপেক্ষায়।`, `${queued} message${queued === 1 ? '' : 's'} waiting to send.`)}</Notice>}{error && <Notice tone={error.startsWith(t('পাঠানো যায়নি', 'Not sent')) ? 'error' : 'info'}>{error}</Notice>}<div className="relative"><div ref={list} onScroll={onScroll} tabIndex={0} role="region" aria-label={t('বার্তাগুলো', 'Messages')} className="max-h-96 overflow-y-auto flex flex-col gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-primary">{data?.items.map((message) => <div key={message.seq} className={`rounded-xl p-3 ${message.is_you ? 'bg-forest-primary/10 ml-8' : 'bg-surface-container mr-8'}`}><strong>{message.sender || label(MESSAGE_SENDER, message.kind, t)}</strong><p>{message.body || t('[বার্তাটি সরানো হয়েছে]', '[message removed]')}</p><small>{formatDateTime(message.created_at, language)} · {t(`${formatNumber(message.seen_by, language)} জন দেখেছেন`, `seen by ${message.seen_by}`)}</small></div>)}</div>{newBelow && <button type="button" onClick={toBottom} className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-forest-primary text-primary-foreground px-4 min-h-11 text-sm font-bold shadow-lg">{t('নতুন বার্তা', 'New messages')} <span aria-hidden="true">↓</span></button>}</div><form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (!body.trim()) return; const text = body; setBody(''); void send(text); }}><input className={field} aria-label={t('বার্তা', 'Message')} value={body} onChange={(e) => setBody(e.target.value)} placeholder={data?.writable ? t('ট্যুরের সবাইকে লিখুন', 'Message the tour') : t('আলোচনা এখন শুধু পড়া যাবে', 'Discussion is read only')} disabled={!data?.writable} /><button className={`${primaryButtonClass} px-5`} disabled={!data?.writable || sending}>{sending ? t('পাঠানো হচ্ছে…', 'Sending…') : t('পাঠান', 'Send')}</button></form></section>;
}

/**
 * The tour's Budget tab is the tour's ledger (Cost Splitter, constraint 5): the same LedgerView as
 * /ledgers/:id, opened in the transaction that confirmed the tour. Before that it is locked (B11).
 */
function BudgetTab({ tour }: { tour: TourWorkspace }) {
  const { t, language } = useLanguage();
  const [state, setState] = useState<{ ledgerId: string | null; locked: boolean } | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { void getTourLedger(tour.public_id).then((r) => setState({ ledgerId: r.ledger_id, locked: r.locked })).catch(setError); }, [tour.public_id]);
  if (error) return <section className={panel}><Notice tone="error">{accountErrorMessage(error, t)}</Notice></section>;
  if (!state) return <LoadingState />;
  if (state.locked || !state.ledgerId) {
    const missing = Math.max(0, tour.members.minimum - tour.members.approved);
    return <section className={panel}><h2 className="text-xl font-bold">{t('খরচের খাতা', 'Ledger')}</h2><p>{t(`ট্যুর নিশ্চিত হলে খাতা খুলবে (আরও ${formatNumber(missing, language)} জন ট্যুরমেট দরকার)।`, `Opens when the tour is confirmed (${missing} more tourmate${missing === 1 ? '' : 's'} needed).`)}</p></section>;
  }
  return <section className={panel}><LedgerView ledgerId={state.ledgerId} tour={{ publicId: tour.public_id, title: tour.title }} /><Link className="underline" to={`/ledgers/${state.ledgerId}`}>{t('পুরো খাতা খুলুন', 'Open the full ledger')}</Link></section>;
}

/** Meeting points: everyone sees them with their map link; organisers add and delete them (FE-12). */
function MeetingPoints({ tourId, view, show }: { tourId: string; view: SafetyView; show: (view: SafetyView) => void }) {
  const { t, language } = useLanguage();
  const action = useTourAction();
  const empty = { title: '', meet_at: '', map_url: '', notes: '' };
  const [form, setForm] = useState(empty); const [adding, setAdding] = useState(false);
  const urlOk = !form.map_url.trim() || form.map_url.trim().startsWith('https://');
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    void action.run('add-point', async () => show(await addMeetingPoint(tourId, { title: form.title.trim(), meet_at: form.meet_at || null, map_url: form.map_url.trim() || null, notes: form.notes.trim() || null })), () => { setForm(empty); setAdding(false); }, t('মিলনস্থল যোগ হয়েছে।', 'Meeting point added.'));
  };
  if (!view.meeting_points.length && !view.can_manage) return null;
  return <section aria-labelledby="points-h" className="flex flex-col gap-2 text-sm">
    <h3 id="points-h" className="font-bold">{t('মিলনস্থল', 'Meeting points')}</h3>
    {!view.meeting_points.length && <p>{t('এখনো কোনো মিলনস্থল নেই।', 'No meeting points yet.')}</p>}
    <ul className="flex flex-col gap-2">{view.meeting_points.map((point) => <li key={point.id} className="rounded-xl border border-border p-3 flex flex-col gap-1">
      <strong>{point.title}</strong>
      {point.meet_at && <span>{formatDateTime(point.meet_at, language)}</span>}
      {point.notes && <span>{point.notes}</span>}
      {point.map_url?.startsWith('https://') && <a href={point.map_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 font-semibold min-h-11 inline-flex items-center self-start">{t('মানচিত্রে দেখুন', 'Open in maps')}<span className="sr-only"> {t('(নতুন ট্যাবে খোলে)', '(opens in a new tab)')}</span></a>}
      {view.can_manage && <button type="button" className="text-red-700 dark:text-error-alert underline min-h-11 self-start" disabled={action.busy(`point-${point.id}`)} onClick={() => void action.run(`point-${point.id}`, async () => show(await deleteMeetingPoint(tourId, point.id)))}>{t(`"${point.title}" মুছুন`, `Delete "${point.title}"`)}</button>}
      {action.message(`point-${point.id}`)}
    </li>)}</ul>
    {action.message('add-point')}
    {view.can_manage && (adding
      ? <form onSubmit={add} className="rounded-xl border border-border p-3 flex flex-col gap-2">
        <label className="flex flex-col gap-1 font-semibold">{t('মিলনস্থলের নাম', 'Meeting point name')}<input className={field} required minLength={2} maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t('যেমন: কলাবাগান বাস কাউন্টার', 'For example: Kalabagan bus counter')} /></label>
        <label className="flex flex-col gap-1 font-semibold">{t('সময় (বাংলাদেশ সময়, ঐচ্ছিক)', 'Time (Bangladesh time, optional)')}<input type="datetime-local" className={field} value={form.meet_at} onChange={(e) => setForm({ ...form, meet_at: e.target.value })} /></label>
        <label className="flex flex-col gap-1 font-semibold">{t('মানচিত্রের লিংক (https://, ঐচ্ছিক)', 'Map link (https://, optional)')}<input type="url" className={field} maxLength={300} value={form.map_url} onChange={(e) => setForm({ ...form, map_url: e.target.value })} aria-invalid={!urlOk} /></label>
        {!urlOk && <p className="text-red-700 dark:text-error-alert">{t('লিংকটি https:// দিয়ে শুরু হতে হবে।', 'The link must start with https://.')}</p>}
        <label className="flex flex-col gap-1 font-semibold">{t('নোট (ঐচ্ছিক)', 'Notes (optional)')}<textarea className={field} maxLength={300} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        <div className="flex flex-wrap gap-3"><button type="submit" className={`${primaryButtonClass} px-4`} disabled={form.title.trim().length < 2 || !urlOk || action.busy('add-point')}>{t('মিলনস্থল যোগ করুন', 'Add meeting point')}</button><button type="button" className="underline min-h-11 px-2" onClick={() => setAdding(false)}>{t('বাতিল', 'Cancel')}</button></div>
      </form>
      : <button type="button" className="underline min-h-11 self-start font-semibold" onClick={() => setAdding(true)}>{t('মিলনস্থল যোগ করুন…', 'Add a meeting point…')}</button>)}
  </section>;
}

/** The SOS contacts without 999 (it has its own button) and without a number given twice (#224). */
export function otherEmergencyNumbers<T extends { phone: string }>(contacts: T[]): T[] {
  const seen = new Set(['999']);
  return contacts.filter((item) => { const digits = item.phone.replace(/\D/g, ''); if (seen.has(digits)) return false; seen.add(digits); return true; });
}

function SafetyTab({ tour }: { tour: TourWorkspace }) {
  const { t, language } = useLanguage();
  const [data, setData] = useState<SafetyView | null>(null);
  const [contact, setContact] = useState({ name: '', relationship: '', phone: '' });
  const [notes, setNotes] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sosArmed, setSosArmed] = useState(false);
  const show = useCallback((view: SafetyView) => {
    setData(view);
    setContact(view.mine.contact ?? { name: '', relationship: '', phone: '' });
    setNotes(view.mine.medical_notes ?? '');
  }, []);
  const act = async (work: () => Promise<SafetyView>, success: string) => {
    setBusy(true); setNotice(null);
    try { show(await work()); setNotice({ tone: 'success', text: success }); }
    catch (error) { setNotice({ tone: 'error', text: accountErrorMessage(error, t) }); }
    finally { setBusy(false); }
  };
  useEffect(() => { void getSafety(tour.public_id).then(show).catch((error) => setNotice({ tone: 'error', text: accountErrorMessage(error, t) })); }, [tour.public_id, show, t]);
  const filled = [contact.name, contact.relationship, contact.phone].filter((value) => value.trim()).length;
  const save = () => {
    if (filled > 0 && (contact.name.trim().length < 2 || contact.relationship.trim().length < 2 || !contact.phone.trim())) {
      setNotice({ tone: 'error', text: t('জরুরি যোগাযোগের নাম, সম্পর্ক ও ফোন — তিনটিই দিন।', 'Give the emergency contact\'s name, relationship and phone, or leave all three empty.') }); return;
    }
    void act(() => saveSafety(tour.public_id, { contact: filled ? contact : null, medical_notes: notes }), t('নিরাপত্তা তথ্য সংরক্ষিত।', 'Safety details saved.'));
  };
  const otherNumbers = otherEmergencyNumbers(data?.sos.contacts ?? []);
  return <section className={panel}>
    <h2 className="text-xl font-bold">{t('নিরাপত্তা', 'Safety')}</h2>
    {/* #224: 999 once, as the first and biggest action; the other numbers below it once each. */}
    <a href="tel:999" className="rounded-xl bg-error-alert dark:bg-[oklch(0.577_0.245_27.325)] text-white px-4 py-2 min-h-14 inline-flex items-center justify-center gap-2 text-center text-lg font-bold">{t(`${localDigits('999', language)}-এ কল করুন (পুলিশ, ফায়ার সার্ভিস, অ্যাম্বুলেন্স)`, 'Call 999 (police, fire, ambulance)')}</a>
    <p className="text-sm text-muted-foreground">{t('অভিযাত্রী কোনো জরুরি সেবা নয়।', 'Abhijatri is not an emergency service.')}</p>
    {otherNumbers.length > 0 && <section aria-labelledby="other-numbers-h"><h3 id="other-numbers-h" className="font-bold">{t('অন্যান্য জরুরি নম্বর', 'Other emergency numbers')}</h3><ul className="text-sm">{otherNumbers.map((item) => <li key={item.phone}>{t(item.name_bn, item.name_en)}: <a className="font-bold inline-flex min-h-11 items-center" href={`tel:${item.phone}`}>{localDigits(item.phone, language)}</a></li>)}</ul></section>}
    {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
    {data?.sos.active && <Notice tone="error">{t('এই ট্যুরে SOS চালু আছে।', 'An SOS is active on this tour.')}</Notice>}
    <h3 className="font-bold">{t('আমার জরুরি তথ্য (শুধু আয়োজকেরা, ট্যুর চলাকালীন বা SOS-এ দেখবেন)', 'My emergency details (organisers see them only while the tour is ongoing or during an SOS)')}</h3>
    <div className="grid sm:grid-cols-3 gap-2"><label className="flex flex-col gap-1 text-sm font-semibold">{t('জরুরি যোগাযোগের নাম', 'Emergency contact name')}<input className={field} placeholder={t('জরুরি যোগাযোগের নাম', 'Emergency contact')} value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} /></label><label className="flex flex-col gap-1 text-sm font-semibold">{t('সম্পর্ক', 'Relationship')}<input className={field} placeholder={t('সম্পর্ক', 'Relationship')} value={contact.relationship} onChange={(e) => setContact({ ...contact, relationship: e.target.value })} /></label><label className="flex flex-col gap-1 text-sm font-semibold">{t('ফোন', 'Phone')}<input className={field} inputMode="tel" placeholder={t('ফোন', 'Phone')} value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></label></div>
    <label className="flex flex-col gap-1 text-sm font-semibold">{t('স্বাস্থ্য-সংক্রান্ত তথ্য (ঐচ্ছিক)', 'Medical notes (optional)')}<textarea className={field} placeholder={t('স্বাস্থ্য-সংক্রান্ত তথ্য (ঐচ্ছিক)', 'Medical notes (optional)')} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <button disabled={busy} className={`${primaryButtonClass} px-4 self-start`} onClick={save}>{t('আমার নিরাপত্তা তথ্য সংরক্ষণ করুন', 'Save my private safety details')}</button>
    {data?.can_manage && data.members.length > 0 && <div className="text-sm"><strong>{t('সদস্যদের জরুরি তথ্য', 'Members\' emergency details')}</strong><ul className="list-disc pl-5">{data.members.map((member) => <li key={member.member_id}>{member.name}: {member.has_contact ? t('দেওয়া আছে', 'given') : t('দেওয়া হয়নি', 'missing')}</li>)}</ul></div>}
    {data && <MeetingPoints tourId={tour.public_id} view={data} show={show} />}
    {data?.checkins.map((item) => <div key={item.id} className="rounded-xl bg-surface-container p-3"><strong>{item.message}</strong><p>{t(`${formatNumber(item.total, language)} জনের মধ্যে ${formatNumber(item.answered, language)} জন জানিয়েছেন`, `${item.answered}/${item.total} checked in`)}</p>{item.not_answered.length > 0 && <p className="text-sm text-red-700 dark:text-error-alert">{t('উত্তর দেননি: ', 'Not answered: ')}{item.not_answered.join(', ')}</p>}{!item.you_answered && <button disabled={busy} className={`${primaryButtonClass} px-4 mt-2`} onClick={() => void act(() => answerCheckin(tour.public_id, item.id), t('আপনি নিরাপদ বলে জানানো হয়েছে।', 'Marked as safe.'))}>{t('আমি নিরাপদ', 'I am safe')}</button>}</div>)}
    {data?.can_manage && <button disabled={busy} className="self-start underline" onClick={() => void act(() => requestCheckin(tour.public_id, t('সবাই ঠিক আছেন?', 'Everyone OK?')), t('চেক-ইন অনুরোধ পাঠানো হয়েছে।', 'Check-in request sent.'))}>{t('সবার খোঁজ নিন (চেক-ইন)', 'Request check-in')}</button>}
    {!sosArmed
      ? <button disabled={busy} className="rounded-xl bg-error-alert dark:bg-[oklch(0.577_0.245_27.325)] text-white p-4 text-lg font-bold" onClick={() => setSosArmed(true)}>{t('SOS — ট্যুরের সবাই ও নিরাপত্তা দলকে জানান', 'SOS — alert tour and safety staff')}</button>
      : <div className="rounded-xl border-2 border-error-alert p-3 flex flex-col gap-2"><strong>{t('SOS পাঠাবেন? তাৎক্ষণিক বিপদে ৯৯৯-এ কল করুন।', 'Send an SOS? For immediate danger, also call 999.')}</strong><div className="flex gap-3"><button disabled={busy} className="rounded-xl bg-error-alert dark:bg-[oklch(0.577_0.245_27.325)] text-white px-4 py-2 font-bold" onClick={() => { setSosArmed(false); void act(() => raiseSos(tour.public_id, t('সদস্য SOS পাঠিয়েছেন', 'Member raised SOS')), t('SOS পাঠানো হয়েছে। আয়োজক ও নিরাপত্তা কর্মীদের জানানো হয়েছে।', 'SOS sent. Organisers and safety staff have been alerted.')); }}>{t('হ্যাঁ, SOS পাঠান', 'Yes, send SOS')}</button><button className="underline" onClick={() => setSosArmed(false)}>{t('বাতিল', 'Cancel')}</button></div></div>}
  </section>;
}

export const TourPreferencesPage: React.FC = () => <AccessBoundary><Preferences /></AccessBoundary>;
/** Your block list, with Unblock (FE-11). Who you blocked is never shown to them. */
function BlockedPeople() {
  const { t } = useLanguage();
  const action = useTourAction();
  const [items, setItems] = useState<BlockedPerson[] | null>(null); const [error, setError] = useState('');
  const load = useCallback(() => getBlocks().then((result) => { setItems(result.items); setError(''); }).catch((reason) => setError(accountErrorMessage(reason, t))), [t]);
  useEffect(() => { void load(); }, [load]);
  return <section aria-labelledby="blocked-h" className={`${panel} mt-6`}>
    <h2 id="blocked-h" className="text-xl font-bold">{t('ব্লক করা মানুষ', 'Blocked people')}</h2>
    <p className="text-sm">{t('ব্লক করলে আপনারা সঙ্গী খোঁজায় একে অপরকে দেখবেন না, আর একই ট্যুরে যোগ দিতে পারবেন না। তাঁকে কিছু জানানো হয় না।', "When you block someone, you don't see each other in people search and can't join the same tour. They are not told.")}</p>
    {error && <Notice tone="error">{error}</Notice>}
    {items === null && !error && <LoadingState />}
    {items?.length === 0 && <p className="text-sm">{t('আপনি কাউকে ব্লক করেননি।', "You haven't blocked anyone.")}</p>}
    {!!items?.length && <ul className="flex flex-col gap-2">{items.map((person) => <li key={person.user_id} className="flex flex-col gap-1"><div className="flex items-center justify-between gap-3"><span className="font-semibold">{person.first_name}</span><button type="button" className="underline min-h-11 px-2" disabled={action.busy(`unblock-${person.user_id}`)} onClick={() => void action.run(`unblock-${person.user_id}`, () => unblockPerson(person.user_id), load)}>{t('আনব্লক করুন', 'Unblock')}</button></div>{action.message(`unblock-${person.user_id}`)}</li>)}</ul>}
  </section>;
}

function Preferences() {
  const { t } = useLanguage();
  const [form, setForm] = useState({ budget_min_bdt: '', budget_max_bdt: '', style: '', pace: '', languages: ['BN'], flexible_dates: true, discoverable: false, audience: 'ALL' }); const action = useTourAction();
  const [saved, setSaved] = useState<TravelPreferencesInput>({});
  useEffect(() => { void getTravelPreferences().then((data) => { setSaved(preferencesInput(data)); setForm((old) => ({ ...old, style: data.style ?? '', pace: data.pace ?? '', languages: data.languages ?? [], flexible_dates: data.flexible_dates, discoverable: data.discoverable, audience: data.audience, budget_min_bdt: String(data.budget_min_bdt || ''), budget_max_bdt: String(data.budget_max_bdt || '') })); }); }, []);
  return <div className="max-w-2xl pb-12"><h1 className="text-3xl font-bold mb-4">{t('ভ্রমণের পছন্দ', 'Travel preferences')}</h1><form className={panel} onSubmit={(event) => { event.preventDefault(); const body: TravelPreferencesInput = { ...preferencesInput(saved), style: form.style || null, pace: form.pace || null, languages: form.languages, flexible_dates: form.flexible_dates, budget_min_bdt: form.budget_min_bdt ? Number(form.budget_min_bdt) : null, budget_max_bdt: form.budget_max_bdt ? Number(form.budget_max_bdt) : null }; void action.run('prefs', async () => { await saveTravelPreferences(body); await saveDiscovery(form.discoverable, form.audience); }, undefined, t('পছন্দ সংরক্ষিত হয়েছে।', 'Preferences saved.')); }}><div className="grid sm:grid-cols-2 gap-3"><label className="flex flex-col gap-1 text-sm font-semibold">{t('দৈনিক সর্বনিম্ন খরচ (টাকা)', 'Minimum daily budget (BDT)')}<input className={field} type="number" placeholder={t('দৈনিক সর্বনিম্ন (টাকা)', 'Minimum daily BDT')} value={form.budget_min_bdt} onChange={(e) => setForm({ ...form, budget_min_bdt: e.target.value })} /></label><label className="flex flex-col gap-1 text-sm font-semibold">{t('দৈনিক সর্বোচ্চ খরচ (টাকা)', 'Maximum daily budget (BDT)')}<input className={field} type="number" placeholder={t('দৈনিক সর্বোচ্চ (টাকা)', 'Maximum daily BDT')} value={form.budget_max_bdt} onChange={(e) => setForm({ ...form, budget_max_bdt: e.target.value })} /></label><label className="flex flex-col gap-1 text-sm font-semibold">{t('ভ্রমণের মান', 'Comfort')}<select className={field} value={form.style} onChange={(e) => setForm({ ...form, style: e.target.value })}><option value="">{t('যেকোনো মান', 'Any comfort')}</option>{Object.keys(STYLE).map((code) => <option key={code} value={code}>{label(STYLE, code, t)}</option>)}</select></label><label className="flex flex-col gap-1 text-sm font-semibold">{t('ভ্রমণের গতি', 'Pace')}<select className={field} value={form.pace} onChange={(e) => setForm({ ...form, pace: e.target.value })}><option value="">{t('যেকোনো গতি', 'Any pace')}</option>{Object.keys(PACE).map((code) => <option key={code} value={code}>{label(PACE, code, t)}</option>)}</select></label></div><label className="flex gap-2"><input type="checkbox" checked={form.discoverable} onChange={(e) => setForm({ ...form, discoverable: e.target.checked })} />{t('যাচাইকৃত সদস্যরা আমার সংক্ষিপ্ত প্রোফাইল খুঁজে পেতে পারবেন', 'Let verified members find my coarse profile')}</label><label className="flex flex-col gap-1 text-sm font-semibold">{t('কারা আমাকে খুঁজে পাবেন', 'Who can find me')}<select className={field} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}><option value="ALL">{t('সব যোগ্য সদস্য', 'All eligible members')}</option><option value="WOMEN">{label(POLICY, 'WOMEN', t)}</option><option value="MEN">{label(POLICY, 'MEN', t)}</option></select></label>{action.message('prefs')}<button className={`${primaryButtonClass} px-5 self-start`} disabled={action.busy('prefs')}>{t('পছন্দ সংরক্ষণ করুন', 'Save preferences')}</button></form><BlockedPeople /></div>;
}

export const FindPeoplePage: React.FC = () => {
  const { t, language } = useLanguage();
  const [items, setItems] = useState<Awaited<ReturnType<typeof findPeople>>['items']>([]); const [tourId, setTourId] = useState('');
  const run = () => findPeople({ tour_id: tourId }).then((result) => setItems(result.items));
  const action = useTourAction();
  const [note, setNote] = useState('');
  useEffect(() => { void run(); }, []);
  return <AccessBoundary><div className="pb-12"><h1 className="text-3xl font-bold">{t('সঙ্গী খুঁজুন', 'Find people')}</h1><p className="mb-4">{t('শুধু যাচাইকৃত এবং রাজি হওয়া সদস্যরা এখানে আসেন। সঠিক বয়স, তারিখ ও যোগাযোগের তথ্য কখনো দেখানো হয় না।', 'Only verified members who opted in appear here. Exact age, dates and contact details are never shown.')}</p><div className="flex gap-2 mb-5"><label className="flex flex-col gap-1 text-sm font-semibold">{t('যে ট্যুরে আমন্ত্রণ জানাবেন', 'Tour to invite to')}<input className={field} placeholder={t('আপনার ট্যুরের আইডি (ঐচ্ছিক)', 'Your tour public ID (optional)')} value={tourId} onChange={(e) => setTourId(e.target.value)} /></label><button className={`${primaryButtonClass} px-5`} onClick={() => void run()}>{t('খুঁজুন', 'Search')}</button></div>{note && <Notice tone="success">{note}</Notice>}<div className="grid md:grid-cols-2 gap-4">{items.map((person) => <article className={panel} key={person.user_id}><strong>{person.first_name} ✓ · {localDigits(person.age_band, language)}</strong><p>{person.division ? label(DIVISION, person.division, t) : ''} · {person.style ? label(STYLE, person.style, t) : t('যেকোনো মান', 'Any style')} · {person.pace ? label(PACE, person.pace, t) : t('যেকোনো গতি', 'Any pace')}</p><p>{person.destinations.join(' · ')}</p>{tourId && <button className={`${primaryButtonClass} px-4 self-start`} disabled={action.busy(`invite-${person.user_id}`)} onClick={() => void action.run(`invite-${person.user_id}`, () => invitePerson(tourId, person.user_id), undefined, t('আমন্ত্রণ পাঠানো হয়েছে।', 'Invitation sent.'))}>{t('আমন্ত্রণ জানান', 'Invite')}</button>}{action.message(`invite-${person.user_id}`)}<button type="button" className="underline min-h-11 px-2 self-start text-sm" disabled={action.busy(`block-${person.user_id}`)} onClick={() => void action.run(`block-${person.user_id}`, () => blockPerson(person.user_id), () => { setItems((list) => list.filter((item) => item.user_id !== person.user_id)); setNote(t(`${person.first_name}-কে ব্লক করা হয়েছে। ভ্রমণের পছন্দ পাতা থেকে আনব্লক করা যায়।`, `${person.first_name} is blocked. You can unblock them on the Travel preferences page.`)); })}>{t(`${person.first_name}-কে ব্লক করুন`, `Block ${person.first_name}`)}</button>{action.message(`block-${person.user_id}`)}</article>)}</div></div></AccessBoundary>;
};

/**
 * Join requests on their own page (FE-09), so a notification link lands on them: what you sent, with Withdraw and the
 * organisers' reason once declined, and what waits for you as an organiser. `?tab=review` opens the second tab.
 */
function TourRequests() {
  const { t, language } = useLanguage();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'review' ? 'review' : 'sent';
  const [data, setData] = useState<TourDashboard | null>(null); const [error, setError] = useState('');
  const load = useCallback(() => getTourDashboard().then((value) => { setData(value); setError(''); }).catch((reason) => setError(accountErrorMessage(reason, t))), [t]);
  useEffect(() => { void load(); }, [load]);
  const action = useTourAction();
  const sent = data?.requests.sent ?? []; const review = data?.requests.to_review ?? [];
  const tabs: ['sent' | 'review', string][] = [['sent', t(`আমার পাঠানো (${formatNumber(sent.length, language)})`, `Sent (${sent.length})`)], ['review', t(`আমার দেখার (${formatNumber(review.length, language)})`, `To review (${review.length})`)]];
  return <div className="flex flex-col gap-5 pb-12 max-w-3xl">
    <h1 className="text-3xl font-bold">{t('যোগ দেওয়ার অনুরোধ', 'Join requests')}</h1>
    <div role="tablist" aria-label={t('অনুরোধ', 'Requests')} className="flex gap-2">{tabs.map(([id, text]) => <button key={id} role="tab" aria-selected={tab === id} className={`min-h-11 px-4 rounded-full text-sm font-bold ${tab === id ? 'bg-primary text-primary-foreground' : 'bg-muted'}`} onClick={() => setParams(id === 'review' ? { tab: 'review' } : {}, { replace: true })}>{text}</button>)}</div>
    {error && <ErrorState error={error} onRetry={() => void load()} />}
    {!data && !error && <LoadingState />}
    {data && tab === 'sent' && (sent.length ? <ul className="flex flex-col gap-3">{sent.map((request) => <li key={request.id} className={`${panel} flex flex-col gap-1`}>
      <Link to={`/tours/${request.public_id}`} className="font-bold underline underline-offset-2">{request.title}</Link>
      <p className="text-sm">{label(REQUEST_STATE, request.state, t)} · {t('পাঠানো', 'Sent')} {formatDateTime(request.created_at, language)}</p>
      {request.decline_reason && <p className="text-sm">{t('আয়োজকদের কারণ', "The organisers' reason")}: {t(request.decline_reason.bn, request.decline_reason.en)}</p>}
      {request.state === 'PENDING' && <button type="button" className="underline min-h-11 self-start" disabled={action.busy(`withdraw-${request.id}`)} onClick={() => void action.run(`withdraw-${request.id}`, () => withdrawJoinRequest(request.id), load)}>{t('অনুরোধ ফিরিয়ে নিন', 'Withdraw request')}</button>}
      {action.message(`withdraw-${request.id}`)}
    </li>)}</ul> : <p>{t('আপনি এখনো কোনো ট্যুরে যোগ দেওয়ার অনুরোধ পাঠাননি।', "You haven't asked to join any tour yet.")} <Link to="/tours/find" className="underline font-semibold">{t('ট্যুর খুঁজুন', 'Find tours')}</Link></p>)}
    {data && tab === 'review' && (review.length ? <ul className="flex flex-col gap-3">{review.map((request) => <li key={request.id}><RequestCard request={request} tour={<Link to={`/tours/${request.public_id}/tourmates`} className="font-semibold underline underline-offset-2">{request.title}</Link>}>
      <button className={`${primaryButtonClass} px-4`} disabled={!request.can_be_approved || action.busy(`req-${request.id}`)} onClick={() => void action.run(`req-${request.id}`, () => approveJoinRequest(request.public_id!, request.id), load)}>{t('গ্রহণ করুন', 'Approve')}</button><DeclineRequest tourId={request.public_id!} requestId={request.id} after={load} />
      {action.message(`req-${request.id}`)}
    </RequestCard></li>)}</ul> : <p>{t('আপনার কোনো ট্যুরে দেখার মতো অনুরোধ নেই।', 'No requests are waiting on your tours.')}</p>)}
  </div>;
}

/** Invitations on their own page (FE-09): accept, decline, or decline and stop that person inviting you (an opt-out per inviter). */
function TourInvitations() {
  const { t, language } = useLanguage();
  const [items, setItems] = useState<TourInvitation[] | null>(null); const [error, setError] = useState('');
  const load = useCallback(() => getMyInvitations().then((value) => { setItems(value.items); setError(''); }).catch((reason) => setError(accountErrorMessage(reason, t))), [t]);
  useEffect(() => { void load(); }, [load]);
  const action = useTourAction();
  const navigate = useNavigate();
  return <div className="flex flex-col gap-5 pb-12 max-w-3xl">
    <h1 className="text-3xl font-bold">{t('ট্যুরের আমন্ত্রণ', 'Tour invitations')}</h1>
    {error && <ErrorState error={error} onRetry={() => void load()} />}
    {items === null && !error && <LoadingState />}
    {items?.length === 0 && <p>{t('এখন কোনো আমন্ত্রণ নেই।', 'No invitations right now.')}</p>}
    {!!items?.length && <ul className="flex flex-col gap-4">{items.map((invitation) => <li key={invitation.id} className="flex flex-col gap-2">
      <p className="font-semibold">{t(`${invitation.from} আপনাকে আমন্ত্রণ জানিয়েছেন · ${formatDateTime(invitation.expires_at, language)} পর্যন্ত`, `${invitation.from} invited you · until ${formatDateTime(invitation.expires_at, language)}`)}</p>
      <TourCardView tour={invitation.tour} />
      <div className="flex flex-wrap gap-3">
        <button className={`${primaryButtonClass} px-4`} disabled={action.busy(`inv-${invitation.id}`)} onClick={() => void action.run(`inv-${invitation.id}`, () => acceptInvitation(invitation.id), () => navigate(`/tours/${invitation.tour.public_id}`))}>{t('গ্রহণ করুন', 'Accept')}</button>
        <button className="underline min-h-11 px-2" disabled={action.busy(`inv-${invitation.id}`)} onClick={() => void action.run(`inv-${invitation.id}`, () => declineInvitation(invitation.id), load)}>{t('ফিরিয়ে দিন', 'Decline')}</button>
        <button className="underline min-h-11 px-2" disabled={action.busy(`inv-${invitation.id}`)} onClick={() => void action.run(`inv-${invitation.id}`, () => declineInvitation(invitation.id, true), load)}>{t(`ফিরিয়ে দিন, ${invitation.from} যেন আর আমন্ত্রণ না পাঠান`, `Decline, and stop ${invitation.from} inviting me`)}</button>
      </div>
      {action.message(`inv-${invitation.id}`)}
    </li>)}</ul>}
  </div>;
}

export const TourRequestsPage: React.FC = () => <AccessBoundary><TourRequests /></AccessBoundary>;
export const TourInvitationsPage: React.FC = () => <AccessBoundary><TourInvitations /></AccessBoundary>;
