import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Loader2, Scale } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { compareEstimate } from '../../api/planner';
import { SlowNetworkHint, describeError } from '../common/StatusViews';
import { formatNumber } from '../../utils/format';
import { budgetFit, formatTaka, type BudgetBasis, type BudgetFit } from '../../utils/planner';
import type { CompareResult, Estimate, EstimateRequest, PlannerAlternative } from '../../types/planner';
import { Button } from '@/components/ui/button';

const muted = 'text-on-surface-variant dark:text-on-dark-muted';

const FIT_LOOK: Record<BudgetFit, { bn: string; en: string; tone: string }> = {
  within: { bn: 'বাজেটের মধ্যে', en: 'Within budget', tone: 'bg-primary/10 border-primary/30' },
  tight: { bn: 'বাজেট টানাটানি', en: 'Tight', tone: 'bg-amber-50 border-amber-300 dark:bg-amber-950/40 dark:border-amber-800' },
  unknown: { bn: 'নিশ্চিত বলা যাচ্ছে না', en: 'Cannot say yet', tone: 'bg-muted border-border' },
  over: { bn: 'বাজেটের বেশি', en: 'Over budget', tone: 'bg-red-50 border-red-300 dark:bg-red-950/40 dark:border-red-800' },
};

function useTaka() {
  const { language } = useLanguage();
  return (value: number) => formatTaka(value, (n) => formatNumber(n, language));
}

/** #252 (PC-13 i): the result against the traveller's budget, using the low–expected–high range. */
export const BudgetCheck: React.FC<{ budget: number; basis: BudgetBasis; estimate: Estimate }> = ({ budget, basis, estimate }) => {
  const { t } = useLanguage();
  const taka = useTaka();
  const { fit, left } = budgetFit(budget, basis, estimate);
  const look = FIT_LOOK[fit];
  const range = basis === 'person' ? estimate.display_per_person : estimate.display_total;
  const whose = basis === 'person' ? t('জনপ্রতি', 'per person') : t('পুরো দলের', 'for the whole group');
  const detail: Record<BudgetFit, string> = {
    within: t(
      `সর্বোচ্চ সম্ভাব্য খরচ ${taka(range.high)}-ও আপনার বাজেটের মধ্যে; প্রত্যাশিত খরচের পর ${taka(left)} বাঁচবে।`,
      `Even the high end, ${taka(range.high)}, fits your budget; about ${taka(left)} is left at the expected cost.`,
    ),
    tight: t(
      `প্রত্যাশিত খরচ বাজেটের মধ্যে (${taka(left)} বাকি), কিন্তু দাম বেশি হলে ${taka(range.high)} পর্যন্ত যেতে পারে।`,
      `The expected cost fits (${taka(left)} left), but prices could reach ${taka(range.high)}.`,
    ),
    unknown: t(
      `প্রত্যাশিত খরচ বাজেটের মধ্যে (${taka(left)} বাকি), কিন্তু কিছু খরচের দাম নেই, তাই আসল খরচ বেশি হবে।`,
      `The expected cost fits (${taka(left)} left), but some costs have no price, so the real cost will be higher.`,
    ),
    over: t(`প্রত্যাশিত খরচ বাজেটের চেয়ে ${taka(-left)} বেশি।`, `The expected cost is ${taka(-left)} over your budget.`),
  };
  return (
    <section aria-labelledby="planner-budget-heading" className={`rounded-xl border p-4 flex flex-col gap-1 ${look.tone}`}>
      <h3 id="planner-budget-heading" className="text-sm font-bold">
        {t('বাজেট', 'Budget')} {taka(budget)} {whose}: {t(look.bn, look.en)}
      </h3>
      <p className="text-sm">{detail[fit]}</p>
    </section>
  );
};

const CHANGE_NAMES: Record<PlannerAlternative['change'], [string, string]> = {
  tier: ['খরচের ধরন', 'Comfort tier'],
  intercity_transport: ['যাতায়াত', 'Getting there'],
  accommodation: ['থাকার জায়গা', 'Where to stay'],
  local_transport: ['স্থানীয় যাতায়াত', 'Getting around'],
};

