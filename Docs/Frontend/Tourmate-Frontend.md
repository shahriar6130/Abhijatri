# TourMate: Frontend Architecture and Readiness

**Status:** Draft for owner review, 21 December 2026.

**Product source:** [`Docs/Features/Tourmate.md`](../Features/Tourmate.md) (TM). Feature IDs `TM-Fxx`, requirements
`FR-TM-xx` and acceptance criteria `AC-TM-xx` refer to it. **Backend contract:**
[`Docs/Backend/Tourmate-Backend.md`](../Backend/Tourmate-Backend.md) (TB) section 5. **Design system:**
`Docs/Frontend/Design.md` and `frontend/src/global.css`. **Language rules:** `Docs/Frontend/UI-Architecture.md`.

Every statement about current code was checked on `main` on 21 December 2026. Line numbers refer to that commit.

---

## 1. Scope

This document covers the member-facing TourMate screens in `frontend/` (the PWA). The staff Tour Operations screen
lives in `staff/` and is covered briefly in section 12 because it already works.

Status labels are the same as TM section 0: Implemented, API only, Partial, Specified, Proposed, Missing.

---

## 2. Current Frontend Audit

### 2.1 Platform stack (verified in `frontend/package.json`)

| Concern          | What the app uses today                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| Framework        | React 18.3, TypeScript 5.6, Vite 8                                                                         |
| Routing          | React Router 7 (`App.tsx`); every page is lazy-loaded through the `page()` helper                         |
| Styling          | Tailwind CSS 4 with shadcn/ui primitives on Radix (`components/ui/`: badge, button, card, dialog, input, label, select, separator, sonner, textarea) |
| Icons            | lucide-react                                                                                              |
| Toasts           | sonner                                                                                                    |
| Maps             | Leaflet 1.9 (`components/destination/DestinationMap.tsx`, `lib/mapTiles.ts`)                              |
| Offline storage  | `idb` 8 over IndexedDB, database version 4 (`offline/db.ts`)                                              |
| Service worker   | vite-plugin-pwa with Workbox (`sw.ts`)                                                                    |
| Data fetching    | No library. `api/client.ts` `apiRequest` (timeouts, `Idempotency-Key`, typed `ApiError`), `api/auth.ts` `call` (credentials, CSRF), `hooks/useApiResource.ts` (abortable load with `reload`) |
| Language         | `context/LanguageContext.tsx` `t(bn, en)`; Bangla is the default                                          |
| Network state    | `hooks/useNetworkState.ts`: `useOnlineStatus`, `useSlowFlag`, `useImagePolicy` (low-data mode)            |
| Idempotency      | `hooks/useIdempotencyKeys.ts` keeps one key per user action across retries                                 |
| Tests            | Vitest with fake-indexeddb. No Playwright suite in the repository                                          |

**Decision for TourMate:** add no new runtime dependency. Everything in this blueprint is built from the list above.
A data-fetching library (for example TanStack Query) would help caching and deduplication, but the existing
`useApiResource` plus the small per-tour store in section 6 is enough for TourMate's scale and keeps the bundle and the
conventions consistent with Ledgers and Community.

### 2.2 Reference patterns already in the app

| Pattern                         | Where                                                       | Reuse for TourMate                                         |
| ------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------- |
| Feature folder                  | `src/features/ledgers/`, `src/features/community/`          | `src/features/tours/` (section 4)                           |
| Offline outbox with stable ids  | `features/ledgers/offlineStore.ts`, `offline/tourChat.ts`   | Chat (keep), itinerary suggestions (Proposed)              |
| Cursor or offset lists          | `features/community/useCursorList.ts`                       | Find Tours paging, chat history paging                      |
| Text catalogue per feature      | `features/ledgers/text.ts`, `features/community/text.ts`    | `features/tours/text.ts`                                    |
| Error message mapping           | `components/auth/AccountUi.tsx` `accountErrorMessage`       | All tour errors                                             |
| Loading and empty states        | `components/common/StatusViews.tsx`                         | All tour screens                                            |
| Server-sent events              | `api/account.ts` (EventSource on `/api/v1/notifications/stream`) | Notification counters; do not duplicate in tours       |

### 2.3 Current TourMate implementation

All member TourMate UI is one file, `src/pages/ToursPage.tsx` (257 lines), plus the client `src/api/tours.ts` (87 lines)
and the chat outbox `src/offline/tourChat.ts`. Routes in `App.tsx` lines 121 to 130:

| Route                       | Component today                     | Notes                                               |
| --------------------------- | ----------------------------------- | --------------------------------------------------- |
| `/tours`                    | `ToursPage` → `ToursDashboard`      | Works                                               |
| `/tours/find`               | `FindToursPage`                     | 4 filters plus sort; no paging                      |
| `/tours/find/people`        | `FindPeoplePage`                    | Asks for a raw public ID; no invite action          |
| `/tours/new`                | `CreateTourPage`                    | One form, saves a draft                             |
| `/tours/preferences`        | `TourPreferencesPage`               | Partial fields                                      |
| `/tours/requests`           | `TourRequestsPage`                  | **Alias of the dashboard** (line 256)               |
| `/tours/invitations`        | `TourInvitationsPage`               | **Alias of the dashboard** (line 257)               |
| `/tours/:publicId`, `/tours/:publicId/:tab` | `TourDetailPage`    | Summary for non-members, workspace for members      |
| `/t/:code`                  | `TourCodePage`                      | Resolves the code and redirects                     |

### 2.4 Defects and gaps found (FE-xx)

