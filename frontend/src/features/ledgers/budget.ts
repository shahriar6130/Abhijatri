/**
 * A typed budget range (CS-05), checked the way the server checks it (backend app/ledgers/plan.py `apply_plan`,
 * MANUAL source): both amounts, each a valid amount, the maximum not below the minimum, and dates for a daily
 * budget. Used before creating a ledger so a refused budget never goes missing (#183).
 */
import { moneyProblem, parseMoney } from './money';

export type BudgetBasis = 'PER_PERSON_PER_DAY' | 'PER_PERSON_PER_TRIP' | 'GROUP_PER_TRIP';
export interface ManualPlan { source: 'MANUAL'; basis: BudgetBasis; min: string; max: string }
export type BudgetCheck = { plan: ManualPlan | null } | { field: 'min' | 'max' | 'basis'; code: string };

/** The plan to send, null when both boxes are empty (no budget), or the first field that is wrong. */
export function checkBudget(min: string, max: string, basis: BudgetBasis, hasDates: boolean): BudgetCheck {
  const low = min.trim();
  const high = max.trim();
  if (!low && !high) return { plan: null };
  if (!low) return { field: 'min', code: 'REQUIRED' };
  if (!high) return { field: 'max', code: 'REQUIRED' };
  const lowProblem = moneyProblem(low);
  if (lowProblem) return { field: 'min', code: lowProblem };
  const highProblem = moneyProblem(high);
  if (highProblem) return { field: 'max', code: highProblem };
  if (parseMoney(high) < parseMoney(low)) return { field: 'max', code: 'BELOW_MINIMUM' };
  if (basis === 'PER_PERSON_PER_DAY' && !hasDates) return { field: 'basis', code: 'DATES_REQUIRED' };
  return { plan: { source: 'MANUAL', basis, min: low, max: high } };
}
