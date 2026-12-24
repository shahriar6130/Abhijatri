import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { formatNumber } from '../../utils/format';
import { COUNTRIES, cleanLocal, phoneProblem, type PhoneValue } from '../../utils/phone';

const box = 'min-h-11 rounded-xl border border-surface-muted/40 bg-white/70 dark:bg-dark-surface-2 px-3 py-2.5 text-sm';

/**
 * A country and the number after its code (#200). With `bangladeshOnly` the other countries are listed but can't be
 * picked, because the server can't text them yet. A wrong operator prefix is said while typing, not after sending.
 */
export const PhoneField: React.FC<{
  id: string; label: string; value: PhoneValue; onChange: (value: PhoneValue) => void; bangladeshOnly?: boolean; autoComplete?: string;
}> = ({ id, label, value, onChange, bangladeshOnly = false, autoComplete }) => {
  const { t, language } = useLanguage();
  const problem = phoneProblem(value);
  const bd = value.country === 'BD';
  const missing = (value.local.startsWith('0') ? 11 : 10) - value.local.length;
  const wrong = problem === 'PREFIX';
  const hint = wrong
    ? t('বাংলাদেশের মোবাইল নম্বর 013 থেকে 019 দিয়ে শুরু হয়।', 'A Bangladeshi mobile number starts with 013 to 019.')
    : bd && value.local && problem === 'SHORT'
      ? t(`আরও ${formatNumber(missing, language)}টি অঙ্ক দিন।`, `${missing} more digit${missing === 1 ? '' : 's'} needed.`)
      : bangladeshOnly
        ? t('এখন শুধু বাংলাদেশের মোবাইল নম্বর যাচাই করা যায়।', 'Only Bangladeshi mobile numbers can be verified for now.')
        : bd ? t('১১ অঙ্কের মোবাইল নম্বর।', 'An 11-digit mobile number.') : t('দেশের কোড ছাড়া নম্বরটি লিখুন।', 'The number without the country code.');
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-bold text-on-surface-variant dark:text-on-dark-muted">{label}</label>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t(`${label}: দেশ`, `${label}: country`)}
          className={`${box} max-w-full sm:w-56`}
          value={value.country}
          onChange={(e) => onChange({ country: e.target.value, local: cleanLocal(e.target.value, value.local) })}
        >
          {COUNTRIES.filter((c) => !bangladeshOnly || c.code !== 'OTHER').map((c) => (
            <option key={c.code} value={c.code} disabled={bangladeshOnly && c.code !== 'BD'}>
              {c.flag} {c.code === 'OTHER' ? t(c.bn, c.en) : `${c.dial} ${t(c.bn, c.en)}`}{bangladeshOnly && c.code !== 'BD' ? ` (${t('শিগগিরই', 'coming soon')})` : ''}
            </option>
          ))}
        </select>
        {value.country === 'OTHER' && <span aria-hidden="true" className="self-center font-bold">+</span>}
        <input
          id={id}
          className={`${box} flex-1 min-w-40`}
          inputMode="numeric"
          autoComplete={autoComplete}
          placeholder={bd ? '01XXXXXXXXX' : value.country === 'OTHER' ? t('দেশের কোডসহ', 'with the country code') : ''}
          value={value.local}
          onChange={(e) => onChange({ ...value, local: cleanLocal(value.country, e.target.value) })}
          aria-invalid={wrong || undefined}
          aria-describedby={`${id}-hint`}
        />
      </div>
      <p id={`${id}-hint`} aria-live="polite" className={`text-xs ${wrong ? 'text-error-alert font-semibold' : 'text-on-surface-variant dark:text-on-dark-muted'}`}>
        {value.country === 'OTHER' && !wrong ? t('দেশের কোডসহ পুরো নম্বর লিখুন।', 'The full number with the country code.') : hint}
      </p>
    </div>
  );
};