| ID    | Finding (file and line on `main`)                                                                                                         | Effect                                                         | Fix in |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------ |
| FE-01 | `CreateTourPage` (line 86 onwards) has no recruitment deadline, budget, style, pace, transport, activities, join question, custom rules or multiple destinations; it always sends `rules: ['NO_SMOKING', 'NO_ALCOHOL']`. **Rules fixed (GitHub #155, 22 Dec 2026):** the creator ticks the standard rules (none by default) and writes their own; a draft's rules can be changed before publishing, and a change asks for the publish tick again; a member sees the rules and ticks them before asking to join. **The other fields fixed (22 Dec 2026):** the form now also asks for the recruitment deadline (Bangladesh time; empty keeps the server default of 3 days before the start), up to 10 destinations in order (the first is the main one), the join question, style, pace, transport, activities, and a budget (lowest and highest in whole taka, Bangla digits accepted, what it is counted per and what it covers). `features/tours/createForm.ts` checks what `_apply_fields` and `publish` check, so a mistake shows under its box with focus moved there; it also asks for a deadline when the start is so close that the server default would already have passed, which publishing would refuse. Empty optional boxes are left out of the request. Tested in `createForm.test.ts` (the labels are compared with `models.py` and `service.py`), and in the browser in Bangla and English with no axe violations **Errors (GitHub #223, 22 Dec 2026):** the form lists every problem at once (one per box, in box order) in a summary at the top whose links move to each box, and focuses the first box; changing a box clears only its own problem. A refusal from the server that names a box (`end_date`, `budget_max_bdt`, ...) is shown under that box, and a refused publish (`start_date: TOO_SOON`) names the problem instead of the generic sentence (`features/tours/actions.tsx`). After review on PR #226: deadlines are compared with now as instants, to the second, as the server does (`wallInstant`; a deadline earlier in the current minute is already past), and create and publish turn the same server field error into the same sentence (`formProblemText`, naming the detail for a code the app has no text for). | Every tour gets the server default deadline and two rules the creator never chose | R0 |
| FE-02 | `api/tours.ts` `write()` calls `crypto.randomUUID()` on every call. **Fixed (22 Dec 2026):** `write()` keeps one key per action (path and body) until it succeeds, so a retry, a double tap or a click after a lost answer reuses it; after success the next identical action gets a new key. The server stores only 2xx answers, so keeping the key after an error is safe. Tests in `api/tours.test.ts`. Left: a key lives in memory, so a retry after a page reload is a new action | A retry after a lost response is a new action; violates FR-TM-16 | R0     |
| FE-03 | Most strings are English literals; only 19 `t(...)` calls in `ToursPage.tsx`. **Fixed (GitHub #153, 22 Dec 2026):** every text goes through `t(...)` and every code through the labels in `features/tours/text.ts`, which tests compare with the server's lists. The automatic chat lines follow the reader's language too since 23 Dec 2026 (GitHub #235, Tourmate-Backend B-06; `features/tours/chatLines.ts`) | Bangla-default rule broken (FR-TM-15)                          | R0     |
| FE-04 | Report and cancel use `window.prompt` (Overview tab). **Fixed (22 Dec 2026):** Report opens a form with the seven server reasons (`REPORT_REASON`, tested against `reports.py`) and optional details; Cancel opens a warning with an optional reason (60 characters, as the server keeps) and is shown only for recruiting, confirmed and ongoing tours. Every tour button now runs through `features/tours/actions.tsx`: disabled while running, and on failure the reason is shown under that action                                                                                       | Blocks the page; inaccessible; no reason codes                 | R0     |
| FE-05 | Chat polls `GET /messages` every 5 s (line 164); the workspace polls every 15 s (line 111); the WebSocket gateway is unused. **Partly fixed (22 Dec 2026):** both use `features/tours/polling.ts` (tested): no requests while the page is hidden, one at once when it is shown, focused or back online. The socket waits on backend B-08: production reaches the API through Vercel rewrites, which carry no WebSocket upgrade, and a direct socket to Railway has no session cookie                 | Battery and data cost; up to 5 s delay; load on the API        | R0     |
| FE-06 | Find Tours ignores `next_offset`; sends only 4 filters. **Fixed (22 Dec 2026):** search text, destination, starts within, dates, who can join, status, and under More filters style, pace, daily budget per person, free seats and sort; the result count is shown; Show more continues with `next_offset` and the filters of the list on screen; a reversed date or budget range is explained before sending; an older answer never replaces a newer one                                                                                     | Results capped at 20; filters missing                         | R0     |
| FE-07 | Itinerary tab is read-only; no edit or suggestion UI. **Fixed (22 Dec 2026):** items are grouped by day with the date; organisers add, edit, move up or down within a day, and delete (second tap confirms); each change saves the whole list with `PUT` and an idempotency key, one save at a time, with the message above the list (the server answers with new item ids). Tourmates suggest items (`POST .../suggestions`) and see pending ones; organisers add or turn them down. The form checks title 2–120, a tour day, time and notes ≤500 like `_clean_item` (`features/tours/itinerary.ts`, tested)                                                                                       | TM-F11 not usable                                              | R0     |
| FE-08 | Request form sends `answer: ''`; no seats or companions; decline always `OTHER`; removal always `OTHER`. **Fixed (22 Dec 2026):** the join form asks the organisers' question when there is one (required, 500 characters as stored); on a Family groups tour up to four children under 18 can be added (first name, age band from `COMPANION_AGE`, relationship), with the seats counted against the free ones; Decline asks for one of the four `DeclineIn` reasons; Remove asks for one of the five `RemoveIn` reasons behind a warning. Reason lists are tested against `schemas.py` and `service.py`                                     | Join question and Family policy unusable                       | R0     |
| FE-09 | `TourRequestsPage` and `TourInvitationsPage` render the dashboard. **Fixed (22 Dec 2026):** `/tours/requests` has Sent (state, date, the organisers' decline reason, Withdraw) and To review (answer, message, seats, match, Approve, Decline…) tabs, with `?tab=review` for links; `/tours/invitations` lists invitations from `GET /me/invitations` with Accept (opens the tour), Decline, and Decline plus stop that person inviting you (the server's opt-out is per inviter)                                                                          | Deep links from notifications land on a generic page           | R0     |
| FE-10 | Request bodies typed as `Record<string, unknown>`. **Fixed (22 Dec 2026):** `TourFieldsInput`, `JoinRequestInput`, `CompanionInput`, `TravelPreferencesInput`, `DateRangeInput`, `ContactInput` and `SafetyInput` in `api/tours.ts` mirror their `schemas.py` classes; `api/requestBodies.test.ts` compares the field names. Create and preferences now build explicit bodies; preferences keep every loaded field (the PUT replaces them all) through `preferencesInput`                                                                                          | No compile-time contract                                       | R0     |
| FE-11 | No member block or unblock UI although `/me/blocks` exists. **Partly fixed (22 Dec 2026):** Find People cards have Block (the card leaves the list with a note); Travel preferences lists blocked people with Unblock. Blocking a fellow member or a requester inside a tour waits for Tourmate-Backend B-07                                                                                 | Safety control missing                                         | R0     |
| FE-12 | Meeting points cannot be added or deleted from the Safety tab (`addMeetingPoint` exists in the client but is not used). **Fixed (22 Dec 2026):** everyone sees each point with its time, notes and an https map link; organisers (`can_manage`) add a point (name 2 to 120 characters, Bangladesh time, https link, notes up to 300 as stored) and delete one                       | TM-F14 incomplete                                              | R0     |
| FE-13 | Co-organizer, ownership transfer, recruitment pause/close/reopen and lower-minimum actions are missing or partial. **Fixed (22 Dec 2026):** an "Organiser controls" box on the Overview (recruiting or confirmed, not suspended) shows the recruitment state in words (`RECRUITMENT`, tested against `models.py`) with Take new members / Pause / Stop, and lets the creator lower the minimum down to the larger of 2 and the members already in; member cards say Make co-organiser or Remove as co-organiser (at most 3), and Make owner… hands the tour to a co-organiser after a warning                         | TM-F16 incomplete                                              | R0     |
| FE-14 | `change_window_until`, `changes`, `pinned` and `labels` from the workspace response are not shown. **Fixed (22 Dec 2026):** labels show as chips on cards and the tour header ("Starts in 3 days"; AT_RISK keeps its own notice); the Overview lists key changes in words, newest first (dates, policy, sizes, deadline, destination ids named; `features/tours/changes.ts`, fields tested against `service.py` `KEY_FIELDS`), tells members other than the creator they may leave without a mark until `change_window_until`, and shows pinned messages with a link to the discussion                                          | Members miss key-detail changes                                | R0     |
| FE-15 | No tests for any tour screen or client function. **Fixed (22 Dec 2026):** client: `api/tours.test.ts` (idempotency keys), `api/requestBodies.test.ts` (bodies against `schemas.py`); logic: `features/tours/actions.test.ts`, `changes.test.ts`, `itinerary.test.ts`, `labels.test.ts`; screens: `pages/ToursPage.test.tsx` renders labels, key changes and the itinerary form from data, and every tour page while it waits for the server. Interaction (clicks, network) is checked in the browser per change; a DOM test runner is not set up                                                                                            | Regressions undetected                                         | R0     |
| FE-16 | Inline Tailwind strings (`field`, `panel`) instead of `components/ui` primitives                                                           | Inconsistent look; duplicated styles                           | R0     |
| FE-17 | `TourDetail` treated `GET /tours/{id}/summary` as the member workspace, so the Overview tab read `tour.permissions.includes(...)` for a non-member and the page crashed: nobody could open a tour they were not in, or ask to join (GitHub #218). **Fixed (22 Dec 2026):** the summary has its own type (`OpenTourSummary`), and `features/tours/summary.ts` `summaryAsWorkspace` fills the members-only details with empty values (no permissions, no code, overview and tourmates only). Tested in `summary.test.ts` and in the browser in Bangla and English | Every tour page crashed for non-members | R0 |
| FE-18 | A member who may not join (women only, men only, students, family groups) gets `open_to_you: false` with only the title and dates (spec 6.3); `TourDetail` read `tour.members.approved` and crashed (GitHub #219). **Fixed (22 Dec 2026):** a short page shows the title and dates, says the organisers chose who may join, and offers **Find other tours** and **Back**. The answer does not say which rule applies, so the page names the kinds of limits | Shared links to a limited tour looked like a broken app | R0 |
| FE-19 | The Overview showed the description, destinations and rules but not the budget, departure city, request deadline, minimum size, style, pace, transport, activities or the destination advisories the summary already carries; the header said only "1/4" (GitHub #221). **Fixed (23 Dec 2026):** `TourAtAGlance` (`features/tours/AtAGlance.tsx`) above the description: dates, leaving from, budget with its basis and what it covers, "2 to 4 people, 1 joined" with the cancel-below-minimum line, "Requests close" while recruiting, style · pace · transport, activities, and each advisory with its severity, destination, valid-until date and a link to the guide. The header says "1 of 4 joined" | People deciding to join could not see the cost or the deadline | R0 |
| FE-20 | No way to change a saved tour: `editTour()` (`PATCH /tours/{id}` with `If-Match`) was used only by the draft rules editor, so a wrong date meant cancelling (GitHub #220). **Fixed (23 Dec 2026):** **Edit tour details** on the Overview for the creator and co-organisers of a draft or live tour that is not suspended (`canEditTour`) opens `/tours/{id}/edit`: the Create form filled from the tour (`formFromTour`), sending only the changed fields (`changedBody`; an emptied box is `null`) with the tour's version. Boxes the server refuses are disabled with the reason (`lockedFields`: key details are the creator's on a live tour, dates are fixed once it is ongoing). Checks cover only what changed (`checkTourEdit`; a live tour may start any later day, a passed deadline left alone is fine). A key change is told to members by the server (chat note, notice, 72-hour leave window); the form says so first. `STALE_VERSION` asks to reopen the page. The creator is no longer offered **Report this tour…** on their own tour | Typos and date moves needed a cancel and a new tour, losing requests and chat | R0 |

---

## 3. Target Architecture

### 3.1 Principles

1. **The server decides, the client shows.** Use `modules` and `permissions` from the workspace response; never derive
   a permission from the role in the client.
2. **One feature folder**, small files, one screen per file, shared pieces in `components/`.
3. **No new dependencies**; reuse `components/ui`, `useApiResource`, `useIdempotencyKeys`, `useOnlineStatus`.
4. **Bangla first**: every string goes through `features/tours/text.ts` with both languages.
5. **Offline tolerant**: reads fall back to the device snapshot; writes are idempotent and queued only where the
   product says so (chat today; itinerary suggestions Proposed).

### 3.2 Directory structure (Proposed)

```text
frontend/src/features/tours/
  routes.tsx                  // lazy route elements used by App.tsx (keeps App.tsx route paths unchanged)
  text.ts                     // bn/en strings, enum labels (policies, lifecycles, decline and removal codes)
  types.ts                    // request and response types matching TB section 5
  api.ts                      // typed client (replaces src/api/tours.ts; that file re-exports during migration)
  hooks/
    useTourAccess.ts          // GET /tours/access, cached for the session
    useTourWorkspace.ts       // workspace + per-tour store (section 6)
    useTourRealtime.ts        // one WebSocket per user (section 7)
    useTourSearch.ts          // filters in the URL, offset paging, abort on change
    useTourAction.ts          // wraps a write with a stable Idempotency-Key and If-Match
  components/
    AccessGate.tsx  TourCard.tsx  StatusBadge.tsx  MatchScore.tsx  MembersMeter.tsx
    ReasonDialog.tsx          // replaces window.prompt (decline, remove, report, cancel)
    ChangeNotice.tsx  LockedModule.tsx  EmptyState.tsx
  screens/
    Landing.tsx  Dashboard.tsx  Preferences.tsx
    create/  Wizard.tsx  StepBasics.tsx  StepDates.tsx  StepSize.tsx  StepAccess.tsx  StepPlan.tsx  Review.tsx
    FindTours.tsx  FindPeople.tsx  Requests.tsx  Invitations.tsx  CodeRedirect.tsx  Summary.tsx
    workspace/  Workspace.tsx  Overview.tsx  Tourmates.tsx  Itinerary.tsx  Discussion.tsx  Budget.tsx  Safety.tsx
    planning/   DatePoll.tsx  Estimate.tsx  Bookings.tsx  Checklist.tsx      // Proposed (R1 to R3)
  offline/
    workspaceSnapshot.ts      // Proposed store, section 8
  *.test.ts                   // unit tests per hook and pure function
```

`src/offline/tourChat.ts` stays where it is (it is part of `offline/db.ts` version history).

### 3.3 Routing (existing paths kept; new paths marked)

| Path                                   | Screen                 | Guard                                   | Status          |
| -------------------------------------- | ---------------------- | --------------------------------------- | --------------- |
| `/tours`                               | Landing or Dashboard   | `AccessGate` chooses by `/tours/access` | Partial         |
| `/tours/new`                           | Wizard                 | Verified                                | Partial         |
| `/tours/new/:draftId/:step`            | Wizard step            | Verified, creator of the draft          | Proposed        |
| `/tours/find`                          | FindTours              | Verified                                | Partial         |
| `/tours/find/people`                   | FindPeople             | Verified, feature `tours_people`        | Partial (TM-D4) |
| `/tours/preferences`                   | Preferences            | Verified                                | Partial         |
| `/tours/requests`                      | Requests               | Verified                                | Missing (alias) |
| `/tours/invitations`                   | Invitations            | Verified                                | Missing (alias) |
| `/tours/:publicId`                     | Summary or Workspace   | Server decides (404 maps to "not found or not open to you") | Partial |
| `/tours/:publicId/:tab`                | Workspace tab          | Member; tab from `modules`              | Partial         |
| `/t/:code`                             | CodeRedirect           | Verified                                | Implemented     |
| `/trips/new`, `/trips/join/:token`     | Private trip create and join | Member (TM-D1)                    | Proposed        |

### 3.4 Component map

```mermaid
flowchart TD
  App[App.tsx routes] --> Gate[AccessGate]
  Gate --> Landing
  Gate --> Dashboard
  Dashboard --> TourCard
  Dashboard --> Requests
  Dashboard --> Invitations
  Gate --> Wizard
  Gate --> FindTours --> TourCard
  Gate --> Workspace
  Workspace --> Overview
  Workspace --> Tourmates --> ReasonDialog
  Workspace --> Itinerary
  Workspace --> Discussion --> RT[useTourRealtime]
  Workspace --> Budget --> LV[features/ledgers LedgerView]
  Workspace --> Safety
  Workspace --> Store[useTourWorkspace store]
  RT --> Store
```

---

## 4. Screens

Each screen lists data, actions, and the four states every screen must handle: loading (skeleton with fixed height),
empty, error (message from the server's bilingual `message`, branch on `code`), offline (snapshot or explanation).

| Screen          | Data (TB 5)                                    | Actions                                                                                       | Notes                                                                                          |
| --------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Landing         | `GET /tours/access`                            | Start verification                                                                            | Reason text for `NOT_VERIFIED`, `UNDER_18`, `FEATURE_OFF`; Guest variant Proposed              |
| Dashboard       | `GET /me/tours`                                | Open tour, approve/decline (with ReasonDialog), accept/decline invitation, create             | Modules D1 to D9 of VUI 3; counters update on SSE notification events                          |
| Preferences     | `GET/PUT /me/travel-preferences`, `PUT /me/discovery` | Save                                                                                    | All VUI 4 fields: up to 3 date ranges, flexible, budget, up to 10 destinations, regions, style, pace, activities, languages, smoking, must-no-smoking, discoverable, audience |
| Wizard          | `POST /tours`, `PATCH /tours/{id}` (`If-Match`), `POST /tours/{id}/publish` | Save each step, publish                                              | Five steps of VUI 5.1; review step shows advisories from the summary response                  |
| FindTours       | `GET /tours/search`                            | Filter, sort, page, search by code                                                            | Filters in the URL query so back and share work; abort the previous request on change           |
| Summary         | `GET /tours/{id}/summary` or `/tours/by-code/{code}` | Request to join (answer, message, seats, companions, accept rules), withdraw              | `open_to_you: false` shows title and dates only                                                |
| Workspace       | `GET /tours/{id}`                              | Tabs from `modules`                                                                           | Locked tabs show `LockedModule` with `seats_needed`                                            |
| Overview        | workspace                                      | Publish (draft), regenerate code, copy link, leave (safe checkout when Ongoing), report, cancel | Shows labels, flags, change notice, pinned announcements, change log                           |
| Tourmates       | workspace `members_list`, `pending_requests`, `pending_invitations` | Approve, decline, remove, appoint, transfer, invite, block               | Every destructive action through ReasonDialog with server reason codes                         |
| Itinerary       | `GET/PUT /tours/{id}/itinerary`, suggestions   | Add, edit, reorder, delete (organisers); suggest (tourmates); accept or reject                 | Day columns on desktop, one day per screen on phones                                           |
| Discussion      | WebSocket, `GET /tours/{id}/messages`          | Send, reply, edit (15 min), delete, pin, report, mute, mark read                              | Virtualised list above 200 messages; offline outbox                                            |
| Budget          | `GET /tours/{id}/budget` then ledger APIs      | Ledger actions                                                                                | Renders `features/ledgers/LedgerView` (Implemented)                                            |
| Safety          | `GET /tours/{id}/safety` and writes            | Own contact and notes, meeting points (organisers), check-ins, SOS                            | SOS needs a two-step confirm, never a browser dialog                                           |
| Requests        | `GET /me/tours` (`requests`)                   | Withdraw, approve, decline                                                                    | Sent and To review tabs                                                                         |
| Invitations     | `GET /me/invitations`                          | Accept, decline, "don't invite me again"                                                      |                                                                                                |
| FindPeople      | `GET /people/search`                           | Invite to my tour (choose tour)                                                               | Tour chosen from the user's own tours, never typed                                             |

---

## 5. API Integration

### 5.1 Client rules

1. All calls go through `call()` in `api/auth.ts` (credentials and CSRF). No direct `fetch`.
2. **Idempotency.** Each user action gets one key and reuses it for every retry of that action. A new key only
   after success or a deliberate new action. `write()` in `api/tours.ts` does this for every tour write, keyed by
   path and body, so screens need no key handling. Fixes FE-02.
3. **Concurrency.** Tour edits send `If-Match: <version>` (TB 5.1). On `409 STALE_VERSION` the screen reloads the
   tour, shows "The tour changed. Check the latest details and try again." and keeps the user's unsaved input.
4. **Errors.** Branch on `code`, show `message` (already localised by `Accept-Language`). `404` on a tour means "not
   found or not open to you", never "you are not allowed".
5. **Abort and race safety.** Every read passes an `AbortSignal`; a response for an old filter or old tour is ignored.
   Writes disable their button while running and re-enable on error.
6. **Deduplication.** The per-tour store (section 6) shares one workspace request between tabs; Find Tours keeps the
   last 5 result pages in memory keyed by the query string.

### 5.2 Endpoint usage map

The left column is every endpoint in TB 5; the frontend must use each one listed as "UI" and must not call deprecated
ones.

| Endpoint                                              | Used by                     | Today          |
| ----------------------------------------------------- | --------------------------- | -------------- |
| `GET /tours/access`                                   | AccessGate                  | Used           |
| `GET /me/tours`                                       | Dashboard, Requests         | Used           |
| `GET/PUT /me/travel-preferences`, `PUT /me/discovery` | Preferences                 | Used (partial) |
| `GET /me/blocks`, `POST/DELETE /me/blocks/{user_id}`  | Tourmates, Settings         | Not used       |
| `GET /tours/search`                                   | FindTours                   | Used (partial) |
| `GET /people/search`                                  | FindPeople                  | Used (partial) |
| `GET /tours/by-code/{code}`                           | CodeRedirect, FindTours box | Used           |
| `POST /tours`, `PATCH /tours/{id}`, `DELETE /tours/{id}`, `POST /tours/{id}/publish`, `POST /tours/{id}/copy` | Wizard, Dashboard drafts | Partial (`PATCH`, `DELETE`, `copy` unused) |
| `GET /tours/{id}/summary`, `GET /tours/{id}`          | Summary, Workspace          | Used           |
| `POST /tours/{id}/requests`, `DELETE /me/requests/{rid}` | Summary, Requests        | Partial (withdraw unused) |
| `POST .../requests/{rid}/approve`, `.../decline`      | Tourmates, Dashboard        | Used (decline reason fixed) |
| `POST /tours/{id}/leave`, `.../members/{mid}/remove`, `.../members/{mid}/role`, `.../ownership`, `.../recruitment`, `.../code/regenerate`, `.../minimum`, `.../cancel` | Overview, Tourmates | Partial |
| `GET /me/invitations`, `POST /tours/{id}/invitations`, `POST /me/invitations/{iid}/accept`, `.../decline` | Invitations, FindPeople | Partial (`GET /me/invitations` unused) |
| `GET/PUT /tours/{id}/itinerary`, `POST .../itinerary/suggestions`, `POST .../suggestions/{sid}` | Itinerary | Done (FE-07) |
| `GET /tours/{id}/budget`                              | Budget                      | Used           |
| `POST /tours/{id}/expenses`, `PATCH .../expenses/{eid}`, `POST .../settlements` | **None (deprecated)** | Not used (correct) |
| `GET /tours/{id}/safety`, `PUT .../safety/me`, `POST/DELETE .../safety/meeting-points`, `POST .../checkins`, `POST .../checkins/{cid}/answer`, `POST .../sos` | Safety | Partial (meeting points unused) |
| `GET/POST /tours/{id}/messages`, `PATCH/DELETE .../messages/{seq}`, `POST .../messages/{seq}/pin`, `POST .../messages/read`, `POST .../mute` | Discussion | Partial (edit, delete, pin, mute unused) |
| `POST /tours/{id}/reports`, `POST .../messages/{seq}/report` | ReasonDialog           | Partial (message report unused) |
| `WS /api/v1/realtime`                                 | useTourRealtime             | Not used       |

---

## 6. State Management

No global store library. Two layers:

1. **Screen data** through `useApiResource` (already abortable).
2. **Per-tour store** (`useTourWorkspace`): a module-level `Map<publicId, {workspace, chat, version, listeners}>` with
   a `useSyncExternalStore` hook. It holds the last workspace response and the chat window, applies realtime events,
   and is the only place that refetches a tour. Tabs subscribe to slices, so a new chat message re-renders the
   Discussion list only.

Rules: no derived permission state; no copying server data into component state except form drafts; form drafts for
the wizard are saved to the server per step (VUI 5.1), not to local storage.

---

## 7. Realtime Client

Protocol (implemented in `backend/app/tours/realtime.py`, TB 5.4):

| Client sends                                                     | Server answers                                                  |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| `{"type":"subscribe","tour_id":"T-2026-ABCDE","after_seq":N}`    | `{"type":"history", "tour_id", items...}` then live `message` and `update` events |
| `{"type":"send","tour_id",...,"client_msg_id","body"}`           | `ack` with `seq` and the stored message, or `nack` with `code`  |
| `{"type":"unsubscribe","tour_id"}`                              | Subscription dropped                                            |
| `{"type":"ping"}` every 25 s                                     | `{"type":"pong"}`                                               |
| (none)                                                           | `{"type":"revoked","tour_id"}` when access ends                |

`useTourRealtime` keeps **one socket per signed-in user** for all their tours, reconnects with exponential backoff (1 s
to 30 s with jitter), resubscribes with the last seen `seq` per tour, and stops when the tab is hidden for more than
5 minutes (resumes on `visibilitychange`). While the socket is down, the Discussion tab falls back to
`GET /messages?after_seq=` every 15 s and on the `online` event. Offline sends stay in `chat_outbox` and are sent
through the socket (`send`) when it is open, otherwise through REST, always with the same `client_msg_id`.

The workspace's 15-second poll is removed; workspace changes arrive as notification events over the existing SSE
stream (`tour.*` topics) and trigger one refetch of that tour.

---

## 8. Offline

| Store (IndexedDB)              | Version | Status      | Content                                                                         |
| ------------------------------ | ------- | ----------- | ------------------------------------------------------------------------------- |
| `chat_messages`, `chat_outbox` | 1+      | Implemented | Last messages per tour, queued sends                                            |
| `ledger_cache`, `ledger_outbox` | 4      | Implemented | Ledgers (used by the Budget tab)                                                |
| `tour_snapshots`               | 5       | Proposed    | Per tour: summary fields, itinerary, meeting points, pinned announcements, `saved_at`; never other members' emergency details or medical notes |

Rules: a snapshot is written after each successful workspace load; it is deleted when the member leaves or the tour is
archived; the screen shows "Saved on {date}" when serving a snapshot. Adding the store follows the `offline/db.ts`
rule: a new `if (oldVersion < 5)` block, never deleting earlier stores.

---

## 9. UI, Design System and Accessibility

1. Use `components/ui` primitives (Button, Card, Dialog, Input, Select, Textarea, Badge) and the tokens in
   `global.css`. Remove the inline `field` and `panel` class strings (FE-16).
2. Status badges: one `StatusBadge` mapping lifecycle, recruitment and flags to text plus an icon, never colour alone.
3. Phones first: 360 px minimum; tabs scroll horizontally; primary action in reach of the thumb; tap targets at least
   44 by 44 px.
4. Dialogs (`ReasonDialog`, SOS confirm) are Radix dialogs with focus trap and `aria-describedby`.
5. Live regions announce new chat messages count and check-in requests politely; SOS state assertively.
6. Dates and numbers shown with `utils/format.ts` in the chosen language; dates in Asia/Dhaka.
7. Low-data mode (`useImagePolicy`): cover images and future chat media load only on tap.

---

## 10. Performance Requirements

| Concern               | Requirement                                                                                                          | How                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Bundle size           | Tours chunks together under 60 KB gzip; no new dependency                                                            | Lazy screens per route; split wizard and workspace chunks           |
| Lazy loading          | Workspace tabs load their code when first opened                                                                     | `lazy()` per tab                                                    |
| Re-renders            | A chat message re-renders only the message list; typing in a form re-renders only that form                          | Store slices with `useSyncExternalStore`; memoised rows             |
| Lists                 | Chat list virtualised above 200 rows; Find Tours paged 20 at a time with "Load more"                                 | Small in-house windowing, no library                                |
| Images                | Fixed aspect-ratio boxes; `loading="lazy"`; `srcset` from the media pipeline when chat media arrives                 | Prevents layout shift                                              |
| Caching               | Access state cached per session; destination list from `useDestinationCatalog`; last 5 search pages in memory         | Existing hooks                                                      |
| Request deduplication | One in-flight workspace request per tour                                                                              | Per-tour store                                                      |
| Race conditions       | Abort stale reads; ignore responses for an old key; disable write buttons while pending                               | `AbortController`, request ids                                     |
| Layout stability      | CLS under 0.1 on every tour screen                                                                                    | Skeletons with final size                                           |
| Slow networks         | After 8 s show "Still loading" (`useSlowFlag`); reads time out at 20 s (`READ_TIMEOUT_MS`) and offer retry           | Existing helpers                                                    |
| Polling               | No interval polling while the socket is connected                                                                     | Section 7                                                           |

---

## 11. Security on the Client

1. Tokens never reach JavaScript (HttpOnly cookies); CSRF from `call()`.
2. No `dangerouslySetInnerHTML`; chat and descriptions render as text; links in chat are plain text with a warning
   (VUI 14.1.9).
3. Never cache other members' emergency contacts or medical notes on the device.
4. The private link and code are shown only to organisers (server sends them only to organisers).
5. Clear the tour stores and snapshots on sign-out (same hook the review drafts use, `useGuardedSignOut`). A chat
   answer or send still on its way at sign-out is not written back after the clear (`chatEpoch` in
   `offline/tourChat.ts`), and signing in removes any other member's copies (#147).

---

## 12. Staff Tour Operations (`staff/`)

`staff/src/screens/Tours.tsx` (144 lines) implements search, detail, suspend, restore, cancel (two-person for confirmed
tours), remove member, restrict user and break-glass with inline reason panels; report tasks are resolved from the
Queue through `TourReportForms.tsx`. Status: **Implemented**. Remaining: Monitoring counters for tour abuse signals
(VUI 16.1) and the superadmin Settings section for tour limits are not present in the staff app.

---

## 13. Testing

| Level        | Required                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| Unit (Vitest) | Text catalogue completeness (every key has bn and en); wizard validation; filter-to-query mapping; realtime reducer (history, message, ack, nack, revoked); idempotency key reuse; snapshot store |
| Component    | Each screen's loading, empty, error and offline states; ReasonDialog keyboard flow                              |
| End to end   | Proposed Playwright suite (none exists): J1, J2, J4 of TM section 6 with three browser contexts, using the local harness described in project testing notes |
| Accessibility | axe checks on every route in the end-to-end run                                                                |
| Performance  | Lighthouse on Workspace and FindTours with a throttled profile; bundle size check in CI                          |

---

## 14. Implementation Readiness

Every frontend feature in TM section 4. "Already prepared" means code or contracts that exist today.

| Module / Feature | Current Status | Already Prepared | Remaining Work | Dependencies | Completion Criteria |
|---|---|---|---|---|---|
| TM-F01 Access gate and landing | Implemented (basic) | `AccessBoundary`, `getTourAccess`, landing text | Move to `AccessGate`; Bangla strings; Guest explainer (Proposed) | None | Each `reason` shows the right text in bn and en; unit test per reason |
| TM-F02 Dashboard | Partial | `GET /me/tours` typed; cards, drafts, requests, invitations | Alerts with links, starts-in labels, unread counts, empty states, preferences meter, SSE-driven refresh | Per-tour store | VUI 3 modules D1 to D9 visible; refresh within 2 s of a `tour.*` notification |
| TM-F03 Preferences | Partial | Get/put calls | Date ranges, destinations, regions, activities, smoking fields; validation | Destination catalogue hook | All VUI 4 fields round-trip; completion meter matches server `preferences_completion` |
| TM-F04 Create wizard | Partial (single form) | `createTour`, `editTour` with `If-Match`, `publishTour` | Five steps, per-step save, deadline picker, budget, rules, join question, multiple destinations, review with advisories; fix FE-01 | TM-D8 (budget basis) | AC-TM-01; AC-03 validation messages shown inline |
| TM-F05 Access policies | Implemented (select) | Policy select | Explain each policy; hide ineligible policies for the creator | None | Creator cannot pick a policy they do not meet; text in bn and en |
| TM-F06 Lifecycle and flags display | Partial | `lifecycle`, `is_at_risk`, `suspended` shown | `StatusBadge`, labels, recruitment state, At Risk actions (lower minimum, cancel), cancellation reason | None | Every lifecycle, recruitment value and flag has a badge and text |
| TM-F07 Join and approval | Partial | Request, approve, decline calls | Join-question answer, seats, companions (Family), withdraw, decline and removal reason pickers, "can't be approved" state | ReasonDialog | AC-TM-07 for approve/decline; Family request with 2 companions succeeds |
| TM-F08 Find Tours | Partial | Search call, cards with score | All filters, URL state, paging, code box, score reasons | Backend fix B-01 (TB 3.2) | AC-TM-06 |
| TM-F09 Code and link | Implemented | `/t/:code`, regenerate | Copy-to-clipboard, share sheet, regenerate confirmation | None | Old code shows "not found" after regeneration (AC-13) |
| TM-F10 Overview and Tourmates | Partial | Members list, role change, removal | Replace `window.prompt`; change notice; pinned; change log; block; transfer; recruitment controls | ReasonDialog | AC-TM-02, AC-TM-07 |
| TM-F11 Itinerary | Built (FE-07) | `getItinerary`, `saveItinerary`, `suggestItineraryItem`, `decideSuggestion`; editor, reorder within a day, suggestions, accept/reject | Day columns on desktop | None | AC-TM-08 |
| TM-F12 Chat | Partial | REST chat, offline outbox and cache | `useTourRealtime`, edit, delete, pin, report message, mute, read count, virtualised list; remove polling | None | AC-TM-05; AC-14 and AC-15 pass in the browser |
| TM-F13 Budget | Implemented | `BudgetTab` renders `LedgerView` | Bangla check only | None | Ledger opens at confirmation; locked text before |
| TM-F14 Safety | Partial | Contact, notes, check-ins, SOS | Meeting points add/delete; reveal state for organisers; offline SOS contacts | Snapshot store | All VUI 13.4 items usable; SOS two-step confirm |
| TM-F15 Find People and invitations | Partial | Search call, invite call | Tour picker, invite button, limits feedback, Invitations screen | TM-D4 | Invite from a person card creates a pending invitation |
| TM-F16 Organiser controls | API only (partial UI) | Role change, removal | Transfer, pause/close/reopen, lower minimum, regenerate in a settings panel | None | AC-TM-07 |
| TM-F17 Change notice | API only | `change_window_until`, `changes` in response | `ChangeNotice` with before/after and "leave without a mark" | None | Shown within the 72 h window only |
| TM-F18 Reports and blocks (member side) | Partial | Tour report call | Message report, member report, block and unblock | ReasonDialog | Report with each reason code reaches the staff queue |
| TM-F19 Notifications | Implemented (bell, SSE) | `NotificationBell`, stream | Deep links to Requests and Invitations screens (FE-09) | Requests, Invitations screens | Every `tour.*` notification route opens the right screen |
| TM-F20 Private trips | Proposed | None | Create and join screens, mode badge, upgrade flow | TM-D1, TB new endpoints | AC-TM-11, AC-TM-12 |
| TM-F21 Estimate in trip | Proposed | Planner components (`EstimateResult`, `PlanCostCard`) | Estimate panel in Overview using existing planner components | TM-D2, TB new endpoint | AC-TM-13 |
| TM-F22 Date poll | Proposed | None | Poll create, vote, close, apply | TB new endpoints | AC-TM-14 |
| TM-F23 Bookings | Proposed | None | List, assign, status | TB new endpoints, TM-D10 | AC-TM-19 |
| TM-F24 Checklist | Proposed | None | Shared and personal lists | TB new endpoints, TM-D12 | Items sync across members within 2 s |
| TM-F25 Places and itinerary builder | Proposed | Leaflet map component | Place picker, map of the day | TM-D5 | AC-TM-15, AC-TM-16 |
| TM-F26 Post-trip loop | Proposed | Review form, community composer, ledger | Post-trip card linking the three | TB new topic | AC-TM-17 |
| TM-F27 Web Push | Proposed | Service worker | Permission prompt, subscription | TB push endpoint, VAPID keys | AC-TM-18 |
| TM-F28 Chat media and polls | Specified | Review media upload pattern | Upload, placeholder, low-data tap-to-load | TB media pipeline | VUI 14.3 limits enforced in UI |
| TM-F29 AI assistant | Proposed | None | Assistant panel | TM-D6 | Defined when TM-D6 is decided |
| TM-F30 Hosted tours | Proposed | None | Not started | TM-D9, Vendors | Defined with Vendors |
| TM-F31 Booking links | Proposed | None | Outbound link list per itinerary leg | TM-D9 | Links open in a new tab with `rel="noopener noreferrer"` |
| TM-F32 Calendar export | Specified | None | Download `.ics` | TB endpoint or client generation | AC-TM-20 |
| Cross-cutting: Bangla | Partial | `t(bn, en)`, `text.ts` pattern | Move every string to `features/tours/text.ts` | None | AC-TM-03 |
| Cross-cutting: idempotency | Partial | `useIdempotencyKeys` | Replace `write()` key generation | None | AC-TM-04 |
| Cross-cutting: offline snapshot | Proposed | `offline/db.ts` | Version 5 store and reader | None | AC-TM-09 |
| Cross-cutting: tests | Missing | Vitest setup | Section 13 | None | Every hook and pure function has tests; end-to-end J1, J2, J4 pass |

### 14.1 Work to reach 100% for R0

1. Create `features/tours/` with `text.ts`, `types.ts`, `api.ts`; re-export from `src/api/tours.ts` until callers move.
2. `useTourAction` with stable idempotency keys and `If-Match`; replace `write()`.
3. AccessGate, Dashboard, Requests, Invitations screens; fix the aliases.
4. Wizard (five steps) and Summary with full request form.
5. Workspace store, `useTourRealtime`, Discussion rewrite; remove both polling intervals.
6. Overview, Tourmates with ReasonDialog and organiser controls; Itinerary editor; Safety meeting points.
7. FindTours with all filters and paging (after backend B-01); FindPeople with tour picker (if TM-D4 says ship).
8. Snapshot store (DB version 5).
9. Tests in section 13; accessibility and performance checks; Bangla scan.
10. Delete `src/pages/ToursPage.tsx` once every route points to the feature folder.
