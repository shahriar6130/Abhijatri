/**
 * Cost planner form logic (E08), kept free of React so it can be tested on its own.
 * The limits mirror Features/Cost-Planner.md section 3 and the API (5.24.2); the server checks them
 * again and its 422 answer is shown on the same fields.
 */

import { ApiError } from '../api/client';
import type {
  Estimate,
  EstimateLine,
  EstimateRequest,
  EstimateTrip,
  PlannerChoiceGroup,
  PlannerNotice,
  PlannerOptionItem,
  PlannerOptionTier,
  PlannerTier,
  TravellerTypes,
} from '../types/planner';

type Translate = (bn: string, en: string) => string;

export const PLANNER_LIMITS = {
  party: [1, 30],
  days: [1, 14],
  meals: [0, 3],
  defaultMeals: 3,
  maxDaysAhead: 730,
} as const;

export const CHOICE_GROUPS: PlannerChoiceGroup[] = ['intercity_transport', 'accommodation', 'local_transport'];

/** Numbers are kept as typed text so a half-typed value ("") is not turned into 0 under the cursor. */
export interface PlannerForm {
  destinationId: string;
  startDate: string;
  days: string;
  /** '' means the default: days - 1. */
  nights: string;
  party: string;
  tier: PlannerTier;
  meals: string;
  /** '' means the server default (every day of the trip); the page fills in 1 when a vehicle is chosen (#251). */
  vehicleDays: string;
  /** An item key, '' for "not needed", or null while the traveller has not chosen yet (#246). */
  choices: Record<PlannerChoiceGroup, string | null>;
  activities: string[];
  /** Optional and for the record only: never changes a price (Cost-Planner.md D2). */
  travellers: { adults: string; students: string; children: string };
  /** #252: optional budget in taka, compared with the result on this device; never sent with the estimate. */
  budget: string;
  budgetBasis: BudgetBasis;
}

export type BudgetBasis = 'group' | 'person';

export type PlannerField =
  | 'destination_id'
  | 'start_date'
  | 'days'
  | 'nights'
  | 'party'
  | 'tier'
  | 'meals_per_day'
  | 'vehicle_days'
  | 'traveller_types'
  | PlannerChoiceGroup
  | 'activities';

export type PlannerErrors = Partial<Record<PlannerField, string>>;

/** `YYYY-MM-DD` plus `days` calendar days, with no time-zone drift. */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

export function emptyPlannerForm(destinationId = ''): PlannerForm {
  return {
    destinationId,
    startDate: '',
    days: '3',
    nights: '',
    party: '2',
    tier: 'standard',
    meals: String(PLANNER_LIMITS.defaultMeals),
    vehicleDays: '',
    choices: { intercity_transport: null, accommodation: null, local_transport: null },
    activities: [],
    travellers: { adults: '', students: '', children: '' },
    budget: '',
    budgetBasis: 'group',
  };
}

const isWhole = (text: string) => /^\d+$/.test(text.trim());
const num = (text: string) => Number(text.trim());

function travellerTypes(form: PlannerForm): TravellerTypes | null {
  const { adults, students, children } = form.travellers;
  const types = { adults: num(adults || '0'), students: num(students || '0'), children: num(children || '0') };
  // All empty or all zero means "not given", as the server reads a total of 0.
  return types.adults + types.students + types.children === 0 ? null : types;
}

/**
 * Problems the page can tell before asking the server. `today` is the Asia/Dhaka date. `groups` are the
 * choice groups the destination offers: each needs an explicit answer, an option or "not needed" (#246),
 * so a first estimate never leaves travel or a stay out without the traveller saying so.
 */
