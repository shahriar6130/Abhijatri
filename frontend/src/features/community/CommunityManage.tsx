/** Members `/communities/:slug/members` and Manage `/communities/:slug/manage` (Community-Frontend 3.12, 3.13). */

import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Copy } from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  archiveCommunity,
  decide,
  getQueue,
  listCommunityInvitations,
  listMembers,
  revokeInvitation,
  rotateShareLink,
  setModerators,
  transferOwnership,
  type CommunityDetail,
  type Member,
  type MemberDecision,
  type ReasonCode,
} from '../../api/community';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { EmptyState, ErrorState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { useIdempotencyKeys } from '../../hooks/useIdempotencyKeys';
import { formatTimestamp } from '../../utils/format';
import { CommunityGate, communityName, dangerButton, field, NotFoundPanel, panel, ShowMore, Skeleton, smallButton } from './components';
import { useCommunity } from './CommunityPages';
import { ConfirmDialog, DecisionDialog } from './dialogs';
import { buildShareLink, cacheDrop, replaceById } from './logic';
import { communityError, confirmLabel, decisionLabel, PUNITIVE_DECISIONS, ROLE_LABEL } from './text';
import { useCursorList } from './useCursorList';

type Row = Member & { id: string };
/** Members are keyed by `user_id`; the list hook keys on `id`. */
const memberPage = (slug: string, after: string | null, signal: AbortSignal) =>
  listMembers(slug, after, signal).then((page) => ({ ...page, items: page.items.map((m): Row => ({ ...m, id: m.user_id })) }));

const notFound = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND' || error.status === 403);

/** Reason lists come with the queue answer (CF 0), so this screen never keeps its own copy. */
function useReasonCodes(slug: string, enabled: boolean) {
  const [codes, setCodes] = useState<Record<string, ReasonCode[]>>({});
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    getQueue(slug, null, null, controller.signal).then((page) => setCodes(page.reason_codes)).catch(() => undefined);
    return () => controller.abort();
  }, [slug, enabled]);
  return codes;
}

/* ====================================================================== members (3.12) */

export const MembersPage: React.FC = () => {
  const { slug = '' } = useParams();
  return <CommunityGate><Members slug={slug} /></CommunityGate>;
};

