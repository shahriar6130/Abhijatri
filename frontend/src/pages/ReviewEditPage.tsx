import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Upload } from 'lucide-react';
import { ApiError } from '../api/client';
import { editMemberReview, getReview, uploadReviewMedia } from '../api/reviews';
import { useIdempotencyKeys } from '../hooks/useIdempotencyKeys';
import { useOnlineStatus } from '../hooks/useNetworkState';
import { Notice, linkClass } from '../components/auth/AccountUi';
import { ErrorState, LoadingState, AccountNeedsConnection, SlowNetworkHint, describeError } from '../components/common/StatusViews';
import { ReviewEditForm } from '../components/reviews/ReviewEditForm';
import { ReviewPhotos, SERVER_MEDIA_TEXT, type ReviewPhoto } from '../components/reviews/ReviewPhotos';
import { StatusChip } from '../components/reviews/StatusChip';
import { formatNumber } from '../utils/format';
import { useLanguage } from '../context/LanguageContext';
import { useSession } from '../context/SessionContext';
import type { OwnerMedia, ReviewDetail, ReviewEditChanges } from '../types';
import { canEdit, valuesFromDetail } from '../utils/reviewAuthor';
import { mediaStateLabel } from '../components/reviews/reviewLabels';
import { countExistingMedia, photoMetadataComplete } from '../utils/reviewPhotos';
import { SignInLink } from '../components/common/SignInLink';

/**
 * Edit one of the signed-in author's unpublished reviews (PENDING or CHANGES_REQUESTED). Keyed by the
 * review id (M1-20): moving to another review's edit page starts afresh, so photos picked for one
 * review, its notices and their previews never carry over to the next.
 */
export const ReviewEditPage: React.FC = () => {
  const { id = '' } = useParams();
  return <ReviewEditor key={id} id={id} />;
};

