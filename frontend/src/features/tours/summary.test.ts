/** #218, #219: the tour page is built from `GET /tours/{id}/summary` for anyone who is not a member. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { OpenTourSummary, TourSummary } from '../../api/tours';
import { isClosedTour, summaryAsWorkspace } from './summary';

/** What `service.summary_view` sends a Verified Member who may ask to join (card + request screen). */
const visitor: OpenTourSummary = {
  public_id: 'TR-0009', title: 'Women only Sajek weekend', lifecycle: 'RECRUITING', recruitment: 'OPEN', is_at_risk: false, suspended: false,
  labels: [], policy: 'WOMEN', mode: 'OPEN', destinations: [{ id: 'd1', name_bn: 'সাজেক', name_en: 'Sajek Valley' }],
  start_date: '2027-01-15', end_date: '2027-01-17', recruit_deadline: '2027-01-12T00:00:00+06:00',
  members: { approved: 2, minimum: 3, maximum: 8 }, budget: { min: 4000, max: 6000 }, style: null, pace: null, activities: [], departure_city: 'Dhaka',
  open_to_you: true, description: null, rules: [], custom_rules: [], join_question: null, transport: null, budget_includes: [], meeting_area: null,
  members_list: [{ member_id: null, name: 'Mitu', first_name: 'Mitu', role: 'CREATOR', state: 'ACTIVE', verified: true, seats: 1, is_you: false }],
  is_member: false, your_role: null, your_request: null, can_request: true, request_blocker: null,
} as OpenTourSummary;

describe('summaryAsWorkspace (#218)', () => {
  it('a visitor has no permissions, no code and only the overview and tourmates tabs', () => {
    const tour = summaryAsWorkspace(visitor);
    expect(tour.permissions).toEqual([]);
    expect(tour.permissions.includes('tour.recruitment')).toBe(false);
    expect(tour.code).toBeNull();
    expect(Object.entries(tour.modules).filter(([, on]) => on).map(([name]) => name)).toEqual(['overview', 'tourmates']);
    expect(tour.can_request).toBe(true);
    expect(tour.members.approved).toBe(2);
  });

  it('keeps members-only details when the answer has them', () => {
    const tour = summaryAsWorkspace({ ...visitor, permissions: ['tour.recruitment'], version: 4 });
    expect(tour.permissions).toEqual(['tour.recruitment']);
    expect(tour.version).toBe(4);
  });

  it('the summary type leaves out exactly what the backend summary leaves out', () => {
    const source = readFileSync(fileURLToPath(new URL('../../../../backend/app/tours/service.py', import.meta.url)), 'utf8');
    const body = source.slice(source.indexOf('def summary_view'), source.indexOf('def workspace_view'));
    for (const field of ['permissions', 'modules', 'version', 'private_link', 'confirmed_at', 'your_member_id']) expect(body, field).not.toContain(`"${field}"`);
  });
});

describe('isClosedTour (#219)', () => {
  it('a member who may not join gets only the title and dates', () => {
    const closed: TourSummary = { public_id: 'TR-0009', title: 'Women only Sajek weekend', start_date: '2027-01-15', end_date: '2027-01-17', open_to_you: false };
    expect(isClosedTour(closed)).toBe(true);
    expect(isClosedTour(visitor)).toBe(false);
  });
});
