/** #171: an unknown address shows a not-found page and keeps the address (no redirect to the front page). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const app = readFileSync(fileURLToPath(new URL('../App.tsx', import.meta.url)), 'utf8');

describe('unknown addresses (#171)', () => {
  it('are answered by the not-found page, not a redirect', () => {
    expect(app).toContain('<Route path="*" element={<NotFoundPage />} />');
    expect(app).not.toMatch(/path="\*" element=\{<Navigate/);
  });
  it('get the menu around the page: the catch-all is inside the app layout, after every other route', () => {
    const layout = app.indexOf('<Route element={<AppLayout />}>');
    const catchAll = app.indexOf('<Route path="*"');
    expect(layout).toBeGreaterThan(0);
    expect(catchAll).toBeGreaterThan(layout);
    expect(app.slice(catchAll).match(/<Route path="/g)).toHaveLength(1);
  });
});
