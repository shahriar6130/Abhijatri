# Abhijatri: QA and Test Coverage Report

Audit date: 22 December 2026, `main` at `2a11bcf`. Every test listed here is also a row in the Test Coverage sheet of [REQUIREMENTS_TRACEABILITY_MATRIX.xlsx](REQUIREMENTS_TRACEABILITY_MATRIX.xlsx). Nothing that was not executed is marked Pass.

## 1. Environment and setup

| Component | Version or setup | Notes |
|---|---|---|
| OS / runtime | Linux container; Python 3.13 with uv; Node 22 | Cloud audit container |
| Database | PostgreSQL 16, databases `abhijatri_test`, `abhijatri_dev`, `gotrue` | Migrated with Alembic 0001-0033 |
| Auth | Self-hosted `supabase/gotrue:v2.177.0` behind a `/auth/v1` prefix proxy | Stands in for the hosted Supabase project |
| Email | Mailpit (SMTP 1025, API 54324) | Used for confirmation and password-reset emails |
| Cache / counters | redis-server (persistence off) |  |
| API | uvicorn on :8000 with a local `.env` (generated anon and service keys) | Seeded destinations and the researched planner catalogue |
| Member app | Vite dev server and a production build served locally | Chromium (Playwright) at 1366 px and 360 px |
| Production (read-only) | https://abhijatri-backend.up.railway.app | GET requests only; frontend host not reachable |
| CI | GitHub Actions run 50993890382 on `2a11bcf` | All jobs green |


Setup followed the repository's documented workflow (`backend/README`, `frontend/README`, `docker-compose` services replaced by local binaries where the image registry rate-limited). `ABHIJATRI_TEST_RECORD=0` was set so local pytest runs did not rewrite `Docs/Testing/*`. A reset script dropped and re-created the dev database before the final live run.

## 2. Test strategy

1. **Automated suites as shipped**: run every suite in the repository unchanged (static checks, unit, migrations, integration, frontend, staff, ops).
2. **Live API journeys**: a harness (`Evidence/test-runs/audit_e2e.py`) drives the running API like a client, with real cookies, CSRF tokens and emails, through every role (guest, member, Verified Member, moderator, superadmin, ops).
3. **Browser journeys**: Playwright scripts exercise the promised user journeys in Chromium, including offline mode, and take screenshots.
4. **Regression crawl**: every public and member route at desktop and mobile widths, checking language, overflow, console errors and axe-core.
5. **Production smoke**: read-only GETs comparing live data with the reviewed seed.
6. **Document checks**: README links, Implemented.md and the test register against the code.

No implementation code was changed. Harness mistakes (wrong payloads on the audit side) were corrected in the harness and are not counted as product defects.

## 3. Executed test suites

| Suite | Command / tool | Result | Evidence |
|---|---|---|---|
| Backend lint and types | ruff, mypy (strict) | Pass: ruff clean, mypy 174 files clean | test-runs/automated-suites-summary.txt |
| Backend unit | pytest -m "not integration" | Pass: 706 passed, 1 skipped | same |
| Migrations | alembic upgrade head / check / downgrade | Pass | same |
| Backend integration (PostgreSQL) | pytest -m integration with coverage | Pass: 856 passed, 1 skipped (RLS needs Supabase roles); 82% coverage | same |
| Member app | npm ci, audit, lint, build, perf budget, vitest | Pass: 590 tests in 63 files; 0 vulnerabilities | same |
| Staff app | build, vitest | Pass: 52 tests in 4 files | same |
| Ops dashboard | build, vitest | Pass: 19 tests in 3 files | same |
| Live API harness | audit_e2e.py against the local stack | 81 pass, 1 fail (TC-PCK-03) | test-runs/e2e-api-results.json, e2e-api-run.log |
| Browser journeys | Playwright (j2.js, j3.js, j5.js) | 10 journeys pass with screenshots | screenshots/TC-UI-*.png |
| Regression crawl and axe | crawl.js, crawl2.js, axe1.js | 35 routes x 2 widths; 2 contrast findings | test-runs/ui-crawl-*.json, DEF-03-contrast-axe-output.txt |
| Legacy smoke script | backend/scripts/e2e_smoke.py | Fail at step 16 (stale payload) | DEF-06-e2e-smoke-script-fails.txt |
| Production smoke | curl GETs | 2 failures (demo prices, stale advisories) | DEF-01, DEF-02 evidence files |


## 4. Test results

| Status | Count |
|---|---|
| Pass | 102 |
| Fail | 8 |
| Blocked | 7 |
| Not Run | 5 |
| Total | 122 |


By test type:

| Type | Pass | Fail | Blocked | Not Run |
|---|---|---|---|---|
| API | 10 | 0 | 0 | 0 |
| API / Authorization | 5 | 0 | 0 | 0 |
| API / Integration | 40 | 1 | 0 | 0 |
| Accessibility | 0 | 1 | 0 | 0 |
| Authentication (live Supabase Auth) | 9 | 0 | 0 | 0 |
| Authorization | 6 | 0 | 0 | 0 |
| CI | 1 | 0 | 0 | 0 |
| Database | 1 | 0 | 0 | 0 |
| Database / Integration | 2 | 0 | 0 | 0 |
| Documentation check | 0 | 2 | 0 | 0 |
| End-to-end (browser) | 6 | 0 | 0 | 0 |
| End-to-end (browser, offline) | 2 | 0 | 0 | 0 |
| End-to-end script | 0 | 1 | 0 | 0 |
| Integration (PostgreSQL) | 1 | 0 | 0 | 0 |
| Not run | 0 | 0 | 7 | 5 |
| Performance | 1 | 0 | 0 | 0 |
| Performance (read-only) | 1 | 0 | 0 | 0 |
| Production smoke (read-only) | 0 | 2 | 0 | 0 |
| Regression crawl | 1 | 1 | 0 | 0 |
| Responsive | 2 | 0 | 0 | 0 |
| Security | 8 | 0 | 0 | 0 |
| Security (read-only) | 1 | 0 | 0 | 0 |
| Static analysis | 1 | 0 | 0 | 0 |
| Unit | 1 | 0 | 0 | 0 |
| Unit / component | 3 | 0 | 0 | 0 |


