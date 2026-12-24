/**
 * The Create Tour form (FE-01): its fields, the checks the server would make, and the request body.
 *
 * Every limit mirrors `_apply_fields` and `publish` in backend/app/tours/service.py, so a mistake is shown next to
 * its box before anything is sent. The server still checks everything; these only save a round trip.
 */
import type { TourFieldsInput, TourWorkspace } from '../../api/tours';
import { DISPLAY_TIME_ZONE } from '../../utils/format';

export const MAX_DESTINATIONS = 10;
export const JOIN_QUESTION_MAX = 200;
export const BUDGET_MAX_BDT = 1_000_000;
export const BUDGET_BASES = ['PER_PERSON_PER_DAY', 'PER_PERSON_TRIP', 'GROUP_TRIP'] as const;

export interface CreateTourForm {
  title: string;
  /** Destination ids in the order the creator picked them; the first is the main one. */
  destinations: string[];
  start_date: string;
  end_date: string;
  /** `YYYY-MM-DDTHH:MM` in Bangladesh time, or '' for the server default (3 days before the start). */
  recruit_deadline: string;
  min_members: number;
  max_members: number;
  policy: string;
  join_question: string;
  /** Typed text, so Bangla digits and commas are accepted; '' means not set. */
  budget_min: string;
  budget_max: string;
  budget_basis: (typeof BUDGET_BASES)[number];
  budget_includes: string[];
  style: string;
  pace: string;
  transport: string;
  activities: string[];
  departure_city: string;
  description: string;
}

export const emptyTourForm = (): CreateTourForm => ({
  title: '', destinations: [], start_date: '', end_date: '', recruit_deadline: '', min_members: 2, max_members: 5, policy: 'OPEN',
  join_question: '', budget_min: '', budget_max: '', budget_basis: 'PER_PERSON_PER_DAY', budget_includes: [], style: '', pace: '',
  transport: '', activities: [], departure_city: '', description: '',
});

/** Whole taka from typed text: Bangla or Latin digits, commas and spaces allowed. '' is "not set"; anything else is NaN. */
export function wholeTaka(text: string): number | null {
  const plain = text.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6)).replace(/[,\s]/g, '');
  if (!plain) return null;
  return /^\d+$/.test(plain) ? Number(plain) : Number.NaN;
}

/** Adds or removes a code in a list, keeping the order codes were picked in. */
export const toggle = (list: string[], code: string): string[] => (list.includes(code) ? list.filter((item) => item !== code) : [...list, code]);

/** `YYYY-MM-DD` plus `days`, as a calendar date (no time zone involved). */
export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** The latest deadline the server accepts: 24 hours before the start, i.e. midnight starting the day before. */
export const latestDeadline = (startDate: string): string => `${addDays(startDate, -1)}T00:00`;

/** The server's default when the box is left empty: midnight starting the day 3 days before the start. */
export const defaultDeadline = (startDate: string): string => `${addDays(startDate, -3)}T00:00`;

