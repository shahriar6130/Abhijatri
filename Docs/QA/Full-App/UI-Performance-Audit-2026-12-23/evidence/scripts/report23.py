"""Writes the audit's markdown reports and copies the evidence into the QA branch folder.
Usage: report23.py <output-dir> [issues.json]   (issues.json maps finding id -> issue number, once raised)"""
import json, os, sys, shutil, glob, collections, statistics
sys.path.insert(0, os.path.dirname(__file__)); import findings23 as FD
QA = os.environ["QA"]; OUT = sys.argv[1]; ISS = json.load(open(sys.argv[2])) if len(sys.argv) > 2 and os.path.exists(sys.argv[2]) else {}
REPO = "https://github.com/shahriar6130/Abhijatri"
DATA = json.load(open(f"{QA}/test-results/all_cases.json")); CASES = DATA["cases"]; BYID = {c["id"]: c for c in CASES}
PERF = f"{QA}/performance"; J = lambda f: json.load(open(f"{PERF}/{f}"))
os.makedirs(OUT, exist_ok=True)
def link(fid):
    n = ISS.get(fid); return f"[#{n}]({REPO}/issues/{n})" if n else "to be raised"
def w(name, text): open(f"{OUT}/{name}", "w").write(text.strip() + "\n")
def table(head, rows): return "| " + " | ".join(head) + " |\n|" + "---|" * len(head) + "\n" + "\n".join("| " + " | ".join(str(c).replace("|", "\\|").replace("\n", " ") for c in r) + " |" for r in rows)
cnt = collections.Counter(c["status"] for c in CASES); TOTAL = len(CASES)

# ---------- evidence copy (only referenced folders; the 400+ sweep screenshots stay local) ----------
for sub in ["a11y", "journeys", "look", "offline", "regression", "staff", "states"]:
    shutil.copytree(f"{QA}/screenshots/{sub}", f"{OUT}/screenshots/{sub}", dirs_exist_ok=True)
os.makedirs(f"{OUT}/screenshots/viewports", exist_ok=True)
for f in glob.glob(f"{QA}/screenshots/viewports/*"):
    if os.path.basename(f).split("-")[0] in ("320x568", "390x844", "768x1024", "1920x1080", "844x390"): shutil.copy(f, f"{OUT}/screenshots/viewports/")
shutil.copytree(PERF, f"{OUT}/performance", dirs_exist_ok=True)
shutil.copytree(f"{QA}/evidence", f"{OUT}/evidence", dirs_exist_ok=True)
shutil.copy(f"{QA}/test-results/all_cases.json", f"{OUT}/evidence/all_test_cases.json")
for f in glob.glob(f"{QA}/test-results/cases/*.jsonl"): os.makedirs(f"{OUT}/evidence/cases", exist_ok=True); shutil.copy(f, f"{OUT}/evidence/cases/")
os.makedirs(f"{OUT}/evidence/scripts", exist_ok=True)
for f in glob.glob(f"{QA}/automated-tests/browser/*.mjs") + glob.glob(f"{QA}/automated-tests/browser/*.sh") + [f"{QA}/automated-tests/{x}" for x in ("compile23.py", "perfcases23.py", "findings23.py", "report23.py")] + [f"{QA}/automated-tests/api/{x}" for x in ("apilat23.py", "reg23.py", "reg2_helpers.py")]:
    t = open(f).read().replace("$SCRATCH", "$SCRATCH").replace("$REPO_ROOT", "$REPO_ROOT")
    open(f"{OUT}/evidence/scripts/{os.path.basename(f)}", "w").write(t)

