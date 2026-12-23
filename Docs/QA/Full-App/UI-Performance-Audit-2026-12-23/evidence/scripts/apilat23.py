"""API response times on the local stack (sequential, one client, 100 samples per read; 30 per write).
Server-side latency only (no browser). Bounded and local: never run against a deployed service."""
import sys, os, json, time, uuid, statistics
from datetime import date
sys.path.insert(0, os.environ["Q"] + "/automated-tests/api")
from qa import *
P = json.load(open(S / "state" / "personas23.json"))
def cl(k):
    c = Client(); c.email = P[k]["email"]; c.login(c.email); c.uid = P[k]["uid"]; return c
ver, org, cmo = cl("VER"), cl("ORG"), cl("CMOD"); anon = Client()
def q(v, p): v = sorted(v); return v[min(len(v) - 1, int(round(p * len(v) + 0.5)) - 1)]
out = {}
def run(name, fn, n=100):
    ts, codes = [], {}
    fn()  # warm-up, not counted
    for _ in range(n):
        t = time.perf_counter(); r = fn(); ts.append((time.perf_counter() - t) * 1000); codes[r.status_code] = codes.get(r.status_code, 0) + 1
    out[name] = {"n": n, "median": round(statistics.median(ts), 1), "p95": round(q(ts, 0.95), 1) if n >= 20 else None, "min": round(min(ts), 1), "max": round(max(ts), 1), "status": codes}
    print(f"{name:42s} n={n} median={out[name]['median']}ms p95={out[name]['p95']}ms max={out[name]['max']}ms {codes}")
sj, T, L, PQ = P["DC_sajek"], P["TOUR"], P["LEDGER"], P["POST_Q"]
ONLY = os.environ.get("ONLY")  # e.g. ONLY=estimate re-runs one measurement and merges it into the saved file
if ONLY:
    _run = run
    def run(name, fn, n=100):
        if ONLY.lower() in name.lower(): _run(name, fn, n)
run("GET destinations", lambda: anon.get("/destinations"))
run("GET destination guide (Sajek)", lambda: anon.get(f"/destinations/{DEST['sajek']}"))
run("GET planner options (Sajek)", lambda: anon.get(f"/planner/destinations/{DEST['sajek']}/options"))
run("GET communities", lambda: ver.get("/communities"))
run("GET community feed", lambda: ver.get(f"/communities/{sj}/posts"))
run("GET post", lambda: ver.get(f"/community-posts/{PQ}"))
run("GET post replies", lambda: ver.get(f"/community-posts/{PQ}/replies"))
run("GET notifications", lambda: ver.get("/notifications"))
run("GET notifications unread-count", lambda: ver.get("/notifications/unread-count"))
run("GET tours search", lambda: ver.get("/tours/search?q=সাজেক"))
run("GET tour", lambda: org.get(f"/tours/{T}"))
run("GET tour messages", lambda: org.get(f"/tours/{T}/messages"))
run("GET ledger", lambda: ver.get(f"/ledgers/{L}"))
run("GET community moderation queue", lambda: cmo.get(f"/communities/{sj}/moderation/queue"))
run("GET health + health/ready (navbar pair)", lambda: (anon.get("/health"), anon.get("/health/ready"))[1])
body = lambda: {"destination_id": DEST["sajek"], "start_date": str(date.today().replace(year=date.today().year + 1)), "party": 2, "days": 3, "tier": "standard"}
r0 = anon.post("/planner/estimates", body()) if (not ONLY or "estimate" in ONLY) else None
if r0 is not None: print("estimate probe", code(r0))
if r0 is not None and r0.status_code < 300: run("POST planner estimate", lambda: anon.post("/planner/estimates", body()), 30)
run("POST tour chat message", lambda: org.post(f"/tours/{T}/messages", {"client_msg_id": str(uuid.uuid4()), "body": "API latency sample"}), 30)
(Q / "performance").mkdir(exist_ok=True) if False else None
fp = os.environ["QA"] + "/performance/api_latency_local.json"
if ONLY and os.path.exists(fp): out = {**json.load(open(fp)), **out}
json.dump(out, open(fp, "w"), indent=1)
