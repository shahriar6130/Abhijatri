import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { addDays, buildEstimateRequest, dropUnpriced, emptyPlannerForm, lineQuantityText, plannerFormFromParams, plannerFormToParams, tripToPlannerForm, budgetFit, budgetAmount, fitsTrip, dropMisfits, notIncludedGroups, noticeLine, optionTier, plannerFieldErrors, validatePlannerForm, type PlannerForm } from './planner';
import type { EstimateLine, EstimateTrip, PlannerOptionItem } from '../types/planner';

const en = (_bn: string, english: string) => english;
const TODAY = '2026-12-06';

const filled = (over: Partial<PlannerForm> = {}): PlannerForm => ({
  ...emptyPlannerForm('dest-1'),
  startDate: '2027-01-14',
  ...over,
});

describe('addDays', () => {
  it('crosses months and years without time-zone drift', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-12-06', 730)).toBe('2028-12-05');
  });
});

describe('validatePlannerForm', () => {
  it('accepts a complete form', () => {
    expect(validatePlannerForm(filled(), TODAY, en)).toEqual({});
  });

  it('needs a destination and a start date', () => {
    const errors = validatePlannerForm(emptyPlannerForm(), TODAY, en);
    expect(errors.destination_id).toBeTruthy();
    expect(errors.start_date).toBeTruthy();
  });

  it('refuses past dates and dates more than 730 days ahead', () => {
    expect(validatePlannerForm(filled({ startDate: '2026-12-05' }), TODAY, en).start_date).toMatch(/today/);
    expect(validatePlannerForm(filled({ startDate: TODAY }), TODAY, en).start_date).toBeUndefined();
    expect(validatePlannerForm(filled({ startDate: '2028-12-05' }), TODAY, en).start_date).toBeUndefined();
    expect(validatePlannerForm(filled({ startDate: '2028-12-06' }), TODAY, en).start_date).toMatch(/two years/);
  });

  it('checks the limits of section 3', () => {
    const errors = validatePlannerForm(filled({ days: '15', party: '0', meals: '4' }), TODAY, en);
    expect(errors.days).toMatch(/1 to 14/);
    expect(errors.party).toMatch(/1 to 30/);
    expect(errors.meals_per_day).toMatch(/0 to 3/);
    expect(validatePlannerForm(filled({ party: '2.5' }), TODAY, en).party).toBeTruthy();
    expect(validatePlannerForm(filled({ party: '' }), TODAY, en).party).toBeTruthy();
  });

  it('keeps nights and vehicle days within the number of days', () => {
    expect(validatePlannerForm(filled({ days: '3', nights: '3' }), TODAY, en).nights).toBeUndefined();
    expect(validatePlannerForm(filled({ days: '3', nights: '4' }), TODAY, en).nights).toMatch(/0 to 3/);
    expect(validatePlannerForm(filled({ days: '3', vehicleDays: '0' }), TODAY, en).vehicle_days).toMatch(/1 to 3/);
  });

  it('requires traveller types to add up to the party when any is given', () => {
    const travellers = { adults: '1', students: '', children: '' };
    expect(validatePlannerForm(filled({ party: '2', travellers }), TODAY, en).traveller_types).toMatch(/add up/);
    expect(validatePlannerForm(filled({ party: '1', travellers }), TODAY, en).traveller_types).toBeUndefined();
    const zeros = { adults: '0', students: '0', children: '0' };
    expect(validatePlannerForm(filled({ party: '3', travellers: zeros }), TODAY, en).traveller_types).toBeUndefined();
    expect(buildEstimateRequest(filled({ travellers: zeros })).traveller_types).toBeUndefined();
  });
});

