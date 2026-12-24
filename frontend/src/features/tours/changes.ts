/**
 * Key-detail changes and tour labels in words (FE-14). The server records a key change as before and after values
 * per field (backend app/tours/service.py `KEY_FIELDS`, spec 7.6) and labels confirmed tours "Upcoming" and
 * "Starts in N days" (`display_labels`).
 */
import { formatCalendarDate, formatDateTime, formatNumber } from '../../utils/format';
import { label, POLICY, type Pair } from './text';

type T = (bn: string, en: string) => string;
type Language = 'bn' | 'en';

export const KEY_FIELD: Record<string, Pair> = {
  start_date: ['শুরুর তারিখ', 'Start date'],
  end_date: ['শেষের তারিখ', 'End date'],
  destinations: ['গন্তব্য', 'Destinations'],
  min_members: ['ন্যূনতম সদস্য', 'Minimum group size'],
  max_members: ['সর্বোচ্চ সদস্য', 'Maximum group size'],
  policy: ['কারা যেতে পারবেন', 'Who can join'],
  recruit_deadline: ['যোগ দেওয়ার শেষ সময়', 'Join deadline'],
};

export interface TourChange { kind: string; key_change: boolean; before: Record<string, unknown>; after: Record<string, unknown>; at: string }

/** One recorded value in words; destinations are ids, named from `places` (unknown ids read as "a destination"). */
export function changeValue(field: string, value: unknown, t: T, language: Language, places: Record<string, Pair> = {}): string {
  if (value === null || value === undefined || value === '' || value === 'None') return t('নেই', 'none');
  if (field === 'destinations' && Array.isArray(value)) {
    return value.map((id) => { const pair = places[String(id)]; return pair ? t(pair[0], pair[1]) : t('একটি গন্তব্য', 'a destination'); }).join(', ') || t('নেই', 'none');
  }
  const text = String(value);
  if (field === 'start_date' || field === 'end_date') return formatCalendarDate(text, language);
  if (field === 'recruit_deadline') return formatDateTime(text, language) || text;
  if (field === 'policy') return label(POLICY, text, t);
  if ((field === 'min_members' || field === 'max_members') && /^\d+$/.test(text)) return formatNumber(Number(text), language);
  return text;
}

/** The key changes as lines, newest first, one per field: "Start date: 21 Jan 2027 → 24 Jan 2027". */
export function keyChangeLines(changes: TourChange[], t: T, language: Language, places: Record<string, Pair> = {}): { at: string; field: string; text: string }[] {
  return changes
    .filter((change) => change.key_change)
    .sort((a, b) => b.at.localeCompare(a.at))
    .flatMap((change) => Object.keys(change.after).map((field) => ({
      at: change.at,
      field,
      text: `${label(KEY_FIELD, field, t)}: ${changeValue(field, change.before[field], t, language, places)} → ${changeValue(field, change.after[field], t, language, places)}`,
    })));
}

/** A tour label as words; AT_RISK has its own notice, so it is left out here. */
export function tourLabel(code: string, t: T, language: Language): string | null {
  if (code === 'UPCOMING') return t('শীঘ্রই', 'Coming up');
  if (code === 'SUSPENDED') return t('স্থগিত', 'Suspended');
  const days = /^STARTS_IN_(\d+)$/.exec(code);
  if (days) {
    const n = Number(days[1]);
    if (n === 0) return t('আজ শুরু', 'Starts today');
    return t(`${formatNumber(n, language)} দিন পর শুরু`, n === 1 ? 'Starts tomorrow' : `Starts in ${n} days`);
  }
  return null;
}
