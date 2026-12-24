import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calculator, CalendarClock, FlaskConical, Loader2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useApiResource } from '../hooks/useApiResource';
import { useOnlineStatus } from '../hooks/useNetworkState';
import { ApiError } from '../api/client';
import { createEstimate, getPlannerOptions, listPlannerDestinations } from '../api/planner';
import { EmptyState, ErrorState, LoadingState, SlowNetworkHint, describeError } from '../components/common/StatusViews';
import { EstimateResult } from '../components/planner/EstimateResult';
import { SaveBriefPanel } from '../components/planner/SaveBriefPanel';
import { BudgetCheck, ComparePanel } from '../components/planner/DecisionHelp';
import { TripLinks } from '../components/planner/TripLinks';
import { KeptEstimates, useEstimateOwner } from '../components/planner/KeptEstimates';
import { keepEstimate } from '../offline/estimateStore';
import { currentDisplayDate, formatCalendarDate, formatNumber, localDigits, pick, pickLang } from '../utils/format';
import {
  CHOICE_GROUPS,
  PLANNER_LIMITS,
  TIER_NAMES,
  addDays,
  budgetAmount,
  buildEstimateRequest,
  dropMisfits,
  dropUnpriced,
  fitsTrip,
  emptyPlannerForm,
  notIncludedGroups,
  plannerFormFromParams,
  plannerFormToParams,
  formatTaka,
  optionTier,
  plannerFieldErrors,
  validatePlannerForm,
  type PlannerErrors,
  type PlannerField,
  type PlannerForm,
} from '../utils/planner';
import type { BilingualText, Estimate, EstimateRequest, PlannerChoiceGroup, PlannerOptionItem, PlannerOptions, PlannerTier } from '../types/planner';
import { Button } from '@/components/ui/button';

const inputClass =
  'w-full min-w-0 h-11 rounded-md border border-input bg-transparent px-3 py-1 text-base md:text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30 disabled:opacity-50';
const labelClass = 'text-xs font-bold text-on-surface-variant dark:text-on-dark-muted';
const muted = 'text-on-surface-variant dark:text-on-dark-muted';

const TIER_TEXT: Record<PlannerTier, { name: [string, string]; hint: [string, string] }> = {
  economy: { name: TIER_NAMES.economy, hint: ['কম খরচে, সাধারণ ব্যবস্থা', 'Lower cost, basic options'] },
  standard: { name: TIER_NAMES.standard, hint: ['আরামদায়ক, মাঝারি খরচ', 'Comfortable, mid-range'] },
  premium: { name: TIER_NAMES.premium, hint: ['বেশি আরাম, বেশি খরচ', 'More comfort, higher cost'] },
};

/** The order fields are focused in when a calculation is refused. */
const FIELD_ORDER: PlannerField[] = [
  'destination_id',
  'start_date',
  'days',
  'nights',
  'party',
  'tier',
  'intercity_transport',
  'accommodation',
  'local_transport',
  'activities',
  'meals_per_day',
  'vehicle_days',
  'traveller_types',
];

const Bi: React.FC<{ value: BilingualText | null | undefined }> = ({ value }) => {
  const { language } = useLanguage();
  if (!value) return null;
  const lang = pickLang(language, value.bn, value.en);
  const text = pick(language, value.bn, value.en);
  return <span lang={lang}>{(lang ?? language) === 'bn' ? localDigits(text, 'bn') : text}</span>;
};

const FieldError: React.FC<{ id: string; message?: string }> = ({ id, message }) =>
  message ? (
    <p id={`${id}-error`} className="text-xs font-semibold text-red-700 dark:text-red-400">
      {message}
    </p>
  ) : null;

/** One option's price for the chosen tier ("৳1,500 per person"), or that this tier has no price. */
const OptionPrice: React.FC<{ item: PlannerOptionItem; tier: PlannerTier }> = ({ item, tier }) => {
  const { language, t } = useLanguage();
  const price = optionTier(item, tier);
  if (!price) return <span className={`text-xs ${muted}`}>{t('এই ধরনে দাম নেই', 'No price for this tier')}</span>;
  return (
    <span className={`text-xs ${muted}`}>
      {formatTaka(price.display.expected, (n) => formatNumber(n, language))} <Bi value={price.unit_label} />
      {price.freshness !== 'fresh' && <> · {t('পুরোনো দাম', 'Older price')}</>}
    </span>
  );
};

