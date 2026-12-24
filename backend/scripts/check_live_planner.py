"""Release check: does a deployed API serve the researched planner prices, not the demo set? (#175)

Usage (from backend/):
    uv run python scripts/check_live_planner.py https://<api host>
    LIVE_API_URL=https://<api host> uv run python scripts/check_live_planner.py

Read-only: it sends GET requests to the public planner API and changes nothing. It fails (exit 1) when

- a destination of the research files (``scripts/planner_seed/*.json``, not ``demo.json``) has no price list;
- any destination answers ``is_demo: true``;
- a destination offers an item its research file does not list (for example the demo-only ``parasailing``),
  or misses one that the research file lists.

Run it after every deployment and after loading prices (H11 deployment checklist).
"""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

SEED_DIR = Path(__file__).resolve().parent / "planner_seed"
DEMO_FILE = "demo.json"
TIMEOUT_SECONDS = 30.0

Fetch = Callable[[str], Any]


def research_items(seed_dir: Path = SEED_DIR) -> dict[str, set[str]]:
    """English destination name -> item keys the research files list (comments and the demo file left out)."""
    out: dict[str, set[str]] = {}
    for path in sorted(seed_dir.glob("*.json")):
        if path.name == DEMO_FILE:
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("is_demo"):
            continue
        for destination in data.get("destinations", []):
            keys = out.setdefault(destination["name_en"], set())
            keys.update(item["item_key"] for item in destination.get("items", []))
    return {name: keys for name, keys in out.items() if keys}


def offered_items(options: dict[str, Any]) -> set[str]:
    return {item["item_key"] for group in options.get("groups", []) for item in group.get("items", [])}


def planner_problems(fetch: Fetch, expected: dict[str, set[str]]) -> tuple[list[str], list[str]]:
    """Problems and an operator summary. ``fetch(path)`` returns the decoded JSON of ``GET /api/v1{path}``."""
    problems: list[str] = []
    summary: list[str] = []
    listed = {d["name"]["en"]: d for d in fetch("/planner/destinations").get("items", [])}
    for name in sorted(set(listed) - set(expected)):
        if listed[name].get("is_demo"):
            problems.append(f"{name}: serves demo prices (is_demo true) and has no research file")
    for name in sorted(expected):
        destination = listed.get(name)
        if destination is None:
            problems.append(f"{name}: no price list is served (GET /planner/destinations does not list it)")
            continue
        options = fetch(f"/planner/destinations/{destination['id']}/options")
        offered = offered_items(options)
        if destination.get("is_demo") or options.get("is_demo"):
            problems.append(f"{name}: serves demo prices (is_demo true)")
        extra = sorted(offered - expected[name])
        missing = sorted(expected[name] - offered)
        if extra:
            problems.append(f"{name}: offers items that are not in its research file: {', '.join(extra)}")
        if missing:
            problems.append(f"{name}: does not offer researched items: {', '.join(missing)}")
        summary.append(f"{name}: {len(offered)} item(s), catalogue {str(options.get('catalogue_version', ''))[:12]}")
    return problems, summary


def http_fetch(base_url: str) -> Fetch:
    import ssl

    import httpx
    import truststore

    # The operating system's certificate store, as the app uses (works behind company TLS inspection too).
    client = httpx.Client(base_url=base_url.rstrip("/") + "/api/v1", timeout=TIMEOUT_SECONDS, follow_redirects=False,
                          verify=truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT),
                          headers={"Accept": "application/json", "User-Agent": "abhijatri-release-check"})

    def fetch(path: str) -> Any:
        response = client.get(path)
        response.raise_for_status()
        return response.json()

    return fetch


def main(argv: list[str]) -> int:
    base_url = argv[1] if len(argv) > 1 else os.environ.get("LIVE_API_URL", "")
    if not base_url.startswith(("https://", "http://")):
        print("Usage: check_live_planner.py <API base URL>  (or set LIVE_API_URL)", file=sys.stderr)
        return 2
    import httpx

    try:
        problems, summary = planner_problems(http_fetch(base_url), research_items())
    except httpx.HTTPError as error:
        print(f"Planner content check could not read the API: {error}", file=sys.stderr)
        return 1
    for line in summary:
        print(line)
    if problems:
        print("\nPlanner content check FAILED:", file=sys.stderr)
        for line in problems:
            print(f"  - {line}", file=sys.stderr)
        return 1
    print("\nPlanner content check passed: researched prices only, no demo data.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