const ReviewEditor: React.FC<{ id: string }> = ({ id }) => {
  const { t } = useLanguage();
  const online = useOnlineStatus();
  // A retried action reuses its Idempotency-Key, so a lost response is replayed, not repeated (R16).
  const editKeys = useIdempotencyKeys();
  const { session, status: sessionStatus, status, refresh } = useSession();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [media, setMedia] = useState<OwnerMedia[]>([]);
  const [newMedia, setNewMedia] = useState<ReviewPhoto[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [mediaNotice, setMediaNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [mediaValidationError, setMediaValidationError] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  // Only the latest load may change the page: an earlier, slower answer is dropped (M1-20).
  const loads = useRef(0);
  const load = useCallback(async () => {
    const run = ++loads.current;
    setLoading(true);
    setError(null);
    try {
      const review = await getReview(id);
      if (run !== loads.current) return;
      setDetail(review);
      setMedia(review.media);
    } catch (err: unknown) {
      if (run === loads.current) setError(err);
    } finally {
      if (run === loads.current) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (session.kind === 'member') void load();
  }, [session.kind, load]);

  // Nothing left to upload: the "upload or remove them first" message has done its job.
  useEffect(() => {
    if (newMedia.length === 0) setMediaValidationError(null);
  }, [newMedia.length]);

  const original = useMemo(() => (detail ? valuesFromDetail(detail) : null), [detail]);

  const save = async (changes: ReviewEditChanges) => {
    if (!detail) return;
    // Saving leaves this page: photos not uploaded yet would be lost without a word (M1-20).
    if (newMedia.length > 0 || uploadingMedia) {
      setMediaValidationError(
        t(
          'সংরক্ষণের আগে নিচের ছবি ও ভিডিও আপলোড করুন বা সরিয়ে দিন।',
          'Upload the photos and video below, or remove them, before saving.',
        ),
      );
      document.getElementById('edit-media-heading')?.focus();
      return;
    }
    const key = editKeys.keyFor({ review: detail.id, version: detail.version, changes });
    const result = await editMemberReview(detail.id, detail.version, changes, key);
    editKeys.reset();
    navigate(`/account/reviews/${detail.id}`, {
      state: { saved: t(`সংরক্ষিত হয়েছে। এখন সংস্করণ ${formatNumber(result.revision, 'bn')}; মডারেটরের পর্যালোচনার অপেক্ষায়।`, `Saved as version ${result.revision}. It is waiting for moderation again.`) },
    });
  };

  const uploadAttachedMedia = async () => {
    if (!detail || newMedia.length === 0 || uploadingMedia || !online) return;
    setMediaNotice(null);
    if (newMedia.some((item) => !photoMetadataComplete(item))) {
      setMediaValidationError(
        t(
          'প্রতিটি ছবি ও ভিডিওর বিবরণ লিখুন এবং মালিকানার ঘোষণায় টিক দিন।',
          'Describe every photo and video and tick the ownership declaration.',
        ),
      );
      return;
    }
    setMediaValidationError(null);
    setUploadingMedia(true);
    let uploadedCount = 0;
    const succeededIds = new Set<string>();
    const failedMessages: string[] = [];
    let transitionBlocked = false;

    try {
      for (const [index, item] of newMedia.entries()) {
        setUploadProgress({ done: index, total: newMedia.length });
        try {
          await uploadReviewMedia(detail.id, item);
          uploadedCount += 1;
          succeededIds.add(item.id);
        } catch (uploadError: unknown) {
          if (uploadError instanceof ApiError && uploadError.code === 'TRANSITION_NOT_ALLOWED') {
            transitionBlocked = true;
            break;
          }
          const code = uploadError instanceof ApiError ? uploadError.fieldErrors[0]?.code : undefined;
          const reason = code && SERVER_MEDIA_TEXT[code] ? t(...SERVER_MEDIA_TEXT[code]) : describeError(uploadError, t);
          failedMessages.push(`${item.file.name}: ${reason}`);
        }
      }

      if (succeededIds.size > 0) {
        setNewMedia((prev) => {
          for (const item of prev) {
            if (succeededIds.has(item.id)) URL.revokeObjectURL(item.previewUrl);
          }
          return prev.filter((item) => !succeededIds.has(item.id));
        });
        // Refresh only `media` so `detail` / `original` stay stable and unsaved text edits are preserved.
        try {
          const refreshed = await getReview(detail.id);
          setMedia(refreshed.media);
        } catch {
          // Non-fatal: the upload already succeeded on the server.
        }
      }

      if (transitionBlocked) {
        setMediaNotice({
          tone: 'error',
          text: t('রিভিউটির বর্তমান অবস্থায় আর ছবি বা ভিডিও যোগ করা যাবে না।', 'Photos or video can no longer be added in the review’s current state.'),
        });
        await load();
      } else if (failedMessages.length > 0) {
        const prefix =
          uploadedCount > 0
            ? t(`${formatNumber(uploadedCount, 'bn')}টি ফাইল আপলোড হয়েছে, তবে নিচেরগুলো ব্যর্থ হয়েছে: `, `${uploadedCount} file(s) uploaded, but these failed: `)
            : '';
        setMediaNotice({ tone: 'error', text: `${prefix}${failedMessages.join(' · ')}` });
      } else if (uploadedCount > 0) {
        setMediaNotice({
          tone: 'success',
          text: t(
            `${formatNumber(uploadedCount, 'bn')}টি ফাইল আপলোড হয়েছে; মডারেটর অনুমোদনের পর দেখা যাবে।`,
            `${uploadedCount} file(s) uploaded; they will appear after moderator approval.`,
          ),
        });
      }
    } finally {
      setUploadingMedia(false);
      setUploadProgress(null);
    }
  };

  if (sessionStatus === 'loading') return <LoadingState />;
  if (status === 'unreachable') return <AccountNeedsConnection onRetry={() => void refresh()} />;
  if (session.kind !== 'member') {
    return (
      <div className="max-w-xl py-6">
        <Notice tone="info">{t('সম্পাদনা করতে সাইন ইন করুন।', 'Sign in to edit a review.')} <SignInLink className={linkClass}>{t('সাইন ইন', 'Sign in')}</SignInLink></Notice>
      </div>
    );
  }
  if (loading) return <LoadingState />;
  if (error instanceof ApiError && error.status === 404) {
    return (
      <div className="max-w-xl py-6 flex flex-col gap-3">
        <Notice tone="error">{t('এই রিভিউটি পাওয়া যায়নি।', 'This review was not found.')}</Notice>
        <Link to="/account/reviews" className={linkClass}>{t('আমার রিভিউয়ে ফিরুন', 'Back to my reviews')}</Link>
      </div>
    );
  }
  if (error !== null || !detail || !original) {
    return (
      <div className="max-w-xl py-6 flex flex-col gap-3">
        <ErrorState error={error} onRetry={() => void load()} />
      </div>
    );
  }

  return (
    <div className="max-w-3xl flex flex-col gap-5 pb-12">
      <Link to={`/account/reviews/${detail.id}`} className={`${linkClass} inline-flex items-center gap-1 text-sm`}><ArrowLeft size={14} aria-hidden="true" />{t('রিভিউতে ফিরুন', 'Back to the review')}</Link>
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <h1 className="text-2xl font-bold font-title">{t('রিভিউ সম্পাদনা', 'Edit review')}</h1>
        <StatusChip status={detail.status} />
      </div>
      {canEdit(detail.status) ? (
        <>
          <ReviewEditForm
            mode="member"
            original={original}
            onSave={save}
            onCancel={() => navigate(`/account/reviews/${detail.id}`)}
            onReload={() => void load()}
            intro={
              detail.status === 'CHANGES_REQUESTED' ? (
                <Notice tone="info">
                  {t('মডারেটর আপনার রিভিউ ফেরত পাঠিয়েছেন।', 'A moderator sent your review back.')}
                  {detail.decision_reason && <> {t('কারণ', 'Reason')}: <span className="font-semibold">{detail.decision_reason_label ? t(detail.decision_reason_label.bn, detail.decision_reason_label.en) : detail.decision_reason}</span></>}
                </Notice>
              ) : undefined
            }
          />
          <section className="tonal-card p-6 flex flex-col gap-4" aria-labelledby="edit-media-heading">
            <h2 id="edit-media-heading" tabIndex={-1} className="text-base font-bold font-title outline-none">
              {t('ছবি ও ভিডিও', 'Photos and video')}
            </h2>
            {media.length > 0 && (
              <ul className="flex flex-col gap-1 text-xs">
                {media.map((m) => (
                  <li key={m.id}>
                    {m.kind === 'image' ? t('ছবি', 'Photo') : t('ভিডিও', 'Video')}: {m.alt_text} ·{' '}
                    <span className="font-semibold">{t(...mediaStateLabel(m.state))}</span>
                  </li>
                ))}
              </ul>
            )}
            <ReviewPhotos photos={newMedia} onChange={setNewMedia} existingCounts={countExistingMedia(media)} disabled={uploadingMedia} />
            {mediaValidationError && (
              <p role="alert" className="text-xs text-error-alert dark:text-red-400">
                {mediaValidationError}
              </p>
            )}
            {mediaNotice && <Notice tone={mediaNotice.tone}>{mediaNotice.text}</Notice>}
            {newMedia.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={uploadingMedia || !online}
                  onClick={() => void uploadAttachedMedia()}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full bg-forest-primary text-white dark:bg-neon-lime dark:text-dark-bg-base text-sm font-bold font-title disabled:opacity-50"
                >
                  <Upload size={16} aria-hidden="true" />
                  {uploadingMedia && uploadProgress
                    ? t(`আপলোড হচ্ছে (${formatNumber(uploadProgress.done, 'bn')}/${formatNumber(uploadProgress.total, 'bn')})…`, `Uploading (${uploadProgress.done}/${uploadProgress.total})…`)
                    : t('ছবি বা ভিডিও আপলোড করুন', 'Upload photos or video')}
                </button>
                <SlowNetworkHint active={uploadingMedia} />
              </div>
            )}
          </section>
        </>
      ) : (
        <Notice tone="error">{t('রিভিউটির বর্তমান অবস্থায় আর সম্পাদনা করা যাবে না।', 'This review can no longer be edited in its current state.')}</Notice>
      )}
    </div>
  );
};
