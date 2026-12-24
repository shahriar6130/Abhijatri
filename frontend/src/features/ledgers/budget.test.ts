/** #183: a budget typed while creating a ledger is checked like the server does, never dropped. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkBudget } from './budget';

const plan = readFileSync(fileURLToPath(new URL('../../../../backend/app/ledgers/plan.py', import.meta.url)), 'utf8');

describe('budget while creating a ledger (#183)', () => {
  it('no budget when both boxes are empty', () => {
    expect(checkBudget('', ' ', 'GROUP_PER_TRIP', false)).toEqual({ plan: null });
  });

  it('refuses a maximum below the minimum, as the server does', () => {
    expect(checkBudget('3000', '1000', 'GROUP_PER_TRIP', false)).toEqual({ field: 'max', code: 'BELOW_MINIMUM' });
    expect(plan).toContain('if high < low:');
    expect(plan).toContain('"BELOW_MINIMUM"');
  });

  it('needs both amounts, each a usable amount', () => {
    expect(checkBudget('3000', '', 'GROUP_PER_TRIP', false)).toEqual({ field: 'max', code: 'REQUIRED' });
    expect(checkBudget('', '3000', 'GROUP_PER_TRIP', false)).toEqual({ field: 'min', code: 'REQUIRED' });
    expect(checkBudget('abc', '3000', 'GROUP_PER_TRIP', false)).toMatchObject({ field: 'min' });
    expect(checkBudget('10.555', '3000', 'GROUP_PER_TRIP', false)).toEqual({ field: 'min', code: 'TOO_PRECISE' });
  });

  it('a daily budget needs dates', () => {
    expect(checkBudget('500', '800', 'PER_PERSON_PER_DAY', false)).toEqual({ field: 'basis', code: 'DATES_REQUIRED' });
    expect(checkBudget('500', '800', 'PER_PERSON_PER_DAY', true)).toEqual({ plan: { source: 'MANUAL', basis: 'PER_PERSON_PER_DAY', min: '500', max: '800' } });
  });

  it('reads Bangla digits and equal amounts', () => {
    expect(checkBudget('১০০০', '৩০০০', 'GROUP_PER_TRIP', false)).toMatchObject({ plan: { min: '১০০০', max: '৩০০০' } });
    expect(checkBudget('1000', '1000', 'GROUP_PER_TRIP', false)).toMatchObject({ plan: { source: 'MANUAL' } });
  });
});