export function validatePlannerForm(form: PlannerForm, today: string, t: Translate, groups: PlannerChoiceGroup[] = []): PlannerErrors {
  const errors: PlannerErrors = {};
  for (const group of groups) {
    if (form.choices[group] === null) errors[group] = t('একটি বিকল্প বা "লাগবে না" বেছে নিন।', 'Choose an option, or "Not needed".');
  }
  const range = (field: PlannerField, text: string, [min, max]: readonly [number, number], label: [string, string]) => {
    if (!isWhole(text) || num(text) < min || num(text) > max) {
      errors[field] = t(`${label[0]} ${min} থেকে ${max} এর মধ্যে দিন।`, `Enter ${label[1]} from ${min} to ${max}.`);
    }
  };
  if (!form.destinationId) errors.destination_id = t('একটি গন্তব্য বেছে নিন।', 'Choose a destination.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.startDate)) {
    errors.start_date = t('যাত্রা শুরুর তারিখ দিন।', 'Enter the start date.');
  } else if (form.startDate < today) {
    errors.start_date = t('আজ বা পরের কোনো তারিখ দিন।', 'Choose today or a later date.');
  } else if (form.startDate > addDays(today, PLANNER_LIMITS.maxDaysAhead)) {
    errors.start_date = t('দুই বছরের মধ্যের কোনো তারিখ দিন।', 'Choose a date within two years.');
  }
  range('days', form.days, PLANNER_LIMITS.days, ['দিনের সংখ্যা', 'the number of days']);
  range('party', form.party, PLANNER_LIMITS.party, ['যাত্রীর সংখ্যা', 'the number of travellers']);
  range('meals_per_day', form.meals, PLANNER_LIMITS.meals, ['দিনে খাবারের সংখ্যা', 'meals a day']);
  const days = isWhole(form.days) ? num(form.days) : null;
  if (form.nights.trim() !== '' && days !== null) range('nights', form.nights, [0, days], ['রাতের সংখ্যা', 'the number of nights']);
  if (form.vehicleDays.trim() !== '' && days !== null) range('vehicle_days', form.vehicleDays, [1, days], ['গাড়ির দিনের সংখ্যা', 'vehicle days']);
  const { adults, students, children } = form.travellers;
  if ([adults, students, children].some((v) => v.trim() !== '' && !isWhole(v))) {
    errors.traveller_types = t('শুধু পূর্ণ সংখ্যা দিন।', 'Use whole numbers only.');
  } else {
    const types = travellerTypes(form);
    if (types && isWhole(form.party) && types.adults + types.students + types.children !== num(form.party)) {
      errors.traveller_types = t('যাত্রীর ধরনগুলোর যোগফল মোট যাত্রীর সমান হতে হবে।', 'The traveller types must add up to the number of travellers.');
    }
  }
  return errors;
}

/** The API request for a valid form. Empty optional fields are left out so the server's defaults apply. */
export function buildEstimateRequest(form: PlannerForm): EstimateRequest {
  const request: EstimateRequest = {
    destination_id: form.destinationId,
    start_date: form.startDate,
    days: num(form.days),
    party: num(form.party),
    tier: form.tier,
    meals_per_day: num(form.meals),
    choices: {
      intercity_transport: form.choices.intercity_transport || null,
      accommodation: form.choices.accommodation || null,
      local_transport: form.choices.local_transport || null,
      activities: [...form.activities],
    },
  };
  if (form.nights.trim() !== '') request.nights = num(form.nights);
  if (form.vehicleDays.trim() !== '' && form.choices.local_transport) request.vehicle_days = num(form.vehicleDays);
  const types = travellerTypes(form);
  if (types) request.traveller_types = types;
  return request;
}

/** Server field names (`choices.accommodation`, `traveller_types.adults`) to the form's fields. */
function formField(apiField: string): PlannerField | null {
  const [head, sub] = apiField.split('.');
  if (head === 'choices') return sub === 'activities' ? 'activities' : CHOICE_GROUPS.includes(sub as PlannerChoiceGroup) ? (sub as PlannerChoiceGroup) : null;
  const known: PlannerField[] = ['destination_id', 'start_date', 'days', 'nights', 'party', 'tier', 'meals_per_day', 'vehicle_days', 'traveller_types'];
  return known.includes(head as PlannerField) ? (head as PlannerField) : null;
}

/**
 * Field errors from a 422 (`{field, code}` only, API.md 2), in the reader's language. The one
 * form-wide check of the API, traveller types adding up to the party, arrives as field `body`.
 * Anything else that names no form field is returned as `rest` for the banner.
 */
