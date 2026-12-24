"""Every university in Bangladesh for the Verified Member student step.

0023 seeded a starter list of 40 institutions. This adds every other university: the University Grants
Commission lists of public and private universities (ugc-universities.gov.bd, read 21 December 2026), plus
the international universities and degree-granting public institutes on Wikipedia's "List of universities
in Bangladesh". Bangla names come from the Bengali Wikipedia article; where there is none, name_bn stays
NULL and the app shows the English name. email_domain is the university's own web domain, used only to
accept a student email address as academic; it never refuses one.

Left out on purpose: The University of Comilla (shut since 2006) and University of Skill Enrichment and
Technology (closed 29 September 2026), both by UGC; proposed universities that do not exist yet.

Universities already seeded by 0023 keep their rows and names (verification cases point at them).
Rows go in with ON CONFLICT DO NOTHING, so a university staff added by hand is left as it is.
"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0033_all_universities"
down_revision: str | None = "0032_chat_media_polls"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# (name_en, name_bn, email_domain); every row is kind UNIVERSITY.
UNIVERSITIES: list[tuple[str, str | None, str | None]] = [
    # Public universities
    ("Aviation And Aerospace University", "অ্যাভিয়েশন অ্যান্ড অ্যারোস্পেস বিশ্ববিদ্যালয়, বাংলাদেশ", "aaub.edu.bd"),
    ("Bangladesh Maritime University", "বাংলাদেশ মেরিটাইম বিশ্ববিদ্যালয়", "bmu.edu.bd"),
    ("Bangladesh Medical University", "বাংলাদেশ মেডিক্যাল বিশ্ববিদ্যালয়", "bmu.ac.bd"),
    ("Bangladesh University of Textiles", "বাংলাদেশ টেক্সটাইল বিশ্ববিদ্যালয়", "butex.edu.bd"),
    ("Chandpur Science and Technology University", "চাঁদপুর বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "cstu.ac.bd"),
    ("Chittagong Medical University", "চট্টগ্রাম মেডিকেল বিশ্ববিদ্যালয়", "cmu.edu.bd"),
    ("Chittagong Veterinary and Animal Sciences University", "চট্টগ্রাম ভেটেরিনারি ও এনিম্যাল সাইন্সেস বিশ্ববিদ্যালয়", "cvasu.ac.bd"),
    ("Dhaka Central University", "ঢাকা সেন্ট্রাল ইউনিভার্সিটি", "dcu.ac.bd"),
    ("Dhaka University of Engineering & Technology", "ঢাকা প্রকৌশল ও প্রযুক্তি বিশ্ববিদ্যালয়, গাজীপুর", "duet.ac.bd"),
    ("Gazipur Agricultural University", "গাজীপুর কৃষি বিশ্ববিদ্যালয়", "gau.edu.bd"),
    ("Gopalganj Science & Technology University", "গোপালগঞ্জ বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "gstu.edu.bd"),
    ("Hajee Mohammad Danesh Science & Technology University", "হাজী মোহাম্মদ দানেশ বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "hstu.ac.bd"),
    ("Hobiganj Agricultural University", "হবিগঞ্জ কৃষি বিশ্ববিদ্যালয়", "hau.ac.bd"),
    ("Jamalpur Science & Technology University", "জামালপুর বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "jstu.ac.bd"),
    ("Jatiya Kabi Kazi Nazrul Islam University", "জাতীয় কবি কাজী নজরুল ইসলাম বিশ্ববিদ্যালয়", "jkkniu.edu.bd"),
    ("Jessore University of Science & Technology", "যশোর বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "just.edu.bd"),
    ("Khulna Agricultural University", "খুলনা কৃষি বিশ্ববিদ্যালয়", "kau.edu.bd"),
    ("Khulna Medical University", "খুলনা মেডিক্যাল বিশ্ববিদ্যালয়", "shmu.ac.bd"),
    ("Kishoreganj University", "কিশোরগঞ্জ বিশ্ববিদ্যালয়", "bsmru.ac.bd"),
    ("Kurigram Agricultural University", "কুড়িগ্রাম কৃষি বিশ্ববিদ্যালয়", "kuriau.edu.bd"),
    ("Lakshmipur Science & Technology University", "লক্ষ্মীপুর বিশ্ববিদ্যালয়", None),
    ("Mawlana Bhashani Science & Technology University", "মাওলানা ভাসানী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "mbstu.ac.bd"),
    ("Meherpur University", "মেহেরপুর বিশ্ববিদ্যালয়", "mum.ac.bd"),
    ("Military Institute of Science and Technology", "মিলিটারি ইনস্টিটিউট অব সায়েন্স অ্যান্ড টেকনোলজি", "mist.ac.bd"),
    ("Naogaon University", "নওগাঁ বিশ্ববিদ্যালয়", "nau.ac.bd"),
    ("Narayanganj Science and Technology University", "নারায়ণগঞ্জ বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", None),
    ("Netrokona University", "নেত্রকোণা বিশ্ববিদ্যালয়", "neu.ac.bd"),
    ("Noakhali Science & Technology University", "নোয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "nstu.edu.bd"),
    ("Pabna University of Science and Technology", "পাবনা বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "pust.ac.bd"),
    ("Patuakhali Science And Technology University", "পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "pstu.ac.bd"),
    ("Pirojpur Science & Technology University", "পিরোজপুর বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "prstu.ac.bd"),
    ("Rabindra University", "রবীন্দ্র বিশ্ববিদ্যালয়, বাংলাদেশ", "rub.ac.bd"),
    ("Rajshahi Medical University", "রাজশাহী মেডিকেল বিশ্ববিদ্যালয়", "rmu.edu.bd"),
    ("Rangamati Science and Technology University", "রাঙ্গামাটি বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "rmstu.edu.bd"),
    ("Satkhira University of Science and Technology", "সাতক্ষীরা বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", None),
    ("Shariatpur Agricultural University", None, None),
    ("Sher-e-Bangla Agricultural University", "শেরেবাংলা কৃষি বিশ্ববিদ্যালয়", "sau.edu.bd"),
    ("Sunamganj Science and Technology University", "সুনামগঞ্জ বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "sstu.ac.bd"),
    ("Sylhet Agricultural University", "সিলেট কৃষি বিশ্ববিদ্যালয়", "sau.ac.bd"),
    ("Sylhet Medical University", "সিলেট মেডিকেল বিশ্ববিদ্যালয়", "bsfmmu.edu.bd"),
    ("Thakurgaon University", "ঠাকুরগাঁও বিশ্ববিদ্যালয়", None),
    ("University of Barishal", "বরিশাল বিশ্ববিদ্যালয়", "bu.ac.bd"),
    ("University of Bogura", "বগুড়া বিশ্ববিদ্যালয়", "ub.ac.bd"),
    ("University of Frontier Technology", "ইউনিভার্সিটি অব ফ্রন্টিয়ার টেকনোলজি, বাংলাদেশ", "uftb.ac.bd"),
    # Private universities
    ("Ahsania Mission University of Science and Technology", None, "amust.ac.bd"),
    ("America Bangladesh University", None, None),
    ("Anwer Khan Modern University", None, "akmu.edu.bd"),
    ("ASA University Bangladesh", "আশা বিশ্ববিদ্যালয় বাংলাদেশ", "asaub.edu.bd"),
    ("Asian University of Bangladesh", "এশিয়ান ইউনিভার্সিটি অব বাংলাদেশ", "aub.ac.bd"),
    ("Atish Dipankar University of Science & Technology", "অতীশ দীপঙ্কর বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "adust.edu.bd"),
    ("Bandarban University", "বান্দরবান বিশ্ববিদ্যালয়", "bubban.ac.bd"),
    ("Bangladesh Army International University of Science & Technology", "বাংলাদেশ সেনাবাহিনী আন্তর্জাতিক বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়, কুমিল্লা", "baiust.ac.bd"),
    ("Bangladesh Army University of Engineering and Technology", "বাংলাদেশ সেনাবাহিনী প্রকৌশল ও প্রযুক্তি বিশ্ববিদ্যালয়", "bauet.ac.bd"),
    ("Bangladesh Army University of Science and Technology, Khulna", "বাংলাদেশ সেনাবাহিনী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়, সৈয়দপুর", "baustkhulna.ac.bd"),
    ("Bangladesh Army University of Science and Technology, Saidpur", "বাংলাদেশ সেনাবাহিনী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়, সৈয়দপুর", "baust.edu.bd"),
    ("Bangladesh Islami University", "বাংলাদেশ ইসলামী বিশ্ববিদ্যালয়", "biu.ac.bd"),
    ("Bangladesh University", "বাংলাদেশ ইউনিভার্সিটি", "bu.edu.bd"),
    ("Bangladesh University of Business & Technology", "বাংলাদেশ ইউনিভার্সিটি অব বিজনেস অ্যান্ড টেকনোলজি", "bubt.edu.bd"),
    ("Bangladesh University of Health Sciences", "বাংলাদেশ ইউনিভার্সিটি অব হেল্‌থ সায়েন্সেস", "buhs.ac.bd"),
    ("BGC Trust University Bangladesh", "বিজিসি ট্রাস্ট বিশ্ববিদ্যালয় বাংলাদেশ", "bgctub.ac.bd"),
    ("BGMEA University of Fashion & Technology", "বিজিএমইএ ইউনিভার্সিটি অব ফ্যাশন অ্যান্ড টেকনোলজি", "buft.edu.bd"),
    ("Brahmaputra International University", "ব্রহ্মপুত্র ইন্টারন্যাশনাল ইউনিভার্সিটি", "briu.ac.bd"),
    ("Britannia University", "ব্রিটানিয়া বিশ্ববিদ্যালয়", "britannia.edu.bd"),
    ("Canadian University of Bangladesh", "কানাডিয়ান ইউনিভার্সিটি অব বাংলাদেশ", "cub.edu.bd"),
    ("CCN University of Science & Technology", "সিসিএন বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "ccnust.ac.bd"),
    ("Central University of Science and Technology", "সেন্ট্রাল ইউনিভার্সিটি অব সায়েন্স অ্যান্ড টেকনোলজি", "cust.ac.bd"),
    ("Central Women's University", "সেন্ট্রাল উইমেন্স ইউনিভার্সিটি", "cwu.edu.bd"),
    ("Chattogram BGMEA University of Fashion and Technology", None, "cbuft.edu.bd"),
    ("Chittagong Independent University", "চিটাগং ইনডিপেন্ডেন্ট ইউনিভার্সিটি", "ciu.edu.bd"),
    ("City University", "সিটি ইউনিভার্সিটি", "cityuniversity.ac.bd"),
    ("Cox's Bazar International University", "কক্সবাজার ইন্টারন্যাশনাল ইউনিভার্সিটি", "cbiu.ac.bd"),
    ("Dhaka International University", "ঢাকা ইন্টারন্যাশনাল ইউনিভার্সিটি", None),
    ("Dr. Momtaz Begum University of Science and Technology", None, "must.ac.bd"),
    ("East Delta University", "ইস্ট ডেল্টা বিশ্ববিদ্যালয়", "eastdelta.edu.bd"),
    ("Eastern University", "ইস্টার্ন ইউনিভার্সিটি", "easternuni.edu.bd"),
    ("Eco University of Science and Technology", None, None),
    ("European University of Bangladesh", "ইউরোপিয়ান ইউনিভার্সিটি অব বাংলাদেশ", "eub.edu.bd"),
    ("Exim Bank Agricultural University", "এক্সিম ব্যাংক কৃষি বিশ্ববিদ্যালয় বাংলাদেশ", "ebaub.edu.bd"),
    ("Fareast International University", "ফারইস্ট ইন্টারন্যাশনাল ইউনিভার্সিটি", "fiu.edu.bd"),
    ("Feni University", "ফেনী বিশ্ববিদ্যালয়", "feniuniversity.ac.bd"),
    ("First Capital University of Bangladesh", "ফার্স্ট ক্যাপিটাল ইউনিভার্সিটি অব বাংলাদেশ", "fcub.edu.bd"),
    ("German University Bangladesh", "জার্মান বিশ্ববিদ্যালয় বাংলাদেশ", "gub.edu.bd"),
    ("Global University Bangladesh", "গ্লোবাল ইউনিভার্সিটি বাংলাদেশ", "globaluniversity.edu.bd"),
    ("Gono Bishwabidyalay", "গণ বিশ্ববিদ্যালয়", "gonouniversity.edu.bd"),
    ("Grameen University", "গ্রামীণ ইউনিভার্সিটি", None),
    ("Green University of Bangladesh", "গ্রিন ইউনিভার্সিটি অব বাংলাদেশ", "green.edu.bd"),
    ("Hamdard University Bangladesh", "হামদর্দ বিশ্ববিদ্যালয় বাংলাদেশ", "hamdarduniversity.edu.bd"),
    ("IBAIS University", "ইবাইস ইউনিভার্সিটি", "ibaisuniv.edu.bd"),
    ("International Islami University of Science and Technology Bangladesh", None, "iiustb.ac.bd"),
    ("International Islamic University Chittagong", "আন্তর্জাতিক ইসলামী বিশ্ববিদ্যালয় চট্টগ্রাম", "iiuc.ac.bd"),
    ("International Standard University", "ইন্টারন্যাশনাল স্ট্যান্ডার্ড ইউনিভার্সিটি", "isu.ac.bd"),
    ("International University of Business Agriculture & Technology", "ইন্টারন্যাশনাল ইউনিভার্সিটি অব বিজনেস এগ্রিকালচার অ্যান্ড টেকনোলজি", "iubat.edu"),
    ("Ishakha International University", "ঈশা খাঁ ইন্টারন্যাশনাল ইউনিভার্সিটি", "ishakha.edu.bd"),
    ("Justice Abu Zafar Siddiquie Science and Technology University", None, None),
    ("Khulna Khan Bahadur Ahsanullah University", "খুলনা খান বাহাদুর আহ্‌ছানউল্লা বিশ্ববিদ্যালয়", "kkbau.ac.bd"),
    ("Khwaja Yunus Ali University", "খাজা ইউনুস আলী বিশ্ববিদ্যালয়", "kyau.edu.bd"),
    ("Lalon University of Science and Arts", None, "lusa.ac.bd"),
    ("Leading University", "লিডিং ইউনিভার্সিটি", "lus.ac.bd"),
    ("Manarat International University", "মানারাত ইন্টারন্যাশনাল ইউনিভার্সিটি", "manarat.ac.bd"),
    ("Metropolitan University", "মেট্রোপলিটন ইউনিভার্সিটি, সিলেট", "metrouni.edu.bd"),
    ("Microland University of Science and Technology", None, "microlanduniversity.org"),
    ("N.P.I University of Bangladesh", "এনপিআই ইউনিভার্সিটি অব বাংলাদেশ", "npiub.edu.bd"),
    ("North Bengal International University", "নর্থ বেঙ্গল ইন্টারন্যাশনাল ইউনিভার্সিটি", "nbiu.edu.bd"),
    ("North East University Bangladesh", "নর্থ ইস্ট ইউনিভার্সিটি বাংলাদেশ", "neub.edu.bd"),
    ("North Western University", "নর্থ ওয়েস্টার্ন বিশ্ববিদ্যালয়, বাংলাদেশ", "nwu.ac.bd"),
    ("Northern University Bangladesh", "নর্দান ইউনিভার্সিটি বাংলাদেশ", "nub.ac.bd"),
    ("Northern University of Business & Technology", "নর্দান ইউনিভার্সিটি অব বিজনেস অ্যান্ড টেকনোলোজি খুলনা", "nubtkhulna.ac.bd"),
    ("Notre Dame University Bangladesh", "নটর ডেম বিশ্ববিদ্যালয় বাংলাদেশ", "ndub.edu.bd"),
    ("Port City International University", "পোর্ট সিটি ইন্টারন্যাশনাল ইউনিভার্সিটি", "portcity.edu.bd"),
    ("Premier University", "প্রিমিয়ার ইউনিভার্সিটি", "puc.ac.bd"),
    ("Presidency University", "প্রেসিডেন্সি ইউনিভার্সিটি", "presidency.edu.bd"),
    ("Prime University", "প্রাইম বিশ্ববিদ্যালয়", "primeuniversity.edu.bd"),
    ("Primeasia University", "প্রাইম এশিয়া বিশ্ববিদ্যালয়", "primeasia.edu.bd"),
    ("Pundra University of Science & Technology", "পুণ্ড্র ইউনিভার্সিটি অব সায়েন্স অ্যান্ড টেকনোলজি", "pundrauniversity.ac.bd"),
    ("Queens University", "কুইন্স বিশ্ববিদ্যালয়", "queensuniversity.edu.bd"),
    ("R. P. Shaha University", "রণদা প্রসাদ সাহা বিশ্ববিদ্যালয়", "rpsu.edu.bd"),
    ("R.T.M Al-Kabir Technical University", None, "rtm-aktu.edu.bd"),
    ("Rabindra Maitree University", "রবীন্দ্র মৈত্রী বিশ্ববিদ্যালয়", "rmu.ac.bd"),
    ("Rajshahi Science & Technology University", "রাজশাহী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়", "rstu.edu.bd"),
    ("Royal University of Dhaka", "রয়্যাল ইউনিভার্সিটি অব ঢাকা", "royal.edu.bd"),
    ("Rupayan A.K.M Shamsuzzoha University", None, None),
    ("Shah Makhdum Management University", None, None),
    ("Shanto-Mariam University of Creative Technology", "শান্ত-মারিয়াম ইউনিভার্সিটি অব ক্রিয়েটিভ টেকনোলজি", "smuct.ac.bd"),
    ("Sonargaon University", "সোনারগাঁও বিশ্ববিদ্যালয়", "su.edu.bd"),
    ("Southeast University", "সাউথইস্ট ইউনিভার্সিটি", "seu.edu.bd"),
    ("Southern University Bangladesh", "সাউদার্ন ইউনিভার্সিটি বাংলাদেশ", "southern.edu.bd"),
    ("Stamford University Bangladesh", "স্টামফোর্ড বিশ্ববিদ্যালয় বাংলাদেশ", "stamforduniversity.edu.bd"),
    ("State University of Bangladesh", "স্টেট ইউনিভার্সিটি অব বাংলাদেশ", "sub.ac.bd"),
    ("Sylhet International University", "সিলেট ইন্টারন্যাশনাল ইউনিভার্সিটি", "siu.edu.bd"),
    ("Tagore University of Creative Arts", "রবীন্দ্র সৃজনকলা বিশ্ববিদ্যালয়", "tuca.edu.bd"),
    ("Teesta University", None, "teestauniversity.ac.bd"),
    ("The Millennium University", "দ্য মিলেনিয়াম ইউনিভার্সিটি", "themillenniumuniversity.edu.bd"),
    ("The People's University of Bangladesh", "দ্য পিপলস ইউনিভার্সিটি অব বাংলাদেশ", "pub.ac.bd"),
    ("Times University", None, "timesuniversitybd.com"),
    ("Trust University", None, "trustuniversity.edu.bd"),
    ("University of Asia Pacific", "ইউনিভার্সিটি অব এশিয়া প্যাসিফিক", "uap-bd.edu"),
    ("University of Brahmanbaria", None, "uob.edu.bd"),
    ("University of Creative Technology", "ইউনিভার্সিটি অব ক্রিয়েটিভ টেকনোলজি, চট্টগ্রাম", "uctc.edu.bd"),
    ("University of Development Alternative", "ইউনিভার্সিটি অব ডেভেলপমেন্ট অল্টারনেটিভ", "uoda.edu.bd"),
    ("University of Global Village", "ইউনিভার্সিটি অব গ্লোবাল ভিলেজ", "ugv.edu.bd"),
    ("University of Information Technology & Sciences", "ইউনিভার্সিটি অব ইনফরমেশন টেকনোলজি অ্যান্ড সায়েন্সেস", "uits.edu.bd"),
    ("University of Scholars", "ইউনিভার্সিটি অব স্কলার্স", "ius.edu.bd"),
    ("University of Science & Technology Chittagong", "ইউনিভার্সিটি অব সায়েন্স অ্যান্ড টেকনোলজি চিটাগাং", "ustc.edu.bd"),
    ("University of South Asia", "ইউনিভার্সিটি অব সাউথ এশিয়া", "southasiauni.ac.bd"),
    ("Uttara University", "উত্তরা ইউনিভার্সিটি", "uttarauniversity.edu.bd"),
    ("Varendra University", "বরেন্দ্র বিশ্ববিদ্যালয়", "vu.edu.bd"),
    ("Victoria University of Bangladesh", "ভিক্টোরিয়া ইউনিভার্সিটি অব বাংলাদেশ", "vub.edu.bd"),
    ("World University of Bangladesh", "ওয়ার্ল্ড ইউনিভার্সিটি অব বাংলাদেশ", "wub.edu.bd"),
    ("Z.H Sikder University of Science & Technology", None, "zhsust.edu.bd"),
    ("ZNRF University of Management Sciences", None, "zums.edu.bd"),
    # International universities
    ("Asian University for Women", "এশিয়ান ইউনিভার্সিটি ফর উইমেন", "asian-university.org"),
]


def _id(name_en: str) -> uuid.UUID:
    return uuid.uuid5(uuid.NAMESPACE_URL, f"abhijatri:institution:{name_en}")  # same scheme as 0023


def upgrade() -> None:
    institutions = sa.table(
        "institutions", sa.column("id", sa.UUID()), sa.column("name_en", sa.String()), sa.column("name_bn", sa.String()),
        sa.column("kind", sa.String()), sa.column("email_domain", sa.String()), sa.column("active", sa.Boolean()),
    )
    rows = [
        {"id": _id(name_en), "name_en": name_en, "name_bn": name_bn, "kind": "UNIVERSITY", "email_domain": domain, "active": True}
        for name_en, name_bn, domain in UNIVERSITIES
    ]
    op.execute(postgresql.insert(institutions).values(rows).on_conflict_do_nothing(index_elements=["name_en"]))


def downgrade() -> None:
    # Only rows this migration made (by their derived ids); cases pointing at them keep institution_other via SET NULL.
    institutions = sa.table("institutions", sa.column("id", sa.UUID()))
    op.execute(sa.delete(institutions).where(institutions.c.id.in_([_id(name_en) for name_en, _, _ in UNIVERSITIES])))