# ---------- scores ----------
SW = [json.loads(l) for f in glob.glob(f"{QA}/test-results/cases/sweep_*.jsonl") for l in open(f)]
layout = [r for r in SW if not r["expected"].startswith(("Every control", "Bangla UI", "English UI"))]
def ids(pred): return [c for c in CASES if pred(c)]
AREAS = collections.OrderedDict([
 ("Visual design and consistency", (lambda c: c["id"] in ("TC-UX-309", "TC-A11Y-403"), layout)),
 ("Navigation and information architecture", (lambda c: c["module"] in ("Account", "Destinations", "Reviews") or c["id"] in ("TC-A11Y-402", "TC-A11Y-404", "TC-TOUR-110", "TC-TOUR-102"), [])),
 ("Responsiveness", (lambda c: c["id"].startswith("TC-VP-") or c["id"] in ("TC-A11Y-407", "TC-A11Y-408", "TC-TOUR-102"), [])),
 ("Bangla / English localization", (lambda c: c["id"] in ("TC-TOUR-105", "TC-TOUR-101") or c["module"] == "Localization", [])),
 ("Accessibility", (lambda c: c["module"] == "Accessibility" or c["id"] == "TC-STF-008", [])),
 ("Loading, empty and error states", (lambda c: c.get("kind") == "loading-error" or c["id"] in ("TC-DST-206", "TC-REV-203", "TC-UX-309"), [])),
 ("Launch performance", (lambda c: c["module"] == "Performance", [])),
 ("Interaction latency", (lambda c: c["module"] == "Latency", [])),
 ("API latency", (lambda c: c["module"] == "Latency (API, local)", [])),
 ("Offline and PWA", (lambda c: c["module"] == "Offline / PWA" or c["id"].startswith("TC-OFF-"), [])),
 ("Community", (lambda c: c["module"] == "Community", [])),
 ("Tours / TourMate", (lambda c: c["module"] == "Tours" or c["id"].startswith("TC-TOUR-"), [])),
 ("Cost planner", (lambda c: c["module"] == "Cost Planner", [])),
 ("Cost splitter", (lambda c: c["module"] == "Cost Splitter" or c["id"] in ("TC-PERF-032", "TC-PERF-053"), [])),
 ("Moderation and staff", (lambda c: c["module"] in ("Staff dashboard", "Community moderation") or c["id"] in ("TC-A11Y-301", "TC-A11Y-303"), [])),
 ("Cross-browser", (lambda c: c["id"].startswith("TC-XB-"), [])),
 ("Regression stability", (lambda c: c["id"].startswith("TC-REG-") or bool(c.get("issue")), [])),
])
SP_AREA = {"#208": "Community", "#209": "Moderation and staff", "#210": "Community", "#211": "Community", "#212": "Community", "#213": "Community", "#214": "Community", "#215": "Moderation and staff", "#216": "Moderation and staff", "#217": "Community", "#224": "Tours / TourMate", "#225": "Tours / TourMate"}
SP_PRI = {"#208": "P2", "#209": "P2", "#210": "P2"}
scores = []
for area, (pred, extra) in AREAS.items():
    rows = ids(pred); runs = [c for c in rows if c["status"] in ("PASS", "FAIL")] + [r for r in extra]
    passed = sum(1 for c in runs if c["status"] == "PASS"); rate = passed / len(runs) if runs else 1.0
    open_ = [(x["id"], x["priority"]) for x in FD.F if area in x["area"]] + [(k, SP_PRI.get(k, "P3")) for k, a in SP_AREA.items() if a == area]
    p2 = sum(1 for _, p in open_ if p == "P2"); p1 = any(p == "P1" for _, p in open_)
    sc = max(0.0, round(10 * rate - 0.5 * p2, 1)); sc = min(sc, 4.0) if p1 else sc
    scores.append((area, len(runs), passed, round(10 * rate, 1), f"-{0.5 * p2:g}" + (" (cap 4: P1)" if p1 else ""), sc, ", ".join(f"{i} ({p})" for i, p in open_) or "none"))
SCORE_TXT = ("Score = 10 x (passed / executed checks in the area), minus 0.5 for each open P2 defect in the area, capped at 4.0 when the area has an open P1 defect, never below 0. "
  "Open defects include new findings and still-present older issues. Failed checks already lower the pass rate, so P3 items get no extra deduction. BLOCKED and NOT RUN checks are excluded. "
  "Visual design also counts the UI sweep's layout checks (overflow, clipping, raw error codes). Areas with few checks (localization: 3) are less certain.")
SCORE_TABLE = table(["Area", "Executed checks", "Passed", "Pass score", "Penalty", "Score /10", "Open defects counted"], [(a, n, p, r, pen, s, f) for a, n, p, r, pen, s, f in scores])
avg = round(statistics.mean(s[5] for s in scores), 1)

# ---------- shared numbers ----------
lb, l4, l3 = J("launch_broadband.json"), J("launch_slow4g.json"), J("launch_slow3g_subset.json")
def lrow(d, path): r = d["results"][path]; c = r["cold"]; return (r["name"], f"{c['fcp']['median']:.0f}", f"{c['lcp']['median']:.0f} [{c['lcp']['min']:.0f}-{c['lcp']['max']:.0f}]", c["cls"]["median"], f"{c['tbt']['median']:.0f}", f"{c['ttfb']['median']:.0f}", f"{r['warm']['lcp']['median']:.0f}", f"{c['transferKB']['median']:.0f}")
LH = ["Page", "FCP ms", "LCP ms median [min-max]", "CLS", "TBT ms", "TTFB ms", "Warm LCP ms", "Transfer KB"]
ob, o4 = J("ops_broadband.json"), J("ops_slow4g.json"); o4b = J("ops_slow4g_reply-calc.json")
ops4 = dict(o4["ops"]); ops4.update(o4b["ops"])
OPS = table(["Operation", "Role", "Broadband done ms (median [min-max])", "Slow 4G done ms (median [min-max])", "Slow 4G first feedback ms", "INP ms (Slow 4G)"],
 [(k, v["who"], f"{v['done']['median']:.0f} [{v['done']['min']:.0f}-{v['done']['max']:.0f}]", (lambda s: f"{s['done']['median']:.0f} [{s['done']['min']:.0f}-{s['done']['max']:.0f}]" if s and s.get("done") else "n/a")(ops4.get(k)), (lambda s: (s.get("feedback") or {}).get("median", "n/a") if s else "n/a")(ops4.get(k)), (lambda s: (s.get("inp") or {}).get("median", "n/a") if s else "n/a")(ops4.get(k))) for k, v in ob["ops"].items() if v.get("done")])
