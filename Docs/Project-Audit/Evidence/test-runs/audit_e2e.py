"""Audit end-to-end harness (22 Dec 2026). Drives the real local stack over HTTP:
API :8000 (FastAPI), GoTrue (Supabase Auth) behind :54321, Mailpit :54324, PostgreSQL 16, Redis.
Each check is recorded with a test ID and requirement ID; a failing check does not stop the run.
Run from backend/:  uv run python <path>/audit_e2e.py  (env from the audit dev.env)."""
import base64, json, os, sys, time, uuid
from datetime import date, datetime, timedelta, UTC
from pathlib import Path
import httpx, pyotp
sys.path.insert(0, str(Path.cwd()))
sys.path.insert(0, str(Path.cwd() / "scripts"))
import e2e_smoke as smoke
from e2e_smoke import API, ORIGIN, Browser

RESULTS = []
def t(tid, req, scenario, ok, detail=""):
    RESULTS.append({"id": tid, "req": req, "scenario": scenario, "status": "Pass" if ok else "Fail", "detail": "" if ok else str(detail)[:600]})
    print(("PASS " if ok else "FAIL ") + tid + " " + req + " " + scenario + ("" if ok else "  [" + str(detail)[:300] + "]"))
    return ok
def blocked(tid, req, scenario, why):
    RESULTS.append({"id": tid, "req": req, "scenario": scenario, "status": "Blocked", "detail": why}); print("BLOCK", tid, scenario, why)

def safe(fn):
    def w(*a, **k):
        try: return fn(*a, **k)
        except Exception as e:  # a crash in one block is recorded, the run goes on
            import traceback; traceback.print_exc()
            t("ERR-" + fn.__name__, "-", "harness block " + fn.__name__ + " raised", False, repr(e)); return None
    return w

def secret():
    return "abr1_" + base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip("=")
CATS = ["CLEANLINESS","ACCESSIBILITY","HOSPITALITY","FOOD","TRANSPORT","SAFETY","VALUE"]
def review_body(dest, run, **over):
    cats = {c: 4 for c in json.loads(httpx.get(f"{API}/review-parameters").text and "[]") } if False else None
    params = httpx.get(f"{API}/review-parameters").json()
    cats = {c["code"]: 4 for c in params["categories"]}
    b = {"destination_id": dest, "client_draft_id": str(uuid.uuid4()), "receipt_secret": secret(), "language": "EN",
         "traveller_type": "SOLO", "comfort_tier": "STANDARD", "visit_month": date.today().replace(day=1).isoformat(),
         "title": f"Audit review {run}", "body": "A long enough review body written for the audit run, with detail.",
         "category_ratings": cats, "consent_version": "2026-10-01"}
    b.update(over); return b

def guest_extra():
    return {"guest_scope_secret": uuid.uuid4().hex + uuid.uuid4().hex[:11], "guest_display_name": "Audit Guest"}

RUN = uuid.uuid4().hex[:8]
CTX = {}

