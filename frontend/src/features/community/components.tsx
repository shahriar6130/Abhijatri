/**
 * Shared Community pieces (Community-Frontend 4.3). Presentation only: they take API objects and callbacks; pages fetch.
 * All user text is rendered as React text, never as HTML (CF 11).
 */

import React, { memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, CheckCircle2, ChevronDown, ImageIcon, Lock, MessageSquare, MoreHorizontal } from 'lucide-react';
import { getPhoto, isPost, type Author, type CommunitySummary, type Freshness, type Post, type PostMedia, type Reply } from '../../api/community';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { DecisionDetails } from '../../components/common/DecisionDetails';
import { SignInLink } from '../../components/common/SignInLink';
import { LoadingState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { useImagePolicy, useOnlineStatus } from '../../hooks/useNetworkState';
import { formatCalendarDate, formatNumber, formatTimestamp, pick } from '../../utils/format';
import { ageWords } from './logic';
import { KIND_LABEL, POST_KIND_LABEL, ROLE_LABEL, STATUS_LABEL, SUBJECT_LABEL } from './text';

export const panel = 'tonal-card p-5 flex flex-col gap-3';
export const field = 'w-full rounded-xl border border-surface-muted/40 bg-white/70 dark:bg-dark-surface-2 px-3 py-2.5 text-sm min-h-11';
export const chip = (active: boolean) => `rounded-full px-4 min-h-11 text-sm ${active ? 'bg-primary text-primary-foreground font-semibold' : 'border border-surface-muted/40'}`;
export const smallButton = 'inline-flex items-center gap-1 rounded-lg border border-surface-muted/40 px-3 min-h-11 text-sm hover:border-primary disabled:opacity-50';
export const dangerButton = 'inline-flex items-center gap-1 rounded-lg bg-destructive dark:bg-[oklch(0.577_0.245_27.325)] text-white px-4 min-h-11 text-sm font-semibold disabled:opacity-50';

/* ---------- gates ---------- */

/** Guests see a sign-in panel on every community page (CM 3); members see the page. */
export const CommunityGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, status } = useSession();
  const { t } = useLanguage();
  if (status === 'loading') return <LoadingState />;
  if (session.kind !== 'member') {
    return (
      <div className={`${panel} max-w-xl`}>
        <h1 className="text-2xl font-bold">{t('কমিউনিটি', 'Community')}</h1>
        <p>{t('কমিউনিটি পড়তে ও লিখতে সাইন ইন করুন।', 'Sign in to read and write in the Community.')}</p>
        <SignInLink className={`${primaryButtonClass} px-5 self-start`}>{t('সাইন ইন করুন', 'Sign in')}</SignInLink>
      </div>
    );
  }
  return <>{children}</>;
};

export const VerifiedNotice: React.FC = () => {
  const { t } = useLanguage();
  return (
    <Notice tone="info">
      {t('লিখতে হলে ভেরিফায়েড মেম্বার হতে হবে। ', 'Posting needs Verified Member status. ')}
      <Link to="/verify" className="underline font-semibold">{t('যাচাই করুন', 'Get verified')}</Link>
    </Notice>
  );
};

export const OfflineNotice: React.FC = () => {
  const online = useOnlineStatus();
  const { t } = useLanguage();
  if (online) return null;
  return <Notice tone="info">{t('আপনি অফলাইন। কমিউনিটির জন্য সংযোগ লাগে।', "You're offline. Community needs a connection.")}</Notice>;
};

/** A private community the person cannot read looks exactly like a missing one (CM 2). */
export const NotFoundPanel: React.FC<{ back?: string }> = ({ back = '/communities' }) => {
  const { t } = useLanguage();
  return (
    <div className={`${panel} max-w-xl`}>
      <h1 className="text-2xl font-bold">{t('খুঁজে পাওয়া যায়নি', 'Not found')}</h1>
      <p>{t('এটি নেই, অথবা আর দেখা যায় না।', 'This was not found or is no longer available.')}</p>
      <Link to={back} className="underline font-semibold">{t('কমিউনিটিতে ফিরে যান', 'Back to Community')}</Link>
    </div>
  );
};