api = J("api_latency_local.json")
API = table(["Request", "Samples", "Median ms", "P95 ms", "Min ms", "Max ms", "Statuses"], [(k, v["n"], v["median"], v["p95"] if v["p95"] is not None else "n/a (n<20)", v["min"], v["max"], ", ".join(f"{a}: {b}" for a, b in v["status"].items())) for k, v in api.items()])
lh = collections.defaultdict(list)
for f in sorted(glob.glob(f"{PERF}/lighthouse/*.json")): d = json.load(open(f)); lh[d["url"].replace("http://localhost:4173", "") or "/"].append(d)
LHT = table(["Page (local build)", "Runs", "Performance", "Accessibility", "Best practices", "LCP ms (median)", "TBT ms (each run)", "CLS"], [(u, len(v), ", ".join(str(x["scores"]["performance"]) for x in v), statistics.median(x["scores"]["accessibility"] for x in v), statistics.median(x["scores"]["best-practices"] for x in v), statistics.median(x["metrics"]["largest-contentful-paint"] for x in v), ", ".join(str(x["metrics"]["total-blocking-time"]) for x in v), v[0]["cls"]) for u, v in lh.items()])
g156 = J("guide_visible_slow3g_156.json")["stats"]

FIND = table(["ID", "Title", "Priority", "Severity", "Reproducibility", "Issue"], [(x["id"], f"{x['prefix']} {x['title']}", x["priority"], x["severity"], x["repro"], link(x["id"])) for x in FD.F])
SP = table(["Issue", "What was checked", "Test case", "Result on 112caeb", "Evidence"], [(f"[{i}]({REPO}/issues/{i[1:]})", t, tc, a, f"[screenshot]({e})" if e else "case log") for i, t, tc, a, e in FD.STILL_PRESENT])
FX = table(["Issue(s)", "Result on 112caeb", "Test case(s)"], [(i, t, tc) for i, t, tc in FD.FIXED])
BL = table(["Issue", "Topic", "Test case", "Why blocked"], [(f"[{i}]({REPO}/issues/{i[1:]})", t, tc, f"Tour page crashes for this role (F0, {link('F0')})") for i, t, tc in FD.BLOCKED])
ENV = table(["Item", "Value"], list(FD.ENV_COMMON.items()) + [("Browsers", "Chromium 161.0.8219.4, Firefox 162.0.1, WebKit 27.2 (Playwright 1.66, headless)"), ("Viewports", "320x568, 360x800, 390x844, 412x915, 768x1024, 1024x768, 1366x768, 1440x900, 1920x1080, plus landscape 844x390 and 800x360"), ("Languages / themes", "Bangla (default) and English; light and dark"), ("Network profiles", "Unthrottled; Fast 4G (40 ms, 9 Mbps); Slow 4G (150 ms, 1.6/0.75 Mbps, CPU x4); Slow 3G (400 ms, 400 kbps, CPU x4); high latency (800 ms) available but not used for reported numbers"), ("Accounts", "Synthetic personas only (guest, unverified member, verified members, tour organizer and members, community owner and moderator, staff moderator, superadmin); no real user data")])