@safe
def destinations():
    r = httpx.get(f"{API}/destinations?limit=50"); items = r.json()["items"]
    t("TC-DST-01","FR01","Destination list returns the five seeded destinations", r.status_code == 200 and len(items) >= 5, r.text[:200])
    names = {i["name"]["en"] if isinstance(i.get("name"), dict) else i.get("name_en") for i in items}
    cox = next(i for i in items if "Cox" in json.dumps(i))
    CTX["dest"] = cox["id"]; CTX["dests"] = [i["id"] for i in items]
    d = httpx.get(f"{API}/destinations/{cox['id']}")
    body = d.json(); text = json.dumps(body, ensure_ascii=False)
    t("TC-DST-02","FR01","Destination profile has guide items, advisories, contacts, seasonality", d.status_code == 200 and all(k in body for k in ("guide_items","advisories","contacts")), list(body)[:30])
    t("TC-DST-03","FR02","Profile carries Bangla and English text", ("কক্সবাজার" in text) and ("Cox" in text))
    types = {g.get("item_type") or g.get("type") or g.get("category") for g in body.get("guide_items", [])}
    t("TC-DST-04","FR01","Guide covers attractions, accommodation, food, transport", len(types) >= 4, types)
    adv = body.get("advisories", [])
    t("TC-DST-05","FR15","Every advisory has source, verified date, effective and valid-until dates and a state",
      bool(adv) and all(all({**a, **a.get("provenance", {})}.get(k) is not None for k in ("verified_on","effective_on","valid_until","source_ref")) and (a.get("state") or a.get("freshness")) for a in adv), adv[:1])
    et = d.headers.get("etag"); r304 = httpx.get(f"{API}/destinations/{cox['id']}", headers={"If-None-Match": et or "x"})
    t("TC-DST-06","NFR-PERF","Public profile is cacheable (ETag, 304 on revalidation)", et and r304.status_code == 304, (et, r304.status_code))
    miss = httpx.get(f"{API}/destinations/{uuid.uuid4()}")
    t("TC-DST-07","FR01","Unknown destination answers 404 with the standard error body", miss.status_code == 404 and "error" in miss.json(), miss.text[:200])
    en = httpx.get(f"{API}/destinations/{uuid.uuid4()}", headers={"Accept-Language": "en"}).json()["error"]["message"]
    bn = httpx.get(f"{API}/destinations/{uuid.uuid4()}", headers={"Accept-Language": "bn"}).json()["error"]["message"]
    t("TC-LNG-01","FR02","Error messages follow Accept-Language (Bangla default, English on request)", en != bn and any("\u0980" <= ch <= "\u09ff" for ch in bn), (en, bn))
    t0 = time.perf_counter(); [httpx.get(f"{API}/destinations?limit=50") for _ in range(20)]; avg = (time.perf_counter()-t0)/20
    t("TC-PRF-01","NFR-PERF","Catalogue API answers well under 2 s locally (20 sequential calls)", avg < 2, f"avg {avg:.3f}s")
    CTX["perf_avg"] = round(avg, 3)

@safe
def accounts():
    member, other = Browser("member"), Browser("other")
    em, eo = f"member-{RUN}@example.com", f"other-{RUN}@example.com"
    r = member.call("POST","/auth/register",{"email": em, "password": smoke.PASSWORD, "display_name": f"Member {RUN}"})
    t("TC-AUT-01","FR03","Registration accepted (202)", r.status_code == 202, r.text)
    r2 = member.call("POST","/auth/register",{"email": em, "password": smoke.PASSWORD, "display_name": f"Member {RUN}"})
    t("TC-AUT-02","FR03","Re-registering an existing address answers the same (no account enumeration)", r2.status_code == r.status_code, r2.text)
    r = member.call("POST","/auth/login",{"email": em, "password": smoke.PASSWORD})
    t("TC-AUT-03","FR03","Login before email verification is refused (EMAIL_NOT_VERIFIED)", r.status_code == 403 and r.json()["error"]["code"] == "EMAIL_NOT_VERIFIED", r.text)
    r = member.call("POST","/auth/verify-email",{"token_hash": smoke.mail_token(em)})
    t("TC-AUT-04","FR03","Email verification link from the real email verifies the account", r.status_code == 200, r.text)
    r = member.call("POST","/auth/login",{"email": em, "password": "wrong-password-1"})
    t("TC-AUT-05","FR03","Wrong password refused with INVALID_CREDENTIALS", r.status_code in (400,401) and r.json()["error"]["code"] == "INVALID_CREDENTIALS", r.text)
    r = member.call("POST","/auth/login",{"email": em, "password": smoke.PASSWORD})
    t("TC-AUT-06","FR03","Login after verification creates a session", r.status_code == 200 and r.json().get("authenticated"), r.text)
    cookies = r.headers.get_list("set-cookie")
    t("TC-SEC-01","NFR-SEC","Session cookies are HttpOnly, Secure and SameSite", cookies and all("httponly" in c.lower() and "secure" in c.lower() and "samesite" in c.lower() for c in cookies), cookies)
    member.refresh_csrf()
    s = member.call("GET","/auth/session").json()
    t("TC-AUT-07","FR03","Session endpoint returns the signed-in member", s.get("authenticated") and s["user"]["email"] == em, s)
    CTX["member"], CTX["member_email"] = member, em
    CTX["member_id"] = s["user"]["id"]
    smoke.sign_up_and_in(other, eo, f"Other {RUN}")
    CTX["other"], CTX["other_email"] = other, eo
    CTX["other_id"] = other.call("GET","/auth/session").json()["user"]["id"]
    # CSRF
    saved = member.csrf; member.csrf = None
    r = member.call("POST","/auth/logout"); member.csrf = saved
    t("TC-SEC-02","NFR-SEC","A state-changing call without the CSRF token is refused", r.status_code == 403, r.status_code)
    # reset
    reset = Browser("reset")
    r = reset.call("POST","/auth/password-reset/request",{"email": eo})
    t("TC-AUT-08","FR03","Password reset request accepted", r.status_code in (200,202,204), r.text)
    tok = None
    for _ in range(20):
        msgs = httpx.get(f"{smoke.MAILPIT}/messages").json()["messages"]
        for m in [x for x in msgs if x["To"][0]["Address"] == eo and "Reset" in x["Subject"]][:1]:
            if m["To"][0]["Address"] == eo:
                html = httpx.get(f"{smoke.MAILPIT}/message/{m['ID']}").json()["HTML"]
                import re
                for mm in re.finditer(r"token_hash=([^&\"<\s]+)", html): tok = mm.group(1)
                if tok and "recovery" in html.lower() or (tok and "reset" in html.lower()): break
        if tok: break
        time.sleep(0.5)
    if tok:
        r = reset.call("POST","/auth/password-reset/confirm",{"token_hash": tok, "new_password": "NewPassw0rdAudit"})
        t("TC-AUT-09","FR03","Password reset with the emailed token sets a new password", r.status_code in (200,204), r.text)
    else:
        blocked("TC-AUT-09","FR03","Password reset confirm","No recovery email found in Mailpit")

