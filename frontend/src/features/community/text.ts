/**
 * Community labels and error wording, Bangla first (Community-Frontend 5.3, 14 rule 8). Branch on `code`, never on
 * the server's message; an unknown code falls back to that message, which is already in the page language.
 */

import { ApiError, NETWORK_ERROR, TIMEOUT_ERROR } from '../../api/client';
import type { CommunityKind, ContentStatus, MemberRole, PostKind, QueueItem, ReasonCode, ReportSubject } from '../../api/community';

export type T = (bn: string, en: string) => string;
type Pair = readonly [string, string];

export const KIND_LABEL: Record<CommunityKind, Pair> = {
  DESTINATION: ['গন্তব্য', 'Destination'],
  TOPIC: ['বিষয়', 'Topic'],
  PRIVATE: ['প্রাইভেট', 'Private'],
};

export const POST_KIND_LABEL: Record<PostKind, Pair> = {
  QUESTION: ['প্রশ্ন', 'Question'],
  TIP: ['পরামর্শ', 'Tip'],
  FIELD_REPORT: ['সরেজমিন খবর', 'Field report'],
};

export const SUBJECT_LABEL: Record<ReportSubject, Pair> = {
  ROAD: ['রাস্তা', 'Road'],
  WEATHER: ['আবহাওয়া', 'Weather'],
  CROWD: ['ভিড়', 'Crowd'],
  PRICE: ['দাম', 'Price'],
  CLOSURE: ['বন্ধ', 'Closure'],
  SAFETY: ['নিরাপত্তা', 'Safety'],
};

export const STATUS_LABEL: Record<ContentStatus, Pair> = {
  PENDING: ['পর্যালোচনার অপেক্ষায়', 'Waiting for review'],
  PUBLISHED: ['প্রকাশিত', 'Published'],
  HIDDEN: ['লুকানো', 'Hidden'],
  REJECTED: ['প্রকাশ করা হয়নি', 'Not published'],
  WITHDRAWN: ['প্রত্যাহার করা', 'Withdrawn'],
  DELETED: ['মুছে ফেলা', 'Deleted'],
};

export const ROLE_LABEL: Record<MemberRole, Pair> = {
  OWNER: ['মালিক', 'Owner'],
  MODERATOR: ['মডারেটর', 'Moderator'],
  MEMBER: ['সদস্য', 'Member'],
};

/** The same order as backend `app/report_reasons.py REASONS`. */
export const REPORT_REASONS: readonly { code: string; label: Pair; hidesAtOnce: boolean }[] = [
  { code: 'spam', label: ['স্প্যাম', 'Spam'], hidesAtOnce: false },
  { code: 'harassment', label: ['হয়রানি', 'Harassment'], hidesAtOnce: true },
  { code: 'false_information', label: ['ভুল তথ্য', 'False information'], hidesAtOnce: false },
  { code: 'privacy', label: ['ব্যক্তিগত তথ্য প্রকাশ', 'Private information'], hidesAtOnce: true },
  { code: 'impersonation', label: ['অন্যের পরিচয় ব্যবহার', 'Impersonation'], hidesAtOnce: false },
  { code: 'safety_misinformation', label: ['নিরাপত্তা নিয়ে ভুল তথ্য', 'Unsafe or false safety advice'], hidesAtOnce: true },
  { code: 'copyright', label: ['কপিরাইট', 'Copyright'], hidesAtOnce: false },
  { code: 'conflict_of_interest', label: ['স্বার্থের সংঘাত', 'Conflict of interest'], hidesAtOnce: false },
  { code: 'other', label: ['অন্যান্য', 'Other'], hidesAtOnce: false },
];
export const reportReasonLabel = (t: T, code: string) => {
  const found = REPORT_REASONS.find((r) => r.code === code);
  return found ? t(found.label[0], found.label[1]) : code;
};

export const QUEUE_REASON_LABEL: Record<string, Pair> = {
  PRE_MODERATION: ['পর্যালোচনার অপেক্ষায়', 'Waiting for review'],
  REPORTED: ['রিপোর্ট করা', 'Reported'],
  AUTO_HIDDEN: ['রিপোর্টের কারণে লুকানো', 'Hidden by a report'],
};

export const FLAG_LABEL: Record<string, Pair> = {
  PHONE_NUMBER: ['ফোন নম্বর থাকতে পারে', 'May contain a phone number'],
};