describe('buildEstimateRequest', () => {
  it('leaves defaults to the server and sends "not needed" as null', () => {
    const request = buildEstimateRequest(filled());
    expect(request).toEqual({
      destination_id: 'dest-1',
      start_date: '2027-01-14',
      days: 3,
      party: 2,
      tier: 'standard',
      meals_per_day: 3,
      choices: { intercity_transport: null, accommodation: null, local_transport: null, activities: [] },
    });
  });

  it('sends nights, vehicle days and traveller types only when given', () => {
    const request = buildEstimateRequest(
      filled({
        nights: '1',
        vehicleDays: '2',
        choices: { intercity_transport: 'bus-dhaka', accommodation: '', local_transport: 'cng-day' },
        activities: ['parasailing'],
        travellers: { adults: '', students: '2', children: '' },
      }),
    );
    expect(request.nights).toBe(1);
    expect(request.vehicle_days).toBe(2);
    expect(request.choices).toEqual({ intercity_transport: 'bus-dhaka', accommodation: null, local_transport: 'cng-day', activities: ['parasailing'] });
    expect(request.traveller_types).toEqual({ adults: 0, students: 2, children: 0 });
  });

  it('drops vehicle days when no local transport is chosen', () => {
    expect(buildEstimateRequest(filled({ vehicleDays: '2' })).vehicle_days).toBeUndefined();
  });
});

describe('plannerFieldErrors', () => {
  it('puts server field errors on the matching fields and keeps the rest', () => {
    const error = new ApiError(422, 'VALIDATION_FAILED', 'x', undefined, [
      { field: 'choices.accommodation', code: 'INVALID_CHOICE' },
      { field: 'start_date', code: 'IN_PAST' },
      { field: 'body', code: 'INVALID_VALUE' },
      { field: 'choices', code: 'INVALID_VALUE' },
    ]);
    const { fields, rest } = plannerFieldErrors(error, en);
    expect(fields.accommodation).toMatch(/not available/);
    expect(fields.start_date).toMatch(/today/);
    expect(fields.traveller_types).toMatch(/add up/);
    expect(rest).toEqual(['Check this value and try again.']);
  });

  it('ignores errors that are not API errors', () => {
    expect(plannerFieldErrors(new Error('x'), en)).toEqual({ fields: {}, rest: [] });
  });
});

describe('optionTier and noticeLine', () => {
  const item = {
    item_key: 'hotel',
    tiers: [{ tier: 'economy', unit: 'per_room', display: { low: 1, expected: 2, high: 3 } }],
  } as unknown as PlannerOptionItem;

  it('never falls back to another tier', () => {
    expect(optionTier(item, 'economy')?.display.expected).toBe(2);
    expect(optionTier(item, 'premium')).toBeNull();
  });

  it('finds the line a notice names', () => {
    const lines = [{ record_id: 'r1', item_key: 'meals' }] as unknown as EstimateLine[];
    expect(noticeLine({ code: 'stale', record_id: 'r1', text: { bn: '', en: '' } }, lines)?.item_key).toBe('meals');
    expect(noticeLine({ code: 'incomplete', record_id: null, text: { bn: '', en: '' } }, lines)).toBeNull();
  });
});