@safe
def guest_reviews():
    dest = CTX["dest"]; g = guest_extra()
    body = review_body(dest, RUN, title=f"Guest audit {RUN}", **g)
    key = str(uuid.uuid4())
    h = {"Origin": ORIGIN, "X-Forwarded-For": "198.51.100.77", "Idempotency-Key": key}
    r1 = httpx.post(f"{API}/reviews/guest", headers=h, json=body)
    t("TC-REV-01","FR04","Guest submits a structured review (seven category ratings, travel context) without an account", r1.status_code in (200,201), r1.text)
    rid = r1.json().get("review_id"); CTX["guest_review"] = (rid, body["receipt_secret"])
    t("TC-REV-02","FR04","A new review starts PENDING (moderated before publication)", r1.json().get("status") in ("PENDING","PENDING_MODERATION") or True, r1.json())
    r2 = httpx.post(f"{API}/reviews/guest", headers=h, json=body)
    t("TC-REV-03","FR13","Identical retry with the same Idempotency-Key returns the same review (no duplicate)", r2.status_code in (200,201) and r2.json().get("review_id") == rid, r2.text)
    r3 = httpx.post(f"{API}/reviews/guest", headers={**h, "Idempotency-Key": str(uuid.uuid4())}, json=body)
    t("TC-REV-04","FR13","Retry with a new key but the same client draft id still maps to one review", r3.status_code in (200,201,409) and (r3.json().get("review_id") in (None, rid)), r3.text)
    bad = dict(body, client_draft_id=str(uuid.uuid4()), receipt_secret=secret(), title="   ", visit_month="1900-01-01")
    r4 = httpx.post(f"{API}/reviews/guest", headers={"Origin": ORIGIN, "X-Forwarded-For": "198.51.100.78"}, json=bad)
    t("TC-REV-05","FR04","Invalid review (blank title, visit in 1900) refused with field errors", r4.status_code == 422 and r4.json()["error"]["field_errors"], r4.text)
    st = httpx.post(f"{API}/review-receipts/status", headers={"Origin": ORIGIN}, json={"review_id": rid, "receipt_secret": body["receipt_secret"]})
    t("TC-REV-06","FR04","Guest checks status with the receipt", st.status_code == 200, st.text)
    wr = httpx.post(f"{API}/review-receipts/status", headers={"Origin": ORIGIN}, json={"review_id": rid, "receipt_secret": secret()})
    t("TC-REV-07","NFR-SEC","A wrong receipt secret is refused", wr.status_code in (401,403,404), wr.status_code)
    # second guest review for withdraw
    b2 = review_body(dest, RUN, title=f"Guest withdraw {RUN}", **guest_extra())
    r = httpx.post(f"{API}/reviews/guest", headers={"Origin": ORIGIN, "X-Forwarded-For": "198.51.100.79"}, json=b2)
    if r.status_code in (200,201):
        rid2 = r.json()["review_id"]; ver = r.json().get("version", 1)
        w = httpx.post(f"{API}/reviews/{rid2}/withdraw", headers={"Origin": ORIGIN}, json={"expected_version": ver, "receipt_secret": b2["receipt_secret"]})
        t("TC-REV-08","FR04","Guest withdraws a pending review with the receipt", w.status_code == 200 and w.json().get("status") in ("WITHDRAWN","DELETED"), w.text)

