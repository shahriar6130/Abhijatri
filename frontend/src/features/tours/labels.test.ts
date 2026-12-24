/** #153: every status, role and choice the server sends reads in Bangla (and English), never as a code. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COMPANION_AGE, DECLINE_REASON, RECRUITMENT, DIVISION, ITEM_KIND, label, LIFECYCLE, MESSAGE_SENDER, PACE, POLICY, REMOVE_REASON, REPORT_REASON, ROLE, STYLE } from './text';

const backend = (file: string) => readFileSync(fileURLToPath(new URL(`../../../../backend/app/tours/${file}`, import.meta.url)), 'utf8');
const policy = backend('policy.py');
const tuple = (name: string) => [...(policy.match(new RegExp(`${name} = \\(([^)]*)\\)`))?.[1] ?? '').matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
const bn = (b: string) => b;
const en = (_: string, e: string) => e;
const bangla = /[\u0980-\u09FF]/;

describe('tour labels (#153)', () => {
  const lifecycles = ['DRAFT', ...tuple('LIVE_LIFECYCLES'), ...tuple('FINAL_LIFECYCLES')];
  it.each(lifecycles)('lifecycle %s reads in Bangla', (code) => {
    expect(LIFECYCLE[code]).toBeDefined();
    expect(label(LIFECYCLE, code, bn)).toMatch(bangla);
  });

  it.each(tuple('ORGANISER_ROLES').concat('TOURMATE'))('role %s reads in Bangla', (code) => {
    expect(label(ROLE, code, bn)).toMatch(bangla);
  });

  it.each(['OPEN', 'WOMEN', 'MEN', 'STUDENTS', 'FAMILY', 'INVITE_ONLY'])('policy %s is known to the server and translated', (code) => {
    expect(backend('service.py') + policy + backend('schemas.py')).toContain(`"${code}"`);
    expect(label(POLICY, code, bn)).toMatch(bangla);
  });

  it('itinerary kinds match the server', () => {
    const kinds = [...(backend('workspace.py').match(/ITEM_KINDS = \(([^)]*)\)/)?.[1] ?? '').matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
    expect(Object.keys(ITEM_KIND).sort()).toEqual(kinds.sort());
  });

  // The preferences form offers exactly these keys, so a mismatch is a choice the server refuses.
  const models = backend('models.py');
  const values = (name: string) => [...(models.match(new RegExp(`^${name} = \\(([^)]*)\\)`, 'm'))?.[1] ?? '').matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
  it('travel styles are the server\'s STYLES', () => expect(Object.keys(STYLE).sort()).toEqual(values('STYLES').sort()));
  it('paces are the server\'s PACES', () => expect(Object.keys(PACE).sort()).toEqual(values('PACES').sort()));
  it.each([...Object.keys(STYLE).map((c) => [STYLE, c] as const), ...Object.keys(PACE).map((c) => [PACE, c] as const)])('%#: style or pace reads in Bangla', (map, code) => {
    expect(label(map, code, bn)).toMatch(bangla);
  });

  it('every division the server sends has a Bangla name', () => {
    const geo = readFileSync(fileURLToPath(new URL('../../../../backend/app/verification/geo.py', import.meta.url)), 'utf8');
    const divisions = [...(geo.match(/DIVISIONS[^=]*= \{([\s\S]*?)\n\}/)?.[1] ?? '').matchAll(/^ {4}"([A-Za-z]+)":/gm)].map((m) => m[1]);
    expect(divisions).toHaveLength(8);
    expect(Object.keys(DIVISION).sort()).toEqual(divisions.sort());
    for (const code of divisions) expect(label(DIVISION, code, bn)).toMatch(bangla);
  });

  it('a server message is signed in words, never SYSTEM', () => {
    expect(label(MESSAGE_SENDER, 'SYSTEM', bn)).toMatch(bangla);
    expect(label(MESSAGE_SENDER, 'SYSTEM', en)).not.toContain('SYSTEM');
  });

  it('an unknown future code reads as words, not SHOUTED_CODE', () => {
    expect(label(LIFECYCLE, 'ON_HOLD', en)).toBe('On hold');
    expect(label(LIFECYCLE, null, en)).toBe('');
  });
});

describe('reason lists match the server (FE-04, FE-08)', () => {
  const list = (source: string, pattern: RegExp) => [...(source.match(pattern)?.[1] ?? '').matchAll(/"([A-Za-z_]+)"/g)].map((m) => m[1]).sort();
  it('report reasons are exactly the server REASONS', () => {
    expect(Object.keys(REPORT_REASON).sort()).toEqual(list(backend('reports.py'), /REASONS = \(([^)]*)\)/));
  });
  it('decline and remove reasons are exactly the server Literal values', () => {
    const schemas = backend('schemas.py');
    expect(Object.keys(DECLINE_REASON).sort()).toEqual(list(schemas, /class DeclineIn[\s\S]*?Literal\[([^\]]*)\]/));
    expect(Object.keys(REMOVE_REASON).sort()).toEqual(list(schemas, /class RemoveIn[\s\S]*?Literal\[([^\]]*)\]/));
  });
});

describe('companion age bands match the server (FE-08)', () => {
  it('are exactly service.py AGE_BANDS', () => {
    const bands = [...(backend('service.py').match(/AGE_BANDS = \(([^)]*)\)/)?.[1] ?? '').matchAll(/"([0-9-]+)"/g)].map((m) => m[1]);
    expect(Object.keys(COMPANION_AGE)).toEqual(bands);
  });
});

describe('recruitment states match the server (FE-13)', () => {
  it('are exactly models.py RECRUITMENTS', () => {
    const states = [...(backend('models.py').match(/RECRUITMENTS = \(([^)]*)\)/)?.[1] ?? '').matchAll(/"([A-Z]+)"/g)].map((m) => m[1]);
    expect(Object.keys(RECRUITMENT).sort()).toEqual(states.sort());
  });
});