w("README.md", f"""
# UI / UX, performance, latency and offline audit: 23 Dec 2026

Evidence-based audit of the Abhijatri member app, staff dashboard and API on `main` at **`{FD.SHORT}`**. Everything was run on a local copy with synthetic accounts. No deployed service was load-tested or changed.

## Contents
| File | What it holds |
|---|---|
| [Executive-Summary.md](Executive-Summary.md) | Verdict, scores, top 10 lists, release blockers |
| [UI-UX-Audit.md](UI-UX-Audit.md) | Screens, journeys, responsiveness, localization |
| [Performance-Audit.md](Performance-Audit.md) | Launch metrics, Lighthouse, bundle, project suites |
| [Latency-Measurements.md](Latency-Measurements.md) | Every timed operation and API request, with method |
| [Accessibility-Audit.md](Accessibility-Audit.md) | axe results and keyboard, focus and text-size checks |
| [Offline-Pack-Audit.md](Offline-Pack-Audit.md) | Service worker, packs, offline restart, offline chat |
| [Regression-Report.md](Regression-Report.md) | Older issues: fixed, still present, blocked |
| [Test-Cases.md](Test-Cases.md) | All {TOTAL} test cases with status and evidence |
| [GitHub-Issues-Index.md](GitHub-Issues-Index.md) | Findings and the issues raised for them |
| `screenshots/` | Evidence screenshots (synthetic accounts only) |
| `performance/` | Raw measurement files (JSON) and Lighthouse summaries |
| `evidence/` | axe results, per-suite case logs, the test scripts |

## Environment
{ENV}

## Method in brief
- **Functional and UX:** Playwright journeys per role, in Bangla and English, on phone and desktop. Screenshots were reviewed by hand where an automated check was ambiguous; those rows say so.
- **UI sweep:** {DATA['sweep_total']} automated checks (overflow, clipping, raw error codes, wrong-language text, touch-target size) over every main page for 8 roles x 5 configurations. They are counted separately from the {TOTAL} test cases (see Test-Cases.md).
- **Performance:** cold and warm loads with PerformanceObserver (LCP, CLS, long tasks), CDP network and CPU throttling, 5 samples per page and profile. Lighthouse mobile runs 3 times per page.
- **Latency:** 20 user operations x 5 samples per profile (wall time until the result is on screen, first DOM change after the tap, INP). API: 100 sequential requests per read and 30 per write on the local server. P95 is reported only where there are at least 20 samples.
- **Offline:** a persistent browser profile, a real restart while offline, interrupted downloads, and a shared-phone sign-out.
- **Accessibility:** axe-core (WCAG 2.0/2.1/2.2 A and AA) in light and dark, keyboard-only flows, and 130 % and 200 % text.
- **Not done:** the deployed site was not measured, because it could not be reached from the test machine. No load testing was done (out of scope by instruction).

Totals: **{TOTAL} test cases: {cnt['PASS']} pass, {cnt['FAIL']} fail, {cnt.get('BLOCKED', 0)} blocked**, plus {DATA['sweep_total']} sweep checks ({DATA['sweep_summary'].get('PASS')} pass, {DATA['sweep_summary'].get('FAIL')} flagged, triaged in UI-UX-Audit.md).
""")

top_rec = ["Bring the tour-page crash fix (06b5a47) to `main` and add a non-member tour test (F0, P1).",
 "Move or shorten the first-visit offline notice so it never covers primary buttons (F1).",
 "Make the first visible image high priority on the destination list and guide; defer map tiles; split the entry chunk (F3).",
 "Open the tour chat at the newest message, keep sent messages in view, and add a sending state (F13).",
 "Translate tour chat system messages (F5) and match English place names in tour search (F6).",
 "Fix header reflow at 130 % text and return focus after dialogs (F11, F10).",
 "Clear the three axe serious/critical failures (F12).",
 "Close the still-open P2 community issues #208, #209 and #210, which are confirmed again on this commit.",
 "Update the ledger from the save response instead of reloading it three times (F14); check health on reconnect only (F4).",
 "Reserve space on Offline packs (F2) and remove the boot text overlap (F9)."]
best = ["Offline packs: save, interrupted-save recovery with automatic retry, cancel and delete all work; guides open in 163 ms after an offline restart.",
 "Shared-phone safety: sign-out warns about unsent chat messages and wipes chat and outbox (#146, #147 fixed).",
 "Responsive layout: 0 horizontal overflow across 11 viewports x 5 key routes and the 1,245 layout checks of the UI sweep.",
 "Cross-browser: Firefox and WebKit pass 28 of 28 smoke checks each.",
 "API latency on the local server: every timed read has a median of 24 ms or less.",
 "Broadband launch: LCP 116-164 ms, TBT 0, CLS 0 on every measured page.",
 "Error and loading states: slow feed, 503 feed, failed reply and failed estimate all keep the input and explain in Bangla.",
 "Double-tap protection on reply, expense and pack save (one request each).",
 "Bundle within the project budget (entry JS 160 KiB gzip of 200; CSS 16 of 50).",
 "Project suites green: backend 1614 passed, frontend 706, staff 52, ops 19."]
