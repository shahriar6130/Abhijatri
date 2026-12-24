/** #154: every field on the Tours pages has a name a screen reader announces (a <label> around it, or aria-label). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const page = readFileSync(fileURLToPath(new URL('../../pages/ToursPage.tsx', import.meta.url)), 'utf8');

function unlabelled(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(/<(input|select|textarea)\b[^>]*/g)) {
    const before = source.slice(0, m.index);
    const inLabel = before.lastIndexOf('<label') > before.lastIndexOf('</label>');
    if (!inLabel && !/aria-label(ledby)?=/.test(m[0]) && !/type="hidden"/.test(m[0])) out.push(m[0].slice(0, 90));
  }
  return out;
}

describe('Tours form fields (#154)', () => {
  it('finds the fields', () => expect(page.match(/<(input|select|textarea)\b/g)!.length).toBeGreaterThan(20));
  it('has no field without a name', () => expect(unlabelled(page)).toEqual([]));
});
