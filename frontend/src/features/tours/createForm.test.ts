/** FE-01: the Create Tour form checks what the server checks, and sends only what the creator filled in. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import { tourErrorText } from './actions';
import { addDays, checkTourForm, defaultDeadline, dhakaNow, emptyTourForm, FIELD_ORDER, latestDeadline, serverProblems, toggle, tourBody, wallInstant, wholeTaka, type CreateTourForm } from './createForm';
import { ACTIVITY, BUDGET_BASIS, BUDGET_INCLUDES, FORM_PROBLEM, formProblemText, PACE, STYLE, TRANSPORT } from './text';

const backend = (path: string) => readFileSync(fileURLToPath(new URL(`../../../../backend/app/tours/${path}`, import.meta.url)), 'utf8');
const tuple = (source: string, name: string) => [...source.match(new RegExp(`^${name} = \\(([^)]*)\\)`, 'm'))![1].matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);

/** 10:00 on 22 Dec 2026 in Bangladesh (UTC+6), whatever the zone of the machine running the tests. */
const NOW = new Date('2026-12-22T10:00:00+06:00');
const valid = (changes: Partial<CreateTourForm> = {}): CreateTourForm => ({
  ...emptyTourForm(), title: 'Bandarban winter trek', destinations: ['d1'], start_date: '2027-01-10', end_date: '2027-01-13', ...changes,
});
const problems = (changes: Partial<CreateTourForm>) => checkTourForm(valid(changes), NOW);
/** The only problem, for checks about one box. */
const problem = (changes: Partial<CreateTourForm>) => { const found = problems(changes); expect(found.length).toBeLessThanOrEqual(1); return found[0] ?? null; };

describe('the labels name every code the server accepts', () => {
  const models = backend('models.py');
  it.each([
    ['STYLES', STYLE], ['PACES', PACE], ['TRANSPORTS', TRANSPORT], ['ACTIVITIES', ACTIVITY], ['BUDGET_BASES', BUDGET_BASIS],
  ] as const)('%s', (name, labels) => expect(Object.keys(labels).sort()).toEqual(tuple(models, name).sort()));

  it('BUDGET_INCLUDES', () => expect(Object.keys(BUDGET_INCLUDES).sort()).toEqual(tuple(backend('service.py'), 'BUDGET_INCLUDES').sort()));

  it('every problem the form can report has a sentence', () => {
    const source = readFileSync(fileURLToPath(new URL('./createForm.ts', import.meta.url)), 'utf8');
    const reported = [...source.matchAll(/add\('([a-z_]+)', '([A-Z_]+)'\)/g)].map((m) => `${m[1]}:${m[2]}`);
    const fromLoops = ['min_members:OUT_OF_RANGE', 'max_members:OUT_OF_RANGE', 'budget_min:OUT_OF_RANGE', 'budget_max:OUT_OF_RANGE'];
    expect(reported.length).toBeGreaterThan(10);
    for (const key of [...reported, ...fromLoops]) expect(FORM_PROBLEM[key], key).toBeDefined();
  });
});

