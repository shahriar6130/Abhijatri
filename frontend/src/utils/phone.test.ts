import { describe, expect, it } from 'vitest';
import { cleanLocal, countdown, joinPhone, phoneProblem, splitPhone } from './phone';

const bd = (local: string) => ({ country: 'BD', local });

describe('phone numbers (#200, #203)', () => {
  it('a Bangladeshi number stops at 11 digits, or 10 without the 0, however it was typed or pasted', () => {
    expect(cleanLocal('BD', '017110000012')).toBe('01711000001');
    expect(cleanLocal('BD', '17110000012')).toBe('1711000001');
    expect(cleanLocal('BD', '+880 1711-000001')).toBe('1711000001');
    expect(cleanLocal('BD', '০১৭১১ ০০০০০১')).toBe('01711000001');
  });
  it('a wrong operator prefix is said while typing, a short number is only short', () => {
    for (const typed of ['', '0', '01', '017', '1', '19', '0171100']) expect(phoneProblem(bd(typed))).toBe('SHORT');
    for (const typed of ['02', '011', '012', '12', '5', '0121100']) expect(phoneProblem(bd(typed))).toBe('PREFIX');
    for (const full of ['01311000001', '01911000001', '1711000001']) expect(phoneProblem(bd(full))).toBeNull();
  });
  it('another country is joined with its code and never passes 15 digits', () => {
    expect(joinPhone({ country: 'GB', local: '07700900123' })).toBe('+447700900123');
    expect(joinPhone({ country: 'OTHER', local: '4915112345678' })).toBe('+4915112345678');
    expect(cleanLocal('GB', '1234567890123456')).toHaveLength(13);
    expect(phoneProblem({ country: 'GB', local: '770' })).toBe('SHORT');
    expect(phoneProblem({ country: 'GB', local: '7700900123' })).toBeNull();
  });
  it('a saved number comes back in the same country', () => {
    expect(splitPhone('+8801811000002')).toEqual({ country: 'BD', local: '01811000002' });
    for (const saved of ['+447700900123', '+96551234567', '+919876543210', '+4915112345678']) expect(joinPhone(splitPhone(saved))).toBe(saved);
    expect(splitPhone('+4915112345678').country).toBe('OTHER');
    expect(joinPhone(bd('1711000001'))).toBe('01711000001');
  });
  it('counts down in minutes and seconds', () => {
    expect([countdown(60), countdown(45), countdown(5)]).toEqual(['1:00', '0:45', '0:05']);
  });
});