/**
 * #253 (PC-13 iii): which choices change the total most. One request when the traveller asks, priced by the
 * server with the same engine (API.md 5.24.2a). Cheapest change first.
 */
export const ComparePanel: React.FC<{ request: EstimateRequest; outdated: boolean }> = ({ request, outdated }) => {
  const { t } = useLanguage();
  const taka = useTaka();
  const [result, setResult] = useState<CompareResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const call = useRef<AbortController | null>(null);
  const key = JSON.stringify(request);

  useEffect(() => {
    setResult(null);
    setProblem(null);
    return () => call.current?.abort();
  }, [key]);

  const run = async () => {
    call.current?.abort();
    const controller = new AbortController();
    call.current = controller;
    setBusy(true);
    setProblem(null);
    try {
      const found = await compareEstimate(request, controller.signal);
      if (!controller.signal.aborted) setResult(found);
    } catch (error) {
      if (!controller.signal.aborted) setProblem(describeError(error, t));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const sorted = result ? [...result.alternatives].sort((a, b) => a.difference - b.difference) : [];
  const difference = (n: number) =>
    n === 0 ? t('একই', 'same') : n < 0 ? t(`${taka(-n)} কম`, `${taka(-n)} less`) : t(`${taka(n)} বেশি`, `${taka(n)} more`);

  return (
    <section aria-labelledby="planner-compare-heading" className="rounded-xl border border-border p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="planner-compare-heading" className="text-base font-bold">
          {t('কোন পছন্দে খরচ সবচেয়ে বদলায়', 'What changes the total most')}
        </h3>
        {!result && (
          <Button type="button" variant="outline" disabled={busy || outdated} onClick={() => void run()}>
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Scale aria-hidden="true" />}
            {t('বিকল্পগুলোর সাথে তুলনা করুন', 'Compare with the alternatives')}
          </Button>
        )}
      </div>
      {!result && !problem && (
        <p className={`text-sm ${muted}`}>
          {outdated
            ? t('আগে নতুন তথ্যে আবার হিসাব করুন।', 'Calculate again with the new details first.')
            : t('একই ভ্রমণ অন্য খরচের ধরনে আর প্রতিটি অন্য বিকল্পে কত পড়বে, তা দেখুন।', 'See what the same trip costs at the other comfort tiers and with each other option.')}
        </p>
      )}
      <SlowNetworkHint active={busy} />
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {result && sorted.length === 0 && <p className={`text-sm ${muted}`}>{t('এই ভ্রমণের জন্য অন্য কোনো দামসহ বিকল্প নেই।', 'There are no other priced options for this trip.')}</p>}
      {result && sorted.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" aria-live="polite">
          {sorted.map((alt) => (
            <li key={`${alt.change}:${alt.key}`} className="py-2.5 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{t(alt.name.bn, alt.name.en)}</p>
                <p className={`text-xs ${muted}`}>
                  {t(...CHANGE_NAMES[alt.change])} · {t('মোট', 'Total')} {taka(alt.display_total.expected)}
                  {alt.incomplete && <> · {t('কিছু খরচের দাম নেই, তাই মোট কম দেখাচ্ছে', 'some costs have no price, so the total looks lower')}</>}
                </p>
              </div>
              <p className={`shrink-0 inline-flex items-center gap-1 text-sm font-bold ${alt.difference < 0 ? 'text-forest-container dark:text-neon-lime' : ''}`}>
                {alt.difference < 0 ? <ArrowDownRight size={14} aria-hidden="true" /> : alt.difference > 0 ? <ArrowUpRight size={14} aria-hidden="true" /> : null}
                {difference(alt.difference)}
              </p>
            </li>
          ))}
        </ul>
      )}
      {result && (
        <p className={`text-xs ${muted}`}>
          {t(
            `প্রতিটি সারি একটি পরিবর্তনসহ পুরো হিসাব; বর্তমান মোট ${taka(result.base_display_total.expected)}।`,
            `Each row is a full estimate with one change; the current total is ${taka(result.base_display_total.expected)}.`,
          )}
        </p>
      )}
    </section>
  );
};