describe('checkTourForm', () => {
  it('a filled-in form passes', () => expect(checkTourForm(valid(), NOW)).toEqual([]));

  it('lists every problem at once, one per box, in the order the boxes appear (#223)', () => {
    expect(problems({ min_members: 6, max_members: 4, budget_min: '5000', budget_max: '3000' })).toEqual([
      { field: 'max_members', code: 'BELOW_MINIMUM' }, { field: 'budget_max', code: 'BELOW_MINIMUM' },
    ]);
    const all = problems({ title: 'x', destinations: [], start_date: '', end_date: '', min_members: 1, join_question: 'x'.repeat(201), budget_min: 'abc' });
    expect(all.map((item) => item.field)).toEqual(['title', 'destinations', 'start_date', 'end_date', 'min_members', 'join_question', 'budget_min']);
    expect(all.map((item) => FIELD_ORDER.indexOf(item.field))).toEqual([...all.map((item) => FIELD_ORDER.indexOf(item.field))].sort((a, b) => a - b));
  });

  it('deadlines are compared as instants with now, to the second, as the server does (PR #226 review)', () => {
    expect(wallInstant('2026-12-22T10:00')).toBe(NOW.getTime());
    expect(wallInstant('2027-01-07T00:00')).toBe(Date.parse('2027-01-06T18:00:00Z'));
    const halfPast = new Date('2026-12-22T10:05:30+06:00');
    // 10:05 has already passed at 10:05:30: the server (deadline <= now()) refuses it, so the form does too.
    expect(checkTourForm(valid({ recruit_deadline: '2026-12-22T10:05' }), halfPast)).toEqual([{ field: 'recruit_deadline', code: 'IN_THE_PAST' }]);
    expect(checkTourForm(valid({ recruit_deadline: '2026-12-22T10:06' }), halfPast)).toEqual([]);
    // The default (midnight 3 days before the start) passes at that midnight, not a minute later.
    const start = { start_date: '2026-12-26', end_date: '2026-12-27' };
    expect(checkTourForm(valid(start), new Date('2026-12-22T23:59:59+06:00'))).toEqual([]);
    expect(checkTourForm(valid(start), new Date('2026-12-23T00:00:00+06:00'))).toEqual([{ field: 'recruit_deadline', code: 'DEFAULT_PASSED' }]);
  });

  it('a start that is too soon is reported once, not again as a passed default deadline', () => {
    expect(problems({ start_date: '2026-12-24', end_date: '2026-12-25' })).toEqual([{ field: 'start_date', code: 'TOO_SOON' }]);
  });

  it('needs a title of 8 to 80 characters and at least one destination', () => {
    expect(problem({ title: '  short ' })).toEqual({ field: 'title', code: 'LENGTH' });
    expect(problem({ destinations: [] })).toEqual({ field: 'destinations', code: 'REQUIRED' });
    expect(problem({ destinations: Array.from({ length: 11 }, (_, i) => `d${i}`) })).toEqual({ field: 'destinations', code: 'TOO_MANY' });
    expect(problem({ destinations: ['d1', 'd1'] })).toEqual({ field: 'destinations', code: 'DUPLICATE' });
  });

  it('dates: the end within 30 days of the start, the start at least 3 days away (publish rule)', () => {
    expect(problem({ end_date: '2027-01-09' })).toEqual({ field: 'end_date', code: 'OUT_OF_RANGE' });
    expect(problem({ end_date: '2027-02-10' })).toEqual({ field: 'end_date', code: 'OUT_OF_RANGE' });
    expect(problem({ end_date: '2027-02-09' })).toBeNull();
    expect(problem({ start_date: '2026-12-24', end_date: '2026-12-25' })).toEqual({ field: 'start_date', code: 'TOO_SOON' });
  });

  it('the deadline is at least 24 hours before the start and still ahead', () => {
    expect(latestDeadline('2027-01-10')).toBe('2027-01-09T00:00');
    expect(problem({ recruit_deadline: '2027-01-09T00:00' })).toBeNull();
    expect(problem({ recruit_deadline: '2027-01-09T00:01' })).toEqual({ field: 'recruit_deadline', code: 'TOO_LATE' });
    expect(problem({ recruit_deadline: '2026-12-22T09:59' })).toEqual({ field: 'recruit_deadline', code: 'IN_THE_PAST' });
  });

  it('an empty deadline is fine unless the server default (3 days before) has already passed', () => {
    expect(defaultDeadline('2027-01-10')).toBe('2027-01-07T00:00');
    expect(problem({ start_date: '2026-12-25', end_date: '2026-12-26' })).toEqual({ field: 'recruit_deadline', code: 'DEFAULT_PASSED' });
    expect(problem({ start_date: '2026-12-25', end_date: '2026-12-26', recruit_deadline: '2026-12-23T20:00' })).toBeNull();
    expect(problem({ start_date: '2026-12-26', end_date: '2026-12-27' })).toBeNull();
  });

  it('group size 2 to 30, the maximum not below the minimum', () => {
    expect(problem({ min_members: 1 })).toEqual({ field: 'min_members', code: 'OUT_OF_RANGE' });
    expect(problem({ max_members: 31 })).toEqual({ field: 'max_members', code: 'OUT_OF_RANGE' });
    expect(problem({ min_members: 6, max_members: 4 })).toEqual({ field: 'max_members', code: 'BELOW_MINIMUM' });
  });

  it('budget: whole taka up to 10,00,000, the highest not below the lowest', () => {
    expect(problem({ budget_min: '1500.50' })).toEqual({ field: 'budget_min', code: 'OUT_OF_RANGE' });
    expect(problem({ budget_max: '10,00,001' })).toEqual({ field: 'budget_max', code: 'OUT_OF_RANGE' });
    expect(problem({ budget_min: '৩০০০', budget_max: '2,000' })).toEqual({ field: 'budget_max', code: 'BELOW_MINIMUM' });
    expect(problem({ budget_min: '২,০০০', budget_max: '3000' })).toBeNull();
  });

  it('the join question is at most 200 characters', () => {
    expect(problem({ join_question: 'x'.repeat(201) })).toEqual({ field: 'join_question', code: 'TOO_LONG' });
  });
});