All test rows:

| Test | Requirement | Type | Scenario | Expected | Actual | Status | Defect |
|---|---|---|---|---|---|---|---|
| TS-BE-LINT | NFR06 | Static analysis | ruff and strict mypy on backend/ | No findings | ruff: all checks passed; mypy: no issues in 174 files | Pass | - |
| TS-BE-UNIT | All backend FRs | Unit | uv run pytest -m 'not integration' | All pass | 706 passed, 1 skipped | Pass | - |
| TS-BE-MIG | NFR06 | Database | alembic upgrade head, alembic check, downgrade base on empty PostgreSQL 16 | Clean cycle, models match | Clean | Pass | - |
| TS-BE-INT | All backend FRs, XFR-01..03, ADD-01..03 | Integration (PostgreSQL) | uv run pytest -m integration --cov | All pass | 856 passed, 1 skipped (RLS grants need Supabase roles); coverage 82% | Pass | - |
| TS-FE | FR01-FR17 (client) | Unit / component | frontend: lint, build, performance budget, vitest | All pass | lint, build, budget pass; 590 tests in 63 files pass; npm audit 0 vulnerabilities | Pass | - |
| TS-STAFF | FR05, FR16, RL06-RL10 | Unit / component | staff: build and vitest | All pass | build ok; 52 tests in 4 files pass | Pass | - |
| TS-OPS | ADD-03 | Unit / component | ops: build and vitest | All pass | build ok; 19 tests in 3 files pass | Pass | - |
| TS-CI-MAIN | NFR06 | CI | GitHub Actions CI on main 2a11bcf (run 50993890382) | All jobs green | backend, frontend, staff, ops, security: success | Pass | - |
| TC-DST-01 | FR01 | API / Integration | Destination list returns the five seeded destinations | Destination list returns the five seeded destinations | As expected | Pass | - |
| TC-DST-02 | FR01 | API / Integration | Destination profile has guide items, advisories, contacts, seasonality | Destination profile has guide items, advisories, contacts, seasonality | As expected | Pass | - |
| TC-DST-03 | FR02 | API / Integration | Profile carries Bangla and English text | Profile carries Bangla and English text | As expected | Pass | - |
| TC-DST-04 | FR01 | API / Integration | Guide covers attractions, accommodation, food, transport | Guide covers attractions, accommodation, food, transport | As expected | Pass | - |
| TC-DST-05 | FR15 | API / Integration | Every advisory has source, verified date, effective and valid-until dates and a state | Every advisory has source, verified date, effective and valid-until dates and a state | As expected | Pass | - |
| TC-DST-06 | NFR-PERF | API / Integration | Public profile is cacheable (ETag, 304 on revalidation) | Public profile is cacheable (ETag, 304 on revalidation) | As expected | Pass | - |
| TC-DST-07 | FR01 | API / Integration | Unknown destination answers 404 with the standard error body | Unknown destination answers 404 with the standard error body | As expected | Pass | - |
| TC-LNG-01 | FR02 | API | Error messages follow Accept-Language (Bangla default, English on request) | Error messages follow Accept-Language (Bangla default, English on request) | As expected | Pass | - |
| TC-PRF-01 | NFR-PERF | Performance | Catalogue API answers well under 2 s locally (20 sequential calls) | Catalogue API answers well under 2 s locally (20 sequential calls) | As expected | Pass | - |
| TC-AUT-01 | FR03 | Authentication (live Supabase Auth) | Registration accepted (202) | Registration accepted (202) | As expected | Pass | - |
| TC-AUT-02 | FR03 | Authentication (live Supabase Auth) | Re-registering an existing address answers the same (no account enumeration) | Re-registering an existing address answers the same (no account enumeration) | As expected | Pass | - |
| TC-AUT-03 | FR03 | Authentication (live Supabase Auth) | Login before email verification is refused (EMAIL_NOT_VERIFIED) | Login before email verification is refused (EMAIL_NOT_VERIFIED) | As expected | Pass | - |
| TC-AUT-04 | FR03 | Authentication (live Supabase Auth) | Email verification link from the real email verifies the account | Email verification link from the real email verifies the account | As expected | Pass | - |
| TC-AUT-05 | FR03 | Authentication (live Supabase Auth) | Wrong password refused with INVALID_CREDENTIALS | Wrong password refused with INVALID_CREDENTIALS | As expected | Pass | - |
| TC-AUT-06 | FR03 | Authentication (live Supabase Auth) | Login after verification creates a session | Login after verification creates a session | As expected | Pass | - |
| TC-SEC-01 | NFR-SEC | Security | Session cookies are HttpOnly, Secure and SameSite | Session cookies are HttpOnly, Secure and SameSite | As expected | Pass | - |
| TC-AUT-07 | FR03 | Authentication (live Supabase Auth) | Session endpoint returns the signed-in member | Session endpoint returns the signed-in member | As expected | Pass | - |
| TC-SEC-02 | NFR-SEC | Security | A state-changing call without the CSRF token is refused | A state-changing call without the CSRF token is refused | As expected | Pass | - |
| TC-AUT-08 | FR03 | Authentication (live Supabase Auth) | Password reset request accepted | Password reset request accepted | As expected | Pass | - |
| TC-AUT-09 | FR03 | Authentication (live Supabase Auth) | Password reset with the emailed token sets a new password | Password reset with the emailed token sets a new password | As expected | Pass | - |
| TC-REV-01 | FR04 | API / Integration | Guest submits a structured review (seven category ratings, travel context) without an account | Guest submits a structured review (seven category ratings, travel context) without an account | As expected | Pass | - |
| TC-REV-02 | FR04 | API / Integration | A new review starts PENDING (moderated before publication) | A new review starts PENDING (moderated before publication) | As expected | Pass | - |
| TC-REV-03 | FR13 | API / Integration | Identical retry with the same Idempotency-Key returns the same review (no duplicate) | Identical retry with the same Idempotency-Key returns the same review (no duplicate) | As expected | Pass | - |
| TC-REV-04 | FR13 | API / Integration | Retry with a new key but the same client draft id still maps to one review | Retry with a new key but the same client draft id still maps to one review | As expected | Pass | - |
| TC-REV-05 | FR04 | API / Integration | Invalid review (blank title, visit in 1900) refused with field errors | Invalid review (blank title, visit in 1900) refused with field errors | As expected | Pass | - |
| TC-REV-06 | FR04 | API / Integration | Guest checks status with the receipt | Guest checks status with the receipt | As expected | Pass | - |
| TC-REV-07 | NFR-SEC | API / Integration | A wrong receipt secret is refused | A wrong receipt secret is refused | As expected | Pass | - |
| TC-REV-08 | FR04 | API / Integration | Guest withdraws a pending review with the receipt | Guest withdraws a pending review with the receipt | As expected | Pass | - |
| TC-REV-09 | FR04 | API / Integration | Signed-in member submits a review | Signed-in member submits a review | As expected | Pass | - |
| TC-REV-10 | FR04 | API / Integration | Member edits the review while it is pending | Member edits the review while it is pending | As expected | Pass | - |
| TC-REV-11 | FR04 | API / Integration | 'My reviews' lists the member's review | 'My reviews' lists the member's review | As expected | Pass | - |
| TC-SEC-03 | NFR-SEC | Security | Another member cannot edit someone else's review | Another member cannot edit someone else's review | As expected | Pass | - |
| TC-ADM-01 | FR16 | Authorization | A superadmin is created with the bootstrap/grant command | A superadmin is created with the bootstrap/grant command | As expected | Pass | - |
| TC-ADM-02 | NFR-SEC | Authorization | Staff routes need TOTP (MFA_REQUIRED before enrolment) | Staff routes need TOTP (MFA_REQUIRED before enrolment) | As expected | Pass | - |
| TC-ADM-03 | NFR-SEC | Authorization | A plain member gets 404 for staff routes | A plain member gets 404 for staff routes | As expected | Pass | - |
| TC-MOD-01 | FR05 | API / Integration | Pending guest review appears in the moderation queue | Pending guest review appears in the moderation queue | As expected | Pass | - |
| TC-MOD-02 | FR05 | API / Integration | Stale version is refused with 409 (concurrency control) | Stale version is refused with 409 (concurrency control) | As expected | Pass | - |
| TC-MOD-03 | FR05 | API / Integration | Moderator publishes with a recorded reason | Moderator publishes with a recorded reason | As expected | Pass | - |
| TC-MOD-04 | FR04 | API / Integration | Published review appears in the public feed | Published review appears in the public feed | As expected | Pass | - |
| TC-RAT-01 | FR07 | Database / Integration | Guest Feedback count updates after publication; Community Rating stays separate | Guest Feedback count updates after publication; Community Rating stays separate | As expected | Pass | - |
| TC-RPT-01 | FR06 | API / Integration | A member reports a published review | A member reports a published review | As expected | Pass | - |
| TC-RPT-02 | FR06 | API / Integration | A duplicate open report is refused (409) | A duplicate open report is refused (409) | As expected | Pass | - |
| TC-RPT-03 | FR06 | API / Integration | A guest (no account) can report a published review | A guest (no account) can report a published review | As expected | Pass | - |
| TC-RPT-04 | FR06 | API / Integration | The report reaches the moderator queue | The report reaches the moderator queue | As expected | Pass | - |
| TC-MOD-05 | FR05 | API / Integration | Moderator hides the reported review | Moderator hides the reported review | As expected | Pass | - |
| TC-RAT-02 | FR07 | Database / Integration | A hidden review leaves the public feed | A hidden review leaves the public feed | As expected | Pass | - |
| TC-RPT-05 | FR06 | API / Integration | The report is resolved as actioned | The report is resolved as actioned | As expected | Pass | - |
| TC-ADM-04 | FR16 | Authorization | Audit log records claim, publish, hide and report actions with actor | Audit log records claim, publish, hide and report actions with actor | As expected | Pass | - |
| TC-MOD-06 | FR05 | API / Integration | Moderator rejects a review with a reason | Moderator rejects a review with a reason | As expected | Pass | - |
| TC-APL-00 | ROLE-APPEAL | API / Integration | The rejection is listed as appealable for the author | The rejection is listed as appealable for the author | As expected | Pass | - |
| TC-APL-01 | ROLE-APPEAL | API / Integration | Author appeals the rejection | Author appeals the rejection | As expected | Pass | - |
| TC-ADM-05 | FR16 | Authorization | Staff creates a dated advisory through the API (audited) | Staff creates a dated advisory through the API (audited) | As expected | Pass | - |
| TC-ADM-06 | FR16 | Authorization | New advisory appears on the public destination profile | New advisory appears on the public destination profile | As expected | Pass | - |
| TC-PLN-01 | FR08 | API | Estimate is itemised in BDT with low/expected/high per line | Estimate is itemised in BDT with low/expected/high per line | As expected | Pass | - |
| TC-PLN-02 | FR08 | API | Result separates shared and per-person costs and gives a per-person total | Result separates shared and per-person costs and gives a per-person total | As expected | Pass | - |
| TC-PLN-03 | FR08 | API | Each line carries a source with a verified date and a confidence | Each line carries a source with a verified date and a confidence | As expected | Pass | - |
| TC-PLN-04 | FR09 | API | Several pricing units are applied (per meal, per group, per night/room, per person ...) | Several pricing units are applied (per meal, per group, per night/room, per person ...) | As expected | Pass | - |
| TC-PLN-05 | FR08 | API | Changing party size changes the estimate | Changing party size changes the estimate | As expected | Pass | - |
| TC-PLN-06 | FR08 | API | Invalid planner input refused with field errors | Invalid planner input refused with field errors | As expected | Pass | - |
| TC-BRF-01 | FR11 | API / Authorization | Member saves a trip brief (estimate, notes, contacts) | Member saves a trip brief (estimate, notes, contacts) | As expected | Pass | - |
| TC-BRF-02 | FR11 | API / Authorization | Brief list contains the saved brief | Brief list contains the saved brief | As expected | Pass | - |
| TC-BRF-03 | FR11 | API / Authorization | Brief can be copied | Brief can be copied | As expected | Pass | - |
| TC-BRF-04 | FR11 | API / Authorization | Brief can be deleted | Brief can be deleted | As expected | Pass | - |
| TC-SEC-04 | NFR-PRIV | Security | Another member cannot read the brief | Another member cannot read the brief | As expected | Pass | - |
| TC-BRF-05 | FR11 | API / Authorization | A guest cannot save a server-side trip brief (role table: Member only) | A guest cannot save a server-side trip brief (role table: Member only) | As expected | Pass | - |
| TC-PCK-01 | FR10 | API / Integration | Pack manifest gives version, sha256 and expiry; pack download matches the hash | Pack manifest gives version, sha256 and expiry; pack download matches the hash | As expected | Pass | - |
| TC-PCK-02 | FR10 | API / Integration | Pack holds guidance, contacts, coordinates and advisories, and no personal data | Pack holds guidance, contacts, coordinates and advisories, and no personal data | As expected | Pass | - |
| TC-PCK-03 | FR10 | API / Integration | Pack carries cost data for the destination (proposal: 'and costs') | Pack carries cost data for the destination (proposal: 'and costs') | ['advisories', 'advisories_verified_on', 'advisory_states', 'contacts', 'content_version', 'destination', 'destination_id', 'expires_at', 'generated_at', 'generated_on', 'guide_items', 'languages', 'max_age_seconds', 'pack_version', 'reviews', 'schema_version', 'stale_after_days'] | Fail | DEF-07 (#181) |
| TC-PCK-04 | FR14 | API / Integration | Freshness endpoint reports current pack version | Freshness endpoint reports current pack version | As expected | Pass | - |
| TC-NTF-01 | ROLE-NOTIFY | API | Member notification list loads | Member notification list loads | As expected | Pass | - |
| TC-NTF-02 | ROLE-REPORTS | API | Member sees a list of their own reports | Member sees a list of their own reports | As expected | Pass | - |
| TC-SEC-05 | NFR-SEC | Security | Guests get no notification list (401) | Guests get no notification list (401) | As expected | Pass | - |
| TC-TRM-01 | XFR-03 | API / Integration | Verified Member creates a tour draft with capacity, deadline and policy | Verified Member creates a tour draft with capacity, deadline and policy | As expected | Pass | - |
| TC-TRM-02 | XFR-03 | API / Integration | Organiser publishes the tour | Organiser publishes the tour | As expected | Pass | - |
| TC-TRM-03 | XFR-03 | API / Integration | Another Verified Member sends a join request | Another Verified Member sends a join request | As expected | Pass | - |
| TC-TRM-04 | XFR-03 | API / Integration | A guest cannot open tour details (Verified Members only) | A guest cannot open tour details (Verified Members only) | As expected | Pass | - |
| TC-COM-01 | XFR-02 | API / Integration | Verified Member creates a private community | Verified Member creates a private community | As expected | Pass | - |
| TC-LED-01 | ADD-SPLIT | API / Integration | Member creates a cost-splitter ledger | Member creates a cost-splitter ledger | As expected | Pass | - |
| TC-DEL-01 | ROLE-DELETE | API | Member can see the account deletion status | Member can see the account deletion status | As expected | Pass | - |
| TC-OPS-01 | ADD-OPS | Security | Ops dashboard API refuses calls without the secret key | Ops dashboard API refuses calls without the secret key | As expected | Pass | - |
| TC-SEC-07 | NFR-SEC | Security | CORS refuses an unknown origin | CORS refuses an unknown origin | As expected | Pass | - |
| TC-SEC-06 | NFR-SEC | Security | Guest submissions from one network are rate limited (429 within 8 rapid posts) | Guest submissions from one network are rate limited (429 within 8 rapid posts) | As expected | Pass | - |
| TC-UI-01 | FR02, O1 | End-to-end (browser) | Switch to English on /destinations, reload | English kept after reload | lang=en after reload; heading 'Destinations & Guides' | Pass | - |
| TC-UI-02 | FR10, FR17, O4 | End-to-end (browser) | Save Cox's Bazar pack on /offline-packs | Pack saved with snapshot date, validity, size; storage notice shown | 'Ready', valid until 29 Dec, 16 KB; persistence notice shown; service worker active | Pass | - |
| TC-UI-03 | FR10, FR15, O4 | End-to-end (browser, offline) | Go offline, reload the destination page | Saved copy opens with snapshot and advisory dates | Offline banner; 'You are reading the offline copy made on 22 Dec 2026'; content shown | Pass | - |
| TC-UI-04 | FR04, ADD-02 | End-to-end (browser) | Guest entry, fill write-review form (7 category ratings, month, type, tier, language, title, note, consent) | Form accepts input | All fields filled | Pass | - |
| TC-UI-05 | FR04, RL01 | End-to-end (browser) | Submit the guest review | Receipt and review ID shown once, waiting for moderation | 'Review submitted - Waiting for moderation' with review ID and receipt | Pass | - |
| TC-UI-06 | FR12 | End-to-end (browser, offline) | Offline: type a title on /reviews/write, reload | Draft restored | Title 'Offline audit draft title' restored after reload | Pass | - |
| TC-UI-07 | FR08, FR09, O3 | End-to-end (browser) | Planner: Cox's Bazar, 4 travellers, standard, calculate | Itemised BDT estimate, range, per person, shared vs individual, sources, confidence | Total ৳22,400 (৳14,720-৳30,400), per person ৳5,600, shared ৳800, confidence Medium 66%, sources with dates | Pass | - |
| TC-UI-08 | FR01, FR07 | End-to-end (browser) | Open Cox's Bazar in Bangla | Bilingual profile; Community Rating and Guest Feedback separate | Bangla page with separate rating legends, tabs for advisories, contacts, reviews, map | Pass | - |
| TC-UI-09 | NFR05, NFR07 | Responsive | Planner at 360x740 | No horizontal overflow; usable form | No overflow | Pass | - |
| TC-UI-10 | XFR-03, NFR07 | Responsive | Tours page signed in at 360x740 | No overflow, no console errors | No overflow, no errors | Pass | - |
| TC-UI-11 | O1, NFR05, NFR07 | Regression crawl | 19 public routes at 1366 px and 360 px: lang, overflow, console errors, axe | No overflow; no errors except expected; axe clean | No overflow; lang=bn everywhere; /tours logs an expected 401 for guests; map tiles blocked by this environment's network; axe: 2 contrast findings | Fail | DEF-03 (#177) |
| TC-UI-12 | RL02, XFR-02, XFR-03, ADD-01 | Regression crawl | 16 signed-in routes (Verified Member) at 1366 px and 360 px | No overflow, console errors or axe findings | None found | Pass | - |
| TC-A11Y-01 | NFR05 | Accessibility | axe-core WCAG 2 AA on /guest and /verify, both languages | No violations | color-contrast 4.13:1 (guest tag) and 4.48:1 (Sign in link) | Fail | DEF-03 (#177) |
| TC-PROD-01 | O3, FR08 | Production smoke (read-only) | GET planner options for Cox's Bazar on production | is_demo false; researched catalogue | is_demo true; demo catalogue with demo-only 'parasailing' | Fail | DEF-01 (#175) |
| TC-PROD-02 | O2, FR15 | Production smoke (read-only) | GET all 5 destinations on production, compare advisories with the seed | Same advisories as the seed; current ones CURRENT | Two December advisories missing; all 5 STALE | Fail | DEF-02 (#176) |
| TC-PROD-03 | NFR01 | Performance (read-only) | 20 sequential GETs each: destinations list, profile, review parameters | p95 < 2 s | p95 0.41 s, 0.39 s, 0.34 s (single client, not a load test) | Pass | - |
| TC-PROD-04 | NFR02 | Security (read-only) | Response headers on a public production route | HSTS, CSP, nosniff, frame DENY, no-referrer | All present; Cache-Control public, max-age=60 with ETag | Pass | - |
| TC-SMOKE-01 | H07 | End-to-end script | backend/scripts/e2e_smoke.py on the local stack | All steps pass | 15 steps pass, then guest review VALIDATION_FAILED (old payload) | Fail | DEF-06 (#180) |
| TC-DOC-01 | NFR06 | Documentation check | Resolve every relative link in README.md | All exist | 7 links missing | Fail | DEF-04 (#178) |
| TC-DOC-02 | NFR06, F04 | Documentation check | Compare Docs/Implemented.md rows and the test register with live results | No contradictions | 5 contradicting rows; register counts from 20 Dec | Fail | DEF-05 (#179) |
| TC-NR-01 | O4 | Not run | Real-device airplane mode, 10 of 10 pack opens | - | - | Blocked | - |
| TC-NR-02 | NFR01, NFR04 | Not run | 50-virtual-user load test, p95 < 2 s | - | - | Blocked | - |
| TC-NR-03 | NFR03 | Not run | Backup and restore rehearsal | - | - | Blocked | - |
| TC-NR-04 | NFR05 | Not run | Usability with >= 8 consenting users | - | - | Not Run | - |
| TC-NR-05 | NFR07 | Not run | Firefox, Safari and Chrome-on-Android runs | - | - | Blocked | - |
| TC-NR-06 | XFR-01 | Not run | Photo and video upload, quarantine, EXIF removal, moderation | - | - | Blocked | - |
| TC-NR-07 | CF10, RL07 | Not run | Verified Member application with ID photo, selfie and SMS code; moderator decision | - | - | Blocked | - |
| TC-NR-08 | XFR-04, XFR-05 | Not run | Vendor reservation and sandbox payment flows | - | - | Not Run | - |
| TC-NR-09 | RL03 | Not run | Account deletion against a real Supabase project | - | - | Not Run | - |
| TC-NR-10 | FR05, FR16, RL07-RL10 | Not run | Staff dashboard driven in a browser with TOTP | - | - | Not Run | - |
| TC-NR-11 | FR12 | Not run | Draft survives session expiry | - | - | Not Run | - |
| TC-NR-12 | Production UI | Not run | Production front end (abhijatri.vercel.app) | - | - | Blocked | - |


## 5. Failed scenarios

| Test | Scenario | Actual | Defect | Issue |
|---|---|---|---|---|
| TC-PCK-03 | Pack carries cost data for the destination (proposal: 'and costs') | ['advisories', 'advisories_verified_on', 'advisory_states', 'contacts', 'content_version', 'destination', 'destination_id', 'expires_at', 'generated_at', 'generated_on', 'guide_items', 'languages', 'max_age_seconds', 'pack_version', 'reviews', 'schema_version', 'stale_after_days'] | DEF-07 | [#181](https://github.com/shahriar6130/Abhijatri/issues/181) |
| TC-UI-11 | 19 public routes at 1366 px and 360 px: lang, overflow, console errors, axe | No overflow; lang=bn everywhere; /tours logs an expected 401 for guests; map tiles blocked by this environment's network; axe: 2 contrast findings | DEF-03 | [#177](https://github.com/shahriar6130/Abhijatri/issues/177) |
| TC-A11Y-01 | axe-core WCAG 2 AA on /guest and /verify, both languages | color-contrast 4.13:1 (guest tag) and 4.48:1 (Sign in link) | DEF-03 | [#177](https://github.com/shahriar6130/Abhijatri/issues/177) |
| TC-PROD-01 | GET planner options for Cox's Bazar on production | is_demo true; demo catalogue with demo-only 'parasailing' | DEF-01 | [#175](https://github.com/shahriar6130/Abhijatri/issues/175) |
| TC-PROD-02 | GET all 5 destinations on production, compare advisories with the seed | Two December advisories missing; all 5 STALE | DEF-02 | [#176](https://github.com/shahriar6130/Abhijatri/issues/176) |
| TC-SMOKE-01 | backend/scripts/e2e_smoke.py on the local stack | 15 steps pass, then guest review VALIDATION_FAILED (old payload) | DEF-06 | [#180](https://github.com/shahriar6130/Abhijatri/issues/180) |
| TC-DOC-01 | Resolve every relative link in README.md | 7 links missing | DEF-04 | [#178](https://github.com/shahriar6130/Abhijatri/issues/178) |
| TC-DOC-02 | Compare Docs/Implemented.md rows and the test register with live results | 5 contradicting rows; register counts from 20 Dec | DEF-05 | [#179](https://github.com/shahriar6130/Abhijatri/issues/179) |


## 6. Untested requirements

Requirements with no runtime verification of their acceptance criteria in this audit (overall status Done but Untested, or Blocked tests only):

| Requirement | Title | Why untested | Gap |
|---|---|---|---|
| O1 | Deliver a bilingual PWA | TC-UI-01 English persists after reload; TC-LNG-01; html lang=bn on all 35 crawled pages; manifest.webmanifest + service worker active in Chromium (TC-UI-02). Installation prompt on a real phone not tested. | GAP-10 |
| O4 | Provide dependable offline access | Emulated offline in Chromium: saved Cox's Bazar pack opens offline (TC-UI-02, TC-UI-03). The 10-of-10 real-device airplane-mode test has not been run (H03 phone tests 'written, not yet run', Docs/Implemented.md). | GAP-10 |
| FR11 | Saved trip brief | TC-BRF-01..05 pass (create, list, copy, delete, privacy, guest refused). Device copies: frontend/src/offline/briefStore.ts with tests. Saved-trip screens not driven in a browser. Stored on the server, not only locally (Decisions 2026-12-02) - see NFR08. | GAP-19 |
| FR12 | Offline review draft | TC-UI-06: offline draft title restored after an offline reload. Survival across session expiry not tested at runtime (frontend draftStore tests only). | - |
| FR14 | Pack update | TC-PCK-04 freshness API passes; atomic replacement covered by frontend/src/offline/packs.test.ts and packFormat.test.ts (unit). Interrupted update not exercised in a browser. | GAP-10 |
| FR17 | Storage control | Offline Packs page shows 'browser has not agreed to keep saved data' and space used (TC-UI-02 screenshot); Delete button present; deletion and refused-persistence paths not exercised. | GAP-10 |
| RL03 | Request account deletion | TC-DEL-01 (status read); tests/test_account_deletion.py passes (16). Deletion against a real Supabase project not tested (Docs/Implemented.md). | GAP-21 |
| RL07 | Decide Verified Member applications | tests/test_verification_application.py and test_cases.py pass; live run blocked by missing object storage locally. | GAP-07 |
| RL08 | Enforcement cases, audit search, queue monitoring | TC-ADM-04 audit search live; enforcement covered by tests/test_cases.py and test_restrictions.py; screens exist (staff/src/screens). | - |
| RL09 | Grant and revoke Moderator and Superadmin roles | TC-ADM-01 (bootstrap); role grant, MFA for new moderator and last-superadmin guard ran live in scripts/e2e_smoke.py before (Docs/Testing); tests/test_admin.py passes. | - |
| RL10 | Manage notification delivery (templates, rules, suppressions) | tests/test_notifications.py passes on PostgreSQL; screen exists; not driven in a browser. | - |
| NFR01 | Performance | npm run check:performance: guide visible 2.44 s (simulated). Production API single-client p95 0.41 s over 20 calls (TC-PROD-03). No 50-user load test and no real low-end Android measurement. | GAP-11, GAP-26 |
| NFR04 | Scalability | Stateless FastAPI, cursor pagination and indexes in place (#152 fixed queue paging). 50-VU test not run. | GAP-11 |
| NFR07 | Portability | Only Chromium tested in this audit (desktop 1366 px and 360 px phone viewport, no overflow). Firefox, Safari and a real Android device not tested. | GAP-25 |
| XFR-01 | Moderated image and video media | tests/test_media.py and test_chat_media_polls.py pass on PostgreSQL with a storage fake; live upload blocked locally (no Supabase Storage). MD04 QA is due 23-27 Dec. | GAP-22 |
| XFR-02 | Private verified communities and membership | TC-COM-01 live create; tests/test_community_*.py pass; pages render signed in (TC-UI-12). Earlier audit defects #132-#137 are closed. CM04 QA is due 26-29 Dec. | GAP-23 |
| XFR-03 | Tourmate groups and join-request management (Find Tourmates) | TC-TRM-01..04 live (create, publish, join request, guest refused); tests/test_tours.py, test_tourmate_*.py pass; #146-#159 fixed 21-22 Dec. TM04 QA is due 31 Dec-2 Jan. | GAP-24 |
| ADD-01 | Cost Splitter ledgers | TC-LED-01 live create; tests/test_ledger_*.py pass; earlier defects #119-#123 closed. | - |
| ADD-02 | Guest identity and visit counting | Guest entry UI driven (TC-UI-04 path); POST /guest-visits seen from the build; tests/test_guest_visits.py passes; nightly roll-up workflow green on main. | - |
| ADD-03 | System Monitoring Dashboard | TC-OPS-01 (refused without key); ops build and 19 tests pass; CI checks the public build has no ops code. | - |


## 7. Missing test coverage

| Area | What is missing | Gap |
|---|---|---|
| Requirement traceability | No master test plan; the test register maps tests to files, not to requirement IDs (Gantt F04) | GAP-09 |
| Offline on real devices | 10 of 10 airplane-mode pack opens, storage refusal, interrupted pack update | GAP-10 |
| Load | 50 virtual users, p95 under 2 s | GAP-11 |
| Recovery | Backup and one restore rehearsal | GAP-12 |
| Usability and WCAG | Pilot with at least eight users; manual WCAG evaluation | GAP-13 |
| Estimator accuracy | Held-out trips; calculation, stale-data and confidence tests (E11, E12) | GAP-16 |
| Account deletion | Against a real Supabase project | GAP-21 |
| Media | Upload, quarantine, EXIF removal with real storage | GAP-22 |
| Community and Tourmates | Formal CM04 and TM04 passes | GAP-23, GAP-24 |
| Cross-browser | Firefox, Safari, Chrome on Android | GAP-25 |
| Network | Fast 3G 5-second target on a low-end Android | GAP-26 |
| Smoke script | e2e_smoke.py out of date | GAP-29 |
| Production data | No automated release check that production catalogue and advisories match the seed | GAP-01, GAP-02 |
| Vendors and payments | No tests because no code (XFR-04, XFR-05) | GAP-06, GAP-31 |


## 8. Reproduction steps for defects

### DEF-01: Live cost planner uses the demo price list ([#175](https://github.com/shahriar6130/Abhijatri/issues/175))

1. `curl https://abhijatri-backend.up.railway.app/api/v1/planner/destinations/a3933bfe-c594-5826-ac28-f889ab588737/options`
2. Read `is_demo` and `catalogue_version`, and compare the items with `backend/scripts/planner_seed/coxs-bazar.json`.

**Expected:** `is_demo: false`; items and prices match the researched seed files (E02 to E05); no demo-only items.
**Actual:** `is_demo: true`; demo prices and the demo-only `parasailing` item.

Evidence: see `Evidence/DEF-01-*`.

### DEF-02: Live site lacks the December safety advisories; all advisories stale ([#176](https://github.com/shahriar6130/Abhijatri/issues/176))

1. `curl https://abhijatri-backend.up.railway.app/api/v1/destinations/ea432771-6cdb-542b-88f7-48815c949a43` (Sajek Valley)
2. Read `advisories`: only "Escorted convoys from Baghaihat", state `STALE`.
3. Run `scripts/seed_destinations.py` on a fresh local database from `main` and request the same URL: two advisories, including "Sajek is closed to tourists" (`CURRENT`).

**Expected:** production advisories match `backend/scripts/destination_seed_content.py` (last changed 17 Dec 2026, commit 6e64986).
**Actual:** production lacks the two December advisories; all five are STALE.

Evidence: see `Evidence/DEF-02-*`.

### DEF-03: Guest tag and Sign in link below 4.5:1 contrast ([#177](https://github.com/shahriar6130/Abhijatri/issues/177))

1. Open `/guest` and continue as a guest (the tag is shown), or open `/verify` while signed out.
2. Run axe-core (WCAG 2 AA rules) or check the colours with a contrast checker.

**Expected:** at least 4.5:1. **Actual:** 4.13:1 and 4.48:1.

Evidence: see `Evidence/DEF-03-*`.

### DEF-04: README links point at moved files ([#178](https://github.com/shahriar6130/Abhijatri/issues/178))

Open `README.md` on GitHub and follow the links in "Current implementation" and "Architecture and delivery".

**Expected:** every relative link opens a file. **Actual:** 7 links are broken.

Evidence: see `Evidence/DEF-04-*`.

### DEF-05: Implemented.md and the test register contradict the code ([#179](https://github.com/shahriar6130/Abhijatri/issues/179))

`Docs/Implemented.md` is the evidence source for the test-entry gate G1 (3 Jan), but several of its rows contradict the code and the audit's live runs:

| Row (line) | Says | Audit found |
|---|---|---|
| Production authentication, staff MFA, CSRF (21) | Not implemented | Implemented; live checks TC-SEC-01, TC-SEC-02, TC-ADM-02 pass |
| `Idempotency-Key` replay, appeals, reports, CSRF, authentication (29) | Not implemented | Implemented; TC-REV-03, TC-APL-01, TC-RPT-01 pass |
| Cost Splitter frontend (46) | uncommitted | On `main`; `/ledgers` pages load |
| Turnstile widget, member review path, review filters, offline drafts, PWA shell, staff build (112) | Not implemented | Member review path, offline drafts, PWA shell and staff build exist |
| Render deployment blueprint (16), CI (15) | Defined, not yet applied | CI runs on every PR; production runs on Railway |

The generated test register `Docs/Testing/Test-Cases.md` was last updated 20 Dec (backend 895 cases, member app 436, staff 46). The audit ran backend 706 + 856 PostgreSQL tests, member app 590 and staff 52, because the recorder only runs on developers' machines, not on CI.

Evidence: see `Evidence/DEF-05-*`.

### DEF-06: e2e_smoke.py stops at the guest review step ([#180](https://github.com/shahriar6130/Abhijatri/issues/180))

1. Start the local stack (API on :8000, Supabase Auth, Mailpit) as the script's docstring says.
2. `uv run python scripts/e2e_smoke.py`

**Expected:** all steps PASS. **Actual:** 15 steps pass, then `FAIL a guest review is accepted (no account needed)` with `VALIDATION_FAILED`: `category_ratings` REQUIRED, `consent_version` INVALID_VALUE.

Evidence: see `Evidence/DEF-06-*`.

### DEF-07: Offline pack has no costs; a guest's estimate is lost offline ([#181](https://github.com/shahriar6130/Abhijatri/issues/181))

1. `GET /api/v1/destinations/{id}/pack/manifest`, then download `pack_url`.
2. List the pack's top-level keys.

**Expected:** a cost section (price lines or the generated estimate) in the pack, or an estimate stored with it on the device.
**Actual:** keys are `advisories, advisories_verified_on, advisory_states, contacts, content_version, destination, destination_id, expires_at, generated_at, generated_on, guide_items, languages, max_age_seconds, pack_version, reviews, schema_version, stale_after_days`; no costs. Live check TC-PCK-03 fails.

Evidence: see `Evidence/DEF-07-*`.

## 9. Evidence references

| File | What it shows |
|---|---|
| Evidence/DEF-01-production-planner-demo-prices.txt | Production planner JSON with is_demo true |
| Evidence/DEF-02-production-advisories-out-of-date.txt | Production advisories compared with the seed |
| Evidence/DEF-03-contrast-axe-output.txt and screenshots/DEF-03-*.png | axe-core contrast findings with screenshots |
| Evidence/DEF-04-readme-broken-links.txt | The 7 README links that do not resolve |
| Evidence/DEF-05-implemented-status-contradictions.txt | Implemented.md and register rows that contradict the code |
| Evidence/DEF-06-e2e-smoke-script-fails.txt | e2e_smoke.py run log |
| Evidence/DEF-07-offline-pack-has-no-costs.txt | Pack keys from the live API |
| Evidence/screenshots/TC-UI-01..10 | Browser journeys |
| Evidence/test-runs/automated-suites-summary.txt | Automated suite output |
| Evidence/test-runs/e2e-api-results.json, e2e-api-run.log, audit_e2e.py | Live API harness, results and log |
| Evidence/test-runs/ui-crawl-public.json, ui-crawl-member.json and scripts | Regression crawl results |


## 10. Known testing limitations

- Blocked tests (TC-NR-01, 02, 03, 05, 06, 07, 12) need a real phone, a staging environment, a storage bucket, an SMS gateway or the production frontend host, none of which the audit environment had.
- Not Run tests (TC-NR-04, 08, 09, 10, 11) need human participants, features that do not exist, a real Supabase project, a TOTP-enabled browser session, or session-expiry timing that was not practical.
- Only Chromium was used. Safari and Firefox results are unknown.
- Production was not written to; no production defect was reproduced by a write.
- The first PostgreSQL integration run reported 29 passed and 828 skipped straight after the migration cycle; the immediate re-run gave 856 passed and 1 skipped, matching CI. The first result is recorded, not hidden.

## 11. Recommended regression test plan

| When | Run | Owner |
|---|---|---|
| Every PR (CI, already in place) | ruff, mypy, unit, migrations, integration, frontend, staff, ops, pip-audit, npm audit, gitleaks | CI; Muhtasim and Abdullah keep green |
| Every deployment | Production smoke: health; planner `is_demo` false for all 5 destinations; advisories match the seed and are not STALE; security headers | Muhtasim, verified by Irfan |
| Weekly until G1 | audit_e2e.py live harness on staging; e2e_smoke.py once fixed; route crawl with axe at 1366 and 360 px | Irfan |
| Before G1 (3 Jan) | Real-device offline (10 of 10), Fast 3G, Firefox and Safari, 50-user load, backup restore, staff app with TOTP, account deletion and media on staging | Irfan, with Abdullah and Muhtasim |
| Before M3 (11 Jan) | Usability pilot (>= 8 users), estimator accuracy on held-out trips, CM04 and TM04 formal passes | Irfan, Shahriar sign-off |


Each regression run should record results against requirement IDs in the RTM so the Master RTM statuses can move from Done but Untested to Done & Verified.
