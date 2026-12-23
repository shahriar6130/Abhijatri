# Executive summary

**Tested commit:** `112caeb` on `main`; the app is unchanged on `106a395`. **Date:** 23 Dec 2026. **Stack:** local production build with synthetic accounts.

## Verdict
**Not ready for release.** One P1 release blocker: verified members who have not joined a tour get a crash screen on the tour page (F0, [#230](https://github.com/shahriar6130/Abhijatri/issues/230)). The fix exists on another branch but never reached `main`. Once that is fixed, the app is close to release quality. Offline behaviour, layout and error handling are strong. The remaining work is P2 polish in tours, accessibility and slow-network loading.

## Totals
- Test cases: **376**: **337 PASS, 37 FAIL, 2 BLOCKED**, 0 NOT RUN within the executed suites. The deployed-site observation is listed under "Not tested".
- UI sweep: 1909 checks, 76 flagged. After triage, 6 are real (all F5) and the rest are proper nouns or small inline links.
- New confirmed findings: **14** (P1: 1, P2: 8, P3: 5).
- Older issues re-checked: 12 still present, 15 groups fixed, 2 blocked by F0.

## Release blockers
| Finding | Why it blocks | Issue |
|---|---|---|
| F0 Tour page crash for verified non-members | Core TourMate flow (find and join a tour) is impossible for the main audience | [#230](https://github.com/shahriar6130/Abhijatri/issues/230) |

## Key numbers
- **Slow 4G cold LCP (390 px phone):** front page 1.9 s, overview 1.7 s, planner 1.6 s, offline packs 1.6 s, **destination list 3.5 s, guide 3.2 s**.
- **Slow 3G:** front page LCP 7.1 s. Guide name and summary visible at **5.5 s** (target 5 s; was 7.5 s in #156).
- **Interactions:** broadband 7-376 ms for all 20 operations. Slow 4G: 15-861 ms except **saving an expense, 1.37 s** (F14). On a first visit, the offline notice blocks Reply/Calculate for about 6.1 s (F1).
- **API (local):** medians 2.6-23.5 ms; P95 at most 25.6 ms.
- **Lighthouse mobile (local, simulated Slow 4G):** front page 86, overview 79, guide 81. Accessibility 98-100.

## Scores (out of 10)
Score = 10 x (passed / executed checks in the area), minus 0.5 for each open P2 defect in the area, capped at 4.0 when the area has an open P1 defect, never below 0. Open defects include new findings and still-present older issues. Failed checks already lower the pass rate, so P3 items get no extra deduction. BLOCKED and NOT RUN checks are excluded. Visual design also counts the UI sweep's layout checks (overflow, clipping, raw error codes). Areas with few checks (localization: 3) are less certain.

| Area | Executed checks | Passed | Pass score | Penalty | Score /10 | Open defects counted |
|---|---|---|---|---|---|---|
| Visual design and consistency | 1247 | 1246 | 10.0 | -0 | 10.0 | F9 (P3) |
| Navigation and information architecture | 8 | 7 | 8.8 | -0 | 8.8 | none |
| Responsiveness | 58 | 55 | 9.5 | -0.5 | 9.0 | F7 (P3), F11 (P2) |
| Bangla / English localization | 3 | 1 | 3.3 | -1 | 2.3 | F5 (P2), F6 (P2) |
| Accessibility | 95 | 86 | 9.1 | -2 | 7.1 | F1 (P2), F10 (P2), F11 (P2), F12 (P2) |
| Loading, empty and error states | 11 | 10 | 9.1 | -0.5 | 8.6 | F1 (P2), F9 (P3) |
| Launch performance | 19 | 10 | 5.3 | -0.5 | 4.8 | F2 (P3), F3 (P2) |
| Interaction latency | 42 | 41 | 9.8 | -0.5 | 9.3 | F1 (P2), F4 (P3), F14 (P3) |
| API latency | 17 | 17 | 10.0 | -0 | 10.0 | F4 (P3) |
| Offline and PWA | 30 | 30 | 10.0 | -0 | 10.0 | F2 (P3) |
| Community | 14 | 6 | 4.3 | -1.5 | 2.8 | F10 (P2), #208 (P2), #210 (P2), #211 (P3), #212 (P3), #213 (P3), #214 (P3), #217 (P3) |
| Tours / TourMate | 16 | 9 | 5.6 | -2 (cap 4: P1) | 3.6 | F0 (P1), F5 (P2), F6 (P2), F7 (P3), F12 (P2), F13 (P2), #224 (P3), #225 (P3) |
| Cost planner | 4 | 4 | 10.0 | -0 | 10.0 | none |
| Cost splitter | 4 | 3 | 7.5 | -0 | 7.5 | F14 (P3) |
| Moderation and staff | 16 | 11 | 6.9 | -1 | 5.9 | F12 (P2), #209 (P2), #215 (P3), #216 (P3) |
| Cross-browser | 56 | 56 | 10.0 | -0 | 10.0 | none |
| Regression stability | 37 | 23 | 6.2 | -0 (cap 4: P1) | 4.0 | F0 (P1) |

**Average across the 17 areas: 7.3 / 10.**

## Top 10 strengths
1. Offline packs: save, interrupted-save recovery with automatic retry, cancel and delete all work; guides open in 163 ms after an offline restart.
2. Shared-phone safety: sign-out warns about unsent chat messages and wipes chat and outbox (#146, #147 fixed).
3. Responsive layout: 0 horizontal overflow across 11 viewports x 5 key routes and the 1,245 layout checks of the UI sweep.
4. Cross-browser: Firefox and WebKit pass 28 of 28 smoke checks each.
5. API latency on the local server: every timed read has a median of 24 ms or less.
6. Broadband launch: LCP 116-164 ms, TBT 0, CLS 0 on every measured page.
7. Error and loading states: slow feed, 503 feed, failed reply and failed estimate all keep the input and explain in Bangla.
8. Double-tap protection on reply, expense and pack save (one request each).
9. Bundle within the project budget (entry JS 160 KiB gzip of 200; CSS 16 of 50).
10. Project suites green: backend 1614 passed, frontend 706, staff 52, ops 19.

## Top 10 problems
1. F0 [UX] Tour page crashes for verified members who have not joined; the fix for #218/#219 (06b5a47) never reached main (P1)
2. F1 [UX] First-visit "ready for offline use" notice covers the Calculate and Reply buttons for about 6 seconds on phones (P2)
3. F3 [Performance] Slow first load on slow networks: guide and destination list show their main image late (LCP 3.2-3.5 s on Slow 4G, 6-7 s on Slow 3G) (P2)
4. F5 [Localization] Tour chat automatic messages are in English while the app is in Bangla (P2)
5. F6 [UX] Find tours: searching the English place name ("Sajek") finds nothing, although the tour card says "Sajek Valley" (P2)
6. F10 [Accessibility] Closing the Report dialog sends keyboard focus to the top of the page instead of back to "More actions" (P2)
7. F11 [Accessibility] At 130 % text size every page scrolls sideways on a 390 px phone (header overflows by 46 px) (P2)
8. F12 [Accessibility] axe WCAG 2.2 AA failures: tour chat area not keyboard-scrollable, moderation tabs contain a link, staff tour filters unnamed (P2)
9. F13 [UX] Tour discussion opens at the oldest message and does not show a message you just sent (P2)
10. F2 [Performance] Offline packs page jumps while it loads (layout shift 0.14-0.19 on Slow 4G) (P3)

## Top 10 recommendations
1. Bring the tour-page crash fix (06b5a47) to `main` and add a non-member tour test (F0, P1).
2. Move or shorten the first-visit offline notice so it never covers primary buttons (F1).
3. Make the first visible image high priority on the destination list and guide; defer map tiles; split the entry chunk (F3).
4. Open the tour chat at the newest message, keep sent messages in view, and add a sending state (F13).
5. Translate tour chat system messages (F5) and match English place names in tour search (F6).
6. Fix header reflow at 130 % text and return focus after dialogs (F11, F10).
7. Clear the three axe serious/critical failures (F12).
8. Close the still-open P2 community issues #208, #209 and #210, which are confirmed again on this commit.
9. Update the ledger from the save response instead of reloading it three times (F14); check health on reconnect only (F4).
10. Reserve space on Offline packs (F2) and remove the boot text overlap (F9).

## Resolved vs still present
- **Resolved on this commit:** #146, #147, #148, #149, #150, #157, #158, #161, #162, #166, #169, #170, #181, #119 #137 #151 #152 #163 #164 #184 #185, #156.
- **Still present:** #208, #209, #210, #211, #212, #213, #214, #215, #216, #217, #224, #225.
- **Blocked:** #221, #155 (by F0).
- **Regressed:** #218 and #219 (closed, but the fix is not on `main`), reported as F0.

## Confidential security review
A bounded, defensive review was done: source reading of cookies, CORS, headers, service-worker caching and storage separation; dependency advisories; and a local re-test of items from the earlier audit. Non-sensitive results:
- Session cookies are HttpOnly and SameSite=Lax.
- CORS uses an explicit origin list.
- Strict CSP and frame headers are set in `vercel.json`.
- The service worker caches only public destination reads.
- `npm audit` (production dependencies): 0 advisories in frontend, staff and ops.
- `pip-audit`: one advisory in Pillow (`ImageMath`, a feature the app does not use; no fixed release yet).

Anything security-sensitive is kept out of this public report and was passed privately to the project owner.

## Not tested or limited
- The deployed site (https://abhijatri.vercel.app) could not be reached from the test machine (connection timed out), so all numbers are local. No deployed measurements are reported.
- No load or stress testing (excluded by instruction). The ops dashboard was not exercised beyond its test suite (19 passing).
- iOS/Android hardware were not used. Phones are emulated (Chromium touch emulation and WebKit engine), so the numbers are emulated, not device measurements.
- #221 and #155 could not be judged because of F0.