/**
 * #215: why an item is in the queue, from what the queue sends. The server holds a new post when the author has few
 * published posts here, it is a safety or closure report, it has photos, or it may contain a phone number
 * (backend community/posts.py `waits`); replies are only ever reported. The author's count isn't sent, so
 * "New poster here" is said only when none of the other reasons applies.
 */
export function heldBecause(item: Pick<QueueItem, 'reason' | 'reports' | 'flags' | 'content'>): Pair[] {
  const reasons: Pair[] = [];
  if (item.reports.length) {
    const n = item.reports.length;
    reasons.push([`রিপোর্ট (${n.toLocaleString('bn-BD')})`, `Reported (${n})`]);
  }
  if (item.reason === 'PRE_MODERATION' && 'kind' in item.content) {
    const post = item.content;
    if (post.report_subject === 'SAFETY') reasons.push(['নিরাপত্তা রিপোর্ট', 'Safety report']);
    if (post.report_subject === 'CLOSURE') reasons.push(['বন্ধের খবর', 'Closure report']);
    if (post.media.length) reasons.push(['ছবি আছে', 'Has photos']);
    if (item.flags.includes('PHONE_NUMBER')) reasons.push(FLAG_LABEL.PHONE_NUMBER);
    if (!reasons.length) reasons.push(['এখানে নতুন লেখক', 'New poster here']);
  } else if (item.flags.includes('PHONE_NUMBER')) reasons.push(FLAG_LABEL.PHONE_NUMBER);
  return reasons;
}

/** #215: what a moderator just did, with the post's title and the reason chosen, e.g. "Rejected “…”: Spam". */
export function decidedMessage(t: T, decision: string, title: string | null, reason: ReasonCode | undefined, language: 'bn' | 'en'): string {
  const done: Record<string, Pair> = {
    PUBLISH: ['প্রকাশ করা হয়েছে', 'Published'], REJECT: ['প্রকাশ করা হয়নি', 'Rejected'], HIDE: ['লুকানো হয়েছে', 'Hidden'],
    RESTORE: ['রাখা হয়েছে', 'Kept'], DELETE: ['মুছে ফেলা হয়েছে', 'Deleted'],
  };
  const what = done[decision] ?? ['সিদ্ধান্ত নেওয়া হয়েছে', 'Decided'];
  const why = reason ? (language === 'bn' ? reason.bn : reason.en) : null;
  if (!title) return t(`উত্তরটি ${what[0]}${why ? ` (${why})` : ''}।`, `Reply ${what[1].toLowerCase()}${why ? `: ${why}` : ''}.`);
  const name = `“${title.length > 60 ? `${title.slice(0, 57)}…` : title}”`;
  return t(`${name}: ${what[0]}${why ? ` (${why})` : ''}।`, `${what[1]} ${name}${why ? `: ${why}` : ''}.`);
}

/**
 * Button words for each decision. With an open report, RESTORE on published content keeps it and dismisses the report,
 * and HIDE on hidden content confirms the hiding (Community-Frontend 0).
 */
/** Decisions against someone: the dialog starts with no reason and a red button (#209). */
export const PUNITIVE_DECISIONS: ReadonlySet<string> = new Set(['REJECT', 'HIDE', 'DELETE', 'MUTE', 'REMOVE_MEMBER', 'REJECT_JOIN']);

/** The words on the button that carries out a decision against someone, saying what it does (#209). */
export function confirmLabel(t: T, decision: string, kind: 'POST' | 'REPLY' | null = null): string {
  const words: Record<string, Pair> = {
    REJECT: kind === 'REPLY' ? ['উত্তরটি প্রকাশ করবেন না', 'Reject reply'] : ['পোস্টটি প্রকাশ করবেন না', 'Reject post'],
    HIDE: kind === 'REPLY' ? ['উত্তরটি লুকান', 'Hide reply'] : ['পোস্টটি লুকান', 'Hide post'],
    DELETE: kind === 'REPLY' ? ['উত্তরটি মুছে ফেলুন', 'Delete reply'] : ['পোস্টটি মুছে ফেলুন', 'Delete post'],
    MUTE: ['সদস্যকে চুপ করান', 'Mute member'],
    REMOVE_MEMBER: ['সদস্যকে সরিয়ে দিন', 'Remove member'],
    REJECT_JOIN: ['অনুরোধ প্রত্যাখ্যান করুন', 'Reject request'],
  };
  const pair = words[decision];
  return pair ? t(pair[0], pair[1]) : t('নিশ্চিত করুন', 'Confirm');
}

