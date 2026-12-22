# TourMate: real-user UX review (22 Dec 2026)

**Builds tested:**
- `main` at `3f925b3`, which is what members get today.
- The open PR #195 (branch `abd`, head `3a20141`), which rewrites the Create Tour form and the tour page. It was tested too, so that nothing below is already fixed there, and so that its new problems are caught before it merges.

**How:** the real app and API run locally, with Chromium driven by Playwright. Several Verified Members were signed in at once in separate browsers: Asha (organiser), Nadia and Rafi (people who want to join), and Karim (not verified). That way, requests, approvals and chat went from one person to another in real time. Screens were checked on desktop (1280 × 860) and phone (390 × 844). All the people and messages are made up.

**Reviewer lens:** the journey a stranger goes through before trusting a group trip. They find the tour, judge it, ask to join, and get approved. Then the group talks and stays safe. Judged against Nielsen's heuristics and the TourMate spec (`Docs/Features/Tourmate.md`).

## What works well

- **Real-time features.** Approval reaches the new member's open page at once. Chat messages reach the other person in under a second, on desktop and phone (TUX-09-1, 09-2).
- **Unverified members** get a clear "Tours is for verified adult members" page with one next step.
- **SOS** asks for confirmation before sending. Emergency numbers are tap-to-call links.
- **Find tours** hides a women-only tour from men, as the policy says.
- **PR #195 fixes several problems on `main`:**
  - the Create Tour form now shows errors under each field;
  - the active tab scrolls into view on phones;
  - system chat messages are signed "Abhijatri" instead of "SYSTEM".

## Findings

| ID | Finding | Where | Severity | Priority | Evidence |
|---|---|---|---|---|---|
| TUX-01 | Every tour page crashes ("Something went wrong") for anyone who isn't already a member, so nobody can join a tour | PR #195 | high | P1 | TUX-01-1 |
| TUX-02 | A member who may not join a tour (for example a man opening a women-only tour's link) gets a crash page instead of an explanation | main | high | P2 | TUX-02-1 |
| TUX-03 | Organisers can't change a tour's title, dates, size, budget or description after saving it. The only way out is "Cancel tour" | main, PR #195 | medium | P2 | TUX-03-1 … 03-3 |
| TUX-04 | People deciding whether to join don't see the budget, departure city, join deadline, minimum group size or the destination's advisory, although the API sends them | main, PR #195 | medium | P2 | TUX-04-1, 03-3 |
| TUX-05 | A join request shows only a first name and a message. There is no Verified badge, age, request date or seats, so the organiser can't judge the request | main, PR #195 | medium | P2 | TUX-05-1, 05-2 |
| TUX-06 | Create Tour form errors: on `main`, every error is the same generic sentence. PR #195 shows one error per submit | main, PR #195 | medium | P3 | TUX-06-1 … 06-5 |
| TUX-07 | The Safety tab lists 999 three times in a row | main | low | P3 | TUX-07-1 |
| TUX-08 | The Tours home shows "Drafts" and "Suggested" headings with nothing under them | main, PR #195 | low | P3 | TUX-08-1, 08-2 |

**Smaller notes (no issue filed):**
- The organiser sees "Report this tour…" on their own tour.
- The private code has no Copy button.
- "1/4" next to the dates isn't explained.
- System messages show "seen by N".

The issue numbers are at the end of this file.

## Issues

- TUX-01: #218
- TUX-02: #219
- TUX-03: #220
- TUX-04: #221
- TUX-05: #222
- TUX-06: #223
- TUX-07: #224
- TUX-08: #225
