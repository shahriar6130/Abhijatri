/** #168: an aria-label only counts on an element with a role; old warnings keep full contrast. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith('.tsx') && !path.endsWith('.test.tsx') ? [path] : [];
  });

describe('accessible names (#168)', () => {
  it('no <span>, <div> or <p> carries an aria-label without a role', () => {
    const offenders = files(SRC).flatMap((path) =>
      [...readFileSync(path, 'utf8').matchAll(/<(span|div|p)\b[^>]*\baria-label=/g)]
        .filter((m) => !/\brole=/.test(m[0]))
        .map((m) => `${path.slice(SRC.length)}: ${m[0].slice(0, 60)}`),
    );
    expect(offenders).toEqual([]);
  });

  it('an old warning is not made paler with opacity', () => {
    const card = readFileSync(join(SRC, 'components/destination/AdvisoryCard.tsx'), 'utf8');
    expect(card).not.toMatch(/opacity-\d+/);
  });
  it('a read notification is not made paler with opacity', () => {
    const page = readFileSync(join(SRC, 'pages/NotificationsPage.tsx'), 'utf8');
    expect(page).not.toMatch(/item\.read \? '[^']*opacity-\d+/);
  });
});