export function decisionLabel(t: T, decision: string, status: ContentStatus, reported: boolean): string {
  if (decision === 'RESTORE' && status === 'PUBLISHED' && reported) return t('রাখুন, রিপোর্ট খারিজ', 'Keep it, dismiss the report');
  if (decision === 'HIDE' && status === 'HIDDEN' && reported) return t('লুকানোই থাকুক', 'Keep it hidden');
  const words: Record<string, Pair> = {
    PUBLISH: ['প্রকাশ করুন', 'Publish'],
    REJECT: ['প্রকাশ করবেন না', 'Reject'],
    HIDE: ['লুকান', 'Hide'],
    RESTORE: ['ফিরিয়ে আনুন', 'Restore'],
    DELETE: ['মুছে ফেলুন', 'Delete'],
    MUTE: ['চুপ করান', 'Mute'],
    UNMUTE: ['চুপ করানো তুলুন', 'Unmute'],
    REMOVE_MEMBER: ['সরিয়ে দিন', 'Remove'],
    APPROVE_JOIN: ['অনুমোদন', 'Approve'],
    REJECT_JOIN: ['প্রত্যাখ্যান', 'Reject'],
  };
  const pair = words[decision];
  return pair ? t(pair[0], pair[1]) : decision;
}

export const BLOCKER_LABEL: Record<string, Pair> = {
  STAFF_ROLE: ['আপনার স্টাফ দায়িত্ব আছে। আগে একজন সুপারঅ্যাডমিনকে দিয়ে দায়িত্বটি সরান।', 'You hold a staff role. Ask a superadmin to remove it first.'],
  TOUR_CREATOR: ['আপনার তৈরি এই ট্যুরগুলো এখনো চলছে বা হবে। আগে বাতিল করুন বা শেষ হতে দিন:', 'You created these tours and they are still on. Cancel them or let them finish first:'],
  ONGOING_TOUR: ['আপনি এখন এই ট্যুরে আছেন। ট্যুর শেষ হলে আবার চেষ্টা করুন:', 'You are on this tour right now. Try again when it ends:'],
};

