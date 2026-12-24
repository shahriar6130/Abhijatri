"""The reason codes staff may give with a decision (Moderation spec P-06).

One server list, served by ``GET /admin/reason-codes``, so the staff app stops hard-coding its own. A group is
*strict* when the server refuses any code outside it (review decisions, report resolutions, reopen, hide pending
decision). The other groups are guidance: the apps offer them, free text is still accepted, because those forms
take the moderator's own words (enforcement and sanctions, verification notes).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Reason:
    code: str
    bn: str
    en: str


# Existing codes keep their spelling so decisions already in the database still read well.
GROUPS: dict[str, tuple[bool, tuple[Reason, ...]]] = {
    "publish": (True, (Reason("meets-policy", "নীতিমালা মেনে চলে", "Meets the policy"),)),
    "reject": (
        True,
        (
            Reason("spam", "স্প্যাম", "Spam"),
            Reason("offensive", "আপত্তিকর ভাষা", "Offensive language"),
            Reason("off-topic", "বিষয়বহির্ভূত", "Off topic"),
            Reason("privacy", "ব্যক্তিগত তথ্য", "Personal information"),
        ),
    ),
    "hide": (
        True,
        (
            Reason("reported-spam", "রিপোর্ট করা স্প্যাম", "Reported spam"),
            Reason("policy-violation", "নীতিমালা লঙ্ঘন", "Policy violation"),
            Reason("legal-request", "আইনি অনুরোধ", "Legal request"),
            Reason("privacy-pending", "গোপনীয়তার অভিযোগ, সিদ্ধান্তের অপেক্ষায়", "Privacy complaint, pending a decision"),
            Reason("safety-pending", "নিরাপত্তার অভিযোগ, সিদ্ধান্তের অপেক্ষায়", "Safety complaint, pending a decision"),
        ),
    ),
    "restore": (True, (Reason("hidden-in-error", "ভুলে লুকানো হয়েছিল", "Hidden in error"), Reason("complaint-resolved", "অভিযোগের নিষ্পত্তি হয়েছে", "Complaint resolved"))),
    "request_changes": (
        True,
        (
            Reason("remove-personal-info", "ব্যক্তিগত তথ্য সরান", "Remove personal information"),
            Reason("add-detail", "আরও বিস্তারিত লিখুন", "Add more detail"),
            Reason("fix-language", "ভাষা বা বানান ঠিক করুন", "Fix language or spelling"),
            Reason("wrong-destination", "গন্তব্য বা মাস ঠিক করুন", "Check the destination or month"),
        ),
    ),
    "reopen": (
        True,
        (
            Reason("rejected-in-error", "ভুলে বাতিল হয়েছিল", "Rejected in error"),
            Reason("author-corrected", "লেখক সংশোধন করেছেন", "Author corrected the problem"),
        ),
    ),
    "report_resolution": (
        True,
        (
            Reason("looking", "পর্যালোচনা শুরু", "Start review"),
            Reason("report-confirmed", "ব্যবস্থা নেওয়া হয়েছে", "Action taken"),
            Reason("report-dismissed", "প্রত্যাখ্যাত", "Dismissed"),
            Reason("duplicate-report", "একই অভিযোগ আগেই নিষ্পত্তি হয়েছে", "Already handled"),
            Reason("ownership-verified", "মালিকানা যাচাই হয়েছে", "Ownership verified"),
            Reason("ownership-not-verified", "মালিকানা যাচাই হয়নি", "Ownership could not be verified"),
        ),
    ),
    # Verification application (sign-up form 6.2). The applicant sees the label, never the internal note.
    "verification_reject": (
        True,
        (
            Reason("document-not-genuine", "নথি আসল মনে হয়নি", "Document does not look genuine"),
            Reason("details-mismatch", "তথ্য নথির সাথে মেলেনি", "Details do not match the document"),
            Reason("face-mismatch", "সেলফি নথির ছবির সাথে মেলেনি", "Face does not match the document"),
            Reason("under-18", "বয়স ১৮-এর কম", "Under 18"),
            Reason("duplicate-account", "আরেকটি অ্যাকাউন্ট আছে", "Duplicate account"),
            Reason("fake-document", "জাল নথি", "Fake document"),
            Reason("use-new-form", "নতুন আবেদন ফর্মে আবার আবেদন করুন", "Apply again with the new form"),
            Reason("other", "অন্য কারণ", "Other"),
        ),
    ),
    "verification_clarify": (
        True,
        (
            Reason("blurry-photo", "ছবি ঝাপসা", "Blurry photo"),
            Reason("glare", "ছবিতে আলোর ঝলক", "Glare on the photo"),
            Reason("missing-back", "নথির পেছনের ছবি নেই", "Back side missing"),
            Reason("selfie-code-not-visible", "সেলফিতে কোড বা ইঙ্গিত দেখা যাচ্ছে না", "Selfie code or gesture not visible"),
            Reason("details-check", "তথ্যগুলো আবার মিলিয়ে দেখুন", "Check your details against the document"),
            Reason("other", "অন্য কারণ", "Other"),
        ),
    ),
    # Community (Docs/Backend/Community-Backend.md 5.4.1). Publish, reject, hide and restore use the groups above.
    "community_delete": (
        True,
        (
            Reason("policy-violation", "নীতিমালা লঙ্ঘন", "Policy violation"),
            Reason("spam", "স্প্যাম", "Spam"),
            Reason("harassment", "হয়রানি", "Harassment"),
            Reason("privacy", "ব্যক্তিগত তথ্য", "Personal information"),
            Reason("unsafe-information", "বিপজ্জনক ভুল তথ্য", "Unsafe or false information"),
            Reason("legal-request", "আইনি অনুরোধ", "Legal request"),
        ),
    ),
    "community_mute": (
        True,
        (
            Reason("spam", "স্প্যাম", "Spam"),
            Reason("harassment", "হয়রানি", "Harassment"),
            Reason("repeated-off-topic", "বারবার বিষয়বহির্ভূত লেখা", "Repeatedly off topic"),
            Reason("policy-violation", "নীতিমালা লঙ্ঘন", "Policy violation"),
        ),
    ),
    "community_unmute": (True, (Reason("muted-in-error", "ভুলে নীরব করা হয়েছিল", "Muted in error"), Reason("resolved", "সমস্যার সমাধান হয়েছে", "Resolved"))),
    "community_remove_member": (
        True,
        (
            Reason("policy-violation", "নীতিমালা লঙ্ঘন", "Policy violation"),
            Reason("harassment", "হয়রানি", "Harassment"),
            Reason("spam", "স্প্যাম", "Spam"),
            Reason("not-a-group-member", "এই দলের কেউ নন", "Not part of this group"),
        ),
    ),
    "community_approve_join": (True, (Reason("known-member", "পরিচিত ব্যক্তি", "Known to the group"), Reason("meets-policy", "নীতিমালা মেনে চলে", "Meets the policy"))),
    "community_reject_join": (
        True,
        (
            Reason("not-known", "আমরা এই ব্যক্তিকে চিনি না", "We do not know this person"),
            Reason("group-closed", "এখন নতুন সদস্য নেওয়া হচ্ছে না", "Not taking new members"),
            Reason("policy-violation", "নীতিমালা লঙ্ঘন", "Policy violation"),
        ),
    ),
    "community_archive": (
        True,
        (
            Reason("no-longer-needed", "আর প্রয়োজন নেই", "No longer needed"),
            Reason("inactive", "নিষ্ক্রিয়", "Inactive"),
            Reason("policy-violation", "নীতিমালা লঙ্ঘন", "Policy violation"),
        ),
    ),
    # Guidance only: the forms for these take the moderator's own words.
    "enforcement": (False, (Reason("policy-violation", "নীতিমালা লঙ্ঘন", "Policy violation"), Reason("legal-request", "আইনি অনুরোধ", "Legal request"))),
}

# Which group a review decision uses.
DECISION_GROUP = {
    "PUBLISH": "publish",
    "REJECT": "reject",
    "HIDE": "hide",
    "RESTORE": "restore",
    "REQUEST_CHANGES": "request_changes",
    "REOPEN": "reopen",
}


def codes(group: str) -> frozenset[str]:
    return frozenset(reason.code for reason in GROUPS[group][1])


def is_valid(group: str, code: str) -> bool:
    strict, _ = GROUPS[group]
    return code in codes(group) if strict else True


def review_decision_label(code: str | None) -> dict[str, str] | None:
    """The sentence staff chose for a review decision, in both languages, for the author (#160).

    Looks in the review decision groups; a code no longer listed (an old decision) falls back to the code itself.
    """
    if not code:
        return None
    for group in DECISION_GROUP.values():
        found = next((r for r in GROUPS[group][1] if r.code == code), None)
        if found is not None:
            return {"code": found.code, "bn": found.bn, "en": found.en}
    return {"code": code, "bn": code, "en": code}


def catalogue() -> dict[str, object]:
    return {
        group: {"strict": strict, "reasons": [{"code": r.code, "bn": r.bn, "en": r.en} for r in reasons]}
        for group, (strict, reasons) in GROUPS.items()
    }
