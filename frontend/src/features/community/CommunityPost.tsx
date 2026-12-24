/** Post page `/communities/posts/:postId` (Community-Frontend 3.4). */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, newIdempotencyKey } from '../../api/client';
import { createReply, getCommunity, getPost, joinCommunity, listReplies, setAcceptedReply, type CommunityDetail, type Post, type Reply } from '../../api/community';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { EmptyState, ErrorState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { useIdempotencyKeys } from '../../hooks/useIdempotencyKeys';
import { useOnlineStatus } from '../../hooks/useNetworkState';
import { formatNumber } from '../../utils/format';
import { LIMITS, lengthProblem, textLength } from './composer';
import {
  ActionMenu,
  AuthorLine,
  bodyLang,
  CommunityGate,
  communityName,
  field,
  FreshnessLine,
  NotFoundPanel,
  OfflineNotice,
  panel,
  PostImages,
  PostKindLine,
  ReplyItem,
  ShowMore,
  Skeleton,
  StatusBanner,
  VerifiedNotice,
} from './components';
import { REPLY_POLL_MS, cacheDrop, freshReplies, isUuid, markAccepted, removeAuthor, removeById, replaceById } from './logic';
import { communityError, fieldProblem } from './text';
import { useCursorList } from './useCursorList';
import { useItemMenu } from './useItemMenu';

export const CommunityPostPage: React.FC = () => {
  const { postId = '' } = useParams();
  // A truncated or mistyped link can never be a post: say so without asking the server (#134).
  if (!isUuid(postId)) return <NotFoundPanel />;
  return <CommunityGate><PostView postId={postId} /></CommunityGate>;
};

const PostView: React.FC<{ postId: string }> = ({ postId }) => {
  const { t, language } = useLanguage();
  const { session } = useSession();
  const [post, setPost] = useState<Post | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState('');
  const [gone, setGone] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const acceptKeys = useIdempotencyKeys();
  // #214: a Verified Member who hasn't joined sees "Join {community} to reply" where the reply box would be.
  const [joinable, setJoinable] = useState<CommunityDetail | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [focusReply, setFocusReply] = useState(false);
  const joinKeys = useIdempotencyKeys();
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    getPost(postId, controller.signal).then(setPost).catch((problem) => { if (!controller.signal.aborted) setError(problem); });
    return () => controller.abort();
  }, [postId, attempt]);
  // #214: only when the post can't be replied to and the reader is verified: ask the community whether joining is open.
  const canReply = post?.actions.includes('reply') ?? true;
  const verifiedReader = session.kind === 'member' && session.verifiedMember;
  const postSlug = post?.status === 'PUBLISHED' ? post.community.slug : null;
  useEffect(() => {
    if (!postSlug || canReply || !verifiedReader) { setJoinable(null); return undefined; }
    const controller = new AbortController();
    getCommunity(postSlug, controller.signal).then((detail) => setJoinable(detail.permissions.includes('community.join') ? detail : null)).catch(() => undefined);
    return () => controller.abort();
  }, [postSlug, canReply, verifiedReader]);
  const replies = useCursorList(`replies:${postId}`, (after, signal) => listReplies(postId, after, signal));
  const { update } = replies;
  // #213: while the post is open and the tab visible, new replies arrive on their own every 25 s (and on coming back
  // to the tab). They are added at the end, below what is being read, and announced politely.
  const shown = useRef({ items: replies.items, more: replies.nextCursor !== null, loading: replies.loading });
  shown.current = { items: replies.items, more: replies.nextCursor !== null, loading: replies.loading };
  const published = post?.status === 'PUBLISHED';
  useEffect(() => {
    if (!published) return undefined;
    let controller: AbortController | null = null;
    const check = () => {
      if (document.visibilityState !== 'visible' || shown.current.loading || shown.current.more) return;
      controller?.abort();
      controller = new AbortController();
      listReplies(postId, null, controller.signal).then((page) => {
        const fresh = freshReplies(shown.current.items, shown.current.more, page);
        if (!fresh.length) return;
        update((items) => [...items, ...freshReplies(items, false, { items: fresh, next_cursor: null })]);
        setPost((current) => (current ? { ...current, reply_count: current.reply_count + fresh.length } : current));
        setLive(t(`${formatNumber(fresh.length, language)}টি নতুন উত্তর নিচে যোগ হয়েছে`, `${fresh.length} new repl${fresh.length === 1 ? 'y' : 'ies'} added below`));
      }).catch(() => undefined); // a missed check is fine; the next one tries again
    };
    const timer = window.setInterval(check, REPLY_POLL_MS);
    const back = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', back);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', back); controller?.abort(); };
  }, [postId, published, update, t, language]);
  const slug = post?.community.slug ?? null;
  const events = useMemo(() => ({
    onRemoved: (id: string) => {
      if (id === postId) setGone(true);
      else update((items) => removeById(items, id));
    },
    onChanged: (item: Post | Reply) => {
      if ('kind' in item) setPost(item);
      else update((items) => replaceById(items, item));
    },
    onAuthorBlocked: (userId: string) => {
      update((items) => removeAuthor(items, userId));
      setPost((current) => { if (current?.author.user_id === userId) setGone(true); return current; });
    },
    onNotice: setLive,
  }), [postId, update]);
  const { menuFor, dialog } = useItemMenu(slug, events);

  /** Optimistic: the label moves at once and goes back on failure (CF 10.4). */
  const accept = useCallback(async (replyId: string | null) => {
    if (!post) return;
    const before = replies.items;
    update((items) => markAccepted(items, replyId));
    setAccepting(true);
    setAcceptError(null);
    try {
      const updated = await setAcceptedReply(post.id, replyId, post.version, acceptKeys.keyFor([post.id, replyId, post.version]));
      cacheDrop('feed:');
      setPost(updated);
    } catch (problem) {
      update(() => before);
      setAcceptError(communityError(t, problem));
      if (problem instanceof ApiError && (problem.code === 'EDIT_CONFLICT' || problem.code === 'STALE_VERSION')) setAttempt((n) => n + 1);
    } finally {
      setAccepting(false);
    }
  }, [post, replies.items, update, acceptKeys, t]);

  if (error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND')) return <NotFoundPanel />;
  if (error) return <ErrorState error={error} onRetry={() => setAttempt((n) => n + 1)} />;
  if (!post) return <div className="max-w-3xl"><Skeleton count={1} height="h-64" /></div>;
  if (gone) {
    return (
      <div className="max-w-3xl flex flex-col gap-3">
        <Notice tone="info">{live || t('এই পোস্টটি আর দেখা যাচ্ছে না।', 'This post is no longer shown.')}</Notice>
        <Link to={`/communities/${post.community.slug}`} className="underline">{t('কমিউনিটিতে ফিরুন', 'Back to the community')}</Link>
      </div>
    );
  }
  const canAccept = post.actions.includes('accept_answer');
  const acceptedReply = replies.items.find((r) => r.id === post.accepted_reply_id && r.is_accepted);
  const verified = session.kind === 'member' && session.verifiedMember;
  const join = async () => {
    setJoining(true); setJoinError(null);
    try {
      await joinCommunity(post.community.slug, joinKeys.keyFor(['join', post.community.slug]));
      cacheDrop('list:');
      const fresh = await getPost(post.id);
      setPost(fresh); setJoinable(null); setFocusReply(true);
      setLive(t(`আপনি ${communityName(language, post.community)}-এ যোগ দিয়েছেন। এখন উত্তর লিখতে পারেন।`, `You joined ${communityName(language, post.community)}. You can reply now.`));
    } catch (problem) {
      setJoinError(communityError(t, problem));
    } finally { setJoining(false); }
  };
  // #212: the accepted answer is pinned once above the replies, with its own menu and Unaccept, and left out of the list.
  const others = acceptedReply ? replies.items.filter((reply) => reply.id !== acceptedReply.id) : replies.items;
  const replyItem = (reply: Reply, pinned = false) => (
    <ReplyItem
      reply={reply}
      pinned={pinned} // under its own "Accepted answer" heading, so no second badge
      menu={menuFor(reply)}
      accept={canAccept && reply.status === 'PUBLISHED' ? {
        label: reply.is_accepted ? t('গৃহীত উত্তর বাতিল', 'Unaccept') : t('উত্তর হিসেবে গ্রহণ', 'Accept as answer'),
        busy: accepting,
        onClick: () => void accept(reply.is_accepted ? null : reply.id),
      } : undefined}
    />
  );
  return (
    <div className="max-w-3xl flex flex-col gap-4 pb-12">
      <p className="sr-only" aria-live="polite">{live}</p>
      <Link to={`/communities/${post.community.slug}`} className="underline self-start">{communityName(language, post.community)}</Link>
      <StatusBanner post={post} />
      <article className={panel}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <PostKindLine post={post} />
            <h1 className="font-title text-2xl font-bold">{post.title ?? t('(শিরোনাম মুছে ফেলা)', '(title removed)')}</h1>
          </div>
          <ActionMenu actions={menuFor(post)} label={t('আরও কাজ', 'More actions')} />
        </div>
        {post.observed_on && post.freshness && <FreshnessLine observedOn={post.observed_on} freshness={post.freshness} />}
        <AuthorLine author={post.author} at={post.published_at ?? post.created_at} />
        <p lang={bodyLang(post.language)} className="whitespace-pre-line">{post.body ?? t('এই লেখাটি আর নেই।', 'This text is no longer available.')}</p>
        <PostImages postId={post.id} media={post.media} mode="page" />
      </article>
      {acceptedReply && (
        <section aria-labelledby="accepted-h" className="flex flex-col gap-2">
          <h2 id="accepted-h" className="font-semibold">{t('গৃহীত উত্তর', 'Accepted answer')}</h2>
          {replyItem(acceptedReply, true)}
        </section>
      )}
      <OfflineNotice />
      <section aria-labelledby="replies-h" className="flex flex-col gap-3">
        <h2 id="replies-h" className="text-xl font-bold">{acceptedReply ? t('অন্য উত্তর', 'Other replies') : t('উত্তর', 'Replies')}</h2>
        {acceptError && <Notice tone="error">{acceptError}</Notice>}
        {replies.loading && <Skeleton count={2} height="h-24" />}
        {replies.error !== null && !replies.loading && <ErrorState error={replies.error} onRetry={replies.reload} />}
        {!replies.loading && !replies.error && others.length === 0 && (acceptedReply
          ? <p className="text-sm text-muted-foreground">{t('এখনো অন্য কোনো উত্তর নেই।', 'No other replies yet.')}</p>
          : <EmptyState title={t('এখনো কোনো উত্তর নেই', 'No replies yet')} />)}
        <ol className="flex flex-col gap-3">
          {others.map((reply) => <li key={reply.id}>{replyItem(reply)}</li>)}
        </ol>
        <ShowMore visible={replies.nextCursor !== null} busy={replies.loadingMore} error={replies.moreError} onMore={replies.loadMore} shown={replies.items.length} />
      </section>
      {post.actions.includes('reply') ? (
        <ReplyForm postId={post.id} autoFocus={focusReply} onCreated={(reply) => { update((items) => [...items, reply]); setPost({ ...post, reply_count: post.reply_count + 1 }); setLive(t('উত্তর পাঠানো হয়েছে।', 'Reply posted.')); }} />
      ) : post.status === 'PUBLISHED' && !verified ? (
        <VerifiedNotice />
      ) : post.status === 'PUBLISHED' && joinable ? (
        <section aria-labelledby="join-to-reply-h" className={`${panel} flex flex-col gap-2`}>
          <h2 id="join-to-reply-h" className="font-semibold">{t(`উত্তর দিতে ${communityName(language, post.community)}-এ যোগ দিন`, `Join ${communityName(language, post.community)} to reply`)}</h2>
          <p className="text-sm text-muted-foreground">{t('সদস্যরা উত্তর দিতে পারেন। যোগ দিলে আপনি এই পাতাতেই থাকবেন।', 'Members can reply. You stay on this post after joining.')}</p>
          {joinError && <Notice tone="error">{joinError}</Notice>}
          <button type="button" disabled={joining} className={`${primaryButtonClass} px-4 self-start`} onClick={() => void join()}>{joining ? t('যোগ দেওয়া হচ্ছে…', 'Joining…') : t('যোগ দিন', 'Join')}</button>
        </section>
      ) : null}
      {dialog}
    </div>
  );
};