const ERRORS: Record<string, Pair> = {
  NOT_FOUND: ['খুঁজে পাওয়া যায়নি, অথবা আর দেখা যায় না।', 'Not found, or no longer available.'],
  VERIFICATION_REQUIRED: ['লিখতে হলে ভেরিফায়েড মেম্বার হতে হবে।', 'Posting needs Verified Member status.'],
  VERIFIED_MEMBER_REQUIRED: ['লিখতে হলে ভেরিফায়েড মেম্বার হতে হবে।', 'Posting needs Verified Member status.'],
  ACCOUNT_RESTRICTED: ['আপনার অ্যাকাউন্ট এখন লিখতে পারবে না।', "Your account can't post right now."],
  COMMUNITY_MEMBERSHIP_REQUIRED: ['লিখতে হলে আগে কমিউনিটিতে যোগ দিন।', 'Join this community to post here.'],
  COMMUNITY_MUTED: ['আপনি এখন এই কমিউনিটিতে লিখতে পারবেন না।', "You can't post in this community right now."],
  BLOCKED_BY_AUTHOR: ['আপনি এই পোস্টে উত্তর দিতে পারবেন না।', "You can't reply to this post."],
  COMMUNITY_FULL: ['এই কমিউনিটিতে আর সদস্য নেওয়া যাবে না।', 'This community already has the most members allowed.'],
  PRIVATE_COMMUNITY_LIMIT: ['আপনি সর্বোচ্চ সংখ্যক প্রাইভেট কমিউনিটির মালিক। নতুন খুলতে একটি আর্কাইভ করুন।', 'You already own the most private communities allowed. Archive one to create another.'],
  INVITATION_NOT_PENDING: ['এই আমন্ত্রণটি আর খোলা নেই।', 'This invitation is no longer open.'],
  INVITATION_NOT_ALLOWED: ['এই ব্যক্তিকে আমন্ত্রণ জানানো যাবে না।', "This person can't be invited."],
  ALREADY_MEMBER: ['আপনি ইতিমধ্যে সদস্য।', 'You are already a member.'],
  OWNER_MUST_TRANSFER: ['ছাড়ার আগে মালিকানা অন্য কাউকে দিন।', 'Transfer ownership before leaving.'],
  DUPLICATE_OPEN_REPORT: ['আপনি এটি আগেই রিপোর্ট করেছেন।', 'You already reported this.'],
  SELF_MODERATION_FORBIDDEN: ['নিজের লেখা বা সদস্যপদ আপনি মডারেট করতে পারবেন না।', "You can't moderate your own content."],
  FIELD_REPORT_DATE_INVALID: ['তারিখটি আজ অথবা গত ৩০ দিনের মধ্যে হতে হবে।', 'The date must be today or within the last 30 days.'],
  EDIT_CONFLICT: ['এর মধ্যে এটি বদলে গেছে। নতুন অবস্থা দেখানো হচ্ছে।', 'This changed meanwhile. The latest version is shown.'],
  STALE_VERSION: ['এর মধ্যে এটি বদলে গেছে। নতুন অবস্থা দেখানো হচ্ছে।', 'This changed meanwhile. The latest version is shown.'],
  INVALID_TRANSITION: ['এটি এখন আর করা যাবে না।', "This can't be done any more."],
  FORBIDDEN: ['আপনার এটি করার অনুমতি নেই।', "You don't have permission to do this."],
  RATE_LIMITED: ['অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।', 'Too many attempts. Try again a little later.'],
  DUPLICATE_CLIENT_ID: ['এই লেখাটি আগেই পাঠানো হয়েছে।', 'This was already sent.'],
  VALIDATION_FAILED: ['কিছু ঘর ঠিক নেই। লাল লেখা দেখুন।', 'Some fields need attention.'],
  REAUTH_REQUIRED: ['আবার পাসওয়ার্ড দিন।', 'Enter your password again.'],
  INVALID_CREDENTIALS: ['পাসওয়ার্ড মেলেনি।', "That password didn't match."],
  ACCOUNT_DELETION_BLOCKED: ['অ্যাকাউন্ট মোছার আগে নিচের বিষয়গুলো মেটাতে হবে।', 'Some things have to be settled before this account can be deleted.'],
  ACCOUNT_DISABLED: ['এই অ্যাকাউন্টটি বন্ধ।', 'This account is closed.'],
  [NETWORK_ERROR]: ['সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করুন।', 'No connection. Try again when you are back online.'],
  [TIMEOUT_ERROR]: ['সংযোগ খুব ধীর। আবার চেষ্টা করুন।', 'The connection is too slow. Try again.'],
};

export const KNOWN_ERROR_CODES = Object.keys(ERRORS);

/** One sentence for any failure; a rate limit says when to try again. */
export function communityError(t: T, error: unknown): string {
  if (error instanceof ApiError) {
    const pair = ERRORS[error.code];
    if (error.code === 'RATE_LIMITED' && error.retryAfterSeconds) {
      const minutes = Math.max(1, Math.ceil(error.retryAfterSeconds / 60));
      return t(`অনেকবার চেষ্টা হয়েছে। ${minutes} মিনিট পরে আবার চেষ্টা করুন।`, `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
    }
    if (pair) return t(pair[0], pair[1]);
    if (error.message) return error.message;
  }
  return t('কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।', 'Something went wrong. Try again.');
}

const FIELD_PROBLEMS: Record<string, Pair> = {
  REQUIRED: ['এটি দিতে হবে।', 'This is required.'],
  TOO_SHORT: ['আরও একটু লিখুন।', 'This is too short.'],
  TOO_LONG: ['এটি খুব লম্বা।', 'This is too long.'],
  INVALID: ['এটি ঠিক নেই।', 'This is not valid.'],
  INVALID_VALUE: ['এটি ঠিক নেই।', 'This is not valid.'],
  TOO_MANY: ['আর যোগ করা যাবে না।', 'No more can be added.'],
  TOO_LARGE: ['ফাইলটি খুব বড়।', 'The file is too large.'],
};
export const fieldProblem = (t: T, code: string) => {
  const pair = FIELD_PROBLEMS[code] ?? FIELD_PROBLEMS.INVALID;
  return t(pair[0], pair[1]);
};

/** Server `field_errors` as `{ field: message }` for the form. */
export function fieldErrors(t: T, error: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (error instanceof ApiError) {
    for (const item of error.fieldErrors ?? []) out[item.field] = fieldProblem(t, item.code);
    if (error.code === 'FIELD_REPORT_DATE_INVALID') out.observed_on = communityError(t, error);
  }
  return out;
}
