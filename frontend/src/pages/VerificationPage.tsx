import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Camera, Check, FileUp, Lock, ShieldCheck } from 'lucide-react';
import {
  EVIDENCE_MAX_BYTES,
  EVIDENCE_TYPES,
  clearVerificationPhone,
  getMyVerification,
  getVerificationDistricts,
  getVerificationInstitutions,
  issueLivenessChallenge,
  requestVerification,
  respondToVerification,
  saveVerificationStep,
  sendStudentEmailCode,
  sendVerificationPhoneCode,
  submitVerification,
  uploadEvidence,
  verifyStudentEmailCode,
  verifyVerificationPhoneCode,
  withdrawVerification,
} from '../api/account';
import { ApiError, NETWORK_ERROR } from '../api/client';
import { Notice, accountErrorMessage, linkClass, primaryButtonClass } from '../components/auth/AccountUi';
import { AccountNeedsConnection, LoadingState } from '../components/common/StatusViews';
import { buttonVariants } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { InstitutionPicker } from '../components/common/InstitutionPicker';
import { PhoneField } from '../components/common/PhoneField';
import { SignInLink } from '../components/common/SignInLink';
import { TURNSTILE_SITE_KEY, TurnstileWidget } from '../components/reviews/TurnstileWidget';
import { useLanguage } from '../context/LanguageContext';
import { useSession } from '../context/SessionContext';
import type { VerificationCaseView, VerificationEvidenceKind, VerificationMine, VerificationStep } from '../types';
import { formatCalendarDate, formatDateTime, formatTimestamp, localDigits } from '../utils/format';
import { EMPTY_PHONE, countdown, joinPhone, phoneProblem, splitPhone } from '../utils/phone';
import { DOC_TYPE_LABEL, EVIDENCE_LABEL, GENDER_LABEL, OCCUPATION_LABEL, RELATIONSHIP_LABEL, labelOf } from '../utils/verificationLabels';

const STEPS: { key: VerificationStep | 'review'; bn: string; en: string }[] = [
  { key: 'eligibility', bn: 'যোগ্যতা ও সম্মতি', en: 'Eligibility & consent' },
  { key: 'personal', bn: 'ব্যক্তিগত তথ্য', en: 'Personal details' },
  { key: 'phone', bn: 'ফোন যাচাই', en: 'Verify phone' },
  { key: 'document', bn: 'পরিচয়পত্র', en: 'Identity document' },
  { key: 'student', bn: 'শিক্ষার্থী পরিচয়', en: 'Student status' },
  { key: 'selfie', bn: 'লাইভ সেলফি', en: 'Live selfie' },
  { key: 'emergency', bn: 'জরুরি যোগাযোগ', en: 'Emergency contact' },
  { key: 'review', bn: 'পর্যালোচনা ও জমা', en: 'Review & submit' },
];
const OPEN = new Set(['draft', 'needs_clarification']);
const PENDING = new Set(['submitted', 'in_review', 'escalated']);
const STATE_LABEL: Record<string, [string, string]> = {
  submitted: ['জমা হয়েছে, পর্যালোচনার অপেক্ষায়', 'Submitted, waiting for a reviewer'],
  in_review: ['একজন মডারেটর পর্যালোচনা করছেন', 'A moderator is reviewing it'],
  escalated: ['অতিরিক্ত যাচাইয়ের জন্য সিনিয়র পর্যালোচকের কাছে', 'With a senior reviewer for an extra check'],
  approved: ['অনুমোদিত', 'Approved'],
  rejected: ['প্রত্যাখ্যাত', 'Not approved'],
  withdrawn: ['প্রত্যাহার করা হয়েছে', 'Withdrawn'],
  expired: ['মেয়াদ শেষ', 'Expired'],
  needs_clarification: ['আপনার উত্তর প্রয়োজন', 'Your answer is needed'],
  draft: ['খসড়া', 'Draft'],
};
const field = 'w-full min-h-11 rounded-xl border border-surface-muted/40 bg-white/70 dark:bg-dark-surface-2 px-3 py-2.5 text-sm';

const LabeledField: React.FC<{ id: string; label: string; children: React.ReactNode }> = ({ id, label, children }) => (
  <div className="flex flex-col gap-1.5">
    <label htmlFor={id} className="text-xs font-bold text-on-surface-variant dark:text-on-dark-muted">
      {label}
    </label>
    {children}
  </div>
);

