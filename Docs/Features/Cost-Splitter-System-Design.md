# Abhijatri Cost Splitter: Competitor Research, Audit and System Design

**Status:** Revision 2, 15 December 2026. Product decisions CS-01 to CS-05 approved by the owner on 13 December 2026
(section 0) and applied throughout. Implemented 16 December 2026 (Phases 1 to 5; uncommitted): backend `app/ledgers/`
with migration `0026_ledgers`, frontend `src/features/ledgers/`; amendments AM-1 to AM-8 applied (7.9). Still open:
reference FX rates (U-4, manual rates only), receipt upload, and a run of the Postgres integration tests and the
migration on a test database. Section 3 describes the code as it was before this work. **Feature:** the **Cost
Splitter** (Bangla: খরচ ভাগাভাগি), an independent expense-sharing module whose unit is a **ledger** (খরচের খাতা). A
ledger is standalone or linked to a TourMate tour. In a tour, it appears as the existing **Budget** (বাজেট) tab (S11 of
`Features/Verified Users Interface.md` 13.3). **Builds on (read first):** `Features/Verified Users Interface.md` 13.1 to
13.3, `Features/Verified Users Interface Architechture.md` 4, 5.5, 6.3, 6.4 and 12, `Features/Cost-Planner.md` (frozen
rules `planner-rules-1.0.0`), `Docs/api/API.md` 1 to 3 and 5.24, `Features/Platform-Foundation.md` 11.3,
`Docs/Offline-Frontend-Guideline.md`, `Docs/Design.md`, `Docs/UI-Architecture.md`, `Docs/Decisions.md`. **Code read:**
`backend/app/tours/workspace.py`, `backend/app/tours/models.py`, `backend/app/tours/routes.py`,
`backend/app/tours/policy.py`, `backend/app/idempotency.py`, `backend/app/planner/` (engine, briefs, schemas),
`backend/app/notify/registry.py`, `frontend/src/pages/ToursPage.tsx`, `frontend/src/api/tours.ts`,
`frontend/src/offline/db.ts`, `frontend/src/offline/tourChat.ts`, `frontend/src/utils/format.ts`. **Relationship to
existing documents:** this is the specification of the Cost Splitter. `Features/Verified Users Interface.md` 13.3
remains the TourMate summary of the Budget tab; section 7.9 lists the amendments that other documents need. No other
file was changed.

### How to read the labels

| Label     | Meaning                                                                                                               |
| --------- | --------------------------------------------------------------------------------------------------------------------- |
| **[V]**   | Verified fact: checked in this repository or in an official product page, store listing or help article (link given). |
| **[R]**   | Reported by users (store review, forum). Real report, not independently reproduced.                                   |
| **[D]**   | Product-design weakness: our judgement of a documented design choice.                                                 |
| **[F]**   | Restricted to a paid plan, according to the vendor's own listing.                                                     |
| **[I]**   | Inferred: a likely weakness reasoned from observed behaviour, not confirmed.                                          |
| **[A]**   | Assumption made by this design. Listed in section 19.4.                                                               |
| **[Rec]** | Recommendation of this design.                                                                                        |

---

## 0. Approved Product Decisions (baseline)

Approved by the owner on 13 December 2026. They override anything else in this document and in earlier drafts.

| ID    | Decision                  | Approved requirement                                                                                                                                     | Applied in                                               |
| ----- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| CS-01 | Standalone shared ledgers | Members can create shared expense groups independently of TourMate tours. Tour-linked and standalone ledgers share the same expense engine.              | 7.1, 8.2 to 8.5, 10, 11, 12, 17                          |
| CS-02 | Organiser permissions     | Organisers cannot freely edit other members' expenses. Administrative corrections require authorisation, justification, audit logging and notifications. | 7.2.1, 8.7 (5b), 11.2 (`ledger_corrections`), 12.7, 14.2 |
| CS-03 | Payment confirmation      | Recorded settlements stay pending until the receiving participant confirms receipt. Pending settlements do not reduce confirmed outstanding balances.    | 7.3, 8.10, 8.11, 12.8, 13.3, 13.8                        |
| CS-04 | Offline ledger            | Users can open authorised saved ledgers and record expenses offline. Synchronisation supports idempotency, conflict detection and recovery.              | 7.6, 15                                                  |
| CS-05 | Budget basis              | Per person per day (BDT) is the default basis; per person per trip and group per trip can be chosen instead.                                             | 8.13, 11.2, 12.10, 16.2                                  |

Product constraints that come with the decisions:

| #   | Constraint                                                                                    | How the design meets it                                                                                     |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | Every financial modification is traceable.                                                    | Expense revisions, correction records, settlement events, ledger event feed (10.11, 14.5)                   |
| 2   | Expense history and settlement history stay distinguishable.                                  | Separate tables (`ledger_expense_revisions`, `ledger_settlement_events`) and separate screens (8.12)        |
| 3   | A pending settlement is never shown as a completed payment.                                   | Separate pending amounts in the API (12.8, 12.9) and UI rules (8.1, 8.10, 18.12)                            |
| 4   | Offline changes never silently overwrite server-side financial records.                       | Versions on every edit; conflicts go to "Needs attention" (15.5)                                            |
| 5   | Tour-linked and standalone ledgers do not duplicate business logic.                           | One module, one service, one engine, one API, one set of screens; tours reach it through one adapter (10.1) |
| 6   | The Cost Planner estimates; the Cost Splitter handles actual shared expenses and settlements. | The splitter only copies a saved estimate snapshot (16)                                                     |
| 7   | All financial calculations use precision-safe money.                                          | Integer paisa; decimal text parsing; no floats (11.3)                                                       |

The owner's direction on architecture: the Cost Splitter is **not dependent on TourMate**. It is an independent
expense-management module that TourMate uses through an optional link (section 10).

---

## 1. Executive Summary

**A first version of the splitter already exists inside TourMate.** [V] The tour workspace "Budget" tab (S11) is
implemented in `backend/app/tours/workspace.py` with tables `expenses`, `expense_shares`, `expense_history` and
`settlements` (migration `0024`), money in integer paisa, a deferred trigger that forces shares to add up, a greedy "who
owes whom" calculation and an idempotent `POST /tours/{public_id}/expenses`. A minimal `BudgetTab` sits in
`frontend/src/pages/ToursPage.tsx:175`. Separately, the frozen Cost Planner (`Features/Cost-Planner.md`,
`backend/app/planner/`) makes pre-trip estimates and saves them as Trip Briefs.

Following CS-01, this design **moves that code into an independent `ledgers` module** inside the same FastAPI service
and database, makes **standalone ledgers** available to every Member, and lets a TourMate tour open a **linked ledger**
through a small adapter. The existing tour budget data is migrated into the new tables with a balance check (11.9). The
defects found in today's code (section 3.3) are fixed along the way. The Cost Planner is only read, never re-run
(section 16).

What competitors teach (sections 4 to 6):

