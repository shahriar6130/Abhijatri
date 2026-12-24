import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator, FlaskConical } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useApiResource } from '../../hooks/useApiResource';
import { useOnlineStatus } from '../../hooks/useNetworkState';
import { listPlannerDestinations } from '../../api/planner';
import { readEstimate, type KeptEstimate } from '../../offline/estimateStore';
import { useEstimateOwner } from './KeptEstimates';
import { formatCalendarDate, formatDateTime, formatNumber, pick, pickLang } from '../../utils/format';
import { TIER_NAMES, formatTaka, optionTier } from '../../utils/planner';
import type { PackCosts, PlannerTier } from '../../types/planner';
import { buttonVariants } from '@/components/ui/button';

/**
 * "Trip cost" on a destination page (E13, #181).
 *
 * Online: opens the planner with this destination chosen, shown only when the destination has a price list
 * (GET /planner/destinations), so the link never leads to a planner that cannot calculate.
 * Offline: an estimate needs the server, so the card shows what the device has instead: the traveller's last
 * estimate for this destination (guests included) and the price list saved with the offline pack (`costs`).
 * With neither, it is hidden.
 */
export const PlanCostCard: React.FC<{ destinationId: string; className?: string; packCosts?: PackCosts | null }> = ({
  destinationId,
  className,
  packCosts = null,
}) => {
  const { t } = useLanguage();
  const online = useOnlineStatus();
  const { data } = useApiResource((signal) => (online ? listPlannerDestinations(signal) : Promise.resolve(null)), [online]);
  const [kept, setKept] = useState<KeptEstimate | null>(null);
  const owner = useEstimateOwner();

  useEffect(() => {
    let live = true;
    // Only this guest's or member's own copy (#181); none while the guest tag is still being read.
    void (owner ? readEstimate(owner, destinationId) : Promise.resolve(null)).then((row) => {
      if (live) setKept(row);
    });
    return () => {
      live = false;
    };
  }, [owner, destinationId]);

  const heading = (
    <h2 id="plan-cost-heading" className="flex items-center gap-2 text-sm font-bold font-title text-foreground">
      <Calculator size={16} className="text-primary" aria-hidden="true" />
      {t('ভ্রমণের খরচ', 'Trip cost')}
    </h2>
  );

  if (!online) {
    if (!kept && !packCosts) return null;
    return (
      <section aria-labelledby="plan-cost-heading" className={className}>
        {heading}
        {kept && <KeptSummary kept={kept} />}
        {packCosts && <PackPrices costs={packCosts} />}
      </section>
    );
  }

  if (!data?.some((d) => d.id === destinationId)) return null;

  return (
    <section aria-labelledby="plan-cost-heading" className={className}>
      {heading}
      <p className="text-sm text-muted-foreground">
        {t(
          'আপনার দল, দিন ও পছন্দ অনুযায়ী উৎস ও তারিখসহ খরচের হিসাব দেখুন; হিসাবটি এই ডিভাইসে অফলাইনের জন্যও থাকবে।',
          'See an itemised estimate with sources and dates for your group, days and choices; it is also kept on this device for offline use.',
        )}
      </p>
      <Link to={`/planner?destination=${encodeURIComponent(destinationId)}`} className={buttonVariants({ size: 'sm', className: 'self-start' })}>
        <Calculator aria-hidden="true" />
        {t('খরচের হিসাব করুন', 'Plan the cost')}
      </Link>
    </section>
  );
};

/** The last estimate for this destination: total range, party and when it was calculated, with a link to it. */
const KeptSummary: React.FC<{ kept: KeptEstimate }> = ({ kept }) => {
  const { language, t } = useLanguage();
  const taka = (n: number) => formatTaka(n, (v) => formatNumber(v, language));
  const { display_total: total, display_per_person: each, trip } = kept.estimate;
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border p-3">
      <p className="text-xs font-bold text-muted-foreground">{t('আপনার শেষ হিসাব (এই ডিভাইসে রাখা)', 'Your last estimate (kept on this device)')}</p>
      <p className="text-base font-bold text-foreground">
        {taka(total.low)} – {taka(total.high)}
      </p>
      <p className="text-xs text-muted-foreground">
        {t(
          `${formatNumber(trip.party, language)} জন, ${formatNumber(trip.days, language)} দিন · জনপ্রতি প্রায় ${taka(each.expected)} · ${formatDateTime(kept.saved_at, language)}-এ হিসাব করা`,
          `${trip.party} traveller${trip.party === 1 ? '' : 's'}, ${trip.days} day${trip.days === 1 ? '' : 's'} · about ${taka(each.expected)} each · calculated ${formatDateTime(kept.saved_at, language)}`,
        )}
      </p>
      <Link
        to={`/planner?destination=${encodeURIComponent(kept.destination_id)}`}
        className={buttonVariants({ size: 'sm', variant: 'outline', className: 'self-start' })}
      >
        {t('পুরো হিসাব দেখুন', 'Open the full estimate')}
      </Link>
    </div>
  );
};

/** The price list saved with the offline pack, one comfort tier at a time (expected price and unit). */
const PackPrices: React.FC<{ costs: PackCosts }> = ({ costs }) => {
  const { language, t } = useLanguage();
  const [tier, setTier] = useState<PlannerTier>(costs.tiers.includes('standard') ? 'standard' : (costs.tiers[0] ?? 'standard'));
  const items = costs.groups.flatMap((group) => group.items).filter((item) => optionTier(item, tier));
  const taka = (n: number) => formatTaka(n, (v) => formatNumber(v, language));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-bold text-muted-foreground">{t('অফলাইন প্যাকে রাখা দামের তালিকা', 'Price list saved with the offline pack')}</p>
      {costs.is_demo && (
        <p className="flex gap-2 items-start text-xs font-semibold text-amber-800 dark:text-amber-200">
          <FlaskConical size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t('এগুলো শুধু পরীক্ষার নমুনা দাম।', 'These are demo prices for testing only.')}
        </p>
      )}
      {costs.tiers.length > 1 && (
        <div role="group" aria-label={t('আরামের ধরন', 'Comfort tier')} className="flex flex-wrap gap-1.5">
          {costs.tiers.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === tier}
              onClick={() => setTier(value)}
              className={`min-h-9 rounded-md border px-2.5 text-xs font-semibold ${value === tier ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground'}`}
            >
              {t(...TIER_NAMES[value])}
            </button>
          ))}
        </div>
      )}
      <ul className="flex flex-col divide-y divide-border text-sm">
        {items.map((item) => {
          const price = optionTier(item, tier);
          if (!price) return null;
          return (
            <li key={item.item_key} className="flex items-baseline justify-between gap-3 py-1.5">
              <span lang={pickLang(language, item.name.bn, item.name.en)} className="min-w-0 text-foreground">
                {pick(language, item.name.bn, item.name.en)}
              </span>
              <span className="shrink-0 text-right text-xs text-muted-foreground">
                {taka(price.display.expected)} {pick(language, price.unit_label.bn, price.unit_label.en)}
                <br />
                {t('যাচাই', 'Checked')} {formatCalendarDate(price.verified_on, language)}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">
        {t('প্রত্যাশিত দাম; পুরো হিসাবের জন্য ইন্টারনেট লাগবে।', 'Expected prices; a full estimate needs a connection.')}
      </p>
    </div>
  );
};
