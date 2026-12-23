"""Regression checks through the API for earlier issues (local QA stack). One JSON line per executed case."""
import sys, os, json, uuid
from datetime import date, timedelta
sys.path.insert(0, os.environ["Q"] + "/automated-tests/api")
import qa
from qa import *
qa.Q = __import__("pathlib").Path(os.environ["QA"])
P = json.load(open(S / "state" / "personas23.json"))
qa.CATS = None
_rb = review_body
def review_body(**o):
    b = _rb(**o)
    if "consent_version" not in o: b["consent_version"] = "2026-10-01"
    return b
R = Rec("regression_api", kind="regression", module="Regression")
def cl(k):
    c = Client(); c.email = P[k]["email"]; r = c.login(c.email); c.uid = P[k]["uid"]
    if k in ("MOD", "SUP"):
        f = r.json()["mfa_factors"][0]["id"]; c.post("/auth/mfa/verify", {"factor_id": f, "code": totp_now(P[k]["totp"])}); c.fresh_csrf()
    return c
ver, org, mod = cl("VER"), cl("ORG"), cl("MOD")
# 151: blank title / note, visit in 1900, any consent version
ok_base = Client().post("/reviews/guest", review_body(destination_id=DEST["sylhet"]))
R.add("TC-REG-151z", "Control: a valid guest review", "Accepted (201)", code(ok_base), ok_base.status_code in (200, 201))
for tc, over, what in (("TC-REG-151a", {"title": "   "}, "blank title"), ("TC-REG-151b", {"visit_month": "1900-01-01"}, "visit in 1900"), ("TC-REG-151c", {"consent_version": "made-up-v9"}, "unknown consent version")):
    r = Client().post("/reviews/guest", review_body(destination_id=DEST["sylhet"], **over))
    R.add(tc, f"#151 Guest review with {what}", "Refused with 422", code(r), r.status_code == 422, issue="#151")
# 163: itinerary day 0
t = P["TOUR"]; it = org.get(f"/tours/{t}/itinerary"); ev = it.json().get("version", 1) if it.status_code == 200 else 1
r = org.put(f"/tours/{t}/itinerary", {"expected_version": ev, "items": [{"day": 0, "title": "শুরু", "time": "08:00"}]})
R.add("TC-REG-163", "#163 Itinerary item on day 0", "Refused with 422 (day starts at 1)", f"{code(r)} {r.text[:160]}", r.status_code == 422, issue="#163")
# 164: reviews feed of a destination that does not exist
r = Client().get(f"/destinations/{uuid.uuid4()}/reviews")
R.add("TC-REG-164", "#164 Reviews feed of a destination that doesn't exist", "404", code(r), r.status_code == 404, issue="#164")
# 152: staff queue paging
r = mod.get("/admin/moderation/tasks?limit=100") if True else None
if r.status_code == 404: r = mod.get("/admin/queue?limit=100")
b = r.json() if r.status_code == 200 else {}
R.add("TC-REG-152", "#152 Staff queue offers a next page", "Response carries a cursor / next / total", f"{code(r)} keys={list(b)[:8] if isinstance(b, dict) else type(b).__name__}", r.status_code == 200 and isinstance(b, dict) and any(k in b for k in ("next_cursor", "next", "total", "has_more", "next_offset")), issue="#152")
# 185 / 184 cost splitter (closed): receipt_object refused, duplicate names refused
L = P["LEDGER"]; V = ver.get(f"/ledgers/{L}").json(); parts = V.get("participants", []); me = next((x["id"] for x in parts if x.get("is_you")), parts[0]["id"])
r = ver.post(f"/ledgers/{L}/expenses", {"client_id": str(uuid.uuid4()), "description": "রসিদ পরীক্ষা", "category": "food", "amount": "50", "incurred_on": str(date.today()), "payers": [{"participant_id": me, "amount": "50"}], "split": {"method": "EQUAL", "entries": [{"participant_id": x["id"]} for x in parts]}, "receipt_object": "anything"})
R.add("TC-REG-185", "#185 Expense with a made-up receipt_object", "Refused (422 NOT_SUPPORTED)", f"{code(r)}", r.status_code == 422, issue="#185")
r = ver.post(f"/ledgers/{L}/participants", {"kind": "PLACEHOLDER", "label": "Rakib"})
R.add("TC-REG-184", "#184 Add a participant named like an existing one (Rakib)", "Refused with 409 DUPLICATE_NAME", f"{code(r)}", r.status_code == 409, issue="#184")
r = ver.post(f"/ledgers/{L}/participants", {"kind": "PLACEHOLDER", "label": "rakib "})
R.add("TC-REG-184b", "#184 Same name with other case and a trailing space (rakib )", "Refused with 409 DUPLICATE_NAME", f"{code(r)}", r.status_code == 409, issue="#184")
r = ver.post(f"/ledgers/{L}/expenses", {"client_id": str(uuid.uuid4()), "description": "কমা পরীক্ষা", "category": "food", "amount": "12,34", "incurred_on": str(date.today()), "payers": [{"participant_id": me, "amount": "12,34"}], "split": {"method": "EQUAL", "entries": [{"participant_id": x["id"]} for x in parts]}})
R.add("TC-REG-119", "#119 Amount 12,34 (comma as decimal mark)", "Refused, not saved as 1234", code(r), r.status_code == 422, issue="#119")
# 133 reply_count and blocked replies — skipped (needs block + recount); 137 Bangla DUPLICATE_CLIENT_ID text
cid = str(uuid.uuid4()); body = {"kind": "TIP", "title": "পুনরাবৃত্তি পরীক্ষা", "body": "একই client_id দুবার পাঠানো হলো।", "language": "BN", "client_id": cid}
a = ver.post(f"/communities/{P['DC_sajek']}/posts", body); b2 = ver.post(f"/communities/{P['DC_sajek']}/posts", {**body, "title": "অন্য শিরোনাম"})
msg = b2.json().get("error", {}).get("message", "") if b2.status_code >= 400 else ""
R.add("TC-REG-137", "#137 Same client_id sent twice with different content (Bangla message)", "409 with a message that does not talk about an expense", f"{a.status_code} then {code(b2)}: {msg}", b2.status_code == 409 and "খরচ" not in msg, issue="#137")
R.done()