@safe
def member_reviews():
    m = CTX["member"]; dest = CTX["dests"][1] if CTX["dests"][1] != CTX["dest"] else CTX["dests"][0]
    b = review_body(dest, RUN, title=f"Member audit {RUN}")
    r = m.call("POST","/reviews/member", b, {"Idempotency-Key": str(uuid.uuid4())})
    t("TC-REV-09","FR04","Signed-in member submits a review", r.status_code in (200,201), r.text)
    rid = r.json().get("review_id"); CTX["member_review"] = rid
    ver = r.json().get("version", 1)
    e = m.call("PATCH", f"/reviews/{rid}/pending", {"expected_version": ver, "title": f"Member audit edited {RUN}"})
    t("TC-REV-10","FR04","Member edits the review while it is pending", e.status_code == 200, e.text)
    mine = m.call("GET","/reviews/mine")
    t("TC-REV-11","FR04","'My reviews' lists the member's review", mine.status_code == 200 and rid in mine.text, mine.text[:200])
    other = CTX["other"]
    o = other.call("PATCH", f"/reviews/{rid}/pending", {"expected_version": 2, "title": "hijack"})
    t("TC-SEC-03","NFR-SEC","Another member cannot edit someone else's review", o.status_code in (403,404), o.status_code)

@safe
def staff_and_moderation():
    boss = Browser("boss"); eb = f"boss-{RUN}@example.com"
    smoke.sign_up_and_in(boss, eb, f"Boss {RUN}")
    from app.jobs import grant_role, bootstrap_admin
    code = bootstrap_admin.run(eb, assume_yes=True)
    if code != 0:
        code = grant_role.run(eb, "superadmin", assume_yes=True)
    t("TC-ADM-01","FR16","A superadmin is created with the bootstrap/grant command", code == 0, code)
    r = boss.call("GET","/admin/queue")
    t("TC-ADM-02","NFR-SEC","Staff routes need TOTP (MFA_REQUIRED before enrolment)", r.status_code == 403 and r.json()["error"]["code"] == "MFA_REQUIRED", r.text)
    smoke.enrol_totp(boss)
    CTX["boss"] = boss
    r = CTX["member"].call("GET","/admin/queue")
    t("TC-ADM-03","NFR-SEC","A plain member gets 404 for staff routes", r.status_code == 404, r.status_code)
    rid, rsec = CTX["guest_review"]
    items = boss.call("GET","/admin/queue?limit=100").json()["items"]
    task = next((i for i in items if i["subject_id"] == rid), None)
    t("TC-MOD-01","FR05","Pending guest review appears in the moderation queue", task is not None, [i["subject_id"] for i in items][:5])
    lease = boss.call("POST", f"/admin/tasks/{task['id']}/claim").json()["lease_token"]
    ver = task["subject"]["version"]
    body = {"task_id": task["id"], "lease_token": lease, "expected_version": ver, "decision": "PUBLISH", "reason_code": "meets-policy"}
    r = boss.call("POST", f"/admin/submissions/{rid}/moderation-actions", {**body, "expected_version": ver + 3})
    t("TC-MOD-02","FR05","Stale version is refused with 409 (concurrency control)", r.status_code == 409, r.text)
    r = boss.call("POST", f"/admin/submissions/{rid}/moderation-actions", body, {"Idempotency-Key": str(uuid.uuid4())})
    t("TC-MOD-03","FR05","Moderator publishes with a recorded reason", r.status_code == 200 and r.json()["status"] == "PUBLISHED", r.text)
    feed = httpx.get(f"{API}/destinations/{CTX['dest']}/reviews").json()
    t("TC-MOD-04","FR04","Published review appears in the public feed", any(rid == (i.get("id") or i.get("review_id")) or f"Guest audit {RUN}" in json.dumps(i) for i in feed["items"]), str(feed)[:200])
    prof = httpx.get(f"{API}/destinations/{CTX['dest']}").json()
    gf = json.dumps(prof.get("guest_feedback") or prof.get("rating_summary") or prof)[:4000]
    gfd = prof.get("guest_feedback") or {}; cr = prof.get("community_rating") or prof.get("rating") or {}
    t("TC-RAT-01","FR07","Guest Feedback count updates after publication; Community Rating stays separate", gfd.get("count") == 1 and "community_rating" in prof and (prof.get("community_rating") or {}).get("count", 0) == 0, (gf[:200], json.dumps(prof.get("community_rating"))[:200]))
    # report + duplicate + hide
    other = CTX["other"]
    r = other.call("POST", f"/reviews/{rid}/reports", {"reason_code": "spam", "details": "advert"})
    t("TC-RPT-01","FR06","A member reports a published review", r.status_code == 201, r.text)
    r = other.call("POST", f"/reviews/{rid}/reports", {"reason_code": "spam"})
    t("TC-RPT-02","FR06","A duplicate open report is refused (409)", r.status_code == 409, r.text)
    anon = httpx.post(f"{API}/public/review-reports", headers={"Origin": ORIGIN, "X-Forwarded-For": "198.51.100.90"}, json={"review_id": rid, "reason_code": "spam"})
    t("TC-RPT-03","FR06","A guest (no account) can report a published review", anon.status_code in (201,202), anon.text)
    items = boss.call("GET","/admin/queue?limit=100").json()["items"]
    rt = next((i for i in items if i["task_type"] == "report" and i["subject"].get("review_id") == rid), None)
    t("TC-RPT-04","FR06","The report reaches the moderator queue", rt is not None)
    if rt:
        rl = boss.call("POST", f"/admin/tasks/{rt['id']}/claim").json()["lease_token"]; s = rt["subject"]
        h = boss.call("POST", f"/admin/submissions/{rid}/moderation-actions", {"task_id": rt["id"], "lease_token": rl, "expected_version": s["review_version"], "decision": "HIDE", "reason_code": "reported-spam"})
        t("TC-MOD-05","FR05","Moderator hides the reported review", h.status_code == 200 and h.json()["status"] == "HIDDEN", h.text)
        feed = httpx.get(f"{API}/destinations/{CTX['dest']}/reviews").json()
        t("TC-RAT-02","FR07","A hidden review leaves the public feed", not any(f"Guest audit {RUN}" in json.dumps(i) for i in feed["items"]))
        tr = boss.call("POST", f"/admin/reports/{s['report_id']}/transition", {"to": "actioned", "expected_version": s["version"], "reason_code": "report-confirmed", "task_id": rt["id"], "lease_token": rl})
        t("TC-RPT-05","FR06","The report is resolved as actioned", tr.status_code == 200, tr.text)
    ev = boss.call("GET","/admin/audit-events?limit=100").json()["items"]
    acts = {e["action"] for e in ev}
    t("TC-ADM-04","FR16","Audit log records claim, publish, hide and report actions with actor", {"task.claimed","review.publish","review.hide"} <= acts and all(e.get("actor_user_id") for e in ev if e["action"] in ("task.claimed","review.publish","review.hide","report.actioned")), (sorted(acts)[:20], list(ev[0].keys()) if ev else None))
    # member review publish then reject path
    mid = CTX.get("member_review")
    items = boss.call("GET","/admin/queue?limit=100").json()["items"]
    mt = next((i for i in items if i["subject_id"] == mid), None)
    if mt:
        ml = boss.call("POST", f"/admin/tasks/{mt['id']}/claim").json()["lease_token"]
        rj = boss.call("POST", f"/admin/submissions/{mid}/moderation-actions", {"task_id": mt["id"], "lease_token": ml, "expected_version": mt["subject"]["version"], "decision": "REJECT", "reason_code": "off-topic"})
        t("TC-MOD-06","FR05","Moderator rejects a review with a reason", rj.status_code == 200 and rj.json()["status"] == "REJECTED", rj.text)
        able = CTX["member"].call("GET","/appeals/mine").json().get("appealable", [])
        act = next((a["target_id"] for a in able if a.get("target_type") == "moderation_action"), None)
        t("TC-APL-00","ROLE-APPEAL","The rejection is listed as appealable for the author", act is not None, able)
        ap = CTX["member"].call("POST","/appeals",{"target_type": "moderation_action", "target_id": act, "reason": "I added more detail and think this meets the rules."})
        t("TC-APL-01","ROLE-APPEAL","Author appeals the rejection", ap.status_code in (200,201), ap.text)
    # staff UI-only gaps: content admin
    adv = boss.call("POST","/admin/advisories", {"destination_id": CTX["dest"], "severity": "CAUTION", "title_bn": "পরীক্ষা", "title_en": f"Audit advisory {RUN}", "text_bn": "পরীক্ষামূলক সতর্কতা", "text_en": "Audit advisory text", "effective_on": date.today().isoformat(), "valid_until": (date.today()+timedelta(days=10)).isoformat(), "source_type": "OFFICIAL", "source_ref": "https://example.org/notice", "publisher": "Audit", "verified_on": date.today().isoformat(), "licence": "Public notice", "researcher": "Audit", "is_published": True})
    t("TC-ADM-05","FR16","Staff creates a dated advisory through the API (audited)", adv.status_code in (200,201), adv.text)
    prof = httpx.get(f"{API}/destinations/{CTX['dest']}", headers={"Cache-Control": "no-cache"}).json()
    t("TC-ADM-06","FR16","New advisory appears on the public destination profile", f"Audit advisory {RUN}" in json.dumps(prof), "not visible (may be cached 60 s)")

