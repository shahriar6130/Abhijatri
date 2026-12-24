/** #166: the first Tab stop skips the menu and banners to the page. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const layout = readFileSync(fileURLToPath(new URL('./AppLayout.tsx', import.meta.url)), 'utf8');

describe('skip to content (#166)', () => {
  it('is the first link, before the sidebar and the navbar', () => {
    const skip = layout.indexOf('href="#content"');
    expect(skip).toBeGreaterThan(0);
    expect(skip).toBeLessThan(layout.indexOf('<Sidebar'));
    expect(skip).toBeLessThan(layout.indexOf('<Navbar'));
    expect(layout).toContain("t('মূল বিষয়বস্তুতে যান', 'Skip to content')");
  });
  it('lands on a main region that can take focus', () => {
    expect(layout).toMatch(/<main id="content" tabIndex=\{-1\}/);
  });
});