/** A radio list for one choice group, with "not needed" first (API: a missing choice means not needed). */
const ChoiceGroup: React.FC<{
  group: PlannerChoiceGroup;
  label: BilingualText;
  items: PlannerOptionItem[];
  tier: PlannerTier;
  value: string | null;
  error?: string;
  disabled: boolean;
  trip: Pick<PlannerForm, 'days' | 'nights'>;
  onChange: (value: string) => void;
}> = ({ group, label, items, tier, value, error, disabled, trip, onChange }) => {
  const { language, t } = useLanguage();
  const none: Record<PlannerChoiceGroup, [string, string]> = {
    intercity_transport: ['লাগবে না (নিজের ব্যবস্থা)', 'Not needed (own arrangement)'],
    accommodation: ['লাগবে না (যেমন আত্মীয়ের বাসায়)', 'Not needed (e.g. staying with family)'],
    local_transport: ['লাগবে না', 'Not needed'],
  };
  return (
    <fieldset id={`planner-${group}`} tabIndex={-1} aria-describedby={error ? `planner-${group}-error` : undefined} className="flex flex-col gap-2 outline-none" disabled={disabled}>
      <legend className={`${labelClass} mb-1`}>
        <Bi value={label} />
      </legend>
      {items.map((item) => {
        // #248: an option with no price in this tier cannot be chosen (D8: no fallback to another tier).
        // #249: a fixed-length package fits only a trip of exactly its length.
        const misfit = !fitsTrip(item, trip);
        const unavailable = !optionTier(item, tier) || misfit;
        return (
        <label key={item.item_key} className={`flex items-start gap-3 rounded-lg border border-border p-3 min-h-11 has-[:checked]:border-primary has-[:checked]:bg-primary/5 ${unavailable ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
          <input type="radio" name={group} value={item.item_key} checked={value === item.item_key} disabled={unavailable} onChange={() => onChange(item.item_key)} className="mt-1 size-4 accent-[var(--primary)]" />
          <span className="flex flex-col gap-0.5 min-w-0">
            <span className="text-sm font-semibold text-on-surface dark:text-on-dark">
              <Bi value={item.name} />
            </span>
            {item.description && (
              <span className={`text-xs ${muted}`}>
                <Bi value={item.description} />
              </span>
            )}
            <OptionPrice item={item} tier={tier} />
            {item.fixed_days != null && (
              <span className={`text-[11px] ${misfit ? 'font-semibold text-amber-800 dark:text-amber-200' : muted}`}>
                {t(
                  `শুধু ${formatNumber(item.fixed_days, language)} দিন ${formatNumber(item.fixed_nights ?? 0, language)} রাতের ভ্রমণের জন্য${misfit ? '; বেছে নিতে দিন ও রাত সেভাবে দিন।' : '।'}`,
                  `Only for a ${item.fixed_days}-day, ${item.fixed_nights ?? 0}-night trip${misfit ? '; set the days and nights to match to choose it.' : '.'}`,
                )}
              </span>
            )}
          </span>
        </label>
        );
      })}
      <label className="flex items-center gap-3 rounded-lg border border-border p-3 min-h-11 cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary/5">
        <input type="radio" name={group} value="" checked={value === ''} onChange={() => onChange('')} className="size-4 accent-[var(--primary)]" />
        <span className="text-sm text-on-surface dark:text-on-dark">{t(...none[group])}</span>
      </label>
      <FieldError id={`planner-${group}`} message={error} />
    </fieldset>
  );
};

/** Every option and activity of a destination by item key, for price checks per tier. */
function itemsByKey(opts: PlannerOptions): Record<string, PlannerOptionItem> {
  return Object.fromEntries(opts.groups.flatMap((g) => g.items).map((item) => [item.item_key, item]));
}

/** The choice groups this destination offers (some have no local transport, for example). */
function offeredGroups(opts: PlannerOptions | null): PlannerChoiceGroup[] {
  if (!opts) return [];
  return CHOICE_GROUPS.filter((group) => opts.groups.some((g) => g.group === group && g.items.length > 0));
}

const GROUP_NAMES: Record<PlannerChoiceGroup, [string, string]> = {
  intercity_transport: ['যাতায়াত', 'Getting there'],
  accommodation: ['থাকার জায়গা', 'Where to stay'],
  local_transport: ['স্থানীয় যাতায়াত', 'Getting around'],
};

/** #246: what the traveller left out ("not needed"), said next to the result so a low total is not misread. */
const NotIncluded: React.FC<{ request: EstimateRequest; opts: PlannerOptions | null }> = ({ request, opts }) => {
  const { t } = useLanguage();
  if (!opts || opts.destination.id !== request.destination_id) return null;
  const left = notIncludedGroups(request, offeredGroups(opts));
  if (left.length === 0) return null;
  return (
    <p role="note" className="rounded-xl border p-3 text-sm bg-muted border-border">
      {t('এই হিসাবে ধরা হয়নি (আপনি "লাগবে না" বেছেছেন)', 'Not included in this estimate (you chose "Not needed")')}:{' '}
      <strong>{left.map((group) => t(...GROUP_NAMES[group])).join(', ')}</strong>
    </p>
  );
};

/** Peak and holiday dates that fall inside the trip, so the traveller sees why prices go up. */
function seasonDatesInTrip(options: PlannerOptions | null, form: PlannerForm) {
  if (!options || !/^\d{4}-\d{2}-\d{2}$/.test(form.startDate) || !/^\d+$/.test(form.days)) return [];
  const last = addDays(form.startDate, Math.max(0, Number(form.days) - 1));
  return options.season_dates.filter((day) => day.date >= form.startDate && day.date <= last);
}

/** Cost planner (E08): trip details in, an itemised, source-dated BDT estimate out (API.md 5.24). */
export const PlannerPage: React.FC = () => {
  const { language, t } = useLanguage();
  const online = useOnlineStatus();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = currentDisplayDate();
  const [form, setForm] = useState<PlannerForm>(() => plannerFormFromParams(searchParams));
  const [errors, setErrors] = useState<PlannerErrors>({});
  const [formProblem, setFormProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [estimateFor, setEstimateFor] = useState<string | null>(null);
  const [estimateRequest, setEstimateRequest] = useState<EstimateRequest | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const calculation = useRef<AbortController | null>(null);
  const owner = useEstimateOwner();
  const [kept, setKept] = useState<'saved' | 'failed' | null>(null);
  const [keptRefresh, setKeptRefresh] = useState(0);

  const destinations = useApiResource(listPlannerDestinations, []);
  const options = useApiResource<PlannerOptions | null>(
    (signal) => (form.destinationId ? getPlannerOptions(form.destinationId, signal) : Promise.resolve(null)),
    [form.destinationId],
  );
  const opts = options.data && options.data.destination.id === form.destinationId ? options.data : null;

  // A destination from the link that has no prices is dropped, so the picker does not show a blank.
  useEffect(() => {
    if (destinations.data && form.destinationId && !destinations.data.some((d) => d.id === form.destinationId)) {
      setForm((current) => ({ ...current, destinationId: '' }));
    }
  }, [destinations.data, form.destinationId]);

  // The tier list of a destination may be shorter than three.
  useEffect(() => {
    if (opts && opts.tiers.length > 0 && !opts.tiers.includes(form.tier)) {
      const tier = opts.tiers[0];
      setForm((current) => ({ ...current, tier, ...dropUnpriced(current, itemsByKey(opts), tier) }));
    }
  }, [opts, form.tier]);

  // #254: options from a link that this destination does not offer, or that have no price in the tier, are dropped.
  useEffect(() => {
    if (opts) setForm((current) => (current.destinationId === opts.destination.id ? { ...current, ...dropUnpriced(current, itemsByKey(opts), current.tier) } : current));
  }, [opts]);

  // #249: when days or nights change, a chosen package of another length is cleared (the traveller chooses again).
  useEffect(() => {
    if (!opts) return;
    const items = itemsByKey(opts);
    setForm((current) => {
      const choices = dropMisfits(current, items);
      return CHOICE_GROUPS.some((g) => choices[g] !== current.choices[g]) ? { ...current, choices } : current;
    });
  }, [opts, form.days, form.nights]);

  // #254: keep the inputs in the address bar (replacing the entry), so reload, Back and shared links restore them.
  useEffect(() => {
    const next = plannerFormToParams(form);
    // `saved` opens a kept estimate (#181, offline packs link to it); it is not a form input, so keep it.
    const saved = searchParams.get('saved');
    if (saved) next.set('saved', saved);
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  useEffect(() => () => calculation.current?.abort(), []);

  // After a refused calculation, move to the first field with a problem.
  useEffect(() => {
    if (focusRequest === 0) return;
    const first = FIELD_ORDER.find((field) => errors[field]);
    if (!first) return;
    const target = formRef.current?.querySelector<HTMLElement>(`#planner-${first}`);
    target?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  // The request the current inputs would send; a shown result for other inputs is marked outdated.
  const currentKey = useMemo(() => JSON.stringify(buildEstimateRequest(form)), [form]);
  const outdated = Boolean(estimate && estimateFor !== currentKey);

  const update = (patch: Partial<PlannerForm>, clear: PlannerField[] = []) => {
    setForm((current) => ({ ...current, ...patch }));
    if (clear.length) {
      setErrors((current) => {
        const next = { ...current };
        clear.forEach((field) => delete next[field]);
        return next;
      });
    }
  };

  const chooseDestination = (destinationId: string) => {
    // Item keys belong to one destination's catalogue; choices start empty for another destination.
    setForm((current) => ({ ...emptyPlannerForm(destinationId), startDate: current.startDate, days: current.days, nights: current.nights, party: current.party, tier: current.tier, meals: current.meals, travellers: current.travellers }));
    setErrors({});
    setFormProblem(null);
  };

  const calculate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found = validatePlannerForm(form, today, t, offeredGroups(opts));
    setErrors(found);
    setFormProblem(null);
    if (Object.keys(found).length > 0) {
      setFocusRequest((n) => n + 1);
      return;
    }
    const request = buildEstimateRequest(form);
    const key = JSON.stringify(request);
    calculation.current?.abort();
    const controller = new AbortController();
    calculation.current = controller;
    setBusy(true);
    try {
      const result = await createEstimate(request, controller.signal);
      if (controller.signal.aborted) return;
      if (result.lines.length === 0) {
        // #248: nothing could be priced. A ৳0 total is not an estimate: say so, and keep or save nothing.
        setFormProblem(
          t(
            'আপনার বেছে নেওয়া কোনো খরচের দাম এই ধরনে আমাদের তালিকায় নেই, তাই হিসাব করা গেল না। অন্য খরচের ধরন বা বিকল্প বেছে নিন।',
            'None of the costs you chose has a price in this comfort tier, so no estimate could be made. Choose another tier or other options.',
          ),
        );
        return;
      }
      setEstimate(result);
      setEstimateFor(key);
      setEstimateRequest(request);
      // A copy stays on this phone so it opens without internet, for guests too (#181).
      setKept(null);
      if (owner) void keepEstimate(owner, result, request).then((ok) => { setKept(ok ? 'saved' : 'failed'); setKeptRefresh((n) => n + 1); });
      requestAnimationFrame(() => resultHeading.current?.focus());
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 422) {
        const { fields, rest } = plannerFieldErrors(error, t);
        setErrors(fields);
        setFormProblem(rest.length ? rest.join(' ') : Object.keys(fields).length ? null : describeError(error, t));
        setFocusRequest((n) => n + 1);
      } else if (error instanceof ApiError && error.status === 429) {
        const wait = error.retryAfterSeconds ?? 60;
        setFormProblem(
          t(
            `এক মিনিটে অনেকবার হিসাব করা হয়েছে। ${formatNumber(wait, language)} সেকেন্ড পরে আবার চেষ্টা করুন।`,
            `Too many calculations in a minute. Try again in ${wait} seconds.`,
          ),
        );
      } else if (error instanceof ApiError && error.code === 'PLANNER_NO_CATALOGUE') {
        setFormProblem(t('এই গন্তব্যের দামের তালিকা এখন নেই। অন্য গন্তব্য বেছে নিন।', 'This destination has no price list now. Choose another destination.'));
        destinations.reload();
      } else {
        setFormProblem(describeError(error, t));
      }
    } finally {
      if (calculation.current === controller) {
        calculation.current = null;
        setBusy(false);
      }
    }
  };

  const describedBy = (field: PlannerField, hint?: string) => [errors[field] ? `planner-${field}-error` : null, hint ?? null].filter(Boolean).join(' ') || undefined;
  const seasonDays = seasonDatesInTrip(opts, form);
  const days = /^\d+$/.test(form.days) ? Number(form.days) : null;
  const tiers: PlannerTier[] = opts?.tiers.length ? opts.tiers : ['economy', 'standard', 'premium'];
  const choiceGroups = opts?.groups.filter((g) => g.selection === 'choice') ?? [];
  const optional = opts?.groups.find((g) => g.group === 'optional');
  const required = opts?.groups.find((g) => g.group === 'required');
  const selectedDestination = destinations.data?.find((d) => d.id === form.destinationId) ?? null;

  return (
    <div className="flex flex-col gap-6 pb-12 max-w-3xl">
      <div>
        <div className={`flex items-center gap-2 text-forest-primary dark:text-neon-lime text-xs font-bold mb-1${language === 'en' ? ' uppercase tracking-wider' : ''}`}>
          <Calculator size={16} aria-hidden="true" />
          <span>{t('খরচ পরিকল্পনা', 'Cost planner')}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold font-title text-on-surface dark:text-on-dark tracking-tight">{t('ভ্রমণের খরচের হিসাব', 'Estimate your trip cost')}</h1>
        <p className={`text-sm font-body mt-1 ${muted}`}>
          {t(
            'তারিখ, দলের আকার আর পছন্দ দিন; প্রতিটি খরচের সূত্র, তারিখ ও নির্ভরযোগ্যতাসহ টাকায় হিসাব পাবেন। এটি সিদ্ধান্তে সাহায্যের জন্য, দামের নিশ্চয়তা নয়।',
            'Enter your dates, group size and choices to get an itemised estimate in taka, with the source, date and confidence of every price. It helps you decide; it is not a price guarantee.',
          )}
        </p>
      </div>

      {destinations.loading ? (
        <LoadingState label={t('দামের তালিকা আনা হচ্ছে…', 'Loading the price list…')} />
      ) : destinations.error ? (
        <ErrorState
          error={destinations.error}
          onRetry={destinations.reload}
          offlineHint={t('খরচের হিসাব সার্ভারে হয়, তাই এর জন্য ইন্টারনেট লাগে।', 'Estimates are calculated by the server, so they need a connection.')}
        />
      ) : !destinations.data || destinations.data.length === 0 ? (
        <EmptyState
          title={t('এখনো কোনো গন্তব্যের দামের তালিকা নেই', 'No destination has a price list yet')}
          hint={t('দাম যাচাই করে যোগ করা হলে এখানে হিসাব করা যাবে।', 'Estimates will be available here once prices are checked and added.')}
        />
      ) : (
        <form ref={formRef} onSubmit={calculate} noValidate className="tonal-card p-6 flex flex-col gap-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="planner-destination_id" className={labelClass}>
                {t('গন্তব্য', 'Destination')}
              </label>
              <select
                id="planner-destination_id"
                value={form.destinationId}
                onChange={(e) => chooseDestination(e.target.value)}
                aria-invalid={Boolean(errors.destination_id)}
                aria-describedby={describedBy('destination_id')}
                className={inputClass}
              >
                <option value="">{t('বেছে নিন…', 'Choose…')}</option>
                {destinations.data.map((d) => (
                  <option key={d.id} value={d.id}>
                    {pick(language, d.name.bn, d.name.en)}
                    {d.region ? ` — ${pick(language, d.region.bn, d.region.en)}` : ''}
                  </option>
                ))}
              </select>
              <FieldError id="planner-destination_id" message={errors.destination_id} />
              {selectedDestination?.is_demo && (
                <p className="flex gap-2 items-start text-xs font-semibold text-amber-800 dark:text-amber-200">
                  <FlaskConical size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {t('এই গন্তব্যে এখন শুধু পরীক্ষার নমুনা দাম আছে।', 'This destination has demo prices for testing only.')}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="planner-start_date" className={labelClass}>
                {t('যাত্রা শুরুর তারিখ', 'Start date')}
              </label>
              <input
                id="planner-start_date"
                type="date"
                value={form.startDate}
                min={today}
                max={addDays(today, PLANNER_LIMITS.maxDaysAhead)}
                onChange={(e) => update({ startDate: e.target.value }, ['start_date'])}
                aria-invalid={Boolean(errors.start_date)}
                aria-describedby={describedBy('start_date')}
                className={inputClass}
              />
              <FieldError id="planner-start_date" message={errors.start_date} />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="planner-party" className={labelClass}>
                {t('কতজন যাবেন', 'Number of travellers')}
              </label>
              <input
                id="planner-party"
                type="number"
                inputMode="numeric"
                min={PLANNER_LIMITS.party[0]}
                max={PLANNER_LIMITS.party[1]}
                value={form.party}
                onChange={(e) => update({ party: e.target.value }, ['party', 'traveller_types'])}
                aria-invalid={Boolean(errors.party)}
                aria-describedby={describedBy('party')}
                className={inputClass}
              />
              <FieldError id="planner-party" message={errors.party} />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="planner-days" className={labelClass}>
                {t('কত দিন', 'Days')}
              </label>
              <input
                id="planner-days"
                type="number"
                inputMode="numeric"
                min={PLANNER_LIMITS.days[0]}
                max={PLANNER_LIMITS.days[1]}
                value={form.days}
                onChange={(e) => update({ days: e.target.value }, ['days', 'nights', 'vehicle_days'])}
                aria-invalid={Boolean(errors.days)}
                aria-describedby={describedBy('days')}
                className={inputClass}
              />
              <FieldError id="planner-days" message={errors.days} />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="planner-nights" className={labelClass}>
                {t('কত রাত', 'Nights')}
              </label>
              <input
                id="planner-nights"
                type="number"
                inputMode="numeric"
                min={0}
                max={days ?? PLANNER_LIMITS.days[1]}
                value={form.nights}
                placeholder={days ? formatNumber(Math.max(0, days - 1), language) : ''}
                onChange={(e) => update({ nights: e.target.value }, ['nights'])}
                aria-invalid={Boolean(errors.nights)}
                aria-describedby={describedBy('nights', 'planner-nights-hint')}
                className={inputClass}
              />
              {!errors.nights && (
                <p id="planner-nights-hint" className={`text-[11px] ${muted}`}>
                  {t('খালি রাখলে দিনের চেয়ে এক রাত কম ধরা হবে।', 'Leave empty for one night fewer than days.')}
                </p>
              )}
              <FieldError id="planner-nights" message={errors.nights} />
            </div>
          </div>

          {seasonDays.length > 0 && (
            <p role="note" className="flex gap-2 items-start rounded-xl border p-3 text-sm bg-muted border-border">
              <CalendarClock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                {t('আপনার ভ্রমণে ব্যস্ত সময় বা ছুটির দিন আছে; এ সময়ে দাম বেশি ধরা হয়', 'Your trip includes busy or holiday dates, when prices are higher')}:{' '}
                {seasonDays.map((day, index) => (
                  <React.Fragment key={`${day.date}-${day.band}`}>
                    {index > 0 && ', '}
                    <Bi value={day.label} /> ({formatCalendarDate(day.date, language)})
                  </React.Fragment>
                ))}
              </span>
            </p>
          )}

          <fieldset id="planner-tier" tabIndex={-1} className="flex flex-col gap-2 outline-none" aria-describedby={errors.tier ? 'planner-tier-error' : undefined}>
            <legend className={`${labelClass} mb-1`}>{t('খরচের ধরন', 'Comfort tier')}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {tiers.map((tier) => (
                <label key={tier} className="flex items-start gap-3 rounded-lg border border-border p-3 min-h-11 cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input type="radio" name="tier" value={tier} checked={form.tier === tier} onChange={() => update({ tier, ...(opts ? dropUnpriced(form, itemsByKey(opts), tier) : {}) }, ['tier', ...CHOICE_GROUPS, 'activities'])} className="mt-1 size-4 accent-[var(--primary)]" />
                  <span className="flex flex-col">
                    <span className="text-sm font-semibold text-on-surface dark:text-on-dark">{t(...TIER_TEXT[tier].name)}</span>
                    <span className={`text-xs ${muted}`}>{t(...TIER_TEXT[tier].hint)}</span>
                  </span>
                </label>
              ))}
            </div>
            <FieldError id="planner-tier" message={errors.tier} />
          </fieldset>

          {form.destinationId && options.loading && !opts && <LoadingState label={t('বিকল্পগুলো আনা হচ্ছে…', 'Loading the options…')} />}
          {form.destinationId && options.error && !opts ? <ErrorState error={options.error} onRetry={options.reload} /> : null}

          {opts && (
            <>
              {required && required.items.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className={labelClass}>
                    <Bi value={required.label} />
                  </p>
                  <p className="text-sm text-on-surface dark:text-on-dark">
                    {required.items.map((item, index) => (
                      <React.Fragment key={item.item_key}>
                        {index > 0 && ', '}
                        <Bi value={item.name} />
                      </React.Fragment>
                    ))}
                  </p>
                </div>
              )}

              {CHOICE_GROUPS.map((group) => {
                const found = choiceGroups.find((g) => g.group === group);
                if (!found || found.items.length === 0) return null;
                return (
                  <ChoiceGroup
                    key={group}
                    group={group}
                    label={found.label}
                    items={found.items}
                    tier={form.tier}
                    value={form.choices[group]}
                    error={errors[group]}
                    disabled={busy}
                    trip={form}
                    onChange={(value) =>
                      update(
                        {
                          choices: { ...form.choices, [group]: value },
                          // #251: a hired vehicle defaults to one day, as the options say; the traveller can raise it.
                          ...(group === 'local_transport' ? { vehicleDays: value ? form.vehicleDays || '1' : '' } : {}),
                        },
                        [group, 'vehicle_days'],
                      )
                    }
                  />
                );
              })}

              {optional && optional.items.length > 0 && (
                <fieldset id="planner-activities" tabIndex={-1} className="flex flex-col gap-2 outline-none" aria-describedby={errors.activities ? 'planner-activities-error' : undefined}>
                  <legend className={`${labelClass} mb-1`}>
                    <Bi value={optional.label} />
                  </legend>
                  {optional.items.map((item) => {
                    const checked = form.activities.includes(item.item_key);
                    const unpriced = !optionTier(item, form.tier);
                    return (
                      <label key={item.item_key} className={`flex items-start gap-3 rounded-lg border border-border p-3 min-h-11 has-[:checked]:border-primary has-[:checked]:bg-primary/5 ${unpriced ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={unpriced && !checked}
                          onChange={() =>
                            update(
                              { activities: checked ? form.activities.filter((key) => key !== item.item_key) : [...form.activities, item.item_key] },
                              ['activities'],
                            )
                          }
                          className="mt-1 size-4 accent-[var(--primary)]"
                        />
                        <span className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-sm font-semibold text-on-surface dark:text-on-dark">
                            <Bi value={item.name} />
                          </span>
                          {item.description && (
                            <span className={`text-xs ${muted}`}>
                              <Bi value={item.description} />
                            </span>
                          )}
                          <OptionPrice item={item} tier={form.tier} />
                        </span>
                      </label>
                    );
                  })}
                  <FieldError id="planner-activities" message={errors.activities} />
                </fieldset>
              )}
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="planner-meals_per_day" className={labelClass}>
                {t('দিনে কয়বেলা বাইরে খাবেন', 'Meals a day to buy')}
              </label>
              <select
                id="planner-meals_per_day"
                value={form.meals}
                onChange={(e) => update({ meals: e.target.value }, ['meals_per_day'])}
                aria-invalid={Boolean(errors.meals_per_day)}
                aria-describedby={describedBy('meals_per_day')}
                className={inputClass}
              >
                {[0, 1, 2, 3].map((n) => (
                  <option key={n} value={String(n)}>
                    {formatNumber(n, language)}
                  </option>
                ))}
              </select>
              <FieldError id="planner-meals_per_day" message={errors.meals_per_day} />
            </div>

            {form.choices.local_transport && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="planner-vehicle_days" className={labelClass}>
                  {t('কত দিন গাড়ি লাগবে', 'Days you need the vehicle')}
                </label>
                <input
                  id="planner-vehicle_days"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={days ?? PLANNER_LIMITS.days[1]}
                  value={form.vehicleDays}
                  placeholder={days ? formatNumber(days, language) : ''}
                  onChange={(e) => update({ vehicleDays: e.target.value }, ['vehicle_days'])}
                  aria-invalid={Boolean(errors.vehicle_days)}
                  aria-describedby={describedBy('vehicle_days', 'planner-vehicle_days-hint')}
                  className={inputClass}
                />
                {!errors.vehicle_days && (
                  <p id="planner-vehicle_days-hint" className={`text-[11px] ${muted}`}>
                    {t('বেশিরভাগ ভ্রমণে এক দিনই যথেষ্ট; বেশি দিন লাগলে সংখ্যাটি বাড়ান।', 'One day is enough for most trips; raise it if you need the vehicle on more days.')}
                  </p>
                )}
                <FieldError id="planner-vehicle_days" message={errors.vehicle_days} />
              </div>
            )}
          </div>

          {/* #252: optional; compared with the result on this device and never sent with the estimate. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="planner-budget" className={labelClass}>
                {t('আপনার বাজেট, টাকায় (ঐচ্ছিক)', 'Your budget in taka (optional)')}
              </label>
              <input
                id="planner-budget"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={form.budget}
                onChange={(e) => update({ budget: e.target.value })}
                aria-describedby="planner-budget-hint"
                className={inputClass}
              />
              <p id="planner-budget-hint" className={`text-[11px] ${muted}`}>
                {t('হিসাবের পর দেখাবে বাজেটে কুলাবে কি না।', 'After calculating, you will see whether the trip fits.')}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="planner-budget-basis" className={labelClass}>
                {t('বাজেটটি কার জন্য', 'The budget is')}
              </label>
              <select
                id="planner-budget-basis"
                value={form.budgetBasis}
                onChange={(e) => update({ budgetBasis: e.target.value === 'person' ? 'person' : 'group' })}
                className={inputClass}
              >
                <option value="group">{t('পুরো দলের জন্য', 'For the whole group')}</option>
                <option value="person">{t('জনপ্রতি', 'Per person')}</option>
              </select>
            </div>
          </div>

          <details className="rounded-lg border border-border p-3" open={Boolean(errors.traveller_types)}>
            <summary className="cursor-pointer text-sm font-semibold min-h-8">{t('কারা যাচ্ছেন (ঐচ্ছিক)', 'Who is travelling (optional)')}</summary>
            <fieldset id="planner-traveller_types" tabIndex={-1} className="mt-3 flex flex-col gap-2 outline-none" aria-describedby={['planner-travellers-hint', errors.traveller_types ? 'planner-traveller_types-error' : ''].filter(Boolean).join(' ')}>
              <legend className="sr-only">{t('যাত্রীর ধরন', 'Traveller types')}</legend>
              <p id="planner-travellers-hint" className={`text-xs ${muted}`}>
                {t('শুধু রেকর্ডের জন্য; এতে দাম বদলায় না। দিলে যোগফল মোট যাত্রীর সমান হতে হবে।', 'For the record only; it does not change any price. If you fill it in, it must add up to the number of travellers.')}
              </p>
              <div className="grid grid-cols-3 gap-3">
                {(
                  [
                    ['adults', ['প্রাপ্তবয়স্ক', 'Adults']],
                    ['students', ['শিক্ষার্থী', 'Students']],
                    ['children', ['শিশু', 'Children']],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="flex flex-col gap-1.5">
                    <label htmlFor={`planner-traveller-${key}`} className={labelClass}>
                      {t(label[0], label[1])}
                    </label>
                    <input
                      id={`planner-traveller-${key}`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={PLANNER_LIMITS.party[1]}
                      value={form.travellers[key]}
                      onChange={(e) => update({ travellers: { ...form.travellers, [key]: e.target.value } }, ['traveller_types'])}
                      aria-invalid={Boolean(errors.traveller_types)}
                      className={inputClass}
                    />
                  </div>
                ))}
              </div>
              <FieldError id="planner-traveller_types" message={errors.traveller_types} />
            </fieldset>
          </details>

          {formProblem && (
            <p role="alert" className="rounded-xl border p-3 text-sm bg-red-50 border-red-200 text-red-900 dark:bg-red-950/30 dark:border-red-900/50 dark:text-red-200">
              {formProblem}
            </p>
          )}
          {!online && (
            <p role="status" className={`text-sm ${muted}`}>
              {t('আপনি অফলাইনে আছেন। হিসাব করতে ইন্টারনেট লাগবে।', 'You are offline. Calculating an estimate needs a connection.')}
            </p>
          )}

          <div className="flex flex-col gap-2">
            <Button type="submit" size="lg" className="self-start" disabled={busy} aria-describedby={outdated ? 'planner-outdated' : undefined}>
              {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Calculator aria-hidden="true" />}
              {busy ? t('হিসাব করা হচ্ছে…', 'Calculating…') : estimate ? t('আবার হিসাব করুন', 'Calculate again') : t('খরচ হিসাব করুন', 'Calculate cost')}
            </Button>
            <SlowNetworkHint active={busy} />
          </div>
        </form>
      )}

      {estimate && (
        <>
          {outdated && (
            <p id="planner-outdated" role="status" className="rounded-xl border p-3 text-sm bg-muted border-border">
              {t('আপনি তথ্য বদলেছেন। নিচের হিসাবটি আগের তথ্যের; নতুন হিসাবের জন্য আবার হিসাব করুন।', 'You changed the trip. The estimate below is for the previous details; calculate again to update it.')}
            </p>
          )}
          {estimateRequest && <NotIncluded request={estimateRequest} opts={opts} />}
          <EstimateResult ref={resultHeading} estimate={estimate} outdated={outdated} />
          {budgetAmount(form) !== null && !outdated && <BudgetCheck budget={budgetAmount(form) as number} basis={form.budgetBasis} estimate={estimate} />}
          {estimateRequest && estimate.lines.length > 0 && <ComparePanel request={estimateRequest} outdated={outdated} />}
          {kept === 'saved' && !outdated && <p className={`text-sm ${muted}`}>{t('এই হিসাবের একটি কপি এই ডিভাইসে রাখা হয়েছে; ইন্টারনেট ছাড়াও খরচ পরিকল্পনা পাতায় খোলা যাবে।', 'A copy of this estimate is kept on this device; it opens on the cost planner page without internet.')}</p>}
          {kept === 'failed' && <p className={`text-sm ${muted}`}>{t('এই ডিভাইসে জায়গা না থাকায় হিসাবটি অফলাইনের জন্য রাখা যায়নি।', 'This device has no room to keep the estimate for offline use.')}</p>}
          {estimateRequest && <SaveBriefPanel estimate={estimate} request={estimateRequest} outdated={outdated} />}
          <TripLinks destination={estimate.destination} />
        </>
      )}
      {!estimate && <KeptEstimates refresh={keptRefresh} />}
    </div>
  );
};
