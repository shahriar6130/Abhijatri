/**
 * Composer `/communities/:slug/new` and edit `/communities/posts/:postId/edit` (Community-Frontend 3.5). Nothing is saved
 * on the device (CM 7); leaving with unsent text asks first. Photos make the post wait for review (CD-1).
 */

import React, { useEffect, useMemo, useState, useRef } from 'react';
import { formatNumber } from '../../utils/format';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ImagePlus, X } from 'lucide-react';
import { ApiError, newIdempotencyKey } from '../../api/client';
import {
  completePhoto,
  removePhoto,
  createPhotoIntent,
  createPost,
  editPendingPost,
  getPost,
  listMyPosts,
  type ContentLanguage,
  type Post,
  type PostKind,
  type ReportSubject,
} from '../../api/community';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { ErrorState, LoadingState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { useIdempotencyKeys } from '../../hooks/useIdempotencyKeys';
import { useOnlineStatus } from '../../hooks/useNetworkState';
import { addDays, buildPost, draftProblems, LIMITS, MAX_PHOTOS, observedWindow, photoProblem, textLength, uploadPhotos, type Draft } from './composer';
import { chip, CommunityGate, communityName, field, NotFoundPanel, panel, smallButton, VerifiedNotice } from './components';
import { useCommunity } from './CommunityPages';
import { cacheDrop, isUuid } from './logic';
import { useLeaveGuard } from './useLeaveGuard';
import { communityError, fieldErrors, fieldProblem, POST_KIND_LABEL, SUBJECT_LABEL } from './text';

const IMAGE_MAX_BYTES = 8 * 1024 * 1024; // backend app/media.py IMAGE_MAX_BYTES; the intent answer repeats it
const KINDS: PostKind[] = ['QUESTION', 'TIP', 'FIELD_REPORT'];
const SUBJECTS = Object.keys(SUBJECT_LABEL) as ReportSubject[];

interface Photo { key: string; file: File; alt: string; owned: boolean }

export const ComposerPage: React.FC = () => {
  const { slug = '' } = useParams();
  return <CommunityGate><NewPost slug={slug} /></CommunityGate>;
};

export const EditPostPage: React.FC = () => {
  const { postId = '' } = useParams();
  // A truncated or mistyped link can never be a post: say so without asking the server (#134).
  if (!isUuid(postId)) return <NotFoundPanel />;
  return <CommunityGate><EditPost postId={postId} /></CommunityGate>;
};

const NewPost: React.FC<{ slug: string }> = ({ slug }) => {
  const { t, language } = useLanguage();
  const { community, error } = useCommunity(slug);
  if (error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND')) return <NotFoundPanel />;
  if (error) return <ErrorState error={error} />;
  if (!community) return <LoadingState />;
  if (!community.permissions.includes('community.post')) {
    const muted = community.my_membership?.status === 'MUTED';
    return (
      <div className="max-w-xl flex flex-col gap-3">
        <Link to={`/communities/${slug}`} className="underline">{communityName(language, community)}</Link>
        {muted ? <Notice tone="info">{t('আপনি এখন এখানে লিখতে পারবেন না।', "You can't post here right now.")}</Notice>
          : community.status === 'ARCHIVED' ? <Notice tone="info">{t('এই কমিউনিটি আর্কাইভ করা।', 'This community is archived.')}</Notice>
            : community.permissions.includes('community.join') ? <Notice tone="info">{t('লিখতে আগে কমিউনিটিতে যোগ দিন।', 'Join this community to post here.')}</Notice>
              : <VerifiedNotice />}
      </div>
    );
  }
  return <PostForm slug={slug} title={communityName(language, community)} />;
};

const EditPost: React.FC<{ postId: string }> = ({ postId }) => {
  const [post, setPost] = useState<Post | null>(null);
  const [error, setError] = useState<unknown>(null);
  const { language } = useLanguage();
  useEffect(() => {
    const controller = new AbortController();
    getPost(postId, controller.signal).then(setPost).catch((problem) => { if (!controller.signal.aborted) setError(problem); });
    return () => controller.abort();
  }, [postId]);
  if (error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND')) return <NotFoundPanel />;
  if (error) return <ErrorState error={error} />;
  if (!post) return <LoadingState />;
  if (!post.actions.includes('edit')) return <NotFoundPanel back={`/communities/posts/${post.id}`} />;
  return <PostForm slug={post.community.slug} title={communityName(language, post.community)} editing={post} />;
};

const PostForm: React.FC<{ slug: string; title: string; editing?: Post }> = ({ slug, title, editing }) => {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const keys = useIdempotencyKeys();
  const [clientId] = useState(newIdempotencyKey);
  const initial: Draft = useMemo(() => ({
    kind: editing?.kind ?? 'QUESTION',
    title: editing?.title ?? '',
    body: editing?.body ?? '',
    language: editing?.language ?? (language === 'bn' ? 'BN' : 'EN'),
    report_subject: editing?.report_subject ?? '',
    observed_on: editing?.observed_on ?? '',
  }), [editing, language]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [shown, setShown] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  /** The post once the server has saved it: from then on the form only sends photos, never the post again (#132). */
  const [saved, setSaved] = useState<Post | null>(null);
  /** Keys of the photos already attached to `saved`. */
  const [sent, setSent] = useState<string[]>([]);
  /** The photo that could not be sent (1-based), shown with Retry and Continue. */
  const [failedPhoto, setFailedPhoto] = useState<number | null>(null);
  /** The earlier post found after a DUPLICATE_CLIENT_ID answer, or the My posts link when none matched. */
  const [duplicate, setDuplicate] = useState<Post | 'unknown' | null>(null);
  const dirty = !done && (JSON.stringify(draft) !== JSON.stringify(initial) || photos.length > 0);
  /** Where the person was going when the form stopped them to ask; null when not asking. */
  const [leaving, setLeaving] = useState<string | null>(null);
  const keepWriting = useRef<HTMLButtonElement>(null);
  const back = editing ? `/communities/posts/${editing.id}` : `/communities/${slug}`;
  // The app uses BrowserRouter, which has no navigation blocker: closing or reloading the tab asks through the
  // browser, and any in-app link (this form's back link, the sidebar, the navbar) asks first through useLeaveGuard.
  // The browser's own Back button is not caught. Nothing is kept on the device either way (CM 7).
  useLeaveGuard(dirty, setLeaving);
  useEffect(() => {
    if (leaving === null) return;
    keepWriting.current?.scrollIntoView({ block: 'center' });
    keepWriting.current?.focus({ preventScroll: true });
  }, [leaving]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const window_ = observedWindow();
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  // Choosing Field report fills in today (Dhaka) when no date is set yet; most reports are about today (#217).
  const chooseKind = (kind: Draft['kind']) => setDraft((d) => ({ ...d, kind, observed_on: kind === 'FIELD_REPORT' && !d.observed_on ? window_.max : d.observed_on }));
  const yesterday = addDays(window_.max, -1);
  const validate = () => {
    const found: Record<string, string> = {};
    for (const [key, problem] of Object.entries(draftProblems(draft))) found[key] = problem === 'INVALID' && key === 'observed_on' ? t('তারিখটি আজ অথবা গত ৩০ দিনের মধ্যে হতে হবে।', 'The date must be today or within the last 30 days.') : fieldProblem(t, problem);
    photos.forEach((p, i) => {
      if (!p.alt.trim()) found[`photo-${i}`] = t('ছবির বর্ণনা দিন।', 'Describe the photo.');
      else if (!p.owned) found[`photo-${i}`] = t('ছবিটি আপনার, তা নিশ্চিত করুন।', 'Confirm the photo is yours.');
    });
    return found;
  };
  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    const next = [...photos];
    for (const file of Array.from(files)) {
      if (next.length >= MAX_PHOTOS) break;
      const wrong = photoProblem(file, IMAGE_MAX_BYTES);
      if (wrong) {
        setError(wrong === 'TYPE' ? t('শুধু JPEG, PNG বা WebP ছবি।', 'Only JPEG, PNG or WebP photos.') : t('প্রতিটি ছবি সর্বোচ্চ ৮ MB।', 'Each photo can be at most 8 MB.'));
        continue;
      }
      next.push({ key: newIdempotencyKey(), file, alt: '', owned: false });
    }
    setPhotos(next);
  };
  const openPost = (post: Post) => {
    setDone(true);
    cacheDrop(`feed:${slug}`);
    navigate(`/communities/posts/${post.id}`, { state: { posted: post.status } });
  };
  /** Sends the photos not yet attached to the saved post; stops at the first failure and names it. */
  const sendPhotos = async (post: Post, retry = false) => {
    const result = await uploadPhotos(photos, sent, {
      // A retry asks for a new upload address: the first key would replay the first one, which may have expired.
      intent: (photo, again) => createPhotoIntent(post.id, { content_type: photo.file.type, size_bytes: photo.file.size, alt_text: photo.alt.trim(), ownership_declared: true }, again ? newIdempotencyKey() : photo.key),
      put: (url, photo) => fetch(url, { method: 'PUT', body: (photo as Photo).file, headers: { 'Content-Type': photo.file.type } }),
      complete: (mediaId) => completePhoto(post.id, mediaId, newIdempotencyKey()),
      remove: (mediaId) => removePhoto(post.id, mediaId, newIdempotencyKey()),
    }, (i) => setProgress(t(`ছবি ${formatNumber(i + 1, language)}/${formatNumber(photos.length, language)} পাঠানো হচ্ছে…`, `Sending photo ${i + 1} of ${photos.length}…`)), retry);
    setSent(result.sent);
    setFailedPhoto(result.failed);
    return result.failed === null;
  };
  const retryPhotos = async () => {
    if (!saved) return;
    setBusy(true);
    setError(null);
    try {
      if (await sendPhotos(saved, true)) openPost(saved);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saved) { await retryPhotos(); return; }
    const found = validate();
    setShown(found);
    setError(null);
    if (Object.keys(found).length) {
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        const body = { expected_version: editing.version, title: draft.title.normalize('NFC').trim(), body: draft.body.normalize('NFC').trim(), language: draft.language,
          ...(editing.kind === 'FIELD_REPORT' ? { report_subject: (draft.report_subject || null) as ReportSubject | null, observed_on: draft.observed_on || null } : {}) };
        const updated = await editPendingPost(editing.id, body, keys.keyFor(body));
        setDone(true);
        navigate(`/communities/posts/${updated.id}`);
        return;
      }
      const body = buildPost(draft, clientId, photos.length > 0);
      const post = await createPost(slug, body, keys.keyFor(body));
      setSaved(post);
      if (await sendPhotos(post)) openPost(post);
    } catch (problem) {
      if (problem instanceof ApiError && problem.code === 'DUPLICATE_CLIENT_ID') {
        // This form's post already exists: find it instead of leaving a form that can't be sent (#132).
        const title = draft.title.normalize('NFC').trim();
        const mine = await listMyPosts(slug, null).catch(() => null);
        setDuplicate(mine?.items.find((item) => item.title === title) ?? 'unknown');
        return;
      }
      setError(communityError(t, problem));
      setShown(fieldErrors(t, problem));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };
  const counter = (text: string, max: number, id: string) => <span id={id} className={`text-xs ${textLength(text) > max ? 'text-error-alert' : 'text-muted-foreground'}`}>{textLength(text)}/{max}</span>;
  return (
    <form className="max-w-2xl flex flex-col gap-4 pb-12" onSubmit={(e) => void submit(e)} noValidate>
      <Link to={back} className="underline self-start">{title}</Link>
      <h1 className="text-3xl font-bold">{editing ? t('পোস্ট সম্পাদনা', 'Edit post') : t('নতুন পোস্ট', 'New post')}</h1>
      <div className={panel}>
        <div role="radiogroup" aria-label={t('ধরন', 'Kind')} className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={draft.kind === k} disabled={Boolean(editing)} className={chip(draft.kind === k)} onClick={() => chooseKind(k)}>
              {t(POST_KIND_LABEL[k][0], POST_KIND_LABEL[k][1])}
            </button>
          ))}
        </div>
        {draft.kind === 'FIELD_REPORT' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">{t('বিষয়', 'Subject')}</span>
              <select className={field} value={draft.report_subject} aria-invalid={Boolean(shown.report_subject)} onChange={(e) => set('report_subject', e.target.value as ReportSubject)}>
                <option value="">{t('বেছে নিন', 'Choose')}</option>
                {SUBJECTS.map((s) => <option key={s} value={s}>{t(SUBJECT_LABEL[s][0], SUBJECT_LABEL[s][1])}</option>)}
              </select>
              {shown.report_subject && <span className="text-sm text-error-alert">{shown.report_subject}</span>}
            </label>
            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">{t('যে দিন দেখেছেন', 'Date you saw it')}</span>
                <input type="date" className={field} value={draft.observed_on} min={window_.min} max={window_.max} aria-invalid={Boolean(shown.observed_on)} onChange={(e) => set('observed_on', e.target.value)} />
              </label>
              <span className="flex gap-2">
                {([[window_.max, t('আজ', 'Today')], [yesterday, t('গতকাল', 'Yesterday')]] as const).map(([day, name]) => (
                  <button key={day} type="button" aria-pressed={draft.observed_on === day} className={chip(draft.observed_on === day)} onClick={() => set('observed_on', day)}>{name}</button>
                ))}
              </span>
              {shown.observed_on && <span className="text-sm text-error-alert">{shown.observed_on}</span>}
            </div>
          </div>
        )}
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t('শিরোনাম', 'Title')}</span>
          <input className={field} value={draft.title} aria-invalid={Boolean(shown.title)} aria-describedby="title-count" onChange={(e) => set('title', e.target.value)} />
          {counter(draft.title, LIMITS.title[1], 'title-count')}
          {shown.title && <span className="text-sm text-error-alert">{shown.title}</span>}
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t('লেখা', 'Text')}</span>
          <textarea className={field} rows={8} value={draft.body} aria-invalid={Boolean(shown.body)} aria-describedby="body-count" onChange={(e) => set('body', e.target.value)} />
          {counter(draft.body, LIMITS.body[1], 'body-count')}
          {shown.body && <span className="text-sm text-error-alert">{shown.body}</span>}
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t('ভাষা', 'Language')}</span>
          <select className={field} value={draft.language} onChange={(e) => set('language', e.target.value as ContentLanguage)}>
            <option value="BN">{t('বাংলা', 'Bangla')}</option>
            <option value="EN">{t('ইংরেজি', 'English')}</option>
            <option value="MIXED">{t('মিশ্র', 'Mixed')}</option>
          </select>
        </label>
        {!editing && (
          <fieldset className="flex flex-col gap-2">
            <legend className="font-semibold">{t(`ছবি (ঐচ্ছিক, সর্বোচ্চ ${formatNumber(MAX_PHOTOS, language)})`, `Photos (optional, up to ${MAX_PHOTOS})`)}</legend>
            {photos.length > 0 && <Notice tone="info">{t('ছবিসহ পোস্ট একজন মডারেটর দেখার পর প্রকাশ হয়। মুখ, গাড়ির নম্বর বা বাড়ির ঠিকানা থাকলে সরিয়ে দিন।', 'Posts with photos are checked by a moderator before they show. Leave out faces, number plates and house numbers.')}</Notice>}
            {photos.map((p, i) => (
              <div key={p.key} className="flex flex-col gap-2 rounded-xl border p-3">
                <span className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{p.file.name}</span>
                  <button type="button" className={smallButton} disabled={Boolean(saved)} aria-label={t('ছবি সরান', 'Remove photo')} onClick={() => setPhotos(photos.filter((x) => x.key !== p.key))}><X aria-hidden="true" className="size-4" /></button></span>
                <input className={field} value={p.alt} maxLength={LIMITS.altText[1]} placeholder={t('ছবিতে কী আছে (দৃষ্টিপ্রতিবন্ধীদের জন্য)', 'What the photo shows (for screen readers)')} aria-label={t('ছবির বর্ণনা', 'Photo description')} onChange={(e) => setPhotos(photos.map((x) => (x.key === p.key ? { ...x, alt: e.target.value } : x)))} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.owned} onChange={(e) => setPhotos(photos.map((x) => (x.key === p.key ? { ...x, owned: e.target.checked } : x)))} />{t('ছবিটি আমার তোলা, বা দেওয়ার অনুমতি আছে', 'I took this photo or may share it')}</label>
                {shown[`photo-${i}`] && <span className="text-sm text-error-alert">{shown[`photo-${i}`]}</span>}
              </div>
            ))}
            {photos.length < MAX_PHOTOS && !saved && (
              <label className={`${smallButton} self-start cursor-pointer`}>
                <ImagePlus aria-hidden="true" className="size-4" />{t('ছবি যোগ করুন', 'Add photos')}
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
              </label>
            )}
          </fieldset>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        {saved && failedPhoto !== null && (
          <div role="alert" className="flex flex-col gap-2">
            <Notice tone="error">{t(`আপনার পোস্ট সংরক্ষিত হয়েছে, কিন্তু ছবি ${formatNumber(failedPhoto, language)} পাঠানো যায়নি।`, `Your post is saved, but photo ${failedPhoto} could not be sent.`)}</Notice>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !online} className={`${primaryButtonClass} px-5`} onClick={() => void retryPhotos()}>{t('আবার পাঠান', 'Retry upload')}</button>
              <button type="button" disabled={busy} className={smallButton} onClick={() => openPost(saved)}>{t('ছবি ছাড়াই এগিয়ে যান', 'Continue without it')}</button>
            </div>
          </div>
        )}
        {duplicate && (
          <div role="alert" className="flex flex-col gap-2">
            <Notice tone="info">{t('এই পোস্টটি আগেই সংরক্ষিত হয়েছে।', 'This post was already saved.')}</Notice>
            {duplicate === 'unknown'
              ? <Link to={`/communities/${slug}/my-posts`} className={`${smallButton} self-start`} onClick={() => setDone(true)}>{t('আমার পোস্ট দেখুন', 'See my posts')}</Link>
              : <button type="button" className={`${smallButton} self-start`} onClick={() => openPost(duplicate)}>{t('পোস্টটি খুলুন', 'Open the post')}</button>}
          </div>
        )}
        {progress && <p aria-live="polite" className="text-sm">{progress}</p>}
        {!(saved && failedPhoto !== null) && !duplicate && (
          <button type="submit" disabled={busy || !online} className={`${primaryButtonClass} px-5 self-start`}>
            {busy ? t('পাঠানো হচ্ছে…', 'Sending…') : editing ? t('সংরক্ষণ', 'Save') : t('পোস্ট করুন', 'Post')}
          </button>
        )}
        {!online && <p className="text-sm">{t('পাঠাতে সংযোগ লাগবে।', 'Sending needs a connection.')}</p>}
      </div>
      {leaving !== null && (
        <div role="alertdialog" aria-labelledby="discard-h" className={`${panel} border-amber-500`}>
          <p id="discard-h" className="font-semibold">{t('এই লেখাটি বাদ দেবেন?', 'Discard this post?')}</p>
          <p className="text-sm">{t('লেখাটি কোথাও রাখা হয় না।', 'The text is not saved anywhere.')}</p>
          <div className="flex gap-2">
            <button ref={keepWriting} type="button" className={smallButton} onClick={() => setLeaving(null)}>{t('লিখতে থাকুন', 'Keep writing')}</button>
            <button type="button" className={`${smallButton} text-error-alert`} onClick={() => { setDone(true); navigate(leaving); }}>{t('বাদ দিন', 'Discard')}</button>
          </div>
        </div>
      )}
    </form>
  );
};
