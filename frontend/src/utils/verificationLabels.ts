import type { VerificationEvidenceKind } from '../types';

export type Bilingual = [string, string];

export const DOC_TYPE_LABEL: Record<string, Bilingual> = {
  NID: ['জাতীয় পরিচয়পত্র (এনআইডি)', 'National ID'],
  BIRTH_CERTIFICATE: ['জন্ম নিবন্ধন সনদ', 'Birth certificate'],
  PASSPORT: ['পাসপোর্ট', 'Passport'],
  DRIVING_LICENCE: ['ড্রাইভিং লাইসেন্স', 'Driving licence'],
};

export const GENDER_LABEL: Record<string, Bilingual> = {
  FEMALE: ['নারী', 'Female'],
  MALE: ['পুরুষ', 'Male'],
  THIRD: ['তৃতীয় লিঙ্গ', 'Third gender'],
};

/** Who the emergency contact is (#203). The English word is what is saved; anything else was typed under "Other". */
export const RELATIONSHIP_LABEL: Record<string, Bilingual> = {
  Mother: ['মা', 'Mother'],
  Father: ['বাবা', 'Father'],
  Sibling: ['ভাই বা বোন', 'Sibling'],
  Spouse: ['স্বামী বা স্ত্রী', 'Spouse'],
  Friend: ['বন্ধু', 'Friend'],
};

export const OCCUPATION_LABEL: Record<string, Bilingual> = {
  STUDENT: ['শিক্ষার্থী', 'Student'],
  EMPLOYED: ['চাকরিজীবী', 'Employed'],
  SELF_EMPLOYED: ['স্বনির্ভর', 'Self-employed'],
  NOT_WORKING: ['বর্তমানে কর্মরত নন', 'Not working'],
  OTHER: ['অন্যান্য', 'Other'],
};

export const EVIDENCE_LABEL: Record<VerificationEvidenceKind, Bilingual> = {
  DOC_FRONT: ['পরিচয়পত্রের সামনের ছবি', 'Document front photo'],
  DOC_BACK: ['পরিচয়পত্রের পেছনের ছবি', 'Document back photo'],
  STUDENT_CARD: ['শিক্ষার্থী পরিচয়পত্রের ছবি', 'Student ID card photo'],
  SELFIE: ['লাইভ সেলফি', 'Live selfie'],
};

/** Looks up a localized label for an API enum code, falling back to the raw code if unknown. */
export function labelOf(
  map: Record<string, Bilingual>,
  key: string | null | undefined,
  t: (bn: string, en: string) => string,
): string {
  if (!key) return '';
  const entry = map[key];
  return entry ? t(...entry) : key;
}
