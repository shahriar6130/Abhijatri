import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { DecisionAbout } from '../../types';

/**
 * Which post a moderator decided on and why, for its author (#208). Used in the bell, the inbox, a post's own page, "My
 * posts here" and the appeal form. Spans only, because some of these sit inside a link. The title is missing once the
 * text was erased or the member can no longer open the community.
 */
export const DecisionDetails: React.FC<{ about: Pick<DecisionAbout, 'decision' | 'reason' | 'note'> & Partial<Pick<DecisionAbout, 'subject'>>; said?: string }> = ({ about, said = '' }) => {
  const { t, language } = useLanguage();
  const title = about.subject?.post_title;
  const reason = about.reason && about.decision !== 'PUBLISH' ? about.reason[language === 'bn' ? 'bn' : 'en'] : null;
  const repeated = Boolean(reason && said.includes(reason)); // newer notices already say the reason
  if (!title && (!reason || repeated) && !about.note) return null;
  return (
    <span className="flex flex-col gap-0.5">
      {title && <span className="block break-words"><span className="font-semibold">{about.subject?.kind === 'REPLY' ? t('যে পোস্টে উত্তর দিয়েছিলেন', 'Your reply to') : t('পোস্ট', 'Post')}:</span> “{title}”</span>}
      {reason && !repeated && <span className="block"><span className="font-semibold">{t('কারণ', 'Reason')}:</span> {reason}</span>}
      {about.note && <span className="block break-words whitespace-pre-line"><span className="font-semibold">{t('মডারেটরের নোট', "Moderator's note")}:</span> {about.note}</span>}
    </span>
  );
};