export const Skeleton: React.FC<{ count?: number; height?: string }> = ({ count = 3, height = 'h-32' }) => (
  <ul aria-hidden="true" className="flex flex-col gap-3">
    {Array.from({ length: count }, (_, i) => <li key={i} className={`${height} rounded-2xl bg-muted animate-pulse`} />)}
  </ul>
);

export const ShowMore: React.FC<{ visible: boolean; busy: boolean; error: unknown; onMore: () => void; shown: number }> = ({ visible, busy, error, onMore, shown }) => {
  const { t, language } = useLanguage();
  if (!visible && !error) return null;
  return (
    <div className="flex flex-col items-center gap-2">
      <span id="community-shown" className="sr-only">{t(`${formatNumber(shown, language)}টি দেখানো হচ্ছে`, `Showing ${shown}`)}</span>
      {Boolean(error) && <p className="text-sm text-error-alert">{t('আর লোড করা গেল না।', "Couldn't load more.")}</p>}
      <button type="button" className={smallButton} disabled={busy} aria-describedby="community-shown" onClick={onMore}>
        {busy ? t('লোড হচ্ছে…', 'Loading…') : error ? t('আবার চেষ্টা করুন', 'Try again') : t('আরও দেখুন', 'Show more')}
      </button>
    </div>
  );
};

/* ---------- small labels ---------- */

export const KindBadge: React.FC<{ kind: CommunitySummary['kind'] }> = ({ kind }) => {
  const { t } = useLanguage();
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-surface-muted/40 px-2 py-0.5 text-xs">
      {kind === 'PRIVATE' && <Lock aria-hidden="true" className="size-3" />}
      {t(KIND_LABEL[kind][0], KIND_LABEL[kind][1])}
    </span>
  );
};

export const MembershipChip: React.FC<{ community: CommunitySummary }> = ({ community }) => {
  const { t } = useLanguage();
  const mine = community.my_membership;
  if (!mine || (mine.status !== 'ACTIVE' && mine.status !== 'MUTED')) return null;
  const label = mine.status === 'MUTED' ? (['চুপ করানো', 'Muted'] as const) : ROLE_LABEL[mine.role];
  return <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold">{t(label[0], label[1])}</span>;
};

export const communityName = (language: 'bn' | 'en', c: { name_bn: string | null; name_en: string | null }) => pick(language, c.name_bn, c.name_en);

export const CommunityCard = memo(function CommunityCard({ community }: { community: CommunitySummary }) {
  const { t, language } = useLanguage();
  return (
    <Link to={`/communities/${community.slug}`} className={`${panel} h-full hover:border-primary`}>
      <span className="flex flex-wrap items-center gap-2">
        <strong className="text-lg">{communityName(language, community)}</strong>
        <KindBadge kind={community.kind} />
        <MembershipChip community={community} />
        {community.status === 'ARCHIVED' && <span className="rounded-full border px-2 py-0.5 text-xs">{t('আর্কাইভ করা', 'Archived')}</span>}
      </span>
      {community.destination && <span className="text-sm">{pick(language, community.destination.name_bn, community.destination.name_en)}</span>}
      {(community.description_bn || community.description_en) && <span className="text-sm text-muted-foreground line-clamp-1">{pick(language, community.description_bn, community.description_en)}</span>}
      <span className="text-sm text-muted-foreground">{t(`${formatNumber(community.member_count, language)} জন সদস্য`, `${community.member_count} member${community.member_count === 1 ? '' : 's'}`)}</span>
    </Link>
  );
});

export const AuthorLine: React.FC<{ author: Author; at: string | null }> = ({ author, at }) => {
  const { t, language } = useLanguage();
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <span className="font-semibold text-foreground">{author.user_id === null ? t('মুছে ফেলা সদস্য', 'Deleted member') : author.display_name}</span>
      {author.is_you && <span>({t('আপনি', 'You')})</span>}
      {author.verified_member && <span className="inline-flex items-center gap-1"><BadgeCheck aria-hidden="true" className="size-4 text-primary" />{t('ভেরিফায়েড মেম্বার', 'Verified Member')}</span>}
      {author.reviewed_this_place && <span title={t('এই গন্তব্যের একটি প্রকাশিত রিভিউ আছে', 'Has a published review of this destination')}>{t('এখানকার রিভিউ লিখেছেন', 'Reviewed this place')}</span>}
      {at && <time dateTime={at}>{formatTimestamp(at, language)}</time>}
    </p>
  );
};

