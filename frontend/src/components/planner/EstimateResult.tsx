import React, { forwardRef } from 'react';
import { AlertTriangle, ExternalLink, FlaskConical, Info, Users, User } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { formatCalendarDate, formatNumber, localDigits, pick, pickLang } from '../../utils/format';
import { formatTaka, lineQuantityText, noticeLine } from '../../utils/planner';
import type { BilingualText, Estimate, EstimateLine, EstimateTrip, MoneyRange } from '../../types/planner';

const muted = 'text-on-surface-variant dark:text-on-dark-muted';

/** Bilingual API text in the page language, tagged with its own language when it fell back. */
const Text: React.FC<{ value: BilingualText | null | undefined; className?: string }> = ({ value, className }) => {
  const { language } = useLanguage();
  if (!value) return null;
  const lang = pickLang(language, value.bn, value.en);
  // Some server texts carry Latin digits ("দিনে 3 বেলা"); Bangla text gets Bangla numerals (M1-26).
  const shown = (lang ?? language) === 'bn' ? localDigits(pick(language, value.bn, value.en), 'bn') : pick(language, value.bn, value.en);
  return (
    <span lang={lang} className={className}>
      {shown}
    </span>
  );
};

const CONFIDENCE_LOOK: Record<Estimate['confidence']['label'], { bn: string; en: string; tone: string }> = {
  High: { bn: 'উচ্চ', en: 'High', tone: 'bg-primary/10 text-forest-container border-primary/30 dark:text-neon-lime' },
  Medium: { bn: 'মাঝারি', en: 'Medium', tone: 'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800' },
  Low: { bn: 'কম', en: 'Low', tone: 'bg-red-50 text-red-900 border-red-300 dark:bg-red-950/40 dark:text-red-200 dark:border-red-800' },
};

function useMoney() {
  const { language } = useLanguage();
  const taka = (value: number) => formatTaka(value, (n) => formatNumber(n, language));
  const range = (r: MoneyRange) => `${taka(r.low)} – ${taka(r.high)}`;
  return { taka, range };
}

/** Line confidence (0 to 1, 4 decimals) as a whole percentage. */
const percent = (score: string, language: 'bn' | 'en') => `${formatNumber(Math.round(Number(score) * 100), language)}%`;

/** Σs is exact ("9.90"); shown with at most two decimals. */
const periods = (value: string, language: 'bn' | 'en') => {
  const n = Number(value);
  return formatNumber(n, language, Number.isInteger(n) ? 0 : 2);
};

const LineRow: React.FC<{ line: EstimateLine; trip: EstimateTrip }> = ({ line, trip }) => {
  const { language, t } = useLanguage();
  const { taka, range } = useMoney();
  const source = line.source;
  return (
    <li className="py-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="min-w-0 flex flex-col gap-1">
        <p className="font-semibold text-on-surface dark:text-on-dark">
          <Text value={line.name} />
        </p>
        <p className={`text-xs ${muted}`}>
          <Text value={line.category_label} /> · <Text value={line.unit_label} /> · {lineQuantityText(line, trip, t, (n) => formatNumber(n, language), (n) => periods(String(n), language))}
          {' · '}
          {line.shared ? t('দলের ভাগের খরচ', 'Shared by the group') : t('জনপ্রতি খরচ', 'Per traveller')}
        </p>
        <p className={`text-xs ${muted}`}>
          <Text value={source.label} />
          {source.publisher ? <> · {source.publisher}</> : null}
          {' · '}
          {t('যাচাই', 'Checked')} {formatCalendarDate(source.verified_on, language)}
          {source.valid_until ? (
            <>
              {' · '}
              {t('মেয়াদ', 'Valid until')} {formatCalendarDate(source.valid_until, language)}
            </>
          ) : null}
          {' · '}
          {t('নির্ভরযোগ্যতা', 'Confidence')} {percent(line.confidence, language)}
          {source.url ? (
            <>
              {' · '}
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary underline underline-offset-2">
                {t('উৎস', 'Source')}
                <ExternalLink size={12} aria-hidden="true" />
                <span className="sr-only">{t('(নতুন ট্যাবে খুলবে)', '(opens in a new tab)')}</span>
              </a>
            </>
          ) : null}
        </p>
        {line.stale && (
          <p className="self-start text-[11px] font-bold rounded-full border px-2 py-0.5 bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800">
            {t('দাম অনেকদিন যাচাই হয়নি', 'Price not checked recently')}
          </p>
        )}
      </div>
      <div className="shrink-0 sm:text-right">
        <p className="text-base font-bold text-on-surface dark:text-on-dark">{taka(line.display.expected)}</p>
        <p className={`text-xs ${muted}`}>{range(line.display)}</p>
      </div>
    </li>
  );
};

