"""The automatic lines in a tour's chat, in Bangla and English (B-06, #235).

``chat_messages.body`` keeps the English sentence, for new lines and for those written before this module. Reading
a line recognises its sentence and gives both languages, so old tours need no data change, and account deletion has
one place to take a name out of (``NAMED``).
"""

import re
from collections.abc import Iterable

from app.auth.validation import DELETED_MEMBER

# code: (Bangla, English). An English sentence is never edited once live: stored lines are recognised by it. To reword
# one, add a new code and keep the old sentence here for reading.
LINES: dict[str, tuple[str, str]] = {
    "TRIP_CREATED": ("ট্রিপ তৈরি হয়েছে। আমন্ত্রণের লিংক পাঠিয়ে বন্ধুদের ডাকুন।", "Trip created. Share an invite link with your friends."),
    "DATE_POLL_OPEN": ("তারিখ নিয়ে ভোট চলছে। যেসব তারিখে আপনার সুবিধা, সেগুলোতে ভোট দিন।", "A date poll is open. Vote for the dates that work for you."),
    "SOS_RAISED": ("{name} SOS পাঠিয়েছেন। নিরাপত্তা ট্যাব দেখুন।", "SOS raised by {name}. Check the Safety tab."),
    "KEY_DETAILS_CHANGED": (
        "গুরুত্বপূর্ণ তথ্য বদলেছে: {fields}। ৭২ ঘণ্টার মধ্যে ট্যুর ছাড়লে কোনো দাগ পড়বে না।",
        "Key details changed: {fields}. You can leave within 72 hours without any mark.",
    ),
    "MEMBER_JOINED": ("{name} ট্যুরে যোগ দিয়েছেন।", "{name} joined the tour."),
    "MEMBER_LEFT": ("{name} ট্যুর ছেড়েছেন।", "{name} left the tour."),
    "CONFIRMED": ("ট্যুর নিশ্চিত হয়েছে। আলোচনা, বাজেট ও নিরাপত্তা এখন খোলা।", "The tour is confirmed. Discussion, budget and safety are open."),
    "CANCELLED": ("ট্যুরটি বাতিল হয়েছে।", "The tour was cancelled."),
    "CANCELLED_BY_STAFF": ("ট্যুরটি বাতিল হয়েছে। অভিযাত্রী এটি বাতিল করেছে।", "The tour was cancelled. Cancelled by Abhijatri."),
    "STARTED": ("ট্যুর শুরু হয়েছে। যাত্রা নিরাপদ হোক!", "The tour has started. Have a safe trip!"),
    "COMPLETED": ("ট্যুর শেষ হয়েছে। আলোচনা আরও ৯০ দিন পড়া যাবে।", "The tour is complete. The discussion stays readable for 90 days."),
}
NAMED = tuple(code for code, (_, english) in LINES.items() if "{name}" in english)

# What a key change can name (service._apply_fields). Lines from before #235 hold the field name itself.
FIELDS: dict[str, tuple[str, str]] = {
    "destinations": ("গন্তব্য", "destinations"),
    "end_date": ("শেষের তারিখ", "end date"),
    "max_members": ("সর্বোচ্চ সদস্য", "maximum group size"),
    "min_members": ("ন্যূনতম সদস্য", "minimum group size"),
    "policy": ("কারা যেতে পারবেন", "who can join"),
    "recruit_deadline": ("যোগ দেওয়ার শেষ সময়", "joining deadline"),
    "start_date": ("শুরুর তারিখ", "start date"),
}
_FIELD_BY_WORD = {word: pair for code, pair in FIELDS.items() for word in (code, pair[1])}
_NAMES = {DELETED_MEMBER: "মুছে ফেলা সদস্য", "Traveller": "একজন ভ্রমণকারী"}  # stand-ins for a name, not names


def _pattern(english: str) -> re.Pattern[str]:
    escaped = re.escape(english).replace(r"\{name\}", "(?P<name>.+)").replace(r"\{fields\}", "(?P<fields>.+)")
    return re.compile(escaped, re.DOTALL)


_PATTERNS = {code: _pattern(english) for code, (_, english) in LINES.items()}


def sentence(code: str, *, name: str = "", fields: Iterable[str] = ()) -> str:
    """The English sentence to store. An unknown code or field is a programming error and raises ``KeyError``."""
    return LINES[code][1].format(name=name, fields=", ".join(FIELDS[field][1] for field in sorted(fields)))


def both(body: str | None) -> tuple[str, str] | None:
    """A stored line as (Bangla, English), or ``None`` when it is not one of ours."""
    for code, pattern in _PATTERNS.items():
        match = pattern.fullmatch(body or "")
        if match is None:
            continue
        found = match.groupdict()
        name = found.get("name", "")
        words = [_FIELD_BY_WORD.get(word, (word, word)) for word in found["fields"].split(", ")] if "fields" in found else []
        bangla, english = LINES[code]
        return (
            bangla.format(name=_NAMES.get(name, name), fields=", ".join(word[0] for word in words)),
            english.format(name=name, fields=", ".join(word[1] for word in words)),
        )
    return None
