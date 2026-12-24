"""The single API error contract (Docs/api/API.md section 2, Platform Foundation 12.3).

Every error body is ``{"error": {"code", "message", "request_id", "field_errors"}}``.
Clients branch on ``code``. ``message`` is Bangla by default and English when the
``Accept-Language`` header prefers it. Bodies never carry stack traces, SQL, secrets,
submitted values, internal paths, or whether an account exists.
"""

import logging
from typing import Any

import psycopg.errors
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import DBAPIError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

# code -> (HTTP status, Bangla message, English message)
CATALOGUE: dict[str, tuple[int, str, str]] = {
    "AUTH_REQUIRED": (401, "অনুগ্রহ করে সাইন ইন করুন।", "Sign in is required."),
    "FORBIDDEN": (403, "এই কাজের অনুমতি আপনার নেই।", "You do not have permission to do this."),
    "SELF_MODERATION_FORBIDDEN": (
        403,
        "নিজের লেখা বা সদস্যপদ আপনি মডারেট করতে পারবেন না।",
        "You can't moderate your own content.",
    ),
    "INVALID_CREDENTIALS": (401, "ইমেইল বা পাসওয়ার্ড সঠিক নয়।", "The email or password is not correct."),
    "EMAIL_NOT_VERIFIED": (403, "আগে আপনার ইমেইল যাচাই করুন।", "Verify your email address first."),
    "ACCOUNT_DISABLED": (403, "এই অ্যাকাউন্টটি বন্ধ করা হয়েছে।", "This account has been disabled."),
    "MFA_REQUIRED": (403, "দ্বি-স্তরের যাচাই (TOTP) প্রয়োজন।", "Two-step verification (TOTP) is required."),
    "REAUTH_REQUIRED": (403, "এই কাজের আগে আবার পাসওয়ার্ড দিয়ে যাচাই করুন।", "Confirm your identity again before this action."),
    "ACCOUNT_RESTRICTED": (403, "আপনার অ্যাকাউন্টে এই কাজটি সাময়িকভাবে সীমিত।", "Your account is temporarily restricted from doing this."),
    "APPEAL_REVIEWER_NOT_INDEPENDENT": (403, "যিনি মূল সিদ্ধান্ত দিয়েছেন তিনি আপিলের সিদ্ধান্ত দিতে পারবেন না।", "The person who made the original decision cannot decide its appeal."),
    "CSRF_INVALID": (403, "অনুরোধটি যাচাই করা যায়নি। পাতাটি রিফ্রেশ করুন।", "The request could not be verified. Refresh the page."),
    "CHALLENGE_FAILED": (403, "নিরাপত্তা যাচাই ব্যর্থ হয়েছে। আবার চেষ্টা করুন।", "The security check failed. Try again."),
    "NOT_FOUND": (404, "খুঁজে পাওয়া যায়নি।", "Not found."),
    "PLANNER_NO_CATALOGUE": (
        404,
        "এই গন্তব্যের খরচের হিসাবের জন্য এখনো দামের তথ্য নেই।",
        "There are no prices for this destination in the cost planner yet.",
    ),
    "RECEIPT_NOT_FOUND": (404, "রিসিপ্টটি মেলেনি।", "The receipt does not match."),
    "METHOD_NOT_ALLOWED": (405, "এই পদ্ধতিটি অনুমোদিত নয়।", "This method is not allowed."),
    "REVIEW_VERSION_CONFLICT": (409, "এই রিভিউটি ইতিমধ্যে পরিবর্তিত হয়েছে।", "This review has already changed."),
    "LEASE_LOST": (409, "এই কাজের লিজ শেষ হয়েছে বা অন্যের হাতে গেছে। পাতাটি রিফ্রেশ করুন।", "Your claim on this task has ended. Reload to see the current state."),
    "TASK_NOT_AVAILABLE": (409, "কাজটি এখন নেওয়া যাবে না।", "This task cannot be claimed right now."),
    "VERIFICATION_ALREADY_OPEN": (409, "আপনার একটি যাচাই আবেদন ইতিমধ্যে চলছে।", "You already have a verification request in progress."),
    "ALREADY_VERIFIED": (409, "আপনি ইতিমধ্যে যাচাইকৃত সদস্য।", "You are already a Verified Member."),
    "DUPLICATE_APPEAL": (409, "এই সিদ্ধান্তের বিরুদ্ধে আপিল ইতিমধ্যে করা হয়েছে।", "This decision has already been appealed."),
    "LAST_SUPERADMIN": (409, "শেষ সুপারঅ্যাডমিনকে সরানো যাবে না।", "The last superadmin cannot be removed."),
    "INVALID_TRANSITION": (409, "বর্তমান অবস্থায় এই কাজটি করা যাবে না।", "This action is not allowed in the current state."),
    "DRAFT_ALREADY_SUBMITTED": (409, "এই খসড়াটি ইতিমধ্যে জমা দেওয়া হয়েছে।", "This draft was already submitted."),
    "MEMBER_REVIEW_EXISTS": (409, "এই গন্তব্যে এই মাসের জন্য আপনার একটি রিভিউ ইতিমধ্যে আছে।", "You already have a review of this destination for that month."),
    "RESERVED_DISPLAY_NAME": (409, "এই প্রদর্শন নামটি ব্যবহার করা যাবে না।", "This display name is reserved."),
    "IDEMPOTENCY_KEY_REUSED": (409, "একই কী ভিন্ন অনুরোধে ব্যবহার করা হয়েছে।", "This idempotency key was used with a different request."),
    "IDEMPOTENCY_REQUEST_IN_PROGRESS": (409, "একই অনুরোধ এখনও চলছে। এক মুহূর্ত পরে আবার চেষ্টা করুন।", "The same request is still being processed. Try again in a moment."),
    "DUPLICATE_OPEN_REPORT": (409, "এটি নিয়ে আপনার একটি রিপোর্ট ইতিমধ্যে খোলা আছে।", "You already have an open report on this."),
    "REOPEN_WINDOW_CLOSED": (409, "এই রিভিউটি আর পুনরায় খোলা যাবে না।", "This review can no longer be reopened."),
    "APPEAL_WINDOW_CLOSED": (409, "আপিলের সময় শেষ হয়ে গেছে।", "The appeal window has closed."),
    # ---- verification application (Verified user sign-up form) ----
    "VERIFICATION_BANNED": (403, "আপনি এখন যাচাইয়ের আবেদন করতে পারবেন না। সহায়তার সাথে যোগাযোগ করুন।", "You cannot apply for verification at the moment. Contact support."),
    "VERIFICATION_REQUIRED": (403, "এই কাজের জন্য যাচাইকৃত সদস্য হতে হবে।", "This needs a Verified Member."),
    "VERIFICATION_COOLDOWN": (409, "আগের আবেদনের পর অপেক্ষার সময় এখনো শেষ হয়নি।", "The waiting period after your last application has not ended yet."),
    "DOCUMENT_ALREADY_LINKED": (409, "এই নথিটি ইতিমধ্যে একটি অ্যাকাউন্টের সাথে যুক্ত। এটি আপনার হলে সহায়তার সাথে যোগাযোগ করুন।", "This document is already linked to an account. Contact support if it is yours."),
    "PHONE_ALREADY_LINKED": (409, "এই নম্বরটি ইতিমধ্যে একটি যাচাইকৃত অ্যাকাউন্টের সাথে যুক্ত। এটি আপনার হলে সহায়তার সাথে যোগাযোগ করুন।", "This number is already linked to a verified account. Contact support if this is your number."),
    "STEPS_INCOMPLETE": (422, "আবেদনের কিছু ধাপ এখনো বাকি।", "Some steps of the application are not complete."),
    "LIVENESS_REQUIRED": (422, "সেলফি তোলার আগে স্ক্রিনে দেখানো কোডটি নিন।", "Get the on-screen code before taking the selfie."),
    "CODE_INVALID": (422, "কোডটি সঠিক নয়।", "The code is not correct."),
    "CODE_EXPIRED": (422, "কোডের মেয়াদ শেষ। নতুন কোড চান।", "The code has expired. Request a new one."),
    "CODE_ATTEMPTS_EXCEEDED": (422, "অনেকবার ভুল কোড দেওয়া হয়েছে। নতুন কোড চান।", "Too many wrong codes. Request a new one."),
    # ---- tours (Verified Users Interface) ----
    "STALE_VERSION": (409, "ট্যুরটি এর মধ্যে বদলে গেছে। নতুন তথ্য দেখে আবার চেষ্টা করুন।", "The tour changed in the meantime. Check the latest details and try again."),
    "REQUEST_NOT_ALLOWED": (409, "আপনি এই ট্যুরে অনুরোধ পাঠাতে পারবেন না।", "You can't request this tour."),
    "REQUEST_COOLDOWN": (409, "এই ট্যুরে আবার অনুরোধ পাঠাতে ৭ দিন অপেক্ষা করুন।", "Wait 7 days before requesting this tour again."),
    "DATE_OVERLAP": (409, "এই সময়ে আপনার আরেকটি ট্যুর আছে।", "You already have a tour on these dates."),
    "ALREADY_MEMBER": (409, "আপনি ইতিমধ্যে সদস্য।", "You are already a member."),
    "TOUR_FULL": (409, "ট্যুরে আর আসন নেই।", "The tour is full."),
    "RECRUITMENT_CLOSED": (409, "এই ট্যুর এখন নতুন সদস্য নিচ্ছে না।", "This tour is not taking new members right now."),
    "DEADLINE_PASSED": (409, "নিয়োগের শেষ সময় পেরিয়ে গেছে।", "The recruitment deadline has passed."),
    "TOUR_SUSPENDED": (409, "ট্যুরটি পর্যালোচনার জন্য স্থগিত আছে।", "The tour is suspended for a review."),
    "TRIP_LINK_INVALID": (404, "লিংকটি সঠিক নয়, মেয়াদ শেষ, বাতিল বা ব্যবহার হয়ে গেছে।", "This trip link is not valid, has expired, was revoked or has been used up."),
    "TRIP_NOT_CONVERTIBLE": (409, "সব সদস্য যাচাইকৃত ও ১৮+ না হলে ট্রিপটি উন্মুক্ত ট্যুর হতে পারে না।", "The trip can become an open tour only when every member is verified and 18 or over."),
    "ADULT_REQUIRED": (403, "ট্রিপ তৈরি করতে আপনার বয়স ১৮ বা তার বেশি হতে হবে।", "You must be 18 or over to create a trip."),
    "POLL_ALREADY_OPEN": (409, "এই ট্রিপে একটি পোল এখনও খোলা আছে।", "A poll is already open for this trip."),
    "POLL_CLOSED": (409, "পোলটি বন্ধ হয়ে গেছে।", "This poll is closed."),
    "REQUESTER_NOT_ELIGIBLE": (409, "এই ব্যক্তি এখন অনুমোদনযোগ্য নন।", "This person can't be approved now."),
    "POLICY_NOT_MET": (409, "আপনি এই ধরনের ট্যুরের শর্ত পূরণ করেন না।", "You don't meet this tour's access policy."),
    "TOUR_LIMIT_REACHED": (409, "একসাথে আর ট্যুর রাখা যাবে না।", "You can't have more tours at the same time."),
    "EDIT_CONFLICT": (
        409,
        "এর মধ্যে এটি বদলে গেছে। নতুন তথ্য দেখে আবার চেষ্টা করুন।",
        "This was changed in the meantime. Reload it and try again.",
    ),
    "TRIP_BRIEF_LIMIT": (
        409,
        "আপনি সর্বোচ্চ সংখ্যক ভ্রমণ পরিকল্পনা সংরক্ষণ করেছেন। পুরনো একটি মুছে আবার চেষ্টা করুন।",
        "You have saved the maximum number of trip briefs. Delete an old one and try again.",
    ),
    "OWNER_MUST_TRANSFER": (409, "ছাড়ার আগে মালিকানা অন্য কাউকে দিন।", "Transfer ownership before leaving."),
    "CHAT_LOCKED": (409, "ট্যুর নিশ্চিত হলে আলোচনা খুলবে।", "The discussion opens when the tour is confirmed."),
    "CHAT_READ_ONLY": (409, "এই আলোচনা এখন শুধু পড়া যাবে।", "This discussion is read only now."),
    # Cost Splitter ledgers (Features/Cost-Splitter-System-Design.md 12.12)
    "MODULE_LOCKED": (409, "ট্যুর নিশ্চিত হলে এই অংশটি খুলবে।", "This opens when the tour is confirmed."),
    "LEDGER_CLOSED": (409, "খাতাটি বন্ধ। শুধু পরিশোধ নিশ্চিত করা যাবে।", "This ledger is closed. Only payments can still be confirmed."),
    "LEDGER_LIMIT": (409, "আপনার সর্বোচ্চ ২০টি খোলা খাতা আছে। একটি বন্ধ করে আবার চেষ্টা করুন।", "You have 20 open ledgers, the most allowed. Close one and try again."),
    "DUPLICATE_NAME": (409, "এই নামে খাতায় আগেই একজন আছেন। আলাদা করে চেনা যায় এমন নাম দিন।", "Someone in this ledger already has this name. Use a name that tells them apart."),
    "LEDGER_FULL": (409, "এই খাতায় সর্বোচ্চ ৩০ জন থাকতে পারেন।", "This ledger already has 30 people, the most allowed."),
    "DUPLICATE_CLIENT_ID": (409, "এই লেখাটি আগে অন্য তথ্য দিয়ে পাঠানো হয়েছিল।", "This entry was already sent with different details."),
    "NOT_AUTHOR": (403, "শুধু যিনি খরচটি লিখেছেন তিনি এটি বদলাতে পারেন। লেখককে বলুন অথবা সংশোধনের অনুরোধ করুন।", "Only the person who added this expense can change it. Ask them, or request a correction."),
    "CORRECTION_SUPERSEDED": (409, "এর মধ্যে খরচটি বদলে গেছে। নতুন তথ্য দেখে আবার অনুরোধ করুন।", "The expense changed in the meantime. Check it and ask again."),
    "OVERPAY_NOT_ACKNOWLEDGED": (409, "এই পরিমাণ পাওনার চেয়ে বেশি। বেশি দেওয়ার কথা নিশ্চিত করুন।", "This is more than is owed. Confirm that you mean to pay more."),
    "INVITATION_INVALID": (404, "আমন্ত্রণটি সঠিক নয়, মেয়াদ শেষ বা ব্যবহার হয়ে গেছে।", "This invitation is not valid, has expired or has been used."),
    "ALREADY_PARTICIPANT": (409, "আপনি ইতিমধ্যে এই খাতায় আছেন।", "You are already in this ledger."),
    "TOUR_LEDGER_USES_TOUR_MEMBERSHIP": (409, "ট্যুরের খাতায় মানুষ ট্যুরের মাধ্যমে যোগ দেন।", "People join a tour's ledger through the tour."),
    "EDIT_WINDOW_CLOSED": (409, "বার্তা পাঠানোর ১৫ মিনিট পর আর সম্পাদনা করা যায় না।", "Messages can be edited for 15 minutes only."),
    "INVITATION_NOT_ALLOWED": (409, "এই ব্যক্তিকে আমন্ত্রণ জানানো যাবে না।", "This person can't be invited."),
    # Community (Docs/Backend/Community-Backend.md 9.2)
    "COMMUNITY_MEMBERSHIP_REQUIRED": (403, "এখানে লিখতে আগে কমিউনিটিতে যোগ দিন।", "Join this community to post here."),
    "COMMUNITY_MUTED": (403, "আপনি এখন এই কমিউনিটিতে লিখতে পারবেন না।", "You can't post in this community right now."),
    "BLOCKED_BY_AUTHOR": (403, "আপনি এই পোস্টে উত্তর দিতে পারবেন না।", "You can't reply to this post."),
    "ACCOUNT_DELETION_BLOCKED": (409, "অ্যাকাউন্ট মুছতে আগে কিছু কাজ শেষ করতে হবে।", "Something has to be settled before this account can be deleted."),
    "COMMUNITY_FULL": (409, "এই কমিউনিটিতে সর্বোচ্চ সংখ্যক সদস্য আছেন।", "This community already has the most members allowed."),
    "PRIVATE_COMMUNITY_LIMIT": (409, "সর্বোচ্চ যত প্রাইভেট কমিউনিটির মালিক হওয়া যায়, তত ইতিমধ্যে আছে।", "You already own the most private communities allowed."),
    "INVITATION_NOT_PENDING": (409, "এই আমন্ত্রণটি আর খোলা নেই।", "This invitation is no longer open."),
    "FIELD_REPORT_DATE_INVALID": (422, "দেখার তারিখ আজ অথবা গত ৩০ দিনের মধ্যে হতে হবে।", "The date you saw this must be today or within the last 30 days."),
    "SECOND_APPROVAL_REQUIRED": (409, "এটি কার্যকর করতে আরেকজন সুপারঅ্যাডমিনের অনুমোদন লাগবে।", "A second superadmin must approve this."),
    "FIELD_ENCRYPTION_NOT_CONFIGURED": (503, "ব্যক্তিগত তথ্য সুরক্ষিত রাখার ব্যবস্থা এখনো চালু হয়নি। পরে চেষ্টা করুন।", "Secure storage for personal details is not set up yet. Try again later."),
    "SMS_NOT_CONFIGURED": (503, "এসএমএস সেবা এখনো চালু হয়নি।", "Text messages are not available yet."),
    "PACK_VERSION_SUPERSEDED": (409, "এই প্যাকের নতুন সংস্করণ এসেছে। আবার ডাউনলোড করুন।", "A newer version of this pack exists. Download it again."),
    "PACK_WITHDRAWN": (410, "এই গন্তব্যটি আর প্রকাশিত নয়। সংরক্ষিত প্যাকটি মুছে ফেলুন।", "This destination is no longer published. Delete the saved pack."),
    "PAYLOAD_TOO_LARGE": (413, "অনুরোধটি অনেক বড়।", "The request is too large."),
    "TOKEN_INVALID_OR_EXPIRED": (422, "লিংকটি সঠিক নয় বা মেয়াদ শেষ। নতুন লিংক চান।", "The link is not valid or has expired. Request a new one."),
    "EVIDENCE_REQUIRED": (422, "অনুমোদনের আগে অন্তত একটি প্রমাণ ফাইল লাগবে।", "At least one evidence file is needed before approval."),
    "TRANSITION_NOT_ALLOWED": (422, "বর্তমান অবস্থা থেকে এই পরিবর্তন অনুমোদিত নয়।", "This change is not allowed from the current state."),
    "VALIDATION_FAILED": (422, "প্রদত্ত তথ্য সঠিক নয়।", "The submitted data is not valid."),
    "INVALID_CURSOR": (422, "পৃষ্ঠার কার্সরটি সঠিক নয়।", "The page cursor is not valid."),
    "INVALID_RECEIPT_FORMAT": (422, "রিসিপ্টের ফরম্যাট সঠিক নয়।", "The receipt format is not valid."),
    "RATE_LIMITED": (429, "অনেক বেশি অনুরোধ। কিছুক্ষণ পরে আবার চেষ্টা করুন।", "Too many requests. Try again shortly."),
    "INTERNAL_ERROR": (500, "একটি অপ্রত্যাশিত ত্রুটি ঘটেছে।", "An unexpected error occurred."),
    "AUTH_NOT_CONFIGURED": (501, "সাইন-ইন সেবা এখনও চালু হয়নি।", "Sign-in is not configured."),
    "STAFF_AUTH_NOT_CONFIGURED": (501, "স্টাফ প্রমাণীকরণ এখনও চালু হয়নি।", "Staff authentication is not configured."),
    "GUEST_WRITES_PAUSED": (503, "অতিথি জমা সাময়িকভাবে বন্ধ আছে। পড়া চালু থাকবে।", "Guest submissions are paused. Reading continues."),
    "LIVE_PLACES_UNAVAILABLE": (
        503,
        "গুগল ম্যাপসের সরাসরি তথ্য এখন পাওয়া যাচ্ছে না। খরচের হিসাব আগের মতোই চলবে।",
        "Live Google Maps results are not available now. Cost estimates still work.",
    ),
    "SERVICE_UNAVAILABLE": (503, "সেবাটি সাময়িকভাবে পাওয়া যাচ্ছে না। আবার চেষ্টা করুন।", "The service is temporarily unavailable. Try again."),
    "REQUEST_TIMEOUT": (504, "অনুরোধটির সময় শেষ হয়ে গেছে।", "The request timed out."),
}