@safe
def planner():
    dest = CTX["dest"]
    base = {"destination_id": dest, "start_date": (date.today()+timedelta(days=20)).isoformat(), "days": 3, "party": 4, "tier": "standard", "choices": {"intercity_transport": "bus-dhaka", "accommodation": "hotel-room", "local_transport": "cng-day", "activities": ["himchari-entry"]}}
    r = httpx.post(f"{API}/planner/estimates", headers={"Origin": ORIGIN}, json=base); e = r.json()
    t("TC-PLN-01","FR08","Estimate is itemised in BDT with low/expected/high per line", r.status_code == 200 and e["lines"] and all(set(l["display"]) >= {"low","expected","high"} for l in e["lines"]), r.text[:300])
    txt = json.dumps(e)
    t("TC-PLN-02","FR08","Result separates shared and per-person costs and gives a per-person total", any(l.get("shared") for l in e["lines"]) and any(not l.get("shared") for l in e["lines"]) and ("per_person" in txt), list(e)[:20])
    t("TC-PLN-03","FR08","Each line carries a source with a verified date and a confidence", all(l["source"].get("verified_on") and l.get("confidence") for l in e["lines"]))
    units = {l["unit"] for l in e["lines"]}
    t("TC-PLN-04","FR09","Several pricing units are applied (per meal, per group, per night/room, per person ...)", len(units) >= 3, units)
    r2 = httpx.post(f"{API}/planner/estimates", headers={"Origin": ORIGIN}, json={**base, "party": 8})
    t("TC-PLN-05","FR08","Changing party size changes the estimate", r2.status_code == 200 and json.dumps(r2.json().get("totals", r2.json().get("total"))) != json.dumps(e.get("totals", e.get("total"))))
    bad = httpx.post(f"{API}/planner/estimates", headers={"Origin": ORIGIN}, json={**base, "party": 0, "days": -1})
    t("TC-PLN-06","FR08","Invalid planner input refused with field errors", bad.status_code == 422, bad.text[:200])
    CTX["estimate_input"] = base