worst = [f"{x['id']} {x['prefix']} {x['title']} ({x['priority']})" for x in sorted(FD.F, key=lambda x: (x["priority"], {"high": 0, "medium": 1, "low": 2}[x["severity"]]))][:10]
w("Executive-Summary.md", f"""
# Executive summary

**Tested commit:** `{FD.SHORT}` on `main`; the app is unchanged on `106a395`. **Date:** 23 Dec 2026. **Stack:** local production build with synthetic accounts.

## Verdict
**Not ready for release.** One P1 release blocker: verified members who have not joined a tour get a crash screen on the tour page (F0, {link('F0')}). The fix exists on another branch but never reached `main`. Once that is fixed, the app is close to release quality. Offline behaviour, layout and error handling are strong. The remaining work is P2 polish in tours, accessibility and slow-network loading.

## Totals
- Test cases: **{TOTAL}**: **{cnt['PASS']} PASS, {cnt['FAIL']} FAIL, {cnt.get('BLOCKED', 0)} BLOCKED**, 0 NOT RUN within the executed suites. The deployed-site observation is listed under "Not tested".
- UI sweep: {DATA['sweep_total']} checks, {DATA['sweep_summary'].get('FAIL')} flagged. After triage, 6 are real (all F5) and the rest are proper nouns or small inline links.
- New confirmed findings: **{len(FD.F)}** (P1: {sum(x['priority']=='P1' for x in FD.F)}, P2: {sum(x['priority']=='P2' for x in FD.F)}, P3: {sum(x['priority']=='P3' for x in FD.F)}).
- Older issues re-checked: {len(FD.STILL_PRESENT)} still present, {len(FD.FIXED)} groups fixed, {len(FD.BLOCKED)} blocked by F0.

## Release blockers
{table(["Finding", "Why it blocks", "Issue"], [("F0 Tour page crash for verified non-members", "Core TourMate flow (find and join a tour) is impossible for the main audience", link("F0"))])}

## Key numbers
- **Slow 4G cold LCP (390 px phone):** front page 1.9 s, overview 1.7 s, planner 1.6 s, offline packs 1.6 s, **destination list 3.5 s, guide 3.2 s**.
- **Slow 3G:** front page LCP 7.1 s. Guide name and summary visible at **{g156['median']/1000:.1f} s** (target 5 s; was 7.5 s in #156).
- **Interactions:** broadband 7-376 ms for all 20 operations. Slow 4G: 15-861 ms except **saving an expense, 1.37 s** (F14). On a first visit, the offline notice blocks Reply/Calculate for about 6.1 s (F1).
- **API (local):** medians 2.6-23.5 ms; P95 at most 25.6 ms.
- **Lighthouse mobile (local, simulated Slow 4G):** front page 86, overview 79, guide 81. Accessibility 98-100.

## Scores (out of 10)
{SCORE_TXT}

{SCORE_TABLE}

**Average across the 17 areas: {avg} / 10.**

## Top 10 strengths
{chr(10).join(f'{i}. {t}' for i, t in enumerate(best, 1))}

## Top 10 problems
{chr(10).join(f'{i}. {t}' for i, t in enumerate(worst, 1))}

## Top 10 recommendations
{chr(10).join(f'{i}. {t}' for i, t in enumerate(top_rec, 1))}

## Resolved vs still present
- **Resolved on this commit:** {", ".join(i for i, _, _ in FD.FIXED)}.
- **Still present:** {", ".join(i for i, *_ in FD.STILL_PRESENT)}.
- **Blocked:** {", ".join(i for i, *_ in FD.BLOCKED)} (by F0).
- **Regressed:** #218 and #219 (closed, but the fix is not on `main`), reported as F0.

## Confidential security review
A bounded, defensive review was done: source reading of cookies, CORS, headers, service-worker caching and storage separation; dependency advisories; and a local re-test of items from the earlier audit. Non-sensitive results:
- Session cookies are HttpOnly and SameSite=Lax.
- CORS uses an explicit origin list.
- Strict CSP and frame headers are set in `vercel.json`.
- The service worker caches only public destination reads.
- `npm audit` (production dependencies): 0 advisories in frontend, staff and ops.
- `pip-audit`: one advisory in Pillow (`ImageMath`, a feature the app does not use; no fixed release yet).

Anything security-sensitive is kept out of this public report and was passed privately to the project owner.

## Not tested or limited
- The deployed site (https://abhijatri.vercel.app) could not be reached from the test machine (connection timed out), so all numbers are local. No deployed measurements are reported.
- No load or stress testing (excluded by instruction). The ops dashboard was not exercised beyond its test suite (19 passing).
- iOS/Android hardware were not used. Phones are emulated (Chromium touch emulation and WebKit engine), so the numbers are emulated, not device measurements.
- #221 and #155 could not be judged because of F0.
""")

def sec(x):
    return f"### {x['id']}: {x['prefix']} {x['title']}\n**{x['priority']} / severity {x['severity']} / {x['repro']}**. Issue: {link(x['id'])}.\n\n{x['actual']}\n\n*Cause ({x['cause'][0].lower()}):* {x['cause'][1]}\n\n*Evidence:* " + ", ".join(f"[{os.path.basename(e.rstrip('/')) or e}]({e})" for e in x["evidence"]) + "\n"
UIF = [x for x in FD.F if x["prefix"] in ("[UX]", "[UI]", "[Localization]")]
tri = collections.Counter()
for r in SW:
    if r["status"] != "FAIL": continue
    tri["Touch target under 24 px (inline/small links; WCAG 2.5.8 inline or spacing exception likely met)" if r["expected"].startswith("Every control") else ("Real: English tour-chat system text in Bangla (F5)" if "The tour is confirmed" in r["actual"] else "Not a defect: proper nouns (news sources), tour code, path on the 404 page, member-written text")] += 1
