/**
 * The planner form as plain data (E08): defaults, validation and the request it sends. Pure functions,
 * so they are tested without rendering (the repo's testing style). The limits mirror
 * Features/Cost-Planner.md section 3; the server checks them again and its 422 field errors map back
 * through `fieldErrorText`.
 */

import type { ChoiceGroup, EstimateRequest, OptionGroup, PlannerOptions, PlannerTier, TravellerTypes } from '../../types/planner';

export const LIMITS = {
  party: [1, 30],
  days: [1, 14],
  mealsPerDay: [0, 3],
  defaultMealsPerDay: 3,
  maxDaysAhead: 730,
} as const;

export const CHOICE_GROUPS: ChoiceGroup[] = ['intercity_transport', 'accommodation', 'local_transport'];

export interface PlannerForm {
  destinationId: string;
  startDate: string;
  days: number;
  /** null = the default `days - 1`. */
  nights: number | null;
  party: number;
  tier: PlannerTier;
  mealsPerDay: number;
  /** null = the default `days`. */
  vehicleDays: number | null;
  choices: Record<ChoiceGroup, string | null>;
  activities: string[];
  /** null = not given (they are shown with the estimate and never change a price, D2). */
  travellerTypes: TravellerTypes | null;
}

export type FieldName =
  | 'destination_id'
  | 'start_date'
  | 'days'
  | 'nights'
  | 'party'
  | 'tier'
  | 'meals_per_day'
  | 'vehicle_days'
  | 'traveller_types'
  | 'choices';

export type FormErrors = Partial<Record<FieldName, [string, string]>>;

/** `YYYY-MM-DD` plus `days`, in calendar arithmetic (no time zone drift). */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

export function defaultForm(today: string, destinationId = ''): PlannerForm {
  return {
    destinationId,
    startDate: addDays(today, 14),
    days: 3,
    nights: null,
    party: 2,
    tier: 'standard',
    mealsPerDay: LIMITS.defaultMealsPerDay,
    vehicleDays: null,
    choices: { intercity_transport: null, accommodation: null, local_transport: null },
    activities: [],
    travellerTypes: null,
  };
}

const groupOf = (options: PlannerOptions, group: ChoiceGroup): OptionGroup | undefined =>
  options.groups.find((g) => g.group === group);

/** Items of a choice group priced in `tier` (an item without a record in the tier cannot be chosen, D8). */
export function choicesFor(options: PlannerOptions, group: ChoiceGroup, tier: PlannerTier) {
  return (groupOf(options, group)?.items ?? []).filter((item) => item.tiers.some((t) => t.tier === tier));
}

export function activitiesFor(options: PlannerOptions, tier: PlannerTier) {
  return (options.groups.find((g) => g.group === 'optional')?.items ?? []).filter((item) =>
    item.tiers.some((t) => t.tier === tier),
  );
}

/**
 * Fits the form to a destination's catalogue: keeps a choice that is still offered in the tier, picks the
 * first offered item for an empty group, drops activities the tier does not price, and picks an offered
 * tier if the current one has no prices at all.
 */
export function fitToOptions(form: PlannerForm, options: PlannerOptions): PlannerForm {
  const tier = options.tiers.includes(form.tier) ? form.tier : (options.tiers[0] ?? form.tier);
  const choices = { ...form.choices };
  for (const group of CHOICE_GROUPS) {
    const offered = choicesFor(options, group, tier);
    const current = choices[group];
    if (current !== null && offered.some((item) => item.item_key === current)) continue;
    choices[group] = offered[0]?.item_key ?? null;
  }
  const allowed = new Set(activitiesFor(options, tier).map((item) => item.item_key));
  return {
    ...form,
    destinationId: options.destination.id,
    tier,
    choices,
    activities: form.activities.filter((key) => allowed.has(key)),
  };
}

export const effectiveNights = (form: PlannerForm): number => form.nights ?? Math.max(0, form.days - 1);
export const effectiveVehicleDays = (form: PlannerForm): number => form.vehicleDays ?? form.days;

const within = (value: number, [low, high]: readonly [number, number]) =>
  Number.isInteger(value) && value >= low && value <= high;