function CameraCapture({ disabled, onCapture, label }: { disabled: boolean; onCapture: (blob: Blob) => void; label: string }) {
  const { t } = useLanguage();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => stream.current?.getTracks().forEach((track) => track.stop()), []);
  // The <video> element only exists once `active` is true, so the stream is attached after it mounts.
  useEffect(() => {
    if (active && video.current && stream.current && video.current.srcObject !== stream.current) {
      video.current.srcObject = stream.current;
      void video.current.play().catch(() => undefined);
    }
  }, [active]);
  const start = async () => {
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      setActive(true);
    } catch {
      setError(
        t(
          'ক্যামেরার অনুমতি প্রয়োজন। ব্রাউজারের সাইট সেটিংস থেকে ক্যামেরার অনুমতি দিন।',
          'Camera permission is required. Allow Camera access in your browser site settings.',
        ),
      );
    }
  };
  const snap = () => {
    const source = video.current;
    if (!source?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = source.videoWidth;
    canvas.height = source.videoHeight;
    canvas.getContext('2d')?.drawImage(source, 0, 0);
    canvas.toBlob((blob) => { if (blob) onCapture(blob); }, 'image/jpeg', 0.9);
  };
  return (
    <div className="flex flex-col gap-2">
      {active ? <video ref={video} autoPlay playsInline muted className="w-full max-h-80 rounded-2xl bg-black object-contain" /> : null}
      {!active ? (
        <button type="button" disabled={disabled} onClick={() => void start()} className={`${primaryButtonClass} px-5 self-start`}>
          <Camera size={16} aria-hidden="true" />
          {label}
        </button>
      ) : (
        <button type="button" disabled={disabled} onClick={snap} className={`${primaryButtonClass} px-5 self-start`}>
          <Camera size={16} aria-hidden="true" />
          {t('এখনই ছবি তুলুন', 'Capture now')}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-error-alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Field problems the server reports, in plain words (sign-up form 13.2: errors under each field). */
const FIELD_PROBLEMS: Record<string, [string, string]> = {
  UNDER_18: ['আবেদনের জন্য বয়স কমপক্ষে ১৮ বছর হতে হবে।', 'You must be 18 or over to apply.'],
  TOO_OLD: ['জন্মতারিখটি আবার দেখুন।', 'Check the date of birth.'],
  INVALID_FORMAT: ['ফরম্যাটটি সঠিক নয়।', 'This is not in the right format.'],
  INVALID_VALUE: ['একটি সঠিক মান বেছে নিন।', 'Choose a valid value.'],
  REQUIRED: ['এই তথ্যটি দরকার।', 'This is required.'],
  EXPIRED: ['নথির মেয়াদ শেষ।', 'The document has expired.'],
  SAME_AS_OWN: ['জরুরি যোগাযোগের নম্বর আপনার নিজের নম্বর হতে পারবে না।', 'The emergency number cannot be your own number.'],
  NOT_ACADEMIC: ['শিক্ষাপ্রতিষ্ঠানের ইমেইল দিন (.ac.bd বা .edu.bd)।', 'Use an academic email (.ac.bd or .edu.bd).'],
  OUT_OF_RANGE: ['মানটি অনুমোদিত সীমার বাইরে।', 'The value is outside the allowed range.'],
};
/** The last code sent, kept for this tab only, so that reloading the page while waiting for the SMS keeps the box for it.
 *  Only the masked number is kept. `to` is null once the code is used or the number changed: the wait goes on. */
interface SentCode { to: string | null; again: number; until: number }
const codeKey = (caseId: string) => `abhijatri:phone-code:${caseId}`;
function rememberCode(caseId: string, sent: SentCode | null) {
  try {
    if (sent) window.sessionStorage.setItem(codeKey(caseId), JSON.stringify(sent));
    else window.sessionStorage.removeItem(codeKey(caseId));
  } catch { /* storage is off: the box is only lost on a reload */ }
}
function rememberedCode(caseId: string): SentCode | null {
  try {
    const sent = JSON.parse(window.sessionStorage.getItem(codeKey(caseId)) ?? 'null') as SentCode | null;
    return sent && sent.until > Date.now() ? sent : null;
  } catch { return null; }
}

const FIELD_NAMES: Record<string, [string, string]> = {
  legal_name_en: ['ইংরেজিতে নাম', 'Legal name'], legal_name_bn: ['বাংলায় নাম', 'Bangla name'], date_of_birth: ['জন্মতারিখ', 'Date of birth'],
  home_district: ['জেলা', 'Home district'], phone: ['ফোন নম্বর', 'Phone number'], doc_number: ['নথির নম্বর', 'Document number'],
  doc_expiry: ['মেয়াদ', 'Expiry date'], emergency_phone: ['জরুরি নম্বর', 'Emergency phone'], emergency_name: ['যোগাযোগের ব্যক্তির নাম', 'Contact name'], emergency_relationship: ['সম্পর্ক', 'Relationship'], study_end: ['পড়াশোনা শেষের মাস', 'End of study'],
};

/** The server already explains verification errors in the reader's language; show that, plus field problems. */
/** Institutions whose English or Bangla name holds every typed word, in any order ("Dhaka University" finds
 *  "University of Dhaka"). The chosen one always stays in the list so the select never loses its value. */
export { matchInstitutions } from '../components/common/InstitutionPicker';

/** #201: what the student step still needs before "Save and continue", in the order the form asks for it. */
export function studentStillNeeds(student: { institution_id: string; institution_other: string; study_end: string }, notListed: boolean, hasCard: boolean): [string, string][] {
  const needs: [string, string][] = [];
  if (!student.institution_id && !notListed) needs.push(['শিক্ষাপ্রতিষ্ঠান বেছে নিন', 'choose your institution']);
  if (!student.institution_id && notListed && student.institution_other.trim().length < 3) needs.push(['প্রতিষ্ঠানের নাম লিখুন', 'type your institution name']);
  if (!/^\d{4}-\d{2}$/.test(student.study_end)) needs.push(['পড়াশোনা শেষের মাস ও বছর', 'the month and year your studies end']);
  if (!hasCard) needs.push(['শিক্ষার্থী পরিচয়পত্রের ছবি', 'a photo of your student ID card']);
  return needs;
}

function verificationErrorMessage(error: unknown, t: (bn: string, en: string) => string): string {
  if (!(error instanceof ApiError) || [NETWORK_ERROR, 'RATE_LIMITED', 'SERVICE_UNAVAILABLE'].includes(error.code)) return accountErrorMessage(error, t);
  const fields = error.fieldErrors
    .map((item) => {
      const problem = FIELD_PROBLEMS[item.code];
      const name = FIELD_NAMES[item.field];
      return problem ? `${name ? `${t(...name)}: ` : ''}${t(...problem)}` : null;
    })
    .filter(Boolean);
  return fields.length ? fields.join(' ') : error.message || accountErrorMessage(error, t);
}

function FilePicker({ kind, busy, done, onFile }: { kind: VerificationEvidenceKind; busy: boolean; done: boolean; onFile: (kind: VerificationEvidenceKind, file: File) => void }) {
  const { t } = useLanguage();
  return (
    <label className="flex items-center gap-2 min-h-11 rounded-xl border border-dashed border-forest-primary/50 px-4 py-3 cursor-pointer focus-within:ring-2 focus-within:ring-ring">
      {done ? <Check size={18} className="text-forest-primary" aria-hidden="true" /> : <FileUp size={18} aria-hidden="true" />}
      <span className="text-sm font-bold">
        {t(...EVIDENCE_LABEL[kind])}
        {done && (
          <>
            {' '}
            <span aria-hidden="true">✓</span>
            <span className="sr-only"> ({t('আপলোড সম্পন্ন', 'uploaded')})</span>
          </>
        )}
      </span>
      <input className="sr-only" type="file" accept={EVIDENCE_TYPES.join(',')} disabled={busy} onChange={(event) => {
        const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(kind, file);
      }} />
    </label>
  );
}

/** #206: "Keep application" comes first, so it has the focus when the dialog opens; Escape and the backdrop keep it too. */
function WithdrawDialog({ onKeep, onWithdraw }: { onKeep: () => void; onWithdraw: () => void }) {
  const { t } = useLanguage();
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onKeep(); }}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t('আবেদন প্রত্যাহার করবেন?', 'Withdraw your application?')}</DialogTitle>
          <DialogDescription>{t('আবার প্রথম ধাপ থেকে শুরু করতে হবে।', 'You will have to start again from the first step.')}</DialogDescription>
        </DialogHeader>
        {/* Not DialogFooter: on a phone it puts the last button on top, and Withdraw must not lead. */}
        <div className="flex flex-col sm:flex-row sm:justify-end gap-2">
          <button type="button" className={`${primaryButtonClass} px-5`} onClick={onKeep}>{t('আবেদন রাখুন', 'Keep application')}</button>
          {/* The dark theme's lighter red gives white text 2.9:1; keep the light theme's red, as Leave tour does. */}
          <button type="button" className="rounded-xl bg-error-alert dark:bg-[oklch(0.577_0.245_27.325)] text-white px-5 min-h-11 font-bold" onClick={onWithdraw}>{t('প্রত্যাহার করুন', 'Withdraw')}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What the identity document step still lacks once `adding` is uploaded (verification/service.py `step_status`). */
export function documentStillNeeds(current: VerificationCaseView, adding?: VerificationEvidenceKind): [string, string][] {
  const has = (kind: VerificationEvidenceKind) => kind === adding || Boolean(current.evidence[kind]);
  const needs: [string, string][] = [];
  if (!current.document) needs.push(['পরিচয়পত্রের তথ্য সংরক্ষণ', 'saving the document details']);
  if (!has('DOC_FRONT')) needs.push(['সামনের দিকের ছবি', 'the front photo']);
  const type = current.document?.doc_type;
  if ((type === 'NID' || type === 'DRIVING_LICENCE') && !has('DOC_BACK')) needs.push(['পেছনের দিকের ছবি', 'the back photo']);
  if ((type === 'PASSPORT' || type === 'DRIVING_LICENCE') && !current.document?.expiry) needs.push(['মেয়াদ শেষের তারিখ', 'the expiry date']);
  return needs;
}

type DocKind = 'DOC_FRONT' | 'DOC_BACK';
export const NEEDS_BACK = (docType: string) => docType === 'NID' || docType === 'DRIVING_LICENCE';
export const NEEDS_EXPIRY = (docType: string) => docType === 'PASSPORT' || docType === 'DRIVING_LICENCE';

/**
 * #207: what the document form still needs before its one "Save and continue". The server takes photos only after the
 * document type is saved, and needs the full number on every save (verification/service.py `save_document`), so the
 * number is asked again only when something about the document changes. A new type drops the photos already sent.
 */
export function documentFormNeeds(form: { doc_type: string; doc_number: string; doc_expiry: string }, saved: VerificationCaseView['document'], sent: Partial<Record<DocKind, unknown>>, held: Partial<Record<DocKind, unknown>>): [string, string][] {
  const typeChanged = Boolean(saved && saved.doc_type !== form.doc_type);
  const detailsChanged = !saved || typeChanged || (NEEDS_EXPIRY(form.doc_type) && (saved.expiry ?? '') !== form.doc_expiry);
  const needs: [string, string][] = [];
  if (detailsChanged && !form.doc_number.trim()) needs.push(['পরিচয়পত্রের পুরো নম্বর', 'the full document number']);
  if (NEEDS_EXPIRY(form.doc_type) && !form.doc_expiry) needs.push(['মেয়াদ শেষের তারিখ', 'the expiry date']);
  const has = (kind: DocKind) => Boolean(held[kind] || (!typeChanged && sent[kind]));
  if (!has('DOC_FRONT')) needs.push(['সামনের দিকের ছবি', 'the front photo']);
  if (NEEDS_BACK(form.doc_type) && !has('DOC_BACK')) needs.push(['পেছনের দিকের ছবি', 'the back photo']);
  return needs;
}

/** #207: one side of the document: tips, a preview of the photo picked in this visit, Replace and Remove; camera on phones. */
function DocPhoto({ kind, file, sentAt, busy, onPick, onRemove }: { kind: DocKind; file?: File; sentAt?: string; busy: boolean; onPick: (file: File) => void; onRemove: () => void }) {
  const { t, language } = useLanguage();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return undefined; }
    const next = URL.createObjectURL(file); setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  const name = t(...EVIDENCE_LABEL[kind]);
  const picker = (camera: boolean, label: string) => (
    <label className={`${buttonVariants({ variant: 'outline' })} min-h-11 cursor-pointer focus-within:ring-2 focus-within:ring-ring ${camera ? 'sm:hidden' : ''}`}>
      {camera ? <Camera size={16} aria-hidden="true" /> : <FileUp size={16} aria-hidden="true" />}{label}
      <input className="sr-only" type="file" accept={EVIDENCE_TYPES.join(',')} {...(camera ? { capture: 'environment' as const } : {})} disabled={busy}
        aria-label={`${name}: ${label}`} onChange={(event) => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) onPick(picked); }} />
    </label>
  );
  const have = Boolean(file || sentAt);
  return (
    <div className="rounded-xl border border-dashed border-forest-primary/50 p-3 flex flex-col gap-2">
      <p className="text-sm font-bold">{name}</p>
      {url && <img src={url} alt={t(`${name}: বেছে নেওয়া ছবি`, `${name}: the photo you picked`)} className="max-h-48 w-auto self-start rounded-lg border border-border object-contain" />}
      {file && <p className="text-xs text-on-surface-variant">{t('“সংরক্ষণ করে এগিয়ে যান” চাপলে পাঠানো হবে।', 'Sent when you press “Save and continue”.')}</p>}
      {!file && sentAt && <p className="text-sm flex items-center gap-1"><Check size={16} className="text-forest-primary" aria-hidden="true" />{t(`পাঠানো হয়েছে, ${formatCalendarDate(sentAt.slice(0, 10), language)}`, `Sent on ${formatCalendarDate(sentAt.slice(0, 10), language)}`)}</p>}
      <div className="flex flex-wrap gap-2">
        {picker(true, have ? t('আবার ছবি তুলুন', 'Retake photo') : t('ছবি তুলুন', 'Take photo'))}
        {picker(false, have ? t('অন্য ছবি দিন', 'Replace') : t('ফাইল বেছে নিন', 'Choose file'))}
        {file && <button type="button" className={`${linkClass} min-h-11`} onClick={onRemove}>{t('সরান', 'Remove')}</button>}
      </div>
    </div>
  );
}