w("UI-UX-Audit.md", f"""
# UI / UX audit

Commit `{FD.SHORT}`. Roles: guest, unverified member, verified member, tour organizer, tour member, verified member with a pending tour request, community owner, community moderator, staff moderator.

## Findings
{chr(10).join(sec(x) for x in UIF)}

## Older UX issues confirmed again
{SP}

## Responsiveness
- **Viewport matrix:** 11 viewports x 5 routes (front page, Sajek guide, planner, Tours, Community) in Bangla: **55/55 pass**, with no horizontal scroll and nothing clipped (`TC-VP-001..055`, sample screenshots in `screenshots/viewports/`).
- **UI sweep:** {DATA['sweep_total']} checks over 8 roles x 5 configurations (360 and 1366 px, Bangla/English, light/dark). The layout checks (overflow, clipping, raw codes) all pass.
- **Exception:** at 130 % text every page overflows by 46 px (F11).

### Sweep triage ({DATA['sweep_summary'].get('FAIL')} flagged)
{table(["Category", "Count"], tri.most_common())}

Small inline links (photo credits, sources, breadcrumbs, "See all", notification actions at 16-20 px) were not raised individually. They are listed here as polish: below the 44-48 px platform guidance, but very likely within WCAG 2.5.8's exceptions.

## Localization
- **Bangla is the default and is complete** on every page swept, except the tour chat system messages (F5).
- **Minor notes, not raised:**
  - The Tours page heading mixes scripts in Bangla ("Tours ও TourMates").
  - The planner shows Latin digits in inputs next to Bangla placeholders ("4" next to "২").
  - A notification time-zone label shows the raw "Asia/Dhaka".
  - The offline message on Community and Tours uses the developer word "কোড" ("এই পাতার কোড…").
  - The planner's server-error message ("সার্ভার একটি অপ্রত্যাশিত উত্তর দিয়েছে।") does not say to try again.
- **Search:** tours do not match English place names (F6).

## Loading, empty and error states
- **Pass:**
  - Slow feed shows a loading state; a 503 feed shows an error with Try again.
  - A failed reply keeps the text and shows a Bangla message; a failed estimate keeps every choice.
  - Slow estimate: the button reads "হিসাব করা হচ্ছে…" and is disabled.
  - A double-tapped reply or expense sends one request.
  - Tours offline: the member gets a clear message.
- **Fail:** boot text overlap (F9); empty "Drafts" heading (#225); "No posts yet" for an author with a held post (#211).
""")

PF = [x for x in FD.F if x["prefix"] == "[Performance]"]
w("Performance-Audit.md", f"""
# Performance audit

All numbers come from the local production build (`vite preview`, compressed) on a MacBook Air (Apple silicon), Chromium 161 at 390x844 (phone emulation), cold cache unless marked warm. Each figure is the median of 5 samples, with [min-max]. Percentiles are not given for 5 samples.

## Launch metrics: unthrottled (local broadband)
{table(LH, [lrow(lb, p) for p in lb["results"]])}

## Launch metrics: Slow 4G (150 ms RTT, 1.6 Mbps down, 750 kbps up, CPU x4)
{table(LH, [lrow(l4, p) for p in l4["results"]])}

## Launch metrics: Slow 3G (400 ms RTT, 400 kbps, CPU x4)
{table(LH, [lrow(l3, p) for p in l3["results"]])}

Guide name and summary visible on Slow 3G (#156 method): **{g156['median']} ms** [{g156['min']}-{g156['max']}] (target 5000 ms).

## Lighthouse mobile (default simulated throttling), local build
{LHT}

The front page's first run had 4.4 s of total blocking time (cold browser start). The other two runs had 43 ms and 0 ms. The guide's only accessibility audit failure is `heading-order`.

## Bundle and project budget
- `npm run check:performance` (the project's own check): shell 986 KiB (budget 1024), entry JS 160 KiB gzip (200), CSS 16 KiB gzip (50), modelled guide visible 2.44 s. All within budget.
- The build warns that the entry chunk is 531 kB raw (165.6 kB gzip), over Vite's 500 kB warning.
- Service-worker precache: 45 entries, 950 KiB.

## Diagnosis notes
- **Destination list LCP:** the LCP element is the first card image (`bandarban.webp`, `loading=lazy`). Card images are 22-179 KB webp.
- **Guide:** the hero is eager with no `fetchpriority`, and map tiles start before it.
- **Offline packs:** the layout shift comes from the storage card and the size labels (F2).

## Findings
{chr(10).join(sec(x) for x in PF)}

## Project test suites on this commit
- **Backend pytest:** 1614 passed, 1 skipped, 0 failed (4 parallel parts on local databases).
- **Vitest:** frontend 706, staff 52 and ops 19 passed.
- **Build:** succeeds.
""")

