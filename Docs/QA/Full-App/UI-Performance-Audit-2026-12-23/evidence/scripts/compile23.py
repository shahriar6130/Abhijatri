"""Merge suite results into one test-case list. Later suites replace earlier rows with the same ID."""
import json, os, glob, collections
QA = os.environ["QA"]; D = f"{QA}/test-results/cases"
SWEEP = sorted(glob.glob(f"{D}/sweep_*.jsonl"))
ORDER = ["offline_A", "offline_B", "offline_C", "offline_D", "states", "journeys_comm", "journeys_tours", "journeys_misc", "journeys_fix", "journeys_fix170",
         "a11y_anon", "a11y_ver", "a11y_tours", "a11y_mod", "a11y_own", "a11y_hand", "a11y_menu", "a11y_fix", "chat_scroll", "regression_api", "regression_ui", "regression_ui_209",
         "regression_ui_211", "regression_ui_fix", "staff", "xb_firefox", "xb_webkit", "viewport_matrix", "perf", "manual_review"]
rows = collections.OrderedDict()
for s in ORDER:
    f = f"{D}/{s}.jsonl"
    if not os.path.exists(f): print("missing", s); continue
    for l in open(f):
        r = json.loads(l); old = rows.get(r["id"])
        if "input" not in r: r["input"] = r.pop("title", ""); r.setdefault("module", "Regression (API)")
        if old: r["replaces"] = f'{old["suite"]}: {old["status"]}'
        rows[r["id"]] = r
cases = list(rows.values())
sw = [json.loads(l) for f in SWEEP for l in open(f)]
json.dump({"cases": cases, "sweep_summary": dict(collections.Counter(r["status"] for r in sw)), "sweep_total": len(sw)}, open(f"{QA}/test-results/all_cases.json", "w"), ensure_ascii=False, indent=0)
c = collections.Counter(r["status"] for r in cases); print("cases", len(cases), dict(c)); print("sweep", len(sw), dict(collections.Counter(r["status"] for r in sw)))
print(collections.Counter(r["module"] for r in cases).most_common())
