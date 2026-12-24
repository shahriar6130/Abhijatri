# Abhijatri: Project Status and Gap Analysis

Audit date: 22 December 2026. Code audited: `main` at commit `2a11bcf`. Companion files: [REQUIREMENTS_TRACEABILITY_MATRIX.xlsx](REQUIREMENTS_TRACEABILITY_MATRIX.xlsx) (the working tracker) and [QA_AND_TEST_COVERAGE_REPORT.md](QA_AND_TEST_COVERAGE_REPORT.md) (test detail). Evidence is in [Evidence/](Evidence/).

Every figure in this report is a count of rows in the workbook. No completion percentage has been estimated, and no date appears that is not written in the Gantt chart, `Docs/Implemented.md`, `Docs/Decisions.md` or git history.

## 1. Executive summary

Abhijatri is far along. The core the proposal promised (destination guides, bilingual interface, accounts, structured reviews with moderation, reporting and appeals, ratings, the cost planner, offline packs, advisories) is built and works end to end on a local copy of the full stack. The automated suites are large and green: 706 backend unit tests, 856 PostgreSQL integration tests (82% line coverage), 590 member-app tests, 52 staff-app tests and 19 ops-dashboard tests all pass, and CI on `main` is green. A live API run of 82 scenarios against a real Supabase Auth server passed 81.

The audit found two problems that matter most, and both are on the **production** site rather than in the code:

- The live cost planner answers with the **demo price list** (`is_demo: true`, including a demo-only parasailing item), so the explainable cost estimate (O3) is not delivered to real users. Issue [#175](https://github.com/shahriar6130/Abhijatri/issues/175).
- The live advisories are **missing the two December safety advisories** (Sajek closure, parasailing suspension) and **all five destinations show stale advisories**, so O2 and FR15 fail for real users. Issue [#176](https://github.com/shahriar6130/Abhijatri/issues/176).

Beyond those, the main remaining work is: a project-leader decision on the vendor, booking and sandbox-payment scope (Gantt VB and PY, planned to finish 20 Dec to 2 Jan, not started); staff screens for prices and advisories (E10, backend only); real SMS phone verification (currently auto-verified by a recorded temporary decision); and the evidence the proposal requires but nobody has produced yet: real-device offline tests, a 50-user load test, a backup restore, a usability pilot and a requirement-to-test plan.

Of 49 requirements, **16 are Done & Verified**, 20 Done but Untested, 9 Partially Implemented, 2 Broken (on production) and 2 Not Implemented. There are **no P0 gaps**. There are 13 P1, 15 P2 and 6 P3 gaps. Seven confirmed defects were filed as GitHub issues [#175](https://github.com/shahriar6130/Abhijatri/issues/175) to [#181](https://github.com/shahriar6130/Abhijatri/issues/181).

## 2. Project scope and authoritative sources

| Source | Location | What it contributes | Authority used in this audit |
|---|---|---|---|
| Project proposal (LaTeX) | Docs/Proposal/Abhijatri_Project_Proposal.tex | Objectives O1-O5, FR01-FR17, user roles, NFR table, milestones | Primary scope |
| Gantt chart (PDF, 94 rows) | Docs/Proposal/Abhijatri Project Gantt — CSE 3102.pdf | Planned tasks, owners, dates, dependencies, acceptance evidence, M1-M4 and G1 gates | Primary schedule |
| Execution plan | Docs/Execution.md | Approved extensions XFR-01..XFR-05 (media, communities, Tourmates, vendors, sandbox payments) | Scope extension (approved 16 Oct 2026) |
| Decision log | Docs/Decisions.md | Owner decisions that added or changed behaviour (Supabase Auth, guest identity, Cost Splitter, Community CD-1..CD-5, phone auto-verify) | Scope changes |
| Implementation log | Docs/Implemented.md | Recorded completion dates per Gantt task | Actual dates (only source besides git) |
| Feature and API specs | Features/*.md, Docs/Backend/*, Docs/Frontend/*, Docs/api/API.md, openapi-v1.json | Detailed acceptance behaviour | Detail for acceptance criteria |
| Earlier audits | Docs/QA/Community/Community-Audit-Report.md, Docs/Testing/* | Previous findings (#132-#137, all closed) and test register | Context; re-verified |


**Conflicting or outdated requirements found**

| ID | Conflict | How this audit handles it |
|---|---|---|
| SC-1 | The proposal (§4.2 and the scope table) lists vendor listings and payments as future work and excludes real payments. `Docs/Execution.md` (XFR-04, XFR-05) and Gantt rows VB01-VB04 and PY01-PY04 make vendors, reservation requests and a sandbox payment demonstration mandatory. | XFR-04 and XFR-05 are kept in scope and marked Not Implemented. Gantt rows are marked Scope Conflict. GAP-05 asks the project leader to decide; GAP-06 and GAP-31 depend on it. Nothing was silently removed. |
| SC-2 | The proposal says the Gantt has 74 tasks; the Gantt PDF has 94 rows (including gates). | The 94 rows in the PDF are used. |
| SC-3 | Platform Foundation §8.1 bans Supabase Auth; `Docs/Decisions.md` (27 Oct 2026) adopts it. | The later decision is used. No amendment note exists in the proposal (GAP-19). |
| SC-4 | NFR08 says trip briefs stay on the device; trip briefs are stored on the server for signed-in members. | NFR08 marked Partially Implemented; GAP-19 asks for a recorded amendment or a change. |
| SC-5 | CF10 requires a verified phone number for Verified Members; `backend/app/config.py` sets `phone_auto_verify=True` as a recorded temporary decision. | Not treated as a defect. CF10 is Partially Implemented and GAP-07 tracks the SMS gateway. |
| SC-6 | `Docs/Implemented.md` and the test register report statuses that contradict the code and live results. | Defect DEF-05, issue #179. The code and runtime results were used. |


## 3. Overall project completion assessment

Requirement counts by overall status (source: workbook, Master RTM and Summary sheets):

| Status | Overall | Frontend | Backend | Integration |
|---|---|---|---|---|
| Done & Verified | 16 | 16 | 29 | 15 |
| Done but Untested | 20 | 25 | 6 | 18 |
| Partially Implemented | 9 | 5 | 7 | 7 |
| Broken | 2 | 0 | 0 | 3 |
| Not Implemented | 2 | 2 | 2 | 2 |
| Blocked | 0 | 0 | 0 | 3 |
| Not Applicable / Re-scoped | 0 | 1 | 5 | 1 |
| Total | 49 | 49 | 49 | 49 |


Gantt chart, 94 rows (source: Gantt Comparison sheet): Completed 37, Not Yet Due 23, Partially Completed 16, Scope Conflict 8, Not Evidenced 4, Not Started 3, In Progress 3.

"Done & Verified" is used only where this audit exercised the behaviour at runtime against its acceptance criteria. "Done but Untested" means the code and automated tests exist but the user journey or the proposal's acceptance measure (for example 10 of 10 airplane-mode opens on a real phone) was not run. "Not Applicable / Re-scoped" appears only in the frontend, backend or integration column where a requirement has no such layer (for example the offline review draft has no backend part); no requirement as a whole is re-scoped.

## 4. Requirement-by-requirement status summary

Full detail (expected behaviour, acceptance criteria, evidence, owners) is in the Master RTM sheet.

| ID | Requirement | Frontend | Backend | Integration | Overall | Gaps |
|---|---|---|---|---|---|---|
| O1 | Deliver a bilingual PWA | Done & Verified | Done & Verified | Done but Untested | Done but Untested | GAP-10 |
| O2 | Publish seeded destination profiles | Done & Verified | Done & Verified | Broken | Broken | GAP-02, GAP-08 |
| O3 | Provide explainable cost estimation | Done & Verified | Done & Verified | Broken | Broken | GAP-01, GAP-15, GAP-16 |
| O4 | Provide dependable offline access | Done but Untested | Done & Verified | Done but Untested | Done but Untested | GAP-10 |
| O5 | Implement trustworthy reviews | Done & Verified | Done & Verified | Done & Verified | Done & Verified | - |
| FR01 | Destination catalogue | Done & Verified | Done & Verified | Done & Verified | Done & Verified | - |
| FR02 | Language selection | Done & Verified | Done & Verified | Done & Verified | Done & Verified | - |
| FR03 | Account lifecycle | Done but Untested | Done & Verified | Done & Verified | Done & Verified | GAP-21 |
| FR04 | Structured review | Done & Verified | Done & Verified | Done & Verified | Done & Verified | - |
| FR05 | Review moderation | Done but Untested | Done & Verified | Done & Verified | Done & Verified | - |
| FR06 | Review reporting | Done but Untested | Done & Verified | Done & Verified | Done & Verified | - |
| FR07 | Destination rating | Done & Verified | Done & Verified | Done & Verified | Done & Verified | GAP-17 |
| FR08 | Cost planner | Done & Verified | Partially Implemented | Broken | Partially Implemented | GAP-01, GAP-15, GAP-30 |
| FR09 | Pricing units | Done & Verified | Done & Verified | Done & Verified | Done & Verified | - |
| FR10 | Offline pack | Partially Implemented | Partially Implemented | Partially Implemented | Partially Implemented | GAP-14 |
| FR11 | Saved trip brief | Done but Untested | Done & Verified | Done but Untested | Done but Untested | GAP-19 |
| FR12 | Offline review draft | Done but Untested | Not Applicable / Re-scoped | Done but Untested | Done but Untested | - |
| FR13 | Retry-safe submission | Done but Untested | Done & Verified | Done & Verified | Done & Verified | - |
| FR14 | Pack update | Done but Untested | Done & Verified | Done but Untested | Done but Untested | GAP-10 |
| FR15 | Advisory freshness | Done & Verified | Done & Verified | Done & Verified | Done & Verified | GAP-02, GAP-08 |
| FR16 | Administration | Partially Implemented | Partially Implemented | Partially Implemented | Partially Implemented | GAP-03, GAP-04 |
| FR17 | Storage control | Done but Untested | Not Applicable / Re-scoped | Done but Untested | Done but Untested | GAP-10 |
| CF10 | Verified Member verification (ID photo, live selfie, verified phone) | Done but Untested | Partially Implemented | Blocked | Partially Implemented | GAP-07 |
| RL01 | Receipt actions: status, withdraw, appeal, removal request | Done but Untested | Done & Verified | Done & Verified | Done & Verified | GAP-20 |
| RL02 | In-app notifications and own reports list | Done & Verified | Done & Verified | Done & Verified | Done & Verified | - |
| RL03 | Request account deletion | Done but Untested | Done but Untested | Done but Untested | Done but Untested | GAP-21 |
| RL04 | Verified Member badge and rating split | Partially Implemented | Partially Implemented | Partially Implemented | Partially Implemented | GAP-17 |
| RL06 | Staff dashboard with two-factor sign-in | Done but Untested | Done & Verified | Done & Verified | Done & Verified | - |
| RL07 | Decide Verified Member applications | Done but Untested | Done but Untested | Blocked | Done but Untested | GAP-07 |
| RL08 | Enforcement cases, audit search, queue monitoring | Done but Untested | Done & Verified | Done but Untested | Done but Untested | - |
| RL09 | Grant and revoke Moderator and Superadmin roles | Done but Untested | Done & Verified | Done but Untested | Done but Untested | - |
| RL10 | Manage notification delivery (templates, rules, suppressions) | Done but Untested | Done & Verified | Done but Untested | Done but Untested | - |
| NFR01 | Performance | Done but Untested | Done but Untested | Done but Untested | Done but Untested | GAP-11, GAP-26 |
| NFR02 | Security and access control | Done & Verified | Done & Verified | Done & Verified | Done & Verified | - |
| NFR03 | Reliability and availability | Done but Untested | Partially Implemented | Partially Implemented | Partially Implemented | GAP-12 |
| NFR04 | Scalability | Not Applicable / Re-scoped | Done but Untested | Done but Untested | Done but Untested | GAP-11 |
| NFR05 | Usability and accessibility | Partially Implemented | Not Applicable / Re-scoped | Partially Implemented | Partially Implemented | GAP-13, GAP-27 |
| NFR06 | Maintainability | Done & Verified | Done & Verified | Partially Implemented | Partially Implemented | GAP-18, GAP-28, GAP-29, GAP-34 |
| NFR07 | Portability | Done but Untested | Not Applicable / Re-scoped | Done but Untested | Done but Untested | GAP-25 |
| NFR08 | Privacy | Partially Implemented | Partially Implemented | Partially Implemented | Partially Implemented | GAP-19 |
| XFR-01 | Moderated image and video media | Done but Untested | Done but Untested | Blocked | Done but Untested | GAP-22 |
| XFR-02 | Private verified communities and membership | Done but Untested | Done & Verified | Done but Untested | Done but Untested | GAP-23 |
| XFR-03 | Tourmate groups and join-request management (Find Tourmates) | Done but Untested | Done & Verified | Done but Untested | Done but Untested | GAP-24 |
| XFR-04 | Vendor, agency, reservation and ticket-request workflows | Not Implemented | Not Implemented | Not Implemented | Not Implemented | GAP-05, GAP-06 |
| XFR-05 | Sandbox payment demonstration | Not Implemented | Not Implemented | Not Implemented | Not Implemented | GAP-05, GAP-31 |
| ADD-01 | Cost Splitter ledgers | Done but Untested | Done & Verified | Done but Untested | Done but Untested | - |
| ADD-02 | Guest identity and visit counting | Done & Verified | Done but Untested | Done but Untested | Done but Untested | - |
| ADD-03 | System Monitoring Dashboard | Done but Untested | Done & Verified | Done but Untested | Done but Untested | - |
| ADD-04 | Legal pages (Privacy, Terms, Takedown) | Done & Verified | Not Applicable / Re-scoped | Not Applicable / Re-scoped | Done & Verified | - |


## 5. Proposal versus actual implementation

| Objective | Proposal promise | What was built | Status |
|---|---|---|---|
| O1 | Bilingual PWA, Bangla default, persistent English choice, installable | Bangla default on all 35 crawled pages; English choice persists after reload; manifest and service worker active | Done but Untested |
| O2 | Seeded destination profiles with sources and advisories | Five destinations with guides, sources and advisories locally; production advisories out of date and stale | Broken |
| O3 | Explainable cost estimation from researched prices | Rule-based itemised estimator with pricing units, confidence and sources works locally; production uses the demo catalogue | Broken |
| O4 | Dependable offline access | Offline packs, offline guide, offline review drafts, storage control; verified in emulated offline Chromium only | Done but Untested |
| O5 | Trustworthy structured reviews | Guest and member reviews, moderation queue, reports, appeals, audit trail, rating rules; all exercised live | Done & Verified |


**Built beyond the proposal (approved by later decisions):** Supabase Auth proxy with two-factor staff sign-in, Verified Member programme, private Communities, Find Tourmates groups, Cost Splitter ledgers, guest identity and visit counting, System Monitoring Dashboard, legal pages. These are traced as XFR-01..03 and ADD-01..04.

**Promised but missing:** vendor, agency and reservation workflows (XFR-04); sandbox payment demonstration (XFR-05); staff screens for prices and advisories (FR16 part); destination content administration (FR16 part); costs inside the offline pack (FR10 says "and costs"); real SMS phone verification (CF10).

## 6. Gantt chart versus actual progress

Planned dates are copied from the Gantt PDF. Actual dates are copied only from `Docs/Implemented.md`, `Docs/Decisions.md` or git history (which starts on 1 Nov 2026); where none exists the workbook shows "-". The table lists every row that is not Completed or Not Yet Due.

| Task | Name | Planned | Planned owner | Audit status | Evidence |
|---|---|---|---|---|---|
| F03 | Create bilingual information architecture and UI component plan | 12 Oct - 14 Oct | Abdullah Bin Sorwar Choudhury | Partially Completed | IM: bilingual IA and component plan 'Draft, awaiting approval'; UI built bilingual |
| F04 | Create master test plan and requirement traceability matrix | 12 Oct - 15 Oct | Md. Irfan Iqbal | Partially Completed | Docs/Testing register maps tests to files, not requirement IDs; no master test plan found |
| R01 | Prepare one complete bilingual seeded destination | 15 Oct - 22 Oct | Shahriar Islam | Partially Completed | IM: content for 5 destinations implemented 19 Oct, 'R01 content review pending' |
| R17 | Execute Guest, account, review, moderation and rating tests | 20 Oct - 31 Oct | Md. Irfan Iqbal | Partially Completed | Docs/Testing/Testing-and-Implementation-Irfan.md (8 Nov); no requirement-mapped pass/fail record |
| R18 | Test airplane mode, weak network, Bangla and storage failure | 23 Oct - 1 Nov | Md. Irfan Iqbal | Partially Completed | Emulated offline evidence only; real-device tests not run (IM H03 'not yet run') |
| R20 | Run M1 acceptance regression and prepare test summary | 30 Oct - 2 Nov | Md. Irfan Iqbal | Not Evidenced | No signed M1 acceptance checklist in the repository |
| M1 | Major feature accepted: destination + reviews + bilingual offline support | 2 Nov - 2 Nov | Shahriar Islam | Not Evidenced | No gate record found; R20 not evidenced |
| E01 | Freeze rule engine, pricing units, confidence and scope | 3 Nov - 8 Nov | Shahriar Islam | Partially Completed | IM: E01 'Specification frozen 11 Nov 2026, approval pending' |
| E02 | Research destination A prices and advisories | 3 Nov - 14 Nov | Shahriar Islam | Partially Completed | IM: E02-E05 researched 7 Dec, 'second-person review pending' |
| E03 | Research destination B prices and advisories | 3 Nov - 14 Nov | Abdullah Bin Sorwar Choudhury | Partially Completed | As E02 |
| E04 | Research destination C prices and advisories | 3 Nov - 14 Nov | Syed Muhtasim Alam | Partially Completed | As E02 |
| E05 | Research destination D prices and advisories | 3 Nov - 14 Nov | Md. Irfan Iqbal | Partially Completed | As E02; this task is the independent review, not done |
| E10 | Build minimal price/advisory maintenance interface | 16 Nov - 30 Nov | Shahriar Islam | Partially Completed | IM: backend 2 Dec, 'staff screens not built' |
| E11 | Create hand-calculated scenarios, baseline and held-out protocol | 9 Nov - 24 Nov | Md. Irfan Iqbal | Partially Completed | IM: tool ready 2 Dec, 'held-out trips not collected' |
| E12 | Execute calculation, stale-data and confidence tests | 23 Nov - 4 Dec | Md. Irfan Iqbal | Not Started | No record of calculation, stale-data and confidence test execution |
| E14 | Run progress audit, defect triage and evidence pack | 30 Nov - 6 Dec | Shahriar Islam | Not Evidenced | No progress-audit record found |
| M2 | Original core scope progress checkpoint: 50–60% complete | 7 Dec - 7 Dec | Shahriar Islam | Not Evidenced | No gate record found |
| CM04 | Test permissions, reporting, blocking and privacy boundaries | 26 Dec - 29 Dec | Md. Irfan Iqbal | In Progress | Early audit 21 Dec filed #132-#137 (closed); formal CM04 planned 26-29 Dec |
| VB01 | Approve vendor, agency, offering and reservation-status rules | 8 Dec - 12 Dec | Shahriar Islam | Scope Conflict | Not started; planned end 12 Dec has passed. Proposal §4.2 lists vendors as future scope |
| VB02 | Implement organisations, offerings and reservation- request services | 13 Dec - 20 Dec | Syed Muhtasim Alam | Scope Conflict | No code; planned end 20 Dec has passed |
| VB03 | Build vendor listing and reservation-request interface | 21 Dec - 25 Dec | Abdullah Bin Sorwar Choudhury | Scope Conflict | No code; planned 21-25 Dec |
| VB04 | Test authorization, status, cancellation and dispute flows | 26 Dec - 29 Dec | Md. Irfan Iqbal | Scope Conflict | Planned 26-29 Dec |
| PY01 | Approve sandbox payment, status, audit and failure rules | 21 Dec - 23 Dec | Shahriar Islam | Scope Conflict | Not started; planned 21-23 Dec. Proposal excludes real payments |
| PY02 | Implement sandbox initiation, callback and reconciliation | 24 Dec - 29 Dec | Syed Muhtasim Alam | Scope Conflict | Planned 24-29 Dec |
| PY03 | Build sandbox checkout, status and receipt interface | 24 Dec - 29 Dec | Abdullah Bin Sorwar Choudhury | Scope Conflict | Planned 24-29 Dec |
| PY04 | Test success, failure, retry, callback and duplicate handling | 30 Dec - 2 Jan | Md. Irfan Iqbal | Scope Conflict | Planned 30 Dec-2 Jan |
| H01 | Add and quality-check remaining MVP destinations | 8 Dec - 20 Dec | Shahriar Islam | Partially Completed | Five MVP destinations exist; advisories stale and production content behind (DEF-02) |
| H02 | Improve review transparency, filtering and rating explanation | 8 Dec - 18 Dec | Abdullah Bin Sorwar Choudhury | Partially Completed | IM: H02 20 Dec 'frontend only'; badge and filters not built |
| H03 | Harden cache versioning, invalidation and storage recovery | 8 Dec - 24 Dec | Abdullah Bin Sorwar Choudhury | Partially Completed | IM: H03 20 Dec; phone tests 'not yet run' |
| H06 | Polish moderation and source-maintenance workflow | 15 Dec - 27 Dec | Shahriar Islam | Partially Completed | Moderation polished (#152, #165); source-maintenance screens missing |
| H07 | Expand automated regression for core and extension modules | 8 Dec - 27 Dec | Md. Irfan Iqbal | In Progress | Large automated suites (1,562 backend, 590 member app); none for XFR-04/05; e2e_smoke stale (DEF-06) |
| H08 | Run pilot with at least eight consenting participants | 15 Dec - 29 Dec | Md. Irfan Iqbal | Not Started | Planned 15-29 Dec; no session records |
| H09 | Fix keyboard, readability, responsive and Bangla- rendering issues | 21 Dec - 2 Jan | Abdullah Bin Sorwar Choudhury | In Progress | Accessibility issues #154, #166-#169 closed 21-22 Dec; contrast remains (DEF-03) |
| H11 | Prepare full-scope deployment, recovery, setup and operator documentation | 21 Dec - 3 Jan | Shahriar Islam | Not Started | Planned 21 Dec-3 Jan; no setup/recovery rehearsal yet |


**Observations**

- **Gates without records.** M1 (2 Nov) and M2 (7 Dec) have no signed gate record, and R20 and E14 (the work that feeds them) are not evidenced. The software behind M1 works, so the gap is the record, not the feature (GAP-32).

- **Research done, review not done.** E02-E05 prices and advisories were researched (recorded 7 Dec) but the second-person review the Gantt requires has not happened (GAP-08). This also blocks the estimator accuracy work in E11 and E12 (GAP-16).

- **Schedule pressure is concentrated on QA.** Of the 23 rows owned by Irfan, 1 is Completed; R17, R18, E11 are partial, R20 is not evidenced, E12 and H08 are not started. The QA tasks depend on devices, a staging environment and testers that the project has not provided yet, so this is a resourcing dependency, not only a delay.

- **Vendor and payment rows (VB01-VB04, PY01-PY04)** have planned ends between 12 Dec and 2 Jan; none has started because of the scope conflict SC-1. VB01 and VB02 planned ends have passed.

- **Tasks the Gantt is missing**: SMS gateway integration (needed by CF10), backup and restore rehearsal before release (NFR03), and a production content refresh step in deployment (the cause class of DEF-01 and DEF-02). These are GAP-07, GAP-12 and the release smoke check recommended in GAP-01.

- Upcoming gates: MD01-MD04 (8-27 Dec), G1 test-entry (3 Jan), M3 (11 Jan), M4 (17-18 Jan). GAP-33 lists what G1 needs.

## 7. Frontend implementation assessment

Frontend status counts: Done & Verified 16, Done but Untested 25, Partially Implemented 5, Not Implemented 2, Not Applicable / Re-scoped 1.

- **Stack**: Vite + React 18 + TypeScript PWA in `frontend/` (member and guest app), a separate staff app in `staff/` (TOTP sign-in), and an ops dashboard in `ops/`. Lint, build, `npm audit` (0 vulnerabilities) and the performance budget all pass (entry JS 151 KiB gzip; simulated guide visible at 2.44 s).

- **Verified in a browser**: English choice persists (TC-UI-01), pack saved and opened offline (TC-UI-02, TC-UI-03), guest review with receipt (TC-UI-04, TC-UI-05), offline draft restored (TC-UI-06), planner itemised estimate (TC-UI-07), Bangla destination page (TC-UI-08), 360 px planner and tours (TC-UI-09, TC-UI-10). Screenshots are in `Evidence/screenshots/`.

- **Responsive and accessibility**: 19 public and 16 member routes crawled at 1366 px and 360 px: no horizontal overflow, `lang="bn"` everywhere, no errors on member pages. axe-core found only two contrast failures (guest tag 4.13:1, Sign in link 4.48:1; DEF-03, issue #177).

- **Missing**: staff screens for prices, seasons and advisories (GAP-03); destination content admin (GAP-04); public Verified Member badge and review filters (GAP-17); costs in the offline pack (GAP-14); vendor and payment screens (GAP-06, GAP-31 if kept).

- **Not verified**: staff app journeys in a browser with TOTP (TC-NR-10), Safari and Firefox (GAP-25), real low-end Android on Fast 3G (GAP-26). The production frontend (`abhijatri.vercel.app`) was not reachable from the audit environment.

## 8. Backend implementation assessment

Backend status counts: Done & Verified 29, Done but Untested 6, Partially Implemented 7, Not Implemented 2, Not Applicable / Re-scoped 5.

- **Stack**: FastAPI modular monolith (`backend/app`), SQLAlchemy, Alembic migrations 0001-0033, PostgreSQL, Redis for counters, Supabase Auth proxied by the API with `__Host-` HttpOnly cookies, CSRF tokens and idempotency keys. Deployed on Railway.

- **Static checks**: ruff clean, strict mypy clean on 174 files. Alembic upgrade, check and downgrade are clean.

- **Runtime**: 81 of 82 live API scenarios pass against real GoTrue and Mailpit, covering sign-up, email confirmation, sign-in, password reset, CSRF, guest and member reviews, idempotent retries, moderation, reports, appeals, audit search, advisories, planner, trip briefs, packs, notifications, Verified Member tours and communities, ledgers, deletion status, ops endpoints, CORS and rate limiting. The one failure is the missing costs in the pack (TC-PCK-03, DEF-07).

- **Missing**: destination admin API (GAP-04); SMS gateway (GAP-07); vendor and payment modules (GAP-06, GAP-31); traveller type has no pricing effect (GAP-15, Cost-Planner D2).

- **Production (read-only API checks)**: health OK, security headers present, single-client p95 about 0.41 s; planner on the demo catalogue (DEF-01) and advisories out of date (DEF-02).

## 9. Integration assessment

Integration status counts: Done & Verified 15, Done but Untested 18, Partially Implemented 7, Broken 3, Not Implemented 2, Blocked 3, Not Applicable / Re-scoped 1.

- Frontend and backend work together for every journey tested locally (reviews, planner, packs, offline drafts, accounts).

- **Broken on production** (O2, O3, FR08): the code is correct but the deployed data is not. The cause class is a missing content-refresh step in deployment; the exact cause is not established (see the issues).

- **Blocked**: media upload with real object storage (XFR-01), Verified Member application with a real SMS code (CF10, RL07). The audit environment had no storage bucket or SMS gateway.

## 10. Broken and partially implemented functionality

| ID | Status | What exists | What is missing or failing | Gap / issue |
|---|---|---|---|---|
| O2 | Broken | Publish seeded destination profiles | Local build: 5 profiles pass TC-DST-01..05. Production: two December advisories missing, all five advisories STALE (DEF-02, #176). R01 content review still pending (Docs/Implemented.md R02 table). | GAP-02 (#176), GAP-08 |
| O3 | Broken | Provide explainable cost estimation | Local build passes TC-PLN-01..06 and TC-UI-07. Production serves the demo catalogue (is_demo true, DEF-01, #175). | GAP-01 (#175), GAP-15, GAP-16 |
| FR08 | Partially Implemented | Cost planner | Local: TC-PLN-01..06, TC-UI-07 pass. Traveller type is shown but never changes a price (Docs/Features/Cost-Planner.md D2), although the proposal lists it as an input. Production serves demo prices (DEF-01, #175). | GAP-01 (#175), GAP-15, GAP-30 |
| FR10 | Partially Implemented | Offline pack | TC-PCK-01/02 pass (hash, contents), TC-UI-02/03 pass offline. TC-PCK-03 FAILS: the pack carries no costs and a guest's estimate is not kept offline (DEF-07, #181). | GAP-14 (#181) |
| FR16 | Partially Implemented | Administration | Review/report decisions and audit work (TC-MOD-*, TC-ADM-04). Advisory and price APIs exist and are audited (TC-ADM-05/06), but the staff app has no screens for them (staff/src/App.tsx menu), and there is no API or screen to create or edit destinations and their translations. | GAP-03, GAP-04 |
| CF10 | Partially Implemented | Verified Member verification (ID photo, live selfie, verified phone) | Wizard and staff decision screens exist; tests/test_verification_application.py passes on PostgreSQL. Phone numbers are marked verified without any SMS (PHONE_AUTO_VERIFY=true, Decisions 2026-11-12, 'temporary'). Live run blocked: evidence upload needs Supabase Storage, not in the local stack. | GAP-07 |
| RL04 | Partially Implemented | Verified Member badge and rating split | Rating split verified (TC-RAT-01). Public Verified Member badge and visit-month / traveller-type filters not built: feed lacks the fields (Docs/Implemented.md H02 row). | GAP-17 |
| NFR03 | Partially Implemented | Reliability and availability | Idempotency verified (TC-REV-03/04). Offline/stale states shown (TC-UI-03). No planned backup-and-restore test on record (only an incident recovery in Docs/Backend/Backend-Implemented.md). | GAP-12 |
| NFR05 | Partially Implemented | Usability and accessibility | axe (WCAG 2 AA) on 35 page loads: only 2 contrast failures (DEF-03, #177). No usability session with 8 users on record (H08 not started). | GAP-13, GAP-27 (#177) |
| NFR06 | Partially Implemented | Maintainability | CI green on main (ruff, mypy, 1,562 backend tests, 590 member-app tests, migrations up/down/check, audits, secret scan). Documentation drift: README links (DEF-04, #178), Implemented.md and test register (DEF-05, #179), stale smoke script (DEF-06, #180). | GAP-18 (#179), GAP-28 (#178), GAP-29 (#180), GAP-34 |
| NFR08 | Partially Implemented | Privacy | Deletion and removal requests exist (RL01, RL03); packs contain no personal data (TC-PCK-02). Trip-brief contacts are stored on the server (sealed) by decision 2026-12-02, which differs from 'kept local to the device'; no proposal amendment recorded. | GAP-19 |


## 11. Missing and unverified functionality

**Not implemented**: XFR-04 (vendors, agencies, reservation and ticket requests) and XFR-05 (sandbox payments). Both wait on GAP-05.

**Done but untested** (code and automated tests exist; acceptance not demonstrated): O1 (Deliver a bilingual PWA), O4 (Provide dependable offline access), FR11 (Saved trip brief), FR12 (Offline review draft), FR14 (Pack update), FR17 (Storage control), RL03 (Request account deletion), RL07 (Decide Verified Member applications), RL08 (Enforcement cases, audit search, queue monitoring), RL09 (Grant and revoke Moderator and Superadmin roles), RL10 (Manage notification delivery (templates, rules, suppressions)), NFR01 (Performance), NFR04 (Scalability), NFR07 (Portability), XFR-01 (Moderated image and video media), XFR-02 (Private verified communities and membership), XFR-03 (Tourmate groups and join-request management (Find Tourmates)), ADD-01 (Cost Splitter ledgers), ADD-02 (Guest identity and visit counting), ADD-03 (System Monitoring Dashboard).

The reasons are mostly external: real devices (O1, O4, FR14, FR17, NFR07), a staging environment for load and restore tests (NFR01, NFR03, NFR04), a real Supabase project and storage (RL03, XFR-01), an SMS gateway (RL07), a browser run of the staff app with TOTP (RL08-RL10), and formal QA passes for Community and Tourmates that the Gantt schedules for 26-29 Dec (XFR-02, XFR-03).

## 12. Critical architectural, security and reliability concerns

| Concern | Kind | Evidence | Gap |
|---|---|---|---|
| Deployment does not guarantee production content matches the reviewed seed (prices, advisories) | Confirmed defect (two instances) | DEF-01, DEF-02; TC-PROD-01, TC-PROD-02 | GAP-01, GAP-02 |
| Phone numbers are auto-verified, so a Verified Member badge does not prove a phone | Risk (recorded temporary decision) | backend/app/config.py `phone_auto_verify` | GAP-07 |
| No backup or restore rehearsal on record | Risk | No record in Docs/ or ops/ | GAP-12 |
| No load test; capacity for 50 concurrent users unproven | Risk | Only single-client p95 measured | GAP-11 |
| Trip briefs stored on the server, contrary to NFR08 | Scope conflict | Trip-brief API and tables | GAP-19 |
| RLS grants not checked against real Supabase roles | Risk | tests/test_rls.py skipped locally and in CI | GAP-21 |
| 3,259 deprecation warnings in the integration run | Technical debt | automated-suites-summary.txt | GAP-34 |
| Documentation contradicts the code (Implemented.md, test register, README links, e2e smoke script) | Confirmed defects | DEF-04, DEF-05, DEF-06 | GAP-18, GAP-28, GAP-29 |


Security checks that passed: CSRF rejection, `__Host-` cookie flags, role checks on staff and verified routes, rate limiting, CORS allow-list, security headers on production, `pip-audit`, `npm audit`, gitleaks in CI. No P0 security defect was found.

## 13. Prioritized remaining-work summary

Ordered by priority and dependency. The full register with all 19 fields and owner columns is the Gap Register sheet.

| # | Gap | Priority | Severity | Type | Title | Primary owner | Supporting | Verification | Depends on | Issue |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | GAP-01 | P1 | High | Broken Functionality | Live cost planner uses the demo price list | Muhtasim | Shahriar (content sign-off) | Irfan | Railway access; E02-E05 sign-off (GAP-08 for second review) | [#175](https://github.com/shahriar6130/Abhijatri/issues/175) |
| 2 | GAP-02 | P1 | High | Broken Functionality | Live site lacks the December safety advisories; all advisories stale | Shahriar | Muhtasim (runs the seed) | Irfan | Railway access | [#176](https://github.com/shahriar6130/Abhijatri/issues/176) |
| 3 | GAP-05 | P1 | - | Missing Feature | Decide the scope of vendors, bookings and sandbox payments | Shahriar | Muhtasim, Abdullah, Irfan | Irfan | None | - |
| 4 | GAP-03 | P1 | - | Frontend Implementation | Staff screens for prices, seasons and advisories | Abdullah | Muhtasim (API support) | Irfan | GAP-01, GAP-02 (content to maintain) | - |
| 5 | GAP-04 | P1 | - | Missing Feature | Destination content and translation management | Muhtasim | Abdullah (screens), Shahriar (decision) | Irfan | GAP-05 decision does not affect it | - |
| 6 | GAP-07 | P1 | - | Missing Feature | Real SMS verification of phone numbers | Muhtasim | Shahriar (provider and cost) | Irfan | SMS gateway account (external) | - |
| 7 | GAP-08 | P1 | - | Documentation | Content sign-off: second-person price review and advisory re-verification | Shahriar | Irfan (second reviewer) | Irfan | GAP-02 | - |
| 8 | GAP-10 | P1 | - | Testing / Test Coverage | Real-device offline tests (10 of 10 airplane mode, storage refusal, interrupted update) | Irfan | Abdullah | Shahriar | A low-end Android phone | - |
| 9 | GAP-11 | P1 | - | Performance | 50-user load test with p95 < 2 s | Irfan | Muhtasim | Shahriar | A staging environment (not production) | - |
| 10 | GAP-12 | P1 | - | DevOps / Deployment | Backup and one restore test | Muhtasim | Irfan (witness) | Irfan | Supabase plan backup access | - |
| 11 | GAP-13 | P1 | - | Accessibility / UI-UX | Usability pilot with at least eight users and WCAG evaluation | Irfan | Shahriar, Abdullah | Shahriar | GAP-01, GAP-02 (correct live content) | - |
| 12 | GAP-09 | P1 | - | Testing / Test Coverage | Requirement-to-test traceability and master test plan | Irfan | Shahriar | Shahriar | GAP-05 (scope decision) | - |
| 13 | GAP-33 | P1 | - | DevOps / Deployment | Prepare the test-entry gate package (frozen build, data, environment, setup and recovery notes) | Shahriar | Irfan, Muhtasim | Irfan | GAP-01, GAP-02, GAP-05, GAP-09 | - |
| 14 | GAP-14 | P2 | Medium | Missing Feature | Offline pack has no costs; a guest's estimate is lost offline | Abdullah | Muhtasim (pack API), Shahriar (decision) | Irfan | Decision by Shahriar | [#181](https://github.com/shahriar6130/Abhijatri/issues/181) |
| 15 | GAP-15 | P2 | - | Missing Feature | Traveller type does not change any price | Shahriar | Muhtasim | Irfan | Decision by Shahriar | - |
| 16 | GAP-16 | P2 | - | Testing / Test Coverage | Estimator accuracy validation (held-out trips, E12 tests) | Irfan | Shahriar | Shahriar | GAP-01, GAP-08 | - |
| 17 | GAP-17 | P2 | - | Frontend-Backend Integration | Public Verified Member badge and review filters | Muhtasim | Abdullah | Irfan | CF10 | - |
| 18 | GAP-18 | P2 | Medium | Documentation | Implemented.md and the test register contradict the code | Shahriar | Irfan | Irfan | None | [#179](https://github.com/shahriar6130/Abhijatri/issues/179) |
| 19 | GAP-19 | P2 | - | Documentation | Record proposal amendments for decisions that changed promised behaviour | Shahriar | - | Irfan | None | - |
| 20 | GAP-21 | P2 | - | Testing / Test Coverage | Account deletion against a real Supabase project | Irfan | Muhtasim | Shahriar | Staging Supabase project | - |
| 21 | GAP-22 | P2 | - | Testing / Test Coverage | Media upload test with real object storage | Irfan | Muhtasim, Abdullah | Shahriar | Staging Supabase Storage | - |
| 22 | GAP-23 | P2 | - | Testing / Test Coverage | Community formal QA (CM04) | Irfan | - | Shahriar | None | - |
| 23 | GAP-24 | P2 | - | Testing / Test Coverage | Tourmates formal QA (TM04) | Irfan | - | Shahriar | None | - |
| 24 | GAP-25 | P2 | - | Testing / Test Coverage | Cross-browser and real-Android checks (Firefox, Safari, Chromium Android) | Irfan | Abdullah | Shahriar | Devices | - |
| 25 | GAP-26 | P2 | - | Performance | Fast 3G 5-second target on a real low-end Android | Abdullah | Irfan | Irfan | Device | - |
| 26 | GAP-32 | P2 | - | Documentation | Missing gate records for M1 and M2 | Shahriar | Irfan | Irfan | None | - |
| 27 | GAP-20 | P3 | - | Technical Debt | Decide: may an author withdraw a review while an appeal is open? | Shahriar | Muhtasim | Irfan | None | - |
| 28 | GAP-27 | P3 | Low | Accessibility / UI-UX | Guest tag and Sign in link below 4.5:1 contrast | Abdullah | - | Irfan | None | [#177](https://github.com/shahriar6130/Abhijatri/issues/177) |
| 29 | GAP-28 | P3 | Low | Documentation | README links point at moved files | Shahriar | - | Irfan | None | [#178](https://github.com/shahriar6130/Abhijatri/issues/178) |
| 30 | GAP-29 | P3 | Low | Testing / Test Coverage | e2e_smoke.py stops at the guest review step | Irfan | Muhtasim | Shahriar | None | [#180](https://github.com/shahriar6130/Abhijatri/issues/180) |
| 31 | GAP-30 | P3 | - | Missing Feature | Live places from Google Maps are off | Shahriar | Muhtasim | Irfan | Google Cloud key and budget | - |
| 32 | GAP-34 | P3 | - | Technical Debt | 3,259 deprecation warnings in the PostgreSQL test run | Muhtasim | - | Irfan | None | - |
| 33 | GAP-06 | P2 | - | Missing Feature | Vendor, agency and reservation-request module (only if GAP-05 keeps it) | Muhtasim | Abdullah (frontend), Irfan (VB04) | Irfan | GAP-05 | - |
| 34 | GAP-31 | P2 | - | Missing Feature | Sandbox payment demonstration (only if GAP-05 keeps it) | Muhtasim | Abdullah (frontend), Irfan (PY04) | Irfan | GAP-05, GAP-06 | - |


**Task distribution (primary owner, Gap Register):**

| Member | Role | Primary tasks | P0/P1 |
|---|---|---|---|
| Shahriar | Project Leader | 11 | 4 |
| Abdullah | Frontend | 4 | 1 |
| Muhtasim | Backend | 8 | 4 |
| Irfan | QA | 11 | 4 |


Shahriar's items are decisions, sign-offs and records (scope, content review, amendments, gate package), not implementation. Irfan is named as verification owner on every implementation gap.

## 14. Release-readiness assessment

**Not ready for the G1 test-entry gate (3 Jan) or a public release today.** Reasons, in order:

1. Production serves demo prices and out-of-date safety advisories (#175, #176). These are the first things to fix and are small operational tasks.
2. The vendor and payment scope is undecided (GAP-05), so the G1 scope cannot be frozen.
3. The proposal's acceptance evidence for offline use, performance, recovery and usability does not exist yet (GAP-10 to GAP-13).
4. Content has not had its second-person review (GAP-08).

**Ready**: the code base itself. Builds, static checks and all automated suites pass, CI on `main` is green and protected by the "Protect main" ruleset, and no P0 or security defect was found.

## 15. Key assumptions, limitations and unresolved decisions

**Limitations**

- Production was checked read-only through the API only. The production frontend host (`abhijatri.vercel.app`) is not on the audit environment's network allow-list, so no production UI screenshot exists; the API JSON is the evidence for DEF-01 and DEF-02.
- No real phone, Safari, Firefox, SMS gateway, object storage or real Supabase project was available. Tests that need them are Blocked, not passed.
- The local stack used self-hosted GoTrue v2.177.0, Mailpit, PostgreSQL 16 and Redis, not the hosted Supabase project.
- The staff app was covered by its automated tests and by API calls with staff roles, not by a browser session with TOTP.
- Irfan's GitHub login (`Ir-Rafi`) was confirmed after the issues were filed; #180 was then assigned to Irfan.

**Assumptions**

- Approved extensions in `Docs/Execution.md` and owner decisions in `Docs/Decisions.md` are binding scope unless the project leader decides otherwise.
- A Gantt task counts as Completed only with a record in Implemented.md, Decisions.md, git history or the code; otherwise it is Not Evidenced.

**Decisions needed from the project leader**

| Decision | Gap |
|---|---|
| Keep, cut or defer vendors, reservations and sandbox payments (SC-1) | GAP-05 |
| Should offline packs carry costs (FR10 "and costs")? | GAP-14 |
| Should traveller type change prices? | GAP-15 |
| Amend NFR08 for server-side trip briefs, and record the Supabase Auth amendment | GAP-19 |
| May an author withdraw a review while an appeal is open? | GAP-20 |
| Turn on live places from Google Maps (needs a key and budget)? | GAP-30 |
| Destination content admin: build it, or keep seed-file updates with review? | GAP-04 |