/** "Seen on {date} · {age}", with a worded amber badge when stale: never styled as current (CM 1.1). */
export const FreshnessLine: React.FC<{ observedOn: string; freshness: Freshness }> = ({ observedOn, freshness }) => {
  const { t, language } = useLanguage();
  return (
    <p className={`flex flex-wrap items-center gap-2 text-sm ${freshness.stale ? 'text-muted-foreground' : ''}`}>
      <span>{t('দেখা গেছে', 'Seen on')} <time dateTime={observedOn}>{formatCalendarDate(observedOn, language)}</time> · {ageWords(t, language, freshness)}</span>
      {freshness.stale && (
        <span className="rounded-full border border-amber-600 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-400 dark:text-amber-300">
          {t('পুরোনো হতে পারে', 'May be out of date')}
        </span>
      )}
    </p>
  );
};

export const PostKindLine: React.FC<{ post: Post }> = ({ post }) => {
  const { t } = useLanguage();
  const kind = POST_KIND_LABEL[post.kind];
  const subject = post.report_subject ? SUBJECT_LABEL[post.report_subject] : null;
  return (
    <span className="text-xs font-semibold uppercase tracking-wide text-primary">
      {t(kind[0], kind[1])}{subject ? ` · ${t(subject[0], subject[1])}` : ''}
    </span>
  );
};

export const bodyLang = (language: Post['language']) => (language === 'BN' ? 'bn' : language === 'EN' ? 'en' : undefined);

/* ---------- action menu: a disclosure, so it works by keyboard and touch alike ---------- */

export interface MenuAction { label: string; onSelect: () => void; danger?: boolean }

