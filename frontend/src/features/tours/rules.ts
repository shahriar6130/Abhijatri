/** Tour rules (#155): the creator chooses them, a member reads and accepts them before asking to join. */

/** The standard rules the server knows (backend/app/tours/models.py RULES). */
export const STANDARD_RULES = ['NO_SMOKING', 'NO_ALCOHOL', 'QUIET_HOURS'] as const;

export const RULE: Record<string, readonly [string, string]> = {
  NO_SMOKING: ['ধূমপান নিষেধ', 'No smoking'],
  NO_ALCOHOL: ['মদ্যপান নিষেধ', 'No alcohol'],
  QUIET_HOURS: ['রাতে নির্দিষ্ট সময়ে শব্দ না করা', 'Quiet hours at night'],
};

/** The server keeps up to 20 own rules of 120 characters each (service.py custom_rules). */
export const MAX_CUSTOM_RULES = 20;

/** The create body: the chosen standard rules and the creator's own rules, one per non-empty line. */
export function rulesBody(chosen: readonly string[], customText: string): { rules: string[]; custom_rules: string[] } {
  const rules = STANDARD_RULES.filter((code) => chosen.includes(code));
  const custom_rules = customText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_CUSTOM_RULES)
    .map((line) => line.slice(0, 120));
  return { rules, custom_rules };
}

/** Every rule of a tour as a sentence in the reader's language. */
export function tourRules(tour: { rules: string[]; custom_rules: string[] }, t: (bn: string, en: string) => string): string[] {
  const standard = (tour.rules ?? []).map((code) => {
    const pair = RULE[code];
    return pair ? t(pair[0], pair[1]) : code.toLowerCase().replace(/_/g, ' ');
  });
  return [...standard, ...(tour.custom_rules ?? [])];
}
