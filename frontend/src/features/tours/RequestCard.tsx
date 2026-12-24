/** One request to join a tour, as its organisers see it (spec 8.4, #222): who is asking, then the two answers. */
import React from 'react';
import { BadgeCheck } from 'lucide-react';
import type { JoinRequestView } from '../../api/tours';
import { useLanguage } from '../../context/LanguageContext';
import { formatDateTime, formatNumber, formatRelative, localDigits, pick } from '../../utils/format';
import { GENDER_LABEL, labelOf } from '../../utils/verificationLabels';
import { COMPANION_AGE, DIVISION, label, REQUEST_PROBLEM } from './text';

const chip = 'rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold';

export const RequestCard: React.FC<{ request: JoinRequestView; question?: string | null; tour?: React.ReactNode; children: React.ReactNode }> = ({ request, question, tour, children }) => {
  const { t, language } = useLanguage();
  const { companions = [], shared_communities: shared = [], completed_tours: done } = request;
  return (
    <article className="tonal-card p-5 flex flex-col gap-3" aria-label={t(`${request.first_name}-এর অনুরোধ`, `Request from ${request.first_name}`)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong className="text-lg">{request.first_name}</strong>
        {request.verified && <span className="inline-flex items-center gap-1 text-sm"><BadgeCheck aria-hidden="true" size={16} className="text-forest-primary dark:text-neon-lime" />{t('যাচাইকৃত সদস্য', 'Verified Member')}</span>}
        <span className="rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200 px-2.5 py-0.5 text-xs font-bold">{t('আপনার উত্তরের অপেক্ষায়', 'Waiting for your answer')}</span>
      </div>
      {tour && <p className="text-sm">{tour}</p>}
      <p className="flex flex-wrap gap-2">
        {request.age_band && <span className={chip}>{t(`বয়স ${localDigits(request.age_band, language)}`, `Age ${request.age_band}`)}</span>}
        {request.gender && <span className={chip}>{labelOf(GENDER_LABEL, request.gender, t)}</span>}
        {request.home_division && <span className={chip}>{t(`${label(DIVISION, request.home_division, t)} বিভাগ`, `${label(DIVISION, request.home_division, t)} division`)}</span>}
        <span className={chip}>{t(`${formatNumber(request.seats, language)}টি আসন`, `${request.seats} seat${request.seats === 1 ? '' : 's'}`)}</span>
        {done != null && <span className={chip}>{t(`সম্পন্ন ট্যুর: ${formatNumber(done, language)}`, `Completed tours: ${done}`)}</span>}
        {request.match?.score != null && <span className={chip}>{t(`মিল ${formatNumber(request.match.score, language)}%`, `Match ${request.match.score}%`)}</span>}
      </p>
      {request.created_at && <p className="text-sm text-on-surface-variant dark:text-on-dark-muted"><time dateTime={request.created_at} title={formatDateTime(request.created_at, language)}>{t(`অনুরোধ করেছেন ${formatRelative(request.created_at, language)}`, `Asked ${formatRelative(request.created_at, language)}`)}</time></p>}
      {companions.length > 0 && <p className="text-sm"><span className="font-semibold">{t('সঙ্গে আসছেন', 'Coming along')}:</span> {companions.map((c) => `${c.first_name} (${c.relationship}, ${label(COMPANION_AGE, c.age_band, t)})`).join('; ')}</p>}
      {shared.length > 0 && <p className="text-sm"><span className="font-semibold">{t('আপনারা দুজনেই আছেন', 'You are both in')}:</span> {shared.map((c) => pick(language, c.name_bn, c.name_en)).join(', ')}</p>}
      {request.answer && <div className="text-sm"><p className="font-semibold">{question || t('প্রশ্নের উত্তর', 'Answer to your question')}</p><p className="break-words whitespace-pre-line">{request.answer}</p></div>}
      {request.message && <div className="text-sm"><p className="font-semibold">{t('বার্তা', 'Message')}</p><p className="break-words whitespace-pre-line">{request.message}</p></div>}
      {!request.can_be_approved && <p className="text-sm font-semibold text-error-alert">{t('এই অনুরোধ এখন গ্রহণ করা যাবে না।', "This request can't be approved right now.")}{request.problem ? ` ${label(REQUEST_PROBLEM, request.problem, t)}` : ''}</p>}
      <div className="flex flex-wrap gap-2">{children}</div>
    </article>
  );
};
