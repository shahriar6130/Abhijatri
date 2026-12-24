"""50-user load test of the cost estimator API (proposal NFR01/NFR04, PC-19: p95 below 2 s at 50 users).

Run against a local or staging stack, never production (the public limits would refuse the load and it
would cost the shared host). Start the API with rate limits off for the test, for example:

    RATE_LIMIT_ENABLED=false uv run uvicorn app.main:app --port 8002
    uv run python scripts/planner_load_test.py http://127.0.0.1:8002 --users 50 --seconds 60

Users start one after another over ``--ramp`` seconds (default 10), as real visitors arrive; ``--ramp 0`` starts
all of them in the same instant, a harsher burst. Each virtual user repeats what a traveller does: list destinations, open one destination's options, calculate an
estimate with the first priced option in each group, and sometimes ask what changes the total. Nothing is stored.
Prints p50, p95 and max per endpoint, the error count, and PASS when every endpoint's p95 is below 2 s.
"""

# ruff: noqa: S311  (random choices for simulated travellers, not for security)

from __future__ import annotations

import argparse
import asyncio
import json
import random
import statistics
import time
from collections import defaultdict
from datetime import date, timedelta

import httpx

TARGET_P95 = 2.0


def first_choices(options: dict) -> dict:
    tier = options["tiers"][0] if "standard" not in options["tiers"] else "standard"
    choices: dict[str, object] = {"activities": []}
    for group in options["groups"]:
        if group["selection"] != "choice":
            continue
        priced = [i for i in group["items"] if any(t["tier"] == tier for t in i["tiers"]) and i.get("fixed_days") in (None, 3)]
        choices[group["group"]] = priced[0]["item_key"] if priced else None
    return {"tier": tier, "choices": choices}


async def user(
    client: httpx.AsyncClient, base: str, until: float, timings: dict, errors: dict, start: str, error_times: list, delay: float
) -> None:
    async def call(name: str, method: str, path: str, body: dict | None = None) -> dict | None:
        began = time.perf_counter()
        try:
            response = await client.request(method, base + path, json=body)
            timings[name].append(time.perf_counter() - began)
            if response.status_code != 200:
                errors[f"{name} {response.status_code}"] += 1
                error_times.append(began)
                return None
            return response.json()
        except httpx.HTTPError as error:
            timings[name].append(time.perf_counter() - began)
            errors[f"{name} {type(error).__name__}"] += 1
            return None

    await asyncio.sleep(delay)
    while time.perf_counter() < until:
        listing = await call("destinations", "GET", "/api/v1/planner/destinations")
        if not listing:
            continue
        destination = random.choice(listing["items"])
        options = await call("options", "GET", f"/api/v1/planner/destinations/{destination['id']}/options")
        if not options:
            continue
        picked = first_choices(options)
        body = {"destination_id": destination["id"], "start_date": start, "days": 3, "party": random.randint(1, 8), **picked}
        await call("estimate", "POST", "/api/v1/planner/estimates", body)
        if random.random() < 0.3:
            await call("compare", "POST", "/api/v1/planner/estimates/compare", body)
        await asyncio.sleep(random.uniform(0.5, 1.5))  # think time between actions


def pct(values: list[float], p: float) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(round(p * (len(ordered) - 1))))]


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("base")
    parser.add_argument("--users", type=int, default=50)
    parser.add_argument("--seconds", type=int, default=60)
    parser.add_argument("--ramp", type=float, default=10.0, help="seconds over which the users start")
    parser.add_argument("--json", type=str, help="also write the results to this file")
    args = parser.parse_args()
    start = (date.today() + timedelta(days=30)).isoformat()
    timings: dict[str, list[float]] = defaultdict(list)
    errors: dict[str, int] = defaultdict(int)
    began = time.perf_counter()
    until = began + args.seconds
    error_times: list[float] = []
    # The server closes an idle connection after 5 s (Dockerfile --timeout-keep-alive 5); dropping ours at 4 s
    # avoids reusing a socket the server is closing, which shows up as a ReadError that no user would see.
    limits = httpx.Limits(max_connections=args.users, max_keepalive_connections=args.users, keepalive_expiry=4)
    async with httpx.AsyncClient(timeout=30, limits=limits) as client:
        await asyncio.gather(*(user(client, args.base.rstrip("/"), until, timings, errors, start, error_times, args.ramp * i / args.users) for i in range(args.users)))
    report = {"users": args.users, "seconds": args.seconds, "ramp_seconds": args.ramp, "endpoints": {}, "errors": dict(errors)}
    print(f"{'endpoint':<14}{'requests':>9}{'p50 s':>8}{'p95 s':>8}{'max s':>8}")
    for name, values in timings.items():
        row = {"requests": len(values), "p50": round(statistics.median(values), 3), "p95": round(pct(values, 0.95), 3), "max": round(max(values), 3)}
        report["endpoints"][name] = row
        print(f"{name:<14}{row['requests']:>9}{row['p50']:>8}{row['p95']:>8}{row['max']:>8}")
    total = sum(len(v) for v in timings.values())
    print(f"total requests {total}, errors {sum(errors.values())} {dict(errors) or ''}")
    if error_times:
        offsets = sorted(round(t - began, 1) for t in error_times)
        report["error_seconds"] = offsets
        print(f"errors started at {offsets[0]} s and ended at {offsets[-1]} s after the start")
    passed = not errors and all(r["p95"] < TARGET_P95 for r in report["endpoints"].values())
    report["passed"] = passed
    print("PASS" if passed else "FAIL", f"(target: every p95 below {TARGET_P95} s, no errors)")
    if args.json:
        with open(args.json, "w", encoding="utf-8") as handle:
            json.dump(report, handle, indent=1)
    raise SystemExit(0 if passed else 1)


if __name__ == "__main__":
    asyncio.run(main())