- Equal, unequal and weighted splits and minimised repayments are table stakes. [V]
- The recurring complaints are paywalls on basic use (Splitwise's daily expense limit), data loss on device or account
  change, and "simplified" debts that do not match who actually paid whom. [R]
- None of the six products studied ties actual group spending to a sourced, explainable pre-trip estimate, works
  Bangla-first, or is designed around bKash, Nagad and cash. [V]/[I]

**Positioning:** _the shared trip ledger that starts from an honest Bangladeshi estimate, works on a weak network,
explains every taka in Bangla, and never touches your money._

Key decisions (details in the sections named):

| #   | Decision                                                                                                                                                                                                           | Section   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| K1  | Independent `ledgers` module (backend package and frontend feature) in the existing modular monolith; TourMate is an optional client through `ledgers/tour_link.py`. No new service, datastore or library. (CS-01) | 10        |
| K2  | One engine, service, API and set of screens for standalone and tour-linked ledgers. (Constraint 5)                                                                                                                 | 10.1      |
| K3  | Integer paisa (`BIGINT`); decimal-string input and output; deviation from PF 11.3 recorded. (Constraint 7)                                                                                                         | 11.3      |
| K4  | Participants table with members, placeholders (claimable through invitations) and companions, so history survives joins, leaves and account deletion.                                                              | 7.1, 11.2 |
| K5  | Equal, exact, percentage and share splits; multiple payers; largest-remainder rounding with a rotating tie-break.                                                                                                  | 13        |
| K6  | Only the author edits an expense; others use an authorised, justified, audited correction. (CS-02)                                                                                                                 | 7.2.1     |
| K7  | Settlements stay pending until the receiver confirms; balances and suggestions use confirmed settlements only. (CS-03)                                                                                             | 7.3, 13.8 |
| K8  | Fewest transfers: exact for up to 16 non-zero balances, greedy above; computed, never stored.                                                                                                                      | 13.7      |
| K9  | Budget plan: manual (per person per day by default, or per person per trip, or group per trip), the tour's range, or a Trip Brief snapshot. (CS-05)                                                                | 16        |
| K10 | Offline: device ledger copy and outbox with client ids, stable idempotency keys and versions; conflicts never resolved silently. (CS-04)                                                                           | 15        |
| K11 | BDT ledgers; foreign-currency entry in Phase 5 with the rate frozen at entry.                                                                                                                                      | 7.5       |

---

## 2. Product Objectives

| ID  | Objective                                                                                                         | Measure of success (proposed)                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| O-1 | A traveller records a shared expense in under 15 seconds on a phone.                                              | Median time from tapping "Add expense" to saved, measured in usability tests with 5 travellers.                                  |
| O-2 | Everyone in a ledger can see, in Bangla, who owes whom and **why**.                                               | Every suggested transfer opens an explanation that adds up to the paisa (section 13.6).                                          |
| O-3 | Balances are always exactly consistent.                                                                           | Invariant tests: balances sum to zero; shares and payers add up; no float arithmetic anywhere (section 18).                      |
| O-4 | Recording works with no network and never duplicates.                                                             | Offline test group X (section 18.8) passes on a throttled Android phone.                                                         |
| O-5 | Actual spending can be compared with the Cost Planner estimate without re-estimating.                             | Comparison view for a ledger with a plan (manual, tour range or Trip Brief) shows estimate range, actual, remaining, per person. |
| O-6 | Abhijatri never moves, holds or requests money and never stores payment account numbers (SRS C3, C8; VUI 13.3.5). | Security review checklist item; no payment field in any schema.                                                                  |
| O-7 | No paywall on recording expenses or settling up.                                                                  | Product rule.                                                                                                                    |
| O-8 | Any Member can share costs for a trip without a TourMate tour (CS-01).                                            | Standalone ledger created and joined by invitation in under 2 minutes in usability tests.                                        |

Non-objectives: payment processing, wallet top-ups, bank or bKash API integration, receipt OCR in the MVP, itinerary
planning (owned by the Itinerary tab), price estimation (owned by the Cost Planner).

---

## 3. Existing System Audit Findings

### 3.1 Which document was treated as the audit report

The repository has no document titled "audit report". The closest is **`Docs/ISSUES_M1_FRONTEND.md`** ("M1 Frontend UI
Issues Tracker", audit date 5 December 2026, 55 issues). [V] It **explicitly excludes** `ToursPage`, `PlannerPage` and
`SavedTripsPage` from scope, so it contains no finding about the Budget tab. It is used here as the primary input for
**cross-cutting UI rules** that the Cost Splitter must not repeat. The backend audit of the Budget module in section 3.3
was done for this document, because no existing audit covers it.

| Audit finding (ISSUES_M1_FRONTEND)                          | Rule this design adopts                                                                               |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| M1-23 raw English enum identifiers rendered in Bangla UI    | Categories, methods and states always come with `bn`/`en` labels from the server (section 12).        |
| M1-26 Latin digits in Bangla mode                           | All money and counts go through `formatNumber`/`localDigits` (`frontend/src/utils/format.ts`).        |
| M1-27, M1-28 missing `lang` attributes                      | User-entered descriptions carry the `lang` of their detected language; fallback text uses `pickLang`. |
| M1-37 double-click duplicates rows                          | Save buttons disable on submit; every create carries a client id (section 15.4).                      |
| M1-46 touch targets under 44 px                             | 44 × 44 px minimum on every control (Design.md 5.1, 6).                                               |
| M1-22, M1-37, M1-43 missing loading, retry and error states | Every screen in section 8 defines empty, loading, success and error states.                           |
| M1-25 WCAG AA contrast failures                             | Owed / owing never shown by colour alone; text labels "you owe" / "owed to you".                      |

### 3.2 What already exists and is reused

| Area                   | Existing asset                                                                                                                                                      | Status                | Reuse                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------- |
| Backend framework      | FastAPI modular monolith, SQLAlchemy 2, Alembic, Supabase Postgres, Upstash Redis                                                                                   | Built [V]             | As is.                                                                           |
| Tours module           | `backend/app/tours/` (tours, members, roles, lifecycle, `policy.can`, `locked_tour`)                                                                                | Built [V]             | Optional client of the new `ledgers` module through one adapter (10.1).          |
| Budget data            | `expenses`, `expense_shares` (+ deferred sum trigger), `expense_history`, `settlements` (`backend/app/tours/models.py:398-475`)                                     | Built [V]             | Migrated into the new `ledger_*` tables with a balance check (11.9).             |
| Budget API             | `GET /tours/{id}/budget`, `POST /tours/{id}/expenses`, `PATCH /tours/{id}/expenses/{eid}`, `POST /tours/{id}/settlements` (`backend/app/tours/routes.py:444-467`)   | Built [V]             | Replaced by `/ledgers/*`; the tour routes delegate for one release (section 12). |
| Permissions            | `expense.add` for CREATOR, CO_ORGANIZER, TOURMATE (`policy.py:209`)                                                                                                 | Built [V]             | Tour roles map to ledger roles in the adapter (14.2).                            |
| Idempotency            | `request_idempotency`, `Endpoint.TOUR_EXPENSE` (`backend/app/idempotency.py:86`), 72 h replay                                                                       | Built [V]             | Used for every ledger write.                                                     |
| Optimistic concurrency | `expenses.version`, `expected_version`, `409 STALE_VERSION`                                                                                                         | Built [V]             | Made mandatory on edits.                                                         |
| Planner                | `backend/app/planner/engine.py`, frozen rules, `POST /planner/estimates`, Trip Briefs with full estimate snapshot (`trip_briefs.estimate` JSONB)                    | Built [V]             | Read-only source of the planned budget (section 16).                             |
| Planned budget on tour | `tours.budget_min_bdt`, `budget_max_bdt`, `budget_includes`                                                                                                         | Built [V]             | Planned range in the comparison.                                                 |
| Notifications          | Outbox + templates in `backend/app/notify/registry.py` (`tour.confirmed` already says the budget opens)                                                             | Built [V]             | New ledger templates (section 10.9).                                             |
| Audit                  | `audit_events` (append only), break-glass for staff (VUI 16.3)                                                                                                      | Built [V]             | Ledger events and staff access.                                                  |
| Frontend               | React 18, Vite, Tailwind 4, Radix, `idb`, Workbox (`frontend/package.json`)                                                                                         | Built [V]             | No new library is needed.                                                        |
| Offline                | `abhijatri-offline` IndexedDB v3 with `chat_messages`, `chat_outbox`, `trip_briefs` stores; chat outbox with stable client ids (`frontend/src/offline/tourChat.ts`) | Built [V]             | Same pattern for the ledger outbox.                                              |
| Media                  | Signed upload intent, quarantine, re-encode without EXIF (`backend/app/media.py`)                                                                                   | Built for reviews [V] | Receipt photos (Phase 5).                                                        |

### 3.3 Defects and gaps in the current Budget module

Found by reading the code on 13 December 2026. File and line refer to that reading.

| #   | Finding                                                                                                                                                                                                                                                                                         | Evidence                                                               | Severity    | Fixed in           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------- | ------------------ |
| B1  | Amounts are parsed with `float`: `int(round(float(raw_amount) * 100))`. This breaks the PF 11.3 rule that binary floating point is never used for money, silently rounds inputs with more than 2 decimals (`"10.005"` is accepted) and accepts exponent text such as `"1e3"`.                   | `workspace.py:191`, `:235`; `ToursPage.tsx:178` sends `Number(amount)` | High        | Phase 1            |
| B2  | The frontend creates a **new** `Idempotency-Key` for every call (`crypto.randomUUID()` inside `write`). A retry after a lost response therefore creates a second expense.                                                                                                                       | `frontend/src/api/tours.ts:53`                                         | High        | Phase 1            |
| B3  | A settlement can only be recorded to someone the current suggestion lists (`MORE_THAN_OWED` otherwise). A member who already paid a different person by bKash cannot record it. Settlements also have no idempotency key.                                                                       | `workspace.py:320-330`, `routes.py:464`                                | High        | Phase 2            |
| B4  | `expenses.settled` is never set by anything, yet editing is blocked when it is true. The "edited until settled" rule (VUI 13.3.6) is therefore not enforced, and the flag is dead data.                                                                                                         | `workspace.py:223`; no writer of `settled`                             | Medium      | Phase 2            |
| B5  | Members who leave lose all access (`_active` requires `ACTIVE`), but their balance stays. They cannot see what they owe or record a payment; `settle` refuses a `to_user` who is not active.                                                                                                    | `workspace.py:38`, `:323`                                              | High        | Phase 1            |
| B6  | Shares and payers reference `users.id` with `ON DELETE CASCADE`. Deleting an account deletes shares, which the sum trigger then rejects, or deletes whole expenses paid by that user and silently changes everyone's balance.                                                                   | `models.py:410-428`                                                    | High        | Phase 1            |
| B7  | Only equal split and exact shares exist; no percentage or weights; one payer only.                                                                                                                                                                                                              | `workspace.py:168-180`                                                 | Feature gap | Phase 1            |
| B8  | The settlement suggestion is greedy and can use more transfers than necessary (example in 13.7.3), while VUI 13.3.3 promises "the fewest possible transfers".                                                                                                                                   | `workspace.py:257-283`                                                 | Medium      | Phase 2            |
| B9  | `assert sum(net.values()) == 0` disappears under `python -O`. The invariant must be a real check that fails the request and alerts.                                                                                                                                                             | `workspace.py:267`                                                     | Medium      | Phase 2            |
| B10 | Budget view runs one query per expense for shares and history (N+1). Acceptable at 10 expenses, slow at 300 on a 3G phone.                                                                                                                                                                      | `workspace.py:262`, `:291-296`                                         | Low         | Phase 2            |
| B11 | A locked Budget tab answers `CHAT_LOCKED` ("The discussion opens when the tour is confirmed"), so the user sees a message about chat.                                                                                                                                                           | `workspace.py:146`, `errors.py:100`                                    | Low         | Phase 1            |
| B12 | UI is English-only, category is hard-coded `OTHER`, no split choice, "Mark settled" always pays the full suggestion, no history, no edit, no delete, no loading or error states.                                                                                                                | `ToursPage.tsx:175-178`                                                | High (UX)   | Phase 1 and 2      |
| B13 | The planned budget is only the tour's min and max BDT; nothing connects it to the Cost Planner, and the meaning (per person per day or per trip) is not stated in VUI step 5. The matching code compares it with a member's **daily** range (`search.py:188`) and the VUI example says "a day". | `service.py:219-228`, `search.py:188`, VUI line 327                    | Medium      | Phase 3            |
| B14 | Expense categories (`TRANSPORT, STAY, FOOD, ENTRY, OTHER`) differ from the planner's eight categories, so a category-level comparison is impossible today.                                                                                                                                      | `models.py:404`, Cost-Planner 4                                        | Medium      | Phase 3            |
| B15 | Money in the tours API is `amount_paisa` integers, while PF 11.3 asks for decimal strings with a currency code and the planner API uses decimal strings. Two money conventions in one API.                                                                                                      | PF 11.3, API 5.24                                                      | Low         | Phase 1 (additive) |

### 3.4 Constraints this design must respect

1. **No money movement** and no payment account numbers (SRS C3, C8; VUI 13.3.5; Execution rule 11 keeps even the
   sandbox payment demo separate). [V]
2. **Cost Planner is frozen** (`planner-rules-1.0.0`); any change to its constants needs a version bump and an amended
   document (Cost-Planner 10). The splitter must not change it. [V]
3. **Planner responses carry no personal data** (Cost-Planner 15). Actual spending is personal and must not flow back
   into planner records automatically. [V]
4. **The tour Budget tab opens at tour confirmation** (VUI 13.1). [V] This applies to tour-linked ledgers only;
   standalone ledgers open when created.
5. **Staff cannot read expenses as a routine**; only break-glass with a reason, 60 minutes, audited (VUI 16.3). [V]
6. **IndexedDB holds only listed kinds of data** and never a `no-store` response unless a decision allows it (Offline
   guideline 2.1 to 2.3, Security 7.4). Chat messages and Trip Briefs are already stored by explicit decision. [V]
7. **Bangla is the default**, Bangla digits in Bangla mode, fixed terms (UI-Architecture L7, L10). [V]
8. Supabase Auth is used through the API's cookie session; the browser talks only to the API (API 1.1). [V]

---

## 4. Competitor Research

Sources were read between 4 and 13 December 2026 (store listings and help pages are living documents; prices vary by
country and the App Store listings do not say which price belongs to which period). Where a fact comes from a
third-party article rather than the vendor, the row says so.

### 4.1 Splitwise

| Aspect                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                   | Label   |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Core                         | Groups and one-to-one balances; expenses, IOUs, comments, recurring bills, edit history, restore deleted groups and bills; phone and web. ([App Store](https://apps.apple.com/us/app/splitwise/id458023433))                                                                                                                                                                                                                              | [V]     |
| Expense entry and categories | Categories, multiple payers, split by item.                                                                                                                                                                                                                                                                                                                                                                                               | [V]     |
| Split methods                | Equal, unequal by percentages, shares or exact amounts, itemised.                                                                                                                                                                                                                                                                                                                                                                         | [V]     |
| Multi-currency               | "100+ currencies"; **currency conversion** (Open Exchange Rates) is a Pro feature.                                                                                                                                                                                                                                                                                                                                                        | [V] [F] |
| Debt simplification          | Optional per-group "Simplify debts". It never changes a person's total, only who pays whom; it re-runs on every new expense; it works within each currency separately; turning it off after payments were made can make earlier payments look misdirected. ([Splitwise help](https://kb.splitwise.com/balances-and-expenses/what-is-simplify-debts))                                                                                      | [V]     |
| Offline                      | "Support for offline entry".                                                                                                                                                                                                                                                                                                                                                                                                              | [V]     |
| Receipts                     | Receipt OCR, itemising and 10 GB receipt storage are Pro.                                                                                                                                                                                                                                                                                                                                                                                 | [F]     |
| Collaboration                | Cloud sync across members; settle up by recording cash or via integrations.                                                                                                                                                                                                                                                                                                                                                               | [V]     |
| Pricing                      | Free with Splitwise Pro subscription; listing shows several prices ($2.99 to $39.99) without periods.                                                                                                                                                                                                                                                                                                                                     | [V]     |
| Free-plan limits             | A daily cap on free expenses and a 10-second cooldown were reported at the end of 2023 ([IT Voice, 30 Dec 2023](https://www.itvoice.in/splitwise-has-introduced-restrictions-on-the-number-of-free-expenses-users-can-add)); reporters disagreed on the exact number (3 or 4). A 2025 App Store reviewer says the free account is "limited on the number of expenses it can enter per day". The vendor listing does not state the number. | [R] [F] |
| Complaints                   | "they paywalled nearly everything useful"; "charging users for absolutely everything drove each and every one of my friends away from the app"; no way to connect local payment options (App Store reviews, 2025).                                                                                                                                                                                                                        | [R]     |
| Design weakness              | A simplified debt can ask you to pay someone you never transacted with; Splitwise's own help page asks users to look at their total rather than per-person balances to avoid confusion.                                                                                                                                                                                                                                                   | [D]     |

### 4.2 Tricount (bunq announced the acquisition in May 2022; the app now runs on bunq infrastructure)

| Aspect              | Finding                                                                                                                                                                                                                                          | Label                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| Core                | Shared trip ledger, balances, payback suggestions, payment requests. ([features](https://www.tricount.com/en/features), [App Store](https://apps.apple.com/us/app/tricount/id349866256))                                                         | [V]                        |
| Split methods       | Equal and custom per-person amounts ("Fair splits, even for uneven amounts", built-in calculator).                                                                                                                                               | [V]                        |
| Multi-currency      | Each tricount has one currency; expenses in other currencies convert at a **daily market rate**. ([help](https://help.tricount.com/d/61447))                                                                                                     | [V]                        |
| Debt simplification | Suggests reimbursements, marked paid on the Balances screen; the listing does not claim a minimum-transfer algorithm.                                                                                                                            | [V]                        |
| Offline             | Add expenses offline, sync later.                                                                                                                                                                                                                | [V]                        |
| Receipts            | Expense photos; no OCR described.                                                                                                                                                                                                                | [V]                        |
| Group management    | Up to 50 people per tricount; a removed participant can still settle but cannot add expenses. ([help](https://help.tricount.com/d/61447))                                                                                                        | [V]                        |
| Accounts            | Joining a shared tricount now needs a login (v12.0.0 notes); runs on bunq infrastructure; bunq account linking to import card payments (v12.1, v12.6).                                                                                           | [V]                        |
| Pricing             | Free, "no ads, no daily expense cap" ([features](https://www.tricount.com/en/features)); revenue comes from bunq card and eSIM offers.                                                                                                           | [V]                        |
| Privacy             | App privacy label: identifiers used to track; contact info and identifiers linked to the user, used for analytics and advertising.                                                                                                               | [V]                        |
| Complaints          | An update "completely erased all of the data from a weeklong trip"; the developer replied the data "wasn't uploaded to our servers" (Oct 2024). "Not having an export or big picture view of the expenses is becoming a dealbreaker" (Aug 2025). | [R]                        |
| Design weakness     | Offline-first data that never reached the server can be lost on update or reinstall, and the user is not told.                                                                                                                                   | [I] (from the 2024 report) |

### 4.3 Splid

| Aspect                  | Finding                                                                                                                                                                                                    | Label   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Core                    | Group bills, no registration, optional online sharing. ([App Store](https://apps.apple.com/gb/app/splid-split-group-bills/id991473495))                                                                    | [V]     |
| Split methods           | Unequal splits, multiple payers; reviewers mention shares and percentages.                                                                                                                                 | [V]/[R] |
| Multi-currency          | 150+ currencies with automatic conversion; rate source and timing not stated.                                                                                                                              | [V]     |
| Debt simplification     | "The easiest way to settle up" (fewest payments).                                                                                                                                                          | [V]     |
| Offline                 | Fully offline groups; settle without internet; sync optional.                                                                                                                                              | [V]     |
| Pricing                 | Free with in-app purchases "Splid Plus" (£3.99) and "2 Groups" (£2.99); Excel export needs a purchase. Free-tier group limit not spelled out.                                                              | [V] [F] |
| Complaints and requests | Transactions show in logging order and their time cannot be edited (2019); requests for delete notifications, own identity, default payer, sorting, recurring expenses (2024). Rating 4.9 from about 2.7k. | [R]     |
| Design weakness         | No-account model is fast to start but ties identity to "who is who" picked by hand, which the 2024 request ("set their own identity") reflects.                                                            | [I]     |

### 4.4 Settle Up

| Aspect              | Finding                                                                                                                                                                                                                                 | Label   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Core                | Groups, transactions, incomes, recurring transactions, import from Splitwise. ([App Store](https://apps.apple.com/app/id737534985), [tips](https://settleup.io/tips))                                                                   | [V]     |
| Split methods       | Even, **weights** (default weight per member, e.g. 2 for a couple), multiple payers.                                                                                                                                                    | [V]     |
| Multi-currency      | All currencies with daily rates from a Yahoo service; the rate is visible on the transaction and **editable**; an edited rate is reused for later transactions until reset.                                                             | [V]     |
| Debt simplification | On by default, can be turned off per group to pay only direct debts.                                                                                                                                                                    | [V]     |
| Offline             | Works offline, syncs when back online.                                                                                                                                                                                                  | [V]     |
| Group management    | "Include this member in new transactions" switch keeps history when someone leaves; archive only when all debts are settled; only the owner restores.                                                                                   | [V]     |
| Sharing             | A browser link shows a group's balance without installing the app.                                                                                                                                                                      | [V]     |
| Pricing             | Premium (ads removed, receipt photos, recurring and future expenses, custom categories, Excel export, statistics): $3.99 monthly, $19.99 yearly; **Group Premium** one-time for everyone in a group ($5.99 a week to $149.99 lifetime). | [V] [F] |
| Privacy             | Privacy label says data may be used for tracking, analytics and advertising.                                                                                                                                                            | [V]     |
| Complaints          | Requests for fixed amounts that exclude a person and share adjustments, "developers would listen to this proposals" (2024); "the app looks a little dated" (2025).                                                                      | [R]     |

### 4.5 TravelSpend

| Aspect          | Finding                                                                                                                                                                 | Label   |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Core            | Travel budget tracker with spending charts; split bills, balances, settle debts. ([App Store](https://apps.apple.com/us/app/id1434284824))                              | [V]     |
| Budget          | User-set trip budget, visual spending against it.                                                                                                                       | [V]     |
| Multi-currency  | Any currency, converted automatically to a home currency.                                                                                                               | [V]     |
| Offline         | "Works offline".                                                                                                                                                        | [V]     |
| Collaboration   | Share a budget with friends and family; real-time sync.                                                                                                                 | [V]     |
| Pricing         | Free "forever" with unlimited expenses; Premium ($4.99, $24.99, lifetime $59.99) adds feed reordering and long-trip metrics.                                            | [V] [F] |
| Complaints      | Could not log in after changing phones and risked losing trip history (Sep review); crashes and slow support replies (Oct 2025); request for a quick-add option (2022). | [R]     |
| Design weakness | The budget is a single user-entered target; there is no source for the number and no per-category plan to compare with.                                                 | [D]     |

### 4.6 Wanderlog (budgeting and expenses)

| Aspect          | Finding                                                                                                                                                                                                                                         | Label |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Core            | Trip planner (itinerary, maps, reservations) with "Set budget, track expenses, and split bills with a group". ([feature page](https://wanderlog.com/travel-budget-expense-splitting-app), [App Store](https://apps.apple.com/app/id1476732439)) | [V]   |
| Expenses        | Add and edit expenses, including offline in the mobile apps; categories; breakdown by category and by day; foreign currency shown in home currency.                                                                                             | [V]   |
| Split           | Split with friends and see who owes whom; split types are not described.                                                                                                                                                                        | [V]   |
| Collaboration   | Real-time collaborative editing of the trip.                                                                                                                                                                                                    | [V]   |
| Pricing         | Free with Wanderlog Pro (annual and monthly plans); the listing names Google Maps export and Gmail linking as Pro, and does not say budgeting is Pro.                                                                                           | [V]   |
| Complaints      | A reviewer still kept "activities and costs in a Google sheets" (2022). Few reviews mention budgeting.                                                                                                                                          | [R]   |
| Design weakness | Budgeting is secondary to itinerary planning; settlement depth is not documented.                                                                                                                                                               | [I]   |

### 4.7 Other relevant product: none added

Settle Up's group-level one-time purchase and Tricount's bank integration were the only business models materially
different from Splitwise's. No other product added a capability Abhijatri should copy, so the list stays at six.

### 4.8 Bangladesh context

| Fact                                                                                                                                                                                                                                                     | Source                                                                                                                                              | Label |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Bangladesh handled about 8.61% of the world's daily mobile money transactions in 2024 and held about 238.68 million mobile money accounts in December 2024 (GSMA State of the Industry Report on Mobile Money 2025, reported with Bangladesh Bank data). | [The Business Standard, 24 Jul 2025](https://www.tbsnews.net/economy/bangladesh-handles-over-8-global-daily-mobile-money-transactions-2024-1196341) | [V]   |
| Group trips are settled by mobile money (bKash, Nagad) and cash; the existing Budget notice already says so.                                                                                                                                             | `workspace.py:313-316`                                                                                                                              | [V]   |
| Many destinations (hill tracts, Sundarbans, haor) have weak or no mobile data; the platform's performance budget targets a mid-range Android phone on 3G.                                                                                                | VUI Architecture 12; PF 19                                                                                                                          | [V]   |

None of the six competitors names bKash or Nagad, offers a Bangla interface according to their listings, or uses BDT as
anything more than one currency in a list. [I] (from the listings read; not every in-app language list was checked)

---

## 5. Comparative Evaluation Matrix

Scores are a judgement on a 1 to 5 scale from the sources above (5 = best). "?" means the sources do not say. The
Abhijatri column shows **today's implementation** and, after the arrow, the **target** of this design.

| Dimension                    | Splitwise                 | Tricount             | Splid             | Settle Up                       | TravelSpend      | Wanderlog | Abhijatri now → target                           |
| ---------------------------- | ------------------------- | -------------------- | ----------------- | ------------------------------- | ---------------- | --------- | ------------------------------------------------ |
| Ease of use (time to record) | 4, but free daily cap [R] | 5                    | 5                 | 4                               | 4                | 3         | 2 → 5                                            |
| Group management             | 5                         | 4 (50 people)        | 4                 | 5 (include in new transactions) | 3                | 3         | 3 (tour members) → 5                             |
| Split methods                | 5                         | 3 (equal, amounts)   | 4                 | 4 (weights, payers)             | 3                | ?         | 2 (equal, exact) → 5                             |
| Debt simplification          | 5 (optional)              | 3                    | 4                 | 5 (default on, optional)        | 3                | ?         | 3 (greedy) → 5 (exact ≤ 16)                      |
| Multi-currency               | 4 (conversion is Pro)     | 4 (daily rate)       | 4                 | 5 (editable rate)               | 4                | 3         | 1 (BDT only) → 3 (BDT ledger, frozen-rate entry) |
| Offline-first                | 3 (offline entry)         | 4 (data-loss report) | 5                 | 4                               | 4                | 4         | 1 (online only) → 4                              |
| Collaboration                | 5                         | 4                    | 3 (optional sync) | 4                               | 4                | 5         | 3 → 4                                            |
| Transparency (why do I owe)  | 3 (help page warns)       | 3                    | 3                 | 3                               | 3                | ?         | 2 → 5 (explanation per transfer)                 |
| Budget integration           | 2 (Pro charts)            | 1                    | 1                 | 2 (statistics, Premium)         | 4 (typed budget) | 3         | 1 → 5 (sourced estimate)                         |
| Travel suitability           | 3                         | 4                    | 4                 | 4                               | 5                | 4         | 3 → 5 (tour lifecycle, safety, itinerary)        |
| Bangladesh suitability       | 2                         | 2                    | 2                 | 2                               | 2                | 2         | 3 (BDT, bKash notice) → 5                        |
| Privacy                      | 3                         | 2 (tracking label)   | 4 (no account)    | 2 (tracking label)              | ?                | ?         | 4 → 5 (no ads, no tracking, no payment data)     |

How to read the privacy scores: only Tricount and Settle Up publish privacy labels that mention tracking or advertising
in the pages read. A "?" is not a criticism.

---

## 6. Competitor Weaknesses and Opportunities

### 6.1 Adopt

| What                                                                | From                  | Why                                              |
| ------------------------------------------------------------------- | --------------------- | ------------------------------------------------ |
| Equal, exact, percentage and share (weight) splits, multiple payers | Splitwise, Settle Up  | Table stakes. [V]                                |
| Debt simplification on by default, never changing anyone's total    | Settle Up, Splitwise  | Fewer bKash transfers, each with a fee. [V]      |
| "Include in new expenses" for people who left, history kept         | Settle Up, Tricount   | Exactly requirement A. [V]                       |
| Visible, editable exchange rate stored with the expense             | Settle Up             | Honest conversions. [V]                          |
| Offline entry with later sync                                       | All six               | Connectivity at Bangladeshi destinations. [V]    |
| No daily cap, no paywall on recording or settling                   | Tricount, TravelSpend | Splitwise's cap is the most cited complaint. [R] |

### 6.2 Improve on

| Weakness seen                                                           | Abhijatri improvement                                                                                                                                                                          |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Simplified debts confuse people (Splitwise help page) [D]               | Every suggested transfer has a paisa-exact "why" explanation; settlements can go to anyone, not only to the suggested person (fixes B3).                                                       |
| Unsynced offline data lost on update or reinstall (Tricount report) [R] | Visible "not yet saved to Abhijatri" count on every screen; storage persistence requested and its result shown honestly (PF 18.2); export of unsynced entries; a client id makes replays safe. |
| Budgets are a typed number (TravelSpend, Wanderlog) [D]                 | Planned budget comes from the tour's estimate range or a sourced, dated Cost Planner snapshot with its confidence label.                                                                       |
| Locked-out ex-members (Abhijatri B5)                                    | Former participants keep read access to their own balance and can record and confirm payments until settled.                                                                                   |
| Anyone can say "I paid you"                                             | Payer-recorded settlements wait for the receiver's confirmation (K6).                                                                                                                          |

### 6.3 Deliberately avoid

- **Moving or requesting money**, payment links that look like requests, or storing bKash numbers (SRS C3, C8). Users
  pay outside the app.
- **Ads, tracking SDKs or selling spending data.**
- **Receipt OCR in the MVP**: a heavy feature behind Splitwise's paywall that is not needed to split costs fairly. Plain
  photo attachment is enough (Phase 5).
- **Turning simplification off** in the MVP: Splitwise's help page shows that switching after payments causes confusion;
  explanations solve the same need.
- **Live currency feeds in the MVP**: domestic trips are BDT; a foreign feed adds a dependency and a privacy surface for
  little value.
- **A separate microservice or datastore** (VUI Architecture principle 5: modular monolith first).

### 6.4 Gaps nobody fills well

1. **Estimate to actual loop:** compare a sourced, per-category estimate with what the group actually spent, per
   category and per person.
2. **Bangla-first financial wording**, with Bangla digits and fixed terms.
3. **Trust in a group of strangers:** TourMate groups are verified adults who may not know each other; confirmation of
   settlements, an audit trail and dispute flags matter more than for friends.
4. **Optional, consented contribution of anonymised actual costs** to improve the planner's held-out validation
   (Cost-Planner 14), never automatic (Phase 5).

### 6.5 Positioning statement

> **For** travellers in Bangladesh, whether friends planning their own trip or a TourMate group of verified strangers,
> **the Cost Splitter is** a Bangla-first shared trip ledger **that** starts from an honest, sourced estimate, records
> spending even without a network, and shows exactly who owes whom and why. **Unlike** Splitwise, Tricount or
> TravelSpend, it has no expense cap or ads, settles in the way Bangladeshis actually pay (bKash, Nagad, cash) without
> ever touching the money, and measures the trip against a Cost Planner estimate rather than a number someone typed.

---

## 7. Abhijatri-Specific Product Requirements

IDs `CS-A1` and similar are requirement IDs of this design. The owner's approved decisions keep their own IDs `CS-01` to
`CS-05` (section 0). "VUI" means `Features/Verified Users Interface.md`.

### 7.1 Ledgers and participants (A)

The Cost Splitter is an **independent module**. Its unit is a **ledger** (খরচের খাতা): a shared expense group for one
trip. A ledger is either **standalone** (created by any Member) or **tour-linked** (created for a TourMate tour). Both
kinds use the same tables, service, engine, API and screens (CS-01; constraint 5). The only differences are listed in
7.1.3.

#### 7.1.1 Common rules

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CS-A1 | A ledger has a title (2 to 80 characters), optional start and end dates (Asia/Dhaka; required for the per-day budget basis), a budget plan (section 16), a currency (BDT) and a state (`OPEN`, `CLOSED`, `ARCHIVED`).                                                                                                                          |
| CS-A2 | Participants are either **members** (a registered Abhijatri account) or **placeholders** (a name only, for someone who has not joined yet). A placeholder can later be **claimed** by a registered Member through a personal invitation, which keeps all of its history.                                                                       |
| CS-A3 | **Companions** (named under-18 people travelling with a guardian, as in VUI decision Q3) can be participants whose shares are counted in the guardian's balance.                                                                                                                                                                               |
| CS-A4 | Contributions (paid), shares, confirmed settlements and outstanding balance are shown for every participant at all times.                                                                                                                                                                                                                      |
| CS-A5 | Joining after expenses exist: the newcomer is not added to earlier expenses. An earlier expense can include them only through its author's edit or an authorised correction (CS-02).                                                                                                                                                           |
| CS-A6 | Leaving: allowed with a non-zero balance. The participant becomes a **former participant**: not included in new expenses, still able to see the ledger summary, their own lines and their settlements, and to record or confirm settlements, until their confirmed balance is zero or 90 days after the ledger closes, whichever is later. [A] |
| CS-A7 | Account deletion: the participant row keeps all amounts and gets the neutral label "Former participant" (প্রাক্তন অংশগ্রহণকারী); the user link and name are removed. No balance changes.                                                                                                                                                       |
| CS-A8 | Closing: an organiser can close a ledger; a closed ledger is read-only except for settlement confirmation. Closing with non-zero balances needs confirmation and shows the remaining debts. Reopening is owner-only and logged.                                                                                                                |
| CS-A9 | Limits: 30 participants (placeholders and companions included); 20 open ledgers per Member; 5,000 expenses and 2,000 settlements per ledger.                                                                                                                                                                                                   |

#### 7.1.2 Roles

| Ledger role            | Standalone ledger                        | Tour-linked ledger                           |
| ---------------------- | ---------------------------------------- | -------------------------------------------- |
| **Owner**              | The Member who created it (transferable) | The tour's Creator                           |
| **Organiser**          | Members the owner appoints               | The tour's Co-organizers                     |
| **Participant**        | Members who accepted an invitation       | Approved tour members                        |
| **Former participant** | Left or removed                          | Left or removed from the tour                |
| Placeholder, Companion | Name-only rows, never log in             | Companions only (tours have no placeholders) |

#### 7.1.3 Standalone versus tour-linked

| Aspect              | Standalone (CS-01)                                                                                                                                                                                          | Tour-linked                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Who creates         | Any signed-in Member with a verified email address [A]                                                                                                                                                      | Created automatically in the same transaction as tour confirmation (VUI 13.1, AC-06) |
| Who joins           | Members with a personal or group invitation link from an organiser                                                                                                                                          | Approved tour members, mirrored from membership; no separate invitation              |
| Verification gate   | None beyond a Member account (no identity verification needed, because no strangers are matched)                                                                                                            | The tour's Verified Member and adult gates                                           |
| Placeholders        | Allowed                                                                                                                                                                                                     | Not allowed (TourMate's verification model); companions allowed                      |
| Membership changes  | In the ledger                                                                                                                                                                                               | Follow the tour (`member.joined`, `member.left`, `member.removed`)                   |
| Dates               | Optional, set by an organiser                                                                                                                                                                               | The tour's dates                                                                     |
| Budget plan default | None until set                                                                                                                                                                                              | The tour's range, basis per person per day (CS-05)                                   |
| Opens               | At creation                                                                                                                                                                                                 | At tour confirmation (Budget tab locked before)                                      |
| Linking             | A standalone ledger can later be linked to a tour the owner creates, only before that tour is confirmed and only if every ledger member is an approved tour member [A]. A tour-linked ledger never unlinks. |                                                                                      |

### 7.2 Expense management (B)

| ID    | Requirement                                                                                                                                                                                                                                                                                          |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CS-B1 | Add, edit, delete (soft) and restore expenses; list with filters by category, payer, participant and day.                                                                                                                                                                                            |
| CS-B2 | Fields: description (2 to 200 chars, NFC), amount (BDT, > 0, at most ৳10,00,000.00 per expense, 2 decimals), date incurred (Asia/Dhaka; within the ledger dates ± 7 days when dates are set), category (7.4), payers, participants and split, optional note (500 chars), optional receipt (Phase 5). |
| CS-B3 | Split methods: `EQUAL`, `EXACT`, `PERCENT`, `SHARES`; "custom" is `EXACT`. Default: equal among all participants included in new expenses.                                                                                                                                                           |
| CS-B4 | Multiple payers, each with an exact amount that adds up to the total. Default payer: the author.                                                                                                                                                                                                     |
| CS-B5 | A participant can pay without participating (zero or no share) and participate without paying.                                                                                                                                                                                                       |
| CS-B6 | Every change produces an immutable **expense revision** (before and after). Expense history is separate from settlement history (constraint 2) and visible to all participants.                                                                                                                      |
| CS-B7 | **Who can change an expense (CS-02).** The author can edit, delete and restore their own expense. Nobody else edits it directly. An organiser who needs to fix someone else's expense files a **correction** (7.2.1).                                                                                |
| CS-B8 | Any participant affected by an expense can flag it ("this looks wrong") with a reason. A flag never changes balances; it invites the author to edit or an organiser to request a correction.                                                                                                         |

#### 7.2.1 Authorised corrections (CS-02)

A correction is a proposed change to an expense that the requester did not author, with a **written justification** (10
to 500 characters, required).

| Step               | Rule                                                                                                                                                                                                                                                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who may request    | Owner or organisers. A participant can only flag (CS-B8).                                                                                                                                                                                                                                                                                            |
| Who authorises     | The expense's **author**. If the correction changes someone's payment or share, the author's approval is enough, because the author entered those amounts; everyone affected is notified and can flag the result.                                                                                                                                    |
| Author unavailable | If the author is a former participant, has deleted their account, or has not answered within 7 days, the correction can be authorised by the **owner plus one other organiser or affected participant** (two people, neither of them the requester). In a ledger with no second organiser, every participant whose balance changes must approve. [A] |
| States             | `PENDING` → `APPROVED` (applied in the same transaction as a new expense revision), `REJECTED`, `WITHDRAWN`, `EXPIRED` (30 days), `SUPERSEDED` (the expense changed in the meantime; the correction is based on a version).                                                                                                                          |
| Audit              | The correction, its justification, the approver and the resulting revision are kept; the revision points to the correction.                                                                                                                                                                                                                          |
| Notifications      | The author (to authorise), then everyone whose balance changes (result, with before and after).                                                                                                                                                                                                                                                      |
| Balances           | Nothing changes until the correction is approved.                                                                                                                                                                                                                                                                                                    |

### 7.3 Settlement engine (C)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CS-C1 | Confirmed balance per participant = paid − share + **confirmed** settlements sent − **confirmed** settlements received.                                                                                                                                                                                                                                                                                                                                                                    |
| CS-C2 | Creditors (balance > 0) and debtors (balance < 0) listed with amounts.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| CS-C3 | Suggested transfers minimise the number of transfers (exact for ≤ 16 non-zero balances, greedy otherwise) and never change anyone's balance. They are computed from confirmed balances only.                                                                                                                                                                                                                                                                                               |
| CS-C4 | Each suggestion and each balance has an explanation to the paisa.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| CS-C5 | Integer paisa only; no floating point in the server, the client or the database (constraint 7).                                                                                                                                                                                                                                                                                                                                                                                            |
| CS-C6 | Rounding: largest remainder with a rotating tie-break; each expense's shares add up exactly; the explanation names who got the extra paisa.                                                                                                                                                                                                                                                                                                                                                |
| CS-C7 | **Settlements (CS-03).** A settlement is recorded between any two participants for any positive amount. It is `PENDING` until the **receiving participant** confirms receipt. A pending settlement never reduces a confirmed balance and is never shown as paid: it appears as "Waiting for {name} to confirm" with the amount beside, not inside, the balance. When the receiver records "I received", that act is the receiver's confirmation and the settlement is `CONFIRMED` at once. |
| CS-C8 | A placeholder or companion cannot confirm. A settlement **to** a placeholder stays pending until the placeholder is claimed; a settlement to a companion goes to the guardian.                                                                                                                                                                                                                                                                                                             |
| CS-C9 | Overpaying (amount above the confirmed pair debt) needs explicit acknowledgement and creates a reverse balance once confirmed.                                                                                                                                                                                                                                                                                                                                                             |

### 7.4 Categories

The splitter uses the **planner's eight categories** so that a comparison is one to one (fixes B14):
`intercity_transport`, `accommodation`, `food`, `local_transport`, `entry_fee`, `guide_permit`, `activity`, `other`
(Cost-Planner 4). Labels come from the planner's bilingual labels. Legacy tour values map as in section 16.4.

### 7.5 Currency (E)

| ID    | Requirement                                                                                                                                                                                                                                                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CS-E1 | The ledger currency is **BDT**. Balances, transfers and comparisons are in BDT.                                                                                                                                                                                                             |
| CS-E2 | Phases 1 to 4 accept BDT only. Phase 5 accepts a foreign amount: original amount, ISO 4217 currency, minor-unit exponent, rate (BDT per unit), rate source (`manual` or a named reference) and the time the rate applied are stored; the BDT amount is computed once, half up to the paisa. |
| CS-E3 | A stored rate changes only when a person edits that expense (or an approved correction does); the change is an expense revision. No job re-converts.                                                                                                                                        |
| CS-E4 | A suggested reference rate is optional; the traveller's own rate wins.                                                                                                                                                                                                                      |

### 7.6 Offline (F) (CS-04)

| ID    | Requirement                                                                                                                                                                                        |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CS-F1 | Ledgers the member is authorised to see open offline from the last synced copy on the device, with its age shown.                                                                                  |
| CS-F2 | Offline: add expenses, edit and delete one's own expenses, record settlements, confirm or reject settlements addressed to oneself, flag expenses. All queue in an outbox marked "Waiting to sync". |
| CS-F3 | Idempotency: each create has a client id stored with a unique constraint, and each queued request a stable idempotency key; replays never duplicate.                                               |
| CS-F4 | Conflict detection: edits carry the expense version; an edit against a newer server version is never applied silently (constraint 4); the user sees both versions.                                 |
| CS-F5 | Recovery: unsynced items survive reloads and updates, can be exported and re-imported safely, and are never discarded without the user's confirmation.                                             |
| CS-F6 | Sync status is visible in every ledger screen: synced (time), waiting (count), syncing, needs attention (count), offline.                                                                          |
| CS-F7 | Online only: creating a ledger, invitations, participant management, corrections (request and approval), budget plan changes, closing and reopening.                                               |

### 7.7 Collaboration (G)

| ID    | Requirement                                                                                                                                                                  |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CS-G1 | All current participants see all expenses, balances, settlements and both histories of their ledger.                                                                         |
| CS-G2 | Roles as in 7.1.2; permissions in 14.2.                                                                                                                                      |
| CS-G3 | Writes are serialised per ledger; edits use optimistic versions.                                                                                                             |
| CS-G4 | Nobody changes another participant's financial records except through an authorised correction (CS-02), which is attributed, justified, audited and notified (constraint 1). |

### 7.8 Approved decisions applied

The open questions of the first revision are answered (section 0). CS-01 made standalone ledgers part of the MVP and the
module independent of TourMate; CS-02 replaced "organisers edit any expense" with authorised corrections; CS-03
confirmed receiver confirmation; CS-04 approved the device ledger cache; CS-05 made per person per day the default
budget basis with two alternatives.

### 7.9 Amendments to other documents (for the owner to apply)

| #    | Document and section                       | Current text                                                                                  | Amendment, following the approved decisions                                                                                                                         |
| ---- | ------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AM-1 | VUI 13.3.6                                 | "Expenses can be edited by their author until settled"                                        | Author edits own expense; others only through an authorised correction (CS-02); no per-expense "settled" state (B4).                                                |
| AM-2 | VUI 13.3.4                                 | "Members mark a balance as Settled themselves"                                                | Recorded settlements are pending until the receiver confirms (CS-03).                                                                                               |
| AM-3 | VUI 13.3.3                                 | "fewest possible transfers"                                                                   | Exact minimum up to 16 non-zero balances; fewest found by greedy above (13.7).                                                                                      |
| AM-4 | PF 11.3                                    | `NUMERIC(14,2)` for money                                                                     | Ledgers use integer minor units in `BIGINT` (as migration `0024` already does); the API adds decimal strings with a currency code. Record in `Decisions.md`.        |
| AM-5 | Offline guideline 2.1, Security 7.4        | IndexedDB list of allowed data                                                                | Add "ledgers the member may see, and their outbox", cleared at sign-out and when access ends (CS-04).                                                               |
| AM-6 | VUI step 5                                 | "Estimated budget per person, as a range in BDT"                                              | Per person per day by default; per person per trip or group per trip selectable (CS-05).                                                                            |
| AM-7 | VUI 13.1, 13.3; VUI Architecture 4 and 5.5 | Budget lives in the tours `workspace` module with `expenses`, `expense_shares`, `settlements` | The Budget tab shows the tour's linked ledger from the independent `ledgers` module; the tours module no longer owns money tables.                                  |
| AM-8 | `Features/Execution.md`                    | No step for a cost splitter                                                                   | Add a feature step "Cost Splitter (ledgers)" with this document as its specification, depending on Platform Foundation and accounts, and used by the TourMate step. |

---

## 8. UI/UX Specification

### 8.1 Design system rules applied

- **Theme:** the live palette of `Docs/Decisions.md` 2026-11-22: white and near-black with neutral greys, one
  grass-green accent (#3F7A2B light, #6FAF4F dark) for buttons, links and the current item; red only for errors and
  Delete; amber for warnings (offline, unsynced, pending). Design.md 2.1 and 2.2 are superseded and not used. [V]
- **Components:** shadcn/Radix primitives in `frontend/src/components/ui/` (`button`, `card`, `dialog` (native
  `<dialog>` since M1-02), `input`, `select`, `badge`, `separator`, `sonner`) and shared states in
  `components/common/StatusViews.tsx`. Lucide icons, no emoji (Design.md 1). [V]
- **Type:** Hind Siliguri titles, Noto Serif Bengali body, Inter only for Latin codes; Bangla digits in Bangla mode
  (M1-26). Amounts as `৳১,২০০.০০` / `৳1,200.00` via `formatNumber(value, language, 2)`; lakh grouping follows the locale
  formatter. [Rec]
- **Owe and owed** never by colour alone: "আপনি দেবেন / You owe", "আপনি পাবেন / You get back", plus an arrow icon.
- **Pending is never paid (constraint 3):** pending settlements use an amber clock icon and the words "Waiting for
  {name} to confirm"; they never use the green check, the word "paid" or "settled", and their amount is shown **beside**
  the confirmed balance, never subtracted from it.
- **Touch targets** 44 × 44 px; primary buttons pill-shaped (Design.md 5.1).
- **One set of screens for both ledger kinds** (constraint 5). The tour Budget tab and `/ledgers/:ledgerId` render the
  same `LedgerView`; only the header (tour name and link back to the tour, or the ledger title) and the participant
  management panel differ.
- **Fixed terms** (to add to `Docs/UI-Architecture.md` 1.1):

| English                       | Bangla                 | Rule                                                     |
| ----------------------------- | ---------------------- | -------------------------------------------------------- |
| Ledger (shared expense group) | খরচের খাতা             | One trip's shared expenses                               |
| Expense                       | খরচ                    | One recorded spending                                    |
| Paid by                       | পরিশোধ করেছেন          | Payer(s)                                                 |
| Split                         | ভাগ                    | How an expense is divided                                |
| You owe                       | আপনি দেবেন             | Confirmed balance negative                               |
| You get back                  | আপনি পাবেন             | Confirmed balance positive                               |
| Settle up                     | হিসাব মেটান            | Record a payment between two people                      |
| Settlement                    | পরিশোধ                 | A recorded payment                                       |
| Waiting for confirmation      | নিশ্চিতকরণের অপেক্ষায় | Pending settlement; never "paid"                         |
| Correction request            | সংশোধনের অনুরোধ        | An organiser's proposed change to someone else's expense |
| Planned budget                | পরিকল্পিত বাজেট        | Manual, tour range or Trip Brief snapshot                |
| Waiting to sync               | সিঙ্ক হওয়ার অপেক্ষায় | Item in the outbox                                       |

### 8.2 Navigation

| Route                                                                                  | Screen                                                                                                                                          |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/ledgers`                                                                             | Ledger list: all my ledgers, standalone and tour-linked, with my confirmed balance in each                                                      |
| `/ledgers/new`                                                                         | 2 Create ledger (standalone)                                                                                                                    |
| `/ledgers/join`                                                                        | Accept an invitation (token in the URL fragment)                                                                                                |
| `/ledgers/:ledgerId`                                                                   | 1 Dashboard (4 Overview and 8 Who owes whom as sections)                                                                                        |
| `/ledgers/:ledgerId/expenses/new`, `/expenses/:expenseId`, `/expenses/:expenseId/edit` | 5, 6, 10                                                                                                                                        |
| `/ledgers/:ledgerId/expenses/:expenseId/correction`                                    | Correction request (organisers) and review (approvers)                                                                                          |
| `/ledgers/:ledgerId/people`, `/people/:participantId`                                  | 3, 7                                                                                                                                            |
| `/ledgers/:ledgerId/settle`, `/settlements`                                            | 9, settlement history                                                                                                                           |
| `/ledgers/:ledgerId/plan`                                                              | 11                                                                                                                                              |
| `/ledgers/:ledgerId/sync`                                                              | 12                                                                                                                                              |
| `/tours/:publicId/budget`                                                              | The tour's Budget tab: renders `LedgerView` for the tour's ledger; its nested links go to `/ledgers/:ledgerId/...` with a "Back to tour" header |

The sidebar gains "খরচের খাতা / Ledgers" for signed-in Members (UI-Architecture 2.2).

```mermaid
flowchart TD
    L["Ledgers list"] --> N["Create ledger"]
    N --> I["Invite people"]
    L --> D["Ledger dashboard"]
    T["Tour workspace Budget tab"] --> D
    J["Invitation link"] --> D
    D --> A["Add expense"]
    A --> S["Split step"]
    S --> D
    D --> E["Expense details and history"]
    E --> ED["Edit (author)"]
    E --> CR["Request correction (organiser)"]
    CR --> RV["Author reviews correction"]
    D --> P["Participant balance"]
    D --> WO["Who owes whom"]
    WO --> ST["Record settlement"]
    ST --> CF["Receiver confirms"]
    D --> SH["Settlement history"]
    D --> BA["Budget versus actual"]
    D --> SY["Sync status"]
```

### 8.3 Screen 1: Ledger dashboard

| Item                                      | Specification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose                                   | One glance: total spent, my position, what needs my action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Layout (mobile)                           | Sticky header: ledger title (or tour name with "Back to tour"), sync chip (screen 12). **Action strip** when needed: "Dipu says they paid you ৳1,350.00 · Confirm / Not received"; "Nila asks to correct your expense 'Bus' · Review". Card **My balance**: confirmed amount ("You owe ৳1,350.00"), and under it, if any, "৳1,350.00 waiting for Anika to confirm"; button "Settle up". Card **Trip total** (spent, plan, progress bar to screen 11). **Who owes whom** (first 3 rows). **Recent expenses** (10 rows). Floating "Add expense" button above the safe area. |
| Layout (desktop ≥ 1024 px)                | Left 2/3 expense list with filters; right 1/3 My balance, action strip, Who owes whom, Budget card.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Primary action                            | Add expense.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Secondary                                 | Settle up, Budget versus actual, Settlement history, Participants, Invite (standalone, organisers), Close ledger (organisers).                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Empty                                     | "No expenses yet. Add the first one: the bus, the hotel, a meal." plus the notice "Abhijatri never moves money".                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Loading                                   | Skeleton cards; cached copy shown at once if present, with "Updating…".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Success                                   | Toast "Saved" or "Saved on this phone, will sync".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Error                                     | `StatusViews` error with retry; with a cache, keep showing it and an amber "Couldn't update. Showing the copy from 14:05."                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Locked (tour-linked, before confirmation) | "Opens when the tour is confirmed (N more tourmates needed)"; code `MODULE_LOCKED` (B11).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Mobile                                    | Thumb-reachable add button; virtualised list above 100 rows; tabular figures, right-aligned.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

### 8.4 Screen 2: Create ledger (standalone) and tour hand-off

| Item        | Specification                                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose     | Start a shared expense group without a TourMate tour (CS-01).                                                                                                                                                                                                                                                                                                                      |
| Layout      | Step 1: title (with examples "সিলেট ভ্রমণ"), optional dates. Step 2: people: add names now as placeholders (they can claim them later) and/or skip. Step 3: optional budget (basis selector defaulting to "per person per day", min and max), or "Use a saved Trip Brief", or "Later". Create. Then the invite sheet: "Copy invite link", "Share", personal links per placeholder. |
| Validation  | Title 2 to 80; end date not before start; per-day basis needs dates (inline message "Add dates to use a daily budget, or choose per trip").                                                                                                                                                                                                                                        |
| States      | Creating (button busy, idempotent); error with retry; `LEDGER_LIMIT` explains the 20-ledger limit.                                                                                                                                                                                                                                                                                 |
| Tour-linked | No create step: the ledger opens at confirmation. The first visit shows a one-time welcome sheet (what it does, "Abhijatri never moves money", "Set the budget" for organisers).                                                                                                                                                                                                   |
| Mobile      | One step per screen with a progress indicator; Back keeps entered data.                                                                                                                                                                                                                                                                                                            |

### 8.5 Screen 3: Participants and invitations

| Item                            | Specification                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Purpose                         | See who is in the ledger; organisers manage people.                                                                                                                                                                                                                                                                                                                                                                                                    |
| Layout                          | List: initial, first name, role badge, kind (Member, Not joined yet for placeholders, Companion under the guardian), status (Active, Left on date, Former participant), confirmed balance, "Included in new expenses" switch (organisers). Standalone: an **Invitations** panel (active links with uses and expiry, Revoke, New link, personal link per placeholder). Tour-linked: a note "People join through the tour" linking to the Tourmates tab. |
| Actions                         | Organisers: add placeholder or companion, switch inclusion, set default weight, remove (standalone; balance kept). Owner: appoint organisers, transfer ownership. Everyone: open a participant; leave the ledger.                                                                                                                                                                                                                                      |
| Errors                          | `FORBIDDEN`; `PARTICIPANT_INACTIVE`; `LEDGER_FULL`; `DUPLICATE_NAME` (#184).                                                                                                                                                                                                                                                                                                                                                                           |
| Accept screen (`/ledgers/join`) | Shows ledger title and inviter's first name only; "Join" (or "This is me: Mitu" when claiming a placeholder); invalid token shows one generic message. Signed-out visitors are sent to sign in and back.                                                                                                                                                                                                                                               |
| Mobile                          | Full-row switches; share sheet uses the Web Share API where available.                                                                                                                                                                                                                                                                                                                                                                                 |

### 8.6 Screen 4: Trip expense overview

| Item               | Specification                                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Purpose            | All expenses with totals by category, by day and by payer.                                                            |
| Layout             | Segmented control: By day / By category / By person. Totals card. Grouped list with sticky subheaders (Bangla dates). |
| Filters            | Category, payer, "includes me", flagged, under correction, waiting to sync, deleted (with restore for the author).    |
| Actions            | Open expense, add expense, export CSV (Phase 5).                                                                      |
| Empty after filter | "No expenses match these filters" with "Clear filters".                                                               |
| Mobile             | Filters in a bottom sheet; active filters as chips.                                                                   |

### 8.7 Screen 5: Add or edit expense

| Item                      | Specification                                                                                                                                                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose                   | Record spending in under 15 seconds (O-1).                                                                                                                                                                                                                                       |
| Layout                    | Amount first, large, `inputmode="decimal"`, Bangla or Latin digits, "৳" prefix. Description (recent suggestions). Category chips (8). Paid by (default me; "Several people" opens payer rows). Date (default today, Asia/Dhaka). Split summary "Equally among 6 · Change". Save. |
| Validation                | Amount > 0, ≤ 2 decimals, ≤ ৳10,00,000; description 2 to 200; payers add up; split valid. Errors under the field, focus to the first error, `aria-describedby`.                                                                                                                  |
| Edit (author only, CS-02) | Header "Edit expense", "Version 3 · last changed 14:05". Sends `expected_version`; on `409 STALE_VERSION` a sheet shows theirs and mine with "Keep theirs" and "Apply mine again".                                                                                               |
| Not the author            | No Edit button. Organisers see "Request a correction" (screen 5b); others see "Flag".                                                                                                                                                                                            |
| Delete (author)           | Confirmation with the balance impact ("Rafi's balance changes from +৳1,200 to ৳0"). Soft delete, restorable.                                                                                                                                                                     |
| Offline                   | Save works; "Saved on this phone, will sync"; the row carries "Waiting to sync".                                                                                                                                                                                                 |
| Mobile                    | Save button sticky above the keyboard; no horizontal scroll at 360 px.                                                                                                                                                                                                           |

#### Screen 5b: Correction request and review (CS-02)

| Item                                  | Specification                                                                                                                                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request (organiser)                   | The expense form prefilled with the current values; changed fields highlighted; a required **Reason** box (10 to 500 characters, "Explain why this is wrong, e.g. the receipt says ৳3,200"); a preview "If approved: Anika −৳400.00, Babu +৳100.00 …"; "Send to Anika for approval". Online only. |
| Review (author or fallback approvers) | Side by side: current and proposed; the reason; who asked; balance impact; buttons "Approve" and "Reject" (optional reason).                                                                                                                                                                      |
| States                                | Pending (amber "Correction requested by Nila" banner on the expense, visible to all); Approved (revision shown in history with the reason); Rejected; Superseded ("The expense changed; ask again"); Expired.                                                                                     |
| Errors                                | `CORRECTION_SUPERSEDED`, `FORBIDDEN` (self-approval), `TOO_SHORT`.                                                                                                                                                                                                                                |

### 8.8 Screen 6: Split configuration

| Item         | Specification                                                                                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose      | Choose who shares and how.                                                                                                                                                                                       |
| Layout       | Method tabs: Equal · Amounts · Percent · Shares. Rows: checkbox, name, input (hidden for Equal), computed share in BDT. Footer: running total ("৳4,800.00 of ৳4,800.00 ✓" or "৳200.00 left to assign" in amber). |
| Equal        | Checkboxes; footer shows per-person amount and who gets the extra paisa.                                                                                                                                         |
| Amounts      | BDT inputs; "Fill the rest equally".                                                                                                                                                                             |
| Percent      | Up to 2 decimals; must total 100.00%.                                                                                                                                                                            |
| Shares       | Integer steppers 0 to 99, default from each participant's weight.                                                                                                                                                |
| Interactions | Switching method keeps the included set; shares update live with the shared engine (10.1).                                                                                                                       |
| Errors       | Save disabled until valid; the message says exactly what is wrong.                                                                                                                                               |
| Mobile       | 44 px steppers; numeric keypad.                                                                                                                                                                                  |

### 8.9 Screen 7: Individual participant balance

| Item    | Specification                                                                                                                                                                                                                                                                           |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose | Explain one person's position.                                                                                                                                                                                                                                                          |
| Layout  | Header: name, confirmed balance. Equation card: Paid ৳4,800.00 − Share ৳2,850.00 + Confirmed sent ৳0.00 − Confirmed received ৳0.00 = +৳1,950.00. Below it, separately: "Waiting for confirmation: ৳1,350.00 from Dipu". Lists: expenses that make up the share; settlements (by state). |
| Actions | "Settle up with this person"; "Copy summary" (plain text for chat).                                                                                                                                                                                                                     |
| States  | Former participant badge; "Former participant" label after account deletion; "Not joined yet" for placeholders.                                                                                                                                                                         |
| Mobile  | Equation stacks vertically below 400 px.                                                                                                                                                                                                                                                |

### 8.10 Screen 8: Who owes whom

| Item    | Specification                                                                                                                                                                                                                                                                                                  |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose | The fewest payments that settle everyone, from confirmed balances.                                                                                                                                                                                                                                             |
| Layout  | Rows "Dipu → Anika ৳1,350.00", mine first; a line "3 payments settle everyone (minimum)" or "(fewest found)". Each row: "Why?" and, if it involves me, "Record payment". A row covered by a pending settlement shows "Waiting for Anika to confirm" with the clock icon and stays in the list until confirmed. |
| Why?    | Bottom sheet with the explanation of 13.6.                                                                                                                                                                                                                                                                     |
| Empty   | "Everyone is settled." Only when confirmed balances are all zero and nothing is pending; if something is pending: "Settled once 1 payment is confirmed".                                                                                                                                                       |
| Mobile  | Rows wrap; amounts never truncated.                                                                                                                                                                                                                                                                            |

### 8.11 Screen 9: Record settlement (CS-03)

| Item          | Specification                                                                                                                                                                                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Purpose       | Record a payment made outside Abhijatri.                                                                                                                                                                                                                                                                                             |
| Layout        | Toggle "I paid" / "I received". Person picker (participants including former ones; placeholders marked "can confirm after joining"). Amount (prefilled with the suggestion, editable). Method chips (bKash, Nagad, Rocket, Cash, Bank, Other: labels only). Note (140 chars, hint "Don't write account or PIN numbers"). Date. Save. |
| Rules shown   | "I paid" → "Anika will be asked to confirm. Until then your balance does not change." "I received" → "This confirms that you received the money." Above the confirmed debt: "This is ৳200.00 more than you owe Anika. Once confirmed, she will owe you ৳200.00."                                                                     |
| Receiver side | Action strip on the dashboard and a notification: "Dipu says they paid you ৳1,350.00 by bKash. Confirm / Not received".                                                                                                                                                                                                              |
| Notice        | The bilingual "Abhijatri never moves, holds or asks for money…" notice.                                                                                                                                                                                                                                                              |
| Offline       | Recording and answering work offline ("Waiting to sync").                                                                                                                                                                                                                                                                            |
| Errors        | `SELF`, `LEDGER_CLOSED`, `OVERPAY_NOT_ACKNOWLEDGED`, `LOOKS_LIKE_ACCOUNT_NUMBER`.                                                                                                                                                                                                                                                    |

### 8.12 Screen 10: Expense details and history; settlement history

| Item                                               | Specification                                                                                                                                                                                                           |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expense details                                    | Amount, description (with `lang`), category, date, payers, split table (method, inputs, shares, extra-paisa note), author, receipt (Phase 5), flag and correction banners.                                              |
| Expense history tab                                | Revisions only: "Created by Anika", "Edited by Anika: amount ৳2,400.00 → ৳2,600.00", "Corrected (requested by Nila, approved by Anika): reason …". Expandable before and after.                                         |
| Settlement history (separate screen, constraint 2) | `/ledgers/:id/settlements`: every settlement with its own timeline (Recorded by Dipu · Confirmed by Anika, or Rejected with reason), filters Pending / Confirmed / Rejected / Voided. Never mixed into expense history. |
| Actions                                            | Edit and Delete (author), Request correction (organisers), Flag, Restore (author).                                                                                                                                      |
| States                                             | Deleted: grey banner "Deleted by Rafi on 15 Jan", excluded from totals.                                                                                                                                                 |
| Errors                                             | `NOT_FOUND` for anything outside the ledger.                                                                                                                                                                            |

### 8.13 Screen 11: Budget versus actual (CS-05)

| Item                       | Specification                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose                    | Compare the plan with actual spending (section 16).                                                                                                                                                                                                                                                                                                                                                                                           |
| Plan settings (organisers) | Source: "Enter a budget" / "Use a saved Trip Brief" / "Use the tour's budget" (tour-linked). Basis selector: **Per person per day** (default) · Per person per trip · Whole group per trip. Min and max BDT. People the plan is for (default: people sharing costs). Plain-language preview: "৳2,500 to ৳3,000 per person per day = ৳45,000 to ৳54,000 for 6 people over 3 days".                                                             |
| Comparison                 | Source line (for Trip Briefs: brief title, `planner-rules-1.0.0`, priced date, confidence label). Summary: planned range in all three bases, actual (group total, average per person per trip and per day, mine), remaining against the high and low end, status (below, within, above). With a Trip Brief: category table (planned expected, actual, difference, bar). Warnings: party size or dates differ, catalogue changed, demo prices. |
| Actions                    | Organisers: change plan; "Recalculate in the planner" opens `/planner` prefilled (the planner makes a new brief; nothing is estimated here).                                                                                                                                                                                                                                                                                                  |
| Empty                      | "No budget set." with "Set a budget" (organisers) and a link to the planner.                                                                                                                                                                                                                                                                                                                                                                  |
| Chart                      | Horizontal bars per category (planned range as a band, actual as a bar), values printed beside each bar, readable without colour.                                                                                                                                                                                                                                                                                                             |
| Mobile                     | Table becomes one card per category.                                                                                                                                                                                                                                                                                                                                                                                                          |

### 8.14 Screen 12: Offline and synchronisation status (CS-04)

| Item            | Specification                                                                                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header chip     | `Synced 14:05` (grey) · `Offline` (amber) · `3 waiting` (amber) · `Syncing…` · `1 needs attention` (red). Text plus icon.                                                                                                                                     |
| Sync screen     | Last sync; storage persistence (granted or not, PF 18.2); outbox items with state (Waiting, Sending, Needs attention, Sent) and actions Retry, View, Discard (with confirmation; never deletes server data); "Sync now"; "Export unsynced entries"; "Import". |
| Needs attention | The server's reason in the interface language and the fix ("This expense changed: compare", "Anika already confirmed this payment").                                                                                                                          |
| Empty           | "Everything is saved to Abhijatri."                                                                                                                                                                                                                           |

---

## 9. User Journeys

### 9.1 Journey 1: friends start a standalone ledger (CS-01)

1. Nila (a Member, not verified) opens Ledgers → New: "সিলেট ভ্রমণ", 5 to 8 February, adds placeholders Mitu and Sajid,
   sets ৳2,000 to ৳3,000 per person per day.
2. She copies the invite link into the friends' Messenger group. Mitu signs in, opens the link, taps "This is me: Mitu"
   and claims the placeholder; Sajid does the same with his personal link.
3. Expenses Nila recorded for "Mitu" before she joined now appear in Mitu's own balance; nothing is re-entered.

### 9.2 Journey 2: record a bus fare on the road, offline (CS-04)

```mermaid
sequenceDiagram
    actor Anika
    participant UI as Ledger view (PWA)
    participant IDB as IndexedDB outbox
    participant API as FastAPI /api/v1
    Anika->>UI: Add expense ৳3600, Bus, equal among 4
    UI->>UI: Validate, compute shares locally (900.00 each)
    UI->>IDB: Store op with client_id and idempotency key
    UI-->>Anika: Saved on this phone, will sync
    Note over UI: Chip shows 1 waiting
    UI->>API: (later, online) POST /ledgers/{id}/expenses with the same key
    API-->>UI: 201 expense, seq 42
    UI->>IDB: Mark op sent, update cached ledger
    UI-->>Anika: Chip shows Synced 09:12
```

### 9.3 Journey 3: settle up by bKash (CS-03)

1. Dipu's dashboard: "You owe ৳1,350.00"; Who owes whom: "Dipu → Anika ৳1,350.00".
2. Dipu pays Anika by bKash outside Abhijatri, taps "Record payment", picks bKash, saves.
3. Dipu's card still says "You owe ৳1,350.00" with "৳1,350.00 waiting for Anika to confirm" under it. Anika gets "Dipu
   says they paid you ৳1,350.00 by bKash".
4. Anika taps Confirm. Both confirmed balances update; the row leaves Who owes whom; the settlement history shows
   "Recorded by Dipu · Confirmed by Anika".

### 9.4 Journey 4: an organiser fixes a wrong amount (CS-02)

1. Babu entered the hotel as ৳4,800; the receipt in the chat says ৳4,200. Nila (organiser) opens the expense, taps
   "Request a correction", changes the amount and writes the reason.
2. Babu gets "Nila asks to correct your expense 'Hotel'", sees both versions and the reason, and approves.
3. The expense gets revision 3 "Corrected", which names Nila, Babu and the reason; everyone whose balance moved is
   notified with before and after.

### 9.5 Journey 5: compare with the plan after a tour (CS-05)

1. Before the tour, Anika made a Trip Brief in the Cost Planner (4 people, standard tier, expected ৳36,560).
2. On confirmation, the tour's ledger opens with the tour's range (per person per day). Anika switches the plan to her
   Trip Brief.
3. After the trip, Budget versus actual shows, for example, actual ৳38,900 against expected ৳36,560 and each category
   inside, above or below its planned range (illustrative figures).

### 9.6 Journey 6: a tourmate leaves halfway

Babu leaves the tour on day 2 (safe checkout). In the ledger he becomes a former participant: not included in new
expenses, still sees his confirmed balance (+৳750.00) and can confirm Chandni's payment to him.

---

## 10. System Architecture

### 10.1 Principles

1. **An independent module in the same service.** The Cost Splitter is a new backend package `backend/app/ledgers/`
   inside the FastAPI modular monolith and a new frontend area `frontend/src/features/ledgers/`. It owns its tables and
   exposes a service interface; no other module reads or writes them (the module rule of VUI Architecture 4). Same
   Supabase Postgres; Redis is not used for ledger data. No new service, datastore or library. (CS-01)
2. **TourMate is an optional client of the module.** The tours module calls `ledgers.tour_link` on confirmation and on
   membership changes, and the tour's Budget tab renders the shared ledger components. The ledger module never imports
   tour internals; it receives what it needs through a small adapter interface. (CS-01, constraint 5)
3. **One engine.** Split allocation, balances, transfer minimisation and budget comparison live in
   `backend/app/ledgers/engine.py`, a pure module with no database, web or network import (like `app/planner/engine.py`,
   PLN-E01-07), and a TypeScript port `frontend/src/features/ledgers/engine.ts`. Both run the same JSON vectors
   (`backend/tests/ledger_examples.json`).
4. **The server is the source of truth.** Device numbers are labelled provisional until synced.
5. **The planner is read, never re-run** (constraint 6; section 16).

### 10.2 High-level architecture

Boxes marked NEW are proposed; the rest exist.

```mermaid
flowchart LR
    subgraph Client["PWA (existing: React 18, Vite, Workbox)"]
        LP["features/ledgers pages: list, create, ledger view (NEW)"]
        TB["Tour Budget tab renders LedgerView (existing tab, NEW content)"]
        ENGC["features/ledgers/engine.ts (NEW)"]
        STORE["features/ledgers/offlineStore.ts (NEW)"]
        IDB[("IndexedDB abhijatri-offline v4 (existing DB, NEW stores)")]
        APIL["api/ledgers.ts (NEW)"]
        LP --> ENGC
        TB --> LP
        LP --> STORE
        STORE --> IDB
        LP --> APIL
        STORE --> APIL
    end
    subgraph Server["FastAPI /api/v1 (existing)"]
        LR["ledgers/routes.py (NEW)"]
        LS["ledgers/service.py (NEW)"]
        LE["ledgers/engine.py (NEW, pure)"]
        LPOL["ledgers/policy.py (NEW)"]
        TL["ledgers/tour_link.py adapter (NEW)"]
        TOURS["tours module (existing)"]
        IDEM["idempotency.py (existing)"]
        PB["planner/briefs.py (existing, read only)"]
        NOTI["notify outbox (existing, new templates)"]
        AUD["audit_events (existing)"]
        LR --> LS
        LR --> IDEM
        LS --> LE
        LS --> LPOL
        LS --> PB
        LS --> NOTI
        LS --> AUD
        TOURS -->|"confirmation, member joined or left"| TL
        TL --> LS
    end
    DB[("Supabase Postgres: ledger tables owned by ledgers module")]
    APIL -->|"HTTPS, cookie session, CSRF, Idempotency-Key"| LR
    LS --> DB
```

### 10.3 Frontend component architecture

| Unit                                                                      | Responsibility                                                                                                                                                                                                                                                                                                        | Status            |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `features/ledgers/routes.tsx`                                             | Routes of section 8.2 (lazy chunk)                                                                                                                                                                                                                                                                                    | NEW               |
| `features/ledgers/LedgerListPage.tsx`, `CreateLedgerPage.tsx`             | `/ledgers`, `/ledgers/new` (standalone)                                                                                                                                                                                                                                                                               | NEW               |
| `features/ledgers/LedgerView.tsx`                                         | Dashboard and nested screens for one ledger id; used by `/ledgers/:ledgerId` **and** by the tour Budget tab                                                                                                                                                                                                           | NEW               |
| `features/ledgers/components/*`                                           | `ExpenseForm`, `SplitEditor`, `BalanceList`, `TransferList`, `TransferWhySheet`, `SettlementForm`, `PendingSettlements`, `ExpenseDetail`, `ExpenseHistory`, `SettlementHistory`, `CorrectionForm`, `CorrectionReview`, `ParticipantsPanel`, `InvitePanel`, `PlanComparison`, `PlanSettings`, `SyncChip`, `SyncScreen` | NEW               |
| `features/ledgers/money.ts`                                               | Decimal text (Bangla or Latin digits) to integer paisa; formatting via `utils/format.ts`                                                                                                                                                                                                                              | NEW               |
| `features/ledgers/engine.ts`                                              | Allocation, balances, transfers, explanations                                                                                                                                                                                                                                                                         | NEW               |
| `features/ledgers/offlineStore.ts`, `useLedger.ts`                        | Cache, outbox, flush, conflicts; data hook                                                                                                                                                                                                                                                                            | NEW               |
| `api/ledgers.ts`                                                          | Typed calls; stable idempotency keys supplied by the caller (fixes B2)                                                                                                                                                                                                                                                | NEW               |
| `pages/ToursPage.tsx` `BudgetTab`                                         | Replaced by `<LedgerView ledgerId={tour.ledger_id} context="tour" />`                                                                                                                                                                                                                                                 | Existing, changed |
| `components/common/StatusViews.tsx`, `components/ui/*`, `utils/format.ts` | Shared states, primitives, number and date formatting                                                                                                                                                                                                                                                                 | Existing          |

State: component state plus the `useLedger` hook; no new state library.

### 10.4 Backend service architecture

| Unit                                  | Responsibility                                                                                                                                | Status                |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `ledgers/models.py`                   | Tables of section 11                                                                                                                          | NEW                   |
| `ledgers/schemas.py`                  | Pydantic request and response models; unknown fields refused                                                                                  | NEW                   |
| `ledgers/routes.py`                   | `/ledgers/*`, `/ledger-invitations/*`                                                                                                         | NEW                   |
| `ledgers/service.py`                  | Transactions, locking, validation, revisions, corrections, settlements, events                                                                | NEW                   |
| `ledgers/engine.py`                   | Pure calculations                                                                                                                             | NEW                   |
| `ledgers/policy.py`                   | `can(ledger_role, action)`                                                                                                                    | NEW                   |
| `ledgers/invitations.py`              | Link and personal invitations, placeholder claim                                                                                              | NEW                   |
| `ledgers/tour_link.py`                | Adapter: `open_for_tour(tour)`, `sync_member(tour_id, user_id, state)`, `role_for(tour_id, user_id)`; the only file that knows tour roles     | NEW                   |
| `ledgers/plan.py`                     | Budget basis and Trip Brief snapshot (reads `planner/briefs.py`)                                                                              | NEW                   |
| `tours/service.py`                    | Calls `tour_link.open_for_tour` inside the confirmation transaction and `sync_member` inside membership transactions                          | Existing, hooks added |
| `tours/routes.py` budget routes       | `GET /tours/{id}/budget` returns `{ledger_id}` plus summary; old write routes delegate to `ledgers.service` for one release, then are removed | Existing, changed     |
| `tours/workspace.py` budget functions | Removed after migration                                                                                                                       | Existing, retired     |
| `notify/registry.py`                  | `ledger.*` templates                                                                                                                          | Existing, extended    |
| Jobs                                  | Nightly invariant check; correction expiry                                                                                                    | Existing runner       |

### 10.5 Component interaction: add an expense (online)

```mermaid
sequenceDiagram
    participant C as Client
    participant R as ledgers/routes.py
    participant I as idempotency
    participant S as ledgers/service.py
    participant E as ledgers/engine.py
    participant DB as Postgres
    participant N as notify outbox
    C->>R: POST /ledgers/{id}/expenses (Idempotency-Key, client_id)
    R->>I: claim(scope, LEDGER_EXPENSE_CREATE, key)
    alt replay
        I-->>R: stored 201 body
        R-->>C: 201 Idempotent-Replayed true
    else first time
        R->>S: add_expense(viewer, ledger_id, body)
        S->>DB: SELECT ledger FOR UPDATE
        S->>DB: check participant, client_id unique
        S->>E: allocate(amount, method, entries, rotation)
        E-->>S: shares, extra paisa owner
        S->>DB: INSERT expense, payers, shares, revision 1, ledger event
        S->>DB: UPDATE ledger seq
        S->>N: enqueue ledger.expense_added (digest)
        S-->>R: expense and ledger summary
        R->>I: store response
        R-->>C: 201
    end
```

### 10.6 Component interaction: tour confirmation opens a linked ledger

```mermaid
sequenceDiagram
    participant T as tours/service.py
    participant TL as ledgers/tour_link.py
    participant S as ledgers/service.py
    participant DB as Postgres
    T->>DB: lock tour row, set CONFIRMED (existing transaction)
    T->>TL: open_for_tour(tour)
    TL->>S: create_ledger(kind TOUR, tour_id, title, dates, plan from tour range)
    S->>DB: INSERT ledger, participants from approved members
    T->>DB: commit (one transaction, AC-06 still holds)
    Note over T,TL: later, member joins or leaves
    T->>TL: sync_member(tour_id, user_id, ACTIVE or LEFT)
    TL->>S: add_participant or end_participation
```

### 10.7 Data flow: expense creation to settlement

```mermaid
flowchart TD
    A["Expense input: amount text, payers, split"] --> B["Parse decimal text to paisa (no float)"]
    B --> C["Allocate shares (largest remainder, rotating tie-break)"]
    C --> D["Persist expense, payers, shares and revision; deferred triggers check sums"]
    D --> F["Confirmed balance = paid - share + confirmed sent - confirmed received"]
    F --> G["Minimise transfers (exact up to 16, else greedy)"]
    G --> H["Suggested transfers with explanations (not stored)"]
    H --> I["Member pays outside Abhijatri (bKash, Nagad, cash)"]
    I --> J["Settlement recorded: PENDING"]
    J --> K{"Receiver confirms?"}
    K -->|"yes"| L["CONFIRMED: counts in balances"]
    K -->|"no"| M["REJECTED: never counted"]
    L --> F
```

### 10.8 Authentication and authorisation

- **Authentication:** member session cookies, `X-CSRF-Token` on writes, API-proxied Supabase Auth (API 1.1, 1.2).
  Standalone ledgers need a signed-in Member with a verified email address. Tour-linked ledgers additionally need the
  tour's existing gates, checked by `tour_link.role_for`.
- **Authorisation:** every call resolves the viewer's participant row in that ledger and checks
  `ledgers.policy.can(role, action)` (14.2). Someone who is not a participant gets `404 NOT_FOUND`, never `403`.
- **Feature flags:** `ledgers` (standalone) and the existing `tours_budget` (tour-linked) can be rolled out separately.

### 10.9 Currency conversion

Phases 1 to 4: none (BDT only). Phase 5: `engine.convert(original_minor, exponent, rate) -> paisa` (Decimal, half up)
with user-entered rates; an optional reference-rate table only after the owner picks a source (U-4). Nothing re-converts
stored expenses.

### 10.10 Notifications

Outbox and template registry, Bangla and English, in-app by default:

| Event                          | To                                           | When                                                                     | Batching                                      |
| ------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------- |
| `ledger.invited`               | Invited Member                               | Personal invitation                                                      | Immediate                                     |
| `ledger.expense_added`         | Participants in the split, not the author    | New expense                                                              | Digest, at most one per ledger per 30 minutes |
| `ledger.expense_changed`       | Participants whose share or payment changed  | Author's edit, delete, restore                                           | Digest                                        |
| `ledger.correction_requested`  | Author (or the fallback approvers)           | Correction filed                                                         | Immediate                                     |
| `ledger.correction_decided`    | Requester and everyone whose balance changes | Approved, rejected, expired                                              | Immediate                                     |
| `ledger.settlement_to_confirm` | Receiver                                     | Pending settlement                                                       | Immediate, reminder after 3 days              |
| `ledger.settlement_answered`   | Recorder and payer; a cancel request and its answer go only to the other side of the payment | Confirmed, rejected, cancelled, or a cancel request made, withdrawn or declined | Immediate                                     |
| `ledger.expense_flagged`       | Author and organisers                        | Flag raised                                                              | Immediate                                     |
| `ledger.reminder_unsettled`    | Debtors                                      | 3 and 14 days after the end date while the confirmed balance is negative | Once each                                     |

### 10.11 Logging, auditing and error handling

Traceability (constraint 1) is kept in three separate places (constraint 2):

| Record                     | Holds                                                                                                                                                   | Visible to                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `ledger_expense_revisions` | Every version of every expense, with actor, reason and, for corrections, the correction id                                                              | Participants                                                    |
| `ledger_settlement_events` | Every state change of every settlement (recorded, confirmed, rejected, voided), with actor and note                                                     | Participants                                                    |
| `ledger_events`            | Append-only change feed for everything (also ledger settings, participants, invitations, plan, corrections), numbered by `seq`; used for sync and audit | Participants (as an activity feed); operators only in aggregate |

Staff have no routine access; break-glass reads (VUI 16.3 pattern) go to `audit_events` with a reason. Logs carry
request id, route, status, latency and ledger id, never names, descriptions, notes or amounts with names. Errors use the
bilingual error body (API 2); invariant failures are `500` plus an operations alert.

---

## 11. Database and ER Design

### 11.1 Approach

Postgres (Supabase) with Alembic migration `0026_ledgers` (next after `0025_planner_catalogue`). The `ledgers` module
owns **new tables with a `ledger_` prefix**; the tour budget tables of migration `0024` (`expenses`, `expense_shares`,
`expense_history`, `settlements`) are migrated into them and dropped one release later (11.9). This gives the
independent module its own schema (CS-01) instead of hanging standalone ledgers off tour tables.

All tables: UUID primary keys `gen_random_uuid()` (except `ledger_events`), `created_at`, `updated_at`, **RLS enabled
with no `anon` or `authenticated` grants** (the API uses its service role and enforces `can()`; VUI Architecture 5).
Enumerations are text with CHECK constraints, as in existing tables. Money is `BIGINT` paisa (11.3).

### 11.2 Entities

#### `ledgers` — conceptual "TripExpenseGroup"

| Column                                                                                              | Type                                                      | Rule                                                                                                        |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `id`                                                                                                | uuid PK                                                   |                                                                                                             |
| `kind`                                                                                              | text                                                      | `STANDALONE`, `TOUR`                                                                                        |
| `tour_id`                                                                                           | uuid FK `tours.id` ON DELETE RESTRICT, NULL               | Unique where not null; required when `kind = TOUR`, null otherwise                                          |
| `title`                                                                                             | text                                                      | 2 to 80 characters                                                                                          |
| `start_date`, `end_date`                                                                            | date NULL                                                 | `end_date >= start_date`; both or neither                                                                   |
| `currency`                                                                                          | char(3)                                                   | `'BDT'` (CHECK until Phase 5)                                                                               |
| `state`                                                                                             | text                                                      | `OPEN`, `CLOSED`, `ARCHIVED`                                                                                |
| `owner_participant_id`                                                                              | uuid NULL (FK added after participants exist, deferrable) |                                                                                                             |
| `seq`                                                                                               | bigint                                                    | Incremented on every change; drives sync                                                                    |
| `version`                                                                                           | int                                                       | Optimistic lock for ledger settings                                                                         |
| `budget_basis`                                                                                      | text NULL                                                 | `PER_PERSON_PER_DAY` (default when a manual budget is set), `PER_PERSON_PER_TRIP`, `GROUP_PER_TRIP` (CS-05) |
| `budget_min_paisa`, `budget_max_paisa`                                                              | bigint NULL                                               | Manual budget range in the chosen basis; `max >= min > 0`                                                   |
| `budget_party_size`                                                                                 | int NULL                                                  | People the plan is for; default = participants sharing costs                                                |
| `plan_source`                                                                                       | text NULL                                                 | `MANUAL`, `TOUR_RANGE`, `TRIP_BRIEF`                                                                        |
| `plan_snapshot`                                                                                     | jsonb NULL                                                | Copy of the brief's `estimate` (section 16); no notes or contacts                                           |
| `plan_brief_id`, `plan_rules_version`, `plan_catalogue_version`, `plan_linked_by`, `plan_linked_at` | NULL                                                      | Provenance of the snapshot (no FK to the brief)                                                             |
| `closed_at`, `closed_by`                                                                            | NULL                                                      |                                                                                                             |

CHECK: `(kind = 'TOUR') = (tour_id IS NOT NULL)`; `budget_basis IS NULL OR budget_min_paisa IS NOT NULL`;
`budget_basis <> 'PER_PERSON_PER_DAY' OR start_date IS NOT NULL` is enforced in the service with a clear error (dates
can be set later). Index: unique `(tour_id)` where not null.

#### `ledger_participants` — "ExpenseParticipant"

| Column                        | Type                                        | Rule                                                                                                     |
| ----------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `id`                          | uuid PK                                     |                                                                                                          |
| `ledger_id`                   | uuid FK ON DELETE CASCADE                   |                                                                                                          |
| `kind`                        | text                                        | `MEMBER`, `PLACEHOLDER`, `COMPANION`                                                                     |
| `user_id`                     | uuid FK `users.id` ON DELETE SET NULL, NULL | Set for `MEMBER`; null for placeholders, companions and deleted accounts                                 |
| `role`                        | text                                        | `OWNER`, `ORGANISER`, `PARTICIPANT` (members only)                                                       |
| `responsible_participant_id`  | uuid FK self NULL                           | Required for `COMPANION`                                                                                 |
| `label`                       | text                                        | Display name snapshot (first name); "Former participant" after account deletion                          |
| `position`                    | int                                         | Join order; used by the tie-break                                                                        |
| `default_weight`              | int                                         | 1 to 99, default 1                                                                                       |
| `include_in_new`              | bool                                        | Default true; false after leaving                                                                        |
| `joined_at`, `left_at`        | timestamptz                                 |                                                                                                          |
| `claimed_from_placeholder_at` | timestamptz NULL                            | Set when a Member claims a placeholder row                                                               |
| `external_ref`                | text NULL                                   | `tour_member:<uuid>` for tour-linked rows; the module stores the reference, not a foreign key into tours |

Constraints: unique `(ledger_id, user_id)` where `user_id` not null; unique `(ledger_id, position)`; CHECK
`kind = 'COMPANION'` ⇔ `responsible_participant_id IS NOT NULL`; CHECK `kind <> 'MEMBER' OR role IS NOT NULL`; exactly
one `OWNER` per ledger (partial unique index on `(ledger_id) WHERE role = 'OWNER' AND left_at IS NULL`).

#### `ledger_invitations` (standalone ledgers only)

| Column                       | Type                      | Rule                                                                                                            |
| ---------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `id`                         | uuid PK                   |                                                                                                                 |
| `ledger_id`                  | uuid FK ON DELETE CASCADE |                                                                                                                 |
| `kind`                       | text                      | `LINK` (anyone with it, up to `max_uses`), `PERSONAL` (one Member, optionally claiming a placeholder)           |
| `token_hash`                 | bytea                     | SHA-256 of a 32-byte random token; the token is shown once and sent only in request bodies (API 1 secrets rule) |
| `placeholder_participant_id` | uuid NULL                 | For a personal invitation that claims a placeholder                                                             |
| `invitee_user_id`            | uuid NULL                 | For a personal invitation to a known Member                                                                     |
| `max_uses`, `uses`           | int                       | `LINK` default 30; `PERSONAL` 1                                                                                 |
| `expires_at`                 | timestamptz               | Default 7 days                                                                                                  |
| `revoked_at`, `created_by`   |                           |                                                                                                                 |

#### `ledger_expenses` — "Expense"

| Column                                                                                             | Type                                    | Rule                                                               |
| -------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------ |
| `id`                                                                                               | uuid PK                                 |                                                                    |
| `ledger_id`                                                                                        | uuid FK ON DELETE CASCADE               |                                                                    |
| `client_id`                                                                                        | uuid NULL                               | Unique `(ledger_id, client_id)`: permanent duplicate guard (CS-F3) |
| `author_participant_id`                                                                            | uuid FK participants ON DELETE RESTRICT |                                                                    |
| `description`                                                                                      | text                                    | 2 to 200, NFC                                                      |
| `amount_paisa`                                                                                     | bigint                                  | `> 0` and `<= 100000000`                                           |
| `category`                                                                                         | text                                    | 8 planner categories + 5 legacy values                             |
| `incurred_on`                                                                                      | date                                    |                                                                    |
| `split_method`                                                                                     | text                                    | `EQUAL`, `EXACT`, `PERCENT`, `SHARES`                              |
| `rotation`                                                                                         | int                                     | Tie-break offset = ledger `seq` at creation                        |
| `note`                                                                                             | text NULL                               | ≤ 500                                                              |
| `original_amount_minor`, `original_currency`, `original_exponent`, `fx_rate`, `fx_source`, `fx_at` | NULL (Phase 5)                          | `fx_rate NUMERIC(20,10) > 0`; all or none                          |
| `receipt_object`                                                                                   | text NULL (Phase 5)                     | Private storage key; refused by the API until receipt upload ships (#185) |
| `flag_state`                                                                                       | text NULL                               | `OPEN`, `RESOLVED`                                                 |
| `version`                                                                                          | int                                     | Starts at 1; +1 per revision                                       |
| `deleted_at`, `deleted_by_participant_id`                                                          | NULL                                    | Soft delete                                                        |

Index: `(ledger_id, deleted_at, incurred_on)`.

#### `ledger_expense_payers`

`(expense_id FK CASCADE, participant_id FK RESTRICT)` PK, `amount_paisa bigint > 0`. Deferred constraint trigger: sum
equals the expense amount.

#### `ledger_expense_shares` — "ExpenseSplit"

`(expense_id FK CASCADE, participant_id FK RESTRICT)` PK, `share_paisa bigint >= 0`, `input_value numeric(9,2) NULL`
(percent, weight or exact BDT, per method). Deferred constraint trigger: sum equals the expense amount (same function as
today's `expense_shares_add_up`).

#### `ledger_expense_revisions` — expense history

| Column                 | Type                      | Rule                                                                                                    |
| ---------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------- |
| `id`                   | uuid PK                   |                                                                                                         |
| `expense_id`           | uuid FK ON DELETE CASCADE |                                                                                                         |
| `version`              | int                       | Unique `(expense_id, version)`                                                                          |
| `action`               | text                      | `CREATED`, `EDITED`, `DELETED`, `RESTORED`, `CORRECTED`                                                 |
| `actor_participant_id` | uuid                      |                                                                                                         |
| `correction_id`        | uuid NULL                 | Set when `action = CORRECTED`                                                                           |
| `snapshot`             | jsonb                     | The full expense after the change (amount, payers, shares, method, inputs, category, date, description) |
| `created_at`           | timestamptz               |                                                                                                         |

Before/after is the pair of consecutive versions. Append-only (trigger rejects update and delete).

#### `ledger_corrections` — authorised corrections (CS-02)

| Column                        | Type        | Rule                                                                    |
| ----------------------------- | ----------- | ----------------------------------------------------------------------- |
| `id`                          | uuid PK     |                                                                         |
| `expense_id`                  | uuid FK     |                                                                         |
| `base_version`                | int         | Expense version the change is based on                                  |
| `requested_by_participant_id` | uuid        | Owner or organiser                                                      |
| `justification`               | text        | 10 to 500 characters, required                                          |
| `changes`                     | jsonb       | Proposed fields in the create-expense shape                             |
| `state`                       | text        | `PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `EXPIRED`, `SUPERSEDED` |
| `approval_rule`               | text        | `AUTHOR` or `FALLBACK` (7.2.1)                                          |
| `expires_at`                  | timestamptz | 30 days                                                                 |

#### `ledger_correction_approvals`

`(correction_id, participant_id)` PK, `decision` (`APPROVE`, `REJECT`), `reason` NULL, `decided_at`. CHECK the approver
is not the requester (enforced in the service).

#### `ledger_settlements` — "Settlement"

| Column                                        | Type             | Rule                                                             |
| --------------------------------------------- | ---------------- | ---------------------------------------------------------------- |
| `id`                                          | uuid PK          |                                                                  |
| `ledger_id`                                   | uuid FK CASCADE  |                                                                  |
| `client_id`                                   | uuid NULL        | Unique `(ledger_id, client_id)`                                  |
| `from_participant_id`, `to_participant_id`    | uuid FK RESTRICT | CHECK different                                                  |
| `amount_paisa`                                | bigint > 0       |                                                                  |
| `state`                                       | text             | `PENDING`, `CONFIRMED`, `REJECTED`, `VOIDED`                     |
| `recorded_by_participant_id`                  | uuid             |                                                                  |
| `confirmed_by_participant_id`, `confirmed_at` | NULL             | Must equal the receiver (or the guardian for a companion)        |
| `method_label`                                | text NULL        | `BKASH`, `NAGAD`, `ROCKET`, `CASH`, `BANK`, `OTHER`; labels only |
| `note`                                        | text NULL ≤ 140  | 11+ consecutive digits refused (account-number guard)            |
| `paid_on`                                     | date             |                                                                  |
| `version`                                     | int              |                                                                  |

CHECK: `state <> 'CONFIRMED' OR confirmed_by_participant_id IS NOT NULL`. Index `(ledger_id, state)`.

#### `ledger_settlement_events` — settlement history (separate from expense history, constraint 2)

`id`, `settlement_id` FK, `action` (`RECORDED`, `CONFIRMED`, `REJECTED`, `VOID_REQUESTED`, `VOID_WITHDRAWN`,
`VOID_DECLINED`, `VOIDED`), `actor_participant_id`, `reason` NULL, `created_at`. Append-only.

#### `ledger_events` — "ExpenseAuditLog" and sync feed

`id bigint identity` PK, `ledger_id` FK, `seq bigint` (unique per ledger), `kind` (e.g. `expense.created`,
`correction.approved`, `settlement.confirmed`, `participant.left`, `plan.changed`), `actor_participant_id` NULL,
`subject_id` NULL, `payload jsonb` (ids, amounts, versions; no free text), `created_at`. Append-only.

#### Sync metadata

No per-device table. Sync uses `ledgers.seq`, `ledger_events.seq`, row `version`s, `client_id`s and the existing
`request_idempotency` table; the device keeps its own outbox (section 15).

#### `ledger_reference_rates` (Phase 5, only if U-4 is decided)

`(currency, on_date, source)` PK, `bdt_per_unit numeric(20,10)`, `fetched_at`.

#### `ExpenseCategory`

Not a table: the planner's fixed category list with bilingual labels (`GET /planner/rules`, `categories`). One list for
planner and splitter.

### 11.3 Monetary precision

- `BIGINT` paisa everywhere; per-expense cap 10^8 paisa and the ledger caps keep every sum far below the `bigint` and
  JavaScript safe-integer limits. Percentages are integer basis points.
- Python: `int` in the engine; `Decimal` only for parsing text, planner strings and Phase 5 rates. TypeScript: integer
  paisa `number`s.
- Parsing (fixes B1): accept `"1200"`, `"1200.5"`, `"1,200.50"`, `"1,20,000.50"`, `"১২০০.৫০"`; refuse more than 2
  decimals (`TOO_PRECISE`), exponents, negatives and non-numbers. Commas only as thousands (`123,456`) or lakh
  (`12,34,567`) grouping, so the last group always has three digits: `"12,34"`, `"5,50"` and `"1,00"` are
  `INVALID_VALUE`, never whole taka (issue #119, 20 Dec 2026).
- API: every amount as `{ "amount": "1200.50", "currency": "BDT" }` plus `*_paisa` (AM-4).

### 11.4 Historical integrity, soft delete and membership history

- Expenses are soft-deleted and restorable; each change is a revision. Settlements are never deleted: they are voided or
  rejected, each step a settlement event.
- Payers, shares and settlements reference **participants** with `ON DELETE RESTRICT`. Account deletion sets
  `user_id = NULL` and replaces the label; no money row changes (fixes B6).
- A placeholder claimed by a Member keeps its row id, so every historical line stays attached.
- Hard deletion only with the ledger at the end of its retention period [A, U-6].

### 11.5 Idempotency

The 72-hour `Idempotency-Key` replay (`request_idempotency`) on every write, plus a permanent `client_id` unique
constraint on expense and settlement creates. New `idempotency.Endpoint` names: `LEDGER_CREATE`,
`LEDGER_EXPENSE_CREATE`, `LEDGER_EXPENSE_EDIT`, `LEDGER_SETTLEMENT_CREATE`, `LEDGER_SETTLEMENT_ANSWER`,
`LEDGER_CORRECTION_CREATE`, `LEDGER_CORRECTION_ANSWER`, `LEDGER_INVITATION_ACCEPT`, `LEDGER_PLAN`. The existing
`TOUR_EXPENSE` stays for the alias route until it is removed.

### 11.6 Transactions and concurrency

- Every ledger write runs in one transaction that first takes `SELECT … FROM ledgers WHERE id = :id FOR UPDATE`: writes
  are serialised per ledger and `seq` is totally ordered.
- Lock order: tour row (only membership transactions, which already lock it), then ledger row, then expense or
  settlement rows. Ledger writes never lock a tour row, so no deadlock with tour transactions.
- Edits, corrections and settlement answers carry versions; a mismatch is `409 STALE_VERSION` (edits) or moves a
  correction to `SUPERSEDED`.
- Deferred triggers check payer and share sums at commit.

### 11.7 ER diagram

```mermaid
erDiagram
    TOURS |o--o| LEDGERS : "optional link"
    LEDGERS ||--|{ LEDGER_PARTICIPANTS : "has"
    USERS |o--o{ LEDGER_PARTICIPANTS : "is"
    LEDGER_PARTICIPANTS |o--o{ LEDGER_PARTICIPANTS : "guardian of"
    LEDGERS ||--o{ LEDGER_INVITATIONS : "invites by"
    LEDGERS ||--o{ LEDGER_EXPENSES : "contains"
    LEDGER_EXPENSES ||--|{ LEDGER_EXPENSE_PAYERS : "paid by"
    LEDGER_EXPENSES ||--|{ LEDGER_EXPENSE_SHARES : "split into"
    LEDGER_EXPENSES ||--|{ LEDGER_EXPENSE_REVISIONS : "versions"
    LEDGER_EXPENSES ||--o{ LEDGER_CORRECTIONS : "corrected by"
    LEDGER_CORRECTIONS ||--o{ LEDGER_CORRECTION_APPROVALS : "decided by"
    LEDGER_PARTICIPANTS ||--o{ LEDGER_EXPENSE_PAYERS : "pays"
    LEDGER_PARTICIPANTS ||--o{ LEDGER_EXPENSE_SHARES : "owes"
    LEDGERS ||--o{ LEDGER_SETTLEMENTS : "records"
    LEDGER_PARTICIPANTS ||--o{ LEDGER_SETTLEMENTS : "sends or receives"
    LEDGER_SETTLEMENTS ||--|{ LEDGER_SETTLEMENT_EVENTS : "history"
    LEDGERS ||--o{ LEDGER_EVENTS : "change feed"

    LEDGERS {
        uuid id PK
        text kind
        uuid tour_id FK
        text title
        date start_date
        date end_date
        text state
        bigint seq
        text budget_basis
        bigint budget_min_paisa
        bigint budget_max_paisa
        text plan_source
        jsonb plan_snapshot
    }
    LEDGER_PARTICIPANTS {
        uuid id PK
        uuid ledger_id FK
        text kind
        uuid user_id FK
        text role
        uuid responsible_participant_id FK
        text label
        int position
        int default_weight
        bool include_in_new
        timestamptz left_at
    }
    LEDGER_INVITATIONS {
        uuid id PK
        uuid ledger_id FK
        text kind
        bytea token_hash
        uuid placeholder_participant_id
        timestamptz expires_at
    }
    LEDGER_EXPENSES {
        uuid id PK
        uuid ledger_id FK
        uuid client_id
        uuid author_participant_id FK
        bigint amount_paisa
        text category
        date incurred_on
        text split_method
        int rotation
        int version
        timestamptz deleted_at
    }
    LEDGER_EXPENSE_PAYERS {
        uuid expense_id PK
        uuid participant_id PK
        bigint amount_paisa
    }
    LEDGER_EXPENSE_SHARES {
        uuid expense_id PK
        uuid participant_id PK
        bigint share_paisa
        numeric input_value
    }
    LEDGER_EXPENSE_REVISIONS {
        uuid id PK
        uuid expense_id FK
        int version
        text action
        uuid correction_id
        jsonb snapshot
    }
    LEDGER_CORRECTIONS {
        uuid id PK
        uuid expense_id FK
        int base_version
        text justification
        jsonb changes
        text state
    }
    LEDGER_CORRECTION_APPROVALS {
        uuid correction_id PK
        uuid participant_id PK
        text decision
    }
    LEDGER_SETTLEMENTS {
        uuid id PK
        uuid ledger_id FK
        uuid from_participant_id FK
        uuid to_participant_id FK
        bigint amount_paisa
        text state
        uuid confirmed_by_participant_id
        text method_label
        uuid client_id
    }
    LEDGER_SETTLEMENT_EVENTS {
        uuid id PK
        uuid settlement_id FK
        text action
        uuid actor_participant_id
    }
    LEDGER_EVENTS {
        bigint id PK
        uuid ledger_id FK
        bigint seq
        text kind
        jsonb payload
    }
```

### 11.8 Validation rules (database and service)

| Rule                                                                | Where                                                                                |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Payers and shares add up to the amount                              | Deferred triggers                                                                    |
| Amount `> 0`, ≤ 10^8 paisa; shares ≥ 0; payers > 0                  | CHECK                                                                                |
| Settlement parties differ; confirmed settlements name the confirmer | CHECK                                                                                |
| Confirmer is the receiver (or guardian of a companion receiver)     | Service, tested                                                                      |
| Correction approver is not the requester; author or fallback rule   | Service, tested                                                                      |
| Shares only for participants of the same ledger                     | Service (composite FK `(ledger_id, participant_id)` on a unique key of participants) |
| Revisions, settlement events and ledger events append-only          | Triggers                                                                             |
| `client_id` unique per ledger                                       | Unique index                                                                         |

### 11.9 Migration of the existing tour budget (`0026_ledgers`)

1. Create the new tables.
2. For every tour with `confirmed_at`, insert a `ledgers` row (`kind TOUR`, title and dates from the tour,
   `plan_source TOUR_RANGE`, `budget_basis PER_PERSON_PER_DAY` with the tour's min and max × 100 when set).
3. Insert participants from `tour_members` (all states; role from the tour role; `left_at` from membership end;
   `position` by join time).
4. Copy `expenses` → `ledger_expenses` (same ids; `split_method EXACT` unless shares differ by at most 1 paisa, then
   `EQUAL`; `rotation 0`; `incurred_on` = Dhaka date of `created_at`), `paid_by` → one payer row, `expense_shares` →
   shares, `expense_history` → revisions (versions numbered in time order).
5. Copy `settlements` → `ledger_settlements` as `CONFIRMED`, confirmer = the receiver, with a `RECORDED` and a
   `CONFIRMED` settlement event marked `migrated` (they were counted before; CS-03 applies to new settlements).
6. One `ledger.migrated` event per ledger; set `seq`.
7. Verify per ledger that the old and new balances are identical; abort the migration otherwise.
8. Switch reads and writes to the `ledgers` module in the same release; old tables become read-only and are dropped one
   release later.

---

## 12. API Specifications

### 12.1 Conventions (inherited)

Base `/api/v1`; JSON UTF-8; UUIDs; UTC timestamps, Asia/Dhaka dates; bilingual error body (API 2);
`Cache-Control: no-store` on every ledger route; member session cookie and `X-CSRF-Token` on writes; `Idempotency-Key`
(UUID) on every write, **stable across retries of one user action** (fixes B2); unknown fields refused with
`422 VALIDATION_FAILED` / `UNKNOWN_FIELD`. A caller who is not a participant (current or former, as allowed) gets
`404 NOT_FOUND`. Methods stay within the CORS list (`GET`, `POST`, `PUT`, `PATCH`; API 1.2), so delete and restore are
`PATCH` actions, as in today's tour route.

**One API for both ledger kinds** (CS-01, constraint 5). Tour-linked ledgers are reached through the same
`/ledgers/{ledger_id}` routes; the tour only tells the client which ledger is its own. **No endpoint estimates costs**:
`/planner/*` and `/trip-briefs/*` are unchanged (constraint 6).

### 12.2 Endpoint list

| Method and path                                                                     | Purpose                                                                                                | Who                                               |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `POST /ledgers`                                                                     | Create a standalone ledger                                                                             | Member (verified email)                           |
| `GET /ledgers?state=&after=&limit=`                                                 | My ledgers (both kinds), newest activity first                                                         | Member                                            |
| `GET /ledgers/{ledger_id}`                                                          | Summary: participants, confirmed balances, pending settlements, transfers, totals, plan summary, `seq` | Participant, former participant (limited)         |
| `PATCH /ledgers/{ledger_id}`                                                        | Title, dates, owner transfer (standalone)                                                              | Owner, organiser (title, dates)                   |
| `POST /ledgers/{ledger_id}/close`, `/reopen`                                        | Close or reopen                                                                                        | Organiser / owner                                 |
| `POST /ledgers/{ledger_id}/participants`                                            | Add a placeholder or companion                                                                         | Organiser                                         |
| `PATCH /ledgers/{ledger_id}/participants/{participant_id}`                          | Role (standalone), `include_in_new`, `default_weight`, remove (standalone)                             | Organiser; owner for roles                        |
| `POST /ledgers/{ledger_id}/invitations`                                             | Create a link or personal invitation (standalone)                                                      | Organiser                                         |
| `PATCH /ledgers/{ledger_id}/invitations/{invitation_id}`                            | Revoke                                                                                                 | Organiser                                         |
| `POST /ledger-invitations/preview`                                                  | Ledger title and inviter's first name for a token (body), nothing else                                 | Member                                            |
| `POST /ledger-invitations/accept`                                                   | Join, or claim a placeholder                                                                           | Member                                            |
| `GET /ledgers/{ledger_id}/expenses?after=&limit=&category=&payer=&include_deleted=` | Paged list                                                                                             | Participant                                       |
| `POST /ledgers/{ledger_id}/expenses`                                                | Create                                                                                                 | Participant                                       |
| `GET /ledgers/{ledger_id}/expenses/{expense_id}`                                    | Details, payers, shares, revisions, corrections                                                        | Participant                                       |
| `PATCH /ledgers/{ledger_id}/expenses/{expense_id}`                                  | Author's edit, delete, restore                                                                         | Author only                                       |
| `POST /ledgers/{ledger_id}/expenses/{expense_id}/flag`                              | Flag or resolve a flag                                                                                 | Affected participant / author, organiser          |
| `POST /ledgers/{ledger_id}/expenses/{expense_id}/corrections`                       | Request a correction with justification                                                                | Organiser                                         |
| `POST /ledgers/{ledger_id}/corrections/{correction_id}/answer`                      | Approve, reject, withdraw                                                                              | Author or fallback approvers; requester withdraws |
| `GET /ledgers/{ledger_id}/participants/{participant_id}/balance`                    | Breakdown and explanation                                                                              | Participant                                       |
| `POST /ledgers/{ledger_id}/settlements`                                             | Record a settlement                                                                                    | Participant                                       |
| `POST /ledgers/{ledger_id}/settlements/{settlement_id}/answer`                      | Confirm, reject (receiver); void (recorder); keep (answer to a cancel request)                         | As stated                                         |
| `GET /ledgers/{ledger_id}/settlements?state=`                                       | Settlement list with its own history                                                                   | Participant                                       |
| `PUT /ledgers/{ledger_id}/plan`                                                     | Set manual budget and basis, or link a Trip Brief snapshot, or use the tour range                      | Organiser                                         |
| `GET /ledgers/{ledger_id}/plan/comparison`                                          | Planned versus actual                                                                                  | Participant                                       |
| `GET /ledgers/{ledger_id}/changes?after_seq=`                                       | Sync feed                                                                                              | Participant, former participant                   |
| `GET /tours/{public_id}/budget`                                                     | **Existing route, changed:** `{ ledger_id, locked, summary }` for the tour's ledger                    | Tour member                                       |
| `POST /tours/{public_id}/expenses`, `PATCH …/expenses/{id}`, `POST …/settlements`   | **Existing routes, deprecated:** delegate to the ledger service for one release, then removed          | Tour member                                       |

### 12.3 `POST /ledgers` (standalone)

Request:

```json
{
  "title": "সিলেট ভ্রমণ, বন্ধুরা",
  "start_date": "2027-02-05",
  "end_date": "2027-02-08",
  "placeholders": [{ "label": "Mitu" }, { "label": "Sajid" }],
  "plan": {
    "source": "MANUAL",
    "basis": "PER_PERSON_PER_DAY",
    "min": "2000.00",
    "max": "3000.00"
  }
}
```

Response `201` with `Location: /api/v1/ledgers/{id}`: the ledger summary, the creator as `OWNER`, placeholders as
participants. Errors: `422 VALIDATION_FAILED` (`title`, `end_date` `BEFORE_START`, `plan.max` `BELOW_MINIMUM`,
`plan.basis` `DATES_REQUIRED` when per-day basis has no dates), `409 LEDGER_LIMIT` (20 open), `403 EMAIL_NOT_VERIFIED`.

### 12.4 Invitations

`POST /ledgers/{id}/invitations` `{ "kind": "LINK", "max_uses": 10, "expires_in_days": 7 }` or
`{ "kind": "PERSONAL", "placeholder_participant_id": "p-mitu" }` →
`201 { "invitation_id": "…", "token": "<43 base64url chars>", "expires_at": "…" }`. The **token is returned once** and
is never stored in plain form. The share link is `https://app.<domain>/ledgers/join#<token>`: the fragment is not sent
to servers or logs, and the page posts the token in the body (API 1 secrets rule).

`POST /ledger-invitations/accept` `{ "token": "…" }` →
`200 { ledger_id, participant_id, claimed_placeholder: true|false }`. Errors: `404 INVITATION_INVALID` (unknown,
expired, revoked or used up; one code so tokens cannot be probed), `409 ALREADY_PARTICIPANT`, `409 LEDGER_FULL`,
`409 LEDGER_CLOSED`, `429 RATE_LIMITED` (10 accept attempts per hour per member). Tour-linked ledgers refuse invitations
(`409 TOUR_LEDGER_USES_TOUR_MEMBERSHIP`).

### 12.5 `POST /ledgers/{ledger_id}/expenses`

Request:

```json
{
  "client_id": "6b0b2c7e-3d0e-4b8e-9a51-1d7c6f1f2a90",
  "description": "ঢাকা থেকে কক্সবাজার বাস",
  "amount": "3600.00",
  "currency": "BDT",
  "category": "intercity_transport",
  "incurred_on": "2027-01-14",
  "payers": [{ "participant_id": "p-anika", "amount": "3600.00" }],
  "split": {
    "method": "EQUAL",
    "entries": [
      { "participant_id": "p-anika" },
      { "participant_id": "p-babu" },
      { "participant_id": "p-chandni" },
      { "participant_id": "p-dipu" }
    ]
  },
  "note": null
}
```

`split.entries[].value` is required for `EXACT` (decimal BDT string), `PERCENT` (2 places, total `"100.00"`) and
`SHARES` (integer 0 to 99). `payers` defaults to the author with the full amount.

Response `201`:

```json
{
  "expense": {
    "id": "e-91c…",
    "client_id": "6b0b2c7e-…",
    "version": 1,
    "description": "ঢাকা থেকে কক্সবাজার বাস",
    "category": "intercity_transport",
    "category_label": {
      "bn": "আন্তঃজেলা যাতায়াত",
      "en": "Intercity transport"
    },
    "amount": { "amount": "3600.00", "currency": "BDT" },
    "amount_paisa": 360000,
    "incurred_on": "2027-01-14",
    "payers": [{ "participant_id": "p-anika", "name": "Anika", "amount_paisa": 360000 }],
    "split": {
      "method": "EQUAL",
      "extra_paisa_to": [],
      "shares": [
        { "participant_id": "p-anika", "name": "Anika", "share_paisa": 90000 },
        { "participant_id": "p-babu", "name": "Babu", "share_paisa": 90000 },
        {
          "participant_id": "p-chandni",
          "name": "Chandni",
          "share_paisa": 90000
        },
        { "participant_id": "p-dipu", "name": "Dipu", "share_paisa": 90000 }
      ]
    },
    "author_is_you": true,
    "created_at": "2027-01-14T03:12:09Z"
  },
  "ledger": {
    "seq": 42,
    "my_confirmed_balance_paisa": 270000,
    "total_paisa": 360000
  }
}
```

Errors:

| HTTP | `code`                                                      | Examples                                                                                                                                                                                                                                                   |
| ---- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 422  | `VALIDATION_FAILED`                                         | `amount` `TOO_PRECISE` / `OUT_OF_RANGE` / `REQUIRED`; `payers` `MUST_ADD_UP`; `split.entries` `MUST_ADD_UP` / `EMPTY`; `receipt_object` `NOT_SUPPORTED` (until receipt upload ships, #185); `split.entries[2].participant_id` `PARTICIPANT_INACTIVE`; `incurred_on` `OUT_OF_RANGE`; `category` `INVALID_VALUE`; `UNKNOWN_FIELD` |
| 200  | (success)                                                   | Same `client_id` and same body: stored expense with `duplicate_recovered: true`                                                                                                                                                                            |
| 409  | `DUPLICATE_CLIENT_ID`                                       | Same `client_id`, different body                                                                                                                                                                                                                           |
| 409  | `IDEMPOTENCY_KEY_REUSED`, `IDEMPOTENCY_REQUEST_IN_PROGRESS` | API 3                                                                                                                                                                                                                                                      |
| 409  | `LEDGER_CLOSED`                                             |                                                                                                                                                                                                                                                            |
| 409  | `MODULE_LOCKED`                                             | Tour-linked ledger before confirmation (replaces `CHAT_LOCKED`, B11)                                                                                                                                                                                       |
| 404  | `NOT_FOUND`                                                 | Not a participant                                                                                                                                                                                                                                          |
| 429  | `RATE_LIMITED`                                              | Section 14.6                                                                                                                                                                                                                                               |

### 12.6 `PATCH /ledgers/{ledger_id}/expenses/{expense_id}` (author only)

Body: any create field plus required `expected_version`; or `{ "expected_version": 3, "delete": true }`; or
`{ "expected_version": 4, "restore": true }`. Response `200`:
`{ expense, ledger, changed_balances: [{ participant_id, before_paisa, after_paisa }] }`. Errors: `409 STALE_VERSION`
with `current`; `403 NOT_AUTHOR` with the hint "Ask the author or request a correction" (bilingual);
`409 LEDGER_CLOSED`; validation as 12.5.

### 12.7 Corrections (CS-02)

`POST /ledgers/{id}/expenses/{eid}/corrections`:

```json
{
  "base_version": 3,
  "justification": "বাসের টিকিট ৩৬০০ নয়, ৩২০০ টাকা ছিল। রসিদ চ্যাটে দেওয়া আছে।",
  "changes": {
    "amount": "3200.00",
    "payers": [{ "participant_id": "p-anika", "amount": "3200.00" }]
  }
}
```

Response `201`:
`{ correction: { id, state: "PENDING", approval_rule: "AUTHOR", approvers_needed: [{ participant_id: "p-anika" }], preview: { changed_balances: [...] } } }`.
The preview is computed by the engine but nothing is applied.

`POST /ledgers/{id}/corrections/{cid}/answer` `{ "decision": "APPROVE" | "REJECT" | "WITHDRAW", "reason": "…" }`. When
the approval rule is met, the change is applied in the same transaction (new revision `CORRECTED` pointing to the
correction) and notifications go out. Errors: `403 FORBIDDEN` (not an approver, or the requester approving their own
request), `409 CORRECTION_SUPERSEDED` (expense version moved on), `409 INVALID_TRANSITION`, `422 VALIDATION_FAILED`
(`justification` `TOO_SHORT`).

### 12.8 Settlements (CS-03)

`POST /ledgers/{id}/settlements`:

```json
{
  "client_id": "c1f3…",
  "direction": "PAID",
  "counterparty_id": "p-anika",
  "amount": "1350.00",
  "method_label": "BKASH",
  "paid_on": "2027-01-17",
  "note": null,
  "acknowledge_overpay": false
}
```

`PAID`: the viewer paid the counterparty → `PENDING`. `RECEIVED`: the viewer received from the counterparty; this is the
receiver's own confirmation → `CONFIRMED`. Organisers may record between two others with `from_participant_id` and
`to_participant_id` → always `PENDING`.

Response `201`:
`{ "settlement": { "id": "s-…", "state": "PENDING", "from": {...}, "to": {...}, "amount_paisa": 135000, "method_label": "BKASH" }, "ledger": { "seq": 57, "my_confirmed_balance_paisa": -135000, "my_pending_outgoing_paisa": 135000 } }`.

Note that the confirmed balance is unchanged by a pending settlement; the pending amount is reported separately
(constraint 3).

`POST …/settlements/{sid}/answer` `{ "answer": "CONFIRM" | "REJECT" | "VOID" | "KEEP", "expected_version": 1, "reason":
"…" }`: `CONFIRM`/`REJECT` only by the receiver (or a companion receiver's guardian), only from `PENDING`, also on a
closed ledger; `VOID` by the recorder from `PENDING`, or by the payer **and** receiver agreeing from `CONFIRMED` (a
confirmed payment cannot be undone by one side, except when the other side has no account); `KEEP` withdraws (the person
who asked) or declines (the other side) an open cancel request. Errors: `403 FORBIDDEN`, `409 INVALID_TRANSITION`, `409 STALE_VERSION`, `422 VALIDATION_FAILED`
(`counterparty_id` `SELF`, `amount` `TOO_PRECISE`, `note` `LOOKS_LIKE_ACCOUNT_NUMBER`), `409 OVERPAY_NOT_ACKNOWLEDGED`
with `{ owed_paisa }`.

### 12.9 `GET /ledgers/{ledger_id}`

```json
{
  "ledger": {
    "id": "l-…",
    "kind": "TOUR",
    "tour_public_id": "T7K2QX",
    "title": "Cox's Bazar",
    "state": "OPEN",
    "seq": 57,
    "start_date": "2027-01-14",
    "end_date": "2027-01-16",
    "currency": "BDT"
  },
  "you": {
    "participant_id": "p-dipu",
    "role": "PARTICIPANT",
    "confirmed_balance_paisa": -135000,
    "pending_outgoing_paisa": 135000,
    "pending_incoming_paisa": 0
  },
  "participants": [
    {
      "id": "p-anika",
      "label": "Anika",
      "kind": "MEMBER",
      "role": "OWNER",
      "active": true,
      "paid_paisa": 480000,
      "share_paisa": 285000,
      "confirmed_sent_paisa": 0,
      "confirmed_received_paisa": 0,
      "confirmed_balance_paisa": 195000,
      "pending_incoming_paisa": 135000
    }
  ],
  "transfers": [{ "from": "p-chandni", "to": "p-anika", "amount_paisa": 60000 }],
  "transfers_optimal": true,
  "pending_settlements": [
    {
      "id": "s-…",
      "from": "p-dipu",
      "to": "p-anika",
      "amount_paisa": 135000,
      "state": "PENDING"
    }
  ],
  "open_corrections": 0,
  "totals": { "spent_paisa": 1090000, "expense_count": 4, "flagged": 0 },
  "plan": {
    "source": "TRIP_BRIEF",
    "basis": "GROUP_PER_TRIP",
    "expected_total": "36560"
  },
  "notice": {
    "bn": "অভিযাত্রী কখনো টাকা লেনদেন, জমা বা চায় না। …",
    "en": "Abhijatri never moves, holds or asks for money. …"
  }
}
```

Transfers are computed from **confirmed** balances. If a pending settlement would cover a suggested transfer, the client
shows the transfer as "Waiting for confirmation", not as paid.

### 12.10 Budget plan and comparison (CS-05)

`PUT /ledgers/{id}/plan` (organisers), one of:

```json
{ "expected_version": 2, "source": "MANUAL", "basis": "PER_PERSON_PER_DAY", "min": "2500.00", "max": "3000.00", "party_size": 6 }
{ "expected_version": 2, "source": "TRIP_BRIEF", "brief_id": "…" }
{ "expected_version": 2, "source": "TOUR_RANGE" }
```

`basis` is one of `PER_PERSON_PER_DAY` (default when omitted), `PER_PERSON_PER_TRIP`, `GROUP_PER_TRIP`. `TRIP_BRIEF`
loads the brief with `planner.briefs.owned(session, viewer.user_id, brief_id)`: only its owner can link it, another
member's brief is `404`; the `estimate`, `rules_version` and `catalogue_version` are copied, notes and contacts never.
`TOUR_RANGE` is only for tour-linked ledgers.

`GET /ledgers/{id}/plan/comparison`:

```json
{
  "plan": {
    "source": "MANUAL",
    "basis": "PER_PERSON_PER_DAY",
    "min": "2500.00",
    "max": "3000.00",
    "days": 3,
    "party_size": 6
  },
  "normalised": {
    "group_total": { "low": "45000.00", "high": "54000.00" },
    "per_person_trip": { "low": "7500.00", "high": "9000.00" },
    "per_person_day": { "low": "2500.00", "high": "3000.00" }
  },
  "actual": {
    "group_total": "51230.50",
    "per_person_trip_average": "8538.42",
    "per_person_day_average": "2846.14",
    "you": "8100.00"
  },
  "remaining": { "against_high": "2769.50", "against_low": "-6230.50" },
  "status": "within_range",
  "by_category": null,
  "warnings": []
}
```

With `TRIP_BRIEF` the response adds `by_category` rows (16.4) and the planner's `low`/`expected`/`high` (exact strings,
displayed with the planner's ৳10 rounding). Errors: `404 NOT_FOUND` (brief not yours), `409 STALE_VERSION`,
`422 VALIDATION_FAILED` (`basis` `DATES_REQUIRED`, `max` `BELOW_MINIMUM`, `brief_id` `DESTINATION_NOT_IN_TOUR` for a
tour-linked ledger whose tour does not include the brief's destination).

### 12.11 `GET /ledgers/{ledger_id}/changes?after_seq=57`

Returns
`{ seq, expenses: [...], settlements: [...], corrections: [...], participants: [...], ledger: {...} | null, full_resync: false }`
with every row changed after `after_seq`. `full_resync: true` when the events are older than 30 days or the ledger was
migrated.

### 12.12 New error codes (for `errors.py` and API 2)

| HTTP        | Code                                                                                                                                                                         | When                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 409         | `MODULE_LOCKED`                                                                                                                                                              | Tour-linked ledger before confirmation             |
| 409         | `LEDGER_CLOSED`                                                                                                                                                              | Write to a closed ledger                           |
| 409         | `LEDGER_LIMIT`, `LEDGER_FULL`, `DUPLICATE_NAME`                                                                                                                              | 20 open ledgers; 30 participants                   |
| 409         | `DUPLICATE_CLIENT_ID`                                                                                                                                                        | Client id reused with a different body             |
| 403         | `NOT_AUTHOR`                                                                                                                                                                 | Direct edit by someone other than the author       |
| 409         | `CORRECTION_SUPERSEDED`                                                                                                                                                      | The expense changed after the correction was filed |
| 409         | `OVERPAY_NOT_ACKNOWLEDGED`                                                                                                                                                   | Settlement above the confirmed pair debt           |
| 404         | `INVITATION_INVALID`                                                                                                                                                         | Unknown, expired, revoked or used-up token         |
| 409         | `ALREADY_PARTICIPANT`, `TOUR_LEDGER_USES_TOUR_MEMBERSHIP`                                                                                                                    |                                                    |
| Field codes | `TOO_PRECISE`, `MUST_ADD_UP` (exists), `PARTICIPANT_INACTIVE`, `SELF`, `LOOKS_LIKE_ACCOUNT_NUMBER`, `DESTINATION_NOT_IN_TOUR`, `DATES_REQUIRED`, `BEFORE_START`, `TOO_SHORT` |                                                    |

Reused: `STALE_VERSION`, `INVALID_TRANSITION`, `FORBIDDEN`, `NOT_FOUND`, `EMAIL_NOT_VERIFIED`, `RATE_LIMITED`,
`IDEMPOTENCY_*`, `CSRF_INVALID`.

---

## 13. Business Logic and Algorithms

All amounts are integers in paisa. All functions below live in `backend/app/ledgers/engine.py` and
`frontend/src/features/ledgers/engine.ts`, are pure, and serve standalone and tour-linked ledgers alike (constraint 5).

### 13.1 One allocation routine for every split method

Every method reduces to **allocating an integer amount `A` in proportion to integer weights `w_i`** with the largest
remainder method:

| Method    | Weights `w_i`                                                    |
| --------- | ---------------------------------------------------------------- |
| `EQUAL`   | 1 for each included participant                                  |
| `SHARES`  | The integer share (0 to 99)                                      |
| `PERCENT` | Percent in basis points (33.33% → 3333); must sum to 10,000      |
| `EXACT`   | Not allocated: the entered paisa are the shares; must sum to `A` |

```text
function allocate(A, entries, rotation):
    # entries: list of (participant_id, position, weight), weight >= 0, sum(weight) > 0
    W = sum(weight for each entry)
    n = number of entries
    for each entry e:
        e.share     = floor(A * e.weight / W)        # integer division
        e.remainder = (A * e.weight) mod W
    left = A - sum(e.share)                           # 0 <= left < n
    order entries by (remainder descending, (position - rotation) mod n ascending)
    give 1 paisa to each of the first `left` entries
    return shares, list of entries that received the extra paisa
```

- Exact: shares always add up to `A`; nobody is off by more than 1 paisa from their exact proportional value.
- **Tie-break that rotates:** `rotation` is the ledger `seq` when the expense was created, so for equal remainders the
  extra paisa moves around the group from one expense to the next instead of always landing on the same person (today
  `_split` gives it to the lowest UUIDs every time). Deterministic and explainable: "Babu pays 1 paisa more on this
  expense".
- A participant with weight 0 is listed with share 0 (allowed for `SHARES`; for `EQUAL` they are simply not included).

Worked: `allocate(100000, [A,B,C equal], rotation 0)` → A 33,334, B 33,333, C 33,333. With rotation 1 → B gets the extra
paisa. `allocate(10001, [A weight 2, B weight 1])` → A 6,667, B 3,334 (B's remainder 2 beats A's 1).

### 13.2 Equal, unequal, percentage, share and custom splits

```text
function split(amount, method, entries, rotation):
    require amount > 0
    require entries not empty, participants unique, all active (or included by an organiser edit)
    if method == EQUAL:   return allocate(amount, [(p, pos, 1) for p in entries], rotation)
    if method == SHARES:  require each value integer 0..99 and sum > 0
                          return allocate(amount, [(p, pos, value)], rotation)
    if method == PERCENT: bp = each value * 100 exactly (reject more than 2 decimals)
                          require sum(bp) == 10000
                          return allocate(amount, [(p, pos, bp)], rotation)
    if method == EXACT:   paisa = parse each value; require each >= 0 and sum(paisa) == amount
                          return paisa, []
```

Payers use the same rules as `EXACT` (each > 0, sum = amount); a single payer is the default.

### 13.3 Confirmed balance

```text
function net_balances(expenses, settlements):
    net = map participant -> 0
    for e in expenses where not deleted:
        for (p, paid) in e.payers:  net[p] += paid
        for (p, share) in e.shares: net[p] -= share
    for s in settlements where s.state == CONFIRMED:
        net[s.from] += s.amount        # paying reduces what you owe
        net[s.to]   -= s.amount        # receiving reduces what you are owed
    check sum(net) == 0, else raise LedgerInvariantError (never assert)
    return net
```

Pending, rejected and voided settlements do not count (CS-03). Pending amounts are reported separately per participant
as `pending_outgoing` and `pending_incoming` and never subtracted from the confirmed balance. In SQL the same figure is
one grouped query over payers, shares and confirmed settlements (fixes B10), which the engine then checks.

### 13.4 Creditors and debtors

Creditors: `net > 0`, sorted by amount descending, then `position`. Debtors: `net < 0`, sorted the same way by absolute
value.

### 13.5 Settlement recording

```text
function record_settlement(viewer, direction, counterparty, amount, ack_overpay):
    lock ledger
    require ledger OPEN (or viewer is a former participant settling an existing debt)
    from, to = (viewer, counterparty) if direction == PAID else (counterparty, viewer)
    require from != to, both participants of this ledger
    pair_debt = debt from `from` to `to` in the current suggestion
               (if none, 0)
    if amount > max(pair_debt, -net[from]) and not ack_overpay: error OVERPAY_NOT_ACKNOWLEDGED
    state = CONFIRMED if direction == RECEIVED else PENDING
    insert settlement(client_id unique), ledger event, seq += 1
    if PENDING: notify receiver (ledger.settlement_to_confirm)
```

A settlement to someone outside the suggestion is allowed (fixes B3): it changes both nets, and the next suggestion
recomputes from the new nets.

### 13.6 Explanation of a balance and of a transfer

For participant `p`: list every non-deleted expense where `p` paid or shared, with `paid`, `share`, method and the
extra-paisa note, then confirmed settlements. The four sums give the equation `paid − share + sent − received = net`
shown on screen 7.

For a transfer `X → Y ৳k`: "X's net is −k₁ (owes), Y's net is +k₂ (is owed). The fewest payments that settle the group
put ৳k from X to Y. This does not change anyone's total." When X never transacted with Y directly, add: "X owes the
group; Y is owed by the group. Paying Y directly saves a payment." (Answers the confusion Splitwise's help page
describes.)

### 13.7 Debt simplification

#### 13.7.1 Problem

Given integer nets summing to zero, find the fewest transfers that bring all to zero. With `k` non-zero nets, `k − 1`
transfers always suffice. The minimum is `k − g`, where `g` is the largest number of disjoint **zero-sum subgroups** the
nets can be partitioned into. Finding it is NP-hard in general
([Patcaş, "The debts' clearing problem: a new approach", Acta Univ. Sapientiae Informatica 3(2), 2011](https://arxiv.org/abs/1111.3663)),
but tours have at most 30 members and usually far fewer non-zero balances, so an exact method is cheap for realistic
sizes.

#### 13.7.2 Algorithm

```text
function minimise_transfers(net):
    items = [(p, v) for p, v in net if v != 0] sorted by participant position
    k = len(items)
    if k == 0: return []
    if k > 16: return greedy(items), optimal = false

    # exact: dynamic programming over subsets, O(2^k * k)
    sum[mask]  = sum of values of the items in mask (built incrementally)
    best[0] = 0
    for mask in 1 .. 2^k - 1:
        best[mask], pick[mask] = max over i in mask of best[mask without i]   # ties: smallest i
        if sum[mask] == 0: best[mask] += 1
    # walk back from the full set; every time the remaining set sums to zero, a group closes
    groups = []; current = []; mask = full
    while mask != 0:
        i = pick[mask]; current.append(i); mask = mask without i
        if sum[mask] == 0: groups.append(current); current = []
    transfers = concat(greedy(group) for group in groups)   # each group of size m gives m - 1 transfers
    return transfers, optimal = true

function greedy(items):
    creditors = items with v > 0 sorted (v desc, position asc)
    debtors   = items with v < 0 sorted (|v| desc, position asc)
    i = j = 0; out = []
    while i < len(debtors) and j < len(creditors):
        x = min(|debtors[i].v|, creditors[j].v)
        out.append(debtors[i].p -> creditors[j].p, x)
        reduce both by x; advance whichever reached zero
    return out
```

- 2^16 = 65,536 subsets × 16 steps ≈ 1 million operations: a few milliseconds in Python. Above 16 non-zero balances the
  greedy method is used and the screen says "fewest found" instead of "minimum".
- Deterministic: same nets give the same transfers on server and device.
- Suggestions are **computed on read**, never stored; they change whenever an expense or settlement changes (as in
  Splitwise).

#### 13.7.3 Why the current greedy method is not enough (B8)

Nets: A +600, B +400, C −300, D −300, E −400 (BDT). Today's code gives 4 transfers: E→A 400, D→A 200, D→B 100, C→B 300.
The exact method finds 3: E→B 400, D→A 300, C→A 300, because {B, E} and {A, C, D} are zero-sum groups. Verified by
script against brute-force partitioning on 3,000 random cases (section 18.5).

### 13.8 Settlement states

```mermaid
stateDiagram-v2
    [*] --> PENDING: payer records I paid
    [*] --> CONFIRMED: receiver records I received
    PENDING --> CONFIRMED: receiver confirms
    PENDING --> REJECTED: receiver says not received
    PENDING --> VOIDED: recorder withdraws
    CONFIRMED --> VOIDED: payer and receiver both agree
    CONFIRMED --> VOIDED: other side has no account
    CONFIRMED --> CONFIRMED: cancel request withdrawn or declined
    REJECTED --> [*]
    VOIDED --> [*]
    CONFIRMED --> [*]
```

Only `CONFIRMED` counts in balances (CS-03). Nothing confirms automatically; a reminder goes to the receiver after 3
days. Every transition is a row in `ledger_settlement_events`, separate from expense revisions.

### 13.9 Budget comparison

```text
function compare(ledger, expenses, shares):
    plan = ledger plan
    if plan is null: return "no plan"
    days  = ledger.end_date - ledger.start_date + 1      (null when no dates)
    party = plan.party_size or number of participants with any share
    if plan.source in (MANUAL, TOUR_RANGE):
        (low, high) = plan range in plan.basis            # PER_PERSON_PER_DAY by default (CS-05)
        group_low, group_high = normalise to GROUP_PER_TRIP (table in 16.2)
        by_category = null
    if plan.source == TRIP_BRIEF:
        low, expected, high = snapshot.total             # exact planner strings
        by_category = snapshot.lines grouped by COMPARISON_GROUP (16.4)
    actual_total = sum(amount_paisa of non-deleted expenses) / 100
    actual views = actual_total, actual_total / party, actual_total / (party * days) when days exist,
                   my actual = sum of my shares / 100
    status = below_range | within_range | above_range against (group_low, group_high)
    remaining = (group_high - actual_total, group_low - actual_total)
    warnings  = party_differs, dates_differ, catalogue_changed, demo_data
```

Decimal arithmetic only; planner strings are parsed to `Decimal`, actuals converted from paisa. Nothing is re-estimated
or scaled behind the user's back: when the party size or dates differ from the plan, the screen says so and links to the
planner.

### 13.10 Financial consistency rules

1. Database: `amount_paisa > 0`; shares ≥ 0; payers > 0; deferred triggers: payers sum and shares sum equal the amount
   (shares trigger exists); settlement parties differ; `client_id` unique per ledger; `ledger_events` append-only.
2. Service: every write in one transaction under the ledger lock; `expected_version` on edits; validation before insert.
3. Engine: net sum zero checked on every read (exception, not `assert`, B9).
4. Nightly job: for every open ledger, recompute nets from raw rows and compare with a fresh engine run; mismatches
   raise an operations alert (System Monitoring Dashboard health panel).

### 13.11 Edge cases

| Case                                                        | Behaviour                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pays but does not participate                               | Payer row with the full amount, no share row (or share 0). Net = +amount. Example: A pays ৳900 for B and C → B −450, C −450, A +900; transfers C→A 450, B→A 450.                                                                                                                                                             |
| Participates but pays nothing                               | Share row only. Net negative by the share.                                                                                                                                                                                                                                                                                   |
| Leaves the group                                            | `left_at` set, `include_in_new = false`; existing shares and payments stay; balance and suggestions still include them; they keep read and settle access (CS-A6). New expenses cannot include them (`PARTICIPANT_INACTIVE`) except through the author's edit or an approved correction of an expense dated before `left_at`. |
| Expense edited after a settlement                           | Allowed. Settlements are against balances, not expenses, so nothing breaks; the edit is in the history; affected people are notified with their balance before and after; a confirmed settlement may now overpay, which shows as a reverse balance.                                                                          |
| Expense deleted                                             | Soft delete; excluded from nets; restorable; notified like an edit.                                                                                                                                                                                                                                                          |
| Two users add expenses at once                              | Both commit; the ledger lock orders them; `seq` 43 and 44; no conflict, because creates never overwrite.                                                                                                                                                                                                                     |
| Two users edit the same expense                             | Second gets `409 STALE_VERSION` with the current version; the UI shows both and asks.                                                                                                                                                                                                                                        |
| Rounding differences                                        | Largest remainder; shares always add up; the extra paisa is named; percentages must total exactly 100.00.                                                                                                                                                                                                                    |
| Currency rate changes later                                 | Stored `fx_rate` is never changed by the system; a user edit is recorded in history; balances use the stored BDT amount.                                                                                                                                                                                                     |
| Duplicate sync requests                                     | Same `Idempotency-Key` within 72 h replays the first response; after that the `client_id` unique constraint returns the stored expense (`duplicate_recovered`).                                                                                                                                                              |
| Participant deletes their account                           | `user_id` set null, label "Former participant", amounts unchanged (B6).                                                                                                                                                                                                                                                      |
| Settlement to someone not suggested                         | Allowed (B3); warning if it creates a reverse debt.                                                                                                                                                                                                                                                                          |
| A participant both pays and is a companion's guardian       | Companion's share is shown under the companion but counted in the guardian's net ([Rec]: `net` is computed for the guardian; the companion row is display-only).                                                                                                                                                             |
| An organiser finds a wrong amount in someone else's expense | Correction with justification; applied only after authorisation (CS-02, 7.2.1); balances change only then.                                                                                                                                                                                                                   |
| A placeholder is owed money                                 | Settlements to the placeholder stay pending until a Member claims it and confirms (CS-C8).                                                                                                                                                                                                                                   |
| Ledger closed with debts                                    | Closing asks for confirmation; debts remain visible; settlements can still be recorded by "I received" to close them out. [A]                                                                                                                                                                                                |

---

## 14. Security and Privacy

### 14.1 Threats and controls

| Threat                                 | Control                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reading another group's money          | Participant check on every route; `404` not `403`; RLS on with no client grants; ledger ids are random UUIDs.                                                                                    |
| A member inflating what others owe     | Only the author edits an expense; organisers need an authorised, justified correction (CS-02); every change is a revision; affected people are notified; flags.                                  |
| An organiser quietly rewriting history | Corrections need the author's (or two other people's) approval; the requester can never approve their own; revisions and events are append-only.                                                 |
| Fake "I paid you"                      | Settlements stay pending until the receiver confirms (CS-03); pending amounts never reduce confirmed balances.                                                                                   |
| Invitation link leaks                  | Token only in the URL fragment and request bodies, stored as a hash, expiring, use-limited, revocable; accepting needs a signed-in Member; one error code for every invalid token; rate-limited. |
| Strangers in standalone ledgers        | Standalone ledgers are invitation-only and not searchable; no profile data beyond first name is shown; participants can leave at any time.                                                       |
| Duplicate writes from retries          | Stable idempotency keys and permanent `client_id` uniqueness.                                                                                                                                    |
| Tampered offline data                  | Every replayed operation is validated like an online one; device balances are never trusted.                                                                                                     |
| CSRF                                   | Synchronizer token on all cookie writes.                                                                                                                                                         |
| Payment data leakage                   | No account or wallet fields; settlement method is a label; notes with 11+ consecutive digits are refused (a bKash number has 11 digits).                                                         |
| Staff curiosity                        | No routine staff access; break-glass with reason, 60 minutes, audited (VUI 16.3 pattern, extended to standalone ledgers only when a report is under investigation).                              |
| XSS through text                       | Rendered as text, NFC-normalised, length-limited.                                                                                                                                                |

### 14.2 Permission matrix

| Action                                                        | Owner                              | Organiser          | Participant                                                   | Former participant                      | Staff            |
| ------------------------------------------------------------- | ---------------------------------- | ------------------ | ------------------------------------------------------------- | --------------------------------------- | ---------------- |
| View ledger, balances, expense and settlement history         | Yes                                | Yes                | Yes                                                           | Summary, own lines, own settlements     | Break-glass only |
| Edit ledger title and dates                                   | Yes                                | Yes                | No                                                            | No                                      | No               |
| Invite, revoke invitations (standalone)                       | Yes                                | Yes                | No                                                            | No                                      | No               |
| Add placeholder or companion                                  | Yes                                | Yes                | No                                                            | No                                      | No               |
| Appoint or remove organisers, transfer ownership (standalone) | Yes                                | No                 | No                                                            | No                                      | No               |
| Remove a participant (standalone; balance kept)               | Yes                                | Yes, not the owner | No                                                            | No                                      | No               |
| Add expense                                                   | Yes                                | Yes                | Yes                                                           | No                                      | No               |
| Edit, delete, restore own expense                             | Yes                                | Yes                | Yes                                                           | No                                      | No               |
| Edit another's expense directly                               | **No**                             | **No**             | No                                                            | No                                      | No               |
| Request a correction (with justification)                     | Yes                                | Yes                | No (can flag)                                                 | No                                      | No               |
| Approve a correction                                          | As author, or as fallback approver | Same               | As author, or as an affected participant in the fallback rule | As author (if the account still exists) | No               |
| Flag an expense                                               | Yes                                | Yes                | If it affects them                                            | If it affects them                      | No               |
| Record a settlement involving self                            | Yes                                | Yes                | Yes                                                           | Yes                                     | No               |
| Record a settlement between two others (pending)              | Yes                                | Yes                | No                                                            | No                                      | No               |
| Confirm or reject a settlement                                | Receiver only                      | Receiver only      | Receiver only                                                 | Receiver only                           | No               |
| Set the budget plan, link own Trip Brief                      | Yes                                | Yes                | No                                                            | No                                      | No               |
| Close ledger                                                  | Yes                                | Yes                | No                                                            | No                                      | No               |
| Reopen ledger                                                 | Yes                                | No                 | No                                                            | No                                      | No               |

For tour-linked ledgers the tour's Creator is Owner and Co-organizers are Organisers; invitations, removals and role
changes happen in the tour (VUI 11, 13.2), never in the ledger.

`ledgers.policy` actions: `ledger.edit`, `ledger.invite`, `ledger.roles`, `ledger.participants`, `expense.add`,
`expense.edit_own`, `expense.flag`, `correction.request`, `correction.approve`, `settlement.record_self`,
`settlement.record_others`, `settlement.answer`, `plan.set`, `ledger.close`, `ledger.reopen`.

### 14.3 Input validation

Pydantic models with unknown fields refused; decimal parsing (11.3); NFC, trimmed, length-limited text; dates within the
ledger dates ± 7 days; participants must belong to the ledger; enum values checked; body size limit
(`PAYLOAD_TOO_LARGE`).

### 14.4 Financial data privacy

- Ledger data is personal data of its participants and visible only to them (and to former participants as in CS-A6).
- Not in analytics, logs or planner records. Anonymised category totals leave a ledger only with every participant's
  consent and only as a candidate for staff review (16.6).
- Retention: tour-linked ledgers follow the tour; standalone ledgers are kept 2 years after closing [A, U-6]; account
  deletion anonymises the participant label at once.
- Participants can export their ledger as CSV (Phase 5).

### 14.5 Auditability (constraints 1 and 2)

Expense revisions, correction records with approvals, settlement events and the ledger event feed (10.11) together trace
every financial change to a person, a time and, for corrections, a written reason. Expense history and settlement
history are separate tables and separate tabs in the UI.

### 14.6 API abuse prevention

Existing limiter (`app/limits.py`): ledger writes 60 per minute and 1,000 per day per member; reads 120 per minute;
`changes` 30 per minute; ledger creation 10 per day; invitation creation 20 per day per ledger; invitation accept 10 per
hour per member. Caps of CS-A9. `429 RATE_LIMITED` with `Retry-After`.

### 14.7 Secure invitations

Section 12.4: 256-bit random tokens, stored hashed, delivered in the URL fragment, posted in the body, single-use for
personal invitations, 7-day expiry, revocable, never in logs. Tour-linked ledgers use the tour's verified invitation and
approval flow instead.

### 14.8 Backup and recovery

Postgres backups and restore tests follow PF-27. After a restore, the nightly invariant job (13.10) runs before ledgers
accept writes. Device outboxes survive a server restore; replays are safe because of `client_id`.

### 14.9 Offline conflict handling

Section 15.5.

---

## 15. Offline-First Strategy (CS-04)

### 15.1 What works offline

| Action                                                                                           | Offline                         | Note                                                                          |
| ------------------------------------------------------------------------------------------------ | ------------------------------- | ----------------------------------------------------------------------------- |
| Open a ledger I may see; read balances, expenses, both histories already synced                  | Yes                             | From the device copy, with its age                                            |
| Add an expense; edit, delete, restore my own expense                                             | Yes                             | Queued                                                                        |
| Record a settlement; confirm or reject one addressed to me                                       | Yes                             | Queued; a confirmation made offline counts only once the server accepts it    |
| Flag an expense                                                                                  | Yes                             | Queued                                                                        |
| Budget versus actual                                                                             | Yes, from the cached comparison | The planner is never called                                                   |
| Create a ledger, invitations, participant management, corrections, plan changes, close or reopen | No                              | They affect other people's records or access, so they need the server (CS-F7) |

### 15.2 Local persistence

IndexedDB `abhijatri-offline` moves to **version 4** with two new stores; existing stores are untouched:

```ts
// frontend/src/offline/db.ts (addition)
ledger_cache: {
  key: string;                       // ledger id
  value: {
    ledger_id: string; user_id: string;   // owner of this device copy
    seq: number;                          // last server seq applied
    summary: LedgerSummary;               // last GET /ledgers/{id}
    expenses: Record<string, ExpenseView>;
    settlements: Record<string, SettlementView>;
    comparison: ComparisonView | null;
    synced_at: string;
  };
};
ledger_outbox: {
  key: string;                       // op_id (UUID)
  value: {
    op_id: string; ledger_id: string; user_id: string;
    kind: 'expense.create' | 'expense.edit' | 'expense.delete' | 'expense.restore'
        | 'expense.flag' | 'settlement.create' | 'settlement.answer';
    client_id: string | null;        // for creates
    target_id: string | null;        // server id, or the client_id of a queued create
    base_version: number | null;     // expected_version
    body: Record<string, unknown>;
    idempotency_key: string;         // generated once, reused on every retry
    state: 'WAITING' | 'SENDING' | 'NEEDS_ATTENTION' | 'SENT';
    attempts: number; last_error: { code: string; message: string } | null;
    created_at: string;
  };
  indexes: { by_ledger: string; by_state: string };
};
```

Rules (amendment AM-5):

1. Only ledgers the signed-in member is authorised to see (CS-04). Both stores are cleared at sign-out and for a ledger
   when the server answers `404` (access ended).
2. `navigator.storage.persist()` is requested when the first ledger is cached; the outcome is shown on screen 12 and
   never overstated (PF 18.2).
3. Ledger responses stay `no-store`; the app writes the cache itself, as it does for Trip Briefs and chat.
4. A failed check never deletes local data; only a clear server answer does (Offline guideline 2.10).

### 15.3 Synchronisation

- **When:** on `online`, on app focus, after any successful request, and on "Sync now"; no Background Sync API and no
  service-worker replay (the app must be open), like the chat outbox.
- **Order:** oldest first, one at a time per ledger; a queued edit of a queued create is merged into the create.
- **Pull:** once the outbox is empty, `GET /ledgers/{id}/changes?after_seq=<cache.seq>`; reload on `full_resync`.
- **Display:** queued operations are applied to the cached copy and recomputed with `engine.ts`; affected numbers are
  labelled "provisional". A queued settlement confirmation is shown as "Your confirmation will be sent", not as
  confirmed.

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Ledger UI
    participant OB as ledger_outbox
    participant C as ledger_cache
    participant API as Server
    U->>UI: Add expense while offline
    UI->>OB: put op (client_id, idempotency_key, WAITING)
    UI->>C: apply provisional change, recompute locally
    Note over UI: chip shows 1 waiting
    UI->>UI: online event
    loop each WAITING op, oldest first
        UI->>OB: mark SENDING
        UI->>API: request with the stored idempotency_key
        alt 2xx or replay or duplicate_recovered
            API-->>UI: server object and seq
            UI->>OB: mark SENT, then remove
        else 409 STALE_VERSION or INVALID_TRANSITION
            API-->>UI: current server version
            UI->>OB: mark NEEDS_ATTENTION with both versions
        else 4xx validation or 403
            UI->>OB: mark NEEDS_ATTENTION with the server message
        else network error, 5xx or 429
            UI->>OB: back to WAITING, retry with backoff (2s, 4s, 8s, max 60s)
        end
    end
    UI->>API: GET changes after_seq
    API-->>UI: changes and new seq
    UI->>C: replace provisional state with server state
    UI-->>U: chip shows Synced
```

### 15.4 Duplicate prevention (idempotency)

1. The `idempotency_key` is created once with the operation and reused for every retry (fixes B2).
2. Creates carry a `client_id`; the unique constraint returns the stored object after the 72-hour idempotency window
   instead of creating a duplicate.
3. Save buttons are disabled while saving (M1-37 lesson).

### 15.5 Conflict detection and resolution (constraint 4)

| Conflict                                                                    | Resolution                                                                                                                                                 |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edit of my expense that changed on the server (e.g. an approved correction) | `NEEDS_ATTENTION`; theirs and mine field by field; "Keep theirs" discards the local op; "Apply mine again" re-sends with the new version. Never automatic. |
| Edit or delete of an expense already deleted                                | `NEEDS_ATTENTION` "Deleted by …"; discard or restore.                                                                                                      |
| Create that includes someone who has left                                   | `NEEDS_ATTENTION` `PARTICIPANT_INACTIVE`; edit the split and resend.                                                                                       |
| Confirm a settlement that the recorder voided meanwhile                     | `INVALID_TRANSITION`; local op discarded with a notice.                                                                                                    |
| Ledger closed meanwhile                                                     | `LEDGER_CLOSED`; ops kept for export.                                                                                                                      |
| Two offline creates                                                         | No conflict (different `client_id`s).                                                                                                                      |

### 15.6 Recovery

- The outbox survives reloads and app updates (versioned IndexedDB upgrade that never drops ledger stores).
- "Export unsynced entries" downloads the outbox as JSON (with the ledger title); "Import" re-queues entries with their
  original `client_id`s, so importing twice is harmless.
- Clearing the device copy never clears the outbox without a separate confirmation.

---

## 16. Integration with the Existing Cost Estimator

### 16.1 Boundary (constraint 6)

| Concern                                               | Owner                                                  | Cost Splitter's role                                                        |
| ----------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------- |
| Estimating prices, units, seasons, confidence         | Cost Planner (`planner/engine.py`, frozen rules)       | None. Never calls the engine.                                               |
| Saving an estimate                                    | Trip Briefs (`/trip-briefs`)                           | Reads one brief once, by its owner, to copy its snapshot.                   |
| Recalculating                                         | `POST /trip-briefs/{id}/recalculate`                   | Links to the planner; the organiser re-links the new snapshot if they want. |
| Actual shared expenses, splits, balances, settlements | Cost Splitter                                          | Owner.                                                                      |
| A typed budget range                                  | Cost Splitter (manual plan, CS-05) or the tour's range | Comparison only; never presented as an estimate.                            |

The planner's guarantees stay intact: no personal data in an estimate (Cost-Planner 15), reproducible estimates, frozen
rules untouched.

### 16.2 Plan sources and budget basis (CS-05)

| Source       | Available for | Basis                                                                              | Content                                                                                          |
| ------------ | ------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `MANUAL`     | Both kinds    | `PER_PERSON_PER_DAY` (default), `PER_PERSON_PER_TRIP`, `GROUP_PER_TRIP`            | Min and max BDT, party size                                                                      |
| `TOUR_RANGE` | Tour-linked   | `PER_PERSON_PER_DAY` (CS-05, matching the tour matching code)                      | The tour's `budget_min_bdt` and `budget_max_bdt`; party size = active participants               |
| `TRIP_BRIEF` | Both kinds    | Group per trip, as the planner calculates it; per-person and per-day views derived | Copied estimate snapshot with lines, low/expected/high, confidence, rules and catalogue versions |

Normalisation (exact `Decimal`, then displayed):

| From basis              | Group per trip     | Per person per trip | Per person per day   |
| ----------------------- | ------------------ | ------------------- | -------------------- |
| Per person per day `x`  | `x × days × party` | `x × days`          | `x`                  |
| Per person per trip `x` | `x × party`        | `x`                 | `x ÷ days`           |
| Group per trip `x`      | `x`                | `x ÷ party`         | `x ÷ (party × days)` |

`days` = ledger end date − start date + 1. Without dates, only the per-trip views are shown, and the per-day basis
cannot be chosen (`DATES_REQUIRED`).

### 16.3 Linking a Trip Brief

```mermaid
sequenceDiagram
    actor O as Organiser
    participant UI as Ledger UI
    participant API as ledgers routes
    participant BR as planner.briefs
    participant DB as Postgres
    O->>UI: Use a saved Trip Brief
    UI->>API: GET /trip-briefs (existing, own briefs)
    O->>UI: choose brief
    UI->>API: PUT /ledgers/{id}/plan {source TRIP_BRIEF, brief_id}
    API->>BR: owned(session, organiser, brief_id)
    BR-->>API: brief (or 404)
    API->>API: tour-linked only: brief destination must be a tour destination
    API->>DB: copy estimate, rules_version, catalogue_version (no notes, no contacts)
    API->>DB: ledger event plan.changed
    API-->>UI: comparison
```

The snapshot is a copy, so the comparison stays stable if the brief is later edited, recalculated or deleted.

### 16.4 Category mapping (Trip Brief plans)

| Comparison group       | Planner categories                       | Ledger categories | Legacy tour values |
| ---------------------- | ---------------------------------------- | ----------------- | ------------------ |
| Transport              | `intercity_transport`, `local_transport` | same              | `TRANSPORT`        |
| Accommodation          | `accommodation`                          | same              | `STAY`             |
| Food                   | `food`                                   | same              | `FOOD`             |
| Entry fees and permits | `entry_fee`, `guide_permit`              | same              | `ENTRY`            |
| Activities             | `activity`                               | same              | (none)             |
| Other                  | `other`                                  | same              | `OTHER`            |

Transport is one group because migrated tour rows cannot say which kind of transport they were.

### 16.5 What is compared

Totals (planned low/expected/high or min/max versus actual), per person (planned versus actual average and the viewer's
own shares), per day when dates exist, remaining budget against both ends, and per category for Trip Brief plans.
Planner values keep the planner's display rule (nearest ৳10, halves up); actuals are exact to the paisa. When the party
size or dates differ from the plan, the screen says so and links to the planner; nothing is scaled silently.

### 16.6 Feedback to the planner (Phase 5, consent only)

After a ledger closes, an organiser may offer "Help improve estimates". Every participant must agree; then an anonymised
record (destination if known, dates, party size, category totals in whole BDT; no names, no descriptions) becomes a
**candidate** for staff, who may use it as held-out validation data (Cost-Planner 14) or turn it into a moderated
`community_report` price through the normal provenance flow. Never automatic.

---

## 17. Development Roadmap

Each phase is releasable behind feature flags (`ledgers` for standalone, `tours_budget` for tour-linked). Phase 1 builds
the independent module and moves the existing tour budget into it before anything else is added.

### Phase 1: Independent ledger module, standalone and tour-linked ledgers, splits (MVP)

| Item         | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deliverables | `backend/app/ledgers/` package (models, schemas, service, pure engine, policy, invitations, `tour_link` adapter); migration `0026_ledgers` with migration of the tour budget data and the balance check (11.9); standalone ledger creation, link and personal invitations, placeholders and claiming; tour confirmation and membership hooks; author-only edits (CS-02 part 1); decimal parsing (B1); stable idempotency keys (B2); former-participant access (B5); account-deletion safety (B6); all split methods and multiple payers (B7); `MODULE_LOCKED` (B11); planner categories; `frontend/src/features/ledgers/` with screens 1, 2, 3, 5, 6, 10 (expense history) and the tour Budget tab rendering `LedgerView`; Bangla and English. |
| Dependencies | Accounts and email verification (built), tours (built), idempotency (built), notifications (built).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Risks        | Data migration of live tour budgets; two entry points (standalone and tour) drifting apart; invitation abuse.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Acceptance   | Old and new balances identical for every migrated tour; standalone and tour-linked ledgers pass the same service and API test suite (parameterised by kind); shares and payers always add up (database-enforced); no direct edit of another's expense is possible; a retried create never duplicates; a member who left still sees their balance; works in Bangla with Bangla digits.                                                                                                                                                                                                                                                                                                                                                          |
| Testing      | Engine unit tests and shared vectors (Python and TypeScript), migration test on legacy fixtures, API tests run for both ledger kinds, invitation security tests, authorisation tests, vitest for `money.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

### Phase 2: Balances, minimum transfers, settlements and corrections

| Item         | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deliverables | Exact transfer minimisation with greedy fallback (B8); explanations; settlement states with receiver confirmation (CS-03) and settlement history; any-counterparty settlements with overpay acknowledgement (B3); authorised corrections with justification and fallback approval (CS-02 part 2); flags; invariant exception and nightly check (B9); aggregated SQL (B10); screens 7, 8, 9, settlement history; `ledger.*` notifications. |
| Dependencies | Phase 1.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Risks        | Pending settlements left unconfirmed; correction approvals stalling; notification volume.                                                                                                                                                                                                                                                                                                                                                 |
| Acceptance   | Settlement vectors of 18.5 pass on server and client; pending settlements never change confirmed balances or appear as paid in any response or screen; a requester can never approve their own correction; every applied correction has a justification, approver(s) and a revision.                                                                                                                                                      |
| Testing      | Property-based tests (Hypothesis), state-machine tests for settlements and corrections, notification tests, UI tests for pending labelling.                                                                                                                                                                                                                                                                                               |

### Phase 3: Budget plan and Cost Planner comparison

| Item         | Detail                                                                                                                                                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deliverables | Budget basis per CS-05 (per person per day default, per person per trip, group per trip); manual plans; tour-range plans; Trip Brief snapshot linking; comparison with normalisation and category mapping; screen 11. |
| Dependencies | Phase 1 categories; Trip Briefs (built).                                                                                                                                                                              |
| Risks        | Planner prices are placeholders until E02 to E05; party size differences confuse users.                                                                                                                               |
| Acceptance   | Normalisation tests of 18.6 pass for all three bases; linking another member's brief is `404`; the snapshot is unaffected by later brief changes; planner tests (PLN-E01-\*) still pass unchanged.                    |
| Testing      | Integration tests with `planner_examples.json`; privacy test that notes and contacts are never copied.                                                                                                                |

### Phase 4: Offline-first and synchronisation (CS-04)

| Item         | Detail                                                                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deliverables | IndexedDB v4 stores, outbox, flush, conflict screens, `GET /ledgers/{id}/changes`, screen 12, export and import of unsynced entries, storage persistence status.                         |
| Dependencies | Phases 1 and 2.                                                                                                                                                                          |
| Risks        | IndexedDB upgrades on old devices; Safari storage eviction; partial sync.                                                                                                                |
| Acceptance   | Offline group X (18.8) passes on a throttled mid-range Android phone and iOS Safari; zero duplicates across 100 forced retries; no offline change ever overwrites a newer server record. |
| Testing      | `fake-indexeddb` unit tests, Playwright offline tests, a field test at a low-signal location.                                                                                            |

### Phase 5: Reporting, receipts and international currency

| Item         | Detail                                                                                                                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deliverables | Foreign-currency entry with frozen rates (CS-E2 to E4); optional reference rates (U-4); receipt photos through the media pipeline (quarantine, EXIF strip, private bucket, participants only); CSV export; charts by category and day; consented feedback to the planner (16.6); linking a standalone ledger to a tour (7.1.3). |
| Dependencies | Phases 1 to 4; U-4; storage costs.                                                                                                                                                                                                                                                                                              |
| Risks        | Rate source licensing; personal data in receipt images; scope creep.                                                                                                                                                                                                                                                            |
| Acceptance   | Stored rates never change without a revision; receipts never public; exports reconcile with balances to the paisa.                                                                                                                                                                                                              |
| Testing      | Currency vectors, media security tests (reuse review media tests), export reconciliation.                                                                                                                                                                                                                                       |

```mermaid
flowchart LR
    P1["Phase 1: ledgers module, standalone and tour ledgers, splits"] --> P2["Phase 2: balances, transfers, settlements, corrections"]
    P2 --> P3["Phase 3: budget basis and planner comparison"]
    P2 --> P4["Phase 4: offline and sync"]
    P3 --> P5["Phase 5: currency, receipts, reports"]
    P4 --> P5
```

---

## 18. Testing Strategy

Test IDs start with `CST-` so they are not confused with requirement IDs (`CS-A1`) or the owner's decisions (`CS-01`).

### 18.1 Layers

| Layer          | Tool (existing)                                                              | Focus                                                                       |
| -------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Unit, backend  | pytest, Hypothesis                                                           | `ledgers/engine.py` allocation, balances, transfers, parsing, normalisation |
| Unit, frontend | vitest, `fake-indexeddb`                                                     | `money.ts`, `engine.ts`, `offlineStore.ts`                                  |
| Shared vectors | `backend/tests/ledger_examples.json` read by both                            | Identical results on server and device                                      |
| Integration    | pytest with Postgres (CI)                                                    | Triggers, locks, migration `0026`, tour hooks                               |
| API            | FastAPI test client, **parameterised over both ledger kinds** (constraint 5) | Contracts, errors, idempotency, rate limits                                 |
| UI             | vitest + Testing Library; Playwright                                         | Forms, states, Bangla digits, pending labelling, accessibility, offline     |
| Records        | `tools/test-records` and `Docs/Testing/Test-Cases.md`                        | Traceability                                                                |

### 18.2 Unit tests (selection)

| ID      | Test                                                                                                                              | Expected                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| CST-U01 | Parse `"1200"`, `"1,200.50"`, `"১২০০.৫০"`                                                                                         | 120000, 120050, 120050 paisa                                                                 |
| CST-U02 | Parse `"10.005"`, `"1e3"`, `"-5"`, `"abc"`, `"0"`                                                                                 | `TOO_PRECISE`, `INVALID_VALUE`, `OUT_OF_RANGE`, `INVALID_VALUE`, `OUT_OF_RANGE`              |
| CST-U03 | Parse `"0.29"` (regression guard: in binary floating point `0.29 * 100` is `28.999999999999996`, so a truncating parser gives 28) | 29 paisa                                                                                     |
| CST-U04 | Engine imports                                                                                                                    | No `sqlalchemy`, `fastapi`, `httpx`, and nothing from `app.tours` (independence)             |
| CST-U05 | `ledgers` package imports                                                                                                         | Only `ledgers/tour_link.py` may import from `app.tours` (checked by an import-boundary test) |

### 18.3 Split and rounding tests

| ID      | Input                                           | Expected shares (paisa)                                               |
| ------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| CST-R01 | ৳1,000.00 equal among A, B, C; rotation 0       | A 33,334; B 33,333; C 33,333                                          |
| CST-R02 | Same, rotation 1                                | A 33,333; B 33,334; C 33,333                                          |
| CST-R03 | ৳1,000.00 percent 50 / 30 / 20                  | 50,000; 30,000; 20,000                                                |
| CST-R04 | ৳100.00 percent 33.33 / 33.33 / 33.34           | 3,333; 3,333; 3,334                                                   |
| CST-R05 | ৳100.00 percent 33.33 / 33.33 / 33.33           | `MUST_ADD_UP` (99.99%)                                                |
| CST-R06 | ৳1,001.00 shares 2 / 1 / 1                      | 50,050; 25,025; 25,025                                                |
| CST-R07 | ৳100.01 shares A 2, B 1                         | A 6,667; B 3,334 (B's remainder 2 > A's 1)                            |
| CST-R08 | ৳500.00 exact 200 / 200 / 100.01                | `MUST_ADD_UP`                                                         |
| CST-R09 | Property: any amount 1 to 10^8, 1 to 31 weights | Shares sum to the amount; each within 1 paisa of the exact proportion |

### 18.4 Balance tests

| ID      | Scenario                                                           | Expected confirmed balance (BDT)                                                                                                      |
| ------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| CST-N01 | Rafi pays ৳2,400, shared Rafi and Nila (existing T-11)             | Rafi +1,200.00; Nila −1,200.00; transfer Nila → Rafi 1,200.00                                                                         |
| CST-N02 | A pays ৳900 for B and C only                                       | A +900; B −450; C −450                                                                                                                |
| CST-N03 | ৳3,000 paid A 2,000 and B 1,000, equal among A, B, C               | A +1,000; B 0; C −1,000; transfer C → A 1,000                                                                                         |
| CST-N04 | CST-N01, then Nila records "I paid ৳1,200"                         | **Unchanged** (Rafi +1,200, Nila −1,200); Nila `pending_outgoing` 1,200; the transfer row shows "Waiting for Rafi to confirm" (CS-03) |
| CST-N05 | CST-N04, then Rafi confirms                                        | Both 0; "Everyone is settled"                                                                                                         |
| CST-N06 | CST-N04, then Rafi rejects                                         | Unchanged; pending 0; settlement history shows Recorded then Rejected                                                                 |
| CST-N07 | CST-N01, Rafi records "I received ৳1,200 from Nila"                | Both 0 at once (receiver's own confirmation)                                                                                          |
| CST-N08 | CST-N01, Nila pays ৳1,500 with overpay acknowledged, Rafi confirms | Rafi −300; Nila +300                                                                                                                  |

### 18.5 Settlement engine tests (representative, with expected results)

**CST-S01: four friends in Cox's Bazar** (BDT; equal splits; rotations 0 to 3):

| Expense | Paid by | Shared by            | Amount   |
| ------- | ------- | -------------------- | -------- |
| Hotel   | Anika   | All 4                | 4,800.00 |
| Bus     | Babu    | All 4                | 3,600.00 |
| Dinner  | Chandni | Anika, Babu, Chandni | 1,500.00 |
| Boat    | Dipu    | All 4                | 1,000.00 |

Expected balances: Anika +1,950.00; Babu +750.00; Chandni −1,350.00; Dipu −1,350.00 (sum 0). Expected transfers
(minimum, 3): Dipu → Anika 1,350.00; Chandni → Anika 600.00; Chandni → Babu 750.00.

**CST-S02: greedy is not minimal.** Balances A +600, B +400, C −300, D −300, E −400. Expected: 3 transfers (E → B 400; D
→ A 300; C → A 300), `transfers_optimal: true`. The current tour code's 4 transfers fail this test.

**CST-S03: chain.** A −20, B 0, C +20. Expected: A → C 20.

**CST-S04: settled.** All zero. Expected: no transfers.

**CST-S05: large group fallback.** 20 non-zero balances. Expected: greedy, ≤ 19 transfers, `transfers_optimal: false`,
all zero after applying.

**CST-S06: pending does not count.** CST-S01 plus a pending Dipu → Anika 1,350.00. Expected: identical balances and
transfers to CST-S01.

**CST-S07: invariants (property-based).** Transfers zero every balance; count ≤ k − 1; equals the brute-force minimum
for k ≤ 10; deterministic; identical in Python and TypeScript.

(CST-S01 and CST-S02 were checked with a script implementing section 13 and a brute-force partition search over 3,000
random ledgers on 13 December 2026.)

### 18.6 Budget basis tests (CS-05)

| ID      | Plan                                              | Ledger                              | Expected                                                                                                                                                                                              |
| ------- | ------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CST-B01 | Per person per day ৳2,500 to ৳3,000               | 3 days, 6 people, actual ৳51,230.50 | Group ৳45,000.00 to ৳54,000.00; per person per trip ৳7,500 to ৳9,000; actual average per person ৳8,538.42 (display), per day ৳2,846.14; status within range; remaining ৳2,769.50 against the high end |
| CST-B02 | Per person per trip ৳9,000 to ৳9,000              | 3 days, 4 people                    | Group ৳36,000; per person per day ৳3,000                                                                                                                                                              |
| CST-B03 | Group per trip ৳36,560 (Trip Brief EX01 expected) | 4 people, 3 days                    | Per person ৳9,140; per person per day ৳3,046.67 (display)                                                                                                                                             |
| CST-B04 | Per person per day                                | No dates                            | `DATES_REQUIRED`                                                                                                                                                                                      |
| CST-B05 | Tour range ৳2,500 to ৳3,000                       | Tour-linked, 3 days, 6 members      | Same as CST-B01 (basis per person per day)                                                                                                                                                            |

### 18.7 Currency tests (Phase 5)

| ID      | Input                                       | Expected                                                              |
| ------- | ------------------------------------------- | --------------------------------------------------------------------- |
| CST-C01 | USD 12.34 at 122.4500 BDT/USD               | 1,511.033 → ৳1,511.03 (151103 paisa), half up                         |
| CST-C02 | JPY 1,000 (exponent 0) at 0.8123            | ৳812.30                                                               |
| CST-C03 | Author edits the rate from 122.45 to 121.00 | New BDT amount; a revision shows both rates; other expenses unchanged |
| CST-C04 | Nightly job                                 | No stored rate or BDT amount changes                                  |

### 18.8 Offline synchronisation tests (group X, CS-04)

| ID      | Scenario                                                      | Expected                                                                                        |
| ------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| CST-X01 | Add expense offline, reconnect                                | One server expense; chip Synced                                                                 |
| CST-X02 | Response lost after commit; retry                             | Replay (`Idempotent-Replayed: true`); one expense                                               |
| CST-X03 | Retry after 73 hours                                          | `duplicate_recovered: true`; still one expense                                                  |
| CST-X04 | Edit my expense offline while a correction is approved online | `NEEDS_ATTENTION` with both versions; nothing overwritten                                       |
| CST-X05 | Create then edit offline                                      | Merged into one create                                                                          |
| CST-X06 | Confirm a settlement offline                                  | Shown as "Your confirmation will be sent", balances unchanged until the server accepts          |
| CST-X07 | Sign out with waiting items                                   | Warning; on confirm, stores cleared                                                             |
| CST-X08 | Export then import unsynced entries twice                     | Each entry once on the server                                                                   |
| CST-X09 | Browser refuses persistent storage                            | Screen 12 says storage may be cleared                                                           |
| CST-X10 | Access removed while offline                                  | Next sync gets `404`; device copy of that ledger removed, unsynced ops offered for export first |

### 18.9 Authorisation, correction and invitation tests

| ID      | Actor                                                    | Action                                            | Expected                                                                                                     |
| ------- | -------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| CST-Z01 | Member not in the ledger                                 | `GET /ledgers/{id}`                               | 404                                                                                                          |
| CST-Z02 | Organiser                                                | `PATCH` another's expense                         | 403 `NOT_AUTHOR` (CS-02)                                                                                     |
| CST-Z03 | Organiser                                                | Correction without justification                  | 422 `TOO_SHORT`                                                                                              |
| CST-Z04 | Organiser                                                | Approve own correction                            | 403                                                                                                          |
| CST-Z05 | Author                                                   | Approve correction                                | 200; revision `CORRECTED` with correction id, reason, requester and approver; affected participants notified |
| CST-Z06 | Correction filed at version 3, author edits to version 4 | Approve                                           | 409 `CORRECTION_SUPERSEDED`; no change                                                                       |
| CST-Z07 | Author left; 7 days pass                                 | Owner and one other organiser approve             | Applied with `approval_rule FALLBACK`                                                                        |
| CST-Z08 | Participant                                              | Confirm a settlement addressed to someone else    | 403                                                                                                          |
| CST-Z09 | Former participant                                       | Add expense / record "I received"                 | 403 / 201                                                                                                    |
| CST-Z10 | Anyone                                                   | Accept an expired, revoked, used or unknown token | Same `404 INVITATION_INVALID`                                                                                |
| CST-Z11 | Member                                                   | Accept a personal invitation for placeholder Mitu | Becomes that participant; all earlier lines keep their ids                                                   |
| CST-Z12 | Anyone                                                   | Invitation to a tour-linked ledger                | 409 `TOUR_LEDGER_USES_TOUR_MEMBERSHIP`                                                                       |
| CST-Z13 | Organiser                                                | Link another member's Trip Brief                  | 404                                                                                                          |
| CST-Z14 | Staff without break-glass                                | Any ledger route                                  | 404                                                                                                          |
| CST-Z15 | Anyone                                                   | Write without CSRF token                          | 403 `CSRF_INVALID`                                                                                           |

### 18.10 Concurrency tests

| ID      | Scenario                                                        | Expected                                                                                    |
| ------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| CST-K01 | 20 parallel creates on one ledger                               | 20 expenses, `seq` strictly increasing, balances sum to 0                                   |
| CST-K02 | Two parallel author edits with the same version                 | One 200, one 409 `STALE_VERSION`                                                            |
| CST-K03 | Tour member leaves while another adds an expense including them | Either the expense commits first or `PARTICIPANT_INACTIVE`; never a half state              |
| CST-K04 | Same `Idempotency-Key` twice concurrently                       | One commit; the other replays or gets `IDEMPOTENCY_REQUEST_IN_PROGRESS`                     |
| CST-K05 | Receiver confirms while recorder voids                          | One wins; the other gets `INVALID_TRANSITION`; settlement history shows exactly one outcome |

### 18.11 Migration tests

| ID      | Scenario                                                          | Expected                                                                                                                  |
| ------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| CST-M01 | Migrate fixtures of confirmed tours with expenses and settlements | Old and new balances identical per tour; revisions count = history rows + 0; settlements `CONFIRMED` with migrated events |
| CST-M02 | A tour with a member who left                                     | Participant has `left_at`; their lines intact                                                                             |
| CST-M03 | Corrupt fixture where shares do not add up                        | Migration aborts with the tour id                                                                                         |

### 18.12 UI tests

Bangla default with Bangla digits; English toggle without refetch (M1-08); 360 px without horizontal scroll; 44 px
targets; keyboard-only add expense, settle, request and approve a correction; screen-reader labels for owe, owed and
pending; **no screen shows a pending settlement with the word "paid", "settled" or the green check**; reduced motion; AA
contrast; empty, loading, success and error states for every screen of section 8; the same screens pass in a standalone
and a tour-linked ledger.

---

## 19. Risks and Technical Trade-offs

### 19.1 Risks

| Risk                                            | Likelihood | Impact | Mitigation                                                                                                                 |
| ----------------------------------------------- | ---------- | ------ | -------------------------------------------------------------------------------------------------------------------------- |
| Migration changes live tour balances            | Low        | High   | Per-ledger balance check aborts the migration (11.9); dry run on a staging copy; old tables kept read-only for one release |
| Standalone ledgers used to harass or spam       | Low        | Medium | Invitation-only, rate limits, leave at any time, report through the existing reporting flow                                |
| Users distrust simplified transfers             | Medium     | Medium | "Why?" explanations; settlements to anyone allowed                                                                         |
| Pending settlements never confirmed             | Medium     | Low    | Reminders after 3 days; receivers can record "I received"; pending shown clearly, never as paid                            |
| Corrections stall because authors do not answer | Medium     | Low    | 7-day fallback to two other approvers; 30-day expiry                                                                       |
| Offline data lost on device wipe                | Medium     | Medium | Visible waiting count, export, persistence request                                                                         |
| Planner prices are placeholders                 | High (now) | Medium | `is_demo` and confidence shown; manual plans available                                                                     |
| Notification fatigue                            | Medium     | Low    | 30-minute digests; in-app by default                                                                                       |
| Scope creep into payments                       | Low        | High   | Constraint 3.4.1; no payment fields; Execution rule 11                                                                     |

### 19.2 Trade-offs taken

| Choice                                         | Alternative                                       | Why this one                                                                         |
| ---------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Independent `ledgers` package in the monolith  | Keep budget inside `tours`; separate microservice | CS-01 needs independence; a microservice is premature (VUI Architecture principle 5) |
| New `ledger_*` tables and a one-time migration | Extend the four tour tables                       | Clean ownership by the new module; tour tables had user-keyed rows (B6)              |
| BIGINT paisa                                   | `NUMERIC(14,2)` (PF 11.3)                         | Already in production use; exact integer maths on server and client; AM-4            |
| Author-only edits plus authorised corrections  | Organisers edit freely                            | CS-02                                                                                |
| Receiver confirmation, pending never counted   | Count on record                                   | CS-03                                                                                |
| Exact minimisation ≤ 16, greedy above          | Always greedy; always exact                       | Exact is cheap at group sizes and keeps the "fewest" promise                         |
| Suggestions computed, not stored               | Stored pair debts                                 | Never stale                                                                          |
| Per-ledger row lock                            | Serializable isolation                            | Simple, deadlock-free with the tour lock order                                       |
| Client-generated `client_id`                   | Server ids only                                   | Offline creates with permanent duplicate protection                                  |
| BDT-only ledger                                | Multi-currency balances                           | Domestic focus; conversions frozen at entry instead                                  |
| Copy of the planner snapshot                   | Live link to the brief                            | Stable, private, no coupling to planner internals                                    |

### 19.3 What this design does not do

Payments, bank or wallet links, receipt OCR, public or discoverable groups, changes to Cost Planner rules.

### 19.4 Remaining assumptions and questions

The decisions CS-01 to CS-05 are settled (section 0). These smaller points are assumptions this design made to apply
them; each is marked [A] where it is used.

| ID  | Assumption                                                                                                                                                                                  | Where      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| U-1 | Creating a standalone ledger needs a Member account with a verified email address, but not identity verification.                                                                           | 7.1.3      |
| U-2 | Correction fallback: if the author has left, deleted the account or not answered in 7 days, the owner plus one other organiser or affected participant (neither the requester) can approve. | 7.2.1      |
| U-3 | A receiver recording "I received" counts as the receiver's confirmation (CS-03), so it is confirmed at once.                                                                                | 7.3, 12.8  |
| U-4 | Foreign reference-rate source for Phase 5: manual rates first, a licensed source only if users ask.                                                                                         | 10.9       |
| U-5 | Former participants keep limited access until settled or 90 days after the ledger closes.                                                                                                   | CS-A6      |
| U-6 | Retention: tour-linked ledgers follow the tour; standalone ledgers 2 years after closing.                                                                                                   | 11.4, 14.4 |
| U-7 | A standalone ledger can be linked to the owner's tour only before confirmation and only if all its members are approved tour members.                                                       | 7.1.3      |
| U-8 | Record AM-4 (BIGINT paisa) and AM-7 (budget moves out of the tours module) in `Decisions.md`.                                                                                               | 7.9        |

---

## 20. References and Source Links

### 20.1 Competitor and market sources (read 4 to 13 December 2026)

1. Splitwise, App Store listing: <https://apps.apple.com/us/app/splitwise/id458023433>
2. Splitwise Help Center, "What is Simplify Debts?":
   <https://kb.splitwise.com/balances-and-expenses/what-is-simplify-debts>
3. IT Voice, "Splitwise has introduced restrictions on the number of free expenses users can add" (30 Dec 2023):
   <https://www.itvoice.in/splitwise-has-introduced-restrictions-on-the-number-of-free-expenses-users-can-add>
4. Tricount features page: <https://www.tricount.com/en/features>
5. Tricount, App Store listing: <https://apps.apple.com/us/app/tricount/id349866256>
6. Tricount Help Center article (participants, currencies, removed participants): <https://help.tricount.com/d/61447>
7. TechCrunch, "Bunq to acquire group expenses app Tricount" (3 May 2022):
   <https://techcrunch.com/2022/05/03/bunq-to-acquire-group-expenses-app-tricount/>
8. Splid, App Store listing: <https://apps.apple.com/gb/app/splid-split-group-bills/id991473495>
9. Settle Up, App Store listing: <https://apps.apple.com/app/id737534985>
10. Settle Up tips (debt minimisation, weights, exchange rates, Group Premium): <https://settleup.io/tips>
11. TravelSpend, App Store listing: <https://apps.apple.com/us/app/id1434284824>
12. Wanderlog, travel budget and expense splitting page: <https://wanderlog.com/travel-budget-expense-splitting-app>
13. Wanderlog, App Store listing: <https://apps.apple.com/app/id1476732439>
14. The Business Standard, "Bangladesh handles over 8% of global daily mobile money transactions in 2024" (24 Jul 2025):
    <https://www.tbsnews.net/economy/bangladesh-handles-over-8-global-daily-mobile-money-transactions-2024-1196341>
15. C. Patcaş, "The debts' clearing problem: a new approach", Acta Universitatis Sapientiae, Informatica 3(2), 2011:
    <https://arxiv.org/abs/1111.3663>

### 20.2 Internal sources

`Features/Verified Users Interface.md` (13.1 to 13.3, 16.3, AC-19), `Features/Verified Users Interface Architechture.md`
(4, 5.5, 6, 12, 16), `Features/Cost-Planner.md`, `Features/Platform-Foundation.md` (11.3, 18, 19),
`Features/Execution.md`, `Docs/api/API.md` (1 to 3, 5.24), `Docs/Offline-Frontend-Guideline.md` (2), `Docs/Design.md`,
`Docs/Decisions.md` (2026-11-22 palette), `Docs/UI-Architecture.md` (1.1, 2.1), `Docs/ISSUES_M1_FRONTEND.md` (treated as
the audit report), `Docs/Testing-and-Implementation-Irfan.md` (T-11), and the code files listed at the top of this
document.