const ReplyForm: React.FC<{ postId: string; autoFocus?: boolean; onCreated: (reply: Reply) => void }> = ({ postId, autoFocus = false, onCreated }) => {
  const { t } = useLanguage();
  const online = useOnlineStatus();
  const keys = useIdempotencyKeys();
  const [text, setText] = useState('');
  const [clientId, setClientId] = useState(newIdempotencyKey);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const wrong = lengthProblem(text, LIMITS.reply);
    if (wrong) {
      setProblem(fieldProblem(t, wrong));
      return;
    }
    const body = { body: text.normalize('NFC').trim(), client_id: clientId };
    setBusy(true);
    setProblem(null);
    try {
      const reply = await createReply(postId, body, keys.keyFor(body));
      cacheDrop('feed:'); // the feed card shows the reply count
      onCreated(reply);
      setText('');
      setClientId(newIdempotencyKey());
      keys.reset();
    } catch (error) {
      setProblem(communityError(t, error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className={panel} onSubmit={(e) => void send(e)} noValidate>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('আপনার উত্তর', 'Your reply')}</span>
        <textarea autoFocus={autoFocus} className={field} rows={4} value={text} aria-invalid={Boolean(problem)} aria-describedby="reply-count" onChange={(e) => setText(e.target.value)} />
        <span id="reply-count" className="text-xs text-muted-foreground">{textLength(text)}/{LIMITS.reply[1]}</span>
      </label>
      {problem && <Notice tone="error">{problem}</Notice>}
      <button type="submit" disabled={busy || !online} className={`${primaryButtonClass} px-5 self-start`}>{busy ? t('পাঠানো হচ্ছে…', 'Sending…') : t('উত্তর দিন', 'Reply')}</button>
    </form>
  );
};
