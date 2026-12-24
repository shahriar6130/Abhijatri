# Cost Splitter Audit Report

**Date:** 22 December 2026. **Scope:** the Cost Splitter (খরচ ভাগাভাগি) as deployed at https://abhijatri.vercel.app and as coded on `main` at commit `15fb70f` (PR #182). **Branch:** `issues/cost-splitter`. **Status:** findings for team review. No product code was changed.

Companion documents: [Competitive Analysis](COST_SPLITTER_COMPETITIVE_ANALYSIS.md), [V2 Specification](COST_SPLITTER_V2_SPECIFICATION.md) and [Test Matrix](COST_SPLITTER_TEST_MATRIX.xlsx). The design that the current code implements is [`Docs/Features/Cost-Splitter-System-Design.md`](https://github.com/shahriar6130/Abhijatri/blob/main/Docs/Features/Cost-Splitter-System-Design.md) (Revision 2). This report does not repeat that design. It records how the built feature behaves.

---

## 1. Summary

The Cost Splitter is a working, well-guarded feature. Every split, balance and settlement calculation tested on the live site gave the right answer to the paisa. That covers 10 split scenarios, 7 bad amounts, 2 repayments, 2 overpay refusals, an edit, a delete and duplicate retries. The suggested repayments were minimal. Server checks refused every forbidden action that was tried: outsiders, cross-ledger ids, confirming your own payment, recording other people's payments, renaming without rights, and phone numbers in payment notes. All 151 backend tests and 77 frontend tests pass on PostgreSQL.

Five defects were confirmed and filed. None is P0 or P1, and none corrupts a balance.

| Issue | Defect | Severity | Priority | Owner |
| --- | --- | --- | --- | --- |
| [#183](https://github.com/shahriar6130/Abhijatri/issues/183) | A budget typed while creating a ledger is silently lost when the server refuses it | Medium | P2 | Abdullah |
| [#184](https://github.com/shahriar6130/Abhijatri/issues/184) | Two participants can have the same name, so balances and payments become ambiguous | Medium | P2 | Muhtasim |
| [#185](https://github.com/shahriar6130/Abhijatri/issues/185) | `receipt_object` is accepted unchecked and sets `has_receipt: true` | Low | P3 | Muhtasim |
| [#186](https://github.com/shahriar6130/Abhijatri/issues/186) | Some People, Budget and New-ledger controls have no accessible name | Low | P3 | Abdullah |
| [#187](https://github.com/shahriar6130/Abhijatri/issues/187) | "Open ledgers: 0 of 20" is shown under an open tour ledger | Low | P3 | Abdullah |

The biggest gap is in the testing, not the code. Two journeys have never been run on the live stack:

- **Two real accounts:** a receiver confirming or rejecting a payment, and a person joining by invitation. Only one real account was available, so these are **Blocked**. The automated tests cover them.
- **Offline use on a real phone:** this is **Not Run**. The unit tests for the offline queue pass.

Two built-but-unfinished features were also found:

- **Foreign currency:** the API accepts it, but the expense form has no field for it.
- **Receipts:** not built.

### Results at a glance

| Status | Count |
| --- | --- |
| Pass | 75 |
| Fail (5 defects; some tests share an issue) | 7 |
| Blocked | 2 |
| Not Run | 6 |
| Not Implemented | 2 |
| **Total test cases** | **92** |

## 2. Method

The test cases came from the task brief (sections A to F) and the design's own requirement ids. Three levels were run.

| Level | What | Where | Evidence |
| --- | --- | --- | --- |
| L1 Real browser | End-to-end journeys at 1211 x 908 (desktop) and 375 x 812 (mobile) | Production site in the Claude desktop app's browser, signed in by the project lead with their own verified account | `Evidence/screenshots/` (12 real screenshots) |
| L2 API | Calculation scenarios, validation, edits, settlements, replays, through the same `/api/v1` calls the app makes, with the session cookie, CSRF token and Idempotency-Key | Production, on one test ledger only | `Evidence/api/live-api-scenarios-2026-12-22.md`, `live-csv-export-2026-12-22.csv` |
| L2 API (local) | Authorization and adversarial cases that need more than one account | `main @15fb70f` against PostgreSQL 16 with the repository's test fixtures (fake GoTrue users) | `Evidence/api/local-postgres-probe-2026-12-22.json` |
| L3 Automated | Existing pytest and vitest suites, plus ruff, mypy and tsc | Same local checkout | `Evidence/test-runs/` |

**Test data and safety.** All live writes went to one ledger, "QA test ledger (Cost Splitter audit, safe to close)" (`379e9dff…`). Its only other participants are placeholder names. The lead's real tour ledger was listed but not opened. Its title is blurred in the one screenshot that shows the list. No credentials were seen or stored: the lead signed in themselves, because auto mode blocked Claude from opening the sign-in card. The test ledger is still open so the team can inspect it, and it can be closed from People → Close ledger.

**Expected results.** Every expected value was worked out by hand before the request was sent. The balance check was then recomputed independently from the stored payer and share rows. The recomputation script is in the live API evidence file.

**What "Pass" means here.** A test is marked Pass only if it was executed in this audit. Rows marked "L3 automated" cite a named test in the suite that ran and passed on 22 December. Nothing is marked Pass from reading code alone, except CS-SEC-08, which states that.

## 3. What Is Built

The feature is the `ledgers` module described in the design: an independent expense ledger that a TourMate tour can link to through one adapter.

| Area | Code (main @15fb70f) | Size |
| --- | --- | --- |
| Backend | `backend/app/ledgers/` with 14 files: `engine.py` (pure maths), `service.py`, `routes.py` (33 endpoints), `policy.py`, `invitations.py`, `plan.py`, `reports.py`, `tour_link.py`, `jobs.py`, `legacy.py`, `feed.py`, `models.py`, `schemas.py` | 4,557 lines |
| Database | Migrations `0026_ledgers`, `0027_settlement_void_answers`; tables `ledgers`, `ledger_participants`, `ledger_invitations`, `ledger_expenses`, payers, shares, revisions, corrections, settlements, settlement events, events | |
| Frontend | `frontend/src/features/ledgers/` (list, 3-step create, join, overview, expenses, expense form, people, settlements, budget, sync) and `src/api/ledgers.ts` | 3,254 lines |
| Offline | IndexedDB device copies and an outbox queue with stable idempotency keys and conflict hold (`offlineStore.ts`) | |
| Tests | `test_ledger_engine.py`, `test_ledgers_api.py`, `test_ledger_issues.py`, shared vectors `ledger_examples.json`; vitest `engine`, `changes`, `offlineStore` | 151 + 77 tests |

### Feature inventory as observed

| Capability | State | How it was checked |
| --- | --- | --- |
| Standalone ledgers with placeholders who claim their name by invite | Built | L1, L3 |
| Tour-linked ledgers (the Budget tab of a tour) | Built | L3 (both ledger kinds run the same tests) |
| Roles: owner, organiser, participant, former participant (90-day window) | Built | L2 local, L3 |
| Split methods: equal, exact amounts, percent, shares; leave people out | Built | L1, L2 live |
| Several payers on one expense | Built | L2 live |
| Money as integer paisa; Bangla digits; thousands and lakh commas | Built | L2 live |
| Rounding: largest remainder with a rotating extra paisa, explained in the UI | Built | L1 ("Shahriar got one extra paisa so the shares add up") |
| Edit by the author only; others request a correction that needs approval | Built | L2 live (author), L3 (others) |
| Soft delete and restore; expense history with versions | Built | L2 live, L1 |
| Flag an expense | Built | Code, L3 |
| Minimal repayment suggestions (exact up to 16 balances, greedy above) | Built | L1, L2 live, L3 |
| Settlements: pending until the receiver confirms; "I received" confirms at once; overpay needs acknowledgement; cancel needs the other side | Built | L2 live, L3 |
| Payment method labels (bKash, Nagad, Rocket, cash, bank, other); notes that look like account numbers refused | Built | L2 local |
| Budget plan: per person per day, per person per trip, group per trip; from a Trip Brief; budget versus actual | Built (see #183) | L1, Code |
| CSV export that reconciles with balances; formula cells neutralised | Built | L2 live |
| Charts by category and day | Built | Code |
| Notifications: expense added or changed, correction requested or decided, settlement to confirm, settlement answered, unsettled reminder | Built (in-app) | Code (`notify` registry) |
| Offline device copy and write queue | Built | L3 only |
| Foreign-currency entry with a frozen manual rate | **API only**: no field in the expense form | Code, L1 |
| Receipt photos | **Not built** (see #185 for the leftover field) | Code, L2 live |
| Comments on expenses | Not built (a 500-character note exists) | Code |
| Delete a ledger | Not built by design: ledgers close and reopen | L1 |

## 4. Findings by Area

### 4.1 Group management (brief section A)

- **Pass:**
  - Create, view, persist across reloads, add placeholders, invite by link (automated), close with an unsettled-balance warning.
  - The permission checks: a plain participant cannot rename the ledger or remove someone else.
- **By design:** removing a participant who owes money is allowed in a standalone ledger, and their balance stays on the books. Removed members keep read and settle access for 90 days (`FORMER_WINDOW`).
- **Fail:**
  - Duplicate names are not prevented (#184). This was the only real defect in this area. It turns into a money risk because every list shows names only.
  - The list's open-ledger counter (#187).
- **Not run:**
  - Re-login, because the lead has to sign in themselves.
  - Two real accounts (Blocked).

### 4.2 Expense management (B)

- **Pass:** add in the UI, details page, several payers, author edit with version check, stale-version refusal, soft delete with exact recalculation, category and date validation.
- **Fail:** the receipt field (#185).
- **Not implemented:** comments.
- **Partly implemented:** foreign currency (API only).
- **Observation:** a ledger with no dates accepts any past date (2001-01-01 was accepted). The design applies the ±7-day rule only when dates are set, so this is not a defect. The team may still want a sanity limit (decision D-07 in the V2 spec).

### 4.3 Splitting algorithms (C)

All 10 controlled scenarios matched the hand-computed results to the paisa, and every expense's shares added up to its amount. Among them:

- ৳1,000 by 3 people
- ৳1,001 by 4 people
- a single payer
- two payers
- one person left out
- exact amounts
- percent with remainders
- shares
- decimals
- Bangla digits

Percent splits must total exactly 100.00 %, so 33.33 × 3 is refused. This is the documented rule. A friendlier "give the last 0.01 % to someone" control is a UX opportunity, not a defect. Zero weights and zero exact rows are allowed and give a share of ৳0.00.

### 4.4 Balances and settlement (D)

- **Balances:** they always summed to zero and matched an independent recomputation after every operation. That included adds, an edit, a delete and three confirmed settlements.
- **Repayment suggestions:** minimal (3 transfers for 4 non-zero balances).
- **Repayments:** partial and full repayments both work. Overpaying, and paying someone you do not owe, are refused until acknowledged.
- **Retries:** a retry with the same key replays the first answer, and a resend with the same `client_id` returns the stored row.
- **Pending settlements:** they never count toward a balance. This is proven by the automated tests; on the live stack it is Blocked for lack of a second account.

### 4.5 User experience (E)

- **Pass:**
  - Clear Bangla and English copy, including the "Abhijatri never moves, holds or asks for money" notice.
  - Inline amount errors, loading and saving states.
  - The daily-budget date check.
  - The mobile layout (tabs scroll sideways, and the floating "Add expense" button clears the last item).
- **Fail:**
  - The silent budget loss (#183).
  - Names that cannot be told apart (#184).
  - Missing accessible names (#186).
- **Not run:**
  - Dark theme.
  - The empty state (the lead already has a ledger).
  - Offline use on a phone.

### 4.6 Security and data integrity (F)

**Pass:**

- Signed-out visitors see only a sign-in prompt.
- Outsiders get 404 for the ledger, its expenses and its CSV.
- A cross-ledger expense id gets 404.
- CSRF is required on writes.
- Unknown fields and JSON floats are refused.
- CSV formula injection is neutralised.
- HTML in a description is stored as text and rendered by React as text.
- The concurrency races are covered by tests.
- Responses are `no-store`.
- Staff cannot read ledgers.

**Fail:** `receipt_object` (#185), low severity because no endpoint serves it yet.

**Not run:** the rate limits.

No sensitive payment data is stored. Payment notes that look like account or phone numbers are refused.

## 5. Automated Tests and Coverage

| Suite | Result |
| --- | --- |
| Backend ledger tests (engine, API on PostgreSQL 16, issue regressions #119 to #123) | **151 passed** in 125 s |
| Frontend ledger tests (engine, changes, offline store) | **77 passed** |
| ruff, mypy on `app/ledgers`; `tsc --noEmit` | Clean |
| ESLint | Not configured in `frontend/package.json` (not run) |

Coverage of `app/ledgers` is 68 % (statements and branches). The untested files are the risk:

| File | Cover | Why it matters |
| --- | --- | --- |
| `jobs.py` | 0 % | Settlement reminders and unsettled reminders |
| `legacy.py` | 0 % | Old tour-budget routes kept for one release |
| `reports.py` | 36 % | CSV, charts, planner feedback, link to tour |
| `plan.py` | 49 % | Budget comparison maths |
| `service.py` | 63 % | Core service |

Earlier issues #119 to #123 are closed. Their regression tests pass, and #119 was also re-checked on the live site: "12,34" is refused with "This number cannot be read."

## 6. Relationship to Earlier Audits

- `Docs/Project-Audit/` (PR #182) traced the Cost Splitter as **ADD-01, Done but Untested**, with one live API case (TC-LED-01). This audit supplies the acceptance evidence that was missing. ADD-01 can move to **Done and Verified, with defects #183 to #187 open** once the team accepts this report.
- No gap ids from that audit were reused, because none was specific to the Cost Splitter. Issues #175 to #181 from that audit do not cover the Cost Splitter, so nothing here duplicates them.

## 7. Detailed Test Results

The full matrix, with preconditions and steps, is in `COST_SPLITTER_TEST_MATRIX.xlsx`. Summary of every case:

| Test ID | Area | Scenario | Status | Level | Issue |
| --- | --- | --- | --- | --- | --- |
| CS-GRP-01 | Create ledger | Create a standalone ledger with the 3-step wizard | Pass | L1 browser | - |
| CS-GRP-02 | Persistence | Ledger and expenses survive reloads and navigation | Pass | L1 browser | - |
| CS-GRP-02b | Persistence | Data survives sign-out and sign-in | Not Run | L1 browser | - |
| CS-GRP-03 | Duplicate participants | Two participants with the same name are prevented | Fail | L1 browser + L2 API | #184 |
| CS-GRP-04 | Add participant | Organiser adds a placeholder on the People tab | Pass | L2 API (local) | - |
| CS-GRP-05 | Permissions | Plain participant removes another participant | Pass | L2 API (local) | - |
| CS-GRP-06 | Remove with balance | Owner removes a participant who still owes money | Pass | L2 API (local) | - |
| CS-GRP-07 | Permissions | Plain participant renames the ledger | Pass | L2 API (local) | - |
| CS-GRP-08 | Close ledger | Close with unsettled balances asks for confirmation | Pass | L1 browser | - |
| CS-GRP-09 | Invitations | Invite link joins, respects max uses and revocation | Pass | L3 automated | - |
| CS-GRP-10 | Roles | Only the owner appoints organisers; tour roles follow the tour | Pass | L3 automated | - |
| CS-GRP-11 | Ledger list | Open-ledger counter matches the list | Fail | L1 browser | #187 |
| CS-GRP-12 | Two real accounts | A second real account joins by invite and works in the ledger | Blocked | L1 browser | - |
| CS-EXP-01 | Add expense | Add ৳1,000 food expense in the UI, one person left out | Pass | L1 browser | - |
| CS-EXP-02 | Validation | Amount '12,34' refused in the form (regression #119) | Pass | L1 browser | #119 |
| CS-EXP-03 | Multiple payers | S pays 600 and Tania 400 of ৳1,000 | Pass | L2 API (live) | - |
| CS-EXP-04 | Edit | Author edits amount and exact split | Pass | L2 API (live) | - |
| CS-EXP-05 | Concurrency | Edit with a stale version | Pass | L2 API (live) | - |
| CS-EXP-06 | Edit | Change only the amount of an EXACT split | Pass | L2 API (live) | - |
| CS-EXP-07 | Delete | Author deletes an expense; balances recalculated | Pass | L2 API (live) | - |
| CS-EXP-08 | Permissions | Non-author cannot edit; organiser must request a correction | Pass | L3 automated | - |
| CS-EXP-09 | Validation | Unknown category refused | Pass | L2 API (local) | - |
| CS-EXP-10 | Validation | Date far in the future refused | Pass | L2 API (local) | - |
| CS-EXP-11 | Receipts | Receipt attachment | Fail | L2 API (live) | #185 |
| CS-EXP-12 | Foreign currency | Enter an expense paid in another currency | Not Implemented | L1 browser + code | - |
| CS-EXP-13 | Comments | Comment on an expense | Not Implemented | Code | - |
| CS-ALG-01 | Split | ৳1,000 EQUAL by 3 (UI) | Pass | L1 browser | - |
| CS-ALG-02 | Split | ৳1,001 EQUAL by 4 | Pass | L2 API (live) | - |
| CS-ALG-03 | Split | ৳900 paid by Rafi, EQUAL by 3 | Pass | L2 API (live) | - |
| CS-ALG-04 | Split | ৳1,000 paid 600 + 400, EQUAL by 4 | Pass | L2 API (live) | - |
| CS-ALG-05 | Split | ৳1,000 EXACT 100 / 200 / 700 | Pass | L2 API (live) | - |
| CS-ALG-06 | Split | ৳999.99 PERCENT 50 / 30 / 20 | Pass | L2 API (live) | - |
| CS-ALG-07 | Split | ৳1,001 SHARES 2:1:1 | Pass | L2 API (live) | - |
| CS-ALG-08 | Split | ৳123.45 EQUAL by 3 | Pass | L2 API (live) | - |
| CS-ALG-09 | Split | '১২৩.৪৫' (Bangla digits) EQUAL by 4 | Pass | L2 API (live) | - |
| CS-ALG-10 | Split | PERCENT 33.33 x 3 | Pass | L2 API (live) | - |
| CS-ALG-11 | Engine vectors | Shared Python and TypeScript vectors (ledger_examples.json) | Pass | L3 automated | - |
| CS-ALG-12 | Min transfers | Exact minimiser matches brute force; greedy above 16 balances | Pass | L3 automated | - |
| CS-ALG-13 | Zero weights | SHARES with one weight 0; EXACT with a 0 row | Pass | L2 API (local) | - |
| CS-ALG-14 | Tiny amount | ৳0.01 EQUAL by 3 | Pass | L2 API (local) | - |
| CS-ALG-15 | Amount input | Amount 'abc' | Pass | L2 API (live) | - |
| CS-ALG-16 | Amount input | Amount '0' | Pass | L2 API (live) | - |
| CS-ALG-17 | Amount input | Amount '-5' | Pass | L2 API (live) | - |
| CS-ALG-18 | Amount input | Amount '1e3' | Pass | L2 API (live) | - |
| CS-ALG-19 | Amount input | Amount '10.001' | Pass | L2 API (live) | - |
| CS-ALG-20 | Amount input | Amount '1000000.01' | Pass | L2 API (live) | - |
| CS-ALG-21 | Amount input | Amount '.5' | Pass | L2 API (local) | - |
| CS-BAL-01 | Balances | Balances sum to zero and match an independent recomputation | Pass | L2 API (live) | - |
| CS-BAL-02 | Debt simplification | Suggested transfers are minimal | Pass | L1 browser | - |
| CS-BAL-03 | Recalculation | Balances update after edit and delete | Pass | L2 API (live) | - |
| CS-BAL-04 | Export | CSV balance row equals the ledger balances | Pass | L2 API (live) | - |
| CS-SET-01 | History | Settlement history shows who, amount, method, events | Pass | L1 browser | - |
| CS-SET-02 | Partial repayment | Receiver records ৳500 of ৳1,055.84 | Pass | L2 API (live) | - |
| CS-SET-03 | Full repayment | Receiver records ৳1,955.84 from Tania | Pass | L2 API (live) | - |
| CS-SET-04 | Overpay | Record more than is owed | Pass | L2 API (live) | - |
| CS-SET-05 | Invalid payment | Pay someone you do not owe | Pass | L2 API (live) | - |
| CS-SET-06 | Duplicates | Retry with same key; resend with same client_id | Pass | L2 API (live) | - |
| CS-SET-07 | Pending until confirmed | Payer's claim stays PENDING and never counts until the receiver confirms | Pass | L3 automated | - |
| CS-SET-07b | Pending until confirmed | Same journey on the live site with two real accounts | Blocked | L1 browser | - |
| CS-SET-08 | Confirm rights | Payer or third party cannot confirm | Pass | L2 API (local) | - |
| CS-SET-09 | Self payment | Pay yourself | Pass | L2 API (local) | - |
| CS-SET-10 | Privacy | Note with a phone or account number | Pass | L2 API (local) | - |
| CS-SET-11 | Permissions | Plain participant records a payment between two others | Pass | L2 API (local) | - |
| CS-SET-12 | Cancel confirmed | Cancelling a confirmed payment needs the other side (#120, #123) | Pass | L3 automated | #120 #123 |
| CS-SET-13 | Closed ledger | Receiver rejects a pending claim after closing (#121) | Pass | L3 automated | #121 |
| CS-SEC-01 | Authentication | Signed-out visitor opens /ledgers | Pass | L1 browser | - |
| CS-SEC-02 | Authorization | Outsider reads another member's ledger, expense, CSV | Pass | L2 API (local) | - |
| CS-SEC-03 | IDOR | Read another ledger's expense through your own ledger's URL | Pass | L2 API (local) | - |
| CS-SEC-04 | CSRF | Writes without the CSRF token | Pass | L3 automated | - |
| CS-SEC-05 | Input | Unknown fields and JSON float amounts refused | Pass | L3 automated | - |
| CS-SEC-06 | CSV injection | Description '=HYPERLINK(...)' exported | Pass | L2 API (local) | - |
| CS-SEC-07 | Integrity | receipt_object validated | Fail | L2 API (live) | #185 |
| CS-SEC-08 | XSS | HTML in a description is shown as text | Pass | L2 API (local) + code | - |
| CS-SEC-09 | Concurrency | Parallel creates, edits, confirm/void race | Pass | L3 automated | - |
| CS-SEC-10 | Caching | Responses are Cache-Control: no-store | Pass | L3 automated | - |
| CS-SEC-11 | Staff access | Staff cannot read ledgers | Pass | L3 automated | - |
| CS-SEC-12 | Rate limits | Per-member write limits (60/min, 1000/day, 10 creates/day) | Not Run | L2 API | - |
| CS-SEC-13 | Former members | Removed member keeps read and settle access for 90 days | Not Run | Code | - |
| CS-UX-01 | Mobile layout | Overview at 375 x 812 | Pass | L1 browser | - |
| CS-UX-02 | Mobile layout | Settlements at 375 x 812 | Pass | L1 browser | - |
| CS-UX-03 | Validation | Daily budget without dates | Pass | L1 browser | - |
| CS-UX-04 | Validation | Budget min above max in the create wizard | Fail | L1 browser | #183 |
| CS-UX-05 | Feedback | Loading and saving states | Pass | L1 browser | - |
| CS-UX-06 | Accessibility | Every form control has an accessible name | Fail | L1 browser + code | #186 |
| CS-UX-07 | Language | Bangla and English toggle on Cost Splitter pages | Pass | L1 browser | - |
| CS-UX-08 | Ambiguity | Names in transfers identify one person | Fail | L1 browser | #184 |
| CS-UX-09 | Offline | Record an expense offline and sync later | Not Run | L3 automated only | - |
| CS-UX-10 | Dark theme | Cost Splitter pages in night theme | Not Run | L1 browser | - |
| CS-UX-11 | Empty state | No ledgers yet | Not Run | Code | - |
| CS-AUTO-01 | Backend suite | test_ledger_engine, test_ledgers_api, test_ledger_issues on PostgreSQL 16 | Pass | L3 automated | - |
| CS-AUTO-02 | Frontend suite | vitest src/features/ledgers | Pass | L3 automated | - |
| CS-AUTO-03 | Static checks | ruff, mypy (app/ledgers), tsc | Pass | L3 automated | - |

## 8. Limitations of This Audit

- **One real account.** The receiver's side of a settlement, invitations accepted by a second real person, and the live permission checks between two people were not run on production. They are covered by the automated tests (both ledger kinds) and the local probe. They are marked **Blocked**, not Pass.
- **No device offline test.** The browser pane cannot cut the network. Offline behaviour rests on 77 unit tests. A phone test is proposed as V2-06.
- **No sign-out and sign-in cycle.** Auto mode blocked Claude from signing in, so the lead signed in themselves. Persistence was checked across reloads only.
- **Accessibility** was checked by inspecting the DOM for unnamed controls, not with a full axe run, because injecting a third-party script into production was avoided. Contrast is tracked separately in #177.
- **Rate limits** were not exercised. Exercising them would have meant sending more than 60 writes a minute to production.

## 9. Recommendations

1. Fix #183 and #184 before the next demonstration. Both are small (size S) and both affect what users see about money.
2. Close the `receipt_object` hole (#185) now, and build real receipts later (V2-08).
3. Create two seeded test accounts on a staging deployment, and run the Blocked journeys before calling ADD-01 verified (V2-05).
4. Raise `app/ledgers` coverage to 80 %, starting with `jobs.py` and `legacy.py` (V2-07).
5. Take the V2 decisions in the [V2 Specification](COST_SPLITTER_V2_SPECIFICATION.md) section 24 to the team review.

## 10. Evidence Index

| Path | Content |
| --- | --- |
| `Evidence/screenshots/CS-ALG-01-*` | ৳1,000 split by 3 in the form (preview and saved) |
| `Evidence/screenshots/CS-BUD-01a-*`, `CS-BUD-01b-*` | Minimum above maximum typed; ledger created with no error (#183) |
| `Evidence/screenshots/CS-GRP-03-*` | Repeated name typed; "Who owes whom" with two Rafis (#184) |
| `Evidence/screenshots/CS-GRP-08-*` | Close with unsettled balances |
| `Evidence/screenshots/CS-GRP-11-*` | Ledger list counter (#187); the real ledger's title is blurred |
| `Evidence/screenshots/CS-SET-01-*` | Mobile settlement history |
| `Evidence/screenshots/CS-UX-01-*` | Mobile overview, top and bottom |
| `Evidence/screenshots/CS-VAL-01-*` | "12,34" refused (regression of #119) |
| `Evidence/screenshots/CS-BAL-01-*` | Overview balance |
| `Evidence/api/live-api-scenarios-2026-12-22.md` | Every live API scenario with expected and actual values and request ids |
| `Evidence/api/live-csv-export-2026-12-22.csv` | The test ledger's CSV export |
| `Evidence/api/local-postgres-probe-2026-12-22.json` | Local adversarial probe (fake test users) |
| `Evidence/test-runs/*` | pytest with coverage, vitest, static checks |

Browser: Chromium in the Claude desktop app's built-in browser. Account role: the ledger's owner (a verified Member). Every screenshot comes from the real application and is unedited, except the one marked as blurred.