export const ActionMenu: React.FC<{ actions: MenuAction[]; label: string }> = ({ actions, label }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (actions.length === 0) return null;
  return (
    <div ref={box} className="relative" onKeyDown={(e) => { if (e.key === 'Escape' && open) { setOpen(false); trigger.current?.focus(); } }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-label={label} className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted" onClick={() => setOpen(!open)}>
        <MoreHorizontal aria-hidden="true" className="size-5" />
      </button>
      {open && (
        <ul className="absolute right-0 z-20 mt-1 min-w-52 rounded-xl border bg-background p-1 shadow-lg">
          {actions.map((action) => (
            <li key={action.label}>
              <button type="button" className={`w-full rounded-lg px-3 min-h-11 text-left text-sm hover:bg-muted ${action.danger ? 'text-error-alert' : ''}`} onClick={() => {
                // #239: the chosen item disappears with the menu; focus goes back to the More button first, so a dialog
                // opened by the action returns focus there when it closes (Escape or Cancel).
                trigger.current?.focus();
                setOpen(false);
                action.onSelect();
              }}>
                {action.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/* ---------- post card ---------- */

export const PostCard = memo(function PostCard({ post, menu }: { post: Post; menu: MenuAction[] }) {
  const { t, language } = useLanguage();
  const long = (post.body ?? '').length > 280;
  return (
    <article className={`${panel} [content-visibility:auto] [contain-intrinsic-size:auto_220px]`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <PostKindLine post={post} />
          <h2 className="font-title text-lg font-bold line-clamp-2"><Link to={`/communities/posts/${post.id}`} className="hover:underline">{post.title}</Link></h2>
        </div>
        <ActionMenu actions={menu} label={t('আরও কাজ', 'More actions')} />
      </div>
      {post.observed_on && post.freshness && <FreshnessLine observedOn={post.observed_on} freshness={post.freshness} />}
      {post.status !== 'PUBLISHED' && <span className="self-start rounded-full border px-2 py-0.5 text-xs">{t(STATUS_LABEL[post.status][0], STATUS_LABEL[post.status][1])}</span>}
      <p lang={bodyLang(post.language)} className="whitespace-pre-line">{long ? `${(post.body ?? '').slice(0, 280)}…` : post.body}</p>
      {long && <Link to={`/communities/posts/${post.id}`} className="self-start underline text-sm">{t('পুরোটা পড়ুন', 'Read more')}</Link>}
      {post.media.length > 0 && <PostImages postId={post.id} media={post.media} mode="card" />}
      <AuthorLine author={post.author} at={post.published_at ?? post.created_at} />
      <p className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1"><MessageSquare aria-hidden="true" className="size-4" />{t(`${formatNumber(post.reply_count, language)}টি উত্তর`, `${post.reply_count} repl${post.reply_count === 1 ? 'y' : 'ies'}`)}</span>
        {post.accepted_reply_id && <span className="inline-flex items-center gap-1 text-primary font-semibold"><CheckCircle2 aria-hidden="true" className="size-4" />{t('উত্তর মিলেছে', 'Answered')}</span>}
      </p>
    </article>
  );
});

export const ReplyItem = memo(function ReplyItem({ reply, menu, accept, pinned = false }: { reply: Reply; menu: MenuAction[]; accept?: { label: string; onClick: () => void; busy: boolean }; pinned?: boolean }) {
  const { t } = useLanguage();
  return (
    <article className={`${panel} ${reply.is_accepted ? 'border-primary' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <AuthorLine author={reply.author} at={reply.published_at ?? reply.created_at} />
        <ActionMenu actions={menu} label={t('আরও কাজ', 'More actions')} />
      </div>
      {reply.is_accepted && !pinned && <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary"><CheckCircle2 aria-hidden="true" className="size-4" />{t('গৃহীত উত্তর', 'Accepted answer')}</span>}
      {reply.status !== 'PUBLISHED' && <span className="self-start rounded-full border px-2 py-0.5 text-xs">{t(STATUS_LABEL[reply.status][0], STATUS_LABEL[reply.status][1])}</span>}
      <p className="whitespace-pre-line">{reply.body ?? t('এই লেখাটি আর নেই।', 'This text is no longer available.')}</p>
      {accept && <button type="button" className={`${smallButton} self-start`} disabled={accept.busy} onClick={accept.onClick}>{accept.label}</button>}
    </article>
  );
});

/** The reason and the moderator's note, in words (#208). Nothing when no decision stands. */
export const PostDecision: React.FC<{ post: Post }> = ({ post: { decision } }) =>
  decision ? <DecisionDetails about={{ decision: decision.decision, reason: decision.reason ?? null, note: decision.note ?? null }} /> : null;

/** The author's own post that is not public: why, and what can be done (CF 3.4). */
export const StatusBanner: React.FC<{ post: Post }> = ({ post }) => {
  const { t, language } = useLanguage();
  if (!post.author.is_you || post.status === 'PUBLISHED') return null;
  const until = post.decision?.appeal_until;
  const appeal = until ? (
    <> {t(`${formatTimestamp(until, language)} পর্যন্ত আপিল করতে পারেন।`, `You can appeal until ${formatTimestamp(until, language)}.`)} <Link to="/account/appeals" className="underline font-semibold">{t('আপিল', 'Appeal')}</Link></>
  ) : null;
  const words: Record<string, React.ReactNode> = {
    PENDING: t('একজন মডারেটরের অপেক্ষায়। এখনো সম্পাদনা করতে পারেন। প্রথম কয়েকটি পোস্ট, ছবিসহ পোস্ট, আর নিরাপত্তা বা বন্ধ থাকার খবর আগে দেখা হয়।', 'Waiting for a moderator. You can still edit it. First posts, posts with photos, and safety or closure reports are checked first.'),
    REJECTED: <>{t('প্রকাশ করা হয়নি।', 'Not published.')}{appeal}</>,
    HIDDEN: post.decision?.decision === 'HIDE'
      ? <>{t('একজন মডারেটর এটি লুকিয়েছেন।', 'A moderator hid this.')}{appeal}</>
      : <>{t('একটি রিপোর্ট পর্যালোচনার সময় লুকানো আছে।', 'Hidden while moderators review a report.')}{appeal}</>,
    DELETED: <>{t('মডারেটর এটি সরিয়ে দিয়েছেন।', 'A moderator removed this.')}{appeal}</>,
    WITHDRAWN: t('আপনি এটি প্রত্যাহার করেছেন।', 'You withdrew this.'),
  };
  return <Notice tone={post.status === 'PENDING' || post.status === 'WITHDRAWN' ? 'info' : 'error'}>{words[post.status]}<PostDecision post={post} /></Notice>;
};

/* ---------- photos: text first; photos only when wanted (CF 7.3) ---------- */

const urls = new Map<string, { url: string; until: number }>();

const Photo: React.FC<{ postId: string; item: PostMedia; eager: boolean }> = ({ postId, item, eager }) => {
  const { t } = useLanguage();
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(() => {
    const kept = urls.get(item.id);
    return kept && kept.until > Date.now() ? kept.url : null;
  });
  const [failed, setFailed] = useState(false);
  const [wanted, setWanted] = useState(false);
  const retried = useRef(false);
  const fetchUrl = React.useCallback(() => {
    getPhoto(postId, item.id).then((link) => {
      urls.set(item.id, { url: link.url, until: Date.parse(link.expires_at) - 30_000 });
      setUrl(link.url);
    }).catch(() => setFailed(true));
  }, [postId, item.id]);
  useEffect(() => {
    if (url || failed || !eager) return undefined;
    const element = box.current;
    if (!element || typeof IntersectionObserver === 'undefined') { setWanted(true); return undefined; }
    const watcher = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) setWanted(true); }, { rootMargin: '100% 0px' });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [url, failed, eager]);
  useEffect(() => { if (wanted && !url && !failed) fetchUrl(); }, [wanted, url, failed, fetchUrl]);
  const ratio = item.width && item.height ? `${item.width} / ${item.height}` : '4 / 3';
  return (
    <div ref={box} className="overflow-hidden rounded-xl bg-muted" style={{ aspectRatio: ratio }}>
      {url && !failed && (
        <img src={url} alt={item.alt_text} loading="lazy" decoding="async" className="size-full object-cover"
          onError={() => { if (retried.current) setFailed(true); else { retried.current = true; urls.delete(item.id); setUrl(null); fetchUrl(); } }} />
      )}
      {failed && <p className="p-3 text-sm">{t('ছবিটি পাওয়া যাচ্ছে না', 'Photo unavailable')}</p>}
    </div>
  );
};

export const PostImages: React.FC<{ postId: string; media: PostMedia[]; mode: 'card' | 'page' }> = ({ postId, media, mode }) => {
  const { t, language } = useLanguage();
  const policy = useImagePolicy();
  const [asked, setAsked] = useState(false);
  if (media.length === 0) return null;
  if (policy === 'none') return <p className="text-sm text-muted-foreground"><ImageIcon aria-hidden="true" className="inline size-4" /> {t('অফলাইনে ছবি দেখা যায় না', 'Photos unavailable offline')}</p>;
  if (policy === 'small' && !asked) {
    return (
      <button type="button" className={`${smallButton} self-start`} onClick={() => setAsked(true)}>
        <ImageIcon aria-hidden="true" className="size-4" />{t(`${formatNumber(media.length, language)}টি ছবি দেখুন`, `Show ${media.length} photo${media.length === 1 ? '' : 's'}`)}
      </button>
    );
  }
  return (
    <div className={`grid gap-2 ${media.length === 1 || mode === 'page' ? 'grid-cols-1' : 'grid-cols-2'}`}>
      {media.map((item) => <Photo key={item.id} postId={postId} item={item} eager />)}
    </div>
  );
};

export const Disclosure: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <button type="button" aria-expanded={open} className="inline-flex items-center gap-1 self-start underline min-h-11" onClick={() => setOpen(!open)}>
        <ChevronDown aria-hidden="true" className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />{title}
      </button>
      {open && children}
    </div>
  );
};

export const contentText = (content: Post | Reply): string => (isPost(content) ? `${content.title ?? ''}\n\n${content.body ?? ''}` : content.body ?? '');
