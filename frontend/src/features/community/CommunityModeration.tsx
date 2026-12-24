/**
 * Moderation `/communities/:slug/moderation` (Community-Frontend 3.11): the queue and join requests. Each item shows
 * exactly the decisions the server lists for it; reporters are never named here (CB 5.4.1).
 */

import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import {
  decide,
  decideJoinRequest,
  getQueue,
  isPost,
  listJoinRequests,
  type ContentDecision,
  type JoinRequest,
  type QueueItem,
  type QueueReason,
  type ReasonCode,
} from '../../api/community';
import { Notice } from '../../components/auth/AccountUi';
import { EmptyState, ErrorState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { useIdempotencyKeys } from '../../hooks/useIdempotencyKeys';
import { formatNumber, formatTimestamp } from '../../utils/format';
import { AuthorLine, chip, CommunityGate, communityName, FreshnessLine, NotFoundPanel, panel, PostImages, PostKindLine, ShowMore, Skeleton, smallButton } from './components';
import { useCommunity } from './CommunityPages';
import { DecisionDialog } from './dialogs';
import { cacheDrop, removeById } from './logic';
import { confirmLabel, decidedMessage, decisionLabel, FLAG_LABEL, heldBecause, PUNITIVE_DECISIONS, QUEUE_REASON_LABEL, reportReasonLabel, STATUS_LABEL } from './text';
import { useCursorList } from './useCursorList';

export const ModerationPage: React.FC = () => {
  const { slug = '' } = useParams();
  return <CommunityGate><Moderation slug={slug} /></CommunityGate>;
};

const REASONS: (QueueReason | '')[] = ['', 'PRE_MODERATION', 'REPORTED', 'AUTO_HIDDEN'];
const SERIOUS = new Set(['privacy', 'harassment', 'safety_misinformation']);

const Moderation: React.FC<{ slug: string }> = ({ slug }) => {
  const { t, language } = useLanguage();
  const { community, error, reload } = useCommunity(slug);
  const [picked, setPicked] = useState<'queue' | 'joins' | null>(null);
  // #216: the opening tab is chosen once, from the first counts; later count changes never switch it.
  const firstCounts = community?.pending_counts ?? null;
  const opening: 'queue' | 'joins' = community?.kind === 'PRIVATE' && firstCounts && firstCounts.queue === 0 && firstCounts.join_requests > 0 ? 'joins' : 'queue';
  useEffect(() => { if (community && picked === null) setPicked(opening); }, [community, picked, opening]);
  if (error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND')) return <NotFoundPanel />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!community) return <Skeleton count={3} />;
  if (!community.permissions.includes('community.moderate')) return <NotFoundPanel back={`/communities/${slug}`} />;
  // #216: each tab shows its own count, and the page opens on the first tab with work in it.
  const counts = { queue: community.pending_counts?.queue ?? 0, joins: community.kind === 'PRIVATE' ? community.pending_counts?.join_requests ?? 0 : 0 };
  const tab = picked ?? opening;
  const tabLabel = (words: string, count: number) => `${words} (${formatNumber(count, language)})`;
  return (
    <div className="max-w-3xl flex flex-col gap-4 pb-12">
      <Link to={`/communities/${slug}`} className="underline self-start">{communityName(language, community)}</Link>
      <h1 className="text-3xl font-bold">{t('মডারেশন', 'Moderation')}</h1>
      {/* #241: a tab list holds only tabs, so the Members link sits beside it. */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex flex-wrap gap-2">
          <button type="button" role="tab" id="mod-tab-queue" aria-controls="mod-panel" aria-selected={tab === 'queue'} className={chip(tab === 'queue')} onClick={() => setPicked('queue')}>{tabLabel(t('পর্যালোচনা', 'Queue'), counts.queue)}</button>
          {community.kind === 'PRIVATE' && <button type="button" role="tab" id="mod-tab-joins" aria-controls="mod-panel" aria-selected={tab === 'joins'} className={chip(tab === 'joins')} onClick={() => setPicked('joins')}>{tabLabel(t('যোগ দেওয়ার অনুরোধ', 'Join requests'), counts.joins)}</button>}
        </div>
        <Link to={`/communities/${slug}/members`} className={smallButton}>{t('সদস্য', 'Members')}</Link>
      </div>
      <div role="tabpanel" id="mod-panel" aria-labelledby={`mod-tab-${tab}`}>
        {tab === 'queue' ? <Queue slug={slug} onDecided={reload} /> : <JoinRequests slug={slug} onDecided={reload} />}
      </div>
    </div>
  );
};

const Queue: React.FC<{ slug: string; onDecided: () => void }> = ({ slug, onDecided }) => {
  const { t, language } = useLanguage();
  const keys = useIdempotencyKeys();
  const [reason, setReason] = useState<QueueReason | ''>('');
  const [codes, setCodes] = useState<Record<string, ReasonCode[]>>({});
  const queue = useCursorList(`queue:${slug}:${reason}`, async (after, signal) => {
    const page = await getQueue(slug, reason || null, after, signal);
    setCodes(page.reason_codes);
    return page;
  });
  const [deciding, setDeciding] = useState<{ item: QueueItem; decision: ContentDecision } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = async (item: QueueItem, decision: ContentDecision, choice: { reason_code: string; note: string | null }) => {
    const body = { decision, reason_code: choice.reason_code, note: choice.note, expected_version: item.version };
    try {
      await decide(slug, item.target_kind, item.id, body, keys.keyFor([item.id, body]));
    } catch (problem) {
      if (problem instanceof ApiError && ['EDIT_CONFLICT', 'STALE_VERSION', 'INVALID_TRANSITION'].includes(problem.code)) {
        setNotice(t('অন্য কেউ এর মধ্যে এটি নিয়ে সিদ্ধান্ত নিয়েছেন।', 'Someone else already decided this.'));
        queue.reload();
        return;
      }
      throw problem;
    }
    queue.update((items) => removeById(items, item.id));
    onDecided(); // the tab counts
    cacheDrop(`feed:${slug}`);
    cacheDrop(`detail:${slug}`);
    const serious = item.reports.some((r) => SERIOUS.has(r.reason));
    // #215: say what was decided, on which post, and why.
    const reasonCode = codes[decision.toLowerCase()]?.find((code) => code.code === choice.reason_code);
    const said = decidedMessage(t, decision, isPost(item.content) ? item.content.title : null, reasonCode, language);
    setNotice(serious && decision === 'RESTORE'
      ? `${said} ${t('গুরুতর রিপোর্ট বলে অভিযাত্রীর স্টাফও এটি দেখবেন।', 'Because the report is serious, Abhijatri staff will also look at it.')}`
      : said);
  };
  return (
    <section className="flex flex-col gap-3" aria-labelledby="queue-h">
      <h2 id="queue-h" className="sr-only">{t('পর্যালোচনার তালিকা', 'Queue')}</h2>
      <div role="radiogroup" aria-label={t('কারণ', 'Reason')} className="flex gap-2 overflow-x-auto pb-1">
        {REASONS.map((r) => (
          <button key={r || 'all'} type="button" role="radio" aria-checked={reason === r} className={chip(reason === r)} onClick={() => setReason(r)}>
            {r ? t(QUEUE_REASON_LABEL[r][0], QUEUE_REASON_LABEL[r][1]) : t('সব', 'All')}
          </button>
        ))}
      </div>
      {notice && <Notice tone="info">{notice}</Notice>}
      {queue.loading && <Skeleton count={3} height="h-48" />}
      {queue.error !== null && !queue.loading && <ErrorState error={queue.error} onRetry={queue.reload} />}
      {!queue.loading && !queue.error && queue.items.length === 0 && <EmptyState title={t('পর্যালোচনার কিছু নেই', 'Nothing to review')} />}
      <ol className="flex flex-col gap-3">
        {queue.items.map((item) => {
          const content = item.content;
          const reported = item.reports.length > 0;
          const held = heldBecause(item);
          return (
            <li key={item.id}>
              <article className={panel}>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span>{item.target_kind === 'POST' ? t('পোস্ট', 'Post') : t('উত্তর', 'Reply')}</span>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold">{t(QUEUE_REASON_LABEL[item.reason][0], QUEUE_REASON_LABEL[item.reason][1])}</span>
                  {/* #215: one status chip: the content's own status only when it says something the reason doesn't. */}
                  {t(...STATUS_LABEL[content.status]) !== t(...QUEUE_REASON_LABEL[item.reason]) && <span className="rounded-full border px-2 py-0.5">{t(STATUS_LABEL[content.status][0], STATUS_LABEL[content.status][1])}</span>}
                  {held.length > 0 && <span className="text-muted-foreground">{t('কারণ:', 'Held because:')}</span>}
                  {held.map((pair) => <span key={pair[1]} className="rounded-full border border-amber-600 px-2 py-0.5 text-amber-800 dark:text-amber-300">{t(...pair)}</span>)}
                  {item.flags.filter((f) => f !== 'PHONE_NUMBER').map((f) => <span key={f} className="rounded-full border border-amber-600 px-2 py-0.5 text-amber-800 dark:text-amber-300">{FLAG_LABEL[f] ? t(FLAG_LABEL[f][0], FLAG_LABEL[f][1]) : f}</span>)}
                </p>
                {isPost(content) ? (
                  <>
                    <PostKindLine post={content} />
                    <h3 className="font-title text-lg font-bold">{content.title}</h3>
                    {content.observed_on && content.freshness && <FreshnessLine observedOn={content.observed_on} freshness={content.freshness} />}
                    <p className="whitespace-pre-line">{content.body}</p>
                    <PostImages postId={content.id} media={content.media} mode="page" />
                  </>
                ) : (
                  <>
                    <p className="whitespace-pre-line">{content.body}</p>
                    <Link to={`/communities/posts/${content.post_id}`} className="text-sm underline self-start">{t('পোস্টটি দেখুন', 'Open the post')}</Link>
                  </>
                )}
                <AuthorLine author={content.author} at={content.created_at} />
                {reported && (
                  <ul className="flex flex-col gap-1 rounded-xl bg-muted p-3 text-sm">
                    {item.reports.map((r) => (
                      <li key={r.id}><strong>{reportReasonLabel(t, r.reason)}</strong> · {formatTimestamp(r.created_at, language)}{r.details ? <><br /><span className="whitespace-pre-line">{r.details}</span></> : null}</li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap gap-2">
                  {item.decisions.map((d) => (
                    <button key={d} type="button" className={d === 'DELETE' || d === 'REJECT' ? `${smallButton} text-error-alert` : smallButton} onClick={() => setDeciding({ item, decision: d })}>
                      {decisionLabel(t, d, content.status, reported)}
                    </button>
                  ))}
                  {item.decisions.length === 0 && <span className="text-sm text-muted-foreground">{t('নিজের লেখায় আপনি সিদ্ধান্ত নিতে পারবেন না।', "You can't decide on your own content.")}</span>}
                </div>
              </article>
            </li>
          );
        })}
      </ol>
      <ShowMore visible={queue.nextCursor !== null} busy={queue.loadingMore} error={queue.moreError} onMore={queue.loadMore} shown={queue.items.length} />
      {deciding && (
        <DecisionDialog
          title={decisionLabel(t, deciding.decision, deciding.item.content.status, deciding.item.reports.length > 0)}
          reasons={codes[deciding.decision.toLowerCase()] ?? []}
          noteForAuthor
          danger={PUNITIVE_DECISIONS.has(deciding.decision)}
          confirmLabel={PUNITIVE_DECISIONS.has(deciding.decision) ? confirmLabel(t, deciding.decision, deciding.item.target_kind) : undefined}
          onClose={() => setDeciding(null)}
          onDecide={(choice) => run(deciding.item, deciding.decision, choice)}
        />
      )}
    </section>
  );
};

const JoinRequests: React.FC<{ slug: string; onDecided: () => void }> = ({ slug, onDecided }) => {
  const { t, language } = useLanguage();
  const keys = useIdempotencyKeys();
  const list = useCursorList(`joins:${slug}`, (after, signal) => listJoinRequests(slug, after, signal));
  const [codes, setCodes] = useState<Record<string, ReasonCode[]>>({});
  const [deciding, setDeciding] = useState<{ request: JoinRequest; decision: 'APPROVE_JOIN' | 'REJECT_JOIN' } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getQueue(slug, null, null, controller.signal).then((page) => setCodes(page.reason_codes)).catch(() => undefined);
    return () => controller.abort();
  }, [slug]);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="joins-h">
      <h2 id="joins-h" className="sr-only">{t('যোগ দেওয়ার অনুরোধ', 'Join requests')}</h2>
      {list.loading && <Skeleton count={2} height="h-24" />}
      {list.error !== null && !list.loading && <ErrorState error={list.error} onRetry={list.reload} />}
      {!list.loading && !list.error && list.items.length === 0 && <EmptyState title={t('কোনো অনুরোধ নেই', 'No requests')} />}
      <ul className="flex flex-col gap-3">
        {list.items.map((r) => (
          <li key={r.id} className={panel}>
            <strong>{r.user.display_name}</strong>
            {r.message && <p className="whitespace-pre-line">{r.message}</p>}
            <span className="text-sm text-muted-foreground">{formatTimestamp(r.created_at, language)}</span>
            <div className="flex gap-2">
              <button type="button" className={smallButton} onClick={() => setDeciding({ request: r, decision: 'APPROVE_JOIN' })}>{t('অনুমোদন', 'Approve')}</button>
              <button type="button" className={`${smallButton} text-error-alert`} onClick={() => setDeciding({ request: r, decision: 'REJECT_JOIN' })}>{t('প্রত্যাখ্যান', 'Reject')}</button>
            </div>
          </li>
        ))}
      </ul>
      <ShowMore visible={list.nextCursor !== null} busy={list.loadingMore} error={list.moreError} onMore={list.loadMore} shown={list.items.length} />
      {deciding && (
        <DecisionDialog
          title={deciding.decision === 'APPROVE_JOIN' ? t(`${deciding.request.user.display_name}-কে নেবেন?`, `Approve ${deciding.request.user.display_name}?`) : t('অনুরোধ প্রত্যাখ্যান', 'Reject the request')}
          reasons={codes[deciding.decision.toLowerCase()] ?? []}
          danger={deciding.decision === 'REJECT_JOIN'}
          confirmLabel={deciding.decision === 'REJECT_JOIN' ? confirmLabel(t, 'REJECT_JOIN') : undefined}
          onClose={() => setDeciding(null)}
          onDecide={async (choice) => {
            const body = { decision: deciding.decision, reason_code: choice.reason_code, note: choice.note };
            await decideJoinRequest(deciding.request.id, body, keys.keyFor([deciding.request.id, body]));
            list.update((items) => removeById(items, deciding.request.id));
            cacheDrop(`detail:${slug}`);
            onDecided();
          }}
        />
      )}
    </section>
  );
};

