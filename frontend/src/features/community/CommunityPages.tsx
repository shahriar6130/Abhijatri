/**
 * Community pages (Community-Frontend 3.2 to 3.10): the list, creating a private community, invitations and join
 * requests, the share-link join page, blocked people, one community's feed and my posts there.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowUp, BadgeCheck, Inbox, Lock, Plus, RefreshCw, Shield, Settings } from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  acceptInvitation,
  createCommunity,
  declineInvitation,
  getCommunity,
  joinCommunity,
  leaveCommunity,
  listBlocks,
  listCommunities,
  listMyInvitations,
  listMyJoinRequests,
  listMyPosts,
  listPosts,
  previewShareLink,
  requestToJoin,
  unblockPerson,
  withdrawJoinRequest,
  type BlockedPerson,
  type CommunityDetail,
  type CommunityKind,
  type Invitation,
  type MyJoinRequest,
  type Post,
  type PostKind,
  type Reply,
  type SharePreview,
} from '../../api/community';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { useDestinationCatalog } from '../../hooks/useDestinationCatalog';
import { useIdempotencyKeys } from '../../hooks/useIdempotencyKeys';
import { formatNumber, formatTimestamp, pick } from '../../utils/format';
import { LIMITS, lengthProblem, textLength } from './composer';
import {
  chip,
  CommunityCard,
  CommunityGate,
  communityName,
  field,
  KindBadge,
  MembershipChip,
  NotFoundPanel,
  OfflineNotice,
  panel,
  PostCard,
  PostDecision,
  ShowMore,
  Skeleton,
  smallButton,
  VerifiedNotice,
} from './components';
import { ConfirmDialog } from './dialogs';
import { WAITING_PAGE, cacheDrop, cacheGet, cachePut, mergeById, newAtTop, parseShareFragment, removeAuthor, removeById, replaceById, waitingMine, type NewAtTop } from './logic';
import { communityError, fieldProblem, POST_KIND_LABEL, STATUS_LABEL } from './text';
import { scrollBackTo, useCursorList } from './useCursorList';
import { usePageTitle } from '../../utils/pageTitle';
import { useItemMenu } from './useItemMenu';

const isNotFound = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND');

const Live: React.FC<{ text: string }> = ({ text }) => <p className="sr-only" aria-live="polite">{text}</p>;

/* ====================================================================== list (3.2) */

export const CommunityListPage: React.FC = () => <CommunityGate><CommunityList /></CommunityGate>;

const KINDS: (CommunityKind | '')[] = ['', 'DESTINATION', 'TOPIC', 'PRIVATE'];