/** The current moment as `YYYY-MM-DDTHH:MM` in Bangladesh time, whatever the device's own time zone is. */
export function dhakaNow(now: Date = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: DISPLAY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/**
 * The instant (ms since 1970) of a Bangladesh wall time `YYYY-MM-DDTHH:MM`, as the server reads a deadline without an
 * offset (`replace(tzinfo=display_tz)`). Comparisons with now are made on instants, to the millisecond, as the server
 * makes them; Asia/Dhaka has no daylight saving, so each wall time is exactly one instant.
 */
export function wallInstant(wall: string): number {
  const asUtc = Date.parse(`${wall}:00Z`);
  const offset = Date.parse(`${dhakaNow(new Date(asUtc))}:00Z`) - asUtc;
  return asUtc - offset;
}

/** One problem with one box. `message` is the server's own sentence, used when the app has no text for the code. */
export interface FormProblem { field: keyof CreateTourForm; code: string; message?: string }

/** The boxes in the order the form shows them: problems are listed, and the first is focused, in this order. */
export const FIELD_ORDER: readonly (keyof CreateTourForm)[] = [
  'title', 'destinations', 'start_date', 'end_date', 'recruit_deadline', 'min_members', 'max_members', 'policy', 'join_question', 'budget_min', 'budget_max',
];
const byFormOrder = (a: FormProblem, b: FormProblem) => FIELD_ORDER.indexOf(a.field) - FIELD_ORDER.indexOf(b.field);

/**
 * Every problem in the form, at most one per box, in the order the boxes appear (#223); empty when the form can be
 * sent. Dates are Bangladesh dates; deadlines are compared as instants with `now`, as the server does (service.py
 * `recruit_deadline <= now()`, `start_instant(start) - 3 days`), so a deadline earlier in the current minute is already
 * past here too. The server checks the start and an entered deadline only at publish; the form asks at once.
 */
export function checkTourForm(form: CreateTourForm, now: Date = new Date()): FormProblem[] {
  const today = dhakaNow(now).slice(0, 10);
  const at = now.getTime();
  const found: FormProblem[] = [];
  const add = (field: keyof CreateTourForm, code: string) => { if (!found.some((item) => item.field === field)) found.push({ field, code }); };
  const title = form.title.trim();
  if (title.length < 8 || title.length > 80) add('title', 'LENGTH');
  if (!form.destinations.length) add('destinations', 'REQUIRED');
  else if (form.destinations.length > MAX_DESTINATIONS) add('destinations', 'TOO_MANY');
  else if (new Set(form.destinations).size !== form.destinations.length) add('destinations', 'DUPLICATE');
  if (!form.start_date) add('start_date', 'REQUIRED');
  if (!form.end_date) add('end_date', 'REQUIRED');
  if (form.start_date && form.end_date && (form.end_date < form.start_date || form.end_date > addDays(form.start_date, 30))) add('end_date', 'OUT_OF_RANGE');
  const tooSoon = Boolean(form.start_date) && form.start_date < addDays(today, 3);
  if (tooSoon) add('start_date', 'TOO_SOON');
  if (form.recruit_deadline) {
    if (form.start_date && wallInstant(form.recruit_deadline) > wallInstant(latestDeadline(form.start_date))) add('recruit_deadline', 'TOO_LATE');
    else if (wallInstant(form.recruit_deadline) <= at) add('recruit_deadline', 'IN_THE_PAST');
  } else if (form.start_date && !tooSoon && wallInstant(defaultDeadline(form.start_date)) <= at) {
    // A start exactly 3 days away puts the server's default (midnight 3 days before) in the past, and publishing
    // would then refuse it; ask for a deadline instead. A start that is too soon is already reported on its own box.
    add('recruit_deadline', 'DEFAULT_PASSED');
  }
  const members = (['min_members', 'max_members'] as const).map((key) => {
    const value = form[key];
    const fine = Number.isInteger(value) && value >= 2 && value <= 30;
    if (!fine) add(key, 'OUT_OF_RANGE');
    return fine;
  });
  if (members.every(Boolean) && form.max_members < form.min_members) add('max_members', 'BELOW_MINIMUM');
  if (form.join_question.trim().length > JOIN_QUESTION_MAX) add('join_question', 'TOO_LONG');
  const low = wholeTaka(form.budget_min);
  const high = wholeTaka(form.budget_max);
  for (const [key, value] of [['budget_min', low], ['budget_max', high]] as const) {
    if (value !== null && (Number.isNaN(value) || value > BUDGET_MAX_BDT)) add(key, 'OUT_OF_RANGE');
  }
  if (low !== null && high !== null && !Number.isNaN(low) && !Number.isNaN(high) && high < low) add('budget_max', 'BELOW_MINIMUM');
  return found.sort(byFormOrder);
}

/** Server field names that differ from the form's boxes (`POST /tours`, `PATCH /tours/{id}`, publish). */
const SERVER_FIELD: Record<string, keyof CreateTourForm> = { budget_min_bdt: 'budget_min', budget_max_bdt: 'budget_max' };

/**
 * The server's field errors that belong to a box of the form, in box order (#223). Errors about anything else
 * (for example `accept_rules`) are left out, so the caller can show those as a general message.
 */
export function serverProblems(fieldErrors: readonly { field: string; code: string; message?: string }[]): FormProblem[] {
  const found: FormProblem[] = [];
  for (const error of fieldErrors) {
    const field = SERVER_FIELD[error.field] ?? (FIELD_ORDER as readonly string[]).find((key) => key === error.field) as keyof CreateTourForm | undefined;
    if (field && !found.some((item) => item.field === field)) found.push({ field, code: error.code, ...(error.message ? { message: error.message } : {}) });
  }
  return found.sort(byFormOrder);
}

/**
 * The `POST /tours` body. Empty optional boxes are left out, so the server keeps its defaults (the deadline 3 days
 * before the start); the budget basis and what it covers are sent only with a budget, since they describe it.
 */
export function tourBody(form: CreateTourForm): TourFieldsInput {
  const low = wholeTaka(form.budget_min);
  const high = wholeTaka(form.budget_max);
  const text = (value: string) => value.trim() || undefined;
  const body: TourFieldsInput = {
    title: form.title.trim(), destinations: [...form.destinations], start_date: form.start_date, end_date: form.end_date,
    min_members: form.min_members, max_members: form.max_members, policy: form.policy,
    description: form.description.trim(), departure_city: text(form.departure_city), join_question: text(form.join_question),
    recruit_deadline: form.recruit_deadline || undefined,
    style: form.style || undefined, pace: form.pace || undefined, transport: form.transport || undefined,
    activities: form.activities.length ? [...form.activities] : undefined,
  };
  if (low !== null || high !== null) {
    Object.assign(body, { budget_min_bdt: low ?? undefined, budget_max_bdt: high ?? undefined, budget_basis: form.budget_basis, budget_includes: [...form.budget_includes] });
  }
  return Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)) as TourFieldsInput;
}

