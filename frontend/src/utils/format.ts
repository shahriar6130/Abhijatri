import type { Language } from '../types';

/** Calendar rules and displayed dates follow Asia/Dhaka (Platform Foundation 11.2). */
export const DISPLAY_TIME_ZONE = import.meta.env.VITE_DEFAULT_TIMEZONE || 'Asia/Dhaka';

const locale = (language: Language) => (language === 'bn' ? 'bn-BD' : 'en-GB');

/** Pick the field for the current language, falling back to the other language. */
export function pick(language: Language, bn: string | null | undefined, en: string | null | undefined): string {
  return (language === 'bn' ? bn || en : en || bn) ?? '';
}

/**
 * The language of what `pick` shows, only when it is not the page language (the fallback): put it on
 * the element as `lang` so screen readers and `:lang()` rules treat it as that language (UI-Architecture
 * L5; M1-27). `undefined` when the text is in the page language, so no attribute is added.
 */
export function pickLang(language: Language, bn: string | null | undefined, en: string | null | undefined): Language | undefined {
  const shown: Language = language === 'bn' ? (bn ? 'bn' : en ? 'en' : 'bn') : en ? 'en' : bn ? 'bn' : 'en';
  return shown === language ? undefined : shown;
}

export function formatNumber(value: number, language: Language, fractionDigits = 0): string {
  return new Intl.NumberFormat(locale(language), {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/** A calendar date from the API (`YYYY-MM-DD`) shown without time-zone drift. */
export function formatCalendarDate(isoDate: string, language: Language): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  return new Intl.DateTimeFormat(locale(language), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

/** A UTC timestamp shown in the display time zone. */
export function formatTimestamp(isoTimestamp: string, language: Language): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale(language), {
    dateStyle: 'medium',
    timeZone: DISPLAY_TIME_ZONE,
  }).format(date);
}

/** A UTC timestamp with its time of day, in the display time zone ("9 Nov 2026, 20:41"). */
export function formatDateTime(isoTimestamp: string, language: Language): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23', // 24-hour in both languages, no Latin "PM" in Bangla
    timeZone: DISPLAY_TIME_ZONE,
  }).format(date);
}

/** How long ago, in words ("2 hours ago"); older than a week reads as its date. */
export function formatRelative(isoTimestamp: string, language: Language, now: Date = new Date()): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 1) return language === 'bn' ? 'এইমাত্র' : 'just now';
  const words = new Intl.RelativeTimeFormat(locale(language), { numeric: 'always' });
  if (minutes < 60) return words.format(-minutes, 'minute');
  if (minutes < 24 * 60) return words.format(-Math.floor(minutes / 60), 'hour');
  const days = Math.floor(minutes / (24 * 60));
  return days <= 7 ? words.format(-days, 'day') : formatTimestamp(isoTimestamp, language);
}

/** Today in the display time zone as `YYYY-MM-DD` (the guest footprint counts one visit per day). */
export function currentDisplayDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Current month in the display time zone as `YYYY-MM` (the latest allowed visit month). */
export function currentDisplayMonth(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  return `${year}-${month}`;
}

/** Digits in a fixed-form string ("1:05") in the page language's numerals (M1-26). */
export function localDigits(text: string, language: Language): string {
  return language === 'bn' ? text.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]) : text;
}
