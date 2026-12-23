"""Turn the saved measurements into pass/fail rows with fixed thresholds (no new measurement here).
Launch: Core Web Vitals 'good' boundaries -- LCP <= 2500 ms, CLS <= 0.1, TBT <= 200 ms (cold median of 5).
Operations: done <= 1000 ms and first visible feedback <= 100 ms (median of 5).
API (local server only): median <= 100 ms."""
import json, os
QA = os.environ["QA"]; P = f"{QA}/performance"; out = []; n = [0]
def add(module, inp, exp, act, ok, ev, **k):
    n[0] += 1; out.append({"id": f"TC-PERF-{n[0]:03d}", "module": module, "input": inp, "expected": exp, "actual": act, "status": "PASS" if ok else "FAIL", "suite": "perf", "kind": "performance", "evidence": ev, **k})
for prof, fn in [("broadband", "launch_broadband.json"), ("slow4g", "launch_slow4g.json"), ("slow3g", "launch_slow3g_subset.json")]:
    d = json.load(open(f"{P}/{fn}"))
    for path, r in d["results"].items():
        c = r["cold"]; lcp, cls, tbt, fcp = c["lcp"], c["cls"], c["tbt"], c["fcp"]
        add("Performance", f"Cold first load of {r['name']} ({d['label']}, 390x844, 5 samples)", "LCP <= 2500 ms, CLS <= 0.1, TBT <= 200 ms (median)",
            f"FCP {fcp['median']:.0f} ms; LCP median {lcp['median']:.0f} ms [{lcp['min']:.0f}-{lcp['max']:.0f}]; CLS {cls['median']} [max {cls['max']}]; TBT {tbt['median']:.0f} ms; warm LCP {r['warm']['lcp']['median']:.0f} ms",
            lcp["median"] <= 2500 and cls["median"] <= 0.1 and tbt["median"] <= 200, f"performance/{fn}", network=prof)
for fn in ["ops_broadband.json", "ops_slow4g.json"]:
    d = json.load(open(f"{P}/{fn}")); ops = dict(d["ops"])
    if fn == "ops_slow4g.json":
        ops.update(json.load(open(f"{P}/ops_slow4g_reply-calc.json"))["ops"])  # re-run after the first-visit notice was dismissed (see F1)
    for name, o in ops.items():
        if not o.get("done"): continue
        dn, fb = o["done"], o.get("feedback") or {}
        ok = dn["median"] <= 1000 and (fb.get("median") is None or fb["median"] <= 100)
        add("Latency", f"{name} ({d['label']}, {o['who']}, 5 samples)", "Done <= 1000 ms; first visible feedback <= 100 ms (median)",
            f"done median {dn['median']:.0f} ms [{dn['min']:.0f}-{dn['max']:.0f}]; feedback {fb.get('median', 'n/a')} ms" + ("; re-run with the notice dismissed" if fn == "ops_slow4g.json" and name in ("Publish a reply", "Calculate an estimate") else ""),
            ok, f"performance/{fn}", network=d["profile"])
a = json.load(open(f"{P}/api_latency_local.json"))
for name, r in a.items():
    add("Latency (API, local)", f"{name}: {r['n']} sequential requests", "Median <= 100 ms on the local server", f"median {r['median']} ms; P95 {r['p95']} ms; max {r['max']} ms; statuses {r['status']}", r["median"] <= 100, "performance/api_latency_local.json", network="local, no throttling")
import glob, statistics
g = json.load(open(f"{P}/guide_visible_slow3g_156.json")); gs = g["stats"]
add("Performance", "#156 re-check: Sajek guide name and summary visible, cold, Slow 3G (400 ms, 400 kbps, CPU x4), 390x844 Bangla, 5 samples", "Within 5000 ms (project target, Platform-Foundation 19.4)",
    f"median {gs['median']} ms [{gs['min']}-{gs['max']}]; FCP ~1750 ms; #156 reported 7.5 s on 8fea266", gs["median"] <= 5000, "performance/guide_visible_slow3g_156.json", network="slow3g", issue="#156")
for slug, name in [("local__", "Front page"), ("local_overview_", "Overview"), ("local_destinations_", "Sajek guide")]:
    runs = [json.load(open(f)) for f in sorted(glob.glob(f"{P}/lighthouse/{slug}*run*.json"))]
    if not runs: continue
    perf = statistics.median(r["scores"]["performance"] for r in runs); a11y = statistics.median(r["scores"]["accessibility"] for r in runs); lcp = statistics.median(r["metrics"]["largest-contentful-paint"] for r in runs)
    add("Performance", f"Lighthouse mobile (simulated Slow 4G, CPU x4), {name}, {len(runs)} runs, local build", "Performance and accessibility scores >= 90 (median)",
        f"performance {[r['scores']['performance'] for r in runs]} (median {perf}); accessibility median {a11y}; LCP median {lcp} ms; failed a11y audits {sorted({a for r in runs for a in r['failed_a11y']}) or 'none'}", perf >= 90 and a11y >= 90, f"performance/lighthouse/{slug}run1.json", network="Lighthouse simulated")
with open(f"{QA}/test-results/cases/perf.jsonl", "w") as f:
    for r in out: r["at"] = "2026-12-23"; f.write(json.dumps(r, ensure_ascii=False) + "\n")
print(len(out), sum(r["status"] == "FAIL" for r in out)); [print(r["id"], r["status"], r["input"][:70], "|", r["actual"][:90]) for r in out if r["status"] == "FAIL"]