LF = [x for x in FD.F if x["prefix"] == "[Latency]"]
w("Latency-Measurements.md", f"""
# Latency measurements

## Method
- **Operation timing:** Playwright drives the real UI at 390x844 in English.
  - *Done* is the wall time from the tap until the expected result is visible.
  - *First feedback* is the first DOM change after pointerdown.
  - *INP* comes from the Event Timing API.
  - Each operation was run 5 times per profile, after one warm-up.
- **The first-visit notice:** it covers buttons on phones (F1). The Slow 4G timings for Reply and Calculate were re-run after waiting for the notice and dismissing it. The blocked first run, median 6175 ms for Reply, is kept in `performance/ops_slow4g.json`.
- **API timing:** 100 sequential requests per read and 30 per write, one client, on the local server only. This is not a load test. P95 is the nearest-rank 95th percentile. Rapid sequential calls hit the API rate limits on two endpoints; their 429 counts are shown and should be read as rate limiting working, not as failures.

## User operations
{OPS}

## API requests (local server)
{API}

## Request waterfall: saving an expense (Slow 4G, 3 traced runs)
The POST is answered after about 375 ms. The expense appears only after about 1350 ms, following three sequential `GET /ledgers/{{id}}` calls, two expense reads, one `/changes` read and the health pair (`performance/diag_expense_waterfall_slow4g.json`, F14).

## Health checks per page change (Slow 4G)
There were 20 health requests over 10 page changes, finishing a median 337.5 ms after each change (`performance/health_per_navigation_slow4g.json`, F4).

## Findings
{chr(10).join(sec(x) for x in LF)}
""")

ax = {}
for g in ["anon", "ver", "tours", "mod", "own", "staff"]:
    try: ax[g] = json.load(open(f"{QA}/evidence/axe_{g}.json"))
    except Exception: pass
a11y_cases = [c for c in CASES if c["module"] == "Accessibility" or c["id"] == "TC-STF-008"]
AF = [x for x in FD.F if x["prefix"] == "[Accessibility]"]
w("Accessibility-Audit.md", f"""
# Accessibility audit

Standard: WCAG 2.2 AA. Tools: axe-core via Playwright (tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa), Lighthouse, plus manual keyboard, focus and text-size checks. Pages were tested in Bangla, light and dark.

## Summary
- **axe on pages:**
  - Guest pages 30/30 and verified-member pages 24/24 pass; owner pages 4/4 pass.
  - Tour pages: 20/22 pass. The tour discussion fails `scrollable-region-focusable` (serious) in both themes.
  - Community moderation: 2/4 pass. It fails `aria-required-children` (critical) in both themes.
  - Staff dashboard: 8/9 sections clean. Tour Operations fails `select-name` (critical) x2.
- **Keyboard:**
  - The skip link works on 6 of 6 page/viewport combinations (#166 still fixed). On a first visit it is the second stop, because the offline notice takes the first (F1).
  - Every focused control shows a focus ring (25 Tab presses).
  - The More actions menu opens by keyboard.
  - Focus is **not** returned after the Report dialog (F10).
- **Text size:** at 130 %, 46 px horizontal overflow on every page (F11). Pages at 200 % on desktop width pass. With reduced motion on, nothing animates and the hero photos do not rotate.
- **Lighthouse accessibility:** 100 on the front page and overview, 98 on the guide (`heading-order`).

## Findings
{chr(10).join(sec(x) for x in AF)}

## All accessibility cases
{table(["TC ID", "Check", "Status", "Actual"], [(c["id"], c["input"][:90], c["status"], c["actual"][:140]) for c in a11y_cases])}
""")

off = [c for c in CASES if c["id"].startswith("TC-OFF-")]
w("Offline-Pack-Audit.md", f"""
# Offline and offline-pack audit

Persistent Chromium profile at 390x844 in Bangla, with the production service worker (Workbox `injectManifest`). The precache holds 45 entries (950 KiB). Runtime caches: public destination API (NetworkFirst), images, fonts, assets and map tiles (CacheFirst).

## Verdict
**Offline works well.**
- Saved guides open after a real browser restart with no connection, in **163 ms**, with advisories, 999, travel, costs and 5/5 images.
- A pack saves in 350 ms on broadband and 1.4 s on Slow 3G, with visible progress.
- A dropped connection during a save is retried once automatically. If the retry also fails, the page says "সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করুন।" and offers Try again, which then succeeds.
- Double taps save once; cancel and delete work and free storage.
- The guest planner estimate is kept offline (#181 fixed).
- Tour chat written offline is queued, shown as "১টি বার্তা পাঠানোর অপেক্ষায়।", and sent exactly once under the right name.
- On a shared phone, sign-out warns about the unsent message and wipes the chat cache and outbox (#146, #147 fixed).

**Gaps:**
- The map is not available offline. The page does not show it, which is acceptable.
- Pages that need the network show a wording that uses "কোড".
- Layout shift on the Offline packs page (F2).

## Cases
{table(["TC ID", "Check", "Status", "Actual", "Evidence"], [(c["id"], c["input"][:80], c["status"], c["actual"][:160], f"[png]({c['evidence']})" if c.get("evidence") else "") for c in off])}

Rows marked "replaces" in Test-Cases.md were corrected by manual review of the screenshot. The first automated check read the wrong element, and each such row says so.
""")

