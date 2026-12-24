"""Release check: does a deployed API show the repository's current safety advisories? (#176)

Usage (from backend/):
    uv run python scripts/check_live_advisories.py https://<api host>
    LIVE_API_URL=https://<api host> uv run python scripts/check_live_advisories.py

Read-only: it sends GET requests to the public destination API and changes nothing. It fails (exit 1) when

- a destination of ``destination_seed_content.py`` is not served;
- an advisory of the content file that is in force today (``effective_on <= today <= valid_until``, Asia/Dhaka)
  is not shown on its destination (for example "Sajek is closed to tourists", DEF-02);
- every advisory a destination shows is STALE (older than ``ADVISORY_STALE_AFTER_DAYS``), so its only
  safety information is out of date.

A STALE advisory next to a CURRENT one is listed as a warning: re-verify it with
``POST /api/v1/admin/advisories/{id}/verify`` after checking its source.
"""

from __future__ import annotations

import os
import sys
from collections.abc import Callable
from datetime import date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TIMEOUT_SECONDS = 30.0
Fetch = Callable[[str], Any]


def dhaka_today() -> date:
    return datetime.now(ZoneInfo("Asia/Dhaka")).date()


def expected_advisories(destinations: list[dict[str, Any]], today: date) -> dict[str, dict[str, str]]:
    """English destination name -> {stable advisory id: English title} of advisories in force today."""
    from seed_destinations import stable_id

    out: dict[str, dict[str, str]] = {}
    for content in destinations:
        out[content["name_en"]] = {
            str(stable_id("advisory", content["key"], item["key"])): item["title_en"]
            for item in content["advisories"]
            if item["effective_on"] <= today <= item["valid_until"]
        }
    return out


def _all_destinations(fetch: Fetch) -> dict[str, str]:
    """English name -> id of every published destination (follows the list cursor)."""
    out: dict[str, str] = {}
    path: str | None = "/destinations?limit=50"
    while path:
        page = fetch(path)
        out.update({d["name_en"]: d["id"] for d in page.get("items", [])})
        cursor = page.get("next_cursor")
        path = f"/destinations?limit=50&after={quote(cursor, safe='')}" if cursor else None
    return out


def advisory_problems(fetch: Fetch, expected: dict[str, dict[str, str]]) -> tuple[list[str], list[str]]:
    """Problems (fail the check) and warnings. ``fetch(path)`` returns the JSON of ``GET /api/v1{path}``."""
    problems: list[str] = []
    warnings: list[str] = []
    served = _all_destinations(fetch)
    for name in sorted(expected):
        destination_id = served.get(name)
        if destination_id is None:
            problems.append(f"{name}: destination is not served")
            continue
        shown = fetch(f"/destinations/{destination_id}").get("advisories", [])
        shown_ids = {a["id"] for a in shown}
        shown_titles = {a["title_en"] for a in shown}
        for advisory_id, title in sorted(expected[name].items(), key=lambda kv: kv[1]):
            if advisory_id not in shown_ids and title not in shown_titles:
                problems.append(f"{name}: advisory '{title}' is in force but not shown")
        stale = [a for a in shown if a.get("state") == "STALE"]
        if shown and len(stale) == len(shown):
            problems.append(f"{name}: every advisory shown is STALE ({', '.join(a['title_en'] for a in stale)})")
        else:
            warnings += [f"{name}: '{a['title_en']}' is STALE; re-verify it" for a in stale]
    return problems, warnings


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
    from destination_seed_content import DESTINATIONS

    base_url = argv[1] if len(argv) > 1 else os.environ.get("LIVE_API_URL", "")
    if not base_url.startswith(("https://", "http://")):
        print("Usage: check_live_advisories.py <API base URL>  (or set LIVE_API_URL)", file=sys.stderr)
        return 2
    import httpx

    try:
        problems, warnings = advisory_problems(http_fetch(base_url), expected_advisories(DESTINATIONS, dhaka_today()))
    except httpx.HTTPError as error:
        print(f"Advisory content check could not read the API: {error}", file=sys.stderr)
        return 1
    for line in warnings:
        print(f"warning: {line}")
    if problems:
        print("\nAdvisory content check FAILED:", file=sys.stderr)
        for line in problems:
            print(f"  - {line}", file=sys.stderr)
        return 1
    print("\nAdvisory content check passed: every advisory in force is shown, none is the only stale one.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