export function plannerFieldErrors(error: unknown, t: Translate): { fields: PlannerErrors; rest: string[] } {
  const fields: PlannerErrors = {};
  const rest: string[] = [];
  if (!(error instanceof ApiError)) return { fields, rest };
  for (const fe of error.fieldErrors) {
    const field = fe.field === 'body' ? 'traveller_types' : formField(fe.field);
    const message =
      field === 'traveller_types' && fe.field === 'body'
        ? t('যাত্রীর ধরনগুলোর যোগফল মোট যাত্রীর সমান হতে হবে।', 'The traveller types must add up to the number of travellers.')
        : codeMessage(fe.code, t);
    if (field && !fields[field]) fields[field] = message;
    else if (!field) rest.push(message);
  }
  return { fields, rest };
}

function codeMessage(code: string, t: Translate): string {
  switch (code) {
    case 'IN_PAST':
      return t('আজ বা পরের কোনো তারিখ দিন।', 'Choose today or a later date.');
    case 'TOO_FAR':
      return t('দুই বছরের মধ্যের কোনো তারিখ দিন।', 'Choose a date within two years.');
    case 'OUT_OF_RANGE':
      return t('এটি ভ্রমণের দিনের সংখ্যার বেশি হতে পারবে না।', 'This cannot be more than the number of days.');
    case 'INVALID_CHOICE':
      return t('এই বিকল্পটি এই গন্তব্যে নেই। অন্য একটি বেছে নিন।', 'This option is not available for this destination. Choose another.');
    case 'PACKAGE_LENGTH':
      return t('এই প্যাকেজটি অন্য দৈর্ঘ্যের ভ্রমণের জন্য। দিন ও রাত প্যাকেজের সমান করুন, বা অন্য বিকল্প বেছে নিন।', 'This package is for a trip of another length. Match the days and nights to the package, or choose another option.');
    case 'TOO_SMALL':
      return t('মানটি খুব ছোট।', 'This value is too small.');
    case 'TOO_LARGE':
      return t('মানটি খুব বড়।', 'This value is too large.');
    default:
      return t('এই তথ্যটি দেখে আবার চেষ্টা করুন।', 'Check this value and try again.');
  }
}

/**
 * Choices and activities that have no price in `tier` (D8: no fallback). When the tier changes, these are
 * cleared so an unpriced option is never sent and an estimate cannot come back empty (#248).
 */
export function dropUnpriced(form: PlannerForm, items: Record<string, PlannerOptionItem>, tier: PlannerTier): Pick<PlannerForm, 'choices' | 'activities'> {
  const priced = (key: string) => Boolean(items[key] && optionTier(items[key], tier));
  const choices = { ...form.choices };
  for (const group of CHOICE_GROUPS) {
    const key = choices[group];
    if (key && !priced(key)) choices[group] = null;
  }
  return { choices, activities: form.activities.filter(priced) };
}

/** Choice groups the traveller answered "not needed", for the "not included" note on the result (#246). */
export function notIncludedGroups(request: EstimateRequest, groups: PlannerChoiceGroup[]): PlannerChoiceGroup[] {
  return groups.filter((group) => !request.choices?.[group]);
}

/** The price of an option for the chosen tier, or null when the catalogue has none (no fallback, D8). */
export function optionTier(item: PlannerOptionItem, tier: PlannerTier): PlannerOptionTier | null {
  return item.tiers.find((entry) => entry.tier === tier) ?? null;
}

/** The line a notice is about (stale, validity before the trip), for naming the item in the warning. */
export function noticeLine(notice: PlannerNotice, lines: EstimateLine[]): EstimateLine | null {
  return notice.record_id ? (lines.find((line) => line.record_id === notice.record_id) ?? null) : null;
}

/** "BDT 51,700" in the page language's digits; the taka sign reads well in both languages. */
export function formatTaka(value: number, format: (n: number) => string): string {
  return `৳${format(value)}`;
}

/** Comfort tier names in both languages (the API sends `tier_label` only inside an estimate). */
export const TIER_NAMES: Record<PlannerTier, [string, string]> = {
  economy: ['সাশ্রয়ী', 'Economy'],
  standard: ['মাঝারি', 'Standard'],
  premium: ['প্রিমিয়াম', 'Premium'],
};

type Count = (n: number) => string;

