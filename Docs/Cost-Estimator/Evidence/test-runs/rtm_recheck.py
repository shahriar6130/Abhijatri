"""RTM re-check of the Cost Estimator rows against production (read-only; estimates store nothing)."""
import json, datetime, urllib.request, urllib.error
B = "https://abhijatri-backend.up.railway.app/api/v1"
def call(method, path, body=None, lang="en"):
    req = urllib.request.Request(B + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={"Content-Type": "application/json", "Accept-Language": lang})
    try:
        with urllib.request.urlopen(req, timeout=30) as r: return r.status, json.loads(r.read() or b"null"), dict(r.headers)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw), dict(e.headers)
        except Exception: return e.code, raw.decode()[:200], dict(e.headers)
res = {"run_at": datetime.datetime.utcnow().isoformat() + "Z", "base": B, "tests": []}
def rec(tid, req, ok, detail): res["tests"].append({"id": tid, "requirement": req, "status": "Pass" if ok else "Fail", "detail": detail}); print(tid, "Pass" if ok else "FAIL", detail)

s, dests, _ = call("GET", "/planner/destinations"); dests = dests["items"]
start = (datetime.date.today() + datetime.timedelta(days=21)); start += datetime.timedelta(days=(0 - start.weekday()) % 7)
units = set(); demo = []
for d in dests:
    s, o, _ = call("GET", f"/planner/destinations/{d['id']}/options")
    if o.get("destination", {}).get("is_demo") or o.get("is_demo"): demo.append(d["name"]["en"])
rec("TC-PROD-01", "O3, FR08", s == 200 and not demo and len(dests) == 5, f"{len(dests)} destinations, demo catalogues: {demo or 'none'}")

cox = next(d for d in dests if d["name"]["en"].startswith("Cox"))
s, o, _ = call("GET", f"/planner/destinations/{cox['id']}/options")
pick = {g["group"]: g["items"][0]["item_key"] for g in o["groups"] if g.get("selection") == "choice" and g["items"]}
acts = [i["item_key"] for g in o["groups"] if g.get("selection") == "optional" for i in g["items"]][:2]
body = {"destination_id": cox["id"], "start_date": start.isoformat(), "days": 3, "party": 4, "tier": "standard",
        "choices": {**pick, "activities": acts}}
s, e, h = call("POST", "/planner/estimates", body)
lines = e.get("lines", []) if isinstance(e, dict) else []
rec("TC-PLN-01", "FR08", s == 200 and lines and all({"low", "expected", "high"} <= set(l["cost"]) for l in lines) and all(k in e["display_total"] for k in ("low", "expected", "high")),
    f"{len(lines)} lines, total {e.get('display_total')}")
rec("TC-PLN-02", "FR08", s == 200 and "display_per_person" in e and "shared_expected" in e and "individual_expected" in e, f"per person {e.get('display_per_person')}, shared {e.get('shared_expected')}, individual {e.get('individual_expected')}")
rec("TC-PLN-03", "FR08, O3", s == 200 and all(l["source"].get("verified_on") and l.get("confidence") for l in lines) and e["confidence"]["label"] in ("High", "Medium", "Low"),
    f"every line has source date + confidence; label {e.get('confidence', {}).get('label')}")
units = sorted({l["unit"] for l in lines})
rec("TC-PLN-04", "FR09", len(units) >= 4, f"units in one estimate: {units}")
s2, e2, _ = call("POST", "/planner/estimates", {**body, "party": 2})
rec("TC-PLN-05", "FR08", s2 == 200 and e2["display_total"]["expected"] != e["display_total"]["expected"], f"party 4: {e['display_total']['expected']}, party 2: {e2['display_total']['expected']}")
s3, e3, _ = call("POST", "/planner/estimates", {**body, "days": 99, "party": 0})
fields = sorted(f["field"] for f in e3.get("error", {}).get("field_errors", [])) if isinstance(e3, dict) else []
rec("TC-PLN-06", "FR08", s3 == 422 and {"days", "party"} <= set(fields), f"{s3} field errors {fields}")
rec("TC-PLN-07", "O3", h.get("Cache-Control", h.get("cache-control")) == "no-store" and e.get("rules_version") == "planner-rules-1.0.0", f"rules {e.get('rules_version')}, Cache-Control {h.get('Cache-Control', h.get('cache-control'))}")
s4, e4, _ = call("POST", "/planner/estimates", body, lang="bn")
rec("TC-PLN-08", "O3", s4 == 200 and e4["lines"][0]["name"]["bn"] and e4["disclaimer"]["bn"], "bilingual names and disclaimer present")

s, m, _ = call("GET", f"/destinations/{cox['id']}/pack/manifest")
s, pack, _ = call("GET", f"/destinations/{cox['id']}/pack")
keys = sorted(pack.keys()) if isinstance(pack, dict) else []
cost_keys = [k for k in keys if "cost" in k or "price" in k or "planner" in k]
rec("TC-PCK-03", "FR10", s == 200 and bool(cost_keys), f"pack keys with costs: {cost_keys}")

s, lp, _ = call("GET", f"/planner/destinations/{cox['id']}/live-places?kind=hotel&lang=en")
rec("TC-PLN-09 (info)", "FR08 live places", True, f"live places answer {s}: {lp.get('error', {}).get('code') if isinstance(lp, dict) and 'error' in lp else ('items ' + str(len(lp.get('items', []))) if isinstance(lp, dict) else lp)}")
s, b, _ = call("POST", "/planner/estimates/compare", body)
rec("TC-PLN-10 (info)", "PC-13 iii", True, f"compare endpoint on production answers {s} (M2 not deployed yet)")
json.dump(res, open("rtm-cost-estimator-recheck.json", "w"), indent=1, ensure_ascii=False)
