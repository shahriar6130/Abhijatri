/**
 * #135, #148, #153: white text on the theme's green or red fails contrast in the dark theme
 * (2.65:1 on #6faf4f, 2.87:1 on #ff6467). A class string that puts white on bg-primary,
 * bg-forest-primary, bg-destructive or bg-error-alert must also say what happens in the dark
 * theme: a dark text colour (dark:text-...), a darker red (dark:bg-...), or use
 * text-primary-foreground instead of text-white.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const FILL = /(?:^|\s)bg-(?:primary|forest-primary|destructive|error-alert)(?:\s|$)/;

export function unsafeWhiteText(source: string): string[] {
  const out: string[] = [];
  const strings = [/"([^"\n]*)"/g, /'([^'\n]*)'/g, /`([^`]*)`/g].flatMap((re) => [...source.matchAll(re)].map((m) => m[1]));
  for (const classes of strings) {
    if (!/(?:^|\s)text-white(?:\s|$)/.test(classes) || !FILL.test(classes)) continue;
    if (/(?:^|\s)dark:(?:text-|bg-)/.test(classes)) continue;
    out.push(classes.trim());
  }
  return out;
}

describe('white text on green or red has a dark-theme fix', () => {
  it('finds the faults this test was written for', () => {
    expect(unsafeWhiteText(`<span className="rounded-full bg-primary px-2 text-xs text-white">`)).toHaveLength(1);
    expect(unsafeWhiteText(`'rounded-lg bg-destructive text-white px-4'`)).toHaveLength(1);
    expect(unsafeWhiteText(`'bg-forest-primary text-white dark:bg-neon-lime dark:text-dark-bg-base'`)).toHaveLength(0);
    expect(unsafeWhiteText(`"bg-error-alert dark:bg-[oklch(0.577_0.245_27.325)] text-white"`)).toHaveLength(0);
    expect(unsafeWhiteText(`'bg-primary text-primary-foreground'`)).toHaveLength(0);
  });

  it('no source file has white text on green or red without a dark-theme fix', () => {
    const found = sources(root).flatMap((file) => unsafeWhiteText(readFileSync(file, 'utf8')).map((c) => `${file.slice(root.length)}: ${c}`));
    expect(found).toEqual([]);
  });
});