const QUANTITY_NOUN: Record<string, [string, string, string]> = {
  // unit: [bn, en singular, en plural]
  per_person: [' জন', 'traveller', 'travellers'],
  per_entry: [' জন', 'traveller', 'travellers'],
  per_meal: [' জন', 'traveller', 'travellers'],
  per_room: ['টি রুম', 'room', 'rooms'],
  per_vehicle: ['টি গাড়ি', 'vehicle', 'vehicles'],
  per_group: ['টি বুকিং', 'booking', 'bookings'],
};

/** How many plain periods a unit covers on this trip, when the trip alone tells (rooms by night, and so on). */
function plainPeriods(unit: string, trip: EstimateTrip): [number, string, string, string] | null {
  switch (unit) {
    case 'per_room':
      return [trip.nights, 'রাত', 'night', 'nights'];
    case 'per_vehicle':
      return [trip.vehicle_days, 'দিন', 'day', 'days'];
    case 'per_meal':
      return [trip.meals_per_day * trip.days, 'বেলা খাবার', 'meal', 'meals'];
    default:
      return null;
  }
}

/**
 * #256: a line's quantity as words, e.g. "2 rooms × 2 nights, counted as 2.15 for weekend or holiday
 * prices". Uses only what the estimate returns; capacity is not in the response, so it is not named.
 */
export function lineQuantityText(line: EstimateLine, trip: EstimateTrip, t: Translate, count: Count, decimals: Count): string {
  const periods = Number(line.periods);
  const noun = QUANTITY_NOUN[line.unit];
  const parts: string[] = [];
  if (noun) parts.push(t(`${count(line.quantity)}${noun[0]}`, `${line.quantity} ${line.quantity === 1 ? noun[1] : noun[2]}`));
  const plain = plainPeriods(line.unit, trip);
  if (plain) {
    const [n, bn, one, many] = plain;
    parts.push(t(`${count(n)} ${bn}`, `${n} ${n === 1 ? one : many}`));
  } else if (periods !== 1) {
    parts.push(t(`${decimals(periods)} বার`, `${decimals(periods)} times`));
  }
  let text = parts.join(' × ') || t('একবার', 'once');
  if (plain && Math.abs(periods - plain[0]) > 0.0001) {
    text += t(
      `; সাপ্তাহিক ছুটি বা উৎসবের দামের জন্য ${decimals(periods)} ধরা হয়েছে`,
      `, counted as ${decimals(periods)} for weekend or holiday prices`,
    );
  } else if (!plain && periods !== 1 && !Number.isInteger(periods)) {
    text += t(' (সাপ্তাহিক ছুটি বা উৎসবের দামসহ)', ' (weekend or holiday prices included)');
  }
  return text;
}

/*
 * #254: the form lives in the address bar, so reload, Back and a shared link bring the same inputs back.
 * Short keys keep links readable. A choice is the item key, "-" for "not needed", absent for not chosen.
 */
const CHOICE_PARAM: Record<PlannerChoiceGroup, string> = { intercity_transport: 'go', accommodation: 'stay', local_transport: 'around' };
const TIERS: PlannerTier[] = ['economy', 'standard', 'premium'];
const NOT_NEEDED = '-';

export function plannerFormToParams(form: PlannerForm): URLSearchParams {
  const params = new URLSearchParams();
  const put = (key: string, value: string) => {
    if (value.trim() !== '') params.set(key, value.trim());
  };
  put('destination', form.destinationId);
  put('start', form.startDate);
  put('days', form.days);
  put('nights', form.nights);
  put('party', form.party);
  params.set('tier', form.tier);
  put('meals', form.meals);
  put('vdays', form.vehicleDays);
  for (const group of CHOICE_GROUPS) {
    const value = form.choices[group];
    if (value !== null) params.set(CHOICE_PARAM[group], value === '' ? NOT_NEEDED : value);
  }
  if (form.activities.length) params.set('add', form.activities.join(','));
  put('adults', form.travellers.adults);
  put('students', form.travellers.students);
  put('children', form.travellers.children);
  put('budget', form.budget);
  if (form.budget.trim() !== '' && form.budgetBasis === 'person') params.set('per', 'person');
  return params;
}

