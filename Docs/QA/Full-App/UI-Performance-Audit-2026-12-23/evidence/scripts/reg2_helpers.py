"""Helpers for regression checks #208/#210/#213/#216 (local stack, synthetic accounts). Usage: reg2_helpers.py <sharelink|reply|reject|status>"""
import json, os, sys, uuid
sys.path.insert(0, os.environ["Q"] + "/automated-tests/api")
from qa import *
P = json.load(open(S / "state" / "personas23.json")); cmd = sys.argv[1]
def cl(k):
    c = Client(); r = c.login(P[k]["email"]); assert r.status_code == 200, (k, r.status_code); return c
if cmd == "sharelink":
    r = cl("OWNER").post(f"/communities/{P['PRIV']}/share-link", {}); print(r.status_code)
    json.dump({"slug": P["PRIV"], "token": r.json()["share_token"]}, open(S / "state" / "privlink.json", "w"))
elif cmd == "reply":
    r = cl("ORG").post(f"/community-posts/{P['POST_Q']}/replies", {"body": sys.argv[2], "client_id": str(uuid.uuid4())}); print("reply", r.status_code, r.text[:120])
elif cmd == "reject":
    c = cl("CMOD"); sj = P["DC_sajek"]; q = c.get(f"/communities/{sj}/moderation/queue").json()
    items = q.get("items", []); it = next((x for x in items if str(x.get("id") or x.get("target_id")) == str(P["POST_PENDING"]) or P["POST_PENDING"] in json.dumps(x)), None)
    print("queue items", len(items), "found pending post", bool(it))
    ver = (it or {}).get("version") or (it or {}).get("expected_version") or (it or {}).get("target_version")
    r = c.post(f"/communities/{sj}/moderation/POST/{P['POST_PENDING']}/decisions", {"decision": "REJECT", "reason_code": "spam", "note": "QA: looks like an advert", "expected_version": ver or 1}); print("reject", r.status_code, r.text[:200])
elif cmd == "status":
    c = cl("REQ"); r = c.get(f"/community-posts/{P['POST_PENDING']}"); print(r.status_code, r.text[:300])
if cmd == "newpending":
    c = cl("PEND"); sj = P["DC_sajek"]; print("join", c.post(f"/communities/{sj}/membership", {}).status_code)
    r = c.post(f"/communities/{sj}/posts", {"kind": "TIP", "title": "সাজেকে পানি সাথে রাখুন", "body": "রুইলুইতে বোতলের পানির দাম বেশি, তাই খাগড়াছড়ি থেকে কিনে নিন।", "language": "BN", "client_id": str(uuid.uuid4())})
    print("post", r.status_code, (r.json().get("status") if r.status_code < 300 else r.text[:160]))
if cmd == "cox_pending":
    c = cl("PEND"); print("join cox", c.post("/communities/cox-travellers/membership", {}).status_code)
    feed = c.get("/communities/cox-travellers/posts").json(); print("published posts visible", len(feed.get("items", [])))
    r = c.post("/communities/cox-travellers/posts", {"kind": "QUESTION", "title": "কক্সবাজারে ডিসেম্বরে হোটেল কি আগে বুক করতে হয়?", "body": "বড়দিনের ছুটিতে তিনজন যাব, কত আগে বুক করা ভালো?", "language": "BN", "client_id": str(uuid.uuid4())})
    print("post", r.status_code, r.json().get("status") if r.status_code < 300 else r.text[:160])
