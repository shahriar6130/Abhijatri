/**
 * FE-10: the typed tour request bodies name exactly the fields of their backend schemas
 * (backend app/tours/schemas.py), so a renamed or added server field fails here, not in production.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { preferencesInput } from './tours';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const schemas = read('../../../backend/app/tours/schemas.py');
const client = read('./tours.ts');

/** Field names of a pydantic class, including those of the classes it extends inside this file. */
function schemaFields(name: string): string[] {
  const match = new RegExp(`^class ${name}\\(([^)]*)\\):\\n((?:    .*\\n|\\n)*)`, 'm').exec(schemas);
  if (!match) throw new Error(`no schema ${name}`);
  const own = [...match[2].matchAll(/^    ([a-z_]+): /gm)].map((m) => m[1]).filter((field) => field !== 'model_config');
  const parent = match[1].trim();
  const inherited = /^[A-Z]\w*$/.test(parent) && !parent.startsWith('_') ? schemaFields(parent) : [];
  return [...inherited, ...own].map((field) => (field === 'from_' ? 'from' : field));
}

/** Property names of an interface in api/tours.ts. */
function interfaceFields(name: string): string[] {
  const match = new RegExp(`export interface ${name}(?: extends [^{]+)? \\{([^}]*)\\}`).exec(client);
  if (!match) throw new Error(`no interface ${name}`);
  return [...match[1].matchAll(/([a-z_]+)\??: /g)].map((m) => m[1]);
}

const pairs: [string, string][] = [
  ['TourFieldsInput', 'TourFields'],
  ['JoinRequestInput', 'JoinRequestIn'],
  ['CompanionInput', 'CompanionIn'],
  ['TravelPreferencesInput', 'PreferencesIn'],
  ['DateRangeInput', 'DateRangeIn'],
  ['ContactInput', 'ContactIn'],
  ['SafetyInput', 'SafetyIn'],
];

describe('typed request bodies (FE-10)', () => {
  it.each(pairs)('%s has the fields of %s', (typed, schema) => {
    expect(interfaceFields(typed).sort()).toEqual(schemaFields(schema).sort());
  });

  it('copies every saved preference into the PUT body, since the PUT replaces them all', () => {
    expect(Object.keys(preferencesInput({})).sort()).toEqual(schemaFields('PreferencesIn').sort());
    expect(preferencesInput({ destinations: ['d1'], smoking: 'NO', regions: ['DHAKA'] })).toMatchObject({ destinations: ['d1'], smoking: 'NO', regions: ['DHAKA'], activities: [] });
  });

  it('no tour client function takes an untyped body', () => {
    expect(client).not.toMatch(/body: Record<string, unknown>/);
  });
});