/* ---------- editing a saved tour (#220) ---------- */

/** The form filled from a saved tour; the deadline is shown as a Bangladesh wall time, as the form takes it. */
export function formFromTour(tour: TourWorkspace & { itinerary_outline?: string | null }): CreateTourForm {
  const taka = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value));
  return {
    title: tour.title, destinations: tour.destinations.map((item) => item.id), start_date: tour.start_date, end_date: tour.end_date,
    recruit_deadline: tour.recruit_deadline ? dhakaNow(new Date(tour.recruit_deadline)) : '',
    min_members: tour.members.minimum, max_members: tour.members.maximum, policy: tour.policy, join_question: tour.join_question ?? '',
    budget_min: taka(tour.budget?.min), budget_max: taka(tour.budget?.max),
    budget_basis: (BUDGET_BASES as readonly string[]).includes(tour.budget?.basis ?? '') ? tour.budget.basis as CreateTourForm['budget_basis'] : 'PER_PERSON_PER_DAY',
    budget_includes: [...(tour.budget_includes ?? [])], style: tour.style ?? '', pace: tour.pace ?? '', transport: tour.transport ?? '',
    activities: [...(tour.activities ?? [])], departure_city: tour.departure_city ?? '', description: tour.description ?? '',
  };
}

/** Every field as `PATCH /tours/{id}` takes it; an emptied optional box is `null`, so the server clears it. */
export function editBody(form: CreateTourForm): TourFieldsInput {
  const low = wholeTaka(form.budget_min);
  const high = wholeTaka(form.budget_max);
  const text = (value: string) => value.trim() || null;
  return {
    title: form.title.trim(), destinations: [...form.destinations], start_date: form.start_date, end_date: form.end_date,
    recruit_deadline: form.recruit_deadline || null, min_members: form.min_members, max_members: form.max_members, policy: form.policy,
    description: form.description.trim(), departure_city: text(form.departure_city), join_question: text(form.join_question),
    style: form.style || null, pace: form.pace || null, transport: form.transport || null, activities: [...form.activities],
    budget_min_bdt: low, budget_max_bdt: high, budget_basis: form.budget_basis, budget_includes: [...form.budget_includes],
  };
}

/** Only what the organiser changed: an unchanged date or size is not sent, so it is never reported as a key change. */
export function changedBody(before: CreateTourForm, after: CreateTourForm): TourFieldsInput {
  const was = editBody(before) as Record<string, unknown>;
  const now = editBody(after) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(now).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(was[key]))) as TourFieldsInput;
}

/** Boxes the server would refuse to change, and why (service.py `update_draft`, spec 13.2 and 7.6.5). */
export type LockReason = 'CREATOR_ONLY' | 'STARTED';
export function lockedFields(tour: Pick<TourWorkspace, 'lifecycle' | 'your_role'>): Partial<Record<keyof CreateTourForm, LockReason>> {
  const locks: Partial<Record<keyof CreateTourForm, LockReason>> = {};
  if (tour.lifecycle === 'DRAFT') return locks;
  if (tour.your_role !== 'CREATOR') {
    for (const key of ['destinations', 'start_date', 'end_date', 'recruit_deadline', 'min_members', 'max_members', 'policy'] as const) locks[key] = 'CREATOR_ONLY';
  }
  if (tour.lifecycle === 'ONGOING') { locks.start_date = 'STARTED'; locks.end_date = 'STARTED'; }
  return locks;
}

/**
 * The problems an edit would meet (#220): the create checks, but only for what changed and the boxes tied to it. A
 * live tour may move its start to any later day (the 3-day rule is for publishing a draft), and keeps a deadline that
 * has already passed as long as it is not changed.
 */
export function checkTourEdit(before: CreateTourForm, after: CreateTourForm, live: boolean, now: Date = new Date()): FormProblem[] {
  const changed = new Set(Object.keys(changedBody(before, after)));
  const budget = changed.has('budget_min_bdt') || changed.has('budget_max_bdt');
  const related: Partial<Record<keyof CreateTourForm, boolean>> = {
    end_date: changed.has('start_date'), max_members: changed.has('min_members'), min_members: changed.has('max_members'),
    recruit_deadline: changed.has('start_date'), budget_min: budget, budget_max: budget,
  };
  const today = dhakaNow(now).slice(0, 10);
  return checkTourForm(after, now)
    .filter((item) => changed.has(item.field) || related[item.field])
    .filter((item) => !(item.field === 'recruit_deadline' && item.code === 'IN_THE_PAST' && !changed.has('recruit_deadline')))
    .map((item) => (live && item.field === 'start_date' && item.code === 'TOO_SOON'
      ? (after.start_date > today ? null : { field: item.field, code: 'NOT_FUTURE' })
      : item))
    .filter((item): item is FormProblem => item !== null);
}
