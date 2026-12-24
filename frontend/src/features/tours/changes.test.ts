/** FE-14: key changes and labels in words, never as field names or codes. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { changeValue, KEY_FIELD, keyChangeLines, tourLabel } from './changes';

const bn = (b: string) => b;
const en = (_b: string, e: string) => e;
const service = readFileSync(fileURLToPath(new URL('../../../../backend/app/tours/service.py', import.meta.url)), 'utf8');

describe('key changes (FE-14)', () => {
  it('names every server KEY_FIELD and the join deadline', () => {
    const fields = [...(service.match(/KEY_FIELDS = \(([^)]*)\)/)?.[1] ?? '').matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(Object.keys(KEY_FIELD).sort()).toEqual([...fields, 'recruit_deadline'].sort());
  });

  it('writes a date change in words, newest change first', () => {
    const lines = keyChangeLines([
      { kind: 'key_details', key_change: true, before: { start_date: '2027-01-21' }, after: { start_date: '2027-01-24' }, at: '2026-12-20T10:00:00Z' },
      { kind: 'key_details', key_change: true, before: { policy: 'OPEN' }, after: { policy: 'WOMEN' }, at: '2026-12-21T10:00:00Z' },
      { kind: 'edited', key_change: false, before: {}, after: { title: 'changed' }, at: '2026-12-22T10:00:00Z' },
    ], en, 'en');
    expect(lines.map((line) => line.field)).toEqual(['policy', 'start_date']);
    expect(lines[1].text).toMatch(/^Start date: .*2027.* → .*2027/);
    expect(lines[0].text).not.toMatch(/WOMEN|OPEN/);
  });

  it('names destinations from their ids, and never prints an id', () => {
    const places = { d1: ['সাজেক', 'Sajek'] as const, d2: ['বান্দরবান', 'Bandarban'] as const };
    expect(changeValue('destinations', ['d1', 'd2'], bn, 'bn', places)).toBe('সাজেক, বান্দরবান');
    expect(changeValue('destinations', ['d9'], en, 'en', places)).toBe('a destination');
  });

  it('labels read as words in both languages', () => {
    expect(tourLabel('STARTS_IN_5', bn, 'bn')).toBe('৫ দিন পর শুরু');
    expect(tourLabel('STARTS_IN_1', en, 'en')).toBe('Starts tomorrow');
    expect(tourLabel('STARTS_IN_0', en, 'en')).toBe('Starts today');
    expect(tourLabel('UPCOMING', bn, 'bn')).toBe('শীঘ্রই');
    expect(tourLabel('AT_RISK', en, 'en')).toBeNull();
  });
});
