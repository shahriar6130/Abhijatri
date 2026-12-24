# Cost Splitter V2 Specification (Proposal)

**Status: Proposal. Every feature and decision here is Pending Team Approval.** Nothing in this document is approved for implementation. **Date:** 22 December 2026. **Owner of decisions:** Shahriar (project lead). **Reviewers:** Abdullah (frontend), Muhtasim (backend), Irfan (QA). **Branch:** `issues/cost-splitter`.

**Based on:**

- [Audit Report](COST_SPLITTER_AUDIT_REPORT.md): what works, defects #183 to #187, and coverage gaps
- [Competitive Analysis](COST_SPLITTER_COMPETITIVE_ANALYSIS.md)
- The current design, [`Docs/Features/Cost-Splitter-System-Design.md`](https://github.com/shahriar6130/Abhijatri/blob/main/Docs/Features/Cost-Splitter-System-Design.md) (Revision 2, here called "the V1 design"), with its approved decisions CS-01 to CS-05 and constraints 1 to 7

V2 keeps all of the V1 design and changes only what is listed here. Where this document says "unchanged", the V1 design section named is still the specification.

### How to review

| Reviewer | Read first | Answer |
| --- | --- | --- |
| Shahriar | Sections 1 to 7, 22 to 24 | Scope (which tiers ship), decisions D-01 to D-09 |
| Abdullah | Sections 8, 9, 18 and the frontend lines of section 7 | Effort and UX of V2-02, 03, 09, 10, 12, 15 |
| Muhtasim | Sections 10 to 17, 20 | API and data changes for V2-01, 04, 08, 11, 14 |
| Irfan | Section 19 and the test matrix | Testability, staging plan (V2-05), offline field test (V2-06) |

Comment on the pull request line that holds the requirement. Approval is recorded in the decision register (section 24) and the backlog sheet of the test matrix.

---

## 1. Product Vision

Make the Cost Splitter the place where an Abhijatri group trip's money is settled without arguments. That means four things:

- every shared cost is recorded once, on any network, in any currency the group paid in
- split fairly to the paisa
- settled by the group's own bKash, Nagad or cash payments, which count only when received
- compared with the budget the trip was planned with

V2 is not about more features. It makes the built feature dependable in the field and closes the travel gaps that standalone apps already cover.

## 2. Current Feature Assessment

The Audit Report section 3 holds the full inventory. In short:

| Area | Assessment |
| --- | --- |
| Calculations (split, round, balance, minimise) | **Strong.** Correct in every live test; shared vectors run in Python and TypeScript |
| Permissions and integrity | **Strong.** Every forbidden action tried was refused; versioned edits; idempotent retries |
| Settlement model | **Strong.** Pending until the receiver confirms; overpay guard; cancel needs both sides |
| Travel fit | **Good.** Dates, per-day budget, Trip Brief budget, tour link. **Gap:** no foreign-currency field |
| Evidence attachments | **Missing** (receipts) |
| Reach | **Gap.** In-app notifications only for ledgers |
| Field readiness | **Unproven.** Offline and two-person journeys never run outside tests |
| Hygiene | Five open defects, all P2 or P3 |

## 3. Problems With the Current Version

| # | Problem | Source | V2 item |
| --- | --- | --- | --- |
| P-1 | Duplicate names make balances ambiguous | #184 | V2-01 |
| P-2 | A budget typed at creation can vanish | #183 | V2-02 |
| P-3 | Unnamed controls block screen-reader users | #186 | V2-03 |
| P-4 | Any text marks an expense as having a receipt | #185 | V2-04 |
| P-5 | Two-person and offline journeys are untested in the field | Audit 8 | V2-05, V2-06 |
| P-6 | Reminder jobs and legacy routes are untested (0 %) | Audit 5 | V2-07 |
| P-7 | Cross-border trips cannot enter foreign amounts in the form | Audit 3 | V2-09 |
| P-8 | No receipts | Audit 3 | V2-08 |
| P-9 | "Please confirm" requests can sit unseen | Audit 3 | V2-11 |
| P-10 | The counter text contradicts the list | #187 | Fix only |

## 4. Goals and Non-Goals

**Goals (measurable):**

| Id | Goal | Measure |
| --- | --- | --- |
| G-1 | No ambiguous or silently lost data | #183, #184, #185 closed; regression tests in CI |
| G-2 | Field-proven | Two-account staging journey and phone offline test pass before release |
| G-3 | Travel-complete | A foreign-currency expense can be entered and shows its rate |
| G-4 | Fewer stuck payments | Median time from "I paid" to "confirmed" under 24 h on staging pilots (V2-11) |
| G-5 | Accessible | 0 axe label violations on ledger pages |
| G-6 | Tested | `app/ledgers` coverage at least 80 % |

**Non-goals (unchanged from the V1 design, section 19.3, plus):**

- Processing payments or linking wallets.
- Receipt OCR.
- Recurring expenses.
- Public groups.
- Live exchange-rate feeds. Revisit only through D-03.
- Any change to Cost Planner rules (`planner-rules-1.0.0`).

## 5. Target Users and Use Cases

The users are unchanged from the V1 design section 7: a trip organiser, the trip's participants (members who joined and placeholders who have not), a TourMate tour's members, and a former participant settling up.

| Use case | User | V2 change |
| --- | --- | --- |
| UC-1 Weekend trip with friends, all in BDT | Organiser plus 3 to 8 friends | Distinct names; budget kept at creation |
| UC-2 Cross-border trip (Kolkata, Kathmandu, Bangkok) | Group of 4 to 6 | Foreign-currency entry with the rate they paid |
| UC-3 Dispute over a hotel bill | Participant | Receipt photo on the expense |
| UC-4 Settling after the trip | Debtor and receiver | "Ask to pay" message; push to confirm |
| UC-5 Haor or hill trip with no signal | Everyone | Offline proven on phones |
| UC-6 TourMate tour | Tour members | Optional day and stop on an expense (Could Have) |

## 6. Competitor-Inspired Opportunities

From the [Competitive Analysis](COST_SPLITTER_COMPETITIVE_ANALYSIS.md) section 3:

| Opportunity | Inspired by | Adopt? |
| --- | --- | --- |
| Manual or editable exchange rate on an expense | Settle Up [O] | **Yes** (V2-09), manual only unless D-03 says otherwise |
| Free receipt photos | Tricount [O] | **Yes** (V2-08) through the existing media pipeline |
| Payment request | Tricount [O] | **Yes, adapted** (V2-10): a share-sheet message, no wallet data |
| Push for expenses and settlements | Settle Up, Splitwise [O] | **Yes** (V2-11) |
| Turn simplification off | Splitwise, Settle Up [O] | **Could** (V2-14) |
| Search history | Splitwise Pro [O] | **Could** (V2-15) |
| Comments | Splitwise [O] | **Later**, through tour chat (V2-16) |
| OCR, recurring, wallet payments | Splitwise | **No** (section 4) |

## 7. Proposed V2 Feature Set

All items are **Pending Team Approval**. Sizes: S (up to 2 days), M (up to 1 week), L (up to 2 weeks), XL (more).

### 7.1 Summary by tier

| Tier | Items |
| --- | --- |
| Must Have | V2-01 Distinct participant names; V2-02 Budget saved together with the ledger; V2-03 Accessible forms and a ledger accessibility check; V2-04 Close the receipt_object hole; V2-05 Two-account release check on staging; V2-06 Offline field test on a phone; V2-07 Tests for reminders, migration and reports |
| Should Have | V2-08 Receipt photos; V2-09 Foreign-currency entry in the form; V2-10 Payment request message; V2-11 Settlement and expense push notifications; V2-12 Budget versus actual by day and category |
| Could Have | V2-13 Itinerary-linked expenses; V2-14 Direct-debts mode; V2-15 Expense search |
| Future Consideration | V2-16 Comments on expenses; V2-17 Receipt OCR and itemisation; V2-18 Recurring expenses; V2-19 In-app payments (bKash/Nagad API) |

### 7.2 Feature catalogue

Each card has the fields asked for in the brief. "Competitor reference" uses the tags in the Competitive Analysis.

#### V2-01 Distinct participant names

| Field | Value |
| --- | --- |
| Priority tier | Must Have (P1) |
| Status | **Pending Team Approval** |
| User problem solved | Two people with one name make every balance and payment ambiguous (#184). |
| Competitor reference | Splitwise and Settle Up tie people to accounts or contacts (not verified for duplicate handling). |
| Current implementation | Not prevented. |
| Proposed behaviour | Refuse a repeated name in a ledger (NFC, case and space insensitive); suggest 'Rafi (2)'; members who join with a clashing display name pick a short label. |
| Frontend impact | Wizard and People inline errors |
| Backend impact | Uniqueness check in create, add, rename; 409 DUPLICATE_NAME |
| Database impact | Optional unique index on (ledger_id, lower(label)) for current participants |
| Dependencies | None |
| Complexity | S |
| Acceptance criteria | No ledger can show two identical labels; tests for create, add, rename, join. |
| Open decisions | D-01: block or auto-suffix? |
| Lead | Muhtasim |

#### V2-02 Budget saved together with the ledger

| Field | Value |
| --- | --- |
| Priority tier | Must Have (P1) |
| Status | **Pending Team Approval** |
| User problem solved | A budget typed in the wizard can vanish without a message (#183). |
| Competitor reference | n/a (our own flow) |
| Current implementation | Plan saved by a second request whose error is ignored. |
| Proposed behaviour | Send the plan inside POST /ledgers (already in the schema) and validate min <= max on the page. |
| Frontend impact | Step 3 validation and error |
| Backend impact | None (schema exists); keep one transaction |
| Database impact | None |
| Dependencies | None |
| Complexity | S |
| Acceptance criteria | min > max blocked on the page; a server refusal is shown; no silent loss. |
| Open decisions | None |
| Lead | Abdullah |

#### V2-03 Accessible forms and a ledger accessibility check

| Field | Value |
| --- | --- |
| Priority tier | Must Have (P2) |
| Status | **Pending Team Approval** |
| User problem solved | Some controls have no accessible name (#186). |
| Competitor reference | n/a |
| Current implementation | Expense form fine; People, Budget, Create step 3 not. |
| Proposed behaviour | Name every control; add axe to the Playwright journey for /ledgers pages in both languages. |
| Frontend impact | Labels; axe in CI |
| Backend impact | None |
| Database impact | None |
| Dependencies | Playwright journey (V2-05) |
| Complexity | S |
| Acceptance criteria | axe: 0 label/select-name violations on ledger pages. |
| Open decisions | None |
| Lead | Abdullah |

#### V2-04 Close the receipt_object hole

| Field | Value |
| --- | --- |
| Priority tier | Must Have (P2) |
| Status | **Pending Team Approval** |
| User problem solved | Any text can mark an expense as having a receipt (#185). |
| Competitor reference | n/a |
| Current implementation | Accepted unchecked. |
| Proposed behaviour | Refuse the field until V2-08 ships. |
| Frontend impact | None |
| Backend impact | 422 NOT_SUPPORTED |
| Database impact | Clean any test rows |
| Dependencies | None |
| Complexity | S |
| Acceptance criteria | Field refused; no unreal has_receipt. |
| Open decisions | None |
| Lead | Muhtasim |

#### V2-05 Two-account release check on staging

| Field | Value |
| --- | --- |
| Priority tier | Must Have (P1) |
| Status | **Pending Team Approval** |
| User problem solved | Confirm/reject, invitations and permissions were never exercised on the live stack with two real people. |
| Competitor reference | n/a |
| Current implementation | Covered by automated tests only. |
| Proposed behaviour | Two seeded verified test accounts on a staging deployment; a scripted Playwright journey (create, invite, join, expense, pay, confirm, reject, correction) run before each release. |
| Frontend impact | Test ids where missing |
| Backend impact | Staging seed script |
| Database impact | Staging database |
| Dependencies | Staging environment, test accounts (D-06) |
| Complexity | M |
| Acceptance criteria | Journey passes on staging before every release; evidence attached to the release. |
| Open decisions | D-06: staging host and account owner |
| Lead | Irfan |

#### V2-06 Offline field test on a phone

| Field | Value |
| --- | --- |
| Priority tier | Must Have (P1) |
| Status | **Pending Team Approval** |
| User problem solved | Offline entry is unit-tested but never tried on a real phone with no signal. |
| Competitor reference | Tricount, Splid, Settle Up, Splitwise all list offline entry. |
| Current implementation | Built (IndexedDB queue), not field-tested. |
| Proposed behaviour | Run the offline group on a mid-range Android phone: airplane mode, 10 queued writes, conflict, reinstall warning. |
| Frontend impact | Fixes from findings |
| Backend impact | Fixes from findings |
| Database impact | None |
| Dependencies | V2-05 |
| Complexity | M |
| Acceptance criteria | Report with results; no lost or duplicated write. |
| Open decisions | None |
| Lead | Irfan |

#### V2-07 Tests for reminders, migration and reports

| Field | Value |
| --- | --- |
| Priority tier | Must Have (P2) |
| Status | **Pending Team Approval** |
| User problem solved | jobs.py and legacy.py have 0 % and reports.py 36 % coverage. |
| Competitor reference | n/a |
| Current implementation | Untested paths in production code. |
| Proposed behaviour | Integration tests for reminder jobs, the tour-budget migration path and CSV/report edge cases. |
| Frontend impact | None |
| Backend impact | Tests |
| Database impact | None |
| Dependencies | None |
| Complexity | M |
| Acceptance criteria | Coverage of app/ledgers >= 80 %; jobs and legacy covered. |
| Open decisions | None |
| Lead | Irfan |

#### V2-08 Receipt photos

| Field | Value |
| --- | --- |
| Priority tier | Should Have (P2) |
| Status | **Pending Team Approval** |
| User problem solved | People want proof of a bill; disputes are settled by looking at the receipt. |
| Competitor reference | Tricount (free), Settle Up (Premium), Splitwise Pro (with OCR). |
| Current implementation | Not built (Phase 5 open item). |
| Proposed behaviour | Photo through the existing media pipeline (quarantine, EXIF strip, private bucket), visible to ledger participants only, deleted with the expense after retention. |
| Frontend impact | Attach and view |
| Backend impact | Upload intent, ownership check, signed view URL |
| Database impact | New ledger_receipts table modelled on review_media |
| Dependencies | app/media.py, storage costs (D-04) |
| Complexity | L |
| Acceptance criteria | Only participants can view; EXIF removed; owner sees size limits. |
| Open decisions | D-04: retention and size limits |
| Lead | Muhtasim |

#### V2-09 Foreign-currency entry in the form

| Field | Value |
| --- | --- |
| Priority tier | Should Have (P2) |
| Status | **Pending Team Approval** |
| User problem solved | Trips to India, Nepal or Thailand are paid in other currencies; the API supports it but the form does not. |
| Competitor reference | Splitwise (conversion is Pro), Tricount (daily rate), Settle Up (editable rate), Splid (150+ currencies). |
| Current implementation | API only (manual rate). |
| Proposed behaviour | 'Paid in another currency' toggle: amount, currency, rate typed by the traveller; BDT computed and frozen; the rate is shown on the expense. |
| Frontend impact | Form fields and display |
| Backend impact | Existing 'original' handling; validation messages |
| Database impact | None |
| Dependencies | Rate source decision (D-03) |
| Complexity | M |
| Acceptance criteria | Entering USD 20 at 122.50 stores ৳2,450.00 and shows the rate. |
| Open decisions | D-03: manual only, or a reference rate source? |
| Lead | Abdullah |

#### V2-10 Payment request message

| Field | Value |
| --- | --- |
| Priority tier | Should Have (P2) |
| Status | **Pending Team Approval** |
| User problem solved | Asking a friend to pay is awkward; people copy numbers by hand. |
| Competitor reference | Tricount 'payment request'; Splitwise payment integrations (US/India only). |
| Current implementation | Not available. |
| Proposed behaviour | 'Ask to pay' shares a text (amount, ledger, link) through the phone's share sheet. No account numbers are stored or sent by Abhijatri; the payer still records the payment. |
| Frontend impact | Share action |
| Backend impact | Signed deep link to the settle screen |
| Database impact | None |
| Dependencies | None |
| Complexity | S |
| Acceptance criteria | Shared text opens the settle screen with the amount filled; nothing about the receiver's wallet is stored. |
| Open decisions | D-02: include the receiver's own bKash number typed at send time? |
| Lead | Abdullah |

#### V2-11 Settlement and expense push notifications

| Field | Value |
| --- | --- |
| Priority tier | Should Have (P2) |
| Status | **Pending Team Approval** |
| User problem solved | Receivers miss 'please confirm' requests, so payments stay pending. |
| Competitor reference | Settle Up and Splitwise list push notifications. |
| Current implementation | In-app notifications exist (ledger.settlement_to_confirm, reminders); web push exists elsewhere in the app. |
| Proposed behaviour | Route ledger.settlement_to_confirm and ledger.reminder_unsettled through web push with per-ledger mute. |
| Frontend impact | Mute setting |
| Backend impact | Notification rules |
| Database impact | Preference rows |
| Dependencies | Web push (migration 0031) |
| Complexity | M |
| Acceptance criteria | A receiver gets a push within a minute; muting works. |
| Open decisions | None |
| Lead | Muhtasim |

#### V2-12 Budget versus actual by day and category

| Field | Value |
| --- | --- |
| Priority tier | Should Have (P3) |
| Status | **Pending Team Approval** |
| User problem solved | Travellers want to know if they are on budget mid-trip. |
| Competitor reference | TravelSpend and Wanderlog show budgets; Splitwise charts are Pro. |
| Current implementation | Plan comparison and charts exist. |
| Proposed behaviour | One 'Are we on budget?' card on Overview: spent per person per day against the plan, with category bars. |
| Frontend impact | Card |
| Backend impact | Existing plan comparison |
| Database impact | None |
| Dependencies | None |
| Complexity | M |
| Acceptance criteria | Card matches plan comparison numbers. |
| Open decisions | None |
| Lead | Abdullah |

#### V2-13 Itinerary-linked expenses

| Field | Value |
| --- | --- |
| Priority tier | Could Have (P3) |
| Status | **Pending Team Approval** |
| User problem solved | In a tour, expenses belong to days and stops; the itinerary already knows them. |
| Competitor reference | Wanderlog combines itinerary and budget. |
| Current implementation | Tour link exists (tour_link.py); no day/stop link. |
| Proposed behaviour | Optional 'day' and 'stop' on an expense in a tour ledger, filled from the TourMate itinerary. |
| Frontend impact | Picker |
| Backend impact | tour_link adapter |
| Database impact | Nullable columns |
| Dependencies | TourMate itinerary API |
| Complexity | L |
| Acceptance criteria | Expenses filter by day; no change for standalone ledgers. |
| Open decisions | D-05: worth it before more users? |
| Lead | Shahriar |

#### V2-14 Direct-debts mode

| Field | Value |
| --- | --- |
| Priority tier | Could Have (P3) |
| Status | **Pending Team Approval** |
| User problem solved | Some groups prefer to pay back only the person who paid for them. |
| Competitor reference | Splitwise 'Simplify debts' toggle; Settle Up can turn simplification off. |
| Current implementation | Always minimised. |
| Proposed behaviour | Ledger setting: minimised (default) or direct debts. |
| Frontend impact | Toggle |
| Backend impact | Pairwise netting path |
| Database impact | One column |
| Dependencies | None |
| Complexity | S |
| Acceptance criteria | Toggle changes suggestions only, never balances. |
| Open decisions | None |
| Lead | Muhtasim |

#### V2-15 Expense search

| Field | Value |
| --- | --- |
| Priority tier | Could Have (P3) |
| Status | **Pending Team Approval** |
| User problem solved | Long trips have 100+ expenses. |
| Competitor reference | Splitwise Pro: search full history. |
| Current implementation | Category and 'includes me' filters. |
| Proposed behaviour | Text search over description and note. |
| Frontend impact | Search box |
| Backend impact | Query param |
| Database impact | Trigram index optional |
| Dependencies | None |
| Complexity | S |
| Acceptance criteria | Finds by any word in 50 ms on 5,000 rows. |
| Open decisions | None |
| Lead | Abdullah |

#### V2-16 Comments on expenses

| Field | Value |
| --- | --- |
| Priority tier | Future Consideration (P3) |
| Status | **Pending Team Approval** |
| User problem solved | Questions about an expense end up in chat. |
| Competitor reference | Splitwise comments. |
| Current implementation | Note field and flags; tour chat exists. |
| Proposed behaviour | Link 'Ask in tour chat' for tour ledgers instead of a new comment system. |
| Frontend impact | Link |
| Backend impact | None |
| Database impact | None |
| Dependencies | Tour chat |
| Complexity | S |
| Acceptance criteria | n/a |
| Open decisions | D-05 |
| Lead | Shahriar |

#### V2-17 Receipt OCR and itemisation

| Field | Value |
| --- | --- |
| Priority tier | Future Consideration (P3) |
| Status | **Pending Team Approval** |
| User problem solved | Typing long bills is slow. |
| Competitor reference | Splitwise Pro OCR. |
| Current implementation | Not built. |
| Proposed behaviour | Revisit after V2-08 usage data. |
| Frontend impact | n/a |
| Backend impact | n/a |
| Database impact | n/a |
| Dependencies | V2-08 |
| Complexity | XL |
| Acceptance criteria | n/a |
| Open decisions | n/a |
| Lead | Shahriar |

#### V2-18 Recurring expenses

| Field | Value |
| --- | --- |
| Priority tier | Future Consideration (P3) |
| Status | **Pending Team Approval** |
| User problem solved | Rent and subscriptions; not trips. |
| Competitor reference | Splitwise, Settle Up Premium. |
| Current implementation | Not built. |
| Proposed behaviour | Not planned: trips are short. |
| Frontend impact | n/a |
| Backend impact | n/a |
| Database impact | n/a |
| Dependencies | None |
| Complexity | M |
| Acceptance criteria | n/a |
| Open decisions | n/a |
| Lead | Shahriar |

#### V2-19 In-app payments (bKash/Nagad API)

| Field | Value |
| --- | --- |
| Priority tier | Future Consideration (P3) |
| Status | **Pending Team Approval** |
| User problem solved | Paying from the app would be faster. |
| Competitor reference | Splitwise Venmo/PayPal (US), Paytm (India). |
| Current implementation | Out of scope by design (no payment data). |
| Proposed behaviour | Not planned: licensing, PCI-like duties, constraint 'track, do not process'. |
| Frontend impact | n/a |
| Backend impact | n/a |
| Database impact | n/a |
| Dependencies | Legal review |
| Complexity | XL |
| Acceptance criteria | n/a |
| Open decisions | n/a |
| Lead | Shahriar |

## 8. Detailed User Journeys

### J-1 Create a ledger with a budget (V2-01, V2-02)

1. Organiser opens **New ledger** and enters a title and dates.
2. Types names: "Rafi", "Tania", "rafi ". The third box shows at once: "Rafi is already in this ledger. Use a different name, e.g. Rafi K." **Next** stays disabled until the names are distinct.
3. On the budget step, chooses "Whole group, whole trip", min 30,000, max 10,000. The page shows "Maximum must be at least the minimum", and **Create** stays disabled.
4. Fixes the values and presses **Create**. One request creates the ledger and the plan together. If the server refuses the plan, nothing is created and the error is shown on the step.

### J-2 Expense paid abroad (V2-09)

1. On a Kathmandu trip, Tania opens **Add expense** and switches on **Paid in another currency**.
2. Picks NPR, types 4,500, and types the rate they got: 0.89 BDT per NPR.
3. The form shows "= ৳4,005.00 at 0.89, rate entered by you", then the split preview in BDT.
4. The expense shows "NPR 4,500 at 0.89 = ৳4,005.00". Only an edit changes the rate, and the edit appears in the history.

### J-3 Receipt (V2-08)

1. Babu adds "Hotel ৳4,800" and attaches a photo.
2. The photo uploads through the media pipeline and is checked (quarantine, EXIF removed). Until the check passes, the expense shows "Receipt: checking".
3. Other participants tap **Receipt** and see the photo through a short-lived private link. Outsiders get 404.
4. Nila thinks the bill said ৳4,200. Nila requests a correction that quotes the receipt, as in the V1 journey (V1 design 9).

### J-4 Ask to pay and confirm (V2-10, V2-11)

1. Shahriar is owed ৳1,355.84 by Rafi. On **Who owes whom**, Shahriar taps **Ask to pay**.
2. The phone's share sheet opens with a Bangla text: amount, ledger name, and a link that opens Rafi's settle screen with the amount filled. Abhijatri stores no wallet number. If D-02 allows it, Shahriar may type their own bKash number into the message at send time. It is never saved.
3. Rafi pays by bKash, opens the link and records "I paid". The ledger shows "Waiting for Shahriar to confirm".
4. Shahriar gets a push notification ("Rafi says they paid ৳1,355.84; confirm?") and confirms. Only then do the balances change.

### J-5 No signal (V2-06 test, behaviour unchanged)

The behaviour is the V1 design section 15. V2 adds only the field test that proves it: 10 expenses and 2 settlements recorded in airplane mode, then reconnected; one conflicting edit is held for review; nothing is duplicated.

## 9. Frontend Requirements (Abdullah)

| Id | Requirement | Item |
| --- | --- | --- |
| FE-1 | Inline duplicate-name check in the create wizard and the People tab; show the server's `DUPLICATE_NAME` on the right field | V2-01 |
| FE-2 | Budget step: min ≤ max, both or neither; send `plan` inside `POST /ledgers`; never swallow errors | V2-02 |
| FE-3 | Every input and select has a visible label or a bilingual `aria-label`; add axe checks to the ledger Playwright journey | V2-03 |
| FE-4 | "Paid in another currency" in the expense form: ISO currency picker (a short list of likely currencies first), amount, rate; live BDT preview; shows the rate on the details page | V2-09 |
| FE-5 | Receipt attach, progress, "checking" state, view in a dialog; works on 3G; respects the storage control (FR17) | V2-08 |
| FE-6 | **Ask to pay** uses `navigator.share`, falling back to copying to the clipboard; Bangla and English templates | V2-10 |
| FE-7 | Per-ledger notification mute in People → settings | V2-11 |
| FE-8 | "Are we on budget?" card on Overview | V2-12 |
| FE-9 | Rename the list counter (fix #187) | Fix |

Unchanged: the screens and states in V1 design section 8.

## 10. Backend Requirements (Muhtasim)

| Id | Requirement | Item |
| --- | --- | --- |
| BE-1 | Label uniqueness within a ledger among current participants (NFC, casefold, trimmed) on create, add, rename and claim; `409 DUPLICATE_NAME` | V2-01 |
| BE-2 | Plan saved in the same transaction as the ledger when `plan` is present (the schema already allows it) | V2-02 |
| BE-3 | Refuse `receipt_object` until BE-5 ships (`422 NOT_SUPPORTED`) | V2-04 |
| BE-4 | Foreign currency: keep the Phase 5 `original` handling; validate ISO 4217 codes against a list; rate 0 < r ≤ 100,000 with at most 6 decimal places; BDT = round half up | V2-09 |
| BE-5 | Receipts: `POST /ledgers/{id}/expenses/{eid}/receipt-intent` returns an upload intent from `app/media.py`; when the upload completes, create the `ledger_receipts` row; `GET …/receipt` returns a short-lived signed URL to participants only | V2-08 |
| BE-6 | Route `ledger.settlement_to_confirm`, `ledger.reminder_unsettled` and `ledger.expense_added` (digest) through web push, honouring the per-ledger mute | V2-11 |
| BE-7 | Signed "ask to pay" deep link: ledger id, debtor participant id, amount, expiry 7 days, HMAC; opening it never reveals the ledger to a non-participant | V2-10 |
| BE-8 | Optional per-ledger `transfer_mode` (`MINIMISED` or `DIRECT`) | V2-14 |
| BE-9 | Tests for `jobs.py` and `legacy.py`, and edge cases in `reports.py`, to bring coverage to 80 % | V2-07 |

## 11. Database and Data Model Changes

All changes are additive and need one migration, `00xx_ledgers_v2` (the number is set when it is written).

| Table | Change | Item |
| --- | --- | --- |
| `ledger_participants` | Partial unique index on `(ledger_id, lower(normalize(label)))` where the participant is current, **if** D-01 chooses "block". The service check comes first; the index is the backstop | V2-01 |
| `ledger_receipts` (new) | One row per receipt: `expense_id`, uploader participant, storage key, state (`QUARANTINE`/`READY`/`REJECTED`), size, created_at. Modelled on `review_media` (migration 0016), which is the only media table today | V2-08 |
| `ledger_expenses` | Stop using the free-text `receipt_object` after the data check; `has_receipt` comes from `ledger_receipts` | V2-04, V2-08 |
| `ledger_participants` | `notify_muted boolean NOT NULL DEFAULT false` | V2-11 |
| `ledgers` | `transfer_mode text NOT NULL DEFAULT 'MINIMISED' CHECK (transfer_mode IN ('MINIMISED','DIRECT'))` | V2-14 |
| `ledger_expenses` | `tour_day date NULL`, `tour_stop_id uuid NULL` (tour ledgers only) | V2-13 (Could) |

Money stays `BIGINT` paisa (V1 amendment AM-4). Foreign amounts keep their own minor units and exponent (Phase 5 columns, unchanged).

## 12. API Contract Changes

| Method and path | Change |
| --- | --- |
| `POST /ledgers` | `plan` is validated and saved in the same transaction (already in the schema; now guaranteed) |
| `POST /ledgers`, `POST /participants`, `PATCH /participants/{id}` | New error `409 DUPLICATE_NAME` with `field_errors` |
| `POST`/`PATCH /expenses` | `receipt_object` refused with `422 NOT_SUPPORTED`; later replaced by `receipt_media_id` |
| `POST /ledgers/{id}/expenses/{eid}/receipt-intent` | New (V2-08) |
| `GET /ledgers/{id}/expenses/{eid}/receipt` | New: 302 to a signed URL, or 404 |
| `POST /ledgers/{id}/pay-requests` | New: returns `{url, text_bn, text_en}` for the share sheet (V2-10) |
| `PATCH /ledgers/{id}/participants/{me}` | Accepts `notify_muted` for yourself |
| `PATCH /ledgers/{id}` | Accepts `transfer_mode` (owner or organiser) |

Unchanged: idempotency, CSRF, `no-store`, 404 to strangers (V1 design 12.1). `Docs/api/API.md` gets the same changes when the work is approved.

## 13. Business Logic and Splitting Algorithms

The V1 engine is unchanged: largest remainder with a rotating tie-break; four methods; payers add up to the amount. Additions:

- **Foreign currency** (V2-09). The BDT amount is `round_half_up(foreign_minor × rate × 10^(2 − exponent))` paisa, computed once and frozen. Shares are then split in BDT. The engine function already exists for Phase 5; V2 adds UI and validation only.
- **Percent helper** (UX only). When the percent rows add up to 99.99 % or 100.01 %, the form offers "Give the 0.01 % to {name}". The engine rule of exactly 100.00 % stays.

## 14. Balance and Debt Simplification Strategy

- **Default unchanged:** the exact minimum number of transfers for up to 16 non-zero balances, greedy above that (V1 design 13.7). Verified live in the audit.
- **Option** (V2-14, Could Have): `DIRECT` mode nets each pair of people separately and never routes money through a third person. Suggestions change; balances never do. Switching mode is logged in the ledger's activity.
- **Pending settlements** keep being shown beside the balance, never inside it (CS-03, unchanged).

## 15. Security and Authorization Requirements

| Id | Requirement |
| --- | --- |
| SEC-1 | Receipts: private bucket, participants only, signed URLs valid for 5 minutes or less, EXIF stripped, quarantine before view; outsiders and staff get 404 (same rule as the ledger) |
| SEC-2 | Pay-request links: HMAC-signed, expire after 7 days, reveal nothing to someone who is not a participant (sign-in, then 404 if not a participant) |
| SEC-3 | No wallet or account numbers stored anywhere (the V1 note filter stays); a number typed into the share text is never sent to our server |
| SEC-4 | `receipt_object` closed (V2-04) before any receipt viewer ships |
| SEC-5 | Push payloads carry no amounts or names on the lock screen unless the user opts in; the default is "You have a payment to confirm" |

Unchanged: the role matrix and abuse limits (V1 design 14).

## 16. Error Handling and Data Consistency

- No client path may swallow a server error (the lesson of #183). Every caught error is shown or queued.
- Creating a ledger and its plan is one transaction.
- Duplicate-name checks run inside the ledger row lock that `add_participant` already takes, so two parallel adds cannot both pass.
- Receipt linking is idempotent per expense version. A failed upload leaves the expense valid, with no receipt.
- Offline conflicts stay "needs attention" and are never overwritten (constraint 4, unchanged).

## 17. Performance and Scalability

- Receipts: compress on the device to at most 1600 px on the long side and about 300 KB before upload; the server limit is 5 MB; at most 1 receipt per expense in V2 (D-04).
- Push sending runs in the existing job runner; target delivery is under 60 s.
- Expense search (V2-15): a trigram index only if search ships; target 50 ms on 5,000 expenses (the existing per-ledger limit).
- Engine limits are unchanged: 30 participants, 5,000 expenses, 2,000 settlements per ledger.

## 18. Accessibility and Responsive Requirements

- WCAG 2.2 AA on every ledger page in both languages.
- Every control has an accessible name (V2-03).
- Targets are at least 44 × 44 px, as the current `min-h-11` already gives.
- Amounts are announced with the currency.
- The receipt viewer is keyboard-operable and has alt text ("Receipt for {description}").
- Pages are laid out for a 375 px wide phone first.
- The floating "Add expense" button never covers the last item (verified in the audit; keep it so).

## 19. Testing Strategy and Acceptance Criteria (Irfan)

| Layer | V2 addition |
| --- | --- |
| Unit | Duplicate-name normalisation; FX rounding vectors added to `ledger_examples.json` and run in Python and TypeScript |
| Integration (PostgreSQL) | DUPLICATE_NAME on create, add, rename, claim; plan in create; receipt intent ownership; pay-request links; reminder jobs; legacy routes |
| End-to-end (Playwright, staging) | J-1 to J-4 with two seeded accounts; axe on every ledger page; mobile 375 px |
| Field | J-5 on a mid-range Android phone (V2-06) |
| Regression | All 92 audit cases in `COST_SPLITTER_TEST_MATRIX.xlsx`. Blocked and Not Run rows become runnable on staging |

**Release gate for V2:**

- All Must Have items done.
- Issues #183 to #187 closed.
- The staging journey has passed.
- The offline field report has no lost or duplicated write.
- Coverage is at least 80 %.

## 20. Migration and Backward Compatibility

- One additive migration. No existing column changes type. The partial unique index (if D-01 says "block") is created after a data check. Existing duplicates are renamed "Rafi (2)" in the same migration, with a ledger event so the change is visible.
- `receipt_object`: a data check, then values are set to NULL in ledgers that are not test ledgers (none are expected to have one). The column can be removed one release later.
- API: new errors and fields only. Old clients keep working, because a duplicate name was never valid input in practice.
- The offline outbox schema is unchanged. Queued writes that now get `DUPLICATE_NAME` go to "needs attention".

## 21. Dependencies and Risks

| Dependency or risk | Effect | Mitigation |
| --- | --- | --- |
| Staging deployment and test accounts (D-06) | V2-05 cannot start | Decide the host and owner at the review |
| Media pipeline capacity and storage cost | V2-08 | Limits in section 17; retention decision D-04 |
| Web push permission rates are low | V2-11 has little effect | In-app notifications stay; ask for permission only after the first settlement |
| Exchange-rate data licensing | V2-09 if a reference rate is wanted | Manual rate only (D-03) |
| Scope creep from competitor features | Delays the Must Have items | Tiers in section 22; non-goals in section 4 |
| Claiming a differentiator we have not checked | Credibility at the defence | D-08: check by hand first |

## 22. MVP Versus Future Enhancements

| V2 MVP (Must Have) | V2 if time allows (Should Have) | Later (Could Have and Future) |
| --- | --- | --- |
| V2-01 Distinct names | V2-08 Receipt photos | V2-13 Itinerary-linked expenses |
| V2-02 Budget saved with the ledger | V2-09 Foreign-currency entry | V2-14 Direct-debts mode |
| V2-03 Accessible forms | V2-10 Ask to pay | V2-15 Search |
| V2-04 Close the receipt hole | V2-11 Push notifications | V2-16 Comments via tour chat |
| V2-05 Two-account staging check | V2-12 Budget card | V2-17 OCR, V2-18 Recurring, V2-19 Payments (not planned) |
| V2-06 Offline field test | | |
| V2-07 Coverage to 80 % | | |

## 23. Proposed Implementation Phases

Each phase starts only after the review approves it.

| Phase | Content | Owners | Size |
| --- | --- | --- | --- |
| 0. Fixes | #183 to #187 (V2-01 to V2-04, counter text) | Abdullah, Muhtasim | About 1 week |
| 1. Proof | V2-05 staging journey, V2-06 phone offline test, V2-07 coverage | Irfan, with Muhtasim | About 1.5 weeks |
| 2. Travel gaps | V2-09 foreign currency, V2-08 receipts | Abdullah, Muhtasim | About 2.5 weeks |
| 3. Reach | V2-11 push, V2-10 ask to pay, V2-12 budget card | All | About 1.5 weeks |
| 4. Optional | Could Have items chosen at the review | As assigned | n/a |

These estimates are a planning aid made without the team's input. Each owner should replace them with their own.

## 24. Open Product Decisions Requiring Team Approval

| Id | Feature or proposal | Problem | Recommended approach | Alternatives | Trade-offs | Input needed from | Decision owner | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D-01 | V2-01 duplicate names | Ambiguous balances (#184) | Block exact clashes and suggest "Rafi (2)" | Auto-suffix silently; warn only | Blocking is clearest. Auto-suffix is faster but surprises people | Abdullah, Muhtasim | Shahriar | Pending Team Approval |
| D-02 | V2-10 ask to pay | Asking to be paid is awkward | Share text with amount and link; the sender may type their own wallet number into the text at send time, never stored | Never allow a number; store a wallet number on the profile | Storing breaks the "no payment data" rule; never allowing is less useful | Muhtasim (privacy) | Shahriar | Pending Team Approval |
| D-03 | V2-09 exchange rate | Cross-border trips | Manual rate typed by the traveller, frozen | Reference rate from a licensed feed | A feed adds licensing and cost; manual matches what was actually paid | Muhtasim | Shahriar | Pending Team Approval |
| D-04 | V2-08 receipts | Proof for disputes | 1 photo per expense, 5 MB limit; kept while the ledger exists, deleted 90 days after the ledger is deleted or the member leaves | Several photos; keep forever | Cost and privacy against convenience | Muhtasim, Irfan | Shahriar | Pending Team Approval |
| D-05 | V2-13 and V2-16 tour features | Itinerary and comments | Defer to after V2 | Build in V2 | Effort against differentiation | Abdullah | Shahriar | Pending Team Approval |
| D-06 | V2-05 staging | No two-person proof | A staging deployment with two seeded verified test accounts owned by Irfan | Test on production with real friends' accounts | Production testing touches real data | Irfan | Shahriar | Pending Team Approval |
| D-07 | Date sanity | A ledger without dates accepts any past date | Accept dates within 1 year before today when no ledger dates are set | Keep as is | A stricter rule may block late entries | Muhtasim | Shahriar | Pending Team Approval |
| D-08 | Defence claims | "Receiver-confirmed settlements" may not be unique | Check the four competitor apps by hand before claiming it is unique | Claim it now | Credibility | Irfan | Shahriar | Pending Team Approval |
| D-09 | V2 scope | Time is limited | Ship the Must Have items, then choose Should Have items by the phase 1 results | Ship everything at once | Reliability first, against a longer feature list | All | Shahriar | Pending Team Approval |
