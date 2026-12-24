import { describe, expect, it } from 'vitest';
import { matchInstitutions } from './VerificationPage';

const items = [
  { id: '1', name_en: 'University of Dhaka', name_bn: 'ঢাকা বিশ্ববিদ্যালয়' },
  { id: '2', name_en: 'Dhaka College', name_bn: 'ঢাকা কলেজ' },
  { id: '3', name_en: 'BRAC University', name_bn: null },
];

describe('matchInstitutions', () => {
  it('returns everything for an empty search', () => {
    expect(matchInstitutions(items, '   ')).toHaveLength(3);
  });
  it('matches every word in any order', () => {
    expect(matchInstitutions(items, 'Dhaka University').map((i) => i.id)).toEqual(['1']);
    expect(matchInstitutions(items, 'university of dhaka').map((i) => i.id)).toEqual(['1']);
  });
  it('matches the Bangla name', () => {
    expect(matchInstitutions(items, 'ঢাকা বিশ্ববিদ্যালয়').map((i) => i.id)).toEqual(['1']);
  });
  it('keeps the chosen institution even when the search hides it', () => {
    expect(matchInstitutions(items, 'brac', '2').map((i) => i.id)).toEqual(['2', '3']);
  });
});