_HTTP_STATUS_CODES = {
    401: "AUTH_REQUIRED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    413: "PAYLOAD_TOO_LARGE",
    501: "STAFF_AUTH_NOT_CONFIGURED",
}

# Pydantic error type -> stable field-error code.
_FIELD_CODES = {
    "missing": "REQUIRED",
    "extra_forbidden": "UNKNOWN_FIELD",
    "string_too_short": "TOO_SHORT",
    "string_too_long": "TOO_LONG",
    "greater_than_equal": "TOO_SMALL",
    "greater_than": "TOO_SMALL",
    "less_than_equal": "TOO_LARGE",
    "less_than": "TOO_LARGE",
    "uuid_parsing": "INVALID_UUID",
    "uuid_type": "INVALID_UUID",
    "enum": "INVALID_VALUE",
    "literal_error": "INVALID_VALUE",
    "date_parsing": "INVALID_DATE",
    "date_from_datetime_parsing": "INVALID_DATE",
    "date_type": "INVALID_DATE",
    "json_invalid": "INVALID_JSON",
    "bool_parsing": "INVALID_VALUE",
    "int_parsing": "INVALID_VALUE",
    "string_type": "INVALID_VALUE",
}


class ApiError(Exception):
    """Raise anywhere in a request to produce the standard error body for ``code``."""

    def __init__(
        self,
        code: str,
        *,
        field_errors: list[dict[str, str]] | None = None,
        headers: dict[str, str] | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        if code not in CATALOGUE:
            raise ValueError(f"unknown error code {code!r}")
        super().__init__(code)
        self.code = code
        self.status_code = CATALOGUE[code][0]
        self.field_errors = field_errors or []
        self.headers = headers or {}
        # Machine-readable context a client needs to recover, e.g. the current version on STALE_VERSION
        # or the confirmed debt on OVERPAY_NOT_ACKNOWLEDGED. Never personal data, never echoed input.
        self.details = details


def preferred_language(header: str | None) -> str:
    """Return ``"bn"`` or ``"en"``. Bangla is the default."""
    if not header:
        return "bn"
    ranked: list[tuple[float, int, str]] = []
    for position, part in enumerate(header.split(",")):
        tag, *params = part.strip().split(";")
        weight = 1.0
        for param in params:
            name, _, value = param.strip().partition("=")
            if name == "q":
                try:
                    weight = float(value)
                except ValueError:
                    weight = 0.0
        primary = tag.strip().lower().split("-")[0]
        if primary in {"bn", "en"} and weight > 0:
            ranked.append((-weight, position, primary))
    return min(ranked)[2] if ranked else "bn"


def request_id_of(request: Request) -> str:
    return str(getattr(request.state, "request_id", "-"))


def error_response(
    request: Request,
    code: str,
    *,
    field_errors: list[dict[str, str]] | None = None,
    headers: dict[str, str] | None = None,
    details: dict[str, Any] | None = None,
) -> JSONResponse:
    status_code, message_bn, message_en = CATALOGUE[code]
    language = preferred_language(request.headers.get("accept-language"))
    request_id = request_id_of(request)
    request.state.error_code = code  # read by the ops event middleware (app.main)
    body: dict[str, Any] = {
        "code": code,
        "message": message_en if language == "en" else message_bn,
        "request_id": request_id,
        "field_errors": field_errors or [],
    }
    if details:
        body["details"] = details
    return JSONResponse(
        {"error": body},
        status_code=status_code,
        headers={**(headers or {}), "X-Request-ID": request_id},
    )


def _field_code(error: dict[str, Any]) -> str:
    kind = str(error.get("type", ""))
    if kind == "value_error":
        message = str(error.get("msg", "")).lower()
        if "future" in message:
            return "FUTURE_MONTH"
        if "first day" in message:
            return "NOT_FIRST_OF_MONTH"
        return "INVALID_VALUE"
    return _FIELD_CODES.get(kind, kind.upper() or "INVALID_VALUE")


def field_errors_from(exc: RequestValidationError) -> list[dict[str, str]]:
    """Field paths and codes only: submitted values are never echoed back."""
    result = []
    for error in exc.errors():
        location = [str(part) for part in error.get("loc", ())[1:]]
        result.append({"field": ".".join(location) or "body", "code": _field_code(dict(error))})
    return result


def _retry_after(exc: RateLimitExceeded) -> str:
    try:
        return str(max(1, int(exc.limit.limit.get_expiry())))  # type: ignore[union-attr]
    except Exception:  # noqa: BLE001 - the limit object shape is a library detail
        return "60"


def install_error_handlers(application: FastAPI) -> None:
    @application.exception_handler(ApiError)
    async def api_error(request: Request, error: ApiError) -> JSONResponse:
        return error_response(
            request, error.code, field_errors=error.field_errors, headers=error.headers, details=error.details
        )

    @application.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, error: StarletteHTTPException) -> JSONResponse:
        code = _HTTP_STATUS_CODES.get(error.status_code, "INTERNAL_ERROR")
        return error_response(request, code, headers=dict(error.headers or {}))

    @application.exception_handler(RequestValidationError)
    async def validation_error(request: Request, error: RequestValidationError) -> JSONResponse:
        return error_response(request, "VALIDATION_FAILED", field_errors=field_errors_from(error))

    @application.exception_handler(RateLimitExceeded)
    async def rate_limited(request: Request, error: RateLimitExceeded) -> JSONResponse:
        return error_response(request, "RATE_LIMITED", headers={"Retry-After": _retry_after(error)})

    @application.exception_handler(DBAPIError)
    async def database_unavailable(request: Request, error: DBAPIError) -> JSONResponse:
        if isinstance(error.orig, psycopg.errors.DataError):
            # PostgreSQL refused the value itself (a NUL character, an out-of-range number): the caller's data, not an outage.
            logger.info("database refused a value on %s: %s", request.url.path, type(error.orig).__name__)
            return error_response(request, "VALIDATION_FAILED")
        logger.error("database error on %s", request.url.path, exc_info=error)
        return error_response(request, "SERVICE_UNAVAILABLE", headers={"Retry-After": "5"})

    @application.exception_handler(PoolTimeoutError)
    async def pool_exhausted(request: Request, error: PoolTimeoutError) -> JSONResponse:
        logger.error("connection pool exhausted on %s", request.url.path, exc_info=error)
        return error_response(request, "SERVICE_UNAVAILABLE", headers={"Retry-After": "5"})

    @application.exception_handler(Exception)
    async def unexpected_error(request: Request, error: Exception) -> JSONResponse:
        logger.error("unhandled error on %s", request.url.path, exc_info=error)
        return error_response(request, "INTERNAL_ERROR")