const Members: React.FC<{ slug: string }> = ({ slug }) => {
  const { t, language } = useLanguage();
  const { session } = useSession();
  const keys = useIdempotencyKeys();
  const { community, error, reload } = useCommunity(slug);
  const moderates = Boolean(community?.permissions.includes('community.moderate'));
  const owner = Boolean(community?.permissions.includes('community.manage'));
  const members = useCursorList(`members:${slug}`, (after, signal) => memberPage(slug, after, signal));
  const codes = useReasonCodes(slug, moderates);
  const [acting, setActing] = useState<{ member: Member; decision: MemberDecision } | null>(null);
  const me = session.kind === 'member' ? session.userId : '';
  if (error && notFound(error)) return <NotFoundPanel />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (members.error && notFound(members.error)) return <NotFoundPanel back={`/communities/${slug}`} />;
  /** Moderators act on members; only the owner acts on moderators; nobody on themselves (CB 5.4.2). */
  const canAct = (m: Member) => moderates && m.user_id !== me && m.role !== 'OWNER' && (owner || m.role === 'MEMBER') && community?.status === 'ACTIVE';
  return (
    <div className="max-w-3xl flex flex-col gap-4 pb-12">
      <Link to={`/communities/${slug}`} className="underline self-start">{community ? communityName(language, community) : t('কমিউনিটি', 'Community')}</Link>
      <h1 className="text-3xl font-bold">{t('সদস্য', 'Members')}</h1>
      {members.loading && <Skeleton count={4} height="h-16" />}
      {members.error !== null && !members.loading && <ErrorState error={members.error} onRetry={members.reload} />}
      {!members.loading && !members.error && members.items.length === 0 && <EmptyState title={t('কোনো সদস্য নেই', 'No members')} />}
      <ul className="flex flex-col gap-2">
        {members.items.map((m) => (
          <li key={m.user_id} className={`${panel} sm:flex-row sm:items-center sm:justify-between`}>
            <span className="flex flex-col">
              <span className="flex flex-wrap items-center gap-2"><strong>{m.display_name}</strong><span className="rounded-full border px-2 py-0.5 text-xs">{t(ROLE_LABEL[m.role][0], ROLE_LABEL[m.role][1])}</span></span>
              {m.status === 'MUTED' && m.muted_until && <span className="text-sm text-muted-foreground">{t(`${formatTimestamp(m.muted_until, language)} পর্যন্ত চুপ`, `Muted until ${formatTimestamp(m.muted_until, language)}`)}</span>}
            </span>
            {canAct(m) && (
              <span className="flex flex-wrap gap-2">
                {m.status === 'MUTED'
                  ? <button type="button" className={smallButton} onClick={() => setActing({ member: m, decision: 'UNMUTE' })}>{decisionLabel(t, 'UNMUTE', 'PUBLISHED', false)}</button>
                  : <button type="button" className={smallButton} onClick={() => setActing({ member: m, decision: 'MUTE' })}>{decisionLabel(t, 'MUTE', 'PUBLISHED', false)}</button>}
                <button type="button" className={`${smallButton} text-error-alert`} onClick={() => setActing({ member: m, decision: 'REMOVE_MEMBER' })}>{decisionLabel(t, 'REMOVE_MEMBER', 'PUBLISHED', false)}</button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <ShowMore visible={members.nextCursor !== null} busy={members.loadingMore} error={members.moreError} onMore={members.loadMore} shown={members.items.length} />
      {owner && <Link to={`/communities/${slug}/manage`} className="underline self-start">{t('মডারেটর ও মালিকানা: পরিচালনা', 'Moderators and ownership: Manage')}</Link>}
      {acting && (
        <DecisionDialog
          title={`${decisionLabel(t, acting.decision, 'PUBLISHED', false)}: ${acting.member.display_name}`}
          reasons={codes[acting.decision.toLowerCase()] ?? []}
          danger={PUNITIVE_DECISIONS.has(acting.decision)}
          confirmLabel={PUNITIVE_DECISIONS.has(acting.decision) ? confirmLabel(t, acting.decision) : undefined}
          withMute={acting.decision === 'MUTE'}
          onClose={() => setActing(null)}
          onDecide={async (choice) => {
            const body = { decision: acting.decision, reason_code: choice.reason_code, note: choice.note, expected_version: acting.member.version ?? 0, muted_until: choice.muted_until };
            const result = await decide(slug, 'MEMBERSHIP', acting.member.user_id, body, keys.keyFor([acting.member.user_id, body]));
            if (acting.decision === 'REMOVE_MEMBER') members.update((items) => items.filter((x) => x.user_id !== acting.member.user_id));
            else if ('content' in result && result.target_kind === 'MEMBERSHIP') members.update((items) => items.map((x) => (x.user_id === acting.member.user_id ? { ...result.content, id: result.content.user_id } : x)));
            cacheDrop(`detail:${slug}`);
          }}
        />
      )}
    </div>
  );
};

/* ====================================================================== manage (3.13) */

export const ManagePage: React.FC = () => {
  const { slug = '' } = useParams();
  return <CommunityGate><Manage slug={slug} /></CommunityGate>;
};

const Manage: React.FC<{ slug: string }> = ({ slug }) => {
  const { t, language } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const keys = useIdempotencyKeys();
  const { community, error, reload, replace } = useCommunity(slug);
  const members = useCursorList(`members-all:${slug}`, (after, signal) => memberPage(slug, after, signal));
  const invitations = useCursorList(`community-invitations:${slug}`, (after, signal) => listCommunityInvitations(slug, after, signal));
  const codes = useReasonCodes(slug, Boolean(community?.permissions.includes('community.manage')));
  const [token, setToken] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [heir, setHeir] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const created = (location.state as { created?: boolean } | null)?.created;
  if (error && notFound(error)) return <NotFoundPanel />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!community) return <Skeleton count={4} />;
  if (!community.permissions.includes('community.manage')) return <NotFoundPanel back={`/communities/${slug}`} />;
  const name = communityName(language, community);
  const active = members.items.filter((m) => m.role !== 'OWNER' && (m.status === 'ACTIVE' || m.status === 'MUTED' || m.status === null));
  const currentModerators = community.moderators.filter((m) => m.role === 'MODERATOR').map((m) => m.user_id);
  const selected = chosen ?? currentModerators;
  const live = community.status === 'ACTIVE';
  const makeLink = async () => {
    setLinkBusy(true);
    setLinkError(null);
    setCopied(false);
    try {
      const made = await rotateShareLink(slug);
      setToken(made.share_token);
    } catch (problem) {
      setLinkError(communityError(t, problem));
    } finally {
      setLinkBusy(false);
    }
  };
  const link = token ? buildShareLink(window.location.origin, slug, token) : null;
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      (document.getElementById('share-link') as HTMLInputElement | null)?.select();
    }
  };
  const saveModerators = async () => {
    setSaveNotice(null);
    try {
      const updated = await setModerators(slug, selected, community.version, keys.keyFor(['moderators', selected, community.version]));
      replace(updated);
      setChosen(null);
      setSaveNotice(t('মডারেটর সংরক্ষণ হয়েছে।', 'Moderators saved.'));
    } catch (problem) {
      setSaveNotice(communityError(t, problem));
      if (problem instanceof ApiError && ['EDIT_CONFLICT', 'STALE_VERSION'].includes(problem.code)) reload();
    }
  };
  return (
    <div className="max-w-3xl flex flex-col gap-4 pb-12">
      <Link to={`/communities/${slug}`} className="underline self-start">{name}</Link>
      <h1 className="text-3xl font-bold">{t('পরিচালনা', 'Manage')}</h1>
      {created && <Notice tone="success">{t('কমিউনিটি খোলা হয়েছে। একটি শেয়ার লিংক বানান বা সদস্যদের আমন্ত্রণ জানান।', 'Community created. Create a share link or invite members.')}</Notice>}
      {!live && <Notice tone="info">{t('এই কমিউনিটি আর্কাইভ করা।', 'This community is archived.')}</Notice>}

      {live && (
        <section className={panel} aria-labelledby="link-h">
          <h2 id="link-h" className="text-xl font-bold">{t('শেয়ার লিংক', 'Share link')}</h2>
          <p className="text-sm">{t('লিংক যার কাছে আছে, সে যোগ দেওয়ার অনুরোধ পাঠাতে পারবে। আপনি বা একজন মডারেটর অনুমোদন করবেন। নতুন লিংক বানালে পুরোনোটি আর কাজ করবে না।', 'Anyone with this link can ask to join. You or a moderator must approve. Replacing the link stops the old one.')}</p>
          {link && (
            <div className="flex flex-col gap-2">
              <Notice tone="info">{t('লিংকটি শুধু এখন দেখানো হচ্ছে। পাতা বন্ধ করলে আর দেখা যাবে না।', 'The link is shown only now. It cannot be shown again after you leave this page.')}</Notice>
              <div className="flex gap-2">
                <input id="share-link" className={field} readOnly value={link} onFocus={(e) => e.target.select()} aria-label={t('শেয়ার লিংক', 'Share link')} />
                <button type="button" className={smallButton} onClick={() => void copy()}><Copy aria-hidden="true" className="size-4" />{copied ? t('কপি হয়েছে', 'Copied') : t('কপি', 'Copy')}</button>
              </div>
            </div>
          )}
          {linkError && <Notice tone="error">{linkError}</Notice>}
          <button type="button" disabled={linkBusy} className={`${smallButton} self-start`} onClick={() => (link ? setReplacing(true) : void makeLink())}>
            {linkBusy ? t('বানানো হচ্ছে…', 'Creating…') : link ? t('নতুন লিংক বানান', 'Replace link') : t('লিংক বানান বা বদলান', 'Create or replace link')}
          </button>
        </section>
      )}

      <section className={panel} aria-labelledby="inv-h">
        <h2 id="inv-h" className="text-xl font-bold">{t('পাঠানো আমন্ত্রণ', 'Invitations sent')}</h2>
        <p className="text-sm">{t('কাউকে আমন্ত্রণ জানাতে তাঁর পোস্ট বা উত্তরের মেনু থেকে "আমার কমিউনিটিতে আমন্ত্রণ" বেছে নিন।', 'To invite someone, choose "Invite to my community" in the menu of one of their posts or replies.')}</p>
        {invitations.loading && <Skeleton count={1} height="h-12" />}
        {!invitations.loading && invitations.items.filter((i) => i.status === 'PENDING').length === 0 && <p className="text-sm text-muted-foreground">{t('কোনো খোলা আমন্ত্রণ নেই।', 'No open invitations.')}</p>}
        <ul className="flex flex-col gap-2">
          {invitations.items.filter((i) => i.status === 'PENDING').map((inv) => (
            <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{inv.invitee?.display_name ?? t('একজন সদস্য', 'A member')} · <span className="text-sm text-muted-foreground">{t(`মেয়াদ ${formatTimestamp(inv.expires_at, language)}`, `Expires ${formatTimestamp(inv.expires_at, language)}`)}</span></span>
              <button type="button" className={smallButton} onClick={() => void revokeInvitation(inv.id, keys.keyFor(['revoke', inv.id])).then((updated) => invitations.update((items) => replaceById(items, updated))).catch(() => invitations.reload())}>{t('ফিরিয়ে নিন', 'Revoke')}</button>
            </li>
          ))}
        </ul>
      </section>

      {live && (
        <section className={panel} aria-labelledby="mods-h">
          <h2 id="mods-h" className="text-xl font-bold">{t('মডারেটর', 'Moderators')}</h2>
          {active.length === 0 && <p className="text-sm text-muted-foreground">{t('এখনো কোনো সদস্য নেই।', 'No members yet.')}</p>}
          <ul className="flex flex-col gap-1">
            {active.map((m) => (
              <li key={m.user_id}>
                <label className="flex items-center gap-2 min-h-11">
                  <input type="checkbox" checked={selected.includes(m.user_id)} onChange={(e) => setChosen(e.target.checked ? [...selected, m.user_id] : selected.filter((x) => x !== m.user_id))} />
                  {m.display_name}
                </label>
              </li>
            ))}
          </ul>
          <ShowMore visible={members.nextCursor !== null} busy={members.loadingMore} error={members.moreError} onMore={members.loadMore} shown={members.items.length} />
          {saveNotice && <Notice tone="info">{saveNotice}</Notice>}
          <button type="button" disabled={chosen === null} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void saveModerators()}>{t('সংরক্ষণ', 'Save')}</button>
        </section>
      )}

      {live && (
        <section className={panel} aria-labelledby="owner-h">
          <h2 id="owner-h" className="text-xl font-bold">{t('মালিকানা দিন', 'Transfer ownership')}</h2>
          <p className="text-sm">{t('নতুন মালিক সব কিছু পরিচালনা করবেন; আপনি মডারেটর থাকবেন।', 'The new owner manages everything; you stay a moderator.')}</p>
          <select className={field} value={heir} onChange={(e) => setHeir(e.target.value)} aria-label={t('নতুন মালিক', 'New owner')}>
            <option value="">{t('একজন সদস্য বেছে নিন', 'Choose a member')}</option>
            {active.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}
          </select>
          <button type="button" disabled={!heir} className={`${smallButton} self-start`} onClick={() => setTransferring(true)}>{t('মালিকানা দিন', 'Transfer')}</button>
        </section>
      )}

      {live && (
        <section className={`${panel} border-destructive/40`} aria-labelledby="archive-h">
          <h2 id="archive-h" className="text-xl font-bold">{t('আর্কাইভ', 'Archive')}</h2>
          <p className="text-sm">{t('সদস্যরা পড়তে পারবেন, কেউ লিখতে পারবেন না। খোলা আমন্ত্রণ ও অনুরোধ বাতিল হবে। এটি আর ফেরানো যায় না।', 'Members can read but nobody can post. Open invitations and requests are cancelled. This cannot be undone.')}</p>
          <button type="button" className={`${dangerButton} self-start`} onClick={() => setArchiving(true)}>{t('আর্কাইভ করুন', 'Archive')}</button>
        </section>
      )}

      {replacing && (
        <ConfirmDialog
          title={t('নতুন লিংক বানাবেন?', 'Replace the link?')}
          description={t('পুরোনো লিংকটি আর কাজ করবে না।', 'The old link will stop working.')}
          confirm={t('নতুন লিংক', 'Replace')}
          onClose={() => setReplacing(false)}
          onConfirm={makeLink}
        />
      )}
      {transferring && (
        <ConfirmDialog
          title={t('মালিকানা দেবেন?', 'Transfer ownership?')}
          description={t('এটি আপনি নিজে ফেরাতে পারবেন না।', 'You cannot undo this yourself.')}
          confirm={t('মালিকানা দিন', 'Transfer')}
          danger
          typeToConfirm={name}
          onClose={() => setTransferring(false)}
          onConfirm={async () => {
            const updated: CommunityDetail = await transferOwnership(slug, heir, community.version, keys.keyFor(['transfer', heir, community.version]));
            replace(updated);
            cacheDrop('list:');
            navigate(`/communities/${slug}`);
          }}
        />
      )}
      {archiving && (
        <DecisionDialog
          title={t(`${name} আর্কাইভ করবেন?`, `Archive ${name}?`)}
          reasons={codes.archive ?? []}
          onClose={() => setArchiving(false)}
          onDecide={async (choice) => {
            const updated = await archiveCommunity(slug, community.version, choice.reason_code, keys.keyFor(['archive', community.version, choice.reason_code]));
            replace(updated);
            cacheDrop('list:');
          }}
        />
      )}
    </div>
  );
};
