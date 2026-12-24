# Cost Estimator: Phase 0 Baseline Report

**Date:** 24 December 2026
**Scope:** Discovery only. No application code, branch or file in the repository was changed.
**Code inspected:** `main` at `834bb0a` (Merge PR #245, 23 Dec 2026), fresh cloud clone.
**Status of this report:** waiting for the project leader's approval of the baseline and the branch.

---

## 0. What "Cost Estimator" means in this codebase

There is no module called "Cost Estimator". The feature is the **Cost Planner** (proposal section "Abhijatri Cost Planner", O3, FR08 to FR11, US2; Gantt Phase 3 "Cost estimator and checkpoint", tasks E01 to E12).

It is a **separate feature from the Cost Splitter**. The design rule (Decisions CS-01..05, `backend/app/ledgers/plan.py`) is: the estimator owns estimates, the splitter owns actual spending. They touch in exactly one place: a Cost Splitter ledger can store a **one-time copy** of a saved Trip Brief's estimate as its budget plan (`ledgers/plan.py`, `TRIP_BRIEF` plan type). The splitter never calls the planner engine.

**Consequence for V2:** the prompt's idea C ("Group Expense Planning": who pays, settlements) is already the Cost Splitter's job and had its own audit and V2 spec on 22 Dec (`cost-splitter/audit-2026-12-22/`). I propose that Estimator V2 covers *planning* (before the trip) and links to the Splitter for *settling* (during and after), rather than rebuilding splitting.

---

## 1. Repository and architecture overview

| Layer | What it is | Where |
|---|---|---|
| Frontend (public PWA) | React + TypeScript + Vite, Tailwind/shadcn, lazy routes, IndexedDB offline store | `frontend/` (route `/planner` in `frontend/src/App.tsx:133`) |
| Staff app | Separate React app for moderators and admins | `staff/` |
| Backend | FastAPI, SQLAlchemy, Alembic, slowapi rate limits | `backend/app/` |
| Database | PostgreSQL (Supabase-hosted in production) | migrations in `backend/migrations/versions/` (planner catalogue: `0025_planner_catalogue.py`) |
| Cache / counters | Upstash Redis | `backend/app/redis_client.py` |
| External APIs | Google Places (live hotels/restaurants list, billed, never part of an estimate) | `backend/app/planner/places.py` |
| Hosting | Frontend on Vercel (`frontend/vercel.json` proxies `/api/*` to Railway). Backend on Railway (`abhijatri-backend.up.railway.app`) | |
| CI | GitHub Actions: backend, security, frontend, staff, ops, plus scheduled jobs | `.github/workflows/` |

### Cost Estimator components

**Backend, `backend/app/planner/` (16 files, about 3,500 lines)**

| File | Role |
|---|---|
| `rules.py` | Frozen constants `planner-rules-1.0.0` (limits, units, season factors, confidence weights). Machine-checked against the spec by `tests/test_planner_rules.py`. |
| `engine.py` | Deterministic calculation: K = p × q × Σ s(τ), totals, per person, shared vs individual, confidence. Uses `Decimal`. |
| `catalogue.py`, `models.py` | Price items, price records, season dates. Record selection (fresh before stale, authority, date). |
| `service.py`, `schemas.py`, `validation.py`, `texts.py` | API logic, request/response contracts, bilingual errors. |
| `routes.py` | Public API: `GET /planner/rules`, `GET /planner/destinations`, `GET /planner/destinations/{id}/options`, `POST /planner/estimates` (30/min), `POST /planner/suggestions` (20/min), `GET /planner/destinations/{id}/live-places` (5/min, 15/day). |
| `briefs.py`, `brief_routes.py` | Saved Trip Briefs for signed-in members: `/api/v1/trip-briefs` list, create, read, edit, recalculate, copy, delete. |
| `suggestions.py` | "Which destination fits my trip and budget" ranking. Takes `budget_total` and returns `budget_fit` (within, tight, over, unknown). |
| `admin.py`, `admin_routes.py` | Staff API for items, records, publish/retire/verify, season dates, coverage, advisories. |
| `seed.py` + `backend/scripts/planner_seed/*.json` | Researched catalogue for 5 destinations + holiday calendar + a demo set. |

**Frontend**

| File | Role |
|---|---|
| `pages/PlannerPage.tsx` (655 lines) | The form and the result page. |
| `components/planner/EstimateResult.tsx` | Itemised breakdown, ranges, sources, confidence, warnings, assumptions, no-data items. |
| `components/planner/KeptEstimates.tsx` + `offline/estimateStore.ts` | Estimates kept on the device, readable offline, also for guests (fix for #181). |
| `components/planner/SaveBriefPanel.tsx`, `BriefEditor.tsx`, `pages/SavedTripsPage.tsx` | Saved Trip Brief (members). |
| `components/planner/PlanCostCard.tsx` | Cost card on the destination page that links into the planner. |
| `components/planner/TripLinks.tsx` | Links out from an estimate (to tours, splitter, etc.). |
| `utils/planner.ts`, `plannerForm.ts`, `types/planner.ts`, `api/planner.ts`, `api/tripBriefs.ts` | Form model, client validation, request building, API calls. |

**Documentation**

- `Docs/Features/Cost-Planner.md`: frozen rule spec v1 (11 Nov 2026), decisions D1 to D14. Header still says **"Pending approval by Shahriar Islam"**.
- `Docs/Planner-Price-Sources.md`: where every price comes from, coverage gaps, known limits.
- `Docs/api/API.md` section 5.24: API contract.
- `Docs/Project-Audit/`: 22 Dec full audit (PR #182) with planner rows.

---

## 2. Proposal requirements identified (Cost Estimator)

Source: `Docs/Proposal/Abhijatri_Project_Proposal.tex` in the repo (last changed 15 Dec 2026). It is **newer than both project-file copies** (`features/` 6 Nov, `revised/Docs/` 31 Oct), so I used the repo copy. The full extraction with line references will be the Phase 4 table; this is the list I will test against.

| ID | Commitment (proposal wording, shortened) | Proposal ref |
|---|---|---|
| PC-01 | Explainable cost estimation: itemised BDT estimate with pricing units, low/expected/high, per-person cost, source dates, confidence label | O3 |
| PC-02 | Inputs: destination, start and end date, party size, traveller types (adult/student/child), days and nights, comfort tier, transport, accommodation, meals, activities | FR08, input table |
| PC-03 | Per category: low/expected/high, pricing unit, quantity, source date, confidence value | Outputs paragraph |
| PC-04 | Group total, per-person share, shared vs individual split, assumptions, overall confidence label | Outputs paragraph, US2 |
| PC-05 | Nine pricing units with fixed quantity and period rules (person, entry, room, vehicle, group, meal, day/night, trip) | FR09, units table |
| PC-06 | Season factors per period (regular, weekend, peak, public holiday); fixed official charges never scaled | Equation 1 |
| PC-07 | Calculate unrounded, display rounded to nearest BDT 10 | Rounding |
| PC-08 | Price record fields (source type, reference, verified date, validity, capacity, p_L ≤ p_E ≤ p_H) | Price catalogue |
| PC-09 | Confidence formula C = 0.35A + 0.25F + 0.20R + 0.20G; High/Medium/Low; Low shown with a verification warning | Confidence |
| PC-10 | Freshness: stale records used with a visible warning; expired records excluded | Freshness |
| PC-11 | Rule set versioned and the version shown with every estimate | Freshness |
| PC-12 | Deterministic, no machine learning; decision support, not a quote | Approach |
| PC-13 | Answers 3 questions: **can this group afford the trip**, how to divide shared costs fairly, **which choices change the total most** | Purpose |
| PC-14 | Source-dated prices for 5 destinations (4 in M2, 5th in hardening) | E02 to E05, H01 |
| PC-15 | Hand-calculated tests for every unit, odd party sizes, capacity 1, stale, expired, fixed charges | E11, E12 |
| PC-16 | Accuracy validation: 10 sealed real trips, MAPE vs a per-person-per-day baseline, coverage ≥ 7 of 10 | Validation |
| PC-17 | Estimate inside the offline pack, available in airplane mode | FR10, US3 |
| PC-18 | Saved trip brief: estimate, notes, optional contacts; copy or delete | FR11 |
| PC-19 | Estimator API below 2 s at p95 under a 50-user load test | NFR Performance |
| PC-20 | Bangla default, English via a persistent control | O1, FR02 |
| PC-21 | Final demo includes generating context-specific estimates (4 to 11 Jan testing; demo 17 or 18 Jan 2027) | Acceptance |

**Already known inconsistency to defend:** the proposal's worked example totals BDT 35,660, but spec decision D1 (meals season-scaled) makes the same case BDT 36,560. The spec says the printed proposal was deliberately not edited.

**Things in your prompt that are not proposal commitments** (I will treat them as V2 candidates, not gaps): choosing an *origin* (all intercity fares are "from Dhaka"), a *return date* field (the form uses start date + days), entering a *budget* on the estimate, sharing a plan, budget optimisation, settlement.

---

## 3. Current implementation overview (from code; live behaviour not yet tested)

**User journey as built:** Destination page cost card or the `/planner` route → pick one of 5 destinations → start date, days, nights → party size and optional traveller types → comfort tier → choose intercity transport, accommodation, local transport, activities, meals per day, vehicle days → Calculate (server) → itemised result with ranges, sources, confidence, warnings, no-data items, assumptions → keep on device (works offline, guests too) → members can save as a Trip Brief, add notes and contacts, recalculate later, copy, delete → a brief can seed a Cost Splitter ledger plan.

| Capability | In code | Note |
|---|---|---|
| Deterministic engine, 9 units, season factors, rounding, confidence | Yes | Spec examples reproduced by tests |
| Stale and expired handling, no-data items cap confidence at Medium | Yes | |
| Rule version in every estimate | Yes | |
| Keep estimate on device / offline | Yes | #181 closed |
| Saved Trip Brief | Yes | Stored on the server for members (differs from NFR08 "on the device", audit GAP-19) |
| Traveller type changes price | **No** | Shown only (spec D2); proposal lists it as an input |
| Budget input and "can we afford it" | **Not in the planner UI** | Backend `/planner/suggestions` has budget and `budget_fit`, but **no frontend calls it** |
| "Which choices change the total most" | **No comparison or what-if view found** | |
| Origin other than Dhaka | No | |
| Share a plan | No share link; briefs can be copied | |
| Live Google places list | Yes, separate from estimates | Billed; 15 calls a day per network |

**Price data (production, checked 24 Dec via the public API):** real catalogue, `is_demo: false` for all destinations, so issue #175 (demo prices on live) no longer reproduces. Stale-record counts reported by the live API: Bandarban 6, Sajek 5, Cox's Bazar 1 (others to be read in Phase 1). Price-Sources lists unpriced items, notably **meals for Sylhet and Bandarban**, so those estimates will be marked incomplete. The second-person review of the researched prices has **not** happened (every record's `reviewer` is empty).

---

## 4. Existing testing capabilities

| Suite | Result today (run in the cloud clone, 24 Dec) |
|---|---|
| Backend planner + trip briefs + pack costs (`tests/test_planner_*.py`, `test_trip_briefs.py`, `test_issue_181_pack_costs.py`) | **196 passed, 0 failed** with a local PostgreSQL 16 (`TEST_DATABASE_URL`). Without Postgres, 92 of them are skipped, so a plain `pytest` run looks greener than it is. |
| Frontend unit (`utils/planner.test.ts`, `offline/estimateStore.test.ts`, `briefStore.test.ts`, `tripBriefs.test.ts`) | **36 passed, 0 failed** (Vitest) |
| Spec oracle | `tests/planner_oracle.py` + `planner_examples.json` (independent calculation used by tests) |
| Browser E2E for the planner | **None.** `backend/scripts/e2e_smoke.py` is API-level and was reported stale (#180). No Playwright suite for `/planner`. |
| Component tests for `PlannerPage` / `EstimateResult` | **None** |
| Load test (NFR p95 < 2 s, 50 users) | **No evidence found** |
| Accuracy validation (10 sealed trips, MAPE) | **Not done.** Audit: E11 partial, E12 not started |
| CI on `main` @ 834bb0a | backend, security, frontend, staff, ops all success |

---

## 5. Deployment status

| Item | Finding | Confidence |
|---|---|---|
| Backend | Railway production deployment `834bb0a` (23 Dec 16:52 UTC) = current `main`. Health 200 in 0.30 s from the cloud. | Verified via GitHub deployments + live call |
| Frontend | Vercel, `abhijatri.vercel.app`. Vercel posts no deployment status to GitHub, and the cloud container cannot reach that host, so **which commit the live site runs is not verified**. | Needs check in Phase 1 from your browser |
| Live catalogue | Real prices, not demo | Verified via `/planner/destinations` |

---

## 6. Git branch and working-tree status

**GitHub (verified):** `main` = `834bb0a`. Remote branches: `RTM/project-audit`, `Test/Security-review`, `abd`, `backend-dev`, `claude/project-thread-1gfsyf`, `feat/cost-splitter-v2`, `fix/date-sensitive-tests`, `issues/Community`, `issues/Tourmate`, `issues/cost-splitter`, `issues/verify`, `main`, `spec/community`, `spec/tourmate`, `tour-code-validation`. **`feat/cost-estimator` does not exist on GitHub.** There are no open GitHub issues about the planner/estimator today, and there is no `cost-estimator` label yet (existing label scheme: `severity: *`, `priority: P1-P3`, `area: *`, `type: missing-feature`, `ux`, `accessibility`, feature labels like `cost-splitter`). No milestones exist.

**Your local checkout (not verified):** I cannot see uncommitted work or local branches from the cloud. Please run the block in section 6.1 and paste the output; I will check it for conflicts before you create the branch.

### 6.1 Commands to run on your computer (read-only)

```bash
cd /Users/shahriarislam/Desktop/SDP/Abhijatri
git status --short --branch
git stash list
git branch -vv
git fetch origin
git rev-list --left-right --count HEAD...origin/main
git rev-parse --verify --quiet refs/heads/feat/cost-estimator && echo "local feat/cost-estimator EXISTS" || echo "no local feat/cost-estimator"
git ls-remote --heads origin feat/cost-estimator
```

### 6.2 Branch creation (only after you approve, and only if 6.1 shows no local `feat/cost-estimator`)

If the working tree is clean:

```bash
git switch main
git pull --ff-only origin main
git switch -c feat/cost-estimator
git push -u origin feat/cost-estimator
```

If there are uncommitted changes, do not run the above yet. Paste the 6.1 output and I will give you commands that keep them safe (they would otherwise be carried onto the new branch).

---

## 7. Baseline risks

| # | Risk | Why it matters | Mitigation |
|---|---|---|---|
| R1 | **Schedule**: formal testing 4 to 11 Jan, demo 17/18 Jan 2027, about 3 weeks away | A large V2 can destabilise the demo flow | Fix proposal gaps and P0/P1 bugs first; innovations in small milestones behind the approval gates |
| R2 | **Frozen rules** `planner-rules-1.0.0` are machine-checked against the spec, and the spec itself is still "pending approval" | Any calculation change needs a new rule version, a spec amendment and updated oracle tests | V2 calculation changes go out as `planner-rules-1.1.0` with spec and tests in the same change |
| R3 | **Price trust**: no second-person review, many stale records, missing meals for 2 destinations | Weakens "trustworthy estimates" at the defense | Show it honestly; V2 trust labels; a reviewer pass is a content task, not code |
| R4 | **Accuracy validation (PC-16) not done** | A promised, measurable acceptance target with no evidence | Needs 10 real trips collected by the team; I can build the scoring tool, but cannot invent the data |
| R5 | **Prompt expectations vs proposal**: origin, return date, budget, sharing are not proposal promises | Risk of scoring them as "gaps" and overstating failures | Phase 4 separates proposal gaps from V2 opportunities |
| R6 | **Testing on production**: estimates limited to 30/min per network, live places 15/day and billed, briefs are real rows | Rapid-submission and concurrency tests on live could lock you out or cost money | Do rate-limit, failure-injection and backend-down tests on a local build; on live, only realistic use under your own account |
| R7 | **Frontend deploy version unknown** | Findings on live may not match `main` | Read the build marker / bundle hash in Phase 1 and record it with every finding |
| R8 | **Overlap with Cost Splitter** | Duplicating settlement features or touching `backend/app/ledgers/` would break the CS-01..05 boundary | Estimator V2 links to the Splitter; no ledger code changes without a separate approval |
| R9 | **Green-looking tests**: half of planner backend tests skip without Postgres; no browser E2E | Regressions in the UI would go unnoticed | Phase 8 adds Playwright E2E for the planner journey and runs backend tests with Postgres |
| R10 | **Proposal 35,660 vs spec 36,560** in the worked example | An examiner can spot it | Prepare a one-line explanation (spec D1) or amend the proposal deliberately |

---

## 8. Proposed execution plan

| Phase | What I will do | Where it happens | Output | Gate |
|---|---|---|---|---|
| 0 | This baseline | Cloud | This report | **Your approval of baseline + branch** |
| 1 | Live E2E as a real user: full journey on each of the 5 destinations, scenario matrix (happy, boundary, negative, state), real screenshots of every issue. Performance: load timings, LCP/CLS/INP via the browser Performance API, network waterfall, API timings, bundle sizes, slow-network runs. Mobile and desktop widths. | The browser built into the Claude app on your computer, signed in by you. Failure injection (backend down, timeouts, bad responses, rate limits) on a local build in the cloud with Playwright, so live is not hammered. | Test log, scenario matrix, screenshots folder, measured numbers with conditions | |
| 2 | Structured QA across the 14 dimensions; independent recomputation of every displayed figure from the catalogue records (script outside the app); price claims classified as verified / estimated / assumption | Cloud + your browser | QA report, calculation verification workbook | **Your review of Phase 1 and 2 findings** |
| 3 | File confirmed issues on GitHub with evidence, using the existing label scheme plus a new `cost-estimator` label (I will ask before creating labels); de-duplicate against existing issues | GitHub (issues only; no code pushes) | Issue list with links | **Your review of issues** |
| 4 | Proposal vs implementation table for PC-01..PC-21 (and any more I find), statuses with evidence | Cloud | Gap analysis, defense-ready | **Your approval** |
| 5 | Competitive research (Splitwise, Tricount, Wanderlog, Google Maps, budget calculators, Bangladesh services) with cited sources | Web | Research report + verified capability table | **Your review** |
| 6 and 7 | V2 vision, innovations A to H scored, PRD, spec, prioritised backlog P0 to P3, milestones | Cloud | PRD + spec + backlog | **Your approval** |
| 8 | Implementation milestone by milestone on `feat/cost-estimator`. I prepare the changes; **you run every commit and push** with the commands I give | Your computer for Git | Per-milestone test results, screenshots | **Your approval per milestone** |
| 9 | Final E2E, before/after, Lighthouse where available, defense talking points | Your browser + cloud | Final validation report | **Your review** |

**Where the reports go:** I will keep phase outputs in the project files under `cost-estimator/` (this report is `cost-estimator/phase-0/`). If you want them in the repo (for example `Docs/Cost-Estimator/`), I will write them there in Phase 8 for you to commit.

**What I need from you to start Phase 1:**
1. Approval of this baseline.
2. The output of the 6.1 commands.
3. When Phase 1 starts, connect your computer to this thread when the card appears, open the site in the built-in browser and sign in yourself. I will not handle your credentials.
