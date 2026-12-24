# Cost Estimator V2: Scope and Plan for the Deadline

**Date:** 24 December 2026
**Deadlines (set by the project leader):** all implementation done by **3 January 2027**; everything finished by **10 January 2027**, with no proposal commitment left undelivered.
**How work lands:** Claude edits files in the local checkout on `feat/cost-estimator` and runs the tests. The project leader runs every commit and push with the commands Claude gives.
**Principle:** close the proposal gaps and the filed bugs first. New ideas only where they cost little and come out of a fix anyway.
**Shortened phases 4 to 7:** given the deadline, this page replaces the long gap analysis, competitive study and PRD. The full proposal-versus-implementation table (PC-01 to PC-21) is written in M4 as part of the defense pack, using the final state.

## 1. Proposal commitments still open (estimator)

| ID | Commitment | Today | V2 action | Milestone |
|---|---|---|---|---|
| PC-13 (i) | "Can this group afford this trip" | No budget input (#252) | Optional budget, with within / tight / over shown against the low–expected–high range | M2 |
| PC-13 (iii) | "Which choices change the total most" | None (#253) | "What changes the total" panel: other tiers and other transport options, each with the difference in taka | M2 |
| PC-02 | Traveller type as an input | Shown, never priced (spec D2) | Keep it shown-only and record the decision in Decisions.md with the reason: no typed prices have been published for these destinations. If a published student or child fare is found (for example, rail), add it as a typed record | M3 (decision) |
| PC-14 | Prices for 5 destinations, second-person review | Meals missing for Sylhet and Bandarban (#247), no reviewer | Claude researches published meal prices with sources. **The team (not Claude) does the second review.** No invented prices | M3 |
| PC-16 | 10 sealed real trips, MAPE vs baseline, coverage ≥ 7 of 10 | Not done | Claude builds the scoring script and form. **The team supplies the 10 real trips** (actual spend). Scoring runs on 4–11 Jan | M3 tool, M4 run |
| PC-19 | Estimator API p95 < 2 s at 50 users | Single-user p95 0.52 s, no load test | 50-user load test on a local stack, not production | M3 |
| PC-15 | Hand-calculated tests per unit | Present (196 backend tests) | Add a Playwright browser E2E test for the planner journey | M3 |

## 2. Filed findings in scope

| Milestone | Issues | Nature |
|---|---|---|
| **M1: Stop misleading totals** (target 27 Dec) | #246 defaults, #248 ৳0 estimate, #250 capped-confidence reason, #251 vehicle-days default, #255 contrast, #260 copy fixes, #257 assumptions, #258 transfer | Frontend, plus small backend text and seed changes. **No change to the frozen rules** |
| **M2: Promised decision support** (target 30 Dec) | #252 budget, #253 compare, #254 inputs kept in the URL (also gives a shareable link), #261 reopen a brief in the planner, #256 readable quantities, #259 response guard | Mostly frontend. Compare uses one batch call or a few extra estimate calls within the rate limit |
| **M3: Data and proof** (target 2 Jan) | #247 meal prices (team review), #249 Sundarbans package (warning, plus the option only offered for matching trip lengths; no rule change), accuracy tool, load test, E2E | Content + tests |
| **M4: Validation and defense** (4 to 10 Jan) | Final E2E re-test of every issue, gap table PC-01..21, before/after screenshots, talking points; #262 bundle work only if time is left | Docs + QA |

## 3. Ideas from the original prompt: decision

| Idea | Decision | Why |
|---|---|---|
| A. Trip budget planner | Already the core feature; improved by M1 | |
| B. Budget optimisation | **Light version in M2**: the compare panel marks the cheaper alternatives and how much each saves | Comes nearly free with #253 |
| C. Group expense splitting | **Not rebuilt.** Link from an estimate or brief to the existing Cost Splitter ledger plan | Already built (Cost Splitter, CS-01..05) |
| D. Transparent breakdown | M1 + #256 | |
| E. Smart recommendations | Only the existing `/planner/suggestions` ("other destinations that fit your budget") as part of #252, if time allows | Backend already exists |
| F. Offline plans | Already works (estimates kept on the device, #181 closed) | |
| G. Trust and verification | Already shown per line; M1 adds the capped-confidence reason | |
| H. Shareable plan | Comes from #254 (URL state) | |
| Bangla-first, mobile-first | Kept; every change in bn and en, checked at 375 px | |

## 4. What needs the team, not code

1. **Second review of prices** (PC-14), including the new meal records.
2. **10 real trips** with actual costs for the accuracy check (PC-16), collected by 3 Jan so scoring can run in the 4–11 Jan test week.
3. Commits and pushes, and the merge to `main` and deployment, by the project leader.