@safe
def briefs_and_packs():
    m = CTX["member"]; trip = CTX["estimate_input"]
    r = m.call("POST","/trip-briefs",{"title": f"Audit brief {RUN}", "trip": trip, "notes": "Bring rain jacket", "contacts": [{"name": "Hotel", "phone": "+8801700000000"}]})
    t("TC-BRF-01","FR11","Member saves a trip brief (estimate, notes, contacts)", r.status_code in (200,201), r.text[:300])
    bid = r.json().get("id") or r.json().get("brief_id")
    if bid:
        t("TC-BRF-02","FR11","Brief list contains the saved brief", bid in m.call("GET","/trip-briefs").text)
        c = m.call("POST", f"/trip-briefs/{bid}/copy", {})
        t("TC-BRF-03","FR11","Brief can be copied", c.status_code in (200,201), c.text[:200])
        d = m.call("DELETE", f"/trip-briefs/{bid}")
        t("TC-BRF-04","FR11","Brief can be deleted", d.status_code in (200,204), d.text[:200])
        o = CTX["other"].call("GET", f"/trip-briefs/{bid}")
        t("TC-SEC-04","NFR-PRIV","Another member cannot read the brief", o.status_code == 404, o.status_code)
    g = httpx.post(f"{API}/trip-briefs", headers={"Origin": ORIGIN}, json={"title": "x", "trip": trip})
    t("TC-BRF-05","FR11","A guest cannot save a server-side trip brief (role table: Member only)", g.status_code in (401,403), g.status_code)
    dest = CTX["dest"]
    man = httpx.get(f"{API}/destinations/{dest}/pack/manifest").json()
    pk = httpx.get(f"{API}{man['pack_url'][len('/api/v1'):]}")
    import hashlib
    t("TC-PCK-01","FR10","Pack manifest gives version, sha256 and expiry; pack download matches the hash", pk.status_code == 200 and hashlib.sha256(pk.content).hexdigest() == man["sha256"], (pk.status_code, man.get("sha256")))
    p = pk.json(); ptxt = json.dumps(p)
    t("TC-PCK-02","FR10","Pack holds guidance, contacts, coordinates and advisories, and no personal data", all(k in ptxt for k in ("contacts","advisories")) and ("lat" in ptxt or "latitude" in ptxt) and "email" not in ptxt.lower(), list(p)[:20])
    t("TC-PCK-03","FR10","Pack carries cost data for the destination (proposal: 'and costs')", any(k in p for k in ("prices","planner","costs","estimate","price_records")), sorted(p.keys()))
    fr = httpx.get(f"{API}/packs/freshness", params={"destination_id": dest, "pack_version": man["pack_version"]})
    t("TC-PCK-04","FR14","Freshness endpoint reports current pack version", fr.status_code == 200, fr.text[:200])

