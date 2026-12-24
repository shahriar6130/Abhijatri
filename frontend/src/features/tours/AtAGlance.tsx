import React from 'react';
import { Link } from 'react-router-dom';
import type { TourWorkspace } from '../../api/tours';
import { SEVERITY_LABEL, SEVERITY_STYLE } from '../../components/destination/AdvisoryCard';
import { useLanguage } from '../../context/LanguageContext';
import { formatCalendarDate, formatDateTime, formatNumber } from '../../utils/format';
import { ACTIVITY, BUDGET_BASIS, BUDGET_INCLUDES, label, PACE, STYLE, TRANSPORT } from './text';

const taka = (value: number, language: 'bn' | 'en') => `৳${formatNumber(value, language)}`;

/**
 * #221: what someone deciding to join checks first, from the summary the server already sends: dates, departure, money,
 * group size, when requests close, the trip's style, and the advisories for its destinations.
 */
export const TourAtAGlance: React.FC<{ tour: TourWorkspace }> = ({ tour }) => {
  const { t, language } = useLanguage();
  const { min, max } = tour.budget ?? { min: null, max: null };
  const money = min != null && max != null && min !== max ? `${taka(min, language)} – ${taka(max, language)}` : min != null ? taka(min, language) : max != null ? taka(max, language) : null;
  const basis = label(BUDGET_BASIS, tour.budget?.basis, t);
  const includes = (tour.budget_includes ?? []).map((code) => label(BUDGET_INCLUDES, code, t)).join(', ');
  const size = tour.members.minimum === tour.members.maximum
    ? t(`${formatNumber(tour.members.maximum, language)} জন`, `${tour.members.maximum} people`)
    : t(`${formatNumber(tour.members.minimum, language)} থেকে ${formatNumber(tour.members.maximum, language)} জন`, `${tour.members.minimum} to ${tour.members.maximum} people`);
  const joined = t(`${formatNumber(tour.members.approved, language)} জন যোগ দিয়েছেন`, `${tour.members.approved} joined`);
  const open = ['RECRUITING', 'DRAFT'].includes(tour.lifecycle);
  const way = [label(STYLE, tour.style, t), label(PACE, tour.pace, t), label(TRANSPORT, tour.transport, t)].filter(Boolean).join(' · ');
  const activities = (tour.activities ?? []).map((code) => label(ACTIVITY, code, t)).join(', ');
  const rows: [string, React.ReactNode][] = [
    [t('তারিখ', 'Dates'), `${formatCalendarDate(tour.start_date, language)} – ${formatCalendarDate(tour.end_date, language)}`],
    ...(tour.departure_city ? [[t('যাত্রা শুরু', 'Leaving from'), tour.departure_city] as [string, React.ReactNode]] : []),
    ...(money ? [[t('বাজেট', 'Budget'), <>{money}{basis && <> <span className="text-muted-foreground">({basis})</span></>}{includes && <span className="block text-xs text-muted-foreground">{t(`এতে আছে: ${includes}`, `Covers: ${includes}`)}</span>}</>] as [string, React.ReactNode]] : []),
    [t('দলের আকার', 'Group size'), <>{`${size}, ${joined}`}<span className="block text-xs text-muted-foreground">{t(`ন্যূনতম ${formatNumber(tour.members.minimum, language)} জন না হলে ট্যুর বাতিল হয়।`, `The tour is cancelled if fewer than ${tour.members.minimum} join.`)}</span></>],
    ...(open && tour.recruit_deadline ? [[t('অনুরোধের শেষ সময়', 'Requests close'), formatDateTime(tour.recruit_deadline, language)] as [string, React.ReactNode]] : []),
    ...(way ? [[t('ধরন', 'Trip style'), way] as [string, React.ReactNode]] : []),
    ...(activities ? [[t('যা করা হবে', 'Activities'), activities] as [string, React.ReactNode]] : []),
  ];
  const names = new Map(tour.destinations.map((d) => [d.id, t(d.name_bn, d.name_en)]));
  return (
    <section aria-labelledby="glance-h" className="flex flex-col gap-3">
      <h3 id="glance-h" className="font-bold">{t('এক নজরে ট্যুর', 'Trip at a glance')}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {rows.map(([name, value]) => <React.Fragment key={name}><dt className="font-semibold">{name}</dt><dd>{value}</dd></React.Fragment>)}
      </dl>
      {!!tour.advisories?.length && (
        <ul className="flex flex-col gap-2" aria-label={t('গন্তব্যের সতর্কবার্তা', 'Destination advisories')}>
          {tour.advisories.map((advisory) => {
            const style = SEVERITY_STYLE[advisory.severity] ?? SEVERITY_STYLE.INFO;
            const Icon = style.icon;
            return (
              <li key={`${advisory.destination_id}-${advisory.title_en}`} className={`rounded-xl border p-3 text-sm ${style.box}`}>
                <p className={`flex flex-wrap items-center gap-2 text-xs font-semibold ${style.ink}`}>
                  <Icon size={16} aria-hidden="true" />
                  <span>{t(...(SEVERITY_LABEL[advisory.severity] ?? SEVERITY_LABEL.INFO))}</span>
                  <span aria-hidden="true">•</span>
                  <span>{names.get(advisory.destination_id) ?? ''}</span>
                  <span className="ml-auto font-normal">{t('মেয়াদ', 'Valid until')}: {formatCalendarDate(advisory.valid_until, language)}</span>
                </p>
                <p className="mt-1">{t(advisory.title_bn, advisory.title_en)} <Link to={`/destinations/${advisory.destination_id}`} className="font-semibold underline underline-offset-2">{t('গাইডে দেখুন', 'See the guide')}</Link></p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