w("Regression-Report.md", f"""
# Regression report

Older issues re-checked on `{FD.SHORT}` against their own steps.

## New regression
- **#218, #219 (closed):** the fix commit `06b5a47` is only on `origin/abd`, so `main` still crashes for verified non-members. Raised as F0 ({link('F0')}), P1.

## Still present (open issues, confirmed again)
{SP}

## Blocked
{BL}

## Fixed and holding
{FX}
""")

order = ["Community", "Community moderation", "Tours", "Localization", "Cost Planner", "Cost Splitter", "Reviews", "Destinations", "Account", "Loading", "Error handling", "Offline / PWA", "Accessibility", "Staff dashboard", "Regression", "Regression (API)", "Performance", "Latency", "Latency (API, local)", "Responsive layout", "Cross-browser / responsive"]
mods = collections.OrderedDict((m, []) for m in order)
for c in CASES: mods.setdefault(c["module"], []).append(c)
def issue_of(c):
    for x in FD.F:
        if c["id"] in x["tests"]: return f"{x['id']} {link(x['id'])}"
    return c.get("issue", "")
parts = []
for m, rows in mods.items():
    if not rows: continue
    parts.append(f"## {m} ({len(rows)})\n" + table(["TC ID", "Module", "Input/Action", "Expected Behaviour", "Actual Output", "Status", "Evidence", "Issue"],
        [(c["id"], c["module"], c["input"][:120], c["expected"][:110], (c["actual"][:200] + (f" (replaces {c['replaces']})" if c.get("replaces") else "")), c["status"], f"[png]({c['evidence']})" if c.get("evidence") and str(c["evidence"]).endswith(".png") else (c.get("evidence") or ""), issue_of(c)) for c in rows]))
w("Test-Cases.md", f"""
# Test cases

**{TOTAL} test cases: {cnt['PASS']} PASS, {cnt['FAIL']} FAIL, {cnt.get('BLOCKED', 0)} BLOCKED, 0 NOT RUN, 0 N/A.** Each row was executed on `{FD.SHORT}`. Where a first automated run was wrong (wrong element or wrong URL), the row was re-run or reviewed by hand, and the note "(replaces …)" shows the original. The full JSON of every row is in `evidence/all_test_cases.json` and `evidence/cases/`.

Not included in the count: the **{DATA['sweep_total']} UI-sweep checks** ({DATA['sweep_summary'].get('PASS')} pass, {DATA['sweep_summary'].get('FAIL')} flagged, triaged in UI-UX-Audit.md; logs in `evidence/cases/sweep_*.jsonl`) and the project's own suites (backend 1614, frontend 706, staff 52, ops 19, all passing).

Status meanings: PASS = expected behaviour observed. FAIL = not observed. BLOCKED = could not be judged because of another defect. NOT RUN = planned but not executed. N/A = not applicable.

{chr(10).join(parts)}
""")

w("GitHub-Issues-Index.md", f"""
# GitHub issues index

Raised in shahriar6130/Abhijatri using existing labels only. Every issue has the full template: environment, steps, expected/actual, measurements, cause (confirmed or suspected), recommendation and acceptance criteria.

## New issues from this audit
{FIND}

## Existing issues re-checked
- **Still present:** {", ".join(f"[{i}]({REPO}/issues/{i[1:]})" for i, *_ in FD.STILL_PRESENT)}.
- **Blocked by F0:** {", ".join(f"[{i}]({REPO}/issues/{i[1:]})" for i, *_ in FD.BLOCKED)}.
- **Regressed:** [#218]({REPO}/issues/218), [#219]({REPO}/issues/219) (see F0).

## Priority breakdown (new issues)
{table(["Priority", "Count", "Findings"], [(p, sum(x['priority']==p for x in FD.F), ", ".join(x['id'] for x in FD.F if x['priority']==p)) for p in ("P1", "P2", "P3")])}

The repository has no P0 label and no finding met a P0 bar (data loss or a security breach for real users). Security-sensitive matters are not tracked here.
""")
print("written", OUT, TOTAL, dict(cnt), "avg score", avg)
for s in scores: print(s[:6])
