/**
 * #177: green text on the light theme's grey surfaces. --primary (#3f7a2b) is 4.13:1 on --surface-strong and
 * 4.48:1 on --muted, below the 4.5:1 AA minimum, so links and the guest tag use --primary-hover in the light theme.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { linkClass } from '../components/auth/AccountUi';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const css = read('../global.css');
const lightStart = css.search(/^:root \{/m);
const light = css.slice(lightStart, css.slice(lightStart).search(/^\.dark \{/m) + lightStart);
const token = (name: string) => {
  const value = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(light)?.[1];
  if (!value) throw new Error(`no light token --${name}`);
  return value;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

describe('green text contrast in the light theme (#177)', () => {
  it('the primary green fails on the grey surfaces, which is why it is not used for text there', () => {
    expect(contrast(token('primary'), token('surface-strong'))).toBeLessThan(4.5);
  });

  it('the darker green passes on white, --muted and --surface-strong', () => {
    for (const surface of ['#ffffff', token('muted'), token('surface-strong')]) expect(contrast(token('primary-hover'), surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('links and the guest tag use the darker green in the light theme', () => {
    expect(linkClass).toMatch(/(?:^|\s)text-forest-container(?:\s|$)/);
    expect(linkClass).not.toMatch(/(?:^|\s)text-primary(?:\s|$)/);
    expect(read('../pages/GuestEntryPage.tsx')).toContain('text-sm font-semibold text-forest-container dark:text-neon-lime');
    expect(css).toContain('--color-forest-container: var(--primary-hover);');
  });
});
