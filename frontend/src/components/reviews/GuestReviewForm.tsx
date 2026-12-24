import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CloudOff, HardDrive, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { ApiError } from '../../api/client';
import { getReviewParameters } from '../../api/reviewParameters';
import { useApiResource } from '../../hooks/useApiResource';
import {
  CONSENT_VERSION,
  CATEGORY_RATINGS_ENABLED,
  detectReviewLanguage,
  generateReceipt,
  overallFromCategories,
  uploadReviewMedia,
} from '../../api/reviews';
import { sendDraft } from '../../offline/submitDraft';
import { mustWait, sendFailureText } from './draftText';
import type { CategoryRatings as Ratings, ComfortTier, DestinationSummary, GuestReviewCreated, ReviewLanguage, TravellerType } from '../../types';
import { currentDisplayMonth, formatNumber, formatTimestamp, pick } from '../../utils/format';
import { photoMetadataComplete } from '../../utils/reviewPhotos';
import { describeError, SlowNetworkHint } from '../common/StatusViews';
import { CategoryRatings } from './CategoryRatings';
import { ReviewPhotos, SERVER_MEDIA_TEXT, type ReviewPhoto } from './ReviewPhotos';
import { TURNSTILE_SITE_KEY, TurnstileWidget } from './TurnstileWidget';
import { useOnlineStatus } from '../../hooks/useNetworkState';
import { useReviewDraft, type DraftIdentity } from '../../hooks/useReviewDraft';
import type { DraftFields, StoredDraft } from '../../offline/draftStore';
import { FAILURE_TEXT } from '../offline/packText';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

/** Must match the API's expected Turnstile action (backend app/turnstile.py). */
const TURNSTILE_ACTION = 'guest-review';
import { COMFORT_TIERS, FIELD_ERROR_LABEL, REVIEW_LANGUAGES, TRAVELLER_TYPES, serverOptions } from './reviewLabels';

export interface SubmittedReview extends GuestReviewCreated {
  receipt: string;
  destinationId: string;
  /** The acknowledged draft that still holds the receipt on this device until the user confirms (6.5). */
  clientDraftId?: string;
  /** A member's review: edits are made from My reviews, not with the receipt. */
  member?: boolean;
  /** The server kept an earlier version; later changes on this device were not applied (guideline 6.2 trap 2). */
  editedAfterFirstSend?: boolean;
  /** Member reviews: how many photos/videos were uploaded, and the names of any that were refused. */
  mediaUploaded?: number;
  mediaFailed?: string[];
}

/** Ask the form to open the saved draft of a destination ('' = the one without a destination). */
export interface OpenDraftRequest {
  destinationId: string;
  nonce: number;
}

const newIdentity = (): DraftIdentity => ({ clientDraftId: crypto.randomUUID(), receipt: generateReceipt() });
/** Code-point length, which is how the server counts (Python len). */
const length = (value: string) => [...value.trim()].length;

const inputClass =
  'w-full px-3.5 min-h-[44px] rounded-xl bg-surface-sage/40 dark:bg-dark-surface-2 border border-surface-muted/50 dark:border-dark-surface-2 text-sm text-on-surface dark:text-on-dark aria-invalid:border-error-alert';
const labelClass = 'text-xs font-bold text-on-surface-variant dark:text-on-dark-muted';