export const VerificationPage: React.FC = () => {
  const { language, t } = useLanguage();
  const { session, status, refresh, isVerifiedMember } = useSession();
  // M1-08: the latest translate function without making the first load depend on it, so switching
  // language does not fetch again and jump back to the first unfinished step.
  const tRef = useRef(t);
  tRef.current = t;
  const [data, setData] = useState<VerificationMine | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  // #204: `at` is the step a message came from; the application screen shows it on that step only.
  const [notice, setNotice] = useState<{ tone: 'error' | 'success' | 'info'; text: string; at?: number } | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  // #204: picking another step clears the last message, so a step never shows another step's result.
  const goToStep = (index: number) => { setStep(index); setNotice(null); };
  const [districts, setDistricts] = useState<string[]>([]);
  const [institutions, setInstitutions] = useState<{ id: string; name_en: string; name_bn: string | null }[]>([]);
  const [notListed, setNotListed] = useState(false);
  const [showSteps, setShowSteps] = useState(false); // #205: the full step list on a phone
  const [personal, setPersonal] = useState({ legal_name_en: '', legal_name_bn: '', date_of_birth: '', gender: 'FEMALE', home_district: '', current_area: '', occupation: 'EMPLOYED' });
  const [phone, setPhone] = useState(EMPTY_PHONE);
  const [changingNumber, setChangingNumber] = useState(false);
  // Where the last code went and when another may be asked for (#200).
  const [codeSent, showCodeSent] = useState<SentCode | null>(null);
  const caseId = data?.case?.id;
  const setCodeSent = (sent: SentCode | null) => { showCodeSent(sent); if (caseId) rememberCode(caseId, sent); };
  const codeDone = () => setCodeSent(codeSent && { to: null, again: codeSent.again, until: codeSent.again });
  useEffect(() => showCodeSent(caseId ? rememberedCode(caseId) : null), [caseId]);
  const [now, setNow] = useState(() => Date.now());
  const [phoneCode, setPhoneCode] = useState('');
  const [doc, setDoc] = useState({ doc_type: 'NID', doc_number: '', doc_expiry: '' });
  const [docPhotos, setDocPhotos] = useState<Partial<Record<DocKind, File>>>({}); // #207: picked, not sent yet
  const [student, setStudent] = useState({ institution_id: '', institution_other: '', study_end: '', email: '', code: '' });
  const [emergency, setEmergency] = useState({ name: '', relation: '', otherRelation: '', phone: EMPTY_PHONE });
  const [emergencySkipped, setEmergencySkipped] = useState(false);
  const [declaration, setDeclaration] = useState(false);
  // Submitting an application needs a Turnstile token when the server has Turnstile on (M1-03). A token
  // is single-use: every attempt gets a fresh challenge.
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [challengeKey, setChallengeKey] = useState(0);
  const [ages, setAges] = useState(false);
  const [consents, setConsents] = useState(false);

  // `jump`: move to the first unfinished step (on opening the page and after a step is completed).
  // A save that does not finish its step (a code sent, document details before the photos) stays put.
  // M1-05: fill the form from what the server already saved, once per case, so reopening a draft or a
  // case that needs clarification shows the saved answers. Only once: later reloads (after each save)
  // must not overwrite what is being typed. The full document and phone numbers are never sent back
  // (only the last four digits), so those two stay empty.
  const hydratedCase = useRef<string | null>(null);
  const emergencyHandled = useRef(false);
  const hydrate = useCallback((mine: VerificationMine) => {
    const saved = mine.case;
    if (!saved || hydratedCase.current === saved.id) return;
    hydratedCase.current = saved.id;
    const p = saved.personal;
    setPersonal((current) => ({
      legal_name_en: p.legal_name_en ?? current.legal_name_en,
      legal_name_bn: p.legal_name_bn ?? current.legal_name_bn,
      date_of_birth: p.date_of_birth ?? current.date_of_birth,
      gender: p.gender ?? current.gender,
      home_district: p.home_district ?? current.home_district,
      current_area: p.current_area ?? current.current_area,
      occupation: p.occupation ?? current.occupation,
    }));
    if (saved.document) {
      const document = saved.document;
      setDoc((current) => ({ ...current, doc_type: document.doc_type, doc_expiry: document.expiry ?? '' }));
    }
    if (saved.student) {
      const studentSaved = saved.student;
      setStudent((current) => ({
        ...current,
        institution_id: studentSaved.institution_id ?? '',
        institution_other: studentSaved.institution_id ? '' : (studentSaved.institution_name ?? ''),
        study_end: studentSaved.study_end ?? '',
      }));
      setNotListed(!studentSaved.institution_id && Boolean(studentSaved.institution_name));
    }
    if (mine.emergency_contact) {
      const contact = mine.emergency_contact;
      const listed = contact.relationship in RELATIONSHIP_LABEL;
      setEmergency({ name: contact.name, relation: listed ? contact.relationship : 'OTHER', otherRelation: listed ? '' : contact.relationship, phone: splitPhone(contact.phone) });
    }
    if (saved.steps.eligibility) {
      setAges(true);
      setConsents(true);
    }
  }, []);

  // M1-08: when the server reports the member as verified but the session does not know it yet (an
  // approval seen by the polling below), refresh the session so the badge and Tours unlock at once.
  const sessionVerified = useRef(isVerifiedMember);
  sessionVerified.current = isVerifiedMember;
  const load = useCallback(async (jump = true) => {
    const mine = await getMyVerification();
    setData(mine);
    hydrate(mine);
    if (mine.verified_member && !sessionVerified.current) void refresh();
    if (jump && mine.case && OPEN.has(mine.case.state)) {
      const incomplete = STEPS.findIndex((item) => item.key !== 'review' && mine.case?.required_steps.includes(item.key) && !mine.case.steps[item.key]);
      // M1-07: the optional emergency contact is offered before Review in a draft, unless a contact is
      // already saved or it was saved or skipped on this visit (a skip leaves no record on the server).
      const offerEmergency = mine.case.state === 'draft' && !mine.emergency_contact && !emergencyHandled.current;
      const emergencyIndex = STEPS.findIndex((item) => item.key === 'emergency');
      const reviewIndex = STEPS.findIndex((item) => item.key === 'review');
      setStep(incomplete >= 0 ? incomplete : offerEmergency ? emergencyIndex : reviewIndex);
    }
  }, [hydrate, refresh]);
  useEffect(() => {
    if (session.kind !== 'member') return;
    void Promise.all([load(), getVerificationDistricts(), getVerificationInstitutions()])
      .then(([, districtData, institutionData]) => {
        setDistricts(districtData.divisions.flatMap((item) => item.districts));
        setInstitutions(institutionData.items);
      })
      .catch((error) => setNotice({ tone: 'error', text: accountErrorMessage(error, tRef.current) }));
  }, [session.kind, load]);

  const waiting = codeSent ? Math.max(0, Math.ceil((codeSent.again - now) / 1000)) : 0;
  useEffect(() => {
    if (!codeSent || codeSent.again <= Date.now()) return undefined;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= codeSent.again) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [codeSent]);

  const pending = Boolean(data?.case && PENDING.has(data.case.state));
  useEffect(() => {
    if (!pending) return undefined;
    const again = () => { void load(false).catch(() => undefined); };
    const timer = window.setInterval(again, 30_000);
    window.addEventListener('focus', again);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', again); };
  }, [pending, load]);

  const run = async <R,>(work: () => Promise<R>, success: string | ((result: R) => string), advance = false) => {
    const at = step;
    setBusy(true); setNotice(null);
    try {
      const result = await work(); await load(advance); // load() itself moves to the next unfinished step
      setNotice({ tone: 'success', text: typeof success === 'function' ? success(result) : success, at });
    } catch (error) {
      setNotice({ tone: 'error', text: verificationErrorMessage(error, t), at });
    } finally { setBusy(false); }
  };
  const current = data?.case;
  const upload = (kind: VerificationEvidenceKind, file: File | Blob, advance = false) => {
    if (!current) return;
    if (file.size > EVIDENCE_MAX_BYTES || !EVIDENCE_TYPES.includes(file.type || 'image/jpeg')) {
      setNotice({ tone: 'error', text: t('শুধু JPG/PNG, সর্বোচ্চ ৮ MB।', 'Use a JPG/PNG image up to 8 MB.'), at: step }); return;
    }
    // #199: the back photo moves on only when the whole document step is done, as the server counts it
    // (verification/service.py `step_status`); otherwise the member stays and is told what is still missing.
    const missing = kind === 'DOC_BACK' ? documentStillNeeds(current, kind) : [];
    const received = t('ছবি নিরাপদে গ্রহণ করা হয়েছে।', 'Image securely received.');
    void run(() => uploadEvidence(current.id, kind, file), missing.length ? `${received} ${t('এখনো দরকার: ', 'Still needed: ')}${missing.map((pair) => t(...pair)).join(', ')}${t('।', '.')}` : received, advance && !missing.length);
  };

  // #206: withdrawing ends the application, so it is a quiet text button away from the step's own actions and asks first.
  const withdrawControl = current && <div className="border-t border-surface-muted/30 pt-4">
    <button type="button" disabled={busy} className={`${linkClass} text-sm min-h-11 px-0`} onClick={() => setWithdrawing(true)}>{t('আবেদন প্রত্যাহার…', 'Withdraw application…')}</button>
    {withdrawing && <WithdrawDialog onKeep={() => setWithdrawing(false)} onWithdraw={() => { setWithdrawing(false); void run(() => withdrawVerification(current.id), t('আবেদন প্রত্যাহার করা হয়েছে। প্রস্তুত হলে আবার শুরু করতে পারবেন।', 'Application withdrawn. You can start again whenever you are ready.')); }} />}
  </div>;

  if (status === 'loading') return <LoadingState />;
  if (status === 'unreachable') return <AccountNeedsConnection onRetry={() => void refresh()} />;
  if (session.kind !== 'member') return <div className="max-w-xl mx-auto p-8"><Notice tone="info">{t('আবেদনের জন্য আগে সাইন ইন করুন।', 'Sign in before applying.')} <SignInLink className={linkClass}>{t('সাইন ইন', 'Sign in')}</SignInLink></Notice></div>;

  if (data?.verified_member && (!current || !OPEN.has(current.state))) return (
    <div className="max-w-2xl flex flex-col gap-5 pb-12">
      <div className="tonal-card p-6 flex gap-3"><BadgeCheck size={30} className="text-forest-primary" aria-hidden="true" /><div><h1 className="text-2xl font-bold">{t('আপনি যাচাইকৃত সদস্য', 'You are a Verified Member')}</h1><p>{t('ট্যুর ও ট্যুরমেটস এখন আপনার জন্য খোলা।', 'Tours and TourMates are now available to you.')}</p></div></div>
      {/* M1-04: a Verified Member whose status is due for renewal can start it here; this screen used to
          return before the renewal button could ever show. */}
      {data.verification?.state === 'renewal_due' && <>
        <Notice tone="info">
          {t('আপনার যাচাইকৃত সদস্যপদ নবায়নের সময় হয়েছে', 'Your Verified Member status is due for renewal')}
          {data.verification.renewal_due_at ? ` (${formatTimestamp(data.verification.renewal_due_at, language)})` : ''}
          {t('। পরিচয়পত্র ও সেলফি আবার দিন।', '. Provide your ID document and a selfie again.')}
        </Notice>
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        {data.cooldown_until && <Notice tone="info">{t('পুনরায় আবেদনের সময়: ', 'You can apply again after: ')}{formatDateTime(data.cooldown_until, language)}</Notice>}
        <button type="button" disabled={busy || !data.email_verified || Boolean(data.cooldown_until || data.banned_until)} onClick={() => void run(() => requestVerification('renewal'), t('নবায়নের আবেদন শুরু হয়েছে।', 'Renewal started.'))} className={`${primaryButtonClass} px-6 self-start`}>
          {t('নবায়ন শুরু করুন', 'Start renewal')}
        </button>
      </>}
      <Link to="/tours" className={`${primaryButtonClass} px-6 self-start`}>{t('আমার ট্যুর খুলুন', 'Open my tours')}</Link>
    </div>
  );

  if (current && PENDING.has(current.state)) return (
    <div className="max-w-2xl flex flex-col gap-5 pb-12">
      <ShieldCheck size={36} className="text-forest-primary" aria-hidden="true" />
      <h1 className="text-3xl font-bold">{t('আবেদন পর্যালোচনায় আছে', 'Your application is being reviewed')}</h1>
      <Notice tone="info">{t(...(STATE_LABEL[current.state] ?? [current.state, current.state]))}{current.submitted_at ? ` · ${t('জমা', 'submitted')} ${formatDateTime(current.submitted_at, language)}` : ''}</Notice>
      <p>{t('সাধারণত ৪৮ ঘণ্টার মধ্যে সিদ্ধান্ত হয়। সিদ্ধান্ত হলে আপনি নোটিফিকেশন ও ইমেইল পাবেন; এই পাতাও নিজে থেকে হালনাগাদ হয়।', 'A decision usually comes within 48 hours. You will get a notification and an email, and this page updates by itself.')}</p>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      <div className="flex gap-4 items-center">
        <button type="button" disabled={busy} className={`${primaryButtonClass} px-5`} onClick={() => void run(() => Promise.resolve(), t('হালনাগাদ হয়েছে।', 'Status refreshed.'))}>{t('অবস্থা দেখুন', 'Check status')}</button>
      </div>
      {withdrawControl}
    </div>
  );

  if (!current || !OPEN.has(current.state)) return (
    <div className="max-w-2xl flex flex-col gap-5 pb-12">
      <ShieldCheck size={36} className="text-forest-primary" aria-hidden="true" />
      <h1 className="text-3xl font-bold">{t('যাচাইকৃত সদস্য হোন', 'Become a Verified Member')}</h1>
      <p>{t('যাচাইকৃত সদস্যরা ট্যুর তৈরি ও যোগ দিতে পারেন, আর তাদের রিভিউ কমিউনিটি রেটিংয়ে গণনা হয়। একজন মডারেটর সাধারণত ৪৮ ঘণ্টার মধ্যে আবেদন দেখেন।', 'Verified Members can create and join tours, and their reviews count towards the Community Rating. A moderator usually reviews applications within 48 hours.')}</p>
      <div className="tonal-card p-4 text-sm">
        <p className="font-bold mb-1">{t('যা লাগবে', 'You will need')}</p>
        <ul className="list-disc pl-5">
          <li>{t('জাতীয় পরিচয়পত্র, পাসপোর্ট বা ড্রাইভিং লাইসেন্স', 'Your national ID card, passport or driving licence')}</li>
          <li>{t('আপনার মোবাইল ফোন (এসএমএস কোডের জন্য)', 'Your mobile phone (for a text-message code)')}</li>
          <li>{t('প্রায় ৫ মিনিট, আর সেলফির জন্য ভালো আলো', 'About 5 minutes, and good light for a selfie')}</li>
        </ul>
      </div>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {!data?.email_verified && <Notice tone="error">{t('প্রথমে আপনার ইমেইল যাচাই করুন।', 'Verify your email first.')}</Notice>}
      {data?.cooldown_until && <Notice tone="info">{t('পুনরায় আবেদনের সময়: ', 'You can apply again after: ')}{formatDateTime(data.cooldown_until, language)}</Notice>}
      {data?.banned_until && <Notice tone="error">{t('আপনার যাচাইকরণ আবেদন সীমাবদ্ধ।', 'Your verification applications are restricted.')}</Notice>}
      {current && <Notice tone="info">{t('সর্বশেষ অবস্থা: ', 'Latest status: ')}{t(...(STATE_LABEL[current.state] ?? [current.state, current.state]))}{current.decision_reason ? ` — ${t(current.decision_reason.bn, current.decision_reason.en)}` : ''}</Notice>}
      {current?.state === 'rejected' && <Link to="/account/appeals" className={linkClass}>{t('সিদ্ধান্তের বিরুদ্ধে আপিল করুন', 'Appeal this decision')}</Link>}
      <button type="button" disabled={busy || !data?.email_verified || Boolean(data?.cooldown_until || data?.banned_until)} onClick={() => void run(() => requestVerification(data?.verification?.state === 'renewal_due' ? 'renewal' : 'initial'), t('খসড়া শুরু হয়েছে।', 'Application started.'))} className={`${primaryButtonClass} px-6 self-start`}>{current?.state === 'withdrawn' ? t('আবার শুরু করুন', 'Start again') : t('আবেদন শুরু করুন', 'Start application')}</button>
    </div>
  );

  // M1-06: only the steps this case may save, as the server allows them (verification/service.py
  // _editable): a draft its required steps plus the optional emergency contact; a case that needs
  // clarification only the steps the moderator asked about. Then the review. "Continue" moves to the
  // next of these, never into a step the server would refuse (TRANSITION_NOT_ALLOWED).
  const usableKeys: (VerificationStep | 'review')[] =
    current.state === 'needs_clarification' && current.clarification_steps.length > 0
      ? [...current.clarification_steps, 'review']
      : [...current.required_steps, ...(current.required_steps.includes('emergency') ? [] : (['emergency'] as const)), 'review'];
  // #203: a first application needs an emergency contact; a renewal or student update may still skip it.
  const emergencyRequired = current.required_steps.includes('emergency');
  const relationship = (emergency.relation === 'OTHER' ? emergency.otherRelation : emergency.relation).trim();
  const contactBlank = !emergency.name.trim() && !relationship && !emergency.phone.local;
  const contactReady = emergency.name.trim().length >= 2 && relationship.length >= 2 && phoneProblem(emergency.phone) === null;
  const sendCode = () => run(async () => {
    const sent = await sendVerificationPhoneCode(current.id, joinPhone(phone)).catch((error: unknown) => {
      // Asked too soon (say, from another tab): count down the wait the server gives. The hourly and daily limits are only said.
      const wait = error instanceof ApiError ? error.retryAfterSeconds ?? 0 : 0;
      if (wait > 0 && wait <= 120) {
        const again = Date.now() + wait * 1000;
        setNow(Date.now());
        setCodeSent({ to: codeSent?.to ?? null, again, until: Math.max(again, codeSent?.until ?? 0) });
      }
      throw error;
    });
    setPhoneCode('');
    setNow(Date.now());
    setCodeSent(sent.verified ? null : { to: sent.sent_to, again: Date.now() + (sent.resend_after ?? 60) * 1000, until: Date.now() + sent.expires_in * 1000 });
    return sent;
  }, (sent) => (sent.verified ? t('ফোন যাচাই হয়েছে।', 'Phone verified.') : t(`${sent.sent_to} নম্বরে কোড পাঠানো হয়েছে।`, `Code sent to ${sent.sent_to}.`)), true);
  const visibleSteps = STEPS.filter((item) => usableKeys.includes(item.key));
  // #199: in a draft every step after the first unfinished required one is locked. A clarification opens only the steps
  // the moderator asked about (server rule), so nothing is locked there.
  const firstOpen = current.state === 'draft' ? visibleSteps.find((item) => item.key !== 'review' && current.required_steps.includes(item.key) && !current.steps[item.key]) : undefined;
  const lockedBy = (key: VerificationStep | 'review') => (firstOpen && visibleSteps.findIndex((item) => item.key === key) > visibleSteps.findIndex((item) => item.key === firstOpen.key) ? firstOpen : null);
  // A step outside the list (a stale index) falls back to the first usable one.
  const active = visibleSteps.some((item) => item.key === STEPS[step]?.key) ? STEPS[step]?.key : visibleSteps[0]?.key;
  // #202: the review's rows and what still stops Submit, in both languages.
  const reviewRows = visibleSteps.flatMap((item) => (item.key === 'review' ? [] : [item.key as VerificationStep])).map((name) => {
    const finished = Boolean(current.steps[name] || (name === 'emergency' && emergencySkipped && !emergencyRequired));
    const docNeeds = name === 'document' ? documentStillNeeds(current) : [];
    const missing = name === 'document' ? (docNeeds.length ? `${t('এখনো দরকার: ', 'Still needed: ')}${docNeeds.map((pair) => t(...pair)).join(', ')}` : t('এই ধাপটি আবার দেখুন।', 'Check this step again.'))
      : name === 'eligibility' ? t('বয়স ও সম্মতি নিশ্চিত করুন।', 'Confirm your age and consent.')
      : name === 'personal' ? t('কিছু ব্যক্তিগত তথ্য বাকি।', 'Some personal details are missing.')
      : name === 'phone' ? t('ফোন নম্বর এখনো যাচাই হয়নি।', 'Your phone number is not verified yet.')
      : name === 'student' ? t('প্রতিষ্ঠান, পড়া শেষের মাস ও শিক্ষার্থী পরিচয়পত্রের ছবি দরকার।', 'Your institution, study end month and student ID photo are needed.')
      : name === 'selfie' ? t('লাইভ সেলফি এখনো তোলা হয়নি।', 'The live selfie is not taken yet.')
      : name === 'emergency' ? (emergencyRequired ? t('একটি জরুরি যোগাযোগ যোগ করুন।', 'Add an emergency contact.') : t('ঐচ্ছিক।', 'Optional.'))
      : '';
    return { name, meta: STEPS.find((item) => item.key === name), index: STEPS.findIndex((item) => item.key === name), finished, missing };
  });
  const needsTurnstile = current.state !== 'needs_clarification' && Boolean(TURNSTILE_SITE_KEY) && !turnstileToken;
  const needed: { key: string; text: string; go?: () => void }[] = [
    ...reviewRows.filter((row) => !row.finished && current.required_steps.includes(row.name)).map((row) => ({ key: row.name, text: t(`"${row.meta?.bn ?? row.name}" শেষ করুন`, `Finish "${row.meta?.en ?? row.name}"`), go: () => goToStep(row.index) })),
    ...(declaration ? [] : [{ key: 'declaration', text: t('ঘোষণায় টিক দিন', 'Tick the declaration') }]),
    ...(needsTurnstile ? [{ key: 'turnstile', text: t('নিরাপত্তা যাচাই (Cloudflare) শেষ করুন', 'Complete the security check (Cloudflare)') }] : []),
  ];
  return (
    <div className="max-w-3xl flex flex-col gap-5 pb-12">
      <div><h1 className="text-2xl font-bold">{t('যাচাইকৃত সদস্য আবেদন', 'Verified Member application')}</h1><p className="text-sm text-on-surface-variant">{t('খসড়া স্বয়ংক্রিয়ভাবে সংরক্ষিত হয়। পরিচয়পত্র শুধু অনুমোদিত পর্যালোচক দেখবেন।', 'Your draft is saved after every step. Identity images are visible only to authorised reviewers.')}</p></div>
      {(() => {
        // #205: where you are as "Step N of M" with a real progress bar; numbered steps wrap instead of scrolling
        // sideways, and on a phone the full list folds away behind "All steps".
        const total = visibleSteps.length;
        const position = visibleSteps.findIndex((item) => item.key === active) + 1;
        const isDone = (key: VerificationStep | 'review') => key !== 'review' && Boolean(current.steps[key] || (key === 'emergency' && emergencySkipped));
        const doneCount = visibleSteps.filter((item) => isDone(item.key)).length;
        const here = visibleSteps[position - 1];
        const n = (value: number) => localDigits(String(value), language);
        const stepOf = (at: number) => t(`ধাপ ${n(at)} (মোট ${n(total)})`, `Step ${at} of ${total}`);
        return <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-bold">{stepOf(position)}{here ? ` · ${t(here.bn, here.en)}` : ''}</p>
            <p className="text-xs text-on-surface-variant">{t(`${n(total)}টির মধ্যে ${n(doneCount)}টি সম্পন্ন`, `${doneCount} of ${total} done`)}</p>
          </div>
          <div className="h-2 rounded-full bg-surface-container overflow-hidden" aria-hidden="true"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(doneCount / total) * 100}%` }} /></div>
          <button type="button" className={`${linkClass} sm:hidden self-start min-h-11`} aria-expanded={showSteps} aria-controls="verify-steps" onClick={() => setShowSteps((open) => !open)}>{showSteps ? t('ধাপগুলো লুকান', 'Hide all steps') : t('সব ধাপ দেখুন', 'Show all steps')}</button>
          <ol id="verify-steps" className={`${showSteps ? 'flex' : 'hidden'} sm:flex flex-wrap gap-2`} aria-label={t('আবেদনের ধাপসমূহ', 'Application progress')}>
            {visibleSteps.map((item, at) => {
              const index = STEPS.findIndex((candidate) => candidate.key === item.key);
              const done = isDone(item.key);
              const blocker = lockedBy(item.key);
              const name = t(item.bn, item.en);
              const number = <span aria-hidden="true" className="inline-flex items-center justify-center size-5 rounded-full bg-black/10 dark:bg-white/15 text-[0.7rem]">{done ? '✓' : n(at + 1)}</span>;
              const before = <span className="sr-only">{stepOf(at + 1)}, </span>;
              const pill = 'rounded-full ps-1.5 pe-3 min-h-11 py-2 text-xs font-bold inline-flex items-center gap-1.5';
              // #199: a later step can't be opened before the first unfinished one; it says which one to finish.
              if (blocker) return <li key={item.key}><button type="button" aria-disabled="true" title={t(`আগে "${blocker.bn}" শেষ করুন`, `Finish "${blocker.en}" first`)} onClick={() => undefined} className={`${pill} bg-surface-container text-on-surface-variant cursor-not-allowed`}>{before}{number}{name}<Lock size={12} aria-hidden="true" /><span className="sr-only">{t(` (বন্ধ: আগে "${blocker.bn}" শেষ করুন)`, ` (locked: finish "${blocker.en}" first)`)}</span></button></li>;
              return <li key={item.key}><button type="button" aria-current={item.key === active ? 'step' : undefined} onClick={() => { goToStep(index); setShowSteps(false); }} className={`${pill} ${item.key === active ? 'bg-primary text-primary-foreground' : 'bg-surface-container'}`}>{before}{number}{name}{done && <span className="sr-only">{t(', সম্পন্ন', ', done')}</span>}</button></li>;
            })}
          </ol>
        </div>;
      })()}
      {notice && (notice.at === undefined || notice.at === step) && <Notice tone={notice.tone}>{notice.text}</Notice>}

      <section className="tonal-card p-5 sm:p-6 flex flex-col gap-4">
        {active === 'eligibility' && <>
          <h2 className="text-xl font-bold">{t('যোগ্যতা ও সম্মতি', 'Eligibility & consent')}</h2>
          <ul className="text-sm list-disc pl-5 flex flex-col gap-1">
            <li>{t('আমরা নেব: আইনি নাম, জন্মতারিখ, লিঙ্গ, জেলা, পেশা, যাচাই করা ফোন নম্বর, পরিচয়পত্রের ছবি ও একটি লাইভ সেলফি।', 'We collect: your legal name, date of birth, gender, district, occupation, a verified phone number, photos of your identity document and a live selfie.')}</li>
            <li>{t('শুধু অনুমোদিত মডারেটররা পর্যালোচনার সময় এগুলো দেখবেন; অন্য ব্যবহারকারীরা কখনো দেখবেন না।', 'Only authorised moderators see them, during the review. Other users never do.')}</li>
            <li>{t('পরিচয়পত্র ও সেলফির ছবি অনুমোদনের ২৪ ঘণ্টা পরে, বা প্রত্যাখ্যানের ৩০ দিন পরে (যাতে আপিল যাচাই করা যায়) মুছে ফেলা হয়।', 'Document and selfie images are deleted 24 hours after approval, or 30 days after a rejection (so an appeal can still be checked).')}</li>
            <li>{t('নথির নম্বরের শুধু শেষ ৪টি অঙ্ক রাখা হয়।', 'Only the last 4 digits of the document number are kept.')}</li>
          </ul>
          <label className="flex gap-3 items-start"><input type="checkbox" checked={ages} onChange={(e) => setAges(e.target.checked)} /><span>{t('আমার বয়স ১৮ বা তার বেশি।', 'I am 18 or older.')}</span></label>
          <label className="flex gap-3 items-start"><input type="checkbox" checked={consents} onChange={(e) => setConsents(e.target.checked)} /><span>{t('উপরের তথ্য দিয়ে পরিচয় যাচাইয়ে আমি সম্মতি দিচ্ছি।', 'I consent to the identity check described above.')}</span></label>
          <button disabled={busy || !ages || !consents} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void run(() => saveVerificationStep(current.id, 'eligibility', { age_confirmed: ages, consent: consents }), t('সম্মতি সংরক্ষিত।', 'Consent saved.'), true)}>{t('সংরক্ষণ ও পরবর্তী', 'Save and continue')}</button>
        </>}

        {active === 'personal' && <>
          <h2 className="text-xl font-bold">{t('ব্যক্তিগত তথ্য', 'Personal details')}</h2>
          <LabeledField id="ver-legal-name-en" label={t('ইংরেজিতে আইনি নাম', 'Legal name in English')}>
            <input id="ver-legal-name-en" className={field} placeholder={t('পরিচয়পত্রে যেমন আছে', 'As written on your ID')} value={personal.legal_name_en} onChange={(e) => setPersonal({ ...personal, legal_name_en: e.target.value })} />
          </LabeledField>
          <LabeledField id="ver-legal-name-bn" label={t('বাংলায় নাম (ঐচ্ছিক)', 'Bangla name (optional)')}>
            <input id="ver-legal-name-bn" className={field} placeholder={t('বাংলায় পূর্ণ নাম', 'Full name in Bangla')} value={personal.legal_name_bn} onChange={(e) => setPersonal({ ...personal, legal_name_bn: e.target.value })} />
          </LabeledField>
          <LabeledField id="ver-dob" label={t('জন্মতারিখ', 'Date of birth')}>
            <input id="ver-dob" className={field} type="date" value={personal.date_of_birth} onChange={(e) => setPersonal({ ...personal, date_of_birth: e.target.value })} />
          </LabeledField>
          <LabeledField id="ver-gender" label={t('লিঙ্গ', 'Gender')}>
            <select id="ver-gender" className={field} value={personal.gender} onChange={(e) => setPersonal({ ...personal, gender: e.target.value })}>
              {(['FEMALE', 'MALE', 'THIRD'] as const).map((code) => (
                <option key={code} value={code}>{labelOf(GENDER_LABEL, code, t)}</option>
              ))}
            </select>
          </LabeledField>
          <LabeledField id="ver-district" label={t('নিজ জেলা', 'Home district')}>
            <select id="ver-district" className={field} value={personal.home_district} onChange={(e) => setPersonal({ ...personal, home_district: e.target.value })}>
              <option value="">{t('জেলা নির্বাচন করুন', 'Choose home district')}</option>
              {districts.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </LabeledField>
          <LabeledField id="ver-current-area" label={t('বর্তমান এলাকা (ঐচ্ছিক)', 'Current area (optional)')}>
            <input id="ver-current-area" className={field} placeholder={t('যেমন: ধানমন্ডি, ঢাকা', 'e.g. Dhanmondi, Dhaka')} value={personal.current_area} onChange={(e) => setPersonal({ ...personal, current_area: e.target.value })} />
          </LabeledField>
          <LabeledField id="ver-occupation" label={t('পেশা', 'Occupation')}>
            <select id="ver-occupation" className={field} value={personal.occupation} onChange={(e) => setPersonal({ ...personal, occupation: e.target.value })}>
              {(['STUDENT', 'EMPLOYED', 'SELF_EMPLOYED', 'NOT_WORKING', 'OTHER'] as const).map((code) => (
                <option key={code} value={code}>{labelOf(OCCUPATION_LABEL, code, t)}</option>
              ))}
            </select>
          </LabeledField>
          <button disabled={busy} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void run(() => saveVerificationStep(current.id, 'personal', personal), t('ব্যক্তিগত তথ্য সংরক্ষিত।', 'Personal details saved.'), true)}>{t('সংরক্ষণ ও পরবর্তী', 'Save and continue')}</button>
        </>}

        {active === 'phone' && <>
          <h2 className="text-xl font-bold">{t('ফোন যাচাই', 'Verify phone')}</h2>
          {current.phone?.verified ? <>
            <Notice tone="success">•••• {current.phone.last4} {t('যাচাইকৃত', 'verified')}</Notice>
            {!changingNumber ? <button type="button" disabled={busy} className={`${linkClass} min-h-11 self-start`} onClick={() => setChangingNumber(true)}>{t('নম্বর বদলান', 'Change number')}</button>
              : <div role="group" aria-labelledby="ver-change-h" className="rounded-xl border border-border p-4 flex flex-col gap-3">
                <p id="ver-change-h" className="text-sm font-semibold">{t(`•••• ${current.phone.last4} নম্বরটি সরে যাবে, আর নতুন নম্বরটি আবার যাচাই করতে হবে।`, `•••• ${current.phone.last4} will be removed, and you'll verify the new number with a code.`)}</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" disabled={busy} className={`${primaryButtonClass} px-5`} onClick={() => void run(async () => { await clearVerificationPhone(current.id); setPhone(EMPTY_PHONE); setPhoneCode(''); codeDone(); setChangingNumber(false); }, t('আগের নম্বরটি সরানো হয়েছে। নতুন নম্বর দিন।', 'The old number was removed. Enter the new one.'))}>{t('হ্যাঁ, বদলান', 'Yes, change it')}</button>
                  <button type="button" disabled={busy} className="underline min-h-11 px-2" onClick={() => setChangingNumber(false)}>{t('এই নম্বরই রাখুন', 'Keep this number')}</button>
                </div>
              </div>}
          </> : <>
            <PhoneField id="ver-phone" label={t('মোবাইল নম্বর', 'Mobile number')} value={phone} onChange={setPhone} bangladeshOnly autoComplete="tel-national" />
            <button type="button" disabled={busy || waiting > 0 || phoneProblem(phone) !== null} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void sendCode()}>
              {waiting > 0 ? t(`আবার পাঠানো যাবে ${localDigits(countdown(waiting), 'bn')} পরে`, `Resend in ${countdown(waiting)}`) : codeSent?.to ? t('আবার কোড পাঠান', 'Send again') : t('কোড পাঠান', 'Send code')}
            </button>
            {codeSent?.to && <>
              <LabeledField id="ver-phone-code" label={t(`${codeSent.to} নম্বরে পাঠানো ৬ অঙ্কের কোড`, `6-digit code sent to ${codeSent.to}`)}>
                <input id="ver-phone-code" className={field} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder={t('৬ অঙ্কের কোড', '6-digit code')} value={phoneCode} onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, ''))} />
              </LabeledField>
              <button type="button" disabled={busy || phoneCode.length !== 6} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void run(async () => { await verifyVerificationPhoneCode(current.id, phoneCode); codeDone(); }, t('ফোন যাচাই হয়েছে।', 'Phone verified.'), true)}>{t('যাচাই করুন', 'Verify')}</button>
            </>}
          </>}
        </>}

        {active === 'document' && (() => {
          const saved = current.document;
          const typeChanged = Boolean(saved && saved.doc_type !== doc.doc_type);
          const needs = documentFormNeeds(doc, saved, current.evidence, docPhotos);
          const sent = (kind: DocKind) => (typeChanged ? undefined : current.evidence[kind]?.created_at);
          const pick = (kind: DocKind) => (file: File) => {
            if (file.size > EVIDENCE_MAX_BYTES || !EVIDENCE_TYPES.includes(file.type || 'image/jpeg')) {
              setNotice({ tone: 'error', text: t('শুধু JPG/PNG, সর্বোচ্চ ৮ MB।', 'Use a JPG/PNG image up to 8 MB.'), at: step }); return;
            }
            setDocPhotos((held) => ({ ...held, [kind]: file }));
          };
          const saveAll = async () => {
            const detailsChanged = !saved || typeChanged || (NEEDS_EXPIRY(doc.doc_type) && (saved.expiry ?? '') !== doc.doc_expiry) || Boolean(doc.doc_number.trim());
            if (detailsChanged) {
              await saveVerificationStep(current.id, 'document', { ...doc, doc_expiry: NEEDS_EXPIRY(doc.doc_type) ? doc.doc_expiry || null : null });
              setDoc((form) => ({ ...form, doc_number: '' })); // the server keeps only the last 4 digits; show those
            }
            for (const kind of ['DOC_FRONT', 'DOC_BACK'] as const) {
              const file = docPhotos[kind];
              if (!file || (kind === 'DOC_BACK' && !NEEDS_BACK(doc.doc_type))) continue;
              await uploadEvidence(current.id, kind, file);
              setDocPhotos((held) => { const rest = { ...held }; delete rest[kind]; return rest; });
            }
          };
          return <>
            <h2 className="text-xl font-bold">{t('পরিচয়পত্র', 'Identity document')}</h2>
            <LabeledField id="ver-doc-type" label={t('পরিচয়পত্রের ধরন', 'Document type')}>
              <select id="ver-doc-type" className={field} value={doc.doc_type} onChange={(e) => setDoc({ ...doc, doc_type: e.target.value })}>
                {(['NID', 'PASSPORT', 'DRIVING_LICENCE'] as const).map((code) => (
                  <option key={code} value={code}>{labelOf(DOC_TYPE_LABEL, code, t)}</option>
                ))}
              </select>
            </LabeledField>
            {typeChanged && (current.evidence.DOC_FRONT || current.evidence.DOC_BACK) && <Notice tone="info">{t('ধরন বদলালে আগে পাঠানো পরিচয়পত্রের ছবিগুলো বাদ যাবে; নতুন ছবি দিন।', 'Changing the type removes the document photos already sent; add new ones.')}</Notice>}
            <LabeledField id="ver-doc-number" label={saved && !typeChanged ? t(`পরিচয়পত্রের নম্বর (সংরক্ষিত: •••• ${saved.last4})`, `Document number (saved: •••• ${saved.last4})`) : t('পরিচয়পত্রের নম্বর', 'Document number')}>
              <input id="ver-doc-number" className={field} autoComplete="off" placeholder={saved && !typeChanged ? t('বদলাতে চাইলে পুরো নম্বর লিখুন', 'Enter the full number only to change it') : t('নম্বর লিখুন', 'Enter document number')} value={doc.doc_number} onChange={(e) => setDoc({ ...doc, doc_number: e.target.value })} />
            </LabeledField>
            {NEEDS_EXPIRY(doc.doc_type) && (
              <LabeledField id="ver-doc-expiry" label={t('মেয়াদ উত্তীর্ণের তারিখ', 'Expiry date')}>
                <input id="ver-doc-expiry" className={field} type="date" value={doc.doc_expiry} onChange={(e) => setDoc({ ...doc, doc_expiry: e.target.value })} />
              </LabeledField>
            )}
            <div className="rounded-xl bg-surface-container p-3 text-sm">
              <p className="font-bold">{t('ভালো ছবির জন্য', 'For a photo we can read')}</p>
              <ul className="list-disc ps-5">
                <li>{t('কার্ডটি সমতল জায়গায় রেখে আলোতে ছবি তুলুন।', 'Lay the card flat in good light.')}</li>
                <li>{t('চারটি কোণই ফ্রেমে থাকবে।', 'All four corners in the frame.')}</li>
                <li>{t('আলোর ঝলক নেই, লেখা পড়া যায়।', 'No glare, and the text is readable.')}</li>
              </ul>
            </div>
            <DocPhoto kind="DOC_FRONT" file={docPhotos.DOC_FRONT} sentAt={sent('DOC_FRONT')} busy={busy} onPick={pick('DOC_FRONT')} onRemove={() => setDocPhotos(({ DOC_FRONT: _drop, ...rest }) => rest)} />
            {NEEDS_BACK(doc.doc_type) && <DocPhoto kind="DOC_BACK" file={docPhotos.DOC_BACK} sentAt={sent('DOC_BACK')} busy={busy} onPick={pick('DOC_BACK')} onRemove={() => setDocPhotos(({ DOC_BACK: _drop, ...rest }) => rest)} />}
            {needs.length > 0 && <p id="doc-needs" className="text-sm text-on-surface-variant">{t('এখনো দরকার: ', 'Still needed: ')}{needs.map((pair) => t(...pair)).join(', ')}{t('।', '.')}</p>}
            <button type="button" disabled={busy || needs.length > 0} aria-describedby={needs.length ? 'doc-needs' : undefined} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void run(saveAll, t('পরিচয়পত্রের তথ্য ও ছবি সংরক্ষিত।', 'Document details and photos saved.'), true)}>{t('সংরক্ষণ করে এগিয়ে যান', 'Save and continue')}</button>
          </>;
        })()}

        {active === 'student' && (() => {
          const needs = studentStillNeeds(student, notListed, Boolean(current.evidence.STUDENT_CARD));
          const [year, month] = student.study_end.split('-');
          const thisYear = new Date().getFullYear();
          const setEnd = (nextYear: string, nextMonth: string) => setStudent({ ...student, study_end: `${nextYear}-${nextMonth}` });
          const emailVerified = Boolean(current.student?.email_verified);
          return <>
            <h2 className="text-xl font-bold">{t('শিক্ষার্থী পরিচয়', 'Student status')}</h2>
            {/* #201: say why the step is here. The server requires it for occupation STUDENT (service.required_steps). */}
            <p className="text-sm">{t('আপনি পেশা হিসেবে "শিক্ষার্থী" বেছে নিয়েছেন, তাই বাংলাদেশের কোনো শিক্ষাপ্রতিষ্ঠানে পড়ার প্রমাণ দরকার। শিক্ষার্থী পরিচয়পত্রের ছবি দিন; শিক্ষাপ্রতিষ্ঠানের ইমেইল ঐচ্ছিক, তবে তাতে যাচাই দ্রুত হয়।', 'You chose Student as your occupation, so we need proof that you study at a Bangladeshi institution. Upload your student ID card; an academic email is optional but speeds up the review.')}</p>
            <LabeledField id="ver-institution" label={t('শিক্ষাপ্রতিষ্ঠান', 'Institution')}>
              <InstitutionPicker id="ver-institution" items={institutions} value={student.institution_id} notListed={notListed} onChange={(id, other) => { setNotListed(other); setStudent({ ...student, institution_id: id }); }} />
            </LabeledField>
            {notListed && !student.institution_id && (
              <LabeledField id="ver-institution-other" label={t('প্রতিষ্ঠানের নাম', 'Institution name')}>
                <input id="ver-institution-other" className={field} maxLength={120} placeholder={t('পূর্ণ নাম লিখুন', 'Enter the full name')} value={student.institution_other} onChange={(e) => setStudent({ ...student, institution_other: e.target.value })} />
              </LabeledField>
            )}
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-xs font-bold text-on-surface-variant dark:text-on-dark-muted mb-1.5">{t('পড়াশোনা কবে শেষ হবে', 'When your studies end')}</legend>
              <div className="grid grid-cols-2 gap-2">
                <select id="ver-study-end" aria-label={t('মাস', 'Month')} className={field} value={month ?? ''} onChange={(e) => setEnd(year ?? '', e.target.value)}>
                  <option value="">{t('মাস', 'Month')}</option>
                  {Array.from({ length: 12 }, (_, index) => <option key={index} value={String(index + 1).padStart(2, '0')}>{new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', { month: 'long' }).format(new Date(2000, index, 1))}</option>)}
                </select>
                <select aria-label={t('বছর', 'Year')} className={field} value={year ?? ''} onChange={(e) => setEnd(e.target.value, month ?? '')}>
                  <option value="">{t('বছর', 'Year')}</option>
                  {Array.from({ length: 7 }, (_, index) => String(thisYear + index)).map((value) => <option key={value} value={value}>{localDigits(value, language)}</option>)}
                </select>
              </div>
            </fieldset>
            <FilePicker kind="STUDENT_CARD" busy={busy} done={Boolean(current.evidence.STUDENT_CARD)} onFile={upload} />
            <details className="rounded-xl border border-border p-3 group">
              <summary className="cursor-pointer min-h-11 flex items-center font-bold text-sm">
                {t('শিক্ষাপ্রতিষ্ঠানের ইমেইলে যাচাই (ঐচ্ছিক)', 'Verify with academic email (optional)')}
                {emailVerified && <span className="ms-2 text-forest-primary">{t('✓ যাচাই হয়েছে', '✓ Verified')}</span>}
              </summary>
              <div className="flex flex-col gap-3 mt-3">
                <LabeledField id="ver-student-email" label={t('শিক্ষাপ্রতিষ্ঠানের ইমেইল', 'Academic email')}>
                  <input id="ver-student-email" className={field} type="email" placeholder="name@university.edu.bd" value={student.email} onChange={(e) => setStudent({ ...student, email: e.target.value })} />
                </LabeledField>
                <button type="button" disabled={busy || !student.email} className={`${buttonVariants({ variant: 'outline' })} min-h-11 self-start`} onClick={() => void run(() => sendStudentEmailCode(current.id, student.email), t('শিক্ষাপ্রতিষ্ঠানের ইমেইলে কোড পাঠানো হয়েছে।', 'Academic email code sent.'))}>{t('কোড পাঠান', 'Send code')}</button>
                <LabeledField id="ver-student-code" label={t('ইমেইলে পাওয়া কোড', 'Code from the email')}>
                  <input id="ver-student-code" className={field} inputMode="numeric" maxLength={6} placeholder={t('৬ অঙ্কের কোড', '6-digit code')} value={student.code} onChange={(e) => setStudent({ ...student, code: e.target.value.replace(/\D/g, '') })} />
                </LabeledField>
                <button type="button" disabled={busy || student.code.length !== 6} className={`${buttonVariants({ variant: 'outline' })} min-h-11 self-start`} onClick={() => void run(() => verifyStudentEmailCode(current.id, student.code), t('শিক্ষাপ্রতিষ্ঠানের ইমেইল যাচাই হয়েছে।', 'Academic email verified.'))}>{t('যাচাই করুন', 'Verify')}</button>
              </div>
            </details>
            {needs.length > 0 && <p id="student-needs" className="text-sm text-on-surface-variant">{t('এখনো দরকার: ', 'Still needed: ')}{needs.map((pair) => t(...pair)).join(t(', ', ', '))}{t('।', '.')}</p>}
            <button type="button" disabled={busy || needs.length > 0} aria-describedby={needs.length ? 'student-needs' : undefined} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void run(() => saveVerificationStep(current.id, 'student', { ...student, institution_other: student.institution_id ? '' : student.institution_other }), t('শিক্ষার্থী তথ্য সংরক্ষিত।', 'Student details saved.'), true)}>{t('সংরক্ষণ করে এগিয়ে যান', 'Save and continue')}</button>
          </>;
        })()}

        {active === 'selfie' && <>
          <h2 className="text-xl font-bold">{t('লাইভ সেলফি', 'Live selfie')}</h2>
          {!current.liveness && <button disabled={busy} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void run(() => issueLivenessChallenge(current.id), t('লাইভ নির্দেশনা তৈরি হয়েছে।', 'Live challenge ready.'))}>{t('ক্যামেরা ধাপ শুরু করুন', 'Start camera step')}</button>}
          {current.liveness && <Notice tone="info"><strong>{current.liveness.code}</strong> — {t(current.liveness.gesture_bn, current.liveness.gesture_en)}. {t('কোডটি কাগজে লিখে নির্দেশিত ভঙ্গিসহ ছবি তুলুন।', 'Write the code on paper and take the photo while making the requested gesture.')}</Notice>}
          {current.liveness && <CameraCapture disabled={busy} label={t('ক্যামেরা চালু করুন', 'Open camera')} onCapture={(blob) => upload('SELFIE', blob, true)} />}
        </>}

        {active === 'emergency' && <>
          <h2 className="text-xl font-bold">{emergencyRequired ? t('জরুরি যোগাযোগ', 'Emergency contact') : t('জরুরি যোগাযোগ (ঐচ্ছিক)', 'Emergency contact (optional)')}</h2>
          <p className="text-sm">{t('ট্যুরে কোনো বিপদ হলে কাকে জানাতে হবে, তা জানা দরকার। তথ্যটি এনক্রিপ্ট করে রাখা হয়। ট্যুরের আয়োজকরা এটি দেখেন শুধু ট্যুর চলাকালে বা আপনি SOS দিলে, আর অভিযাত্রীর নিরাপত্তা কর্মীরা শুধু জরুরি অবস্থায়।', 'So we know who to call if something goes wrong on a tour. It is stored encrypted. Tour organisers see it only while a tour is under way or if you raise an SOS, and Abhijatri safety staff only in an emergency.')}</p>
          <LabeledField id="ver-emergency-name" label={t('যোগাযোগের ব্যক্তির নাম', 'Contact name')}>
            <input id="ver-emergency-name" className={field} maxLength={80} placeholder={t('পূর্ণ নাম লিখুন', 'Enter full name')} value={emergency.name} onChange={(e) => setEmergency({ ...emergency, name: e.target.value })} />
          </LabeledField>
          <LabeledField id="ver-emergency-rel" label={t('সম্পর্ক', 'Relationship')}>
            <select id="ver-emergency-rel" className={field} value={emergency.relation} onChange={(e) => setEmergency({ ...emergency, relation: e.target.value })}>
              <option value="">{t('বেছে নিন', 'Choose')}</option>
              {Object.entries(RELATIONSHIP_LABEL).map(([value, pair]) => <option key={value} value={value}>{t(...pair)}</option>)}
              <option value="OTHER">{t('অন্য', 'Other')}</option>
            </select>
          </LabeledField>
          {emergency.relation === 'OTHER' && <LabeledField id="ver-emergency-rel-other" label={t('সম্পর্কটি লিখুন', 'Which relationship?')}>
            <input id="ver-emergency-rel-other" className={field} maxLength={40} placeholder={t('যেমন: চাচা, সহকর্মী', 'e.g. uncle, colleague')} value={emergency.otherRelation} onChange={(e) => setEmergency({ ...emergency, otherRelation: e.target.value })} />
          </LabeledField>}
          <PhoneField id="ver-emergency-phone" label={t('ফোন নম্বর', 'Phone number')} value={emergency.phone} onChange={(value) => setEmergency({ ...emergency, phone: value })} />
          {/* M1-07: where the step may be skipped, only an untouched form skips it; a partly filled one must be finished. */}
          {(() => { const skip = contactBlank && !emergencyRequired; return <button type="button" disabled={busy || !(skip || contactReady)} className={`${primaryButtonClass} px-5 self-start`} onClick={() => {
            emergencyHandled.current = true;
            void run(async () => {
              await saveVerificationStep(current.id, 'emergency', skip ? { skip: true } : { name: emergency.name.trim(), relationship, phone: joinPhone(emergency.phone) });
              setEmergencySkipped(skip);
            }, skip ? t('জরুরি যোগাযোগ বাদ দেওয়া হয়েছে।', 'Emergency contact skipped.') : t('জরুরি যোগাযোগ সংরক্ষিত হয়েছে।', 'Emergency contact saved.'), true);
          }}>{skip ? t('এখন বাদ দিন', 'Skip for now') : t('সংরক্ষণ ও পরবর্তী', 'Save and continue')}</button>; })()}
        </>}

        {active === 'review' && <>
          <h2 className="text-xl font-bold">{t('পর্যালোচনা ও জমা', 'Review & submit')}</h2>
          {/* #202: each step with a clear state and, when unfinished, what is missing and a Fix link. */}
          <dl className="text-sm grid sm:grid-cols-2 gap-3">
            {/* Every step this case uses, the optional emergency contact included (M1-07). */}
            {reviewRows.map(({ name, meta, index, finished, missing }) => {
              const p = current.personal;
              const detail = name === 'eligibility' ? (finished ? t('১৮+ বয়স ও সম্মতি নিশ্চিত করা হয়েছে', 'Age 18+ and consent confirmed') : '')
                : name === 'phone' ? (current.phone ? `•••• ${current.phone.last4}${current.phone.verified ? ` · ${t('যাচাই হয়েছে', 'verified')}` : ''}` : '')
                : name === 'document' ? (current.document ? `${labelOf(DOC_TYPE_LABEL, current.document.doc_type, t)} •••• ${current.document.last4}` : '')
                : name === 'student' ? (current.student?.institution_name ?? '')
                : name === 'selfie' ? (current.evidence.SELFIE ? t('সেলফি জমা হয়েছে', 'Selfie received') : '')
                : name === 'emergency' ? (data?.emergency_contact ? `${data.emergency_contact.name} (${labelOf(RELATIONSHIP_LABEL, data.emergency_contact.relationship, t)})` : emergencySkipped && !emergencyRequired ? t('বাদ দেওয়া', 'Skipped') : '')
                : '';
              const personal: [string, string | null][] = name === 'personal' ? [
                [t('নাম', 'Name'), p.legal_name_en], [t('জন্মতারিখ', 'Date of birth'), p.date_of_birth ? formatCalendarDate(p.date_of_birth, language) : null],
                [t('লিঙ্গ', 'Gender'), labelOf(GENDER_LABEL, p.gender, t) || null], [t('জেলা', 'District'), p.home_district], [t('পেশা', 'Occupation'), labelOf(OCCUPATION_LABEL, p.occupation, t) || null],
              ] : [];
              const stepName = meta ? t(meta.bn, meta.en) : name;
              return <div key={name} className={`rounded-xl border p-3 flex flex-col gap-1 ${finished ? 'border-border bg-surface-container' : 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700'}`}>
                <dt className="font-bold flex flex-wrap items-center gap-2">{stepName}<span className={`text-xs font-semibold rounded-full px-2 py-0.5 ${finished ? 'bg-primary/10 text-foreground' : 'bg-amber-200 text-amber-950 dark:bg-amber-900 dark:text-amber-100'}`}>{finished ? t('✓ সম্পন্ন', '✓ Done') : t('⚠ দেখতে হবে', '⚠ Needs attention')}</span></dt>
                {!finished && missing && <dd className="text-amber-950 dark:text-amber-100">{missing}</dd>}
                {detail && <dd className="text-on-surface-variant break-words">{detail}</dd>}
                {personal.some(([, value]) => value) && <dd><dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-on-surface-variant">{personal.filter(([, value]) => value).map(([key, value]) => <React.Fragment key={key}><dt>{key}</dt><dd className="break-words text-foreground">{value}</dd></React.Fragment>)}</dl></dd>}
                <dd><button type="button" className={`${linkClass} min-h-11 inline-flex items-center`} aria-label={finished ? t(`${stepName} সম্পাদনা`, `Edit ${stepName}`) : t(`${stepName} ঠিক করুন`, `Fix ${stepName}`)} onClick={() => goToStep(index)}>{finished ? t('সম্পাদনা', 'Edit') : t('ঠিক করুন', 'Fix')}</button></dd>
              </div>;
            })}
          </dl>
          {current.decision_note && <Notice tone="info">{current.decision_note}</Notice>}
          <label className="flex gap-3 items-start"><input type="checkbox" checked={declaration} onChange={(e) => setDeclaration(e.target.checked)} /><span>{t('আমি ঘোষণা করছি যে তথ্য ও ছবি আমার নিজের এবং সত্য।', 'I declare that the information and images are mine and accurate.')}</span></label>
          {current.state !== 'needs_clarification' && TURNSTILE_SITE_KEY && (
            <TurnstileWidget key={challengeKey} action="verification_submit" onToken={setTurnstileToken} />
          )}
          {/* #202: why Submit is not ready, tied to the button. */}
          {needed.length > 0 && <div id="submit-needs" className="rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 p-3 text-sm">
            <p className="font-bold">{t('জমা দেওয়ার আগে যা বাকি:', 'Before you can submit:')}</p>
            <ul className="list-disc ps-5">{needed.map((item) => <li key={item.key}>{item.go ? <button type="button" className="underline underline-offset-2 min-h-11 text-left" onClick={item.go}>{item.text}</button> : item.text}</li>)}</ul>
          </div>}
          <button
            disabled={busy || needed.length > 0}
            aria-describedby={needed.length ? 'submit-needs' : undefined}
            className={`${primaryButtonClass} px-6 self-start`}
            onClick={() => {
              if (current.state === 'needs_clarification') {
                void run(() => respondToVerification(current.id), t('আবেদন জমা হয়েছে।', 'Application submitted.'));
                return;
              }
              const token = turnstileToken ?? undefined;
              // Used once: clear it and load a fresh challenge for any next attempt.
              setTurnstileToken(null);
              setChallengeKey((key) => key + 1);
              void run(() => submitVerification(current.id, declaration, token), t('আবেদন জমা হয়েছে।', 'Application submitted.'));
            }}
          >{current.state === 'needs_clarification' ? t('উত্তর জমা দিন', 'Submit clarification') : t('আবেদন জমা দিন', 'Submit application')}</button>
          <p className="text-sm text-on-surface-variant">{t('এরপর: একজন মডারেটর সাধারণত ৪৮ ঘণ্টার মধ্যে আবেদন দেখেন। সিদ্ধান্ত হলে আপনি নোটিফিকেশন ও ইমেইল পাবেন।', 'What happens next: a moderator usually reviews it within 48 hours. You get a notification and an email when it is decided.')}</p>
        </>}
      </section>
      {withdrawControl}
    </div>
  );
};
