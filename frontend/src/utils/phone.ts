/** Phone numbers by country (#200, #203). The rules match the server's (backend app/verification/service.py). */

export interface PhoneCountry { code: string; dial: string; flag: string; bn: string; en: string }

export const COUNTRIES: readonly PhoneCountry[] = [
  { code: 'BD', dial: '+880', flag: '🇧🇩', bn: 'বাংলাদেশ', en: 'Bangladesh' },
  { code: 'IN', dial: '+91', flag: '🇮🇳', bn: 'ভারত', en: 'India' },
  { code: 'SA', dial: '+966', flag: '🇸🇦', bn: 'সৌদি আরব', en: 'Saudi Arabia' },
  { code: 'AE', dial: '+971', flag: '🇦🇪', bn: 'সংযুক্ত আরব আমিরাত', en: 'United Arab Emirates' },
  { code: 'QA', dial: '+974', flag: '🇶🇦', bn: 'কাতার', en: 'Qatar' },
  { code: 'KW', dial: '+965', flag: '🇰🇼', bn: 'কুয়েত', en: 'Kuwait' },
  { code: 'OM', dial: '+968', flag: '🇴🇲', bn: 'ওমান', en: 'Oman' },
  { code: 'MY', dial: '+60', flag: '🇲🇾', bn: 'মালয়েশিয়া', en: 'Malaysia' },
  { code: 'SG', dial: '+65', flag: '🇸🇬', bn: 'সিঙ্গাপুর', en: 'Singapore' },
  { code: 'GB', dial: '+44', flag: '🇬🇧', bn: 'যুক্তরাজ্য', en: 'United Kingdom' },
  { code: 'US', dial: '+1', flag: '🇺🇸', bn: 'যুক্তরাষ্ট্র / কানাডা', en: 'United States / Canada' },
  { code: 'IT', dial: '+39', flag: '🇮🇹', bn: 'ইতালি', en: 'Italy' },
  { code: 'AU', dial: '+61', flag: '🇦🇺', bn: 'অস্ট্রেলিয়া', en: 'Australia' },
  { code: 'OTHER', dial: '+', flag: '🌐', bn: 'অন্য দেশ', en: 'Another country' },
];
const countryOf = (code: string): PhoneCountry => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];

export interface PhoneValue { country: string; local: string }
export const EMPTY_PHONE: PhoneValue = { country: 'BD', local: '' };

/** Bangla digits count as digits; spaces, dashes and everything else go. */
const digitsOf = (raw: string) => raw.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6)).replace(/\D/g, '');

/** What stays in the box as someone types or pastes: a Bangladeshi mobile stops at 11 digits (10 without the 0). */
export function cleanLocal(country: string, raw: string): string {
  let digits = digitsOf(raw);
  if (country === 'BD') {
    if (digits.startsWith('880')) digits = digits.slice(3); // pasted with the country code
    return digits.slice(0, digits.startsWith('0') ? 11 : 10);
  }
  return digits.slice(0, 15 - digitsOf(countryOf(country).dial).length); // E.164 allows 15 digits in all
}

export type PhoneProblem = 'PREFIX' | 'SHORT';

/** What is wrong with the number so far; null when it can be sent. An empty box is only SHORT. */
export function phoneProblem({ country, local }: PhoneValue): PhoneProblem | null {
  if (country === 'BD') {
    if (!/^0?(1([3-9]\d*)?)?$/.test(local)) return 'PREFIX';
    return /^(01[3-9]\d{8}|1[3-9]\d{8})$/.test(local) ? null : 'SHORT';
  }
  return local.length >= 4 && digitsOf(joinPhone({ country, local })).length >= 7 ? null : 'SHORT';
}

/** The number as the server takes it. */
export function joinPhone({ country, local }: PhoneValue): string {
  if (country === 'BD') return local.startsWith('0') || !local ? local : `0${local}`;
  // A leading 0 is dialled only inside the country (Italy keeps it).
  return `${countryOf(country).dial}${country === 'IT' || country === 'OTHER' ? local : local.replace(/^0+/, '')}`;
}

/** A saved number back into its country and the part after the code. */
export function splitPhone(saved: string): PhoneValue {
  const digits = digitsOf(saved);
  if (/^(880|0)?1[3-9]\d{8}$/.test(digits)) return { country: 'BD', local: cleanLocal('BD', `0${digits.replace(/^(880|0)/, '')}`) };
  if (saved.trim().startsWith('+')) {
    const known = COUNTRIES.filter((c) => c.code !== 'BD' && c.code !== 'OTHER' && digits.startsWith(digitsOf(c.dial))).sort((a, b) => b.dial.length - a.dial.length)[0];
    if (known) return { country: known.code, local: digits.slice(digitsOf(known.dial).length) };
  }
  return { country: 'OTHER', local: digits };
}

/** "0:45" until a new code may be asked for. */
export const countdown = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