export const GuestReviewForm: React.FC<{
  destinations: DestinationSummary[];
  initialDestinationId: string | null;
  onSubmitted: (review: SubmittedReview) => void;
  openRequest?: OpenDraftRequest | null;
  /** The draft open in this form, so the page's saved-drafts list can leave it out. */
  onActiveDraft?: (clientDraftId: string) => void;
}> = ({ destinations, initialDestinationId, onSubmitted, openRequest, onActiveDraft }) => {
  const { language, t } = useLanguage();
  const { session } = useSession();
  // A signed-in member posts under their account name, needs no security check and may add media.
  const isMember = session.kind === 'member';
  const maxMonth = currentDisplayMonth();
  // Limits and category prompts come from the API (API.md 5.15); local values are the fallback.
  const { data: parameters } = useApiResource(() => getReviewParameters(), []);
  // The choices and their labels come from the server's review parameters when loaded (M1-29).
  const travellerOptions = serverOptions(parameters?.traveller_types, TRAVELLER_TYPES);
  const comfortOptions = serverOptions(parameters?.comfort_tiers, COMFORT_TIERS);
  const languageOptions = serverOptions(parameters?.languages, REVIEW_LANGUAGES);
  const noteMin = parameters?.note.min_length ?? 1;
  const noteMax = parameters?.note.max_length ?? 6000;
  const titleMin = parameters?.title.min_length ?? 3;
  const titleMax = parameters?.title.max_length ?? 160;
  const nameMax = parameters?.display_name.max_length ?? 80;

  const [destinationId, setDestinationId] = useState(
    initialDestinationId && destinations.some((d) => d.id === initialDestinationId) ? initialDestinationId : '',
  );
  // The name a guest gave on /guest pre-fills the public display name; it stays editable.
  const [displayName, setDisplayName] = useState(session.displayName ?? '');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  // A Turnstile token is single use: remount the widget after every attempt.
  const [turnstileKey, setTurnstileKey] = useState(0);
  // null until the reviewer picks a language; until then it follows the script they write in.
  const [chosenLanguage, setChosenLanguage] = useState<ReviewLanguage | null>(null);
  const [travellerType, setTravellerType] = useState<TravellerType>('SOLO');
  const [comfortTier, setComfortTier] = useState<ComfortTier>('STANDARD');
  const [visitMonth, setVisitMonth] = useState(maxMonth);
  const [categoryRatings, setCategoryRatings] = useState<Ratings>({});
  // Not asked any more: calculated from the seven category ratings; 0 until all are rated.
  const rating = overallFromCategories(categoryRatings) ?? 0;
  const [photos, setPhotos] = useState<ReviewPhoto[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const detectedLanguage = detectReviewLanguage(`${title} ${body}`);
  const reviewLanguage: ReviewLanguage = chosenLanguage ?? detectedLanguage ?? (language === 'en' ? 'EN' : 'BN');
  const [consent, setConsent] = useState(false);
  // One identity per draft: every retry reuses it so the server can recover a lost response. The
  // Idempotency-Key (R16) is stored on the draft itself and survives a restart (offline/submitDraft.ts).
  const [identity, setIdentity] = useState<DraftIdentity>(newIdentity);
  useEffect(() => onActiveDraft?.(identity.clientDraftId), [identity.clientDraftId, onActiveDraft]);
  const online = useOnlineStatus();

  // The draft is kept on this device as the reviewer types (R15 tasks 8 and 9).
  const draftFields: DraftFields = {
    display_name: displayName,
    language: chosenLanguage,
    traveller_type: travellerType,
    comfort_tier: comfortTier,
    visit_month: visitMonth,
    overall_rating: rating,
    category_ratings: categoryRatings,
    title,
    body,
    consent,
  };
  const restoreDraft = useCallback(
    (draft: StoredDraft) => {
      const f = draft.fields;
      if (!isMember) setDisplayName(f.display_name);
      setChosenLanguage(f.language);
      setTravellerType(f.traveller_type);
      setComfortTier(f.comfort_tier);
      setVisitMonth(f.visit_month);
      setCategoryRatings(f.category_ratings);
      setTitle(f.title);
      setBody(f.body);
      // A tick given for an older consent text does not count for the current one.
      setConsent(f.consent && draft.consent_version === CONSENT_VERSION);
      setIdentity({ clientDraftId: draft.client_draft_id, receipt: draft.receipt });
      setFieldErrors({});
      setFormError(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMember],
  );
  const { draftStatus, discard, prepareSend, adopt, forget, settle, ready } = useReviewDraft({
    destinationId,
    fields: draftFields,
    identity,
    onRestore: restoreDraft,
    onStartFresh: () => {
      setIdentity(newIdentity());
      clearForm();
    },
  });

  // "Open" in the saved-drafts list: switch to that destination; the hook restores its draft.
  useEffect(() => {
    if (!openRequest) return;
    setDestinationId(openRequest.destinationId);
    formRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }, [openRequest]);

  function clearForm() {
    setTitle('');
    setBody('');
    setCategoryRatings({});
    setPhotos([]);
    setChosenLanguage(null);
    setConsent(false);
  }

  const deleteThisDraft = async () => {
    await discard();
    setIdentity(newIdentity());
    clearForm();
  };
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Bumped on every failed submit; the effect below then moves to the topmost error.
  const [errorFocusRequest, setErrorFocusRequest] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (errorFocusRequest === 0 || !formRef.current) return;
    // Error messages are `<p id="<field>-error">` or the form-level `role="alert"`;
    // querySelector returns the first match in document order, i.e. the topmost one.
    const message = formRef.current.querySelector<HTMLElement>('[id$="-error"], [role="alert"]');
    if (!message) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    message.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    // Focus the control the message describes (a radio group focuses its first option).
    const owner = message.id
      ? formRef.current.querySelector<HTMLElement>(`[aria-describedby~="${message.id}"]`)
      : null;
    const target = owner?.getAttribute('role') === 'radiogroup' ? owner.querySelector<HTMLElement>('[role="radio"]') : owner;
    if (target) {
      target.focus({ preventScroll: true });
    } else {
      // A form-level error has no field: focus the message so keyboard users land on it.
      message.tabIndex = -1;
      message.focus({ preventScroll: true });
    }
  }, [errorFocusRequest]);

  const validate = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!destinationId) errors.destination_id = t('একটি গন্তব্য বেছে নিন।', 'Choose a destination.');
    if (!isMember && (length(displayName) < 1 || length(displayName) > nameMax))
      errors.guest_display_name = t(
        `প্রদর্শন নাম ১ থেকে ${formatNumber(nameMax, 'bn')} অক্ষরের হতে হবে।`,
        `Display name must be 1 to ${nameMax} characters.`,
      );
    if (rating < 1)
      errors.category_ratings = t('সাতটি বিষয়ের প্রতিটিতে ১ থেকে ৫ তারকা দিন।', 'Rate each of the seven categories from 1 to 5 stars.');
    if (!/^\d{4}-\d{2}$/.test(visitMonth) || visitMonth > maxMonth)
      errors.visit_month = t('ভ্রমণের মাস ভবিষ্যতের হতে পারবে না।', 'The visit month cannot be in the future.');
    if (length(title) < titleMin || length(title) > titleMax)
      errors.title = t(
        `শিরোনাম ${formatNumber(titleMin, 'bn')} থেকে ${formatNumber(titleMax, 'bn')} অক্ষরের হতে হবে।`,
        `Title must be ${titleMin} to ${titleMax} characters.`,
      );
    if (length(body) < noteMin || length(body) > noteMax)
      errors.body = t(
        `নোট আবশ্যক: ${formatNumber(noteMin, 'bn')} থেকে ${formatNumber(noteMax, 'bn')} অক্ষর লিখুন।`,
        `A note is required: write ${noteMin} to ${noteMax} characters.`,
      );
    if (!consent) errors.consent = t('জমা দেওয়ার আগে নোটিশে সম্মতি দিন।', 'Agree to the notice before submitting.');
    if (photos.some((photo) => !photoMetadataComplete(photo)))
      errors.media = t(
        'প্রতিটি ছবি ও ভিডিওর বিবরণ লিখুন এবং মালিকানার ঘোষণায় টিক দিন।',
        'Describe every photo and video and tick the ownership declaration.',
      );
    if (!isMember && TURNSTILE_SITE_KEY && !turnstileToken)
      errors.turnstile = t('নিরাপত্তা যাচাইটি সম্পন্ন করুন।', 'Complete the security check.');
    return errors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!online) return; // Send is disabled offline; the draft stays saved on this device
    setFormError(null);
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setErrorFocusRequest((n) => n + 1);
      return;
    }

    setSubmitting(true);
    try {
      // The form is saved first; the stored draft (its own identity, guest scope copy and
      // Idempotency-Key) is what is sent (Offline-Frontend-Guideline 6.2, 6.4).
      const draft = await prepareSend();
      if (!draft) return;
      if (mustWait(draft.retry_after) && draft.last_error) {
        // The server asked not to send again before this time (Retry-After).
        setFormError(sendFailureText(draft.last_error, t, language, draft.retry_after));
        setErrorFocusRequest((n) => n + 1);
        return;
      }
      const outcome = await sendDraft(draft, { interfaceLanguage: language, turnstileToken: isMember ? null : turnstileToken });
      if (outcome.kind === 'failed') {
        adopt(outcome.draft);
        if (outcome.action === 'identity-spent') {
          setIdentity({ clientDraftId: outcome.draft.client_draft_id, receipt: outcome.draft.receipt });
        }
        const error = outcome.error;
        if (error instanceof ApiError) {
          if (error.fieldErrors.length > 0) {
            const mapped: Record<string, string> = {};
            error.fieldErrors.forEach(({ field, code }) => {
              mapped[field] = t(...(FIELD_ERROR_LABEL[code] ?? FIELD_ERROR_LABEL.INVALID_VALUE));
            });
            setFieldErrors(mapped);
          }
          if (error.code === 'RESERVED_DISPLAY_NAME') setFieldErrors({ guest_display_name: error.message });
          if (error.code === 'MEMBER_REVIEW_EXISTS') setFieldErrors({ visit_month: error.message });
        }
        setFormError(
          outcome.draft.last_error
            ? sendFailureText(outcome.draft.last_error, t, language, outcome.draft.retry_after)
            : describeError(error, t),
        );
        setErrorFocusRequest((n) => n + 1);
        return;
      }

      const created: GuestReviewCreated = outcome.created;
      let mediaUploaded = 0;
      const mediaFailed: string[] = [];
      // The review exists now; a refused file does not undo it, it is reported on the receipt.
      if (outcome.draft.author.kind === 'member' && !created.duplicate_recovered) {
        for (const [index, photo] of photos.entries()) {
          setUploadProgress({ done: index, total: photos.length });
          try {
            await uploadReviewMedia(created.review_id, photo);
            mediaUploaded += 1;
          } catch (uploadError: unknown) {
            const code = uploadError instanceof ApiError ? uploadError.fieldErrors[0]?.code : undefined;
            const reason = code && SERVER_MEDIA_TEXT[code] ? t(...SERVER_MEDIA_TEXT[code]) : describeError(uploadError, t);
            mediaFailed.push(`${photo.file.name}: ${reason}`);
          }
        }
      }
      // The server has the review. Its receipt stays with the acknowledged draft until the user confirms
      // saving it, or for 7 days (guideline 6.5); it is shown on the next screen.
      forget();
      onSubmitted({
        ...created,
        receipt: outcome.draft.receipt,
        destinationId: outcome.draft.destination_id,
        clientDraftId: outcome.draft.client_draft_id,
        member: outcome.draft.author.kind === 'member',
        editedAfterFirstSend: outcome.editedAfterFirstSend,
        mediaUploaded,
        mediaFailed,
      });
      setIdentity(newIdentity());
      clearForm();
    } catch (error: unknown) {
      // Only storage or programming errors reach here; sendDraft turns every answer into an outcome.
      setFormError(describeError(error, t));
      setErrorFocusRequest((n) => n + 1);
    } finally {
      settle();
      setSubmitting(false);
      setUploadProgress(null);
      setTurnstileKey((n) => n + 1);
    }
  };

  const errorFor = (field: string) =>
    fieldErrors[field] ? (
      <p id={`${field}-error`} className="text-xs text-error-alert dark:text-red-400">
        {fieldErrors[field]}
      </p>
    ) : null;
  const describedBy = (field: string) => (fieldErrors[field] ? `${field}-error` : undefined);

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="tonal-card p-6 flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="review-destination" className={labelClass}>
          {t('গন্তব্য', 'Destination')}
        </label>
        <select
          id="review-destination"
          value={destinationId}
          onChange={(e) => setDestinationId(e.target.value)}
          aria-invalid={Boolean(fieldErrors.destination_id)}
          aria-describedby={describedBy('destination_id')}
          className={inputClass}
        >
          <option value="">{t('বেছে নিন…', 'Choose…')}</option>
          {destinations.map((d) => (
            <option key={d.id} value={d.id}>
              {pick(language, d.name_bn, d.name_en)}
            </option>
          ))}
        </select>
        {errorFor('destination_id')}
      </div>


      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {isMember ? (
          <div className="flex flex-col gap-1.5">
            <span className={labelClass}>{t('যে নামে প্রকাশিত হবে', 'Published as')}</span>
            <p className="min-h-[44px] flex items-center text-sm font-semibold text-on-surface dark:text-on-dark">{session.displayName}</p>
          </div>
        ) : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="review-name" className={labelClass}>
            {t('আপনার নাম (শুধু মডারেটর দেখবেন; প্রকাশ্যে "বেনামী অতিথি" দেখাবে)', 'Your name (seen only by moderators; shown publicly as "Anonymous guest")')}
          </label>
          <input
            id="review-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={nameMax}
            autoComplete="nickname"
            aria-invalid={Boolean(fieldErrors.guest_display_name)}
            aria-describedby={describedBy('guest_display_name')}
            className={inputClass}
          />
          {errorFor('guest_display_name')}
        </div>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="review-month" className={labelClass}>
            {t('ভ্রমণের মাস', 'Month of visit')}
          </label>
          <input
            id="review-month"
            type="month"
            value={visitMonth}
            max={maxMonth}
            onChange={(e) => setVisitMonth(e.target.value)}
            aria-invalid={Boolean(fieldErrors.visit_month)}
            aria-describedby={describedBy('visit_month')}
            className={inputClass}
          />
          {errorFor('visit_month')}
        </div>
      </div>

      <CategoryRatings
        value={categoryRatings}
        onChange={(next) => {
          setCategoryRatings(next);
          setFieldErrors(({ category_ratings: _c, overall_rating: _o, ...rest }) => rest);
        }}
        error={fieldErrors.category_ratings ?? fieldErrors.overall_rating}
        pendingServerSupport={!CATEGORY_RATINGS_ENABLED}
        categories={parameters?.categories}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="review-traveller" className={labelClass}>
            {t('ভ্রমণকারীর ধরন', 'Traveller type')}
          </label>
          <select id="review-traveller" value={travellerType} onChange={(e) => setTravellerType(e.target.value as TravellerType)} className={inputClass}>
            {travellerOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {t(...label)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="review-comfort" className={labelClass}>
            {t('খরচের ধরন', 'Comfort tier')}
          </label>
          <select id="review-comfort" value={comfortTier} onChange={(e) => setComfortTier(e.target.value as ComfortTier)} className={inputClass}>
            {comfortOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {t(...label)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="review-language" className={labelClass}>
            {t('রিভিউয়ের ভাষা', 'Review language')}
          </label>
          <select
            id="review-language"
            value={reviewLanguage}
            onChange={(e) => setChosenLanguage(e.target.value as ReviewLanguage)}
            aria-describedby="review-language-hint"
            className={inputClass}
          >
            {languageOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {t(...label)}
              </option>
            ))}
          </select>
          <p id="review-language-hint" className="text-[11px] text-on-surface-variant dark:text-on-dark-muted">
            {chosenLanguage
              ? t('আপনার বেছে নেওয়া ভাষা', 'Chosen by you')
              : detectedLanguage
                ? t('আপনার লেখা থেকে শনাক্ত করা', 'Detected from your writing')
                : t('লেখা শুরু করলে শনাক্ত হবে', 'Detected once you start writing')}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="review-title" className={labelClass}>
          {t('শিরোনাম', 'Title')}
        </label>
        <input
          id="review-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={titleMax}
          aria-invalid={Boolean(fieldErrors.title)}
          aria-describedby={describedBy('title')}
          className={inputClass}
        />
        {errorFor('title')}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="review-body" className={labelClass}>
          {t('আপনার নোট (আবশ্যক)', 'Your note (required)')}
        </label>
        <textarea
          id="review-body"
          rows={6}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={noteMax}
          required
          aria-required="true"
          placeholder={t(
            'যাতায়াত, থাকা, খাবার, খরচ ও সতর্কতা নিয়ে লিখুন। ফোন নম্বর বা অন্যের ব্যক্তিগত তথ্য দেবেন না।',
            'Write about transport, stay, food, costs and cautions. Do not include phone numbers or anyone’s personal details.',
          )}
          aria-invalid={Boolean(fieldErrors.body)}
          aria-describedby={`body-count${fieldErrors.body ? ' body-error' : ''}`}
          className={`${inputClass} py-3 font-body`}
        />
        <p id="body-count" className="text-[11px] text-on-surface-variant dark:text-on-dark-muted">
          {formatNumber(length(body), language)} / {formatNumber(noteMax, language)}{' '}
          {length(body) < noteMin && t(`(কমপক্ষে ${formatNumber(noteMin, 'bn')})`, `(at least ${noteMin})`)}
        </p>
        {errorFor('body')}
      </div>

      <div className="flex flex-col gap-1.5">
        <ReviewPhotos photos={photos} onChange={setPhotos} />
        {isMember && (
          <p className="text-[11px] text-muted-foreground">
            {t('ছবি ও ভিডিও খসড়ায় সংরক্ষিত হয় না; পাঠানোর আগে যোগ করুন।', 'Photos and videos are not kept in a saved draft; add them before sending.')}
          </p>
        )}
        {errorFor('media')}
      </div>

      <div className="p-4 rounded-xl bg-surface-container/60 dark:bg-dark-surface-2 flex flex-col gap-3 text-xs text-on-surface-variant dark:text-on-dark-muted">
        <p className="flex gap-2">
          <ShieldCheck size={16} className="text-forest-primary dark:text-neon-lime shrink-0" aria-hidden="true" />
          <span>
            {isMember ? t(
              'আপনার রিভিউ, ছবি ও ভিডিও একজন মডারেটর দেখার পর আপনার নামে প্রকাশিত হবে। জমা দেওয়ার পর আমার রিভিউ-তে এর অবস্থা দেখতে, সম্পাদনা বা প্রত্যাহার করতে পারবেন।',
              'A moderator checks your review, photos and video before they are published under your name. After submitting, follow its status, edit or withdraw it in My reviews.',
            ) : t(
              'আপনার রিভিউ একজন মডারেটর পড়ার পর প্রকাশিত হবে "বেনামী অতিথি" হিসেবে। এই ব্রাউজার থেকে দেওয়া আপনার সব রিভিউতে একই অতিথি ট্যাগ দেখানো হবে, যাতে পাঠকরা বুঝতে পারেন সেগুলো একই অতিথির। অতিথি রেটিং শুধু আলাদা "অতিথি মতামত"-এ গণনা হয়। জমা দেওয়ার পর একটি রিসিপ্ট একবারই দেখানো হবে; সেটি দিয়ে অবস্থা দেখা ও প্রত্যাহার করা যাবে। হারানো রিসিপ্ট পুনরুদ্ধার করা যায় না।',
              'A moderator reads your review before it is published as "Anonymous guest". Your reviews from this browser show the same guest tag, so readers can see they came from the same guest. Guest ratings count only towards the separate Guest Feedback. After submitting you see a receipt once; it lets you check status and withdraw. A lost receipt cannot be recovered.',
            )}
          </span>
        </p>
        <label className="flex items-start gap-2 min-h-[44px] cursor-pointer text-on-surface dark:text-on-dark">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            aria-describedby={describedBy('consent')}
            className="mt-0.5 h-5 w-5 accent-forest-primary dark:accent-neon-lime"
          />
          <span>{t('আমি নোটিশটি পড়েছি এবং সম্মতি দিচ্ছি।', 'I have read the notice and agree.')}</span>
        </label>
        {errorFor('consent')}
      </div>

      {!isMember && TURNSTILE_SITE_KEY && online && (
        <div aria-describedby={describedBy('turnstile')}>
          <TurnstileWidget key={turnstileKey} action={TURNSTILE_ACTION} onToken={setTurnstileToken} />
          {errorFor('turnstile')}
        </div>
      )}

      {formError && (
        <p role="alert" className="p-3 rounded-xl bg-error-container text-sm text-red-900 dark:bg-red-950/40 dark:text-red-200">
          {formError}
        </p>
      )}

      {!online && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">
          <CloudOff size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {draftStatus.error
              ? t('আপনি অফলাইনে আছেন, আর এই ডিভাইসে খসড়া রাখা যাচ্ছে না। সংযোগ ফিরলে পাঠান, এই পাতা বন্ধ করবেন না।', 'You are offline and this device cannot keep the draft. Send it when you are back online, and keep this page open.')
              : t(
                  'আপনি অফলাইনে আছেন। খসড়াটি এই ডিভাইসে সংরক্ষিত থাকছে; সংযোগ ফিরলে পাঠান। নিরাপত্তা যাচাই পাঠানোর সময় হবে।',
                  'You are offline. Your draft is saved on this device; send it when you are back online. The security check runs when you send.',
                )}
          </span>
        </p>
      )}

      {/* The draft line sits here, under the fields, so its first appearance never pushes the part of
          the form being filled in (owner, 1 Dec 2026). */}
      {(draftStatus.savedAt || draftStatus.error) && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          <HardDrive size={14} className="shrink-0" aria-hidden="true" />
          {draftStatus.error ? (
            <span>{t(...FAILURE_TEXT[draftStatus.error])} {t('খসড়া এই ডিভাইসে রাখা যাচ্ছে না।', 'The draft cannot be kept on this device.')}</span>
          ) : (
            <span className="flex-1 min-w-48">
              {draftStatus.restored
                ? t('আপনার সংরক্ষিত খসড়া ফিরিয়ে আনা হয়েছে।', 'Your saved draft was restored.') + ' '
                : ''}
              {t(
                `খসড়া এই ডিভাইসে সংরক্ষিত (${formatTimestamp(draftStatus.savedAt ?? '', language)}), এনক্রিপ্ট করা নয়।`,
                `Draft saved on this device (${formatTimestamp(draftStatus.savedAt ?? '', language)}), not encrypted.`,
              )}
            </span>
          )}
          {draftStatus.lastSendError && !formError && (
            <span className={`basis-full ${draftStatus.needsAttention ? 'text-destructive' : 'text-amber-800 dark:text-amber-300'}`}>
              {draftStatus.needsAttention
                ? t('শেষ চেষ্টায় কিছু বদলাতে হবে: ', 'The last attempt needs a change: ')
                : t('শেষবার পাঠানো যায়নি: ', 'The last attempt was not sent: ')}
              {sendFailureText(draftStatus.lastSendError, t, language, draftStatus.retryAfter)}
            </span>
          )}
          {draftStatus.savedAt && (
            <Dialog>
              <DialogTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive">
                  <Trash2 aria-hidden="true" />
                  {t('খসড়া মুছুন', 'Delete draft')}
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('খসড়াটি মুছবেন?', 'Delete this draft?')}</DialogTitle>
                  <DialogDescription>
                    {t('এই ডিভাইস থেকে খসড়াটি মুছে যাবে এবং ফর্ম খালি হবে। এটি ফেরানো যাবে না।', 'The draft is removed from this device and the form is cleared. This cannot be undone.')}
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button type="button" variant="outline">{t('বাতিল', 'Cancel')}</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button type="button" variant="destructive" onClick={() => void deleteThisDraft()}>
                      <Trash2 aria-hidden="true" />
                      {t('মুছুন', 'Delete')}
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !online || !ready}
        className="self-start inline-flex items-center gap-2 min-h-[44px] px-6 rounded-full bg-forest-primary text-white dark:bg-neon-lime dark:text-dark-bg-base text-sm font-bold font-title disabled:opacity-60"
      >
        <Send size={16} aria-hidden="true" />
        {uploadProgress
          ? t(`আপলোড হচ্ছে ${formatNumber(uploadProgress.done + 1, 'bn')}/${formatNumber(uploadProgress.total, 'bn')}…`, `Uploading ${uploadProgress.done + 1} of ${uploadProgress.total}…`)
          : submitting
            ? t('জমা হচ্ছে…', 'Submitting…')
            : t('রিভিউ জমা দিন', 'Submit review')}
      </button>
      <SlowNetworkHint active={submitting} />
    </form>
  );
};
