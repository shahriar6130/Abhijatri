"""Fail when a tracked file could carry a real credential (Security audit F-01, 22 Oct 2026).

gitleaks scans text, but the audit report that leaked the production database password was a PDF.
Two rules, run in CI and usable locally (``python .github/scripts/check_committed_secrets.py``):

1. A connection URL with an embedded password (postgres, redis, rediss, mysql, mongodb, amqp)
   may only point at a local host or use a known development placeholder password.
2. Binary documents (PDF, Office) may only be committed when listed in ALLOWED_DOCUMENTS after a
   human has checked them for credentials. Audit reports belong outside the repository.
"""

import re
import subprocess
import sys
from urllib.parse import urlsplit

ALLOWED_DOCUMENTS = {
    "Docs/Abhijatri Project Gantt — CSE 3102.xlsx",
    "Docs/Proposal/Abhijatri_Project_Proposal.pdf",
    "Security_Abhijatra.pdf",
    # Generated from repository documents; the full text was scanned for credentials, connection strings,
    # keys and email addresses on 30 October 2026 (no hit).
    "Docs/Abhijatri-DFD.docx",
    "Docs/Abhijatri-SRS-Completion.docx",
    "Docs/Abhijatri-Proposal-Judging-Checklist.docx",
    "Docs/Abhijatri-Venn-Diagram.docx",
    "Docs/Review-Frontend-Manual-Test-Cases.docx",
    "Docs/R08-Rating-Test-Cases.docx",
    "Docs/R11-Reports-Moderation-Audit-Test-Cases.docx",
    # LaTeX build of the data flow diagrams (11 pages, no embedded images or files); the full extracted text
    # was scanned for connection strings, keys, tokens, URLs and email addresses on 6 November 2026 (no hit;
    # "token" and "password" occur only as diagram labels).
    "Docs/Abhijatri-DFD.pdf",
    # Drawing and coverage guides. Every XML part of each file was scanned for connection strings, keys, tokens,
    # credentials and email addresses on 6 November 2026 (no hit); none has embedded media or files.
    "Docs/internal/Abhijatri-DFD-Drawing-Guide.docx",
    "Docs/internal/Abhijatri-Proposal-Coverage.docx",
    "Docs/internal/Abhijatri-Venn-Drawing-Guide.docx",
    # The Gantt chart exported from the project xlsx (LibreOffice, 3 pages, no images or attachments) and the
    # proposal with the connected use-case diagram (LaTeX, 25 pages, one image: the use-case diagram, checked by
    # eye). Full extracted text scanned for connection strings, URLs, keys, tokens and email addresses on
    # 2 December 2026 (no hit).
    "Docs/Proposal/Abhijatri Project Gantt — CSE 3102.pdf",
    "Docs/Proposal/Abhijatri_Project_Proposal_UseCase_Connected.pdf",
    # Project audit workbook (openpyxl, 6 sheets, no images, macros or embedded objects). Every cell was scanned
    # for connection strings, JWTs, keys, passwords, secrets and email addresses on 22 December 2026 (no hit);
    # added with the project leader's approval.
    "Docs/Project-Audit/REQUIREMENTS_TRACEABILITY_MATRIX.xlsx",
    # Cost Splitter test matrix: scanned all archive parts for credential terms, connection strings,
    # JWTs and email addresses on 22 December 2026. The only credential term is a CSRF test description;
    # the workbook has no embedded media, macros or files.
    "Docs/Cost-Splitter/COST_SPLITTER_TEST_MATRIX.xlsx",
    # All 22 pages, including screenshots, extracted text, and document links, were checked for
    # credentials on 24 December 2026. No credentials found. Approved by shahriar6130.
    "Docs/QA/Full-App/Full-App-Fault-Report.pdf",
}
DOCUMENT_SUFFIXES = (".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods")
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "postgres", "redis", "h"}
PLACEHOLDER_PASSWORDS = {"abhijatri_dev", "abhijatri_ci", "pw", "p", "password", "<password>"}
URL = re.compile(
    r"\b(?:postgres(?:ql)?(?:\+psycopg2?)?|rediss?|mysql|mongodb(?:\+srv)?|amqps?)://"
    r"[^\s'\"<>@/:]+:[^\s'\"<>@/]+@[^\s'\"<>/:]+"
)


def tracked_files() -> list[str]:
    output = subprocess.run(
        ["git", "ls-files", "-z"], check=True, capture_output=True
    ).stdout.decode("utf-8")
    return [name for name in output.split("\0") if name]


def problems() -> list[str]:
    found: list[str] = []
    for name in tracked_files():
        if name.lower().endswith(DOCUMENT_SUFFIXES):
            if name not in ALLOWED_DOCUMENTS:
                found.append(f"{name}: binary document not in ALLOWED_DOCUMENTS (check it for credentials first)")
            continue
        try:
            with open(name, encoding="utf-8") as handle:
                text = handle.read()
        except (UnicodeDecodeError, FileNotFoundError, IsADirectoryError):
            continue
        for line_number, line in enumerate(text.splitlines(), start=1):
            for match in URL.finditer(line):
                parts = urlsplit(match.group(0))
                if (parts.hostname or "") in LOCAL_HOSTS or parts.password in PLACEHOLDER_PASSWORDS:
                    continue
                found.append(f"{name}:{line_number}: connection URL with a password for host {parts.hostname}")
    return found


if __name__ == "__main__":
    issues = problems()
    for issue in issues:
        print(f"::error::{issue}")
    if any("binary document" in issue for issue in issues):
        print(
            "A binary document (PDF, Office) was added. Open it and check every sheet or page for credentials, "
            "then add its exact path to ALLOWED_DOCUMENTS in .github/scripts/check_committed_secrets.py in the "
            "same commit, with a comment saying what was checked, when, and who approved it."
        )
    if any("connection URL" in issue for issue in issues):
        print("Remove the credential (rotate it if it was ever pushed) or use a placeholder.")
    sys.exit(1 if issues else 0)