describe('tourBody', () => {
  it('leaves out every optional box that was left empty, so the server keeps its defaults', () => {
    expect(tourBody(valid())).toEqual({
      title: 'Bandarban winter trek', destinations: ['d1'], start_date: '2027-01-10', end_date: '2027-01-13', min_members: 2, max_members: 5,
      policy: 'OPEN', description: '',
    });
  });

  it('sends everything the creator filled in, destinations in the order picked', () => {
    const body = tourBody(valid({
      destinations: ['d2', 'd1'], recruit_deadline: '2027-01-06T20:00', join_question: ' Have you trekked before? ', style: 'BUDGET', pace: 'PACKED',
      transport: 'BUS', activities: ['HIKING', 'CAMPING'], budget_min: '২,৫০০', budget_max: '4000', budget_basis: 'PER_PERSON_TRIP',
      budget_includes: ['TRANSPORT', 'STAY'], departure_city: ' Dhaka ',
    }));
    expect(body).toMatchObject({
      destinations: ['d2', 'd1'], recruit_deadline: '2027-01-06T20:00', join_question: 'Have you trekked before?', style: 'BUDGET', pace: 'PACKED',
      transport: 'BUS', activities: ['HIKING', 'CAMPING'], budget_min_bdt: 2500, budget_max_bdt: 4000, budget_basis: 'PER_PERSON_TRIP',
      budget_includes: ['TRANSPORT', 'STAY'], departure_city: 'Dhaka',
    });
  });

  it('the budget basis and what it covers go only with a budget', () => {
    const body = tourBody(valid({ budget_basis: 'GROUP_TRIP', budget_includes: ['FOOD'] }));
    expect(body).not.toHaveProperty('budget_basis');
    expect(body).not.toHaveProperty('budget_includes');
    expect(tourBody(valid({ budget_max: '5000' }))).toMatchObject({ budget_max_bdt: 5000, budget_basis: 'PER_PERSON_PER_DAY', budget_includes: [] });
    expect(tourBody(valid({ budget_max: '5000' }))).not.toHaveProperty('budget_min_bdt');
  });
});

describe('helpers', () => {
  it('wholeTaka reads Bangla and Latin digits with commas; empty is not set', () => {
    expect(wholeTaka('১০,০০,০০০')).toBe(1_000_000);
    expect(wholeTaka(' 2,500 ')).toBe(2500);
    expect(wholeTaka('')).toBeNull();
    expect(wholeTaka('12a')).toBeNaN();
    expect(wholeTaka('-5')).toBeNaN();
  });

  it('addDays crosses months and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('toggle keeps the order things were picked in', () => {
    expect(toggle(['A'], 'B')).toEqual(['A', 'B']);
    expect(toggle(['A', 'B'], 'A')).toEqual(['B']);
  });

  it('dhakaNow is Bangladesh time (UTC+6) whatever the device time zone', () => {
    expect(dhakaNow(new Date('2026-12-22T20:30:00Z'))).toBe('2026-12-23T02:30');
  });
});

describe('serverProblems: a refusal that names a box is shown under it (#223)', () => {
  const t = (_bn: string, en: string) => en;
  it('maps the server field names to the boxes, in box order, and leaves out other fields', () => {
    expect(serverProblems([
      { field: 'budget_max_bdt', code: 'BELOW_MINIMUM' }, { field: 'end_date', code: 'OUT_OF_RANGE' }, { field: 'accept_rules', code: 'REQUIRED' },
    ])).toEqual([{ field: 'end_date', code: 'OUT_OF_RANGE' }, { field: 'budget_max', code: 'BELOW_MINIMUM' }]);
    expect(serverProblems([{ field: 'answer', code: 'REQUIRED' }])).toEqual([]);
  });
  it('the sentence is the app\'s own, else the server\'s message, else a general one', () => {
    expect(formProblemText({ field: 'start_date', code: 'TOO_SOON' }, t)).toBe(FORM_PROBLEM['start_date:TOO_SOON'][1]);
    expect(formProblemText({ field: 'title', code: 'NEW_CODE', message: 'From the server.' }, t)).toBe('From the server.');
    expect(formProblemText({ field: 'start_date', code: 'NEW_CODE' }, t)).toBe('Check the start date.');
    expect(formProblemText({ field: 'unknown', code: 'NEW_CODE' }, t)).toBe('Check this box again.');
  });
  it('create and publish tell the same server refusal with the same sentences, known code or not (PR #226 review)', () => {
    const fieldErrors = [{ field: 'start_date', code: 'TOO_SOON' }, { field: 'budget_max_bdt', code: 'NEW_CODE' }];
    const shownByCreate = serverProblems(fieldErrors).map((item) => formProblemText(item, t)).join(' ');
    expect(tourErrorText(new ApiError(422, 'VALIDATION_FAILED', 'Some details need fixing.', 'r', fieldErrors), t)).toBe(shownByCreate);
    expect(shownByCreate).toBe(`${FORM_PROBLEM['start_date:TOO_SOON'][1]} Check the highest budget.`);
    // A refusal about something else keeps the general message.
    expect(tourErrorText(new ApiError(422, 'VALIDATION_FAILED', 'Some details need fixing.', 'r', [{ field: 'accept_rules', code: 'REQUIRED' }]), t)).not.toContain('Check the');
  });
});