describe('explicit choices (#246) and unpriced options (#248)', () => {
  it('asks for a choice in every offered group until one is made, "not needed" counts as a choice', () => {
    const form = filled();
    const errors = validatePlannerForm(form, TODAY, en, ['intercity_transport', 'accommodation']);
    expect(Object.keys(errors).sort()).toEqual(['accommodation', 'intercity_transport']);
    const answered = filled({ choices: { intercity_transport: '', accommodation: 'hotel', local_transport: null } });
    expect(validatePlannerForm(answered, TODAY, en, ['intercity_transport', 'accommodation'])).toEqual({});
  });

  it('does not ask about groups the destination does not offer', () => {
    expect(validatePlannerForm(filled(), TODAY, en)).toEqual({});
  });

  it('clears choices and activities that have no price in the new tier', () => {
    const priced = (key: string, tiers: string[]) =>
      ({ item_key: key, tiers: tiers.map((tier) => ({ tier, unit: 'per_person', display: { low: 1, expected: 1, high: 1 } })) }) as unknown as PlannerOptionItem;
    const items = { bus: priced('bus', ['economy', 'premium']), meals: priced('meals', ['economy']), boat: priced('boat', ['economy']) };
    const form = filled({ choices: { intercity_transport: 'bus', accommodation: '', local_transport: 'meals' }, activities: ['boat'] });
    expect(dropUnpriced(form, items, 'premium')).toEqual({
      choices: { intercity_transport: 'bus', accommodation: '', local_transport: null },
      activities: [],
    });
    expect(dropUnpriced(form, items, 'economy')).toEqual({ choices: form.choices, activities: ['boat'] });
  });

  it('lists the offered groups the traveller left out', () => {
    const request = buildEstimateRequest(filled({ choices: { intercity_transport: 'bus', accommodation: '', local_transport: '' } }));
    expect(notIncludedGroups(request, ['intercity_transport', 'accommodation'])).toEqual(['accommodation']);
  });
});

describe('lineQuantityText (#256)', () => {
  const trip = { days: 3, nights: 2, meals_per_day: 3, vehicle_days: 1 } as EstimateTrip;
  const line = (unit: string, quantity: number, periods: string) => ({ unit, quantity, periods }) as EstimateLine;
  const n = (x: number) => String(x);
  const d = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(2));
  it('names rooms and nights, and says when weekend prices count', () => {
    expect(lineQuantityText(line('per_room', 2, '2.15'), trip, en, n, d)).toBe('2 rooms × 2 nights, counted as 2.15 for weekend or holiday prices');
    expect(lineQuantityText(line('per_room', 1, '2'), trip, en, n, d)).toBe('1 room × 2 nights');
  });
  it('names vehicles and days, meals and travellers', () => {
    expect(lineQuantityText(line('per_vehicle', 1, '1'), trip, en, n, d)).toBe('1 vehicle × 1 day');
    expect(lineQuantityText(line('per_meal', 4, '9.90'), trip, en, n, d)).toBe('4 travellers × 9 meals, counted as 9.90 for weekend or holiday prices');
  });
  it('says once for one-off costs and handles per-trip lines', () => {
    expect(lineQuantityText(line('per_person', 4, '1'), trip, en, n, d)).toBe('4 travellers');
    expect(lineQuantityText(line('per_trip', 1, '1'), trip, en, n, d)).toBe('once');
    expect(lineQuantityText(line('per_group', 2, '1'), trip, en, n, d)).toBe('2 bookings');
  });
  it('reads in Bangla', () => {
    const bn = (b: string) => b;
    expect(lineQuantityText(line('per_room', 2, '2'), trip, bn, n, d)).toBe('2টি রুম × 2 রাত');
  });
});

describe('planner links (#254) and reopening a brief (#261)', () => {
  it('round-trips every input through the address bar', () => {
    const form = filled({
      days: '4', nights: '2', party: '5', tier: 'premium', meals: '2', vehicleDays: '2',
      choices: { intercity_transport: 'bus', accommodation: '', local_transport: 'cng' },
      activities: ['boat', 'entry'],
      travellers: { adults: '3', students: '2', children: '' },
      budget: '20000',
      budgetBasis: 'person',
    });
    expect(plannerFormFromParams(plannerFormToParams(form))).toEqual(form);
  });

  it('keeps "not chosen" apart from "not needed"', () => {
    const params = plannerFormToParams(filled({ choices: { intercity_transport: null, accommodation: '', local_transport: null } }));
    expect(params.get('go')).toBeNull();
    expect(params.get('stay')).toBe('-');
    expect(plannerFormFromParams(params).choices).toEqual({ intercity_transport: null, accommodation: '', local_transport: null });
  });

  it('ignores malformed values and still reads old ?destination= links', () => {
    const form = plannerFormFromParams(new URLSearchParams('destination=d9&start=tomorrow&days=abc&party=-1&tier=luxury&meals=2'));
    expect(form).toEqual({ ...emptyPlannerForm('d9'), meals: '2' });
  });

  it('turns a brief trip back into planner inputs', () => {
    const trip = {
      start_date: '2027-01-14', end_date: '2027-01-16', days: 3, nights: 2, party: 4, tier: 'standard', meals_per_day: 3, vehicle_days: 1,
      choices: { intercity_transport: 'bus', accommodation: null, local_transport: 'cng', activities: ['boat'] },
      traveller_types: null,
    } as unknown as EstimateTrip;
    const form = tripToPlannerForm('d1', trip);
    expect(form).toMatchObject({ destinationId: 'd1', startDate: '2027-01-14', days: '3', nights: '', party: '4', vehicleDays: '1', activities: ['boat'] });
    expect(form.choices).toEqual({ intercity_transport: 'bus', accommodation: '', local_transport: 'cng' });
  });
});

