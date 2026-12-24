/** #167: every route has its own title in the reader's language. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fullTitle, routeTitle } from './pageTitle';

const bn = (b: string) => b;
const en = (_: string, e: string) => e;
const app = readFileSync(fileURLToPath(new URL('../App.tsx', import.meta.url)), 'utf8');
/** Every route of App.tsx as an example address (`:id` → `x`, `*` → `a/b`). */
const examples = [...app.matchAll(/path="([^"*]+)(\/\*)?"/g)].map((m) => `/${m[1]}`.replace(/:[A-Za-z]+/g, 'x'));

describe('page titles (#167)', () => {
  it('found the routes', () => expect(examples.length).toBeGreaterThan(50));

  it.each(examples)('%s has its own title or names itself', (path) => {
    const title = routeTitle(path, en);
    expect(title).not.toBe('Page not found');
  });

  it('different pages read differently in tabs and history', () => {
    const titles = ['/destinations', '/reviews/write', '/planner', '/tours'].map((path) => routeTitle(path, en));
    expect(new Set(titles).size).toBe(4);
  });

  it('is in Bangla for a Bangla reader', () => {
    expect(fullTitle(routeTitle('/reviews/write', bn)!, bn)).toBe('রিভিউ লিখুন | অভিযাত্রী');
    expect(fullTitle('Sajek Valley', en)).toBe('Sajek Valley | Abhijatri');
  });

  it('leaves guides and tours to name themselves', () => {
    expect(routeTitle('/destinations/6f1c2a7e-1111-4222-8333-944444444444', en)).toBeNull();
    expect(routeTitle('/tours/TR-AB12/budget', en)).toBeNull();
    expect(routeTitle('/communities/sajek-travellers', en)).toBeNull();
    expect(routeTitle('/communities', en)).toBe('Communities');
    expect(routeTitle('/communities/invitations', en)).toBe('Community invitations');
  });

  it('names an unknown address', () => {
    expect(routeTitle('/no/such/page', en)).toBe('Page not found');
  });
});