/** Section 3 limits, checked before sending so the traveller sees the problem at once. */
export function validateForm(form: PlannerForm, today: string): FormErrors {
  const errors: FormErrors = {};
  if (!form.destinationId) errors.destination_id = ['একটি গন্তব্য বেছে নিন।', 'Choose a destination.'];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.startDate)) {
    errors.start_date = ['শুরুর তারিখ দিন।', 'Enter a start date.'];
  } else if (form.startDate < today) {
    errors.start_date = ['শুরুর তারিখ আজ বা তার পরে হতে হবে।', 'The start date must be today or later.'];
  } else if (form.startDate > addDays(today, LIMITS.maxDaysAhead)) {
    errors.start_date = ['দুই বছরের বেশি পরের তারিখের হিসাব হয় না।', 'Dates more than two years ahead cannot be estimated.'];
  }
  if (!within(form.days, LIMITS.days)) errors.days = ['দিন ১ থেকে ১৪ এর মধ্যে হতে হবে।', 'Days must be from 1 to 14.'];
  if (!within(form.party, LIMITS.party)) errors.party = ['যাত্রী ১ থেকে ৩০ জন হতে পারে।', 'The party must be 1 to 30 people.'];
  if (!within(form.mealsPerDay, LIMITS.mealsPerDay)) {
    errors.meals_per_day = ['দিনে ০ থেকে ৩ বেলা খাবার।', 'Meals per day must be from 0 to 3.'];
  }
  if (within(form.days, LIMITS.days)) {
    if (form.nights !== null && !within(form.nights, [0, form.days])) {
      errors.nights = ['রাত ০ থেকে দিনের সংখ্যা পর্যন্ত হতে পারে।', 'Nights must be from 0 up to the number of days.'];
    }
    if (form.vehicleDays !== null && !within(form.vehicleDays, [1, form.days])) {
      errors.vehicle_days = ['গাড়ির দিন ১ থেকে মোট দিন পর্যন্ত।', 'Vehicle days must be from 1 up to the number of days.'];
    }
  }
  if (form.travellerTypes) {
    const { adults, students, children } = form.travellerTypes;
    const total = adults + students + children;
    if (total !== 0 && total !== form.party) {
      errors.traveller_types = ['যাত্রীর ধরন মিলিয়ে মোট যাত্রী সংখ্যার সমান হতে হবে।', 'The traveller types must add up to the party size.'];
    }
  }
  return errors;
}

/** The request body for `POST /planner/estimates` (and the `trip` of a saved brief). */
export function buildRequest(form: PlannerForm): EstimateRequest {
  const types = form.travellerTypes;
  const hasTypes = types !== null && types.adults + types.students + types.children > 0;
  return {
    destination_id: form.destinationId,
    start_date: form.startDate,
    days: form.days,
    nights: form.nights ?? undefined, // null = server default (days - 1); omitted from the JSON
    party: form.party,
    tier: form.tier,
    meals_per_day: form.mealsPerDay,
    vehicle_days: form.vehicleDays ?? undefined,
    choices: {
      intercity_transport: form.choices.intercity_transport,
      accommodation: form.choices.accommodation,
      local_transport: form.choices.local_transport,
      activities: [...form.activities],
    },
    traveller_types: hasTypes ? types : undefined,
  };
}

const CODE_TEXT: Record<string, [string, string]> = {
  OUT_OF_RANGE: ['মান সীমার বাইরে।', 'The value is outside the allowed range.'],
  TOO_SMALL: ['মান খুব ছোট।', 'The value is too small.'],
  TOO_LARGE: ['মান খুব বড়।', 'The value is too large.'],
  IN_PAST: ['শুরুর তারিখ আজ বা তার পরে হতে হবে।', 'The start date must be today or later.'],
  TOO_FAR: ['দুই বছরের বেশি পরের তারিখের হিসাব হয় না।', 'Dates more than two years ahead cannot be estimated.'],
  INVALID_CHOICE: ['এই বিকল্পটি এখন আর পাওয়া যায় না। আবার বেছে নিন।', 'This option is no longer offered. Choose again.'],
  PACKAGE_LENGTH: ['এই প্যাকেজটি অন্য দৈর্ঘ্যের ভ্রমণের জন্য।', 'This package is for a trip of another length.'],
};

/** Maps one server field error (`choices.accommodation`, `IN_PAST`) to the form field and its text. */
export function fieldErrorText(field: string, code: string): [FieldName, [string, string]] {
  const name = (field.startsWith('choices') ? 'choices' : field.split('.')[0]) as FieldName;
  return [name, CODE_TEXT[code] ?? ['মানটি ঠিক নয়।', 'This value is not valid.']];
}