/**
 * One estimate (API.md 5.24.2): totals, the itemised lines with source, date and confidence, the
 * warnings and assumptions, the rule-set version and the "not a quotation" note (E08 acceptance).
 */
export const EstimateResult = forwardRef<HTMLHeadingElement, { estimate: Estimate; outdated: boolean }>(({ estimate, outdated }, headingRef) => {
  const { language, t } = useLanguage();
  const { taka, range } = useMoney();
  const trip = estimate.trip;
  const look = CONFIDENCE_LOOK[estimate.confidence.label];
  const warnings = estimate.warnings;

  return (
    <section aria-labelledby="estimate-heading" className={`flex flex-col gap-4 transition-opacity${outdated ? ' opacity-60' : ''}`}>
      <div className="tonal-card p-6 flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 id="estimate-heading" ref={headingRef} tabIndex={-1} className="text-xl font-bold font-title text-on-surface dark:text-on-dark outline-none">
            {t('আনুমানিক খরচ', 'Estimated cost')}: <Text value={estimate.destination.name} />
          </h2>
          <p className={`text-sm ${muted}`}>
            {formatCalendarDate(trip.start_date, language)} – {formatCalendarDate(trip.end_date, language)} ·{' '}
            {t(`${formatNumber(trip.days, language)} দিন, ${formatNumber(trip.nights, language)} রাত`, `${trip.days} ${trip.days === 1 ? 'day' : 'days'}, ${trip.nights} ${trip.nights === 1 ? 'night' : 'nights'}`)} ·{' '}
            {t(`${formatNumber(trip.party, language)} জন`, `${trip.party} ${trip.party === 1 ? 'traveller' : 'travellers'}`)} · <Text value={trip.tier_label} />
          </p>
        </div>

        {estimate.is_demo && (
          <p role="note" className="flex gap-2 items-start rounded-xl border p-3 text-sm bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-100 dark:border-amber-800">
            <FlaskConical size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t(
              'এগুলো পরীক্ষার জন্য নমুনা দাম, গবেষণা করা দাম নয়। ভ্রমণের সিদ্ধান্তে এই সংখ্যা ব্যবহার করবেন না।',
              'These are demo prices for testing, not researched prices. Do not use these figures to plan a trip.',
            )}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border p-4">
            <p className={`text-xs font-bold ${muted}`}>{t('মোট (প্রত্যাশিত)', 'Total (expected)')}</p>
            <p className="text-3xl font-bold font-title text-on-surface dark:text-on-dark">{taka(estimate.display_total.expected)}</p>
            <p className={`text-xs ${muted}`}>
              {t('সম্ভাব্য পরিসর', 'Likely range')}: {range(estimate.display_total)}
            </p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className={`text-xs font-bold ${muted}`}>{t('জনপ্রতি (প্রত্যাশিত)', 'Per person (expected)')}</p>
            <p className="text-3xl font-bold font-title text-on-surface dark:text-on-dark">{taka(estimate.display_per_person.expected)}</p>
            <p className={`text-xs ${muted}`}>
              {t('সম্ভাব্য পরিসর', 'Likely range')}: {range(estimate.display_per_person)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <p className="inline-flex items-center gap-2">
            <Users size={16} aria-hidden="true" className={muted} />
            {t('দলের ভাগের খরচ', 'Shared by the group')}: <strong>{taka(estimate.display_shared_expected)}</strong>
          </p>
          <p className="inline-flex items-center gap-2">
            <User size={16} aria-hidden="true" className={muted} />
            {t('প্রত্যেকের নিজের খরচ (সবার মিলিয়ে)', 'Individual costs (all travellers)')}: <strong>{taka(estimate.display_individual_expected)}</strong>
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {t('নির্ভরযোগ্যতা', 'Confidence')}:
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${look.tone}`}>{t(look.bn, look.en)}</span>
            <span className={`text-xs font-normal ${muted}`}>({percent(estimate.confidence.score, language)})</span>
          </p>
          <p className={`text-sm ${muted}`}>
            <Text value={estimate.confidence.text} />
          </p>
          {estimate.no_data.length > 0 && Number(estimate.confidence.score) >= 0.8 && (
            // #250: D7 caps the label at Medium while any cost has no price, so the score alone looks contradictory.
            <p className={`text-sm ${muted}`}>
              {t(
                'স্কোর বেশি হলেও কিছু খরচের দাম আমাদের তালিকায় নেই, তাই নির্ভরযোগ্যতা "মাঝারি" দেখানো হয়েছে।',
                'The score is high, but some costs have no price in our list, so confidence is shown as Medium.',
              )}
            </p>
          )}
        </div>
      </div>

      {(warnings.length > 0 || estimate.no_data.length > 0) && (
        <div className="tonal-card p-6 flex flex-col gap-3 border-amber-300 dark:border-amber-800">
          <h3 className="flex items-center gap-2 text-base font-bold font-title text-on-surface dark:text-on-dark">
            <AlertTriangle size={18} className="text-amber-700 dark:text-amber-300" aria-hidden="true" />
            {t('যাচাই করে নিন', 'Check before you rely on this')}
          </h3>
          <ul className="flex flex-col gap-2 text-sm list-disc pl-5">
            {warnings.map((warning, index) => {
              const line = noticeLine(warning, estimate.lines);
              return (
                <li key={`${warning.code}-${warning.record_id ?? index}`}>
                  {line && (
                    <strong>
                      <Text value={line.name} />:{' '}
                    </strong>
                  )}
                  <Text value={warning.text} />
                </li>
              );
            })}
            {estimate.no_data.length > 0 && (
              <li>
                {t('এই খরচগুলোর দাম তালিকায় নেই, তাই মোট খরচে ধরা হয়নি', 'No price is available for these, so they are not in the total')}:{' '}
                {estimate.no_data.map((item, index) => (
                  <React.Fragment key={item.item_key}>
                    {index > 0 && ', '}
                    <strong>
                      <Text value={item.name} />
                    </strong>
                  </React.Fragment>
                ))}
              </li>
            )}
          </ul>
        </div>
      )}

      <div className="tonal-card p-6 flex flex-col">
        <h3 className="text-base font-bold font-title text-on-surface dark:text-on-dark">{t('খরচের বিস্তারিত', 'Cost breakdown')}</h3>
        <ul className="divide-y divide-border">
          {estimate.lines.map((line) => (
            <LineRow key={line.record_id} line={line} trip={estimate.trip} />
          ))}
        </ul>
      </div>

      <div className="tonal-card p-6 flex flex-col gap-3">
        <h3 className="flex items-center gap-2 text-base font-bold font-title text-on-surface dark:text-on-dark">
          <Info size={18} aria-hidden="true" className={muted} />
          {t('যে ধারণাগুলো ধরে হিসাব', 'Assumptions')}
        </h3>
        <ul className="flex flex-col gap-1.5 text-sm list-disc pl-5">
          {estimate.assumptions.map((assumption, index) => (
            <li key={`${assumption.code}-${index}`}>
              <Text value={assumption.text} />
            </li>
          ))}
        </ul>
        <p className="text-sm font-semibold text-on-surface dark:text-on-dark">
          <Text value={estimate.disclaimer} />
        </p>
        <p className={`text-xs ${muted}`}>
          {t('হিসাবের নিয়ম', 'Rules')} <span lang="en">{estimate.rules_version}</span> · {t('দামের তালিকা', 'Price list')}{' '}
          <span lang="en">{estimate.catalogue_version.slice(0, 8)}</span> · {t('হিসাবের তারিখ', 'Calculated on')} {formatCalendarDate(estimate.as_of, language)}
        </p>
      </div>
    </section>
  );
});
EstimateResult.displayName = 'EstimateResult';
