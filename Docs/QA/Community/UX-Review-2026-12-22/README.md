# Community: real-user UX review (22 Dec 2026)

**Build tested:** `main` at `3f925b3` (frontend and backend), run locally with the real API, a fake sign-in provider and seeded data.
**How:** Chromium driven by Playwright, several members signed in at the same time in separate browsers, so posts, replies, reports and join requests went from one real person to another. Desktop (1280 × 860) and phone (390 × 844), English and Bangla.
**Test people:** Asha, Rafi, Nadia and Tanvir (Verified Members) and Karim (not verified). All names and messages are made up; no real person's data appears in any screenshot.
**Reviewer lens:** Nielsen's heuristics (visibility of system status, error recovery, recognition over recall), the trust and safety needs of a travel community, and WCAG 2.2 where it applies.

Not tested: photo upload (local run has no storage bucket, so uploads return 503; that is an environment limit, not a finding), staff dashboard moderation, email.

## What works well

- Joining a destination community is one tap, and the composer explains clearly that first posts, photo posts and safety reports are checked first.
- Field reports carry a subject and a "seen on" date, which is exactly what a traveller needs to judge freshness.
- Reporting and blocking are calm and well worded ("The author isn't told who reported").
- Private communities with a share link that only lets people *ask* to join, plus approval with a reason, is a good safety default.
- The phone layout of the feed and post page is clean and readable.

## Findings

| ID | Finding | Severity | Priority | Evidence |
|---|---|---|---|---|
| CUX-01 | A member whose post is rejected is never told the reason, or even which post, anywhere they look | medium | P2 | CUX-01-1 … 01-4 |
| CUX-02 | The Reject dialog pre-selects "Spam" and its Confirm button is green | medium | P2 | CUX-02-1 |
| CUX-03 | The share-link join page doesn't say which community you are asking to join | medium | P2 | CUX-03-1 |
| CUX-04 | The author's community page says "No posts yet. Ask the first question." while 3 of their posts wait for review | low | P3 | CUX-04-1, 04-2 |
| CUX-05 | The accepted answer is shown twice on the same page | low | P3 | CUX-05-1, 05-2 |
| CUX-06 | New replies don't appear until reload, and the asker is never told their question was answered | medium | P3 | CUX-06-1, 06-2 |
| CUX-07 | A non-member reading a post sees no reply box and no "Join to reply" | low | P3 | CUX-07-1 |
| CUX-08 | Moderation queue cards say "Waiting for review" twice and never say why a post was held | low | P3 | CUX-08-1, 08-2 |
| CUX-09 | Moderation opens on an empty Queue while a join request waits, uncounted, in the next tab | low | P3 | CUX-09-1, 09-2 |
| CUX-10 | Field report "Date you saw it" starts blank and blocks posting, though most reports are about today | low | P3 | CUX-10-1 |

Each finding has a GitHub issue with steps, expected result and a suggested fix. The issue numbers are listed at the end of this file.

## Issues

- CUX-01: #208
- CUX-02: #209
- CUX-03: #210
- CUX-04: #211
- CUX-05: #212
- CUX-06: #213
- CUX-07: #214
- CUX-08: #215
- CUX-09: #216
- CUX-10: #217