/** Reads a planner link. Anything malformed falls back to the empty form's value; the server checks the rest. */
export function plannerFormFromParams(params: URLSearchParams): PlannerForm {
  const form = emptyPlannerForm(params.get('destination') ?? '');
  const whole = (key: string, fallback: string) => {
    const value = params.get(key);
    return value !== null && isWhole(value) ? value.trim() : fallback;
  };
  const start = params.get('start') ?? '';
  form.startDate = /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : '';
  form.days = whole('days', form.days);
  form.nights = whole('nights', '');
  form.party = whole('party', form.party);
  const tier = params.get('tier') as PlannerTier | null;
  if (tier && TIERS.includes(tier)) form.tier = tier;
  form.meals = whole('meals', form.meals);
  form.vehicleDays = whole('vdays', '');
  for (const group of CHOICE_GROUPS) {
    const value = params.get(CHOICE_PARAM[group]);
    if (value !== null) form.choices[group] = value === NOT_NEEDED ? '' : value;
  }
  form.activities = (params.get('add') ?? '').split(',').filter(Boolean);
  form.travellers = { adults: whole('adults', ''), students: whole('students', ''), children: whole('children', '') };
  form.budget = whole('budget', '');
  form.budgetBasis = params.get('per') === 'person' ? 'person' : 'group';
  return form;
}

/** #261: a saved brief's trip back as planner inputs, to change it in the planner. */
export function tripToPlannerForm(destinationId: string, trip: EstimateTrip): PlannerForm {
  const form = emptyPlannerForm(destinationId);
  form.startDate = trip.start_date;
  form.days = String(trip.days);
  form.nights = trip.nights === trip.days - 1 ? '' : String(trip.nights);
  form.party = String(trip.party);
  form.tier = trip.tier;
  form.meals = String(trip.meals_per_day);
  for (const group of CHOICE_GROUPS) form.choices[group] = trip.choices?.[group] ?? '';
  form.activities = [...(trip.choices?.activities ?? [])];
  form.vehicleDays = form.choices.local_transport ? String(trip.vehicle_days) : '';
  const types = trip.traveller_types;
  if (types) form.travellers = { adults: String(types.adults ?? ''), students: String(types.students ?? ''), children: String(types.children ?? '') };
  return form;
}

export type BudgetFit = 'within' | 'tight' | 'unknown' | 'over';

/**
 * #252 (proposal PC-13 i): can the group afford it? The same test as the suggestions endpoint: over when the
 * expected cost is above the budget, unknown when some costs have no price, within when even the high end fits,
 * tight otherwise. `left` is the budget minus the expected cost (negative when over).
 */
export function budgetFit(budget: number, basis: BudgetBasis, estimate: Pick<Estimate, 'display_total' | 'display_per_person' | 'no_data'>): { fit: BudgetFit; left: number } {
  const range = basis === 'person' ? estimate.display_per_person : estimate.display_total;
  const left = budget - range.expected;
  if (range.expected > budget) return { fit: 'over', left };
  if (estimate.no_data.length > 0) return { fit: 'unknown', left };
  return { fit: range.high <= budget ? 'within' : 'tight', left };
}

/** A budget the form can use: a whole number of taka above zero, or null. */
export function budgetAmount(form: PlannerForm): number | null {
  const text = form.budget.trim();
  return isWhole(text) && num(text) > 0 ? num(text) : null;
}

/** #249: a fixed-length package (e.g. 3 days, 2 nights) fits only a trip of exactly that length. */
export function fitsTrip(item: Pick<PlannerOptionItem, 'fixed_days' | 'fixed_nights'>, form: Pick<PlannerForm, 'days' | 'nights'>): boolean {
  if (item.fixed_days == null) return true;
  if (!isWhole(form.days)) return true; // the days field reports its own problem
  const days = num(form.days);
  const nights = isWhole(form.nights) ? num(form.nights) : days - 1;
  return item.fixed_days === days && item.fixed_nights === nights;
}

/** Choices whose package length no longer fits the trip are cleared, so such a choice is never sent. */
export function dropMisfits(form: PlannerForm, items: Record<string, PlannerOptionItem>): PlannerForm['choices'] {
  const choices = { ...form.choices };
  for (const group of CHOICE_GROUPS) {
    const key = choices[group];
    if (key && items[key] && !fitsTrip(items[key], form)) choices[group] = null;
  }
  return choices;
}
