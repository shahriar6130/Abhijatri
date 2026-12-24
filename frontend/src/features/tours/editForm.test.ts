/** #220: an organiser edits a saved tour with the Create form; only changes are sent, and locked boxes are said. */
import { describe, expect, it } from 'vitest';
import type { TourWorkspace } from '../../api/tours';
import { changedBody, checkTourEdit, formFromTour, lockedFields } from './createForm';
import { canEditTour } from '../../pages/ToursPage';

const tour = {
  public_id: 'TR-0001', title: 'Sajek weekend trip', lifecycle: 'RECRUITING', your_role: 'CREATOR', suspended: false,
  destinations: [{ id: 'd1', name_bn: 'সাজেক', name_en: 'Sajek' }], start_date: '2027-01-21', end_date: '2027-01-23',
  recruit_deadline: '2027-01-17T18:00:00Z', members: { approved: 1, minimum: 2, maximum: 4 }, policy: 'OPEN', join_question: null,
  budget: { min: 1500, max: 2500, basis: 'PER_PERSON_PER_DAY' }, budget_includes: ['STAY'], style: 'BUDGET', pace: null, transport: 'BUS',
  activities: ['HIKING'], departure_city: 'Dhaka', description: 'Three days.', rules: ['NO_SMOKING'], custom_rules: [], version: 4,
} as unknown as TourWorkspace;
const now = new Date('2027-01-10T06:00:00Z');

describe('editing a saved tour (#220)', () => {
  it('fills the form from the tour, with the deadline as Bangladesh time', () => {
    const form = formFromTour(tour);
    expect(form).toMatchObject({ title: 'Sajek weekend trip', destinations: ['d1'], recruit_deadline: '2027-01-18T00:00', min_members: 2, max_members: 4, budget_min: '1500', pace: '', departure_city: 'Dhaka' });
  });

  it('sends only what changed, and an emptied box as null', () => {
    const before = formFromTour(tour);
    expect(changedBody(before, before)).toEqual({});
    expect(changedBody(before, { ...before, max_members: 6, departure_city: '' })).toEqual({ max_members: 6, departure_city: null });
    expect(changedBody(before, { ...before, budget_min: '', budget_max: '' })).toEqual({ budget_min_bdt: null, budget_max_bdt: null });
  });

  it('a co-organiser of a live tour cannot change key details; an ongoing tour keeps its dates; a draft is open', () => {
    expect(lockedFields({ lifecycle: 'DRAFT', your_role: 'CO_ORGANIZER' })).toEqual({});
    expect(lockedFields({ lifecycle: 'RECRUITING', your_role: 'CREATOR' })).toEqual({});
    expect(Object.keys(lockedFields({ lifecycle: 'CONFIRMED', your_role: 'CO_ORGANIZER' })).sort()).toEqual(['destinations', 'end_date', 'max_members', 'min_members', 'policy', 'recruit_deadline', 'start_date']);
    expect(lockedFields({ lifecycle: 'ONGOING', your_role: 'CREATOR' })).toEqual({ start_date: 'STARTED', end_date: 'STARTED' });
  });

  it('checks only what changed: a passed deadline left alone is fine, a live tour may start any later day', () => {
    const before = formFromTour({ ...tour, recruit_deadline: '2027-01-05T18:00:00Z' } as TourWorkspace);
    expect(checkTourEdit(before, { ...before, description: 'Longer.' }, true, now)).toEqual([]);
    expect(checkTourEdit(before, { ...before, start_date: '2027-01-12', end_date: '2027-01-13', recruit_deadline: '2027-01-10T18:00' }, true, now)).toEqual([]);
    expect(checkTourEdit(before, { ...before, start_date: '2027-01-10' }, true, now)).toContainEqual({ field: 'start_date', code: 'NOT_FUTURE' });
    expect(checkTourEdit(before, { ...before, start_date: '2027-01-11' }, false, now)).toContainEqual({ field: 'start_date', code: 'TOO_SOON' });
    expect(checkTourEdit(before, { ...before, min_members: 5, max_members: 4 }, true, now)).toContainEqual({ field: 'max_members', code: 'BELOW_MINIMUM' });
  });

  it('Edit is offered to organisers of a draft or live tour that is not suspended', () => {
    expect(canEditTour({ lifecycle: 'RECRUITING', suspended: false, your_role: 'CO_ORGANIZER' })).toBe(true);
    expect(canEditTour({ lifecycle: 'RECRUITING', suspended: false, your_role: 'TOURMATE' })).toBe(false);
    expect(canEditTour({ lifecycle: 'RECRUITING', suspended: true, your_role: 'CREATOR' })).toBe(false);
    expect(canEditTour({ lifecycle: 'COMPLETED', suspended: false, your_role: 'CREATOR' })).toBe(false);
  });
});
