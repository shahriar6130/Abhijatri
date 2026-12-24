# Ticket 02: Community-Powered Post-Tour Expense Collection

| Field | Value |
| --- | --- |
| Issue title | After a trip: prompt to share actual costs, track "post-trip data pending", and give staff a review queue |
| Labels | `feature`, `backend`, `frontend`, `cost-estimator`, `community` |
| Priority | P2 |
| Milestone | Everything in this ticket by 3 Jan 2027; using the data in the estimator is a separate step after 10 Jan 2027 |
| Owner | Muhtasim (`muhtasim-apon`) backend; Abdullah (`abdullahsorwar`) screens |
| QA owner | Irfan (`Ir-Rafi`) |
| GitHub issue | #267 |
| Branch | `feat/post-tour-expense-collection` |

## Context

The proposal says recent moderated community reports feed the variable price categories (accommodation, food, local
transport), and that the planner's accuracy is measured against real trips (proposal "Cost planner" sections). Real
spending is the only way to keep prices current.

## What already exists (audit of main 834bb0a, 24 Dec 2026)

Much of the idea is already built inside the Cost Splitter and TourMate. This ticket must reuse it, not build a second form.

| Part of the idea | State | Evidence |
| --- | --- | --- |
| Actual expenses by category | Done | Cost Splitter records every expense in the planner's own 8 categories: intercity_transport, accommodation, food, local_transport, entry_fee, guide_permit, activity, other (`backend/app/ledgers/models.py` `CATEGORIES`) |
| Tour reaches an end | Done, automatic | A daily job moves a tour from ONGOING to COMPLETED after its end date (`backend/app/tours/jobs.py`); there is no manual "close tour" action |
| Close the expense record | Done | `POST /ledgers/{id}/close` |
| Opt-in "Help improve estimates" after closing | Done | `POST /ledgers/{id}/feedback`: organiser offers, every participant must agree, one "no" ends it (`backend/app/ledgers/reports.py`, spec Cost-Splitter-System-Design.md 16.6) |
| Anonymised record (destination, dates, party size, category totals in BDT, no names) | Done | `ledger_feedback_candidates` table |
| Planned vs actual | Partly | Ledger shows the planned budget or Trip Brief total vs spending at total level only (`ledgers/service.py` `plan_summary`); no per-category comparison |
| Community vs independently verified prices | Done in the data model | Planner price records carry `source_type` and `reports`; Review/Guide data have `COMMUNITY_REPORT` |
| Prompt when a tour ends | Missing | Nothing asks the group to share costs when the tour completes |
| "Post-trip data pending" state | Missing | No such flag on tours or ledgers |
| Places actually visited | Missing | Candidate stores one destination only |
| Staff review of candidates | Missing | Candidates are written but nothing reads them; status NEW/USED/DISMISSED is never changed; no staff screen |
| Turning a candidate into a community price | Missing | Spec says staff may make a moderated `community_report` price through the normal provenance flow; not built |

## Problem statement

The data is already being captured during the trip, but at the end the group is never asked to share it, nobody can see
which trips still owe their summary, and the shared summaries go into a table no one looks at. So no real-world cost data
reaches the team.

## Scope (only the remaining work)

In scope:

1. **End-of-trip prompt.** When a tour becomes COMPLETED (and when an owner closes a standalone ledger), the organiser sees
   "Close the expense record and share costs?" on the tour and ledger pages and gets one in-app notification. Skipping is
   allowed.
2. **Pending flag.** A ledger that is linked to a completed tour (or closed) and has not been shared or declined shows
   "Post-trip data pending" to its members, with a link to finish. Declining clears it; it is never shown to others.
3. **Places visited (optional).** On the share step, members may tick the places they visited, from Ticket 01 (#266)'s places.
   Stored as place ids on the candidate; skipped if Ticket 01 (#266) is not merged.
4. **Planned vs actual by category.** On a closed ledger with a plan (Trip Brief or budget), show per-category planned vs
   actual and the difference. Same numbers go into the candidate.
5. **Staff review queue** in the staff app: list of candidates with destination, dates, party size, category totals and
   per-person per-day figures; actions "Use as community price" and "Dismiss" with a reason; every action audited.
   "Use as community price" creates a **draft** planner price record with `source_type` community, never a published one.
6. **Quick cost form** for trips that did not use the Cost Splitter: a signed-in member picks a destination, dates, party
   size and enters a total per category (the same 8 categories), with optional places visited. Each submission becomes a
   candidate in the same staff queue, marked "quick form" so staff can tell it from ledger data. One per member per trip
   dates (checked with a one-way key, not a stored member id); rate-limited; no free text shown publicly.
7. API docs, tests, and a short section added to Docs/Features/Cost-Splitter-System-Design.md 16.6.

Out of scope:

- Asking Cost Splitter users to re-type amounts: their actuals come from the ledger. The quick form (scope 6) is only for
  trips without a ledger.
- Any change to the frozen estimate rules (`planner-rules-1.0.0`) or to published prices before 10 Jan 2027.

## Requirements

- R1. Sharing stays opt-in and needs every participant's consent, as today. No names, no notes, no receipts leave the ledger.
- R2. A candidate is never used automatically. Only staff can turn it into a draft price, through the normal provenance and
  review steps.
- R3. Community-reported prices stay distinguishable from independently verified ones everywhere they appear.
- R4. Trips used for the proposal's 10-trip accuracy check must stay sealed: a candidate flagged as part of that set is never
  turned into a price.
- R5. Outliers are visible to staff (for example per-person per-day more than 3 times the current expected price), not
  silently dropped.
- R6. Deleting an account does not delete the anonymous candidate, which holds no personal data.
- R7. Quick-form candidates carry their origin ("quick form" vs "ledger") everywhere staff see them; they never skip review.

## Acceptance criteria

- [ ] When a linked tour becomes COMPLETED, the organiser sees the prompt and gets one notification; members see the pending
      flag until it is shared or declined.
- [ ] Declining once removes the flag and the offer; nothing is stored.
- [ ] After everyone agrees, a candidate appears in the staff queue with correct category totals (check against the ledger).
- [ ] Places visited are saved when chosen and absent when skipped.
- [ ] Closed ledger shows per-category planned vs actual for a Trip Brief based ledger.
- [ ] Staff "Use as community price" creates a draft record with community source; "Dismiss" needs a reason; both audited.
- [ ] A member without a ledger can submit the quick cost form; it appears in the staff queue marked "quick form"; a second
      submission for the same trip dates is refused.
- [ ] No published planner price changes as a result of this ticket.
- [ ] Bangla and English; backend and frontend tests; CI green.

## Dependencies

- Cost Splitter (built) and TourMate tour lifecycle (built).
- Ticket 01 (#266) for places visited (optional part).
- Cost Estimator V2 milestone M3 (accuracy tool, `backend/scripts/trips_from_sheet.py`) for the sealed-trip rule.
- Staff app (`staff/`), which today has no price screens (RTM GAP-03).

## Design references

- Cost Splitter screens: `frontend/src/features/ledgers/LedgerScreens.tsx` (close, reopen, feedback offer section).
- Spec: Docs/Features/Cost-Splitter-System-Design.md 16.6.

## Technical notes and concerns

1. **Reuse, do not duplicate.** A second expense form would split the data and annoy users who already logged everything.
2. Only groups that used the Cost Splitter produce data. Expect few candidates before 10 Jan; the value is long term.
3. Use these as held-out checks first (are our estimates close?), and only later as prices, after enough agreeing reports.
4. Tours complete automatically, so a "Close tour" button is not needed; the prompt hangs on the existing COMPLETED change.
