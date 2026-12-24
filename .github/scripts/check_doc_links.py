"""Fail when README.md or a document under Docs/ links to a repository file that does not exist (#178).

The Docs restructure (#109) moved files and left README links pointing at 404 pages. This checks every relative
Markdown link in tracked files: ``[text](path)`` and ``[text](<path with spaces>)``, resolved from the linking
file's folder. Web links, mail links and in-page anchors are skipped, and so is anything inside fenced code.
Run locally with ``python .github/scripts/check_doc_links.py``.
"""

import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[2]
CHECKED = ("README.md", "Docs/")
LINK = re.compile(r"\]\(\s*<?([^)>\s]+)>?(?:\s+\"[^\"]*\")?\s*\)")
FENCE = re.compile(r"^(```|~~~).*?^\1", re.S | re.M)


def tracked_markdown() -> list[str]:
    files = subprocess.run(["git", "ls-files", "*.md"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines()
    return [f for f in files if f == CHECKED[0] or f.startswith(CHECKED[1])]


def broken_links(path: str, text: str) -> list[tuple[int, str]]:
    found = []
    for match in LINK.finditer(FENCE.sub(lambda m: "\n" * m.group(0).count("\n"), text)):
        target = match.group(1).split("#", 1)[0]
        if not target or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target):
            continue  # an anchor in this page, or a web or mail link
        resolved = (ROOT / path).parent / unquote(target)
        if not resolved.exists():
            found.append((text.count("\n", 0, match.start()) + 1, target))
    return found


def main() -> int:
    problems = [
        f"{path}:{line}: {target}"
        for path in tracked_markdown()
        for line, target in broken_links(path, (ROOT / path).read_text(encoding="utf-8", errors="replace"))
    ]
    if problems:
        print("Broken relative links (fix the path or remove the link):")
        print("\n".join(f"  {p}" for p in problems))
        return 1
    print(f"Relative links OK in {len(tracked_markdown())} files.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
