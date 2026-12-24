"""Abhijatri test register and run log (Docs/Testing).

Every automated test run (backend pytest, member-app Vitest, staff-app Vitest) is stacked here:

* ``Docs/Testing/test-register.json`` is the source of truth: every test suite and test case ever seen, with a
  stable ID (``BE-PLANNER-HTTP-007``), the date it was added, its last result, and every run.
* ``Docs/Testing/Test-Cases.md`` (the register) and ``Docs/Testing/Test-Runs.md`` (the run log, newest first) are
  rendered from it. Do not edit them by hand.

The recorders call :func:`ingest`; this file only uses the standard library, so the Vitest reporter can run it with
any Python 3.10+. Recording is skipped on CI (``CI`` set) and when ``ABHIJATRI_TEST_RECORD=0``.

Command line (from the repository root)::

    python tools/test-records/testrecords.py render                # rebuild both Markdown files from the JSON
    python tools/test-records/testrecords.py ingest raw.json       # what the Vitest reporter does
    python tools/test-records/testrecords.py manual --suite "QA Phase 1 manual" --passed 40 --failed 2 \\
        --blocked 1 --doc Docs/QA-Phase1-Manual-Test-Cases.md --notes "R11 F-3 open"
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "Docs" / "Testing"
STATE = OUT / "test-register.json"
CASES_MD = OUT / "Test-Cases.md"
RUNS_MD = OUT / "Test-Runs.md"
LOCK = OUT / ".lock"
FORMAT = "abhijatri-test-register-1"
DHAKA = timezone(timedelta(hours=6), "Asia/Dhaka")  # Bangladesh has no daylight saving time

SUITES: dict[str, dict[str, str]] = {
    "backend": {"prefix": "BE", "title": "Backend API (pytest)", "folder": "backend", "command": "cd backend && uv run pytest"},
    "frontend": {"prefix": "FE", "title": "Member app (Vitest)", "folder": "frontend", "command": "cd frontend && npm test"},
    "staff": {"prefix": "ST", "title": "Staff app (Vitest)", "folder": "staff", "command": "cd staff && npm test"},
}
MANUAL_SUITES = [
    ("Docs/QA-Phase1-Manual-Test-Cases.md", "Phase 1 updates, moderation dashboard and member dashboard (manual QA)"),
    ("Docs/Handoff-Testing.md", "R12 offline and installable app, R13 offline packs (manual, on devices)"),
    ("Docs/Testing/Testing-and-Implementation-Irfan.md", "Verified Members and Tours, staff dashboards (manual)"),
    ("Docs/R08-Rating-Test-Cases.docx", "R08 ratings (manual)"),
    ("Docs/R11-Reports-Moderation-Audit-Test-Cases.docx", "R11 reports, moderation and audit (manual)"),
]
MAX_LISTED = 25  # new or removed IDs listed per run before "and N more"
MAX_FAILURES = 60


# ---------------------------------------------------------------- helpers


def enabled() -> bool:
    if os.environ.get("CI", "").strip().lower() not in ("", "0", "false", "no"):
        return False
    return os.environ.get("ABHIJATRI_TEST_RECORD", "1").strip().lower() not in ("0", "false", "no", "off")


_SECRETS = [
    (re.compile(r"(\w+://)[^/@\s:]+:[^/@\s]+@"), r"\1***:***@"),  # credentials inside URLs
    (re.compile(r"(?i)\b(password|passwd|secret|token|api[_-]?key|pepper)(\s*[=:]\s*)\S+"), r"\1\2***"),
]


def redact(text: str) -> str:
    for pattern, replacement in _SECRETS:
        text = pattern.sub(replacement, text)
    return text


def cell(text: Any) -> str:
    """A safe Markdown table cell."""
    return str(text).replace("\\", "\\\\").replace("|", "\\|").replace("\r", " ").replace("\n", " ").strip()


def humanize(name: str) -> str:
    base = name.split("::")[-1]
    base = re.sub(r"^test_?", "", base).replace("_", " ").strip()
    return (base[:1].upper() + base[1:]) if base else name


def first_line(doc: str | None) -> str:
    if not doc:
        return ""
    for line in doc.strip().splitlines():
        if line.strip():
            return line.strip()
    return ""


def file_code(suite: str, path: str) -> str:
    """tests/test_planner_http.py -> PLANNER-HTTP; src/api/reviewAuthor.test.ts -> API-REVIEW-AUTHOR."""
    p = path.replace("\\", "/")
    if suite == "backend":
        stem = p.rsplit("/", 1)[-1].removesuffix(".py")
        stem = re.sub(r"^test_", "", stem)
    else:
        stem = re.sub(r"^src/", "", p)
        stem = re.sub(r"\.(test|spec)\.[cm]?[jt]sx?$", "", stem)
        stem = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", stem)
    return re.sub(r"[^A-Za-z0-9]+", "-", stem).strip("-").upper()


def day(stamp: str) -> str:
    """'2026-12-02...' -> '2 Dec 2026'."""
    d = datetime.strptime(stamp[:10], "%Y-%m-%d")
    return f"{d.day} {d:%b %Y}"


def duration(seconds: float | None) -> str:
    if seconds is None:
        return "n/a"
    seconds = round(seconds)
    minutes, secs = divmod(seconds, 60)
    return f"{minutes} min {secs} s" if minutes else f"{secs} s"


def number(n: int) -> str:
    return f"{n:,}"


def git(*args: str) -> str:
    try:
        done = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, timeout=10, check=False)
    except (OSError, subprocess.SubprocessError):
        return ""
    return done.stdout.strip() if done.returncode == 0 else ""


def git_info() -> dict[str, Any]:
    dirty = git("status", "--porcelain", "--untracked-files=no", "--", ".", ":(exclude)Docs/Testing")
    return {
        "branch": git("rev-parse", "--abbrev-ref", "HEAD") or "unknown",
        "commit": git("rev-parse", "--short", "HEAD") or "unknown",
        "dirty": bool(dirty),
        "by": git("config", "user.name") or "unknown",
    }


@contextmanager
def locked() -> Iterator[None]:
    """One writer at a time (the backend and frontend suites may finish together)."""
    OUT.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + 30
    while True:
        try:
            fd = os.open(LOCK, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.close(fd)
            break
        except FileExistsError:
            try:
                if time.time() - LOCK.stat().st_mtime > 120:
                    LOCK.unlink(missing_ok=True)  # left behind by a killed run
                    continue
            except FileNotFoundError:
                continue
            if time.monotonic() > deadline:
                raise TimeoutError(f"{LOCK} is held by another run") from None
            time.sleep(0.2)
    try:
        yield
    finally:
        LOCK.unlink(missing_ok=True)


def load() -> dict[str, Any]:
    if STATE.exists():
        state = json.loads(STATE.read_text(encoding="utf-8"))
        if state.get("format") != FORMAT:
            raise ValueError(f"{STATE}: unknown format {state.get('format')!r}")
        return state
    return {"format": FORMAT, "suites": {}, "runs": []}


def save(state: dict[str, Any]) -> None:
    tmp = STATE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, STATE)


# ---------------------------------------------------------------- recording


_RANK = {"skipped": 0, "passed": 1, "failed": 2, "error": 3}


def _next_number(cases: dict[str, Any]) -> int:
    numbers = [int(c["id"].rsplit("-", 1)[1]) for c in cases.values()]
    return max(numbers, default=0) + 1


def ingest(raw: dict[str, Any]) -> dict[str, Any]:
    """Stack one automated run into the register. Returns the run entry.

    ``raw``: {"suite": "backend"|"frontend"|"staff", "full": bool, "interrupted": bool, "scope": str,
    "duration": seconds, "files": {path: about}, "errors": [str],
    "cases": [{"file", "name", "param", "title", "kind", "outcome", "message"}]}
    """
    suite_name = raw["suite"]
    if suite_name not in SUITES:
        raise ValueError(f"unknown suite {suite_name!r}")
    with locked():
        state = load()
        run = _ingest(state, raw)
        save(state)
        render(state)
    return run


def _ingest(state: dict[str, Any], raw: dict[str, Any]) -> dict[str, Any]:
    suite_name = raw["suite"]
    suite = state["suites"].setdefault(suite_name, {"files": {}})
    files: dict[str, Any] = suite["files"]
    first_run = not any(f["cases"] for f in files.values())
    now = datetime.now(DHAKA)
    today = now.date().isoformat()
    run_id = f"R{len(state['runs']) + 1:04d}"

    counts = {"passed": 0, "failed": 0, "skipped": 0, "error": 0}
    grouped: dict[tuple[str, str], dict[str, Any]] = {}
    for case in raw["cases"]:
        outcome = case["outcome"] if case["outcome"] in counts else "skipped"
        counts[outcome] += 1
        key = (case["file"], case["name"])
        group = grouped.setdefault(key, {"outcomes": set(), "params": 0, "title": case.get("title") or humanize(case["name"]),
                                         "kind": case.get("kind") or "unit", "messages": []})
        group["outcomes"].add(outcome)
        group["params"] += 1 if case.get("param") else 0
        if outcome in ("failed", "error"):
            group["messages"].append((case.get("param"), redact(first_line(case.get("message")) or outcome)))

    new_ids: list[str] = []
    failures: list[dict[str, str]] = []
    for (path, name), group in grouped.items():
        outs = group["outcomes"]
        result = "error" if "error" in outs else "failed" if "failed" in outs else "passed" if "passed" in outs else "skipped"
        entry = files.get(path)
        if entry is None:
            entry = files[path] = {"code": file_code(suite_name, path), "about": "", "added": today, "removed": None, "cases": {}}
        entry["removed"] = None
        about = first_line(raw.get("files", {}).get(path))
        if about:
            entry["about"] = about
        cases = entry["cases"]
        case = cases.get(name)
        if case is None:
            case = cases[name] = {"id": f"{SUITES[suite_name]['prefix']}-{entry['code']}-{_next_number(cases):03d}",
                                  "added": today, "removed": None, "params": group["params"]}
            new_ids.append(case["id"])
        if raw.get("full"):  # a filtered run may select only some parameters
            case["params"] = group["params"]
        if case.get("last") != result:  # "since" only moves when the result changes, so a passing run stays quiet in git
            case["since"] = run_id
        case.update(title=group["title"], kind=group["kind"], removed=None, last=result)
        for param, message in group["messages"]:
            if len(failures) < MAX_FAILURES:
                label = f"{path}::{name}" + (f"[{param}]" if param else "")
                failures.append({"id": case["id"], "test": label, "message": message[:300]})

    removed_ids: list[str] = []
    complete = raw.get("full") and not raw.get("interrupted") and not raw.get("errors")
    if complete:
        for path, entry in files.items():
            for name, case in entry["cases"].items():
                if case.get("removed") is None and (path, name) not in grouped:
                    case["removed"] = today
                    removed_ids.append(case["id"])
            if entry.get("removed") is None and all(c.get("removed") for c in entry["cases"].values()):
                entry["removed"] = today

    if raw.get("interrupted"):
        status = "INTERRUPTED"
    elif counts["failed"] or counts["error"] or raw.get("errors"):
        status = "FAILED"
    elif not raw["cases"]:
        status = "NO TESTS"
    else:
        status = "PASSED"
    run = {
        "id": run_id, "suite": suite_name, "kind": "automatic", "at": now.strftime("%Y-%m-%d %H:%M"),
        **git_info(), "scope": redact(raw.get("scope") or ""), "full": bool(raw.get("full")), "status": status,
        "counts": counts, "duration": raw.get("duration"), "first_run": first_run and bool(grouped),
        "new": new_ids, "removed": removed_ids, "failures": failures,
        "errors": [redact(first_line(e))[:300] for e in raw.get("errors", [])][:20],
    }
    state["runs"].append(run)
    return run


def manual(suite: str, passed: int, failed: int, blocked: int, doc: str | None, notes: str | None,
           tester: str | None) -> dict[str, Any]:
    """Stack a manual (by hand) test pass, for example a section of QA-Phase1-Manual-Test-Cases.md."""
    with locked():
        state = load()
        now = datetime.now(DHAKA)
        info = git_info()
        if tester:
            info["by"] = tester
        run = {
            "id": f"R{len(state['runs']) + 1:04d}", "suite": suite, "kind": "manual", "at": now.strftime("%Y-%m-%d %H:%M"),
            **info, "scope": doc or "", "full": False,
            "status": "FAILED" if failed else ("BLOCKED" if blocked else "PASSED"),
            "counts": {"passed": passed, "failed": failed, "blocked": blocked}, "notes": notes or "",
        }
        state["runs"].append(run)
        save(state)
        render(state)
    return run


# ---------------------------------------------------------------- rendering

_RESULT = {"passed": "pass", "failed": "**FAIL**", "error": "**ERROR**", "skipped": "skip"}


def _live(entry: dict[str, Any]) -> list[dict[str, Any]]:
    return sorted((c for c in entry["cases"].values() if not c.get("removed")), key=lambda c: c["id"])


def _case_header(suite: str) -> list[str]:
    if suite == "backend":
        return ["| ID | Test case | Test function | Type | Added | Last result |", "|---|---|---|---|---|---|"]
    return ["| ID | Test case | Added | Last result |", "|---|---|---|---|"]


def _case_row(suite: str, name: str, case: dict[str, Any]) -> str:
    title = cell(case["title"]) + (f" × {case['params']}" if case.get("params") else "")
    result = _RESULT.get(case["last"], case["last"])
    if case["last"] in ("failed", "error"):
        result += f" since {case.get('since', '?')}"
    if suite == "backend":
        return f"| {case['id']} | {title} | `{cell(name)}` | {case['kind']} | {day(case['added'])} | {result} |"
    return f"| {case['id']} | {title} | {day(case['added'])} | {result} |"


def _last_run(state: dict[str, Any], suite: str) -> dict[str, Any] | None:
    return next((r for r in reversed(state["runs"]) if r["suite"] == suite), None)


def _counts_text(run: dict[str, Any]) -> str:
    c = run["counts"]
    if run["kind"] == "manual":
        return f"{number(c['passed'])} passed · {number(c['failed'])} failed · {number(c.get('blocked', 0))} blocked"
    text = (f"{number(c['passed'])} passed · {number(c['failed'])} failed · {number(c['skipped'])} skipped"
            f" · {number(c['error'])} errors")
    if run.get("errors"):
        text += f" · {len(run['errors'])} collection errors"
    return text


def _commit_text(run: dict[str, Any]) -> str:
    return f"`{run['branch']}` @ `{run['commit']}`" + (" (with uncommitted changes)" if run.get("dirty") else "")


def _suite_title(name: str) -> str:
    return SUITES[name]["title"] if name in SUITES else name


def render(state: dict[str, Any] | None = None) -> None:
    state = state or load()
    OUT.mkdir(parents=True, exist_ok=True)
    CASES_MD.write_text(render_cases(state), encoding="utf-8")
    RUNS_MD.write_text(render_runs(state), encoding="utf-8")


def render_cases(state: dict[str, Any]) -> str:
    runs = state["runs"]
    updated = f"{day(runs[-1]['at'])} {runs[-1]['at'][11:]} (Dhaka), run {runs[-1]['id']}" if runs else "no run recorded yet"
    out = [
        "# Abhijatri test cases (register)",
        "",
        "> **Generated file, do not edit by hand.** Every local test run updates it (`tools/test-records/`). "
        "To change a description, change the test: the first line of its docstring, otherwise its name. "
        "The run-by-run history is in [Test-Runs.md](Test-Runs.md).",
        "",
        f"**Last updated:** {updated}.",
        "",
        "**How to read it.** Each automated test case has a stable ID: suite (`BE` backend, `FE` member app, "
        "`ST` staff app), test file, number. IDs are never reused; a deleted test moves to section 4 with its "
        "removal date. *Last result* is from the most recent run that included the test. `× n` means a "
        "parametrised test that runs n cases. *Type* `integration` needs PostgreSQL (`TEST_DATABASE_URL`); "
        "without it those tests are skipped.",
        "",
        "## 1. Summary",
        "",
        "| Suite | Command | Test files | Test cases | Last run | Result |",
        "|---|---|---|---|---|---|",
    ]
    for name, meta in SUITES.items():
        files = state["suites"].get(name, {}).get("files", {})
        live_files = [f for f in files.values() if not f.get("removed")]
        n_cases = sum(len(_live(f)) for f in live_files)
        last = _last_run(state, name)
        result = f"{last['status']}: {_counts_text(last)}" if last else "not run yet"
        when = f"{last['id']}, {day(last['at'])} {last['at'][11:]}" if last else "n/a"
        out.append(f"| {meta['title']} | `{meta['command']}` | {len(live_files)} | {number(n_cases)} | {when} | {result} |")
    out += ["", "## 2. Automated test suites", ""]

    for index, (name, meta) in enumerate(SUITES.items(), start=1):
        files = state["suites"].get(name, {}).get("files", {})
        live = {p: f for p, f in sorted(files.items()) if not f.get("removed")}
        out += [f"### 2.{index} {meta['title']}", "", f"Run with `{meta['command']}` (folder `{meta['folder']}/`).", ""]
        if not live:
            out += ["*No run recorded yet. Run the suite once and it appears here.*", ""]
            continue
        out += ["| Suite ID | Test file | What it covers | Cases | Last results |", "|---|---|---|---|---|"]
        for path, entry in live.items():
            cases = _live(entry)
            tally: dict[str, int] = {}
            for c in cases:
                tally[c["last"]] = tally.get(c["last"], 0) + 1
            results = ", ".join(f"{n} {_RESULT[k].strip('*').lower()}" for k, n in sorted(tally.items(), key=lambda kv: -_RANK[kv[0]]))
            anchor = f"{meta['prefix']}-{entry['code']}".lower()
            out.append(f"| [{meta['prefix']}-{entry['code']}](#{anchor}) | `{meta['folder']}/{cell(path)}` | "
                       f"{cell(entry.get('about') or '')} | {len(cases)} | {results} |")
        out.append("")
        for path, entry in live.items():
            out += [f"#### {meta['prefix']}-{entry['code']}", "",
                    f"`{meta['folder']}/{path}`" + (f": {cell(entry['about'])}" if entry.get("about") else ""), "",
                    *_case_header(name)]
            for case_name, case in sorted(((n, c) for n, c in entry["cases"].items() if not c.get("removed")),
                                          key=lambda nc: nc[1]["id"]):
                out.append(_case_row(name, case_name, case))
            out.append("")

    out += ["## 3. Manual test suites", "",
            "Checked by hand; record a manual pass in the run log with "
            "`python tools/test-records/testrecords.py manual --suite \"<name>\" --passed N --failed N --blocked N "
            "--doc <file> --notes \"...\"`.", "",
            "| Document | What it covers | Last recorded pass |", "|---|---|---|"]
    for doc, about in MANUAL_SUITES:
        last = next((r for r in reversed(runs) if r["kind"] == "manual" and r.get("scope") == doc), None)
        when = f"{last['id']}, {day(last['at'])}: {last['status']}" if last else "none recorded"
        if (ROOT / doc).exists():
            link = os.path.relpath(ROOT / doc, OUT).replace("\\", "/")
            out.append(f"| [{doc}]({link.replace(' ', '%20')}) | {about} | {when} |")
        else:  # removed in the Docs restructure (525e3ca, 15 Dec 2026); named, never linked (#178)
            out.append(f"| {doc} (no longer in the repository) | {about} | {when} |")
    out += ["", "## 4. Removed test cases", ""]
    removed = [(meta["prefix"], meta["folder"], path, n, c) for name, meta in SUITES.items()
               for path, f in state["suites"].get(name, {}).get("files", {}).items()
               for n, c in f["cases"].items() if c.get("removed")]
    if not removed:
        out += ["None so far.", ""]
    else:
        out += ["| ID | Test case | File | Added | Removed |", "|---|---|---|---|---|"]
        for _prefix, folder, path, case_name, case in sorted(removed, key=lambda r: r[4]["id"]):
            out.append(f"| {case['id']} | `{cell(case_name)}` | `{folder}/{cell(path)}` | {day(case['added'])} | {day(case['removed'])} |")
        out.append("")
    return "\n".join(out) + "\n"


def _id_list(ids: list[str]) -> str:
    shown = ", ".join(ids[:MAX_LISTED])
    return shown + (f", and {len(ids) - MAX_LISTED} more" if len(ids) > MAX_LISTED else "")


def render_runs(state: dict[str, Any]) -> str:
    runs = state["runs"]
    out = [
        "# Abhijatri test runs (newest first)",
        "",
        "> **Generated file, do not edit by hand.** Every local run of `uv run pytest` (backend) and `npm test` "
        "(member app, staff app) adds an entry automatically; CI runs are not recorded. Manual passes are added with "
        "`python tools/test-records/testrecords.py manual ...`. Test case IDs are explained in "
        "[Test-Cases.md](Test-Cases.md).",
        "",
        "## Latest result per suite",
        "",
        "| Suite | Run | When (Dhaka) | Branch and commit | Scope | Result |",
        "|---|---|---|---|---|---|",
    ]
    seen: list[str] = []
    for run in reversed(runs):
        if run["suite"] in seen:
            continue
        seen.append(run["suite"])
        scope = "full suite" if run.get("full") else cell(run.get("scope") or "partial")
        out.append(f"| {cell(_suite_title(run['suite']))} | [{run['id']}](#{run['id'].lower()}) | {day(run['at'])} {run['at'][11:]} | "
                   f"{_commit_text(run)} | {scope} | **{run['status']}**: {_counts_text(run)} |")
    if not runs:
        out.append("| (none yet) | | | | | |")
    out += ["", "## Runs", ""]
    for run in reversed(runs):
        out += [f"### {run['id']}", "",
                f"**{cell(_suite_title(run['suite']))}** · {day(run['at'])} {run['at'][11:]} (Dhaka) · **{run['status']}**", "",
                f"- **Result:** {_counts_text(run)}" + (f" · {duration(run.get('duration'))}" if run["kind"] == "automatic" else ""),
                f"- **Code:** {_commit_text(run)} · run by {cell(run.get('by', 'unknown'))}"]
        if run["kind"] == "manual":
            out.append(f"- **Type:** manual pass" + (f" of `{cell(run['scope'])}`" if run.get("scope") else ""))
            if run.get("notes"):
                out.append(f"- **Notes:** {cell(run['notes'])}")
            out.append("")
            continue
        out.append("- **Scope:** " + ("full suite" if run.get("full") else "partial run") +
                   (f" (`{cell(run['scope'])}`)" if run.get("scope") else ""))
        if run.get("first_run"):
            out.append(f"- **Register started:** {number(len(run['new']))} test cases recorded for this suite.")
        elif run.get("new"):
            out.append(f"- **New test cases ({len(run['new'])}):** {_id_list(run['new'])}")
        if run.get("removed"):
            out.append(f"- **Removed test cases ({len(run['removed'])}):** {_id_list(run['removed'])}")
        for error in run.get("errors", []):
            out.append(f"- **Collection error:** {cell(error)}")
        if run.get("failures"):
            out += ["", "| Failed | Test | Message |", "|---|---|---|"]
            for f in run["failures"]:
                out.append(f"| {f['id']} | `{cell(f['test'])}` | {cell(f['message'])} |")
            total = run["counts"]["failed"] + run["counts"]["error"]
            if total > len(run["failures"]):
                out.append(f"| | | and {total - len(run['failures'])} more |")
        out.append("")
    return "\n".join(out) + "\n"


# ---------------------------------------------------------------- command line


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("render", help="rebuild Test-Cases.md and Test-Runs.md from test-register.json")
    ing = sub.add_parser("ingest", help="stack one raw run (JSON file written by a recorder)")
    ing.add_argument("raw", type=Path)
    man = sub.add_parser("manual", help="stack a manual test pass")
    man.add_argument("--suite", required=True, help="name of the manual suite or section")
    man.add_argument("--passed", type=int, default=0)
    man.add_argument("--failed", type=int, default=0)
    man.add_argument("--blocked", type=int, default=0)
    man.add_argument("--doc", help="the test-case document, for example Docs/QA-Phase1-Manual-Test-Cases.md")
    man.add_argument("--notes")
    man.add_argument("--tester", help="who ran it (default: git user.name)")
    args = parser.parse_args(argv)

    if args.command == "render":
        with locked():
            render(load())
        print(f"rendered {CASES_MD.relative_to(ROOT).as_posix()} and {RUNS_MD.relative_to(ROOT).as_posix()}")
    elif args.command == "ingest":
        run = ingest(json.loads(args.raw.read_text(encoding="utf-8")))
        print(f"test records: {run['id']} {run['status']} stacked in {RUNS_MD.relative_to(ROOT).as_posix()}")
    else:
        if min(args.passed, args.failed, args.blocked) < 0:
            parser.error("counts cannot be negative")
        run = manual(args.suite, args.passed, args.failed, args.blocked, args.doc, args.notes, args.tester)
        print(f"test records: manual run {run['id']} {run['status']} stacked in {RUNS_MD.relative_to(ROOT).as_posix()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