describe('budgetFit (#252)', () => {
  const est = (low: number, expected: number, high: number, noData = 0) => ({
    display_total: { low, expected, high },
    display_per_person: { low: low / 4, expected: expected / 4, high: high / 4 },
    no_data: Array.from({ length: noData }, () => ({ item_key: 'meals', name: { bn: '', en: '' } })),
  });
  it('is within when even the high end fits', () => {
    expect(budgetFit(30000, 'group', est(20000, 24000, 28000))).toEqual({ fit: 'within', left: 6000 });
  });
  it('is tight when only the expected cost fits', () => {
    expect(budgetFit(25000, 'group', est(20000, 24000, 28000))).toEqual({ fit: 'tight', left: 1000 });
  });
  it('is over when the expected cost does not fit, also when prices are missing', () => {
    expect(budgetFit(20000, 'group', est(20000, 24000, 28000, 1))).toEqual({ fit: 'over', left: -4000 });
  });
  it('cannot say when it fits but some costs have no price', () => {
    expect(budgetFit(30000, 'group', est(20000, 24000, 28000, 1)).fit).toBe('unknown');
  });
  it('uses the per-person range for a per-person budget', () => {
    expect(budgetFit(7000, 'person', est(20000, 24000, 28000))).toEqual({ fit: 'within', left: 1000 });
  });
  it('reads only whole positive amounts', () => {
    expect(budgetAmount(filled({ budget: '15000' }))).toBe(15000);
    expect(budgetAmount(filled({ budget: '0' }))).toBeNull();
    expect(budgetAmount(filled({ budget: '12.5' }))).toBeNull();
  });
});

describe('fixed-length packages (#249)', () => {
  const boat = { item_key: 'boat', fixed_days: 3, fixed_nights: 2 } as PlannerOptionItem;
  const hotel = { item_key: 'hotel' } as PlannerOptionItem;
  it('fits only a trip of the same days and nights, with nights defaulting to days - 1', () => {
    expect(fitsTrip(boat, { days: '3', nights: '' })).toBe(true);
    expect(fitsTrip(boat, { days: '3', nights: '2' })).toBe(true);
    expect(fitsTrip(boat, { days: '1', nights: '' })).toBe(false);
    expect(fitsTrip(boat, { days: '6', nights: '' })).toBe(false);
    expect(fitsTrip(boat, { days: '3', nights: '1' })).toBe(false);
    expect(fitsTrip(hotel, { days: '6', nights: '' })).toBe(true);
  });
  it('clears a chosen package when the trip length changes', () => {
    const items = { boat, hotel };
    const form = filled({ days: '6', choices: { intercity_transport: '', accommodation: 'boat', local_transport: null } });
    expect(dropMisfits(form, items).accommodation).toBeNull();
    expect(dropMisfits({ ...form, days: '3' }, items).accommodation).toBe('boat');
  });
});