const CommunityList: React.FC = () => {
  const { t, language } = useLanguage();
  const { session } = useSession();
  const [params, setParams] = useSearchParams();
  const mine = params.get('tab') === 'mine';
  const kind = (params.get('kind') ?? '') as CommunityKind | '';
  const q = params.get('q') ?? '';
  const [typed, setTyped] = useState(q);
  const verified = session.kind === 'member' && session.verifiedMember;
  useEffect(() => {
    const wait = setTimeout(() => {
      const next = typed.trim();
      if (next === q || (next.length > 0 && next.length < 2)) return;
      setParams((p) => { const copy = new URLSearchParams(p); if (next) copy.set('q', next); else copy.delete('q'); return copy; }, { replace: true });
    }, 300);
    return () => clearTimeout(wait);
  }, [typed, q, setParams]);
  const list = useCursorList(`list:${mine}:${kind}:${q}`, (after, signal) => listCommunities({ mine, kind: mine ? null : kind || null, q: mine ? undefined : q || undefined, after, limit: 20 }, signal));
  const [invites, setInvites] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    listMyInvitations(null, controller.signal).then((page) => setInvites(page.items.filter((i) => i.status === 'PENDING').length)).catch(() => undefined);
    return () => controller.abort();
  }, []);
  const set = (key: string, value: string | null) => setParams((p) => { const copy = new URLSearchParams(p); if (value) copy.set(key, value); else copy.delete(key); return copy; });
  const filtered = Boolean(kind || q) && !mine;
  return (
    <div className="flex flex-col gap-4 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('কমিউনিটি', 'Community')}</h1>
        <div className="flex flex-wrap gap-2">
          <Link to="/communities/invitations" className={smallButton}><Inbox aria-hidden="true" className="size-4" />{t('আমন্ত্রণ', 'Invitations')}{invites > 0 && <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">{formatNumber(invites, language)}</span>}</Link>
          <Link to="/communities/blocked" className={smallButton}>{t('ব্লক করা', 'Blocked')}</Link>
          {verified && <Link to="/communities/new" className={`${primaryButtonClass} px-4 inline-flex items-center gap-2`}><Plus aria-hidden="true" className="size-5" />{t('প্রাইভেট কমিউনিটি খুলুন', 'Create private community')}</Link>}
        </div>
      </div>
      <p>{t('গন্তব্যে এখন কী অবস্থা, জানুন ও জানান। সময়ের ক্রমে, কোনো র‍্যাংকিং নেই।', 'Find out and tell others what it is like there now. Newest first, no ranking.')}</p>
      {!verified && <VerifiedNotice />}
      <OfflineNotice />
      <div role="tablist" className="flex gap-2">
        <button type="button" role="tab" aria-selected={!mine} className={chip(!mine)} onClick={() => set('tab', null)}>{t('সব', 'All')}</button>
        <button type="button" role="tab" aria-selected={mine} className={chip(mine)} onClick={() => set('tab', 'mine')}>{t('আমার কমিউনিটি', 'My communities')}</button>
      </div>
      {!mine && (
        <div className="flex flex-col gap-2">
          <div role="radiogroup" aria-label={t('ধরন', 'Kind')} className="flex gap-2 overflow-x-auto pb-1">
            {KINDS.map((k) => (
              <button key={k || 'all'} type="button" role="radio" aria-checked={kind === k} className={chip(kind === k)} onClick={() => set('kind', k || null)}>
                {k === '' ? t('সব', 'All') : k === 'DESTINATION' ? t('গন্তব্য', 'Destinations') : k === 'TOPIC' ? t('বিষয়', 'Topics') : t('প্রাইভেট', 'Private')}
              </button>
            ))}
          </div>
          <input className={field} type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('নাম দিয়ে খুঁজুন', 'Search by name')} aria-label={t('খুঁজুন', 'Search')} />
        </div>
      )}
      {list.loading && list.items.length === 0 && <Skeleton count={6} height="h-28" />}
      {list.error !== null && !list.loading && <ErrorState error={list.error} onRetry={list.reload} />}
      {!list.loading && !list.error && list.items.length === 0 && (
        filtered ? (
          <EmptyState variant="no-results" title={t('কিছু মেলেনি', 'Nothing matches')} action={<button type="button" className="underline" onClick={() => { setTyped(''); setParams(new URLSearchParams()); }}>{t('ফিল্টার মুছুন', 'Clear filters')}</button>} />
        ) : mine ? (
          <EmptyState title={t('আপনি কোনো কমিউনিটিতে যোগ দেননি', "You haven't joined a community")} action={<button type="button" className="underline" onClick={() => set('tab', null)}>{t('কমিউনিটি দেখুন', 'Browse communities')}</button>} />
        ) : (
          <EmptyState title={t('এখনো কোনো কমিউনিটি নেই', 'No communities yet')} />
        )
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {list.items.map((c) => <li key={c.id}><CommunityCard community={c} /></li>)}
      </ul>
      <ShowMore visible={list.nextCursor !== null} busy={list.loadingMore} error={list.moreError} onMore={list.loadMore} shown={list.items.length} />
    </div>
  );
};

/* ====================================================================== create (3.6) */

export const CreateCommunityPage: React.FC = () => <CommunityGate><CreateCommunity /></CommunityGate>;

const CreateCommunity: React.FC = () => {
  const { t, language } = useLanguage();
  const { session } = useSession();
  const navigate = useNavigate();
  const keys = useIdempotencyKeys();
  const catalog = useDestinationCatalog();
  const [form, setForm] = useState({ name_bn: '', name_en: '', description_bn: '', description_en: '', destination_id: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (session.kind === 'member' && !session.verifiedMember) return <div className="max-w-xl"><VerifiedNotice /></div>;
  const check = () => {
    const found: Record<string, string> = {};
    if (!form.name_bn.trim() && !form.name_en.trim()) found.name_en = t('অন্তত একটি নাম দিন।', 'Give at least one name.');
    for (const [key, limits] of [['name_bn', LIMITS.name], ['name_en', LIMITS.name], ['description_bn', LIMITS.description], ['description_en', LIMITS.description]] as const) {
      const problem = lengthProblem(form[key], limits, false);
      if (problem) found[key] = fieldProblem(t, problem);
    }
    return found;
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const found = check();
    setErrors(found);
    if (Object.keys(found).length) return;
    const body = {
      name_bn: form.name_bn.trim() || null, name_en: form.name_en.trim() || null,
      description_bn: form.description_bn.trim() || null, description_en: form.description_en.trim() || null,
      destination_id: form.destination_id || null,
    };
    setBusy(true);
    setError(null);
    try {
      const made = await createCommunity(body, keys.keyFor(body));
      cacheDrop('list:');
      navigate(`/communities/${made.slug}/manage`, { state: { created: true } });
    } catch (problem) {
      setError(communityError(t, problem));
      if (problem instanceof ApiError) setErrors(Object.fromEntries(problem.fieldErrors.map((f) => [f.field, fieldProblem(t, f.code)])));
    } finally {
      setBusy(false);
    }
  };
  const input = (key: keyof typeof form, label: string, max: number, area = false) => (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">{label}</span>
      {area ? (
        <textarea className={field} rows={3} value={form[key]} aria-invalid={Boolean(errors[key])} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      ) : (
        <input className={field} value={form[key]} aria-invalid={Boolean(errors[key])} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      )}
      <span className="text-xs text-muted-foreground">{textLength(form[key])}/{max}</span>
      {errors[key] && <span className="text-sm text-error-alert">{errors[key]}</span>}
    </label>
  );
  return (
    <form className="max-w-xl flex flex-col gap-4 pb-12" onSubmit={(e) => void submit(e)} noValidate>
      <Link to="/communities" className="underline self-start">{t('কমিউনিটি', 'Community')}</Link>
      <h1 className="text-3xl font-bold">{t('প্রাইভেট কমিউনিটি খুলুন', 'Create a private community')}</h1>
      <p>{t('শুধু সদস্যরা দেখতে পাবেন। আপনি লিংক বা আমন্ত্রণ দিয়ে লোক আনবেন, আর যোগ দেওয়ার অনুরোধ আপনি বা মডারেটর অনুমোদন করবেন।', 'Only members can see it. You bring people in by link or invitation, and you or a moderator approve each request.')}</p>
      <div className={panel}>
        {input('name_bn', t('বাংলা নাম', 'Bangla name'), LIMITS.name[1])}
        {input('name_en', t('ইংরেজি নাম', 'English name'), LIMITS.name[1])}
        {input('description_bn', t('বাংলা বিবরণ (ঐচ্ছিক)', 'Bangla description (optional)'), LIMITS.description[1], true)}
        {input('description_en', t('ইংরেজি বিবরণ (ঐচ্ছিক)', 'English description (optional)'), LIMITS.description[1], true)}
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t('গন্তব্য (ঐচ্ছিক)', 'Destination (optional)')}</span>
          <select className={field} value={form.destination_id} onChange={(e) => setForm({ ...form, destination_id: e.target.value })}>
            <option value="">{t('কোনোটি নয়', 'None')}</option>
            {catalog.data?.items.map((d) => <option key={d.id} value={d.id}>{pick(language, d.name_bn, d.name_en)}</option>)}
          </select>
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <button type="submit" disabled={busy} className={`${primaryButtonClass} px-5 self-start`}>{busy ? t('খোলা হচ্ছে…', 'Creating…') : t('খুলুন', 'Create')}</button>
      </div>
    </form>
  );
};

/* ====================================================================== invitations and my requests (3.7) */

export const CommunityInvitationsPage: React.FC = () => <CommunityGate><Invitations /></CommunityGate>;

const Invitations: React.FC = () => {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const keys = useIdempotencyKeys();
  const invitations = useCursorList('my-invitations', (after, signal) => listMyInvitations(after, signal));
  const [requests, setRequests] = useState<MyJoinRequest[] | null>(null);
  const [requestsError, setRequestsError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const loadRequests = useCallback(() => {
    setRequestsError(null);
    listMyJoinRequests().then((r) => setRequests(r.items)).catch(setRequestsError);
  }, []);
  useEffect(loadRequests, [loadRequests]);
  const answer = async (invitation: Invitation, accept: boolean) => {
    setBusy(invitation.id);
    setProblems((p) => ({ ...p, [invitation.id]: '' }));
    try {
      if (accept) {
        const community = await acceptInvitation(invitation.id, keys.keyFor(['accept', invitation.id]));
        cacheDrop('list:');
        navigate(`/communities/${community.slug}`);
      } else {
        const updated = await declineInvitation(invitation.id, keys.keyFor(['decline', invitation.id]));
        invitations.update((items) => replaceById(items, updated));
      }
    } catch (problem) {
      setProblems((p) => ({ ...p, [invitation.id]: communityError(t, problem) }));
    } finally {
      setBusy(null);
    }
  };
  const withdraw = async (request: MyJoinRequest) => {
    setBusy(request.id);
    try {
      const updated = await withdrawJoinRequest(request.id, keys.keyFor(['withdraw', request.id]));
      setRequests((items) => items?.map((r) => (r.id === request.id ? { ...r, status: updated.status } : r)) ?? null);
    } catch (problem) {
      setProblems((p) => ({ ...p, [request.id]: communityError(t, problem) }));
    } finally {
      setBusy(null);
    }
  };
  const statusWord: Record<string, [string, string]> = {
    PENDING: ['অপেক্ষায়', 'Waiting'], ACCEPTED: ['গৃহীত', 'Accepted'], DECLINED: ['ফিরিয়ে দেওয়া', 'Declined'], REVOKED: ['ফিরিয়ে নেওয়া', 'Revoked'],
    EXPIRED: ['মেয়াদ শেষ', 'Expired'], APPROVED: ['অনুমোদিত', 'Approved'], REJECTED: ['প্রত্যাখ্যাত', 'Rejected'], WITHDRAWN: ['প্রত্যাহার', 'Withdrawn'],
  };
  const word = (s: string) => t(statusWord[s]?.[0] ?? s, statusWord[s]?.[1] ?? s);
  return (
    <div className="max-w-3xl flex flex-col gap-4 pb-12">
      <Link to="/communities" className="underline self-start">{t('কমিউনিটি', 'Community')}</Link>
      <h1 className="text-3xl font-bold">{t('আমন্ত্রণ ও অনুরোধ', 'Invitations and requests')}</h1>
      <section className="flex flex-col gap-3" aria-labelledby="inv-h">
        <h2 id="inv-h" className="text-xl font-bold">{t('আমন্ত্রণ', 'Invitations')}</h2>
        {invitations.loading && <Skeleton count={2} />}
        {invitations.error !== null && <ErrorState error={invitations.error} onRetry={invitations.reload} />}
        {!invitations.loading && !invitations.error && invitations.items.length === 0 && <EmptyState title={t('এখন কোনো আমন্ত্রণ নেই', 'No invitations right now')} />}
        <ul className="flex flex-col gap-3">
          {invitations.items.map((inv) => (
            <li key={inv.id} className={panel}>
              <strong>{communityName(language, inv.community)}</strong>
              {(inv.community.description_bn || inv.community.description_en) && <p className="text-sm">{pick(language, inv.community.description_bn, inv.community.description_en)}</p>}
              <p className="text-sm text-muted-foreground">{t(`আমন্ত্রণ জানিয়েছেন ${inv.invited_by}`, `Invited by ${inv.invited_by}`)} · {inv.status === 'PENDING' ? t(`মেয়াদ ${formatTimestamp(inv.expires_at, language)} পর্যন্ত`, `Expires ${formatTimestamp(inv.expires_at, language)}`) : word(inv.status)}</p>
              {problems[inv.id] && <Notice tone="error">{problems[inv.id]}</Notice>}
              {inv.status === 'PENDING' && (
                <div className="flex gap-2">
                  <button type="button" disabled={busy === inv.id} className={`${primaryButtonClass} px-4`} onClick={() => void answer(inv, true)}>{t('গ্রহণ', 'Accept')}</button>
                  <button type="button" disabled={busy === inv.id} className={smallButton} onClick={() => void answer(inv, false)}>{t('ফিরিয়ে দিন', 'Decline')}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <ShowMore visible={invitations.nextCursor !== null} busy={invitations.loadingMore} error={invitations.moreError} onMore={invitations.loadMore} shown={invitations.items.length} />
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="req-h">
        <h2 id="req-h" className="text-xl font-bold">{t('আমার যোগ দেওয়ার অনুরোধ', 'My join requests')}</h2>
        {requests === null && !requestsError && <Skeleton count={1} />}
        {requestsError !== null && <ErrorState error={requestsError} onRetry={loadRequests} />}
        {requests?.length === 0 && <p className="text-muted-foreground">{t('কোনো অনুরোধ নেই।', 'No requests.')}</p>}
        <ul className="flex flex-col gap-3">
          {requests?.map((r) => (
            <li key={r.id} className={panel}>
              <span className="flex flex-wrap items-center gap-2">
                {r.community && r.status === 'APPROVED' ? <Link to={`/communities/${r.community.slug}`} className="font-semibold underline">{communityName(language, r.community)}</Link> : <strong>{r.community ? communityName(language, r.community) : t('প্রাইভেট কমিউনিটি', 'A private community')}</strong>}
                <span className="rounded-full border px-2 py-0.5 text-xs">{word(r.status)}</span>
              </span>
              <span className="text-sm text-muted-foreground">{formatTimestamp(r.created_at, language)}</span>
              {problems[r.id] && <Notice tone="error">{problems[r.id]}</Notice>}
              {r.status === 'PENDING' && <button type="button" disabled={busy === r.id} className={`${smallButton} self-start`} onClick={() => void withdraw(r)}>{t('প্রত্যাহার', 'Withdraw')}</button>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

/* ====================================================================== share-link join (3.8) */

const HANDOFF = 'abhijatri:community-join';

/** What a working share link opens (#210): only what the server gives to someone who is not a member yet. */
export const SharePreviewCard: React.FC<{ preview: SharePreview }> = ({ preview }) => {
  const { t, language } = useLanguage();
  const name = communityName(language, preview);
  const other = language === 'bn' ? preview.name_en : preview.name_bn;
  const about = pick(language, preview.description_bn, preview.description_en);
  return (
    <section aria-label={t('কমিউনিটির পরিচয়', 'About the community')} className="rounded-xl border p-4 flex flex-col gap-2">
      <h2 className="text-xl font-bold break-words">{name}</h2>
      {other && other !== name && <p lang={language === 'bn' ? 'en' : 'bn'} className="text-sm text-muted-foreground break-words">{other}</p>}
      {about && <p className="break-words whitespace-pre-line">{about}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {preview.destination && <><dt className="font-semibold">{t('গন্তব্য', 'Destination')}</dt><dd>{pick(language, preview.destination.name_bn, preview.destination.name_en)}</dd></>}
        <dt className="font-semibold">{t('সদস্য', 'Members')}</dt><dd>{formatNumber(preview.member_count, language)}</dd>
        <dt className="font-semibold">{t('মালিক', 'Owner')}</dt>
        <dd className="flex flex-wrap items-center gap-x-2">{preview.owner.display_name}{preview.owner.verified_member && <span className="inline-flex items-center gap-1"><BadgeCheck aria-hidden="true" className="size-4 text-primary" />{t('ভেরিফায়েড মেম্বার', 'Verified Member')}</span>}</dd>
      </dl>
    </section>
  );
};

/**
 * `/communities/join#<slug>.<token>`. The token arrives in the fragment, which browsers never send to a server; the
 * page removes it from the address bar at once. Across a sign-in it waits in sessionStorage under one key and is
 * deleted on read (CF 3.8).
 */
export const JoinCommunityPage: React.FC = () => {
  const { t } = useLanguage();
  const { session, status } = useSession();
  const keys = useIdempotencyKeys();
  // Read without side effects: React may run this twice in development, so the cleaning happens in the effect below.
  const [link] = useState(() => {
    if (typeof window === 'undefined') return null;
    return parseShareFragment(window.location.hash) ?? parseShareFragment(window.sessionStorage.getItem(HANDOFF) ?? '');
  });
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname);
    window.sessionStorage.removeItem(HANDOFF);
  }, []);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(false);
  // #210: what the link opens, before anything is asked or written. A dead link is said here, not after sending.
  const [preview, setPreview] = useState<SharePreview | null>(null);
  const [linkError, setLinkError] = useState<unknown>(null);
  const mayLook = session.kind === 'member' && session.verifiedMember;
  const look = useCallback(() => {
    if (!link || !mayLook) return;
    setLinkError(null);
    previewShareLink(link.slug, link.token).then(setPreview).catch(setLinkError);
  }, [link, mayLook]);
  useEffect(look, [look]);
  useEffect(() => {
    if (status !== 'loading' && session.kind !== 'member' && link) window.sessionStorage.setItem(HANDOFF, `${link.slug}.${link.token}`);
  }, [status, session.kind, link]);
  if (status === 'loading') return <LoadingState />;
  if (session.kind !== 'member') return <CommunityGate>{null}</CommunityGate>;
  const dead = <Notice tone="error">{t('এই লিংকটি ঠিক নেই অথবা বদলে গেছে। যিনি পাঠিয়েছেন, তাঁর কাছে নতুন লিংক চান।', 'This link is not valid or has been replaced. Ask the person who shared it for a new link.')}</Notice>;
  if (!link) return dead;
  if (!session.verifiedMember) return <div className="max-w-xl"><VerifiedNotice /></div>;
  if (linkError !== null) return isNotFound(linkError) ? dead : <div className="max-w-xl"><ErrorState error={linkError} onRetry={look} /></div>;
  if (!preview) return <LoadingState />;
  const send = async () => {
    if (textLength(message) > LIMITS.message[1]) return;
    const body = { slug: link.slug, message: message.trim() };
    setBusy(true);
    setError(null);
    try {
      await requestToJoin(link.slug, link.token, body.message || null, keys.keyFor(body));
      setSent(true);
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };
  const already = error instanceof ApiError && error.code === 'ALREADY_MEMBER';
  return (
    <div className="max-w-xl flex flex-col gap-4">
      <div className={panel}>
        <h1 className="text-2xl font-bold">{t('একটি প্রাইভেট কমিউনিটিতে যোগ দেওয়ার অনুরোধ', 'Request to join a private community')}</h1>
        <SharePreviewCard preview={preview} />
        {preview.my_status === 'MEMBER' ? (
          <Link to={`/communities/${link.slug}`} className="underline font-semibold">{t('আপনি ইতিমধ্যে সদস্য। কমিউনিটি খুলুন', 'You are already a member. Open the community')}</Link>
        ) : preview.my_status === 'PENDING' && !sent ? (
          <>
            <Notice tone="info">{t('আপনার অনুরোধ আগেই পাঠানো হয়েছে, একজন মডারেটরের উত্তরের অপেক্ষায়।', 'You have already asked to join. Your request is waiting for a moderator.')}</Notice>
            <Link to="/communities/invitations" className="underline">{t('আমার অনুরোধ দেখুন', 'See my requests')}</Link>
          </>
        ) : sent ? (
          <>
            <Notice tone="success">{t('অনুরোধ পাঠানো হয়েছে। একজন মডারেটর অনুমোদন করলে কমিউনিটিটি দেখতে পাবেন।', "Request sent. You'll see the community once a moderator approves it.")}</Notice>
            <Link to="/communities/invitations" className="underline">{t('আমার অনুরোধ দেখুন', 'See my requests')}</Link>
          </>
        ) : (
          <>
            <p id="join-who" className="text-sm">{t('কমিউনিটির মালিক বা একজন মডারেটর আপনার নাম ও এই বার্তা দেখবেন, তারপর সিদ্ধান্ত নেবেন।', "The community's owner or a moderator will see your name and this message, then decide.")}</p>
            <label className="flex flex-col gap-1">
              <span>{t('ছোট একটি বার্তা (ঐচ্ছিক)', 'A short message (optional)')}</span>
              <textarea className={field} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} aria-describedby="join-who join-count" />
              <span id="join-count" className="text-xs text-muted-foreground">{textLength(message)}/{LIMITS.message[1]}</span>
            </label>
            {already && <Link to={`/communities/${link.slug}`} className="underline font-semibold">{t('আপনি ইতিমধ্যে সদস্য। কমিউনিটি খুলুন', 'You are already a member. Open the community')}</Link>}
            {Boolean(error) && !already && (
              <Notice tone="error">{isNotFound(error) ? t('এই লিংকটি ঠিক নেই অথবা বদলে গেছে। যিনি পাঠিয়েছেন, তাঁর কাছে নতুন লিংক চান।', 'This link is not valid or has been replaced. Ask the person who shared it for a new link.') : communityError(t, error)}</Notice>
            )}
            <button type="button" disabled={busy} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void send()}>{busy ? t('পাঠানো হচ্ছে…', 'Sending…') : t('অনুরোধ পাঠান', 'Send request')}</button>
          </>
        )}
      </div>
    </div>
  );
};

/* ====================================================================== blocked people (3.9) */

export const BlockedPeoplePage: React.FC = () => <CommunityGate><Blocked /></CommunityGate>;

const Blocked: React.FC = () => {
  const { t, language } = useLanguage();
  const [items, setItems] = useState<BlockedPerson[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [asking, setAsking] = useState<BlockedPerson | null>(null);
  const keys = useIdempotencyKeys();
  const load = useCallback(() => {
    setError(null);
    listBlocks().then((r) => setItems(r.items)).catch(setError);
  }, []);
  useEffect(load, [load]);
  return (
    <div className="max-w-3xl flex flex-col gap-4 pb-12">
      <Link to="/communities" className="underline self-start">{t('কমিউনিটি', 'Community')}</Link>
      <h1 className="text-3xl font-bold">{t('ব্লক করা মানুষ', 'Blocked people')}</h1>
      <p>{t('এঁদের সঙ্গে আপনি কমিউনিটিতে একে অপরের লেখা দেখবেন না। ট্যুরেও একই ব্লক কাজ করে।', "You and these people don't see each other's posts. The same blocks apply to Tours.")}</p>
      {items === null && !error && <Skeleton count={2} height="h-16" />}
      {error !== null && <ErrorState error={error} onRetry={load} />}
      {items?.length === 0 && <EmptyState title={t('আপনি কাউকে ব্লক করেননি', "You haven't blocked anyone")} />}
      <ul className="flex flex-col gap-2">
        {items?.map((p) => (
          <li key={p.user_id} className={`${panel} flex-row items-center justify-between`}>
            <span className="flex flex-col"><strong>{p.display_name}</strong>{p.created_at && <span className="text-sm text-muted-foreground">{t(`ব্লক করেছেন ${formatTimestamp(p.created_at, language)}`, `Blocked on ${formatTimestamp(p.created_at, language)}`)}</span>}</span>
            <button type="button" className={smallButton} onClick={() => setAsking(p)}>{t('আনব্লক', 'Unblock')}</button>
          </li>
        ))}
      </ul>
      {asking && (
        <ConfirmDialog
          title={t(`${asking.display_name}-কে আনব্লক করবেন?`, `Unblock ${asking.display_name}?`)}
          description={t('আপনারা আবার একে অপরের লেখা দেখতে পাবেন।', "You'll see each other's posts again.")}
          confirm={t('আনব্লক', 'Unblock')}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            await unblockPerson(asking.user_id, keys.keyFor(['unblock', asking.user_id]));
            cacheDrop('feed:');
            setItems((list) => list?.filter((x) => x.user_id !== asking.user_id) ?? null);
          }}
        />
      )}
    </div>
  );
};

/* ====================================================================== one community (3.3) */

export function useCommunity(slug: string) {
  const { session } = useSession();
  const userId = session.kind === 'member' ? session.userId : '';
  const [community, setCommunity] = useState<CommunityDetail | null>(() => cacheGet<CommunityDetail>(userId, `detail:${slug}`, 60_000) ?? null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    getCommunity(slug, controller.signal)
      .then((c) => { setCommunity(c); if (userId) cachePut(userId, `detail:${slug}`, c); })
      .catch((problem) => { if (!controller.signal.aborted) { setError(problem); setCommunity(null); } });
    return () => controller.abort();
  }, [slug, attempt, userId]);
  const replace = useCallback((c: CommunityDetail) => { setCommunity(c); if (userId) cachePut(userId, `detail:${slug}`, c); }, [slug, userId]);
  return { community, error, reload: () => setAttempt((n) => n + 1), replace };
}

export const CommunityPage: React.FC = () => {
  const { slug = '' } = useParams();
  const { t } = useLanguage();
  // The tab names the community once it is known (#167); until then, and on the sign-in screen, it says Community.
  const [name, setName] = useState<string | null>(null);
  useEffect(() => setName(null), [slug]);
  usePageTitle(name || t('কমিউনিটি', 'Community'), t);
  return <CommunityGate><CommunityFeed slug={slug} onName={setName} /></CommunityGate>;
};

const FILTERS: (PostKind | '')[] = ['', 'QUESTION', 'TIP', 'FIELD_REPORT'];

const CommunityFeed: React.FC<{ slug: string; onName: (name: string) => void }> = ({ slug, onName }) => {
  const { t, language } = useLanguage();
  const { session } = useSession();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = (params.get('kind') ?? '') as PostKind | '';
  const { community, error, reload, replace } = useCommunity(slug);
  const shownName = community ? communityName(language, community) : '';
  useEffect(() => { if (shownName) onName(shownName); }, [shownName, onName]);
  const feed = useCursorList(`feed:${slug}:${kind}`, (after, signal) => listPosts(slug, { kind: kind || null, after, limit: 20 }, signal), {
    keepFor: session.kind === 'member' ? session.userId : '',
  });
  // Back from a post: return to the same place once the header above the feed is drawn (CF 7.6).
  const scrolledBack = useRef(false);
  useEffect(() => {
    const spot = feed.restoredSpot;
    if (scrolledBack.current || spot === null || !community) return;
    return scrollBackTo(spot, () => { scrolledBack.current = true; });
  }, [community, feed.restoredSpot]);
  const [live, setLive] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  // #211: my own posts here that still wait for a moderator; the feed shows only published ones.
  const [mine, setMine] = useState<{ count: number; more: boolean } | null>(null);
  const [mineTick, setMineTick] = useState(0);
  const memberHere = Boolean(community?.my_membership && ['ACTIVE', 'MUTED'].includes(community.my_membership.status));
  useEffect(() => {
    if (!memberHere) { setMine(null); return undefined; }
    const controller = new AbortController();
    listMyPosts(slug, null, controller.signal, WAITING_PAGE).then((page) => setMine(waitingMine(page))).catch(() => undefined); // optional: no strip on failure
    return () => controller.abort();
  }, [slug, memberHere, mineTick]);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const keys = useIdempotencyKeys();
  const hiddenAt = useRef<number | null>(null);
  const { update, reload: reloadFeed } = feed;
  // Back after more than two minutes away: fetch the first page again without moving anything. Posts already on
  // screen take the new details in place; newer posts wait behind a "{n} new posts" button (CF 6.4, 7.6). No polling.
  const [waiting, setWaiting] = useState<NewAtTop<Post> | null>(null);
  const shownNow = useRef(feed.items);
  shownNow.current = feed.items;
  useEffect(() => {
    setWaiting(null);
    let controller: AbortController | null = null;
    const seen = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      if (!hiddenAt.current || Date.now() - hiddenAt.current <= 120_000) return;
      hiddenAt.current = null;
      controller?.abort();
      const mine = new AbortController();
      controller = mine;
      listPosts(slug, { kind: kind || null, limit: 20 }, mine.signal)
        .then((page) => {
          if (mine.signal.aborted) return;
          if (shownNow.current.length === 0) return reloadFeed(); // nothing on screen to keep in place
          const found = newAtTop(shownNow.current, page);
          update(() => found.shown);
          setWaiting(found.fresh.length > 0 ? found : null);
        })
        .catch(() => undefined); // a quiet check: the reader still has the feed, and Refresh is there
    };
    document.addEventListener('visibilitychange', seen);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      controller?.abort();
    };
  }, [slug, kind, update, reloadFeed]);
  const showWaiting = () => {
    if (!waiting) return;
    const count = waiting.fresh.length;
    if (waiting.gap) reloadFeed();
    else update((items) => mergeById(waiting.fresh, items));
    setWaiting(null);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    document.getElementById('feed')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    document.getElementById('feed-h')?.focus({ preventScroll: true }); // keyboard reading starts at the new posts
    setLive(waiting.gap ? t('নতুন পোস্টসহ তালিকা আবার লোড হয়েছে', 'The list was loaded again with the new posts') : t(`${formatNumber(count, language)}টি নতুন পোস্ট ওপরে যোগ হয়েছে`, `${count} new post${count === 1 ? '' : 's'} added at the top`));
  };
  const events = useMemo(() => ({
    onRemoved: (id: string) => update((items) => removeById(items, id)),
    onChanged: (item: Post | Reply) => { if ('kind' in item) update((items) => (item.status === 'PUBLISHED' ? replaceById(items, item) : removeById(items, item.id))); },
    onAuthorBlocked: (userId: string) => update((items) => removeAuthor(items, userId)),
    onNotice: setLive,
  }), [update]);
  const { menuFor, dialog } = useItemMenu(slug, events);
  if (error && isNotFound(error)) return <NotFoundPanel />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const can = (p: string) => Boolean(community?.permissions.includes(p as never));
  const verified = session.kind === 'member' && session.verifiedMember;
  const muted = community?.my_membership?.status === 'MUTED' ? community.my_membership.muted_until : null;
  const join = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const joined = await joinCommunity(slug, keys.keyFor(['join', slug]));
      replace(joined);
      cacheDrop('list:');
      setNotice(t(`আপনি ${communityName(language, joined)}-এ যোগ দিয়েছেন`, `You joined ${communityName(language, joined)}`));
    } catch (problem) {
      if (problem instanceof ApiError && problem.code === 'ALREADY_MEMBER') reload();
      else setNotice(communityError(t, problem));
    } finally {
      setBusy(false);
    }
  };
  const pending = community?.pending_counts ? community.pending_counts.queue + community.pending_counts.join_requests : 0;
  return (
    <div className="max-w-3xl flex flex-col gap-4 pb-12">
      <Live text={live} />
      <Link to="/communities" className="underline self-start">{t('কমিউনিটি', 'Community')}</Link>
      {!community ? (
        <Skeleton count={1} height="h-40" />
      ) : (
        <header className={panel}>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold">{communityName(language, community)}</h1>
            <KindBadge kind={community.kind} />
            <MembershipChip community={community} />
          </div>
          {community.kind === 'PRIVATE' && <p className="inline-flex items-center gap-1 text-sm"><Lock aria-hidden="true" className="size-4" />{t('প্রাইভেট: শুধু সদস্যরা দেখতে পান', 'Private: only members can see this')}</p>}
          {(community.description_bn || community.description_en) && <p>{pick(language, community.description_bn, community.description_en)}</p>}
          {community.destination && <Link to={`/destinations/${community.destination.id}`} className="underline text-sm self-start">{pick(language, community.destination.name_bn, community.destination.name_en)}</Link>}
          <p className="text-sm text-muted-foreground">{t(`${formatNumber(community.member_count, language)} জন সদস্য`, `${community.member_count} member${community.member_count === 1 ? '' : 's'}`)}</p>
          {community.status === 'ARCHIVED' && <Notice tone="info">{t('এই কমিউনিটি আর্কাইভ করা। পড়া যায়, লেখা যায় না।', 'This community is archived. You can read but not post.')}</Notice>}
          <div className="flex flex-wrap gap-2">
            {can('community.post') && <Link to={`/communities/${slug}/new`} className={`${primaryButtonClass} px-4 inline-flex items-center gap-2`}><Plus aria-hidden="true" className="size-5" />{t('নতুন পোস্ট', 'New post')}</Link>}
            {can('community.join') && <button type="button" disabled={busy} className={`${primaryButtonClass} px-4`} onClick={() => void join()}>{verified ? t('লিখতে যোগ দিন', 'Join to post') : t('যোগ দিন', 'Join')}</button>}
            {can('community.moderate') && <Link to={`/communities/${slug}/moderation`} className={smallButton}><Shield aria-hidden="true" className="size-4" />{t('মডারেশন', 'Moderation')}{pending > 0 && <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">{formatNumber(pending, language)}</span>}</Link>}
            {can('community.manage') && <Link to={`/communities/${slug}/manage`} className={smallButton}><Settings aria-hidden="true" className="size-4" />{t('পরিচালনা', 'Manage')}</Link>}
            {community.my_membership && ['ACTIVE', 'MUTED'].includes(community.my_membership.status) && <Link to={`/communities/${slug}/my-posts`} className={smallButton}>{t('আমার পোস্ট', 'My posts here')}</Link>}
            {(community.kind === 'PRIVATE' || can('community.moderate')) && community.my_membership?.status === 'ACTIVE' && <Link to={`/communities/${slug}/members`} className={smallButton}>{t('সদস্য', 'Members')}</Link>}
            {can('community.leave') && <button type="button" className={smallButton} onClick={() => setLeaving(true)}>{t('ছেড়ে দিন', 'Leave')}</button>}
            <button type="button" className={smallButton} aria-label={t('নতুন করে লোড', 'Refresh')} onClick={() => { reload(); feed.reload(); setWaiting(null); setMineTick((tick) => tick + 1); }}><RefreshCw aria-hidden="true" className="size-4" /></button>
          </div>
          {!verified && <VerifiedNotice />}
          {muted && <Notice tone="info">{t(`আপনি ${formatTimestamp(muted, language)} পর্যন্ত এখানে লিখতে পারবেন না।`, `You can't post here until ${formatTimestamp(muted, language)}.`)}</Notice>}
          {notice && <Notice tone="info">{notice}</Notice>}
        </header>
      )}
      <OfflineNotice />
      {mine && mine.count > 0 && (
        <p className="rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 px-4 py-3 text-sm flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{t(`আপনার ${formatNumber(mine.count, language)}${mine.more ? '+' : ''}টি পোস্ট পর্যালোচনার অপেক্ষায়। মডারেটর অনুমোদন দিলে সবাই দেখতে পাবেন; ততক্ষণ শুধু আপনি দেখছেন।`, `${mine.count}${mine.more ? '+' : ''} of your posts ${mine.count === 1 && !mine.more ? 'is' : 'are'} waiting for review. Everyone sees ${mine.count === 1 && !mine.more ? 'it' : 'them'} once a moderator approves; until then only you can.`)}</span>
          <Link to={`/communities/${slug}/my-posts`} className="underline font-semibold min-h-11 inline-flex items-center">{t('দেখুন →', 'See them →')}</Link>
        </p>
      )}
      <div role="radiogroup" aria-label={t('ধরন', 'Kind')} className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((k) => (
          <button key={k || 'all'} type="button" role="radio" aria-checked={kind === k} className={chip(kind === k)}
            onClick={() => setParams((p) => { const copy = new URLSearchParams(p); if (k) copy.set('kind', k); else copy.delete('kind'); return copy; })}>
            {k ? t(POST_KIND_LABEL[k][0], POST_KIND_LABEL[k][1]) : t('সব', 'All')}
          </button>
        ))}
      </div>
      <section id="feed" aria-labelledby="feed-h" className="flex flex-col gap-3 scroll-mt-24">
        <h2 id="feed-h" tabIndex={-1} className="sr-only">{t('পোস্ট', 'Posts')}</h2>
        {waiting && (
          <button type="button" className={`${primaryButtonClass} sticky top-20 z-20 self-center px-4 inline-flex items-center gap-2 shadow-md`} onClick={showWaiting}>
            <ArrowUp aria-hidden="true" className="size-4" />
            {waiting.gap
              ? t(`${formatNumber(20, language)}+ নতুন পোস্ট`, '20+ new posts')
              : t(`${formatNumber(waiting.fresh.length, language)}টি নতুন পোস্ট`, `${waiting.fresh.length} new post${waiting.fresh.length === 1 ? '' : 's'}`)}
          </button>
        )}
        {feed.loading && feed.items.length === 0 && <Skeleton count={4} height="h-44" />}
        {feed.error !== null && !feed.loading && <ErrorState error={feed.error} onRetry={feed.reload} />}
        {!feed.loading && !feed.error && feed.items.length === 0 && (
          kind ? <EmptyState variant="no-results" title={t('এই ধরনের পোস্ট এখনো নেই', 'No posts of this kind yet')} action={<button type="button" className="underline" onClick={() => setParams(new URLSearchParams())}>{t('সব পোস্ট দেখুন', 'Show all posts')}</button>} />
            // #211: with my own posts waiting, don't invite me to post again; say where they will appear.
            : <EmptyState title={t('এখনো কোনো প্রকাশিত পোস্ট নেই', 'No published posts yet')} hint={mine && mine.count > 0 ? t('অনুমোদনের পর আপনার পোস্টগুলো এখানে দেখা যাবে।', 'Your posts appear here once a moderator approves them.') : can('community.post') ? t('প্রথম প্রশ্নটি করুন।', 'Ask the first question.') : undefined} />
        )}
        <ol className="flex flex-col gap-3">
          {feed.items.map((post) => <li key={post.id} data-keep-id={post.id}><PostCard post={post} menu={menuFor(post)} /></li>)}
        </ol>
        <ShowMore visible={feed.nextCursor !== null} busy={feed.loadingMore} error={feed.moreError} onMore={feed.loadMore} shown={feed.items.length} />
      </section>
      {dialog}
      {leaving && community && (
        <ConfirmDialog
          title={t(`${communityName(language, community)} ছেড়ে দেবেন?`, `Leave ${communityName(language, community)}?`)}
          description={community.kind === 'PRIVATE' ? t('ফিরে আসতে নতুন আমন্ত্রণ লাগবে।', "You'll need a new invitation to come back.") : t('পরে আবার যোগ দিতে পারবেন।', 'You can join again later.')}
          confirm={t('ছেড়ে দিন', 'Leave')}
          danger
          onClose={() => setLeaving(false)}
          onConfirm={async () => {
            await leaveCommunity(slug, keys.keyFor(['leave', slug, community.version]));
            cacheDrop('list:');
            cacheDrop(`detail:${slug}`);
            if (community.kind === 'PRIVATE') navigate('/communities');
            else reload();
          }}
        />
      )}
    </div>
  );
};

/* ====================================================================== my posts (3.10) */

export const MyPostsPage: React.FC = () => {
  const { slug = '' } = useParams();
  return <CommunityGate><MyPosts slug={slug} /></CommunityGate>;
};

const MyPosts: React.FC<{ slug: string }> = ({ slug }) => {
  const { t, language } = useLanguage();
  const posts = useCursorList(`mine:${slug}`, (after, signal) => listMyPosts(slug, after, signal));
  if (posts.error && isNotFound(posts.error)) return <NotFoundPanel />;
  return (
    <div className="max-w-3xl flex flex-col gap-4 pb-12">
      <Link to={`/communities/${slug}`} className="underline self-start">{t('কমিউনিটিতে ফিরুন', 'Back to the community')}</Link>
      <h1 className="text-3xl font-bold">{t('এখানে আমার পোস্ট', 'My posts here')}</h1>
      {posts.loading && <Skeleton count={3} height="h-24" />}
      {posts.error !== null && !isNotFound(posts.error) && <ErrorState error={posts.error} onRetry={posts.reload} />}
      {!posts.loading && !posts.error && posts.items.length === 0 && <EmptyState title={t('আপনি এখানে এখনো কিছু লেখেননি', "You haven't posted here yet")} />}
      <ul className="flex flex-col gap-3">
        {posts.items.map((post) => (
          <li key={post.id} className={panel}>
            <span className="flex flex-wrap items-center gap-2">
              <Link to={`/communities/posts/${post.id}`} className="font-semibold underline">{post.title ?? t('(শিরোনাম মুছে ফেলা)', '(title removed)')}</Link>
              <span className="rounded-full border px-2 py-0.5 text-xs">{t(STATUS_LABEL[post.status][0], STATUS_LABEL[post.status][1])}</span>
            </span>
            <span className="text-sm text-muted-foreground">{formatTimestamp(post.created_at, language)}</span>
            {post.decision && <span className="text-sm"><PostDecision post={post} /></span>}
            {post.decision?.appeal_until && <span className="text-sm">{t(`${formatTimestamp(post.decision.appeal_until, language)} পর্যন্ত আপিল করা যাবে।`, `You can appeal until ${formatTimestamp(post.decision.appeal_until, language)}.`)} <Link to="/account/appeals" className="underline">{t('আপিল', 'Appeal')}</Link></span>}
            {post.actions.includes('edit') && <Link to={`/communities/posts/${post.id}/edit`} className={`${smallButton} self-start`}>{t('সম্পাদনা', 'Edit')}</Link>}
          </li>
        ))}
      </ul>
      <ShowMore visible={posts.nextCursor !== null} busy={posts.loadingMore} error={posts.moreError} onMore={posts.loadMore} shown={posts.items.length} />
    </div>
  );
};
