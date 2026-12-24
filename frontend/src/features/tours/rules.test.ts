import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RULE, rulesBody, STANDARD_RULES, tourRules } from './rules';

const models = readFileSync(fileURLToPath(new URL('../../../../backend/app/tours/models.py', import.meta.url)), 'utf8');
const bn = (b: string) => b;

describe('tour rules (#155)', () => {
  it('knows exactly the standard rules of the server, each translated', () => {
    const server = [...(models.match(/RULES = \(([^)]*)\)/)?.[1] ?? '').matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
    expect([...STANDARD_RULES].sort()).toEqual(server.sort());
    for (const code of STANDARD_RULES) expect(RULE[code][0]).toMatch(/[\u0980-\u09FF]/);
  });

  it('sends only what the creator chose, never a fixed pair', () => {
    expect(rulesBody([], '')).toEqual({ rules: [], custom_rules: [] });
    expect(rulesBody(['QUIET_HOURS'], '')).toEqual({ rules: ['QUIET_HOURS'], custom_rules: [] });
  });

  it('turns the own-rules box into one rule per non-empty line, within the server limits', () => {
    expect(rulesBody([], ' Be on time \n\n Share fuel costs ').custom_rules).toEqual(['Be on time', 'Share fuel costs']);
    expect(rulesBody([], Array.from({ length: 25 }, (_, i) => `rule ${i}`).join('\n')).custom_rules).toHaveLength(20);
    expect(rulesBody([], 'x'.repeat(200)).custom_rules[0]).toHaveLength(120);
  });

  it('shows standard and own rules as sentences', () => {
    expect(tourRules({ rules: ['NO_SMOKING'], custom_rules: ['Be on time'] }, bn)).toEqual(['ধূমপান নিষেধ', 'Be on time']);
  });

  it('a draft opened for editing and saved unchanged keeps its rules', () => {
    // The draft editor fills the boxes from `rules` and the text area with `custom_rules`, one per line.
    const draft = { rules: ['QUIET_HOURS', 'NO_SMOKING'], custom_rules: ['Be at the bus counter by 6 am', 'No loud music'] };
    expect(rulesBody(draft.rules, draft.custom_rules.join('\n'))).toEqual({ rules: ['NO_SMOKING', 'QUIET_HOURS'], custom_rules: draft.custom_rules });
  });
});