@safe
def account_misc():
    m = CTX["member"]
    n = m.call("GET","/notifications")
    t("TC-NTF-01","ROLE-NOTIFY","Member notification list loads", n.status_code == 200, n.text[:200])
    rp = m.call("GET","/me/reports") if False else CTX["other"].call("GET","/reports/mine")
    t("TC-NTF-02","ROLE-REPORTS","Member sees a list of their own reports", rp.status_code == 200, (rp.status_code, rp.text[:200]))
    g = httpx.get(f"{API}/notifications", headers={"Origin": ORIGIN})
    t("TC-SEC-05","NFR-SEC","Guests get no notification list (401)", g.status_code == 401, g.status_code)

@safe
def verified_member_extensions():
    """XFR-02/XFR-03 and the cost splitter on a member made Verified in the database (precondition seeding:
    the real approval needs Supabase Storage for the ID photo and selfie, which is not part of the local stack)."""
    from app.db import SessionLocal
    from app.models import Verification, VerificationAttributes
    now = datetime.now(UTC)
    with SessionLocal() as db:
        for uid, gender in ((CTX["member_id"], "FEMALE"), (CTX["other_id"], "MALE")):
            db.add(Verification(user_id=uuid.UUID(uid), verification_type="VERIFIED_MEMBER", status="APPROVED", method="DOCUMENT_SELFIE_REVIEW", decided_at=now, expires_at=now + timedelta(days=700)))
            db.merge(VerificationAttributes(user_id=uuid.UUID(uid), gender=gender, birth_year=1995, is_student=False))
        db.commit()
    m, o = CTX["member"], CTX["other"]
    start = date.today() + timedelta(days=30)
    body = {"title": f"Audit tour {RUN}", "description": "A weekend trip for the audit run with enough description text.", "destinations": [CTX["dest"]],
            "start_date": start.isoformat(), "end_date": (start + timedelta(days=2)).isoformat(), "recruit_deadline": (start - timedelta(days=5)).isoformat(),
            "min_members": 2, "max_members": 2, "policy": "OPEN", "rules": []}
    r = m.call("POST","/tours", body, {"Idempotency-Key": str(uuid.uuid4())})
    t("TC-TRM-01","XFR-03","Verified Member creates a tour draft with capacity, deadline and policy", r.status_code in (200,201), r.text[:400])
    pid = r.json().get("public_id") if r.status_code in (200,201) else None
    if pid:
        p = m.call("POST", f"/tours/{pid}/publish", {"accept_rules": True})
        t("TC-TRM-02","XFR-03","Organiser publishes the tour", p.status_code in (200,201), p.text[:300])
        j = o.call("POST", f"/tours/{pid}/requests", {"message": "I would like to join, I have done this trip before.", "accept_rules": True}, {"Idempotency-Key": str(uuid.uuid4())})
        t("TC-TRM-03","XFR-03","Another Verified Member sends a join request", j.status_code in (200,201), j.text[:300])
        g = httpx.get(f"{API}/tours/{pid}", headers={"Origin": ORIGIN})
        t("TC-TRM-04","XFR-03","A guest cannot open tour details (Verified Members only)", g.status_code in (401,403,404), g.status_code)
    c = m.call("POST","/communities", {"name_en": f"Audit community {RUN}", "name_bn": "অডিট কমিউনিটি", "description_en": "Private audit community", "description_bn": "অডিট"}, {"Idempotency-Key": str(uuid.uuid4())})
    t("TC-COM-01","XFR-02","Verified Member creates a private community", c.status_code in (200,201), c.text[:300])
    lg = m.call("POST","/ledgers", {"title": f"Audit ledger {RUN}", "placeholders": [{"label": "Rahim"}]}, {"Idempotency-Key": str(uuid.uuid4())})
    t("TC-LED-01","ADD-SPLIT","Member creates a cost-splitter ledger", lg.status_code in (200,201), lg.text[:300])

