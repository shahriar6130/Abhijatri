/** #184: the ledger forms flag a name that is already used, however it is spaced or capitalised. */
import { describe, expect, it } from 'vitest';
import { nameKey, repeatedNames } from './names';

describe('participant names (#184)', () => {
  it('compares names without case, outer or doubled spaces', () => {
    expect(nameKey('  Rafi ')).toBe(nameKey('rafi'));
    expect(nameKey('Md  Rafi')).toBe(nameKey('md rafi'));
    expect(nameKey('Rafi')).not.toBe(nameKey('Rafiq'));
  });

  it('treats composed and decomposed Bangla the same', () => {
    expect(nameKey('য়')).toBe(nameKey('য\u09BC'));
  });

  it('flags the second of two typed names, and skips empty boxes', () => {
    expect(repeatedNames(['Rafi', 'Tania', ' rafi ', '', ''])).toEqual([2]);
    expect(repeatedNames(['Rafi', 'Tania'])).toEqual([]);
  });

  it('flags a name already in the ledger, including a member who has joined', () => {
    expect(repeatedNames(['Nila'], ['Imran', 'nila'])).toEqual([0]);
    expect(repeatedNames(['Nilu'], ['Imran', 'Nila'])).toEqual([]);
  });
});