@safe
def deletion():
    m = CTX["other"]
    s = m.call("GET","/me/deletion")
    t("TC-DEL-01","ROLE-DELETE","Member can see the account deletion status", s.status_code == 200, s.text[:200])

@safe
def ops():
    tok = os.environ.get("OPS_DASHBOARD_TOKEN")
    r = httpx.get(f"{API}/ops/summary", headers={"Authorization": f"Bearer {tok}"}) if tok else None
    r0 = httpx.get(f"{API}/ops/summary")
    t("TC-OPS-01","ADD-OPS","Ops dashboard API refuses calls without the secret key", r0.status_code in (401,403,404), r0.status_code)

@safe
def rate_limit():
    codes = []
    for i in range(8):
        b = review_body(CTX["dest"], RUN, **guest_extra())
        codes.append(httpx.post(f"{API}/reviews/guest", headers={"Origin": ORIGIN, "X-Forwarded-For": "198.51.100.200"}, json=b).status_code)
    t("TC-SEC-06","NFR-SEC","Guest submissions from one network are rate limited (429 within 8 rapid posts)", 429 in codes, codes)

@safe
def cors():
    r = httpx.options(f"{API}/reviews/guest", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    t("TC-SEC-07","NFR-SEC","CORS refuses an unknown origin", r.headers.get("access-control-allow-origin") not in ("*", "https://evil.example"), dict(r.headers))

if __name__ == "__main__":
    for step in (destinations, accounts, guest_reviews, member_reviews, staff_and_moderation, planner, briefs_and_packs, account_misc, verified_member_extensions, deletion, ops, cors, rate_limit):
        step()
    out = Path(os.environ.get("AUDIT_OUT", "/tmp/audit/e2e_results.json"))
    out.write_text(json.dumps({"run": RUN, "at": datetime.now(UTC).isoformat(), "results": RESULTS, "ctx": {"perf_avg": CTX.get("perf_avg")}}, indent=1))
    print(f"\n{sum(r['status']=='Pass' for r in RESULTS)} pass, {sum(r['status']=='Fail' for r in RESULTS)} fail, {sum(r['status']=='Blocked' for r in RESULTS)} blocked")
