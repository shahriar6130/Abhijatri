# Frontend Implementation Record

**Status:** Current as of 19 October 2026. **Scope of this file:** what the public PWA actually does today, which
defects were found and fixed, and the evidence for each claim. It mirrors `Docs/Backend-Implemented.md`. **Rule:** this
file claims only what the repository contains and a build, test or recorded browser run demonstrates. Anything not yet
built is listed under "Not implemented" here and in `Docs/Implemented.md`. **Owner:** Abdullah Bin Sorwar Choudhury
(frontend, bilingual, offline). **Related documents:** `Docs/api/API.md` (contract), `Docs/Architecture.md` section 10
(frontend structure), `Docs/Design.md` (tokens), `Docs/Decisions.md` (decisions), `Docs/Implemented.md` (project-wide
status).

---

## 1. Gantt position on 19 October 2026

| ID       | Task                                                   | Window       | State                                                                                                                                                                                                                                                   |
| -------- | ------------------------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F03      | Bilingual information architecture and component plan  | 12 to 14 Oct | **Plan written 20 Oct, awaiting approval:** `Docs/UI-Architecture.md` (language rules, sitemap, flows, component map, fonts, audit). Follow-ups U1 to U6 listed there.                                                                                  |
| R03      | Bilingual destination list and detail screens          | 15 to 22 Oct | **Implemented** against the R02 API, with loading, error and empty states (section 2).                                                                                                                                                                  |
| R05      | Account, verification and session screens              | 18 to 23 Oct | **Implemented 27 Oct** with R04: `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, server-backed session, `/account/verification`, `/account/appeals`, `/account/notifications` (28 Oct). See `Docs/R04-R05-Checklist.md`. |
| R12      | Installable PWA shell, cached public destination views | 19 to 25 Oct | **Implemented and live** (section 5i); real-phone run pending.                                                                                                                                                                                          |
| R09      | Review form, list, filters, author controls            | 20 to 27 Oct | **Guest and member paths implemented**; members add photos and one video (27 Oct). Filters not started.                                                                                                                                                 |
| R13, R15 | Offline pack, offline drafts                           | 23 to 31 Oct | **R13 and R15 part 1 live** (sections 5k, 5l); **R15 part 2 built 9 Nov, not deployed** (section 5m); phone tests pending.                                                                                                                              |

## 2. R03: Destination list and detail screens

| Item               | Location                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| API module         | `frontend/src/api/destinations.ts` (`listDestinations`, `listAllDestinations`, `getDestination`)               |
| List page          | `frontend/src/pages/DestinationsPage.tsx`                                                                      |
| Detail page        | `frontend/src/pages/DestinationDetailPage.tsx`                                                                 |
| Overview           | `frontend/src/pages/OverviewPage.tsx` (live counts from the same list)                                         |
| Shared states      | `frontend/src/components/common/StatusViews.tsx` (`LoadingState`, `ErrorState`, `EmptyState`, `describeError`) |
| Loader hook        | `frontend/src/hooks/useApiResource.ts` (abort on change or unmount, `reload` for retry)                        |
| Display components | `frontend/src/components/destination/` (`RatingSummary`, `AdvisoryCard`, `ProvenanceNote`)                     |

Behaviour:

- Both languages arrive in one payload, so switching language never refetches and the page keeps its place ("English
  switch preserves context", Gantt R03).
- Every state is explicit: loading, network failure (offline message and retry), server error (server message in the
  interface language plus the request reference), not found (unknown or malformed id), empty list, and no filter match.
- Advisories appear before attractions. Each shows severity, state (`CURRENT`, `STALE` flagged as "not recently
  verified", `EXPIRED` labelled and never shown as current), validity date, source link and verification date. The page
  states the Dhaka `as_of` date and the staleness threshold.
- Guide items are grouped by category with per-item source and verification date (Platform Foundation 17).
- Contacts are `tel:` links with 44 px targets and their source.
- **Ratings follow Review.md 6.** Community Rating and Guest Feedback are separate pills, each with its count. Below
  five eligible Verified Member reviews the card says "Editorial seeded selection" instead of a score. The Bayesian
  formula (C = 3.5, m = 5) is applied only above that threshold.
- No images. The R02 API has no licensed image field, and the previous hotlinked Unsplash photos were unlicensed and did
  not show the named places (PF 17, PF 16.3). Text-first also suits the asset budget.

## 3a. Landing page and sign-in entry (20 October 2026)

| Item                                                  | Location                                                                           |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Landing page at `/`                                   | `frontend/src/pages/LandingPage.tsx`                                               |
| Sign-in screen at `/login` (R05)                      | `frontend/src/pages/SignInPage.tsx`                                                |
| Public shell (brand, preferences, footer; no sidebar) | `frontend/src/components/layout/PublicLayout.tsx`                                  |
| Shared language and theme switches                    | `frontend/src/components/layout/PreferenceToggles.tsx` (also used by `Navbar.tsx`) |
| Routes                                                | `frontend/src/App.tsx`: `/` landing, `/login` sign-in, the app from `/overview`    |

Behaviour:

- Two paths: **Continue as guest** (to `/overview`) and **Sign in** (to `/login`). Each card lists what that path
  allows. Guest: guides, dated advisories, emergency numbers, text-only reviews. Member: account-owned reviews,
  Community Rating eligibility for Verified Members, photos for Verified Members. Member items are marked "Coming soon".
- The landing page is an **entry, not a gate**. Every app route, including shared links such as `/destinations/<id>`,
  opens directly without choosing a path, because a Guest needs no registration (Execution.md rule 1).
- When the API answers, the landing page links straight to each published destination. If it does not, that strip is
  omitted and the page still works.
- **Sign-in is shown but disabled.** The form (email, password with correct `autocomplete`) sits in a disabled
  `fieldset` with a status notice. Nothing is sent, because the account service (R04) does not exist. It connects to
  `POST /api/v1/auth/login` with the CSRF flow of PF 16.2 when R04 lands.
- The sidebar logo returns to the landing page, the Overview link moved to `/overview`, and a session card shows
  "Browsing as a guest" with a Sign in link.
- Browser run (Edge, 20 Oct 2026): landing in Bangla and English, guest path to `/overview`, sidebar Sign in to `/login`
  with disabled inputs, logo back to `/`, `/destinations` opened directly, dark theme, no horizontal overflow at 390 px,
  no page errors. Build: initial JS 86.8 KB gzip.

## 3b. Review form: category ratings, note and Verified Member photos (20 October 2026)

Implements Review.md amendments A1 and A2 on the frontend.

| Item                                                                                           | Location                                                                                                |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Category ratings (7, optional, 1 to 5 or "Not applicable") with one-line prompts               | `frontend/src/components/reviews/CategoryRatings.tsx`, labels in `reviewLabels.ts`                      |
| Free-text note (the review body), required for Guests and Members                              | `frontend/src/components/reviews/GuestReviewForm.tsx`                                                   |
| Photo section: locked notice for Guests; picker for Verified Members                           | `frontend/src/components/reviews/ReviewPhotos.tsx`                                                      |
| Photo rules (JPEG/PNG/WebP, 8 MiB, 20 MP, five per review, alt text and ownership declaration) | `frontend/src/utils/reviewPhotos.ts`                                                                    |
| Request builder                                                                                | `buildGuestReviewPayload`, `cleanCategoryRatings`, `REVIEW_CATEGORIES` in `frontend/src/api/reviews.ts` |
| Who is using the app (guest only until R04)                                                    | `frontend/src/context/SessionContext.tsx`; the sidebar session card reads it                            |
| Unit tests (Vitest, `npm test`)                                                                | `frontend/src/api/reviews.test.ts`, `frontend/src/utils/reviewPhotos.test.ts`                           |

Behaviour:

- **Category ratings are collected but not yet sent.** The API rejects unknown fields, so `category_ratings` is added to
  the request only when `VITE_REVIEW_CATEGORY_RATINGS=true`. Until the review service accepts it (R07), the form says
  so. Sending it early would break every submission.
- **Guests are text-only.** They see "Photos are for Verified Members" with a sign-in link, and no file input exists for
  them.
- **Verified Members get the photo picker**, which checks type, size, count and decoded resolution before anything is
  attached. These checks are only fast feedback; the server and media worker re-check everything (Security.md 8). Upload
  through media intents comes with R07 and the media pipeline.
- `SessionContext` only shapes the interface. It cannot be set from the browser, and the API remains the authorization
  boundary.

Evidence (20 Oct 2026):

| Check                                                | Result                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                                           | 15 passed: receipt format and uniqueness; the seven categories; rating clean-up; payload mapping with NFC name and trimming; no `category_ratings` while disabled and exactly the 13 accepted fields; rated categories only when enabled; photo type, size, count, pixel limit and metadata |
| `npm run build`                                      | clean; initial JS 90.4 KB gzip (budget 200 KB)                                                                                                                                                                                                                                              |
| Browser run (Edge, local API on embedded PostgreSQL) | categories rated and one reset to "Not applicable"; Guest photo lock shown with no file input; submission returned "Review submitted"; the captured request had the 13 accepted fields and no `category_ratings`                                                                            |
| Not exercised in a browser                           | The Verified Member photo picker, because no session can be verified until R04; its rules are covered by unit tests                                                                                                                                                                         |

## 3c. Guest entry and welcome; review form driven by the API; Turnstile (20 October 2026)

| Item                                                                                                                                                                                                                                                                                                                                                   | Location                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Guest entry page `/guest`. The guest enters a name, which stays on this device. The page shows "Welcome, <name>! You are Guest #N", with "Not you? Change name", then a guide to what a review asks for (from the API). The landing page's "Continue as guest" now opens it. It is an entry point, never a gate: every app route still opens directly. | `frontend/src/pages/GuestEntryPage.tsx`, route in `App.tsx`, link in `LandingPage.tsx`                           |
| Guest name storage (`localStorage` `abhijatri_guest_name`, NFC, at most 80 code points, tolerant of blocked storage). Guest footprint: `recordDailyVisit()` posts `{}` at most once per Dhaka day per browser and keeps the first `visit_number` as "Guest #N". Nothing about the guest is sent (updated 20 Oct, count-only rule).                     | `frontend/src/api/guests.ts`                                                                                     |
| Session: the guest variant now carries `displayName` and `guestNumber`; `setGuestName`, `clearGuestName` and `signOut`                                                                                                                                                                                                                                 | `frontend/src/context/SessionContext.tsx`                                                                        |
| Sidebar card: "Welcome, <name> · Guest #N"                                                                                                                                                                                                                                                                                                             | `frontend/src/components/layout/Sidebar.tsx`                                                                     |
| **Guest sign-out** (20 Oct): a "Sign out" button in the sidebar card (named guests only) and on `/guest`. It forgets the name, guest number and last-visit day and opens `/`; the next guest gets a new, higher number, so numbers only increase. The review scope stays (Decisions.md, "Guest sign-out ends that guest").                             | `frontend/src/api/guests.ts` (`signOutGuest`), `SessionContext.tsx`, `Sidebar.tsx`, `GuestEntryPage.tsx`         |
| The review form reads `GET /review-parameters`. It uses the category names and prompts and the note, title and name limits from the API, falling back to the local labels if the call fails. The note is marked **required**. The display name is pre-filled from the guest name.                                                                      | `frontend/src/api/reviewParameters.ts`, `GuestReviewForm.tsx`, `CategoryRatings.tsx`                             |
| **Cloudflare Turnstile** on Guest submission: explicit render, action `guest-review`, token sent as `turnstile_token`, and the widget is remounted after every attempt. Nothing renders when `VITE_TURNSTILE_SITE_KEY` is unset (local dev). This fixes the production `403 CHALLENGE_FAILED`.                                                         | `frontend/src/components/reviews/TurnstileWidget.tsx`                                                            |
| Category averages (destination page: Community and Guest; review feed: Guest) and per-review category chips                                                                                                                                                                                                                                            | `frontend/src/components/destination/CategoryAverages.tsx`, `DestinationDetailPage.tsx`, `ReviewFeedSection.tsx` |
| Community Rating uses the API's `score` and `seeded_selection` (the local formula is only a fallback for older API builds)                                                                                                                                                                                                                             | `RatingSummary.tsx`                                                                                              |

**Category ratings are now sent.** Set `VITE_REVIEW_CATEGORY_RATINGS=true`; `.env.example` now uses it.

Evidence (20 Oct 2026):

| Check                                         | Result                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                                    | 27 passed (15 existing + 6 photo + 6 new). The new guest tests cover NFC trimming, the 80-code-point cap in Bangla, the storage round trip, blocked storage, and that the request body has only `guest_scope_secret` and never the name.                                                                                                                                                                                |
| `tsc --noEmit`, `npm run build`               | clean; JS 93.8 KB gzip                                                                                                                                                                                                                                                                                                                                                                                                  |
| `npm test` after guest sign-out (20 Oct)      | 32 passed (3 new: sign-out clears name, number and last visit but keeps the scope; the next guest gets a higher number on the same day; blocked storage). `npm run build` clean.                                                                                                                                                                                                                                        |
| Local end to end (API + PostgreSQL 17 + Vite) | Same device twice → Guest #1 both times. A `name` field gets 422. Parameters: 7 categories, note required, minimum 20. A short note gets 422. A review with 3 categories gets 201 and appears in the moderator queue with its categories; publishing it puts the category averages in the list, profile and feed. `guest_visits` holds no name. The pages `/`, `/guest`, `/reviews` and the destination page serve 200. |
| Not run                                       | A click-through in a real browser (the Chrome extension was not connected); a real Turnstile token (needs the production site key)                                                                                                                                                                                                                                                                                      |

**Deployment settings:**

- Vercel: `VITE_TURNSTILE_SITE_KEY` (the Cloudflare site key) and `VITE_REVIEW_CATEGORY_RATINGS=true`, then redeploy.
- Railway: `TURNSTILE_HOSTNAME=abhijatri.vercel.app`.

## 3. R09 (Guest path): review submission, receipt, status and withdrawal

| Item                           | Location                                                 |
| ------------------------------ | -------------------------------------------------------- |
| API module                     | `frontend/src/api/reviews.ts`                            |
| Page                           | `frontend/src/pages/ReviewsPage.tsx`                     |
| Form                           | `frontend/src/components/reviews/GuestReviewForm.tsx`    |
| Receipt shown once             | `frontend/src/components/reviews/ReceiptPanel.tsx`       |
| Status and withdrawal          | `frontend/src/components/reviews/ReceiptStatusPanel.tsx` |
| Public feed on the detail page | `frontend/src/components/reviews/ReviewFeedSection.tsx`  |
| Labels                         | `frontend/src/components/reviews/reviewLabels.ts`        |

Contract points met (API.md 5.1 to 5.4, 5.8; PF 13):

- **Receipt.** `generateReceipt()` makes `abr1_` plus 32 bytes from `crypto.getRandomValues`, unpadded base64url (48
  characters). The server never issues one.
- **Retry safety.** One `client_draft_id` and receipt per draft. A failed or lost submission is retried with the same
  pair, so the server returns the stored review (`duplicate_recovered: true`) instead of a duplicate. A fresh pair is
  created only after success or `DRAFT_ALREADY_SUBMITTED`.
- **All required fields:** destination UUID, display name (1 to 80), language, traveller type, comfort tier, visit month
  (`YYYY-MM-01`, not after the current Asia/Dhaka month), title (3 to 160), body (20 to 6000, counted in code points
  like the server), rating 1 to 5, consent version `2026-10-01`. Client checks mirror the server; server `field_errors`
  are mapped back onto the matching inputs.
- **Receipt custody.** The receipt is shown once after acknowledgement, with copy and save-as-file, and a "saved it"
  confirmation before closing. It is held only in memory and never written to storage, a URL or a log (PF 13.3, 13.5).
- **Status and withdrawal** use `POST /review-receipts/status` and `POST /reviews/{id}/withdraw` with the receipt in the
  body and the `expected_version` from the status response. Withdrawal asks for confirmation.
- **Feed.** Published reviews, newest first, cursor "show more", Guest label, plain text only (React escapes it; no user
  HTML is rendered).
- The submission notice states moderation, the public display name and Guest label, the separate Guest Feedback, and
  that a lost receipt cannot be recovered.
- Inputs have associated labels, `aria-invalid` and `aria-describedby` for errors, a radio-group star rating with
  labelled 44 px targets, and focus moves to the receipt heading after submission.

## 4. Destination content seed (supports R01 and R03)

R01 belongs to Shahriar Islam. To give R03 real data to show, sourced seed content was added. **It still needs the R01
content review.** Every record has `reviewer = NULL` until that review happens.

| Item    | Location                                                                                                                                |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Content | `backend/scripts/destination_seed_content.py`                                                                                           |
| Loader  | `backend/scripts/seed_destinations.py` (idempotent; matches by English name so the existing smoke-test record keeps its id and reviews) |
| Tests   | `backend/tests/test_seed_content.py` (52 checks: semester scope, column lengths, phone format, advisory window, provenance)             |

Content: Cox's Bazar, Sajek Valley, Sylhet, Sundarbans and Bandarban, each with region, summary, seasonality,
restrictions, coordinates, 3 to 5 guide items, 1 to 2 advisories and national contacts (999, Tourist Police
01320-222222, Shastho Batayon 16263, and the 1090 disaster line for coastal and flood-prone places). Every record cites
a source a reviewer can open; all were checked on 19 October 2026. Local office numbers that could not be confirmed were
left out rather than guessed. Prices are excluded (they belong to E02 to E06).

The Sajek advisory "Road blockade eased until 21 October" is time-bound and expires on 22 October 2026. That is intended
and demonstrates expiry.

## 5. Defects found and fixed

| #   | Defect                                                                                                                                                                                                                           | Cause                                                                                                                                                                                                                                                                                             | Fix                                                                                                                                                                                                                                                                                                                                            | Evidence                                                                                                                                                                                                                                                                          |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Guest review submission always failed, then showed a fake receipt (before the merge) or a raw error (after).                                                                                                                     | Sent slug ids (`sajek-valley`) where the API requires UUIDs; omitted `guest_display_name`, `language`, `visit_month`, `title`, `receipt_secret`, `consent_version`; sent a non-existent `travel_date` (rejected as `UNKNOWN_FIELD`); expected a server `receipt_token` the API no longer returns. | Rebuilt the flow on the contract (section 3).                                                                                                                                                                                                                                                                                                  | Browser run, section 7.                                                                                                                                                                                                                                                           |
| D2  | API errors were never parsed.                                                                                                                                                                                                    | `client.ts` expected `{code, message, details}`; the API returns `{error: {code, message, request_id, field_errors}}`.                                                                                                                                                                            | `ApiError` now carries `code`, `requestId`, `fieldErrors`; network failures become `NETWORK_ERROR`.                                                                                                                                                                                                                                            | `npm run build`; error states seen in the browser run.                                                                                                                                                                                                                            |
| D3  | Public GETs triggered a CORS preflight.                                                                                                                                                                                          | `Content-Type: application/json` was sent on every request.                                                                                                                                                                                                                                       | Sent only with a body, so public reads stay CORS simple requests (PF 16.1).                                                                                                                                                                                                                                                                    | Code review of `client.ts`.                                                                                                                                                                                                                                                       |
| D4  | Error messages ignored the interface language.                                                                                                                                                                                   | No `Accept-Language` header.                                                                                                                                                                                                                                                                      | Sent from the current `<html lang>`.                                                                                                                                                                                                                                                                                                           | Bangla and English messages seen in the browser run.                                                                                                                                                                                                                              |
| D5  | The local frontend could not reach the local backend (every request blocked by CORS).                                                                                                                                            | `CORS_ALLOWED_ORIGINS` in the local `backend/.env` was `http://localhost:5173/`; browsers send the origin without a trailing slash, so it never matched.                                                                                                                                          | `Settings.cors_origins` strips trailing slashes (`backend/app/config.py`).                                                                                                                                                                                                                                                                     | `tests/test_config.py::test_cors_origins_ignore_trailing_slashes`; header `access-control-allow-origin: http://localhost:5173` observed.                                                                                                                                          |
| D6  | Destination pages showed invented ratings ("4.85 Bayesian Score", "342 reviews", "Bayesian Verified").                                                                                                                           | Hardcoded mock data.                                                                                                                                                                                                                                                                              | Pages read the API; ratings follow section 2.                                                                                                                                                                                                                                                                                                  | Browser run.                                                                                                                                                                                                                                                                      |
| D7  | The interface claimed offline features that do not exist ("PWA Offline Ready", "IndexedDB Cache: offline packs and drafts stored locally", a pack download that only called `alert()`).                                          | Mock UI.                                                                                                                                                                                                                                                                                          | Claims removed from the navbar, sidebar and detail page until R12 and R13 deliver them.                                                                                                                                                                                                                                                        | `Navbar.tsx`, `Sidebar.tsx`, `DestinationDetailPage.tsx`.                                                                                                                                                                                                                         |
| D8  | Mock data looked like an API module.                                                                                                                                                                                             | `SEEDED_DESTINATIONS` lived in `src/api/destinations.ts`.                                                                                                                                                                                                                                         | Moved to `src/data/prototypeDestinations.ts` as `PROTOTYPE_DESTINATIONS`, used only by the planner, offline-packs and saved-trips prototypes.                                                                                                                                                                                                  | `grep` shows no API page imports it.                                                                                                                                                                                                                                              |
| D9  | Untyped, unused date helper.                                                                                                                                                                                                     | `src/utils/formatDate.js` in a TypeScript project, imported nowhere.                                                                                                                                                                                                                              | Replaced by `src/utils/format.ts` (Asia/Dhaka dates, Bangla digits).                                                                                                                                                                                                                                                                           | Build.                                                                                                                                                                                                                                                                            |
| D10 | System Status reported the Railway API as "Unreachable" although it was up.                                                                                                                                                      | `isAllowedBackendUrl` (`src/api/health.ts`) accepts only `localhost`, `api.abhijatri.example` or the `VITE_API_BASE_URL` host, so the Railway URL was refused before any request was sent.                                                                                                        | Extra hosts can be allowed with `VITE_ALLOWED_BACKEND_HOSTS` (comma-separated hostnames; documented in `frontend/.env.example`). The allow-list itself is kept.                                                                                                                                                                                | Browser run on 19 Oct 2026: `https://abhijatri-backend.up.railway.app/` showed "Live & Connected", database ready, 238 ms.                                                                                                                                                        |
| D11 | Every non-OK health result showed the same "Unreachable" heading and hid the reason.                                                                                                                                             | `HealthCheckPage` never rendered `healthResult.error`.                                                                                                                                                                                                                                            | A refused URL now has status `blocked` ("URL not allowed (not tested)") with a bilingual explanation; other failures show their error text.                                                                                                                                                                                                    | Browser run: `https://evil.example.com` showed the blocked message and sent no request.                                                                                                                                                                                           |
| D12 | A review's declared `language` followed the interface language, not the text: a Bangla note written in the English interface was sent as `EN`, and vice versa. The note text itself was always sent verbatim (never translated). | `GuestReviewForm` set `language` once from the interface when the form opened.                                                                                                                                                                                                                    | `detectReviewLanguage` (`src/api/reviews.ts`) labels the title and note by script: mostly Bengali `BN`, mostly Latin `EN`, at least 20 % of each `MIXED`. The dropdown follows it with a "Detected from your writing" hint until the reviewer picks a value, which then sticks (Banglish in Latin letters needs that override).                | 6 Vitest tests; browser run 20 Oct 2026: English interface with Bangla text sent `BN`, Bangla interface with English text sent `EN`, a manual `MIXED` stayed `MIXED`; the body matched the typed text in every case.                                                              |
| D13 | After a failed submit the page stayed where the Submit button is, so errors higher up the long form went unseen.                                                                                                                 | No scroll or focus handling on failure.                                                                                                                                                                                                                                                           | Every failed submit (client checks or server response) scrolls the topmost error to the centre of the screen (instant when reduced motion is requested) and focuses its field; a star rating focuses its first star; a form-level error with no field focuses the message itself.                                                              | Browser run 20 Oct 2026, submitting from the bottom of the page: empty form focused Destination; missing rating focused "1 star"; server `409 RESERVED_DISPLAY_NAME` focused Display name; server `503 GUEST_WRITES_PAUSED` focused the alert. Each was in view below the header. |
| D14 | Large cards (the review form, detail panels) jittered when the cursor rested near their edge.                                                                                                                                    | `.tonal-card:hover` lifted every card by 2 px; the lift moved the edge out from under the cursor, hover ended, the card dropped back, and the cycle repeated. Found because the test could not click a "stable" Submit button.                                                                    | The lift now applies only to cards that are links (`a.tonal-card`).                                                                                                                                                                                                                                                                            | Two consecutive browser runs clicked Submit without instability.                                                                                                                                                                                                                  |
| D15 | A signed-in member could not enter guest mode: `/guest` showed the name form, accepted a name, then showed the same empty form again with no message.                                                                            | `GuestEntryPage` reads the guest name only when the session is a guest, so for a member it was always empty; and a member cannot be a guest while the session cookie exists.                                                                                                                      | A member on `/guest` now sees "You are signed in as …" with **Continue as …** or **Sign out and continue as a guest** (waits for `/auth/logout`, then shows the guest name form); the page waits for the session instead of flashing the guest form; the landing page's guest card says sign-out is needed. `signOut()` now returns a promise. | Browser run 4 Nov 2026 with a stubbed Verified Member: landing hint shown; `/guest` showed the two choices and no name form; sign-out called `/auth/logout` once, then the name form appeared; "Welcome, Rafi!" after entering a name. 123 tests pass, build clean.               |

## 5a. QA and F03 audit fixes (28 October 2026)

Sources: `QA_UI_UX.md`, `QA_FRONTEND.md` (28 Oct) and `Docs/UI-Architecture.md` section 8.

| Item                                                                             | Fix                                                                                                                                                                |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| QA UI/UX 1 (High): offline screen claimed "100% offline", "Airplane Mode Ready"  | `OfflinePacksPage` replaced by `FeatureUnavailable`: says nothing is stored yet, what packs will do (R12, R13), and links to the guides                            |
| QA UI/UX 2 and Frontend 1 (High): planner called the missing `/api/v1/estimates` | `PlannerPage` replaced by a placeholder; it makes no API call                                                                                                      |
| QA UI/UX 3, 4: planner range and tier controls, saved-trip delete icon           | Removed with the prototypes; rebuilt accessibly with E08 and E09                                                                                                   |
| QA Frontend 2: nine npm advisories                                               | Already resolved by the Vite 8 / Vitest 5 upgrade: `npm audit` reports 0 in `frontend`, `ops` and `staff`                                                          |
| QA Frontend 3: prototype slugs bypass live data                                  | `src/data/prototypeDestinations.ts` and the prototype types deleted; no page uses slug ids                                                                         |
| Sidebar                                                                          | "Soon" tag on the three unavailable items; consistent names ("System status" / "সিস্টেম স্ট্যাটাস")                                                                   |
| U1, U16                                                                          | English font and tracking apply only to text that is itself English; Bangla headings and `tracking-*` utilities never tighten Bangla (`global.css`)                |
| U3                                                                               | Each published review carries its own `lang` (detected from its script)                                                                                            |
| U4, U5, U9, U10, U11                                                             | Paired menu-button and status-pill names, `aria-expanded`, 44 px targets, paired brand subtitle; unwired search removed; language switch named by its visible word |
| U6                                                                               | System status page fully bilingual; time in Dhaka with the interface locale                                                                                        |
| U12                                                                              | `utils/safeStorage.ts`: blocked or full storage no longer blanks the app                                                                                           |
| U13, U14                                                                         | Whole bilingual sentences for counts; Review.md term "Seeded Destination Selection"; star labels with locale digits and the scale                                  |
| U17                                                                              | `<html lang>` set before any request, so the first `Accept-Language` is right                                                                                      |

Evidence (28 Oct 2026): `npm test` 64 passed (8 files; 3 new for `safeStorage`); `npm run build` clean. Browser run in
Edge with the API stubbed: storage blocked still renders; planner makes no `/estimates` request; no "Airplane Mode
Ready"; three "Soon" tags; Bangla `h1` letter-spacing `normal`; a Bangla review in English mode `normal` (was -0.93 px);
reviews tagged `bn` and `en`; menu and status names in Bangla; language button 44 px; no horizontal overflow at 390 px.

Open: U2 (self-hosted fonts, waits for decision Q2), U15 (review labels from `GET /review-parameters`), QA Frontend 4
(no browser E2E tests in CI).

## 5b. UI states audit (4 November 2026)

Every public-app screen was checked for ten states: empty, loading, error, no internet, slow network, no search result,
permission denied, session expired, form validation and success. Empty, loading, error, no-result, validation and
success already existed on almost every screen; the four that were app-wide gaps are now handled once, centrally.

| State                   | Before                                                                                                       | Now                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Where                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No internet             | Only My reviews noticed it                                                                                   | App-wide banner while offline ("pages already open may still show, nothing new can load or be sent") and a short "back online" notice                                                                                                                                                                                                                                                                                                                                                                             | `components/common/StatusBanners.tsx` (`NetworkBanner`), `hooks/useNetworkState.ts`; mounted in `AppLayout` and `PublicLayout`                           |
| Slow network            | A stalled request spun forever; the navbar could say "Checking" forever                                      | GET requests stop after 20 s with a `TIMEOUT` error ("the connection is too slow", Try again); every spinner and busy submit button adds "taking longer than usual" after 8 s; the health check stops after 10 s. Writes get no default deadline, because the server may still complete them; the account forms submitted before sign-in (sign-in, sign-up, resend, reset request) are the exception: they are safe to repeat, so they stop after 30 s with the same `TIMEOUT` message and the button comes back. | `api/client.ts` (`READ_TIMEOUT_MS`, `TIMEOUT_ERROR`), `api/auth.ts` (`ACCOUNT_FORM_TIMEOUT_MS`), `SlowNetworkHint` in `StatusViews.tsx`, `api/health.ts` |
| Session expired         | None: after the server ended a session the app still showed the member as signed in and every request failed | A 401 `AUTH_REQUIRED` fires `AUTH_REQUIRED_EVENT`; `SessionContext` drops to the guest view and shows "Your session has expired" with "Sign in again", which returns to the same page                                                                                                                                                                                                                                                                                                                             | `api/client.ts`, `context/SessionContext.tsx`, `SessionExpiredBanner`                                                                                    |
| Permission denied       | Same look as any error, with a pointless Try again                                                           | Its own state ("No permission", shield icon, no retry). `AUTH_REQUIRED` shows "Sign in required" with a sign-in link instead of a retry                                                                                                                                                                                                                                                                                                                                                                           | `failureKind()` and `ErrorState` in `StatusViews.tsx`                                                                                                    |
| Sign-in links           | Account pages linked to `/login` and sign-in always went to `/overview`                                      | `SignInLink` passes the current page, so sign-in returns there                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `components/common/SignInLink.tsx`; My reviews, Review detail, Edit, Appeals, Reports, Notifications, Verification                                       |
| Empty                   | Overview showed zero counts and an empty grid                                                                | "No published destinations yet"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `OverviewPage.tsx`                                                                                                                                       |
| No search result        | Present, but looked like an empty list and had no way out                                                    | `EmptyState variant="no-results"` (search icon); destination search names the query and offers "Clear search"; My reviews offers "Clear filters"                                                                                                                                                                                                                                                                                                                                                                  | `DestinationsPage.tsx`, `MyReviewsPage.tsx`, `ReviewFeedSection.tsx`                                                                                     |
| Form validation         | Appeal button silently stayed disabled under 10 characters                                                   | Live counter says how many characters are still needed                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `AppealsPage.tsx`                                                                                                                                        |
| Loading, error, success | Present                                                                                                      | Loading is `aria-busy` and the spinner respects reduced motion; empty and no-result states are `role="status"`                                                                                                                                                                                                                                                                                                                                                                                                    | `StatusViews.tsx`                                                                                                                                        |

Evidence (4 Nov 2026): `npm test` 123 passed (13 files; 13 new in `api/client.test.ts`: read timeout, no write timeout,
caller abort, network error, session-expired event, wrong credentials not treated as expiry, error classification);
`tsc` clean; `npm run build` clean. Browser run in Edge with the API stubbed: overview empty state; destination
no-result with Clear search restoring the list; offline banner and back-online notice (Playwright offline mode); slow
hint absent at 3 s and present at 9 s with a held request; a 25 s response became "The connection is too slow" with Try
again; 403 showed "No permission" with no retry; a signed-in member whose next request got 401 saw "Your session has
expired", the sidebar returned to the guest view, and "Sign in again" carried `/account/reviews` to the sign-in page. No
page errors.

Not covered: the staff and ops apps (separate builds owned by others) were not changed; real-device and screen-reader
passes are still outstanding.

## 5c. Interactive destination selector on the landing page (4 November 2026)

| Item                                                                 | Location                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Generic selector (from the 21st.dev "interactive-selector", adapted) | `frontend/src/components/ui/interactive-selector.tsx`                                                           |
| Licensed photos and their credits                                    | `frontend/src/data/destinationImages.ts`, `frontend/public/images/destinations/*.webp`, `Docs/Image-Credits.md` |
| Credit line on each photo                                            | `frontend/src/components/common/ImageCredit.tsx`                                                                |
| Entry motion                                                         | `@keyframes selector-in` in `frontend/src/global.css` (motion-safe only)                                        |
| Placement                                                            | `LandingPage.tsx`: replaces the destination chips under the hero                                                |

Behaviour: the live `GET /destinations` list becomes expanding photo panels; the open panel shows the name, summary, an
**Open guide** link and the photo credit. Panels are real buttons (`aria-expanded`), arrow keys, Home and End move
between them and focus opens a panel. Desktop shows a wide open panel and slim tabs; phones stack the panels, with names
visible on the closed ones. A destination without a licensed photo still gets a panel (dark background, map-pin icon).
Images are self-hosted: about 509 KB for all five, only the open one loads eagerly.

Evidence (4 Nov 2026): `npm test` 123 passed; `npm run build` clean. Browser run in Edge at 1280 px and 390 px with five
stubbed destinations: five panels; clicking Sylhet opened it with "Photo: Sumon Mallick · CC BY-SA 4.0 · resized";
ArrowRight wrapped to the first panel and Home returned to it; the Open guide link pointed at `/destinations/<id>`; the
open image had its alt text; every image request went to the app's own origin; no horizontal overflow; no page errors.

## 5d. shadcn/ui, Tailwind 4 and the new theme (4 November 2026)

| Item                                                                              | Location                                                                                                                              |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Tailwind 4 (CSS-first config, `@tailwindcss/postcss`)                             | `src/global.css`, `postcss.config.js`; `tailwind.config.js` removed                                                                   |
| shadcn/ui setup                                                                   | `components.json`, `src/lib/utils.ts`, `@/` alias in `tsconfig.json` and `vite.config.ts`                                             |
| Components                                                                        | `src/components/ui/{button,card,input,label,textarea,badge,separator,select,dialog,sonner}.tsx` (44 px targets, wrapping buttons)     |
| Theme tokens (stone + green, light and dark) and aliases for the old colour names | `src/global.css`                                                                                                                      |
| Migrated to shadcn `Button` variants                                              | `AccountUi` (all account pages), `PreferenceToggles`, `Sidebar`, `GuestEntryPage`, `StatusViews`, `FeatureUnavailable`, `LandingPage` |

Not yet migrated: page-specific buttons, chips and inputs on destination, review and moderation pages (they already take
the new colours through the aliases); dialogs and toasts are installed but not yet used.

Evidence (4 Nov 2026): `tsc -b` clean; `npm test` 123 passed; `npm run build` clean, JS 142 KB gzip (was 129 KB; budget
200 KB), CSS 13.7 KB gzip. Screenshots of landing, overview, destinations, reviews, guest and sign-in pages in light and
dark at 1280 px checked by eye.

## 5e. Scroll smoothness and state gaps (5 November 2026)

| Change                                                                                                                                               | Where                                                      | Why                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Removed `backdrop-blur` from the sticky top bar, the sidebar overlay and the selector's icon and credit pills; the top bar and sidebar are now solid | `Navbar.tsx`, `Sidebar.tsx`, `ui/interactive-selector.tsx` | A blur under a sticky bar is recomputed by the GPU on every scroll frame; on a 144 Hz laptop screen running on integrated graphics that leaves too little time per frame, so scrolling stuttered. Main-thread work while scrolling was measured at about 20 ms per 120 frames, so JavaScript was not the cause. |
| Removed the page-wide `transition-colors duration-300` on `<body>` and `transition-all` on the main column                                           | `index.html`, `AppLayout.tsx`                              | Theme changes animated every colour on the page for 300 ms.                                                                                                                                                                                                                                                     |
| Landing destinations: loading placeholder of the selector's exact height; `ErrorState` with retry on failure                                         | `LandingPage.tsx`                                          | Previously blank while loading, then the page jumped; a failure hid the section silently.                                                                                                                                                                                                                       |
| Review detail and edit pages use `ErrorState` for load failures                                                                                      | `ReviewDetailPage.tsx`, `ReviewEditPage.tsx`               | They showed a generic message, unlike other pages; now offline, slow, signed-out and no-permission each get their own wording and next step.                                                                                                                                                                    |

Evidence: `tsc -b` clean, 123 tests pass, build clean. Browser (stubbed API): landing shows the placeholder while the
request is pending and the "No connection" state with "Try again" when it fails. The review detail/edit change was
type-checked only.

## 5f. App-wide animated background (6 November 2026)

**Removed 22 Nov 2026** (section 5s): the page sits on the plain background colour.

`frontend/src/components/ui/velaris.tsx` (adapted from the 21st.dev "Velaris" WebGL gradient) is the background of the
whole app. `components/layout/AppBackground.tsx` mounts it once at the app root as a fixed, full-screen layer behind
everything (`aria-hidden`), so it keeps running across page changes. The layouts no longer paint their own background;
the top bars and sidebar are 80 to 90 percent opaque (no blur) and cards stay solid.

| Theme | Page colour | Gradient colours                                       |
| ----- | ----------- | ------------------------------------------------------ |
| Light | white       | pale mint: green-100, green-50, emerald-100            |
| Dark  | stone-950   | deep green: green-950, a darker green-900, emerald-950 |

Changes from the original component: half resolution and at most 30 frames per second; stops while off-screen or in a
hidden tab; speed 3.5 (about three times the first setting); grain cut from 0.3 to 0.04 (at half resolution each grain
dot is upscaled and flickers per frame, which looked grainy); one still frame under reduced motion; edges fade to the
page colour instead of black (needed for the light theme); without WebGL the solid page colour shows; colours parsed
once; GL resources released; no `cn()` (it would add `tailwind-merge`, about 10 KB gzip). Light-theme muted text moved
from stone-500 to stone-600 to keep 4.5:1 on the mint.

Evidence (6 Nov 2026): `tsc -b` clean, 123 tests pass, build 144.5 KB JS gzip. Browser (Edge, stubbed API): 28.5 to 29
draws per second, no page errors; landing, overview and destinations checked by eye in both themes. Contrast on the
background's worst 0.5 percent of pixels (99.5th percentile, background alone): light (237,253,245): muted 7.25:1,
primary 4.77:1, body 18.8:1; dark (12,58,38): muted 5.05:1, primary 5.59:1, body 12.2:1.

## 5g. System status removed from the sidebar (6 November 2026)

The "System status" (`/health`) link was a development aid and is no longer in the sidebar (`Sidebar.tsx`). The
`/health` route and page still exist, reachable from the server-status pill in the top bar and by URL.

## 5h. Reviews split into two pages with a sidebar group (6 November 2026)

| Route              | Page                | Contents                                                                                             |
| ------------------ | ------------------- | ---------------------------------------------------------------------------------------------------- |
| `/reviews/write`   | `WriteReviewPage`   | Guest review form, then the receipt after submitting; `?destination=<id>` preselects the destination |
| `/reviews/receipt` | `ReviewReceiptPage` | Receipt status check and withdrawal (`ReceiptStatusPanel`), removal request (`RemovalRequestForm`)   |
| `/reviews`         | `ReviewsRedirect`   | Redirects to `/reviews/write`, keeping the query, so older links and bookmarks still work            |

Since 11 Nov 2026 the second entry is "My reviews" for a signed-in member (section 5q). Sidebar: "Reviews" is a
disclosure button (`aria-expanded`, `aria-controls`) that shows the two pages beneath it; it opens by itself while
either page is showing. Each page links to the other. Every "Write a review" link (overview, my reviews, guest entry,
saved trips, a destination's review feed) now points at `/reviews/write`. All in `pages/ReviewsPage.tsx`,
`components/layout/Sidebar.tsx`, `App.tsx`.

Evidence (6 Nov 2026): `tsc -b` clean, 123 tests pass, build clean (145 KB JS gzip). Browser at 1280 px and 390 px
(mobile menu): group starts closed with no sub-links; one click shows both; "Check with receipt" opens
`/reviews/receipt` and the group stays open there; `/reviews?destination=<id>` lands on
`/reviews/write?destination=<id>` with that destination selected; no page errors.

## 5i. R12: installable PWA shell and offline destination pages (6 November 2026)

| Item                                                                                                   | Location                                                                                                       |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Service worker (Workbox, injectManifest): app shell precache, public destination API cache, font cache | `frontend/src/sw.ts`, `vite.config.ts` (`VitePWA`), `tsconfig.sw.json`                                         |
| Web app manifest and icons (192, 512, maskable 512, Apple 180)                                         | `vite.config.ts` (`manifest`), `frontend/public/icons/`                                                        |
| Registration, "new version" prompt, first-install note, persistent-storage request                     | `components/common/UpdatePrompt.tsx`, `offline/savedDestinations.ts`                                           |
| Saved-destination list read straight from the cache                                                    | `offline/savedDestinations.ts`, `offline/cacheNames.ts`, `hooks/useDestinationCatalog.ts`                      |
| Image policy (offline / low-data / full)                                                               | `hooks/useNetworkState.ts` (`useImagePolicy`), `ui/interactive-selector.tsx`, `reviews/ReviewMediaGallery.tsx` |
| Route code splitting                                                                                   | `App.tsx` (`lazy`), `Suspense` in `AppLayout.tsx` and `PublicLayout.tsx`                                       |
| Guide page first paint (#233): first photo eager with high priority; map and reviews load near the screen | `DestinationBanner.tsx` (`priority`), `DestinationMap.tsx`, `common/WhenNear.tsx`, `DestinationDetailPage.tsx` |

**What is cached (Platform Foundation 18.1, Security.md 7.4).** Precache: the built JavaScript, CSS, `index.html`,
manifest and icons (40 files, 605 KiB, under the 1 MiB shell budget). Runtime, network first with a 4-second timeout:
`GET /api/v1/destinations`, `/destinations/{id}` and `/destinations/{id}/reviews` only, status 200 only, refusing any
response with `no-store` or `private`, never a request with an `Authorization` header, entries expire after 7 days (PF
18.4 default). Google Fonts stylesheet and files (CORS responses only). Never cached: photos, review media, session,
account, receipts, reports, notifications, staff routes.

**Offline behaviour.** Every in-app address opens the cached shell. Overview, Destinations and the landing selector list
only the destinations whose page this device has saved, with a notice; with none saved they say how saving works.
Opening an unsaved destination says it is not saved on this device and links to the saved ones. Any failure while the
browser reports no connection, and any 502/503/504, is shown as "No connection", never "Something went wrong". Overview
hides its site-wide counts offline because they cannot be known.

**Images.** No connection: no photos are requested; panels keep their icon and dark background, review media shows a
"back online" note. Data Saver or 2G/3G: only the 480 px variants (`*-480.webp`, about 104 KB for all five against 509
KB), review media on request. Normal: closed panels use 480 px, the open panel picks by width. The precache excludes
`images/`.

**Speed.** Pages other than landing, guest entry, overview and destinations load on first visit: initial JavaScript fell
from 147.6 KB to 110.8 KB gzip; the worker precaches the rest in the background.

**Updates.** A new deploy waits until the reader presses Reload in the prompt, so a half-filled form is never lost; open
tabs check for updates hourly. `sw.js` and the manifest are served `no-cache` (`vercel.json`).

**Development.** The worker is off in `npm run dev`. Test offline with `npm run preview:offline` (build plus preview on
port 4173); the preview proxies `/api` to the local backend, whose public routes send `public, max-age=60`.

Evidence (6 Nov 2026), built app with its service worker in Edge, real destination data served with the backend's public
headers, fake API removed before going offline:

- Offline before opening any destination: Destinations says "No destinations saved on this device"; opening Bandarban
  says it is not saved and links to saved destinations.
- Bandarban opened online, then Overview, then offline: Destinations and Overview show only Bandarban with the offline
  notice, three rounds in a row; after 70 seconds offline (past the 60-second browser cache) and in a new tab, Bandarban
  still lists and opens; Cox's Bazar, never opened, says it is not saved.
- A destination response sent with `no-store` was not cached and showed "No connection" offline.
- No session, account, receipt, notification, report or guest URL in any cache.
- Data Saver: only `*-480.webp` requested; normal: the open panel full size, closed panels 480 px.
- `tsc -b` and `tsc -p tsconfig.sw.json` clean, 123 tests pass, build clean.

**Open items.** Handoffs for other people: `Handoff-Backend.md` (B6, DEP2, TS1, DOC1, Q1; closed: B5, DEP1, R14, R16)
and `Handoff-Testing.md` (test checklist).

1. **Installability: resolved, no defect.** Chrome's check reported "no-acceptable-icon" only on plain-HTTP `localhost`
   under automation. A minimal test app with a plain solid icon failed the same way there, and over HTTPS both that app
   and the built Abhijatri app pass with no installability errors and the icon fetched (local HTTPS server, Chrome, 6
   Nov 2026). Real users are on HTTPS. To check installability locally, serve `dist/` over HTTPS, not `vite preview`.
2. **Live API caching: fine** (B5 withdrawn, section 6).
3. `navigator.storage.persist()` is requested; headless Edge refused it (expected without site engagement). The
   persistence-status display and the review-snapshot date now exist (R13, section 5k); draft export belongs to R15
   part 2.
4. The real-phone airplane-mode acceptance test (Gantt R12) needs the HTTPS deployment.
5. **Deployed** (DEP1 closed, section 6). Emulated acceptance on the live HTTPS site passed on 7 Nov 2026 (see below);
   only the real-phone run remains.

**Live acceptance, emulated (7 November 2026).** On `https://abhijatri.vercel.app` with the real API and no stubbing,
Chrome emulating an Android phone: no installability errors and the icon fetched; Bandarban opened online and saved
(page and reviews); fully offline the app opened, Bandarban reopened with its emergency contacts, Destinations listed
only Bandarban, and a new tab still opened it; no page errors. Not yet done: the same on a real phone in airplane mode
(`Handoff-Testing.md` section B). In the emulation the saved notice read "The server cannot be reached" rather than "You
are offline", because Playwright's offline mode may leave `navigator.onLine` true; test B4 confirms the wording on a
phone.

## 5j. Persistence, load-weight and state audit in Chrome (6 November 2026)

Method: the production build with its service worker in Chrome (Claude in Chrome), through a test-only relay to the live
API that restores the `public, max-age=60` header `main` sends (B5 simulated as fixed). A server outage was simulated by
stopping the relay (browser still online), and a network loss by stopping the web server (requests fail at the network
level).

| #   | Finding                                                                                                                                               | Fix                                                                                                                                                                                                                                                                                             | Where                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A1  | During a server outage (5xx), a saved destination page said "not saved on this device": the worker passed the 502 through instead of the saved copy.  | 5xx counts as a failed fetch, so the saved copy is served.                                                                                                                                                                                                                                      | `sw.ts` (`serverErrorIsFailure`)                                                                               |
| A2  | With the browser online but the server unreachable, lists showed all destinations (the list itself was cached), including ones that cannot be opened. | The list is no longer cached by the worker (old entries are deleted on activation) and is requested with `cache: 'no-cache'` (a 304 when unchanged), so offline lists come only from saved pages.                                                                                               | `sw.ts`, `api/destinations.ts`                                                                                 |
| A3  | Outage wording said "You are offline" / "No internet" while the device was online.                                                                    | "The server cannot be reached" when the browser is online; "You are offline" only when it is not.                                                                                                                                                                                               | `StatusViews.tsx` (`OfflineSavedNotice`, `ErrorState`)                                                         |
| A4  | Latin digits in Bangla text: "1টি" in the saved notice, "5 তারকা" in the rating filter and star labels.                                               | `formatNumber(n, 'bn')`.                                                                                                                                                                                                                                                                        | `StatusViews.tsx`, `ReviewFeedSection.tsx`, `GuestReviewForm.tsx`, `CategoryRatings.tsx`, `ReviewEditForm.tsx` |
| A5  | When the session check failed, a signed-in member was shown as a guest, account pages asked them to sign in, and the sidebar offered "Sign in".       | Session status `unreachable` (offline, timeout, 502/503/504): account pages show "Account pages need a connection" with retry, the sidebar says the sign-in cannot be checked, and the session is re-checked on reconnect and every 30 s. Session data is still never stored offline (PF 18.1). | `SessionContext.tsx`, `StatusViews.tsx` (`AccountNeedsConnection`), 7 account pages, `Sidebar.tsx`             |
| A6  | The review form opened offline with no warning; anything typed could not be sent and was lost on reload.                                              | Offline the page says sending a review needs a connection. Offline drafts remain R15.                                                                                                                                                                                                           | `ReviewsPage.tsx`                                                                                              |
| A7  | Fonts: about 330 KB on first load (Hind Siliguri in 4 weights, about 70 KB each, plus Inter), against the PF 19.3 Bangla font budget.                 | Hind Siliguri 400 and 700 only (500 renders as 400, 600 as 700 by CSS font matching): about 187 KB. Still above the 40 KiB single-weight budget; a self-hosted subset is the remaining step.                                                                                                    | `index.html`                                                                                                   |
| A8  | The animated background runs at 30 frames per second on every page, also on low-end phones.                                                           | One still frame when device memory is under 4 GB, 4 or fewer CPU cores, or Data Saver is on.                                                                                                                                                                                                    | `layout/AppBackground.tsx`, `ui/velaris.tsx` (`animate`)                                                       |
| A9  | After an invalid receipt check, focus stayed on the page.                                                                                             | Focus moves to the first wrong field.                                                                                                                                                                                                                                                           | `ReceiptStatusPanel.tsx`                                                                                       |

**Checked and fine.** Saved destination pages survived an app update and a new tab; `localStorage` holds only language,
theme, the guest name with its date and the guest scope secret (as Guest-Identity-and-Visits specifies); no session,
account, receipt, notification or report data in any cache; quota about 10 GB, about 1.7 MB used. Initial JavaScript 111
KB gzip, the review form's code (47 KB) loads only on its page; the open landing panel loads full size and the closed
ones 480 px. Online states: no-results search, member empty "My reviews", receipt format validation, overview tiles.

**Noted, not changed.** `navigator.storage.persisted()` is `false` (the browser decides; the status display is R13). The
top bar asks `/health` and `/notifications` on each full page load. Cookies named `sb-…-auth-token` on `localhost` come
from another local project (cookies are shared across localhost ports); this app has no Supabase client code.

Evidence: `tsc -b` and `tsc -p tsconfig.sw.json` clean, 123 tests pass, build clean (JS 111 KB gzip, precache 40 files,
608 KiB). Each fix above was re-checked in Chrome on the rebuilt app after activating the new worker.

## 5k. R13: offline destination packs (7 November 2026)

Built to `Offline-Frontend-Guideline.md` tasks 1 to 7 (steps A, B, C), against the live R14 API (API.md 5.23).

| Step | What                                                                                                                                                                                                                                                                                                                                                   | Files                                                                                                                                                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A    | IndexedDB `abhijatri-offline` v1 (`packs`, `drafts`, `meta`), honest failure results (`quota`, `unavailable`), storage status; `idb` 8.0.4, `fake-indexeddb` 6.2.6 (tests)                                                                                                                                                                             | `offline/db.ts`, `offline/storageStatus.ts`, pack types in `types/index.ts`                                                                                                                                                                          |
| B    | Manifest, pack bytes, freshness; download → SHA-256 check → format and build check → one-transaction save; one retry for a cold start or a superseded build; the old pack is kept on any failure; advisory states recomputed on the Asia/Dhaka date with the backend's rules; pack → page shapes                                                       | `api/packs.ts`, `api/client.ts` (`toApiError`), `offline/packs.ts`, `offline/packStore.ts`, `offline/advisoryState.ts`, `offline/packAdapter.ts`                                                                                                     |
| C    | Pages read packs offline (pack first, then the opened-page cache); review snapshot; offline lists merge packs and opened pages (pack wins); Save for offline button with size; Offline packs page (states, Update, Delete with confirmation, storage status); reconnect check (freshness, update, remove with notice); "Soon" removed from the sidebar | `offline/destinationSource.ts`, `offline/freshness.ts`, `offline/packManager.ts`, `hooks/useOfflinePacks.ts`, `components/offline/*`, `pages/OfflinePacksPage.tsx`, `DestinationDetailPage.tsx`, `ReviewFeedSection.tsx`, `useDestinationCatalog.ts` |

**Decisions (owner, 7 Nov 2026).** Delivered in three reviewed steps. The guest scope secret is not moved (question Q1
in `Handoff-Backend.md`). On reconnect, changed packs update automatically, one at a time. An expired pack is still
shown, labelled "Out of date", and never as current guidance. Guideline section 10 default kept: packs and opened pages
both exist; the pack wins.

**Rules kept.** A stored pack is removed only on a clear server answer (`410` withdrawn, `404` or freshness
`WITHDRAWN`/`NOT_FOUND`), with a notice; a failed check, `429` or `503` never deletes. Pack routes are not in the
service worker cache. Packs are user-selected and need no sign-in.

Evidence (7 Nov 2026):

- `tsc -b` and `tsc -p tsconfig.sw.json` clean; 174 tests pass (35 new: storage, download and verification, advisory
  states including the Dhaka midnight boundary, adapter, every row of guideline table 5.3, reconnect runs).
- Real Chrome, live API: all 5 packs downloaded and verified (9 to 13 KB, about 0.25 s each); a pack with one byte
  changed was refused as `integrity` and the old pack kept; offline advisory counts matched the live server.
- Built app with its service worker, live API, real offline (`navigator.onLine` false), guideline group P: size shown
  before download (P1); Downloading → Ready, listed on Offline packs (P2); offline the pack opens with its banner and
  emergency numbers (P3); the review snapshot shows with filters hidden (P4); the Offline packs page works offline with
  storage status and no Update button (P5); Delete asks for confirmation and removes only that pack (P6); offline
  Destinations lists only the pack; an unsaved destination says it is not saved; the reconnect check updated
  `last_checked_at`; no pack or private URL in Cache Storage; no page errors. Bangla mode at 390 px: Bangla digits
  throughout, no overflow.
- Initial JavaScript 118 KB gzip (was 111 KB); the Offline packs page loads separately (16 KB).

**Not covered by these checks:** P7 to P16 (dropped connection mid-download, staff hide and archive, device date
changes, full storage, private window, sign-out, phone restart). They are in the guideline's group P for R18.

## 5l. R15 part 1: review drafts saved on the device, form works offline (7 November 2026)

`Offline-Frontend-Guideline.md` tasks 8 and 9 only. Sending queued drafts, the stored `Idempotency-Key`, the pending
list, receipt custody and export (tasks 10 and 11) wait for question Q1 in `Handoff-Backend.md` (where the guest scope
secret lives), because a draft must carry a copy of it (guideline 6.2).

| Item                                                                                                                 | Files                                                               |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Draft store (`drafts` in IndexedDB): fields, `client_draft_id`, receipt, `consent_version`, `local_revision`, author | `offline/draftStore.ts`                                             |
| Autosave (500 ms), restore, destination switching, delete                                                            | `hooks/useReviewDraft.ts`, `components/reviews/GuestReviewForm.tsx` |
| Review parameters kept for offline                                                                                   | `offline/parameters.ts`, `api/reviewParameters.ts`                  |
| Offline form: saved destinations only; none saved → explains to save one first                                       | `pages/ReviewsPage.tsx`                                             |
| Member session exposes `userId` (account id from `/auth/session`)                                                    | `context/SessionContext.tsx`                                        |

**Owner decisions (7 Nov 2026).** One draft per destination. Offline, Send is disabled with "Your draft is saved on this
device; send it when you are back online"; the security check is not rendered offline. When the sign-in cannot be
confirmed (offline), only guest drafts show and a new draft is saved as `pending`; once the sign-in is known online it
goes to the member signed in, or to the guest when nobody is. Member drafts show only to that member.

**Behaviour.** Text typed before choosing a destination belongs to the destination then chosen. Switching to a
destination that has its own draft restores it; switching to one without starts a fresh form and the previous
destination keeps its draft. A restored tick of consent counts only for the current `CONSENT_VERSION`. Photos and videos
are not kept in drafts (the form says so). After the server accepts the review the draft and its receipt leave the
device and the receipt is shown once, as before. Drafts are stored unencrypted; the form says so and offers Delete with
a confirmation.

Evidence (7 Nov 2026): 185 tests pass (11 new: visibility rules, newest draft per destination, Bangla text and receipt
kept, pending drafts going to the member or the guest, delete one, parameters). Built app, live API reads, real offline
(only the review POST answered by the test, so no review was created): D1 offline form with only the saved destination,
Send disabled with the saved note; D3 a reload offline restores the text (Bangla included); D4 a new tab offline
restores it; back online the offline draft is the guest's and is restored; one draft per destination across switches;
D16 Delete removes only that draft; sending posts the draft's own `client_draft_id` and `receipt_secret`, then no draft
is left; D2 offline with nothing saved explains what to do; no page errors.

Found and fixed during the check: an offline draft was hidden from the same guest back online; switching destination
moved an existing draft; a sign-in change could clear the form; a destination change could drop the last half second of
typing.

## 5m. R15 part 2: sending saved drafts after reconnect, receipt custody, export (9 November 2026)

`Offline-Frontend-Guideline.md` tasks 10 and 11, plus the guest scope write-through of 4.3 (Decisions 2026-11-08). Built
on `abd`; **not deployed yet**.

| Item                                                                                                                                                                                                                                                                                            | Files                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Draft record gains the guest scope copy, a stored `Idempotency-Key` with the SHA-256 of the request it was sent with, the state (`DRAFT`, `SUBMITTING`, `NEEDS_ATTENTION`, `ACKNOWLEDGED`), the last error, `Retry-After` and the acknowledgement. Drafts saved by part 1 are filled in on read | `offline/draftStore.ts`                                                                                          |
| Sending one stored draft and the guideline 6.4 answer table (`classifyFailure`)                                                                                                                                                                                                                 | `offline/submitDraft.ts`                                                                                         |
| Form sends the stored draft (saved first), honours `Retry-After`, shows the last attempt's answer                                                                                                                                                                                               | `components/reviews/GuestReviewForm.tsx`, `hooks/useReviewDraft.ts`, `components/reviews/draftText.ts`           |
| "Saved drafts on this device" list: Open, Delete, Clear all (each asks first), Export, draft-loss warning when persistence was refused                                                                                                                                                          | `components/reviews/SavedDrafts.tsx`, `pages/ReviewsPage.tsx`, `hooks/useDrafts.ts`                              |
| Receipt kept until "Done" or 7 days, shown again if the tab closed before "Done"; trap-2 note ("the first version was received")                                                                                                                                                                | `components/reviews/ReceiptPanel.tsx`                                                                            |
| App-wide banner when the connection returns and a count on "Write a review"                                                                                                                                                                                                                     | `components/offline/PendingDraftsBanner.tsx`, `components/layout/AppLayout.tsx`, `Sidebar.tsx`                   |
| Sign-out with unsent member drafts: keep or delete (guideline 6.7 default)                                                                                                                                                                                                                      | `components/reviews/useGuardedSignOut.tsx`, `SignOutDraftsDialog.tsx`, `Sidebar.tsx`, `pages/GuestEntryPage.tsx` |
| Guest scope secret written through to IndexedDB `meta`; restored from it when `localStorage` lost it                                                                                                                                                                                            | `offline/guestScope.ts`, `api/reviews.ts`, `main.tsx`                                                            |
| Start-up: a draft left `SUBMITTING` goes back to `DRAFT`; receipts acknowledged over 7 days ago are deleted                                                                                                                                                                                     | `maintainDrafts` in `offline/draftStore.ts`                                                                      |
| `Retry-After` read into `ApiError.retryAfterSeconds`; date and time display                                                                                                                                                                                                                     | `api/client.ts`, `utils/format.ts`                                                                               |

**Owner decisions (9 Nov 2026).** A draft is sent from the review form, opened from the saved-drafts list (not a
separate pending list), so guideline state `READY` is `DRAFT` here; nothing is sent by itself. The reconnect notice is
an app-wide banner plus a count in the sidebar. Every acknowledged review keeps its receipt on the device until the user
confirms saving it, or 7 days. Export only, no import.

**Behaviour.** The key is reused while the request is unchanged and renewed when it changes; the draft id, receipt and
scope copy never change, so a retry after a lost response is recovered by the server and never makes a second review. An
edit after a lost response is sent with a new key; the server keeps the first version and the receipt screen says so,
with a link to edit (receipt page for guests, My reviews for members). `IDEMPOTENCY_KEY_REUSED` renews the key and keeps
the identity; `DRAFT_ALREADY_SUBMITTED` keeps the text under a new identity and removes the spent one. `429` keeps the
draft, says when it can be sent, and blocks Send until then. Deleting the draft that is open in the form clears the
form. The export never contains the guest scope secret, the key or any acknowledged receipt; an unsent draft's receipt
only when the user ticks it.

Evidence (9 Nov 2026): 227 tests pass (34 new in `offline/submitDraft.test.ts`: the answer table, D7, D9, D10, D11, D14,
D17, D20, D22, scope write-through and restore). Types and build clean; first-visit JavaScript 126.8 KB gzip (122.5
before; budget 200). Built app in Chromium (Playwright) against the live API for reads, with **every review POST
answered by the test, so no review was created**: lost response then retry used the same draft id, receipt and key and
showed "This review was already submitted"; the receipt stayed in IndexedDB, came back after a reload, and was deleted
on Done; the IndexedDB scope copy equals `localStorage`; a draft written offline showed no banner while offline, then
the banner "You have 1 unsent review draft" and sidebar count 1 after reconnect, no request sent by itself, no banner on
the Write page; `429` with `Retry-After: 3600` kept the draft, said "can be sent after 9 Nov 2026, 20:52", and a second
Submit sent nothing; Bangla text and digits in the list; Export without receipts, scope or key; Delete from the list
cleared the open form; no horizontal overflow at 390 px. **Not run in a browser:** the member sign-out dialog (no test
account used; covered by unit tests), D8 and D21 on a real phone.

Found and fixed during the check: a draft written offline (sign-in unknown) was not counted by the banner or sidebar
until the form was opened; the wait time showed a date without the time.

## 5n. Phase 1 update 1: guide by type, search, Google Maps link, best-rated order (11 November 2026)

First of five requested Phase 1 updates (`Handoff-Phase1-Updates.md`). Requested: places inside a destination by type
(restaurant, resort), with name and Google Maps link, and sorting to find the best. The API has no separate places and
no rating for a place, so this is the part the current data allows; the rest is backend item P1 in that file.

| Item                                                                                                                                                                                                                                | Files                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Guide of a destination: type buttons with counts (All and each type present), search over title and text in both languages, "nothing matches" state. Filtered on the device, so it works from a pack or a saved page                | `components/destination/GuideSections.tsx`, `pages/DestinationDetailPage.tsx`   |
| Google Maps link for the destination's map point (replaces the OpenStreetMap link) and for a contact that has a map point                                                                                                           | `pages/DestinationDetailPage.tsx`, `utils/destinationSort.ts` (`googleMapsUrl`) |
| Destination list: sort control "By name" or "Best rated first". Community Rating first (score, highest first), then Guest Feedback average, then its count; the two ratings are never combined (Review.md 6.2) and the page says so | `pages/DestinationsPage.tsx`, `utils/destinationSort.ts` (`sortDestinations`)   |

Evidence (11 Nov 2026): 237 tests pass (10 new in `utils/destinationSort.test.ts`). Types and build clean. Chrome,
desktop width, Bangla, live data read through a read-only local proxy (no write could reach the server): "Best rated
first" moved Cox's Bazar (Guest Feedback 3.0) to the top and kept the others in name order; the Food button showed one
entry; a non-matching search showed "Nothing in the guide matches"; the header link was
`google.com/maps/search/?api=1&query=21.4272,92.0058`; no console errors. **Not checked:** phone width, offline, screen
reader (tests T1.8 to T1.10).

## 5o. Phase 1 update 2: the overall rating is calculated from the category ratings (11 November 2026)

Second requested Phase 1 update (`Handoff-Phase1-Updates.md`; Decisions 2026-11-11; Review.md amendment A6). This
replaces the form rules of sections 3b and 3c: the overall rating is no longer an input and the seven category ratings
are no longer optional.

| Item                                                                                                                                                                                                 | Files                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `overallFromCategories`: mean of the seven ratings, rounded to a whole number; `null` until all seven are rated                                                                                      | `api/reviews.ts`                         |
| Category ratings: all required, "Not applicable" removed, 44 px targets, the calculated overall rating shown read-only with the average (announced as a status), error on the first unrated category | `components/reviews/CategoryRatings.tsx` |
| Write a review: the overall input is removed; the value sent as `overall_rating` and stored on the draft is the calculated one; submit is refused until all seven are rated                          | `components/reviews/GuestReviewForm.tsx` |
| Edit a review (Member and Guest): the overall input is removed; ratings may be left alone; if changed, all seven are required and `overall_rating` is sent with `category_ratings`                   | `components/reviews/ReviewEditForm.tsx`  |
| Guest welcome page text: the overall rating is calculated; categories are all required                                                                                                               | `pages/GuestEntryPage.tsx`               |

Not changed: how a review's overall rating is shown (review cards, My reviews, moderation, receipt status) and the
destination's Community Rating and Guest Feedback. Reviews submitted earlier keep the overall rating their author gave.

Evidence (11 Nov 2026): 241 tests pass (4 new in `api/reviews.test.ts`). Types and build clean. Chrome, desktop width,
Bangla, the Write page with live data through a read-only local proxy (no write could reach the server): no overall
input and no "Not applicable" button; seven rating groups; submit with ratings missing showed the error and marked the
unrated groups; ratings 5,5,5,5,4,4,4 showed "5 out of 5 (average 4.6)", and lowering one to 4 showed "4 out of 5
(average 4.4)". **Not checked in a browser:** a real submission and its request body, the two edit forms (they need a
test review), phone width, screen reader. Limit: the server does not enforce the rule yet (P2).

## 5p. Phase 1 update 3: a guest sees "Exit" instead of "Sign out" (11 November 2026)

Third requested Phase 1 update (`Handoff-Phase1-Updates.md`; Decisions 2026-11-11). Label only; the behaviour of
sections 3c and 5m is unchanged.

| Item                                                                    | Files                           |
| ----------------------------------------------------------------------- | ------------------------------- |
| Sidebar session card: "Exit" for a named guest, "Sign out" for a member | `components/layout/Sidebar.tsx` |
| `/guest` welcome page: the "Sign out" link reads "Exit"                 | `pages/GuestEntryPage.tsx`      |

Evidence (11 Nov 2026): types clean, 241 tests pass, build clean. Chrome, desktop width, Bangla: a named guest saw "Sign
in" and "Exit" in the sidebar card and "Exit" on `/guest`; pressing Exit opened `/`, removed the name, kept the scope
and the same guest tag, and left only "Sign in". **Not checked:** the member label (no test account used), English,
phone width.

## 5q. Phase 1 update 4: a member finds reviews in "My reviews", not by receipt (11 November 2026)

Fourth requested Phase 1 update (`Handoff-Phase1-Updates.md`; Decisions 2026-11-11). Only the member navigation is
built; guest listing, keyword search, the "reported" filter and the note minimum need the backend (P4a to P4d). This
amends section 5h: the second entry of the sidebar "Reviews" group now depends on who is signed in.

| Item                                                                                                                                                                                         | Files                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Sidebar "Reviews" group: a member sees "Write a review" and "My reviews" (`/account/reviews`); a guest still sees "Check with receipt". The group also opens by itself on `/account/reviews` | `components/layout/Sidebar.tsx` |
| Write page: for a member the link under the form reads "Already reviewed? Find it in My reviews"                                                                                             | `pages/ReviewsPage.tsx`         |
| My reviews: a line at the end links to "Check with receipt" for a review written as a guest before the account existed (such a review belongs to its receipt, not to the account)            | `pages/MyReviewsPage.tsx`       |

Not changed: the `/reviews/receipt` page and its route; the existing status and destination filters of My reviews (they
already cover published, rejected and hidden); the note minimum of 20 (read from the server, fallback 20).

Evidence (11 Nov 2026): types clean, 241 tests pass, build clean. **Not checked in a browser:** all three changes are
for a signed-in member, and no test account was used.

## 5r. Phase 1 update 5: side menu with a hamburger button in the staff dashboard (11 November 2026)

Fifth requested Phase 1 update (`Handoff-Phase1-Updates.md`; Decisions 2026-11-11). This is in the separate staff app
(`staff/`), which Muhtasim owns; only its shell and stylesheet were changed. Section 5b says the staff app was not
changed; that was true on 4 November and this is the first frontend change to it.

| Item                                                                                                                                                                                                                                                                                          | Files                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Hamburger button in the top bar (`aria-expanded`, `aria-controls`, label "Open menu" / "Close menu", 44 px)                                                                                                                                                                                   | `staff/src/App.tsx`    |
| Side menu with the role-filtered sections; the current one has `aria-current="page"`; the top bar shows its name                                                                                                                                                                              | `staff/src/App.tsx`    |
| From 960 px: the menu starts open beside the page and the button collapses it. Below 960 px: it starts closed and opens over the page with a backdrop; it closes on a choice, Escape or a press on the backdrop; focus moves into the menu and back to the button; the page behind is `inert` | `staff/src/App.tsx`    |
| Styles as classes only (the staff site's Content-Security-Policy allows no inline styles); the slide-in is skipped under reduced motion                                                                                                                                                       | `staff/src/styles.css` |

Evidence (11 Nov 2026): `tsc -b` clean, 46 staff tests pass, `vite build` clean. Chrome with a local stand-in for the
API that returns a made-up signed-in session and empty lists (no real account, no real data): at 1536 px the menu was
open with ten sections for a superadmin, choosing Inbox changed the screen and the top bar and kept the menu open, and
the button closed it; at 390 px (in a frame) the menu started closed, opened as an overlay with focus on the current
section, and closed on Escape, on the backdrop and on a choice, each time returning focus to the button; no sideways
scrolling at either width. **Not checked:** with a real staff sign-in and real data, the moderator role (fewer
sections), Bangla, a real phone, a screen reader. **Not done:** the bundle served at `/staff` was not rebuilt (P5).

## 5s. UI refresh: palette and front page (22 November 2026)

Owner request; Decisions 2026-11-22. Approved by the owner and on `abd` (22 Nov 2026), not deployed yet.
`git diff ui-baseline abd -- frontend` shows every change.

| Item                                                                                                                                                                                                                                                                                                                                                                                                        | Files                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme tokens: white and near-black, neutral greys, grass green accent (light #3F7A2B, dark #6FAF4F); old colour names point at them. Browser theme colour updated                                                                                                                                                                                                                                           | `global.css`, `index.html`, `vite.config.ts`                                                                                                                                                                                                                                                                                                                            |
| Animated background removed (section 5f no longer applies)                                                                                                                                                                                                                                                                                                                                                  | `App.tsx`; `components/layout/AppBackground.tsx` and `components/ui/velaris.tsx` deleted                                                                                                                                                                                                                                                                                |
| Colours outside the palette replaced: success notices green, information grey, warnings amber, ratings in the text colour, "Coming soon" badges grey                                                                                                                                                                                                                                                        | `AccountUi.tsx`, `StatusBanners.tsx`, `PackNotices.tsx`, `PendingDraftsBanner.tsx`, `AdvisoryCard.tsx`, `StatusChip.tsx`, `ReceiptPanel.tsx`, `ReceiptStatusPanel.tsx`, `HealthCheckPage.tsx`, `Navbar.tsx`, `Sidebar.tsx`, `FeatureUnavailable.tsx`, `RatingSummary.tsx`, `CategoryAverages.tsx`, `CategoryRatings.tsx`, `ReviewFeedSection.tsx`, `GuestEntryPage.tsx` |
| Front page: photo hero (brand, promise, five licensed photos that change by themselves every 7 s, progress shown, each photo's credit); right panel with the language and theme switches and the choice between guest and member. No API call: the photos are bundled. The shared header is hidden on `/` because the page carries its own. The Destinations page also accepts `?q=` to start with a search | `pages/LandingPage.tsx`, `components/layout/PublicLayout.tsx`, `pages/DestinationsPage.tsx`, `data/destinationImages.ts`                                                                                                                                                                                                                                                |
| The old destination selector is no longer used and is deleted                                                                                                                                                                                                                                                                                                                                               | `components/ui/interactive-selector.tsx`                                                                                                                                                                                                                                                                                                                                |
| The member list no longer says "Coming soon": accounts, Verified Member ratings and photos are live                                                                                                                                                                                                                                                                                                         | `pages/LandingPage.tsx`                                                                                                                                                                                                                                                                                                                                                 |

Revised the same day (owner): no search, menu, greeting, tabs or cards; guest and member choice moved into the right
panel; no controls in the hero (Decisions 2026-11-22). Evidence after the revision: types clean, 241 tests pass, build
clean; main JavaScript 107.2 KB gzip (110.5 before the refresh), CSS 13.1 KB (14.1); with motion allowed the place under
the photo went Cox's Bazar, Sajek Valley, Sylhet at 0, 8 and 15 s; no sideways scrolling at 1440, 1280, 390 and 360 px
in both themes. Before the revision: Headless Chrome driven over the DevTools protocol, with a local stand-in that
serves only the five seeded destination names and regions (the live API answered 404 "Application not found" that day):
the front page at 1440 and 1280 px (light, dark, Bangla, English) and at 390 and 360 px (light and dark) had no sideways
scrolling, five cards and five tabs; the Destinations page at the same sizes had no sideways scrolling. **Not checked:**
the slider moving (screenshots used reduced motion), keyboard and screen reader, a real phone, the pages that need the
API (destination detail, reviews, account).

## 5t. Account pages slide in from the front page (22 November 2026)

Owner request; Decisions 2026-11-22 ("Account pages slide in"). `pages/LandingPage.tsx` became
`components/layout/EntryLayout.tsx`, the layout route for `/` and the six account pages; `PublicLayout` now serves only
`/privacy`. The account pages themselves are unchanged and render in the form side.

Evidence (22 Nov 2026): types clean, 241 tests pass, build clean. Headless Chrome over the DevTools protocol, measured
positions of the three sides: at 1440 x 900, front page hero at 0 and choice at 835 px; after Sign in the hero at -835,
choice at 0, form at 605 and `/login` with the form's heading; Back returned to the start positions; Continue as guest
then reached `/guest` at the same positions; `/register` opened directly in dark mode at 1366 x 768; on a 390 px phone
the switch, Sign in and Back moved hero, choice and form one screen at a time. The side not on screen was `inert` each
time; nothing scrolled. Found and fixed during the check: the guest name field focuses itself, which scrolled the row
sideways while it slid in (the row now uses `overflow: clip`). **Not checked:** a real phone, a screen reader, signing
in or entering a guest name for real (the live API is down).

## 5u. Theme switch reveals the new theme in a circle (30 November 2026)

Owner request; Decisions 2026-11-30. Pressing the theme switch no longer swaps the colours at once: the new theme grows
over the old one as a circle from the top-right corner in 0.65 s. It uses the browser's view transitions
(`document.startViewTransition`): the old page stays underneath as a still picture and the new one is revealed live.
Browsers without view transitions, and reduced motion, switch at once as before. Files: `context/ThemeContext.tsx`,
`global.css` (turns off the browser's own cross-fade for the page).

Evidence (30 Nov 2026): types clean, 241 tests pass. Headless Chrome over the DevTools protocol at 1440 x 900 on the
front page: 0.2 s after the press the dark theme showed as a circle from the top-right corner over the light page; the
reveal had finished by 1 s; pressing again went back to light the same way; with reduced motion the theme changed at
once with no animation. **Not checked:** a real phone, Firefox and Safari (both fall back to the instant switch if they
lack view transitions).

## 5v. Signed-in dashboard made plainer (30 November 2026)

Owner request: check the dashboard against the owner's 30 "AI-made look" checks and remove what it had (Decisions
2026-11-30). Owner's choices: decorative icons off the dashboard, sidebar and header only (other pages later); Inter
stays; off-white page with white cards; no terms of service page for now.

| Item                                                                                                                                                                                                                                                                                 | Files                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Light page background is a warm paper white (#F7F6F2), cards stay white; neutral greys warmed to match. Browser theme colour updated. Applies to every page, the front page included                                                                                                 | `global.css`, `index.html`, `vite.config.ts`                                    |
| Cards have no shadow and no hover lift; a card that is a link darkens its border. Outline buttons have no shadow and a card-white fill                                                                                                                                               | `global.css`, `components/ui/button.tsx`                                        |
| Inside the app shell cards use a 6 px corner (`--card-radius`); the account pages keep the softer corner                                                                                                                                                                             | `global.css`, `components/layout/AppLayout.tsx`                                 |
| Overview: the three icon cards became one line of figures; destinations are rows in one panel instead of a card grid; buttons without icons; advisory links are neutral with the count in amber; a skeleton of the page shows while loading instead of a spinner                     | `pages/OverviewPage.tsx`                                                        |
| Sidebar: text-only menu, square-ish items, no shadows, solid background; unsent-draft counts are dark tags; "Verified Member ✓" link reads "Verification status"; new "Privacy" link at the bottom (nothing in the app linked to `/privacy` since the front page footer was removed) | `components/layout/Sidebar.tsx`                                                 |
| Header: solid background; server status is a still dot and a word (no pulsing ring, no icon); language button without icon; bell panel without shadow                                                                                                                                | `components/layout/Navbar.tsx`, `PreferenceToggles.tsx`, `NotificationBell.tsx` |
| Rating tags without the shield and people icons, small corners, neutral fills (also on the Destinations pages)                                                                                                                                                                       | `components/destination/RatingSummary.tsx`                                      |

Evidence (30 Nov 2026): types clean, 241 tests pass, build clean. Headless Chrome with a local stand-in API (signed-in
Verified Member, five destinations) on `/overview`: at 1440 x 900 in light and dark, 0 elements with a shadow (12
before) and 10 Lucide icons (38 before: what remains is the logo, bell, theme switch, the Reviews arrow and the rating
stars); the skeleton showed while the destinations took 6 s to answer; at 390 px in Bangla no sideways scrolling. **Not
checked:** a real phone, a screen reader, other pages after the background change beyond the front page tokens.

## 5w. User button and card in the header (30 November 2026)

Owner request; Decisions 2026-11-30 ("User card"). A user button after the theme switch opens a card: the name large
with a user icon, under it "Member" (with a green verified badge for a Verified Member; screen readers hear "Verified
Member") or "Guest", then after a gap the member's links (Become a Verified Member or Verification status, My reviews,
My reports, Appeals, Notifications and email) or the guest's "Guest ID". The card is as wide as the name (at most 28 rem
or the screen). Opening: the card grows out of the button (0.2 s), then its lines appear one after another (60 ms
apart). Closing by a click outside, Escape or the button plays it backwards: the lines fade from the bottom up, then the
card shrinks. Opening a link or changing page closes it at once; reduced motion shows and hides it without animation.
Escape returns focus to the button. The sidebar keeps only Sign in, Exit and Sign out (and the Privacy link). On screens
under 380 px the header's small compass logo is hidden to make room.

Files: `components/layout/UserMenu.tsx` (new), `Navbar.tsx`, `Sidebar.tsx`.

Evidence (30 Nov 2026): types clean, 241 tests pass, build clean. Headless Chrome with a local stand-in API at 1440 x
900: the member card shows the full name on one line, "Member" with the badge, five links; the guest card shows
"Abdullah", "Guest", "Guest ID: ..."; after a click outside the lines faded bottom first (all gone by 0.33 s), then the
card (gone by 0.6 s); Escape closed it and focus was on the button. Header buttons at 360, 380 and 390 px do not
overlap; no sideways scrolling. **Not checked:** a real phone, a screen reader.

## 5x. Guest entry goes straight to the app (30 November 2026)

Owner request: after a guest enters a name, the account side showed a welcome panel ("Welcome, name!", the guest tag,
Write a review / Explore destinations, Change name, Exit, Start as a new guest) and a "What a review includes" guide
instead of the app. That panel and the guide are removed: entering a name opens `/overview`; `/guest` for a guest who
already has a name redirects to `/overview`; the front page's "Continue as guest" links straight to `/overview` for such
a guest. The name and guest ID show in the header's user card (5w); Exit stays in the sidebar. "Change name" and "Start
as a new guest" had no other place in the interface and are gone with the panel (Exit, then entering a name again, still
changes the name). Files: `pages/GuestEntryPage.tsx`, `components/layout/EntryLayout.tsx`.

Evidence (30 Nov 2026): types clean, 241 tests pass. Headless Chrome with a local stand-in API (no member session):
front page, Continue as guest, name "Abdullah", Continue opened `/overview` with the sidebar; opening `/guest` again
went to `/overview`; the front page's guest link pointed to `/overview`.

## 5y. Privacy notice inside the app (30 November 2026)

Owner request: `/privacy` opened a separate page without the sidebar and header, so there was no way back into the app
from it. The route now sits in the app shell (`AppLayout`) like every other app page, open to guests and members; the
notice follows the language switch and uses the app's heading and text styles. `PublicLayout`, which served only this
page, is deleted (it was the last user of the old footer with 999). Files: `App.tsx`, `pages/PrivacyPage.tsx`,
`components/layout/PublicLayout.tsx` (deleted).

Evidence (30 Nov 2026): types clean, 241 tests pass, build clean. Headless Chrome: the sidebar's Privacy link opened
`/privacy` with the sidebar, header and user button present and one `main` element; the sidebar's Destinations link then
went back into the app; opening `/privacy` directly showed the same.

## 5z. Overview: destination cards and an advisories panel (30 November 2026)

Owner request, after a reference image. The "Browse destinations" and "Write a review" buttons are removed from the top.
Under the figures line the page has two parts: destination cards on the left and, on the right, a panel "Check
advisories before you go" listing each destination with advisories in effect and how many ("1 advisory", "2 advisories";
"No advisories in effect right now." when none). On a phone the panel comes first, above the cards; on a computer it
stays in view while the page scrolls.

Each card: the destination's licensed photo from the front page (`data/destinationImages.ts`) with its credit at the
bottom of the card; the Community Rating on the photo when the destination has one (never merged with Guest Feedback,
Review.md 6.1); name and region; "Guest ★ 4.1 (12)" (screen readers hear "Guest Feedback 4.1, 12 reviews") or "No guest
reviews"; and a "Read about" button to the destination page. Cards are smaller than before (three in a row at 1440 px
with the panel), with a soft shadow and 12 px corners: the owner's choice for these cards and the panel, an exception to
the no-shadow rule of 5v. Owner's choices: no type badge (the API has no destination type); no search or sort on the
overview ("View all" goes to the Destinations page, which has them). The full rating tags (including "Seeded Destination
Selection") stay on the Destinations pages.

Files: `pages/OverviewPage.tsx`, `components/destination/RatingSummary.tsx` (`communityScore` shared; tags wrap their
count as one piece).

Evidence (30 Nov 2026): types clean, 241 tests pass, build clean. Headless Chrome with a local stand-in API (five
destinations named as in the photo list): at 1440 x 900 three cards per row beside the panel, button rows aligned; at
1920 x 1080 three per row; at 390 px in Bangla the panel above the cards and no sideways scrolling; light and dark.
**Not checked:** a real phone, a screen reader.

## 5z.1 Advisories panel opens advisory cards (30 November 2026)

Owner request: the panel heading is "Advisories" / "সতর্কতা", and its names no longer go to the destination page. Each
listed destination's advisories load lazily in the background (`GET /destinations/{id}`), so the page never feels slow
at first (owner): nothing is fetched until the page and its photos have loaded and the browser is idle, then one
destination at a time, each after another idle moment; pointing at or focusing a name loads that one at once; with data
saving or a 2G connection only pointing or clicking loads; clicking a name opens a card like the header's user card with
them: the name, the count, each advisory as on the destination page (severity, state, valid until, title, text, source
and verified date), and a small "Open the destination page" link. A click before they arrive shows a short loading
state; a failure shows the error with "Try again". The open and close motion is shared with the user card
(`components/common/useRevealCard.ts`; `UserMenu` now uses it too). On a phone the card is as wide as the panel.

Files: `components/destination/AdvisoriesPanel.tsx` (new), `components/common/useRevealCard.ts` (new),
`components/layout/UserMenu.tsx`, `pages/OverviewPage.tsx`.

Evidence (30 Nov 2026): types clean, 241 tests pass, build clean. Headless Chrome with a local stand-in API (0.9 s per
destination answer, cache off): the card photos finished at 0.35 s and the first advisory request started after them
(0.36 s); the three requests ran one after another, each starting when the previous one finished; with data saving
reported, no request in 5 s, and pointing at Sylhet started its request at once; clicking Sylhet opened its card with
both advisories, made no new request and stayed on `/overview`; the card is drawn above the destination cards; a click
outside closed it; at 390 px in Bangla and dark mode the card fits the panel with no sideways scrolling. The user card
still closed lines first and then the box (gone by 0.6 s) and Escape returned focus to its button.

## 5z.2 Destination cards: photo fade, icons, credits list (30 November 2026)

Owner request with a second reference image. The photo now fades into the card at its bottom (a gradient from the card
colour), with the name and the region on the fade; small icons are back on the cards: a pin before the region, a speech
bubble before the Guest Feedback line, an arrow on "Read about". Stars stay in the text colour (the palette keeps amber
for alerts). The photo credits left the cards: one "Photo credits" line under the cards opens the list (author, licence,
source, "resized"), which keeps the CC BY-SA attribution. More space between name and region. The advisories panel is 15
rem wide (was 17) and the cards at least 15 rem, so the Guest Feedback line and the button share one row at every tested
width.

Evidence (30 Nov 2026): types clean, 241 tests pass, build clean. Headless Chrome, stand-in API: rating and button on
one row on all five cards at 390, 1024, 1100, 1280, 1366, 1440, 1536, 1600 and 1920 px, in English and Bangla; three
cards per row at 1440 and 1920; light and dark screenshots checked.

## 5z.3 Server check page for development only (30 November 2026)

Owner request: `/health` (the System status page, a testing aid; 5g) must not be open to everyone, and the header's
"Online" pill must not lead there. The page and its route now exist only in development (`npm run dev`,
`import.meta.env.DEV`); a production build does not contain the page at all, and `/health` there falls through to the
front page like any unknown address. The header pill still shows the server state (a dot and Online / Offline /
Checking, `role="status"`, read as "Server online" and so on) but is plain text, not a link. Staff watch the servers in
the separate monitoring dashboard. Files: `App.tsx`, `components/layout/Navbar.tsx`.

Evidence (30 Nov 2026): types clean, 241 tests pass, build clean; no file of the production build contains the page's
text. Headless Chrome: production build (`vite preview`) showed "Online", clicking it stayed on `/overview`, and opening
`/health` ended on `/`; the development server still opened the page at `/health`.

**Revised the same day (owner):** in development the page was still open to anyone, including guests. `/health` now also
requires a signed-in staff member (moderator or superadmin) in development: anyone else is sent to `/overview`, and
nothing shows while the session is still being checked (`components/common/StaffOnly.tsx`, `staffPageAccess`, 5 new
tests). Evidence: 246 tests pass, build clean; on the development server a named guest and a member without a staff role
were sent from `/health` to `/overview`, a superadmin saw the page.

## 5z.4 Logos are not links (30 November 2026)

Owner request: the sidebar logo led to the front page, out of the app; no logo should lead anywhere. The brand in the
sidebar, on the front page hero and at the top of the account pages is now plain (not a link). On the account pages
"Back" remains the way to the front page. Files: `components/layout/Sidebar.tsx`, `components/layout/EntryLayout.tsx`.
Evidence (30 Nov 2026): 246 tests pass, build clean; in Chrome, clicking the sidebar logo stayed on `/overview` and the
sign-in page's brand stayed on `/login`; the only links to `/` left are the two "Back" links.

## 5z.5 Copyright line (30 November 2026)

Owner request: "© 2026 Team ChoturMatra" under the sidebar's Privacy link, the same in both languages. File:
`components/layout/Sidebar.tsx`.

## 5z.6 Destination list loaded once per tab (30 November 2026)

Owner request: the destination list loaded again (with a spinner) every time a page that shows it was opened, and should
not load multiple times. The live list is now fetched once and shared by Overview, Destinations, Write a review, My
reviews (filter) and Create a tour (`sharedDestinationList` in `hooks/useDestinationCatalog.ts`): pages asking at the
same moment share one request; a page opened later shows the list at once with no loading state; the server is asked
again only when the copy is older than five minutes (then quietly, keeping the list on screen; a failed quiet refresh
keeps it), on "Try again", or when the connection changes. Offline nothing changes: only destinations saved on this
device are listed (5i). The overview's advisory cards keep what they loaded for the tab too, refreshed after five
minutes in the background. 5 new tests.

Evidence (30 Nov 2026): types clean, 251 tests pass, build clean. Headless Chrome with a local stand-in API: the first
Overview load made 1 list request and 3 background advisory requests; then Destinations, Overview, Destinations,
Overview by the sidebar made no further request and showed no loading state; an advisory card opened after coming back
showed its two advisories without a request.

## 5z.7 Hand-over screen on signing in and out (30 November 2026)

Owner request: after the password check succeeds the dashboard should not appear abruptly. Now the screen fades to the
page colour (0.25 s), "Loading… hang tight" / "লোড হচ্ছে… একটু অপেক্ষা করুন" fades in while the app switches to the
dashboard underneath and loads the destination list, then the dashboard fades in (0.35 s). The words stay at least 0.6 s
and the wait is capped at about 3 s; no padding beyond that. The same step runs for a guest's Continue, for Sign out
("Signing out… Hang tight") and for a guest's Exit ("Leaving… Hang tight"); on signing out it starts after any
unsent-drafts question is answered, and the front page fades in once the server has confirmed. With reduced motion there
is no curtain. Files: `components/common/HandoffCurtain.tsx` (new, mounted once in `App.tsx`), `pages/SignInPage.tsx`,
`pages/GuestEntryPage.tsx`, `components/reviews/useGuardedSignOut.tsx`.

Evidence (30 Nov 2026): types clean, 251 tests pass, build clean. Headless Chrome with a local stand-in API: sign-in
answered after 2 s; the fade started at 2.12 s, the page was `/overview` under the curtain by 2.3 s with the words
shown, and the dashboard was fully in by 3.25 s; guest Continue finished in about 1.3 s; with reduced motion the
dashboard showed directly; Sign out (server 0.5 s) showed "Signing out… Hang tight" and ended on `/` signed out at about
1.2 s; guest Exit showed "Leaving… Hang tight" and ended on `/`.

## 5z.8 Destinations page: full-width cards with photos (1 December 2026)

Owner request. The Destinations & Guides list is now one full-width card per destination. The destination's licensed
photo sits on the right and fades sideways into the card (on a phone it sits on top and fades downwards); on the left:
the name, the region with a pin, a two-line summary, the Community Rating when the destination has one and the Guest
Feedback ("Guest ★ 4.1 (12)", as on the overview). The number of advisories is in a box at the top right, and a short
"View" button at the bottom right opens the destination. The "Seeded Destination Selection" tag is not on these cards
(the owner left it optional; the destination page keeps the full rating tags). No photo credit on the cards: one "Photo
credits" list under them, as on the overview. The Guest Feedback line, the Community Rating line and the credits list
are shared by both pages (`components/destination/CardBits.tsx`).

Files: `pages/DestinationsPage.tsx`, `pages/OverviewPage.tsx`, `components/destination/CardBits.tsx` (new).

Evidence (1 Dec 2026): types clean, 251 tests pass, build clean. Headless Chrome with a local stand-in API: 1440 x 900
light and dark, the advisory box top right on Cox's Bazar and Sylhet only, Community Rating only on Cox's Bazar; 390 px
in Bangla, photo on top, no sideways scrolling.

## 5z.9 Destination page: full width, card hand-over, new layout (1 December 2026)

Owner request.

- **Full width:** the page no longer stops at 1024 px (`max-w-5xl` removed); it uses the app's content width like every
  other page.
- **Hand-over from the list:** "View" on a Destinations card glides that card to the top of the destination page while
  the rest cross-fades (0.45 s); its advisory box and View button fade away on the way. A short "Loading the details…"
  line shows under it and the details fade in when they arrive. "Back to all destinations" plays it in reverse and
  returns to where the list was scrolled. Built on the browser's view transitions (`utils/pageMorph.ts`): the card
  carries a `view-transition-name` only during the hand-over, so the theme switch's circular reveal is unaffected (the
  theme's "no cross-fade" rule is now scoped to the theme switch, `html.theme-reveal`). The heading card shows at once
  from the list this tab already has (5z.6). Not covered: the browser's own Back button (the app's routing gives no hook
  before that page change), which changes page without the glide; reduced motion and browsers without view transitions
  change page directly.
- **Layout:** heading card (the list card without its advisory box and button;
  `components/destination/DestinationBanner.tsx`, shared with the list); a main card with both ratings, ratings by
  category, "When to go" and the content-verified date; then Travel guide on the left and, on the right, a Map card
  (placeholder box for the backend team's map, with "Open in Google Maps"), Advisories & restrictions in one card, and
  Emergency contacts; reviews below; one "Photo credits" line at the end. On a phone everything stacks in that order.
- **Removed:** the "Save for offline" button; packs are saved from Offline packs.

Files: `pages/DestinationDetailPage.tsx`, `pages/DestinationsPage.tsx`, `components/destination/DestinationBanner.tsx`
(new), `components/destination/CardBits.tsx`, `utils/pageMorph.ts` (new), `context/ThemeContext.tsx`, `global.css`.

Evidence (1 Dec 2026): types clean, 251 tests pass, build clean. Headless Chrome with a local stand-in API: clicking
View on Sylhet ran a view transition with the card's own group (old and new card snapshots), the card moving from 568 px
to the top (164 px) while the list cross-faded; no advisory box or View button on the destination page's card; map
placeholder present, no offline button; content 1088 of 1152 px wide (the rest is page padding); Back returned to the
list scrolled where it was (259 px). 390 px in Bangla: one column, no sideways scrolling. Found and fixed during the
check: React Router applies the page change as a deferred update and the browser pauses frames during the hand-over, so
the wait for the new card polls on a timer.

## 5z.10 Ratings by category as rings; same card on both pages (1 December 2026)

Owner request. On the destination page the ratings are one wide card: "Ratings by category" with the legend at the top
right (Community Rating, Guest Feedback), the two rating tags, then the seven categories as rings in one row (two or
four per row on narrower screens), and "When to go" with the verified date at the bottom. Each ring is 10 px wide: the
outer 5 px is the Community Rating and the inner 5 px Guest Feedback, each filled by its average out of 5; under each
ring the category and both values with their counts ("● 2.0 (7) ● 2.5 (12)"), and the full sentence on hover and for
screen readers. The two ratings are never merged (Review.md 6.1). Colours: green #3F7A2B / blue #257DE0 (dark: #6FAF4F /
# 338CED), checked with the dataviz palette validator on the card surfaces in both themes (all checks pass; dark tritan
separation is in the floor band, so the values are always written out). New tokens `--chart-community`, `--chart-guest`;
component `components/destination/CategoryRings.tsx`.

The heading card is now identical on the list and the destination page (same name size, full summary, same padding), so
it does not resize while it glides (owner).

Evidence (1 Dec 2026): types clean, 251 tests pass, build clean. Headless Chrome with a local stand-in API: card 1088 x
178 px with a 20 px name on both pages at 1440 px, 358 x 341 px on both at 390 px; rings card checked in light and dark
at 1440 px and at 390 px.

## 5z.11 Google Maps searches the destination by name (1 December 2026)

Owner request: the destination's "Open in Google Maps" now searches by name instead of opening a bare pin at the
coordinates: `query=<English name>, <English region>, Bangladesh` (URL-encoded), so Maps opens its own page for the
place. Without a name it falls back to the coordinates; without either there is no link. Emergency contacts keep their
exact point, because names such as "Tourist Police" exist in many places. Individual spots (for example Ratargul, Shada
Pathor) are to be told apart in the Travel guide later (owner). Files: `utils/destinationSort.ts` (`googleMapsPlaceUrl`,
3 new tests), `pages/DestinationDetailPage.tsx`. Evidence: 254 tests pass, build clean.

## 5z.12 Destination page: "Places to see" replaces the Travel guide; reviews in a card (1 December 2026)

Owner request, with the owner's choices: an honest title ("Places to see", not "top rated": guide entries have no
ratings), category-coloured slides until entries have photos, and the full text kept through search and "Good to know".

- **"Places to see"** card, full width under the ratings card: a slideshow of the guide's places, food and stays in the
  content team's order. Slides are not links: category top left (Place, Food, Stay), name bottom left, a shadow rising
  from the bottom; the entry's photo over the whole slide once the API sends one (`image_url`, lazy-loaded), until then
  a calm category colour with its icon. The row glides left in a seamless loop only when it is wider than the card,
  pauses under the pointer or keyboard focus, and stands still (scrollable) with reduced motion.
- **Search** at the card's top right finds any guide entry in Bangla or English and lists the matches with their full
  text and source under the slideshow.
- **"Good to know"** in the same card: "Getting there" and local practices with their text and source. Bold titles only,
  no category line above them (it repeated "Getting there"; owner, 1 Dec 2026); search results keep the category unless
  it equals the title.
- The old Travel guide section (`GuideSections.tsx`) is removed.
- **Reviews** are in their own card, on the left beside the map, advisories and contacts.
- **Revised the same day (owner):** "Places to see" is no longer full width: it sits in the left column above the
  reviews, beside the map, advisories and contacts. Checked at 1440 px: the narrower row still glides and pauses under
  the pointer; 390 px without sideways scrolling.
- Backend request: a licensed photo per guide entry (Handoff-Phase1-Updates).

Files: `components/destination/PlacesCard.tsx` (new), `pages/DestinationDetailPage.tsx`, `types/index.ts`
(`GuideItem.image_url`, optional), `global.css` (slideshow motion); `components/destination/GuideSections.tsx` deleted.

Evidence (1 Dec 2026): types clean, 254 tests pass, build clean. Headless Chrome with a local stand-in API (six
place/food/stay entries, two practical ones): the row glided (about 47 px/s) and stood still under the pointer; with
reduced motion it stood still; search "swim" found "Sea bathing safety"; no Travel guide section; reviews inside a card;
390 px without sideways scrolling.

## 5z.13 Reviews card without the repeated Guest Feedback; narrower sidebar (1 December 2026)

Owner request: the reviews card repeated the Guest Feedback summary ("Guest Feedback: 3.0 / 5 from 1 review") and its
categories, both already in the ratings card at the top of the destination page. Both are removed from the reviews card;
its subtitle is "Reviews appear here after moderation." The old bar list of category averages (`CategoryAverages`) is no
longer used anywhere and is deleted; the per-review chips stay. The app's left sidebar is 25 px narrower (263 px instead
of 288 px; owner), and the content area starts 25 px further left. Files: `components/reviews/ReviewFeedSection.tsx`,
`components/destination/CategoryAverages.tsx`, `components/layout/Sidebar.tsx`, `components/layout/AppLayout.tsx`.
Evidence: types clean, 254 tests pass, build clean.

## 5z.14 Fades between pages and on the Reviews submenu (1 December 2026)

Owner request: no page should appear in one frame. Moving to another page inside the app (any sidebar item, submenu link
or tab, i.e. a new path) fades the old page out (0.15 s) and the new one in (0.2 s); a page that loads on demand stays
fully visible until its code has arrived, then fades. A filter change in the query does not fade. The fade steps aside
while a destination card glides (5z.9), and there is none with reduced motion. The sidebar's Reviews submenu slides and
fades open and closed (0.2 s) instead of appearing at once; closed, it is out of keyboard and screen-reader reach
(`inert`). Files: `components/layout/AppLayout.tsx`, `components/layout/Sidebar.tsx`.

Evidence (1 Dec 2026): types clean, 254 tests pass, build clean. Headless Chrome: Overview to Destinations, the old page
went from 0.70 to 0.07 opacity in about 0.15 s and the new page was fully in by 0.34 s; Destinations to Offline packs
the same after its code loaded; the submenu opened from 0 to 92 px high over 0.26 s and closed back to 0; during a card
glide the page stayed at full opacity and the card's own transition ran.

## 5z.15 Drop-downs styled in CSS everywhere (1 December 2026)

Owner request: the drop-downs showed each browser's own unstyled box. All 22 `<select>` elements in the app (destination
sort, review filters, My reviews filters, review and report forms, tour and verification forms) now share one look
defined once in `global.css`, outside a layer so it overrides the older per-select classes: card fill, thin border, 6 px
corners and a CSS chevron in every browser. In browsers with customizable selects (Chrome and Edge 135+,
`appearance: base-select`) the open list is styled too: a card that fades and slides in, roomy options with a hover
tint, the chosen option in bold green (no check glyph), and the chevron flips while open. Other browsers keep their own
list; `color-scheme` now follows the theme, so that list is dark in dark mode. They stay real selects, so keyboard use,
screen readers and forms are unchanged; no component code changed.

Evidence (1 Dec 2026): build clean; all rules present in the built CSS. Headless Chrome 158: `appearance` computes to
`base-select`, the sort list opened as the styled card in light and dark, and the destination page's three review
filters render with 6 px corners on the card colour.

## 5z.16 App pages use the full width (1 December 2026)

Owner request: check that pages use the whole content area, like Overview and Destinations. Most capped themselves at
576 to 1152 px and centred, several with padding on top of the app's own. With the owner's choice: lists and detail
pages now use the full width (My reviews, My reports, Notifications, Appeals, Offline packs, review detail, the Tours
home, Find tours, the tour workspace, Find people, and the development check page); forms (write and edit a review, the
review receipt, create a tour, travel preferences, verification) and short messages stay narrower so inputs and lines do
not stretch, but start at the page's left edge instead of floating in the middle. The extra padding is gone everywhere.
The Tours and Verification pages no longer put a second `<main>` inside the app's `<main>` (invalid HTML); their outer
element is a `<div>`. The privacy notice keeps its reading width.

Files: `pages/MyReviewsPage.tsx`, `MyReportsPage.tsx`, `NotificationsPage.tsx`, `AppealsPage.tsx`,
`OfflinePacksPage.tsx`, `ReviewDetailPage.tsx`, `ReviewEditPage.tsx`, `ReviewsPage.tsx`, `ToursPage.tsx`,
`VerificationPage.tsx`, `HealthCheckPage.tsx`, `components/common/FeatureUnavailable.tsx`.

Evidence (1 Dec 2026): types clean, 254 tests pass, build clean. Headless Chrome at 1440 px: My reviews, My reports,
Notifications, Appeals, Offline packs and Tours fill 1113 of 1113 px; Write a review and the cost planner 768 px,
Verification and Privacy 672 px, all starting at the left edge; one `<main>` on every page.

## 5z.17 Writing a review no longer jumps; loading screen for signed-in entries (1 December 2026)

**Review form (owner, committed as 9961f8b).** The first saved change of a review made two things appear above the part
being filled in: the "Saved drafts" list (listing the draft being written) and the "Draft saved on this device" line
between the destination and the stars, pushing the form about 370 px down under the reviewer's finger. The list now
leaves out the draft open in the form (other drafts still show, with Open and Delete), and the draft line with "Delete
draft" sits at the bottom of the form next to Send. Saving is unchanged. Checked in headless Chrome: after a tap on a
star the star stayed at 428 px; after switching destination the first draft appeared in the list. Files:
`components/reviews/GuestReviewForm.tsx`, `pages/ReviewsPage.tsx`.

**Loading screen when already signed in (owner).** Links that take someone already signed in, or a guest with a name,
into the app now show the same fade and "Loading… Hang tight" as signing in (5z.7): "Open the app" and "Continue as
guest" on the front page, "Continue" on the sign-in page and "Continue as <name>" on the guest page. A new tab or window
still opens as a normal link. Files: `components/common/HandoffCurtain.tsx` (`useEnterApp`),
`components/layout/EntryLayout.tsx`, `pages/SignInPage.tsx`, `pages/GuestEntryPage.tsx`. Evidence (1 Dec 2026): 254
tests pass, build clean; in headless Chrome each of the four showed the curtain with the text, was on `/overview` under
it by 0.45 s and had revealed the dashboard by 1.3 s.

## 5z.18 Boot screen on every load and refresh (1 December 2026)

Owner request: a refresh must not show half-built frames. `index.html` now carries the same "Loading… Hang tight" screen
(Bangla or English from the saved language) over the page from the very first paint, and an early script applies the
saved theme and language before that paint, so dark mode no longer flashes light. `BootCurtain` lifts it (0.35 s fade)
the moment the page behind is ready. Revised the same day (owner: reloads felt slower): the checks run side by side from
the first moment instead of after the sign-in check, every 50 ms: the page has drawn its heading and shows no skeleton
or spinner (`aria-busy`), the fonts are ready, and the sign-in check has answered (so the header does not change after
the screen lifts); at most 2.5 s after the page started. No extra waiting: on Overview the screen lasts as long as the
destination list takes, on an account page about a third of a second.

Files: `index.html`, `components/common/BootCurtain.tsx` (new), `App.tsx`.

Evidence (1 Dec 2026): types clean, 254 tests pass, build clean. Headless Chrome, development server warmed up, local
stand-in API, dark theme saved: the page was dark from the first script on every load; page ready → screen lifted:
Overview 0.21 → 0.22 s (all five cards behind it, no skeleton), Destinations 0.24 → 0.62 s, a destination 1.16 → 1.34 s
(stand-in answers its details after 0.9 s), front page 0.43 → 0.48 s, My reviews 0.32 → 0.34 s; with the list delayed 6
s the screen lifted at 2.56 s showing the skeleton. Measured on the owner's local backend: the destination list takes
0.56 to 0.87 s (cloud database), the sign-in check about 0.01 s.

## 5z.19 Offline/failed page-load recovery (F4 closed) (2 December 2026)

Closes the second half of `Handoff-Backend.md` F4 (`sw.ts` already calls `self.clients.claim()` on activate so
first-visit tabs are claimed immediately). Lazy-loaded routes in both `AppLayout` and `EntryLayout` are now wrapped in
`RouteErrorBoundary` (`components/common/RouteErrorBoundary.tsx`), which catches dynamic-import/chunk load failures
across Chrome, Edge, Firefox, Safari and Vite (`isChunkLoadError`) as well as unexpected render errors, and resets
automatically when the pathname changes:

- **Offline chunk failure (`!navigator.onLine`):** shows a bilingual offline notice ("এই পাতাটি অফলাইনে পাওয়া যাচ্ছে না"
  / "This page is not available offline") with **Reload** and, inside `AppLayout`, a **Destinations** link to open saved
  destinations.
- **Online chunk failure (dropped request or new deploy):** shows a bilingual reload notice ("পাতাটি লোড করা যায়নি" /
  "Could not load this page") with **Reload**.
- **Unexpected render error:** shows a bilingual error notice with **Reload** and **Try again** (`reset`), never leaking
  raw stack traces.
- `AppLayout` renders the fallback heading as `<h1>` (so `BootCurtain` still lifts cleanly if a direct load fails);
  `EntryLayout` uses `<h2>` so the front-page frame keeps a single `<h1>`.

Files: `frontend/src/components/common/RouteErrorBoundary.tsx` (new),
`frontend/src/components/common/RouteErrorBoundary.test.ts` (new), `frontend/src/components/layout/AppLayout.tsx`,
`frontend/src/components/layout/EntryLayout.tsx`.

Evidence (2 Dec 2026): `npm test` — 28 test files, 271 tests pass (including 9 new unit tests in
`RouteErrorBoundary.test.ts` for chunk-error detection, offline/online/unexpected classification, and
`BoundaryCore.getDerivedStateFromError`); `npm run build` (`tsc -b && tsc -p tsconfig.sw.json && vite build`) clean (53
precached entries, 977.39 KiB). **Not checked:** browser simulation of a failed chunk import.

## 5z.20 Verification page bilingual labels and accessibility (R05) (3 December 2026)

Replaced remaining hardcoded English strings, locale-unaware dates, and placeholder-only inputs in
`pages/VerificationPage.tsx` (R05 / F03):

- Added bilingual label mappings and `labelOf` helper in `utils/verificationLabels.ts` for document types
  (`DOC_TYPE_LABEL`), genders (`GENDER_LABEL`), occupations (`OCCUPATION_LABEL`), and evidence upload kinds
  (`EVIDENCE_LABEL`).
- Paired every input and `<select>` across the personal, phone, document, student, and emergency-contact steps with an
  explicit `<label htmlFor=...>` (`LabeledField`), added `min-h-11` (44 px touch targets) to fields, step pills, file
  pickers and review edit buttons, added `focus-within:ring-2` and screen-reader upload status to `FilePicker`, added
  `aria-current="step"` on the active step button, `role="alert"` on camera errors, and `aria-label` on review Edit
  buttons.
- Translated `CameraCapture` prompts/errors, step buttons, student/document/emergency placeholders and success notices,
  institution names (`pick(language, name_bn, name_en)`), review summary enum values, and timestamps/dates
  (`formatDateTime`, `formatCalendarDate`) for both Bangla and English.

Files: `frontend/src/utils/verificationLabels.ts` (new), `frontend/src/utils/verificationLabels.test.ts` (new),
`frontend/src/pages/VerificationPage.tsx`.

Evidence (3 Dec 2026): `npm test` — 29 test files, 273 tests pass (including 2 new tests in
`verificationLabels.test.ts`); `npm run build` (`tsc -b && tsc -p tsconfig.sw.json && vite build`) clean (53 precached
entries, 983.04 KiB). **Not checked:** live browser click-through of the 7-step verification form.

## 5z.21 Self-hosted fonts and Content Security Policy (F03 / R12 / PF 16.3) (5 December 2026)

Removed Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) and all inline `<script>` / `<style>` blocks from
`index.html`, and shipped a strict Content Security Policy in `frontend/vercel.json`:

- **Self-hosted OFL-1.1 WOFF2 fonts (`public/fonts/`):** `hind-siliguri-bengali-400.woff2` (71,076 bytes / 69.4 KiB),
  `hind-siliguri-bengali-700.woff2` (72,956 bytes / 71.2 KiB), `inter-latin-variable.woff2` (48,256 bytes / 47.1 KiB),
  plus `OFL.txt`, declared with `font-display: swap` in `src/global.css`. Hind Siliguri's full Bengali OpenType shaping
  tables sit above the nominal 40 KiB target, so fonts load non-blocking with `swap` and are excluded from the Workbox
  precache (`vite.config.ts`) to keep the app-shell precache under 1 MiB (`983.61 KiB`).
- **Externalized boot assets:** moved the pre-paint theme/language script and `#boot-curtain` styles from `index.html`
  into `public/boot.js` and `public/boot.css` (precached with the app shell) so `script-src` and `style-src-elem` need
  no `'unsafe-inline'`.
- **Service worker (`src/sw.ts`):** replaced the Google Fonts routes with a same-origin `CacheFirst` route on `/fonts/`
  (1-year TTL), added `/^\/fonts\//` to the navigation denylist, and purges legacy `abj-fonts-css-*` caches on
  activation.
- **CSP & font cache headers (`vercel.json`):** added immutable caching for `/fonts/(.*)` and a
  `Content-Security-Policy` on `/(.*)` (`default-src 'none'`, `script-src 'self' https://challenges.cloudflare.com`,
  `style-src 'self' 'unsafe-inline'`, `style-src-elem 'self'`, `style-src-attr 'unsafe-inline'`, `font-src 'self'`,
  `img-src 'self' data: blob: https://tile.openstreetmap.org https://*.supabase.co`,
  `media-src 'self' blob: https://*.supabase.co`,
  `connect-src 'self' https://abhijatri-backend.up.railway.app https://challenges.cloudflare.com https://tile.openstreetmap.org https://*.supabase.co`,
  `frame-src https://challenges.cloudflare.com`, `worker-src 'self'`, `manifest-src 'self'`, `frame-ancestors 'none'`,
  `base-uri 'none'`, `object-src 'none'`, `form-action 'self'`).

Files: `frontend/public/fonts/*` (new), `frontend/public/boot.js` (new), `frontend/public/boot.css` (new),
`frontend/index.html`, `frontend/src/global.css`, `frontend/vite.config.ts`, `frontend/src/sw.ts`,
`frontend/vercel.json`, `frontend/src/security/cspAndFonts.test.ts` (new).

Evidence (5 Dec 2026): `npm test` — 30 test files, 277 tests pass (including 4 new tests in `cspAndFonts.test.ts`
verifying WOFF2 headers, zero Google Fonts / inline blocks in `index.html`, `/fonts/` caching in `sw.ts`, and CSP
directives in `vercel.json`); `npm run build` (`tsc -b && tsc -p tsconfig.sw.json && vite build`) clean (55 precached
entries, 983.61 KiB).

## 5z.22 Pack freshness on server recovery (F3 closed) (5 December 2026)

Closed `Handoff-Backend.md` F3 so offline packs also re-check freshness when the API server recovers after an outage
while the browser stayed online (`navigator.onLine === true`):

- Added `offline/serverReachability.ts` (`getServerReachability`, `reportServerUnreachable`, `reportServerReachable`,
  `onServerRecovered`) to track whether live API calls are failing or succeeding.
- Wired `api/client.ts` (`apiRequest`), `api/health.ts` (`checkBackendHealth` for the default API only), and
  `offline/packManager.ts` (`checkFreshness`) so network errors, timeouts, `502`/`503`/`504` responses, and
  `X-Abhijatri-Saved-Copy` service-worker cache fallbacks mark the server `unreachable`, while a live `200` (or `ok`
  health probe) marks it `reachable` and emits recovery once on the `unreachable -> reachable` transition.
- Updated `useReconnectPackCheck()` in `hooks/useOfflinePacks.ts` to trigger the debounced `checkFreshness()` not only
  on mount and `offline -> online`, but also on `onServerRecovered` (when not already checking) and when returning to an
  idle tab (`visibilitychange` to `visible`) while the server was last recorded `unreachable`.

Files: `frontend/src/offline/serverReachability.ts` (new), `frontend/src/offline/serverReachability.test.ts` (new),
`frontend/src/api/client.ts`, `frontend/src/api/health.ts`, `frontend/src/offline/packManager.ts`,
`frontend/src/hooks/useOfflinePacks.ts`.

Evidence (5 Dec 2026): `npm test` — 31 test files, 281 tests pass (including 4 new tests in `serverReachability.test.ts`
covering state transitions, recovery listener unsubscription, `NETWORK_ERROR`/`503` → `200` recovery, and ensuring
`X-Abhijatri-Saved-Copy` responses never trigger recovery); `npm run build`
(`tsc -b && tsc -p tsconfig.sw.json && vite build`) clean (55 precached entries, 984.33 KiB).

## 5z.23 Photo and video upload on the review edit screen (R09) (5 December 2026)

Added member photo and video upload to the edit screen (`pages/ReviewEditPage.tsx`) for editable (`PENDING` and
`CHANGES_REQUESTED`) reviews:

- Added `LIVE_MEDIA_STATES` and `countExistingMedia()` in `utils/reviewPhotos.ts` (ignoring `removed` and `rejected`
  items, matching backend `LIVE_STATES`), and `existingCounts` support in `components/reviews/ReviewPhotos.tsx` so newly
  chosen files cannot exceed the per-review limits (`5` photos, `1` video).
- `ReviewEditPage` shows any already-attached media with their states and lets the signed-in member attach and upload
  new photos or a video sequentially through `uploadReviewMedia`, removing succeeded items from the pending picker (and
  revoking object URLs) while preserving any unsaved text/rating edits in `ReviewEditForm` (refreshing only `media`
  instead of resetting `detail`).

Files: `frontend/src/utils/reviewPhotos.ts`, `frontend/src/utils/reviewPhotos.test.ts`,
`frontend/src/components/reviews/ReviewPhotos.tsx`, `frontend/src/pages/ReviewEditPage.tsx`.

Evidence (5 Dec 2026): `npm test` — 31 test files, 282 tests pass (including 1 new test in `reviewPhotos.test.ts` for
`countExistingMedia`); `npm run build` (`tsc -b && tsc -p tsconfig.sw.json && vite build`) clean (55 precached entries,
988.50 KiB). **Not checked:** live browser media upload from the edit screen.

## 5z.24 Bilingual Privacy, Terms, and Notice-and-Takedown pages (F03 / Security 3.4 & 10.2) (5 December 2026)

Added versioned (`LEGAL_VERSION = '2026-12-05'`), equal-prominence Bangla and English legal pages inside `AppLayout`,
matching `Docs/Security.md` 3.4 and 10.2 and `Docs/UI-Architecture.md` 2.1:

- Shared frame `components/common/LegalDocument.tsx` with top navigation between `/privacy`, `/terms`, and `/takedown`,
  version/effective-date line formatted in the active language, and structured bilingual sections.
- Expanded `pages/PrivacyPage.tsx` (what is collected, cookies/Turnstile/IndexedDB/Redis, retention windows, user
  controls).
- Added `pages/TermsPage.tsx` (`/terms`: advisory/guide disclaimers, moderation and separated ratings, offline pack
  inclusion, 18+ Verified Member/Tour rules, media ownership & licence attribution) and `pages/TakedownPage.tsx`
  (`/takedown`: reporting, withdrawal links to `/reviews/receipt`, `/account/reviews`, `/account/appeals`, human
  moderation & 30-day appeals, and the embedded `RemovalRequestForm` for lost guest receipts).
- Updated `App.tsx` (lazy routes `/terms`, `/takedown`) and `components/layout/Sidebar.tsx` (compact bilingual `<nav>`
  linking Privacy, Terms, and Takedown above the copyright line).

Files: `frontend/src/components/common/LegalDocument.tsx` (new), `frontend/src/components/common/LegalDocument.test.ts`
(new), `frontend/src/pages/PrivacyPage.tsx`, `frontend/src/pages/TermsPage.tsx` (new),
`frontend/src/pages/TakedownPage.tsx` (new), `frontend/src/App.tsx`, `frontend/src/components/layout/Sidebar.tsx`.

Evidence (5 Dec 2026): `npm test` — 32 test files, 284 tests pass (including 2 new tests in `LegalDocument.test.ts`);
`npm run build` (`tsc -b && tsc -p tsconfig.sw.json && vite build`) clean (59 precached entries, 1011.94 KiB).

## 5z.25 Reviews page eyebrow typography in Bangla (F03 / U16) (5 December 2026)

Fixed the remaining bilingual Bangla heading/eyebrow using `uppercase tracking-wider` (`Docs/UI-Architecture.md` section
5 / U16):

- Scoped `uppercase tracking-wider` on `ReviewsPage` (`PageHeader`) to `language === 'en'` so Bangla eyebrows never
  receive uppercase or wide letter-spacing.
- Added a defensive `:lang(bn).uppercase { text-transform: none !important; }` rule beside the existing
  `:lang(bn)[class*='tracking-']` rule in `frontend/src/global.css`. Dev-only English diagnostic headings in
  `HealthCheckPage.tsx` retain `font-en`.
- Added regression checks in `frontend/src/utils/banglaTypography.test.ts`.

Files: `frontend/src/pages/ReviewsPage.tsx`, `frontend/src/global.css`, `frontend/src/utils/banglaTypography.test.ts`
(new).

Evidence (5 Dec 2026): `npm test` — 33 test files, 286 tests pass (including 2 new tests in `banglaTypography.test.ts`);
`npm run build` (`tsc -b && tsc -p tsconfig.sw.json && vite build`) clean (59 precached entries, 1012.02 KiB).

## 5z.26 Cost planner screens (E08) (6 December 2026)

Gantt E08 (owner Abdullah): "Build traveller-context input and itemized result screens". Acceptance: "Shows assumptions,
sources, dates and confidence"; "Works in Bangla and English". Built on the E07 API (`Docs/api/API.md` 5.24) merged from
`main` on 6 Dec 2026.

- **Input** (`/planner`, `?destination=<id>` preselects): destination (only those with a price list,
  `GET /planner/destinations`), start date (today to 730 days ahead, Asia/Dhaka), travellers (1 to 30), days (1 to 14),
  nights (empty = days - 1), comfort tier, one radio list per choice group from `GET /planner/destinations/{id}/options`
  with "Not needed" (a missing choice means not needed), optional activities, meals a day (0 to 3), vehicle days (only
  with local transport; empty = every day), and traveller types (optional, for the record only, must add up to the
  party; Cost-Planner.md D2). Each option shows its price for the chosen tier, or "No price for this tier" (no fallback,
  D8). Peak and holiday dates inside the trip are listed above the tier.
- **Checks**: the section 3 limits are checked on the device first; the server's 422 field errors land on the same
  fields (`choices.<group>` on that group, the form-wide `body` error on traveller types). Focus moves to the first
  field with a problem. 429 says how long to wait (`Retry-After`); `PLANNER_NO_CATALOGUE` asks for another destination
  and reloads the list.
- **Calculation** only on "Calculate cost" (the estimate endpoint allows 30 a minute per network). A result kept after
  the inputs change is dimmed and marked "calculate again"; changing them back clears the mark.
- **Result** (`EstimateResult.tsx`): expected total and per person with their likely ranges; shared and individual
  costs; confidence label, percentage and text; a "check before you rely on this" card for warnings (stale, validity
  before the trip, incomplete, low confidence; each names its item) and items with no price; one row per line with
  category, unit, quantity × periods, shared or per traveller, expected and range, source type, publisher, checked date,
  valid-until, confidence and the source link; assumptions; the disclaimer; rules version, price-list version and
  calculation date. A demo-price banner shows when `is_demo`.
- **Language**: every API text is shown with `pick`, tagged with `lang` when it falls back, and Bangla text gets Bangla
  numerals (some server texts carry Latin digits, e.g. "দিনে 3 বেলা"). The sidebar's "Soon" tag is removed from Cost
  Planner (Saved Trips kept it until E09, 5z.27).

Files: `frontend/src/pages/PlannerPage.tsx` (replaces the placeholder), `components/planner/EstimateResult.tsx`,
`api/planner.ts`, `types/planner.ts`, `utils/planner.ts` (new), `utils/planner.test.ts` (new),
`components/layout/Sidebar.tsx`.

Evidence (6 Dec 2026): `npx vitest run` 36 files, 308 tests pass (14 new); `npm run build` clean (60 precached entries,
1027.58 KiB). Headless Chrome against the `main` API with the demo catalogue on a local PostgreSQL: empty submit shows
destination and date errors and focuses the destination; Cox's Bazar, 14 Jan 2027, 3 days, 4 travellers, standard, bus,
hotel, CNG, parasailing gives ৳51,700 total and ৳12,930 per person with 7 lines in 108 ms, focus on the result heading;
changing travellers marks the result outdated, changing back clears it; nights 9 for 3 days is refused on the field;
Bangla run lists Victory Day and the winter peak inside the trip and shows ৳১০,১৬০ with Bangla digits in the
assumptions; 390 px no horizontal overflow; no console errors.

Reported to the backend owner, not changed here: production has no planner routes yet (redeploy with migration 0025);
the CORS list lacks `If-Match`, so a cross-origin dev client cannot send the trip-brief and tour `PATCH` (production is
same-origin through Vercel); the traveller-types error arrives as field `body`; the vehicle-days assumption is listed
when no vehicle was chosen; some Bangla texts use Latin digits.

## 5z.27 Saved trip briefs (E09) (6 December 2026)

Gantt E09 (frontend part, owner Abdullah): save an estimate as a trip brief with notes and useful contacts, and open it
offline. Built on the E09 API (`Docs/api/API.md` 5.24, `/trip-briefs`). Design choices confirmed by Abdullah: device
copies are deleted on sign-out; contacts are kept offline with the brief; every brief saved or opened is kept on the
device.

- **Save** (`SaveBriefPanel.tsx`, under the planner result): guests see a sign-in prompt. Members give a title (default
  "Destination · date", 1 to 120 characters) and optional notes; the server calculates the estimate again and stores it.
  One Idempotency-Key per estimate, so a retried save returns the same brief. Save is off while the result is outdated.
  `TRIP_BRIEF_LIMIT` (50) and 422 (for example a date now in the past) get their own messages. A saved brief is kept on
  the device and linked.
- **List** (`/trips`): the member's briefs from the server (all pages), newest first, with "On this device", "Prices
  changed" (`catalogue_changed`) and "Demo prices" tags. Device copies no longer on the server are removed. When the
  server cannot be reached, the device copies are shown with a notice. A deleted brief's title is announced after the
  delete.
- **Brief** (`/trips/:briefId`): the device copy shows first, then the server copy replaces it; a 404 removes the copy
  ("not found, or not your account"). Shows notes, contacts with `tel:` links and the full estimate (`EstimateResult`).
  Edit (title, notes, up to 5 contacts with name, phone, note; errors per row, focus on the first) sends `PATCH` with
  `If-Match`; `EDIT_CONFLICT` asks to reload. Recalculate reports the old and new totals, or that prices have not
  changed. Copy opens the new brief. Delete asks first (dialog), then removes the device copy too. Actions are off while
  offline or while only the device copy is shown.
- **On the device**: IndexedDB version 3 adds the `trip_briefs` store (`id`, `user_id`, `brief`, `stored_at`; index
  `by_user`) and the `trip_briefs_owner` meta entry. Sign-out deletes every copy; signing in as another member removes
  the previous member's copies. When the app starts offline (sign-in unknown), the last owner's copies are shown
  (`useBriefOwner`).
- The sidebar's "Soon" tag is removed from Saved Trips.

Files: `frontend/src/pages/SavedTripsPage.tsx` (replaces the placeholder; adds `TripBriefPage`),
`components/planner/SaveBriefPanel.tsx`, `components/planner/BriefEditor.tsx`, `api/tripBriefs.ts`,
`utils/tripBriefs.ts`, `hooks/useBriefOwner.ts`, `offline/briefStore.ts` (new), `offline/db.ts`,
`context/SessionContext.tsx`, `pages/PlannerPage.tsx`, `types/planner.ts`, `utils/planner.ts`, `App.tsx`,
`components/layout/Sidebar.tsx`; tests `utils/tripBriefs.test.ts`, `offline/briefStore.test.ts` (new),
`offline/db.test.ts`.

Evidence (6 Dec 2026): `npx vitest run` 38 files, 323 tests pass; `npm run build` clean (63 precached entries, 1059.11
KiB). Headless Chrome against the `main` API (test sign-in, demo catalogue, local PostgreSQL): a guest sees the sign-in
prompt; a member saves a brief (kept on the device) and sees it on `/trips` tagged "On this device"; an empty contact
name shows its error and takes focus; edit with `If-Match` saves notes and a contact with a `tel:` link; recalculate
reports "The price list has not changed"; copy opens the new brief (2 on the device); offline, the list (2) and the
brief with contacts open from the device with actions off; delete asks, removes it (1 on the device) and announces it on
`/trips`; sign-out leaves no copies; another member sees no briefs and gets "not found" for the first member's brief.

Local development note: the API's CORS list lacks `If-Match`, so edit and delete fail cross-origin (`localhost:5173` to
`localhost:8000`); production is same-origin through Vercel. Reported to the backend owner with the 5z.26 items.

## 5z.28 Planner integration (E13) (6 December 2026)

Gantt E13 (owner Abdullah): "Integrate estimator, saved brief, review and offline flows". Acceptance: "One continuous
user journey passes"; "No regression in M1". Gate 3 (`Features/Execution.md` 4): destination, review, rating, estimate
and saved-brief flows work together. Choices confirmed by Abdullah: export is the browser's print dialog (print or Save
as PDF); editing, copying and deleting a brief stay online-only; a brief offers its destination's offline pack.

- **Destination to planner**: the destination page shows a "Trip cost" card with "Plan the cost"
  (`/planner?destination=<id>`), only when the destination has a price list (`GET /planner/destinations`) and the device
  is online (`PlanCostCard.tsx`).
- **Planner and brief to the trip** (`TripLinks.tsx`): under an estimate and on a saved brief, links to the
  destination's guide, advisories, contacts and reviews, and "Write a review after your trip"
  (`/reviews/write?destination=<id>`, destination preselected). On a brief it also shows the destination's offline pack
  (`PackDownloadButton`: size, save, saved state, update), so the guide is readable on the trip without internet next to
  the brief.
- **Export**: "Export (print or PDF)" on the brief opens the print dialog. It works offline from the device copy. In
  print the navigation, banners, buttons and links are hidden (`print:hidden` in `AppLayout` and the page), a footer
  gives the export date and "prices can change", and the page prints light even in dark mode (the `dark` class is
  removed between `beforeprint` and `afterprint`).
- **Known limitation**: editing, recalculating, copying and deleting a brief need a connection (the brief is stored on
  the server, API.md 5.24.3); the page says so. `Features/Execution.md` asks for copy and delete offline as well; not
  built by decision.

Files: `frontend/src/components/planner/PlanCostCard.tsx`, `components/planner/TripLinks.tsx` (new),
`pages/DestinationDetailPage.tsx`, `pages/PlannerPage.tsx`, `pages/SavedTripsPage.tsx`,
`components/layout/AppLayout.tsx`.

Evidence (6 Dec 2026): `npx vitest run` 38 files, 323 tests pass; `npm run build` clean (67 precached entries, 1068.55
KiB). One continuous journey in headless Chrome against the `main` API (test sign-in, demo catalogue, local PostgreSQL):
as a guest, destinations list (5) → Cox's Bazar page shows "Trip cost" → "Plan the cost" opens the planner with Cox's
Bazar chosen → the estimate shows the guide and review links and "sign in to save"; signed in, the same path → save →
the brief shows its trip links and "Save for offline use (14 KB)" → the pack is stored → Export opens the print dialog;
print media hides navigation, buttons and links and shows the footer; dark mode is off during print and restored after →
offline, the brief opens from the device with Export on and Copy off, the pack shows as saved, and the destination page
opens from the pack without the cost card → online, "Write a review after your trip" opens the form with Cox's Bazar
chosen. M1 pages (overview, destinations, offline packs, my reviews, trip briefs) load; no horizontal overflow at 390
px; Bangla labels shown; the only console message is the existing `fetchPriority` warning on the entry layout image.

## 5z.29 Review transparency and rating explanation (H02) (20 December 2026)

Gantt H02 (owner Abdullah): "Improve review transparency, filtering and rating explanation". Acceptance: "Counts, context and moderation state are clear"; risk note: "No sponsorship effect on rating". Scope decided by Abdullah: **frontend only** (no new feed fields), and filters stay on the device.

- **How these ratings work** (`components/destination/RatingExplainer.tsx`, in the destination ratings card): what the Community Rating counts and leaves out (from `backend/app/eligibility.py`), the Bayesian formula in words with the prior 5 × 3.5, the five-review threshold and Seeded Destination Selection, this destination's own numbers ("Here: 6 reviews averaging 4.50, so the rating shown is 4.0"), Guest Feedback as a plain average kept separate, and moderation and fairness (every review read before publication; removed reviews leave the ratings at once; no one can pay to change a rating or an order).
- **Review feed**: the intro says a moderator reads every review and which reviews feed which rating; each card is labelled "Member review" or "Guest review · not in the Community Rating", and the date reads "Published …".
- **Destination list**: the "Best rated first" note adds that no one can pay to move up.
- **Author's own review** (`ReviewDetailPage`): one line saying what the current state means (`STATUS_HELP`), and whether the review counts in a rating and why not, from the `rating_eligibility` the API already returned (`eligibilityText`: eligible, guest, not a Verified Member, duplicate month, conflict of interest, open report, not published, invalid). The guest receipt status shows the same state line, and for a published guest review that it can count only in Guest Feedback.

**Not done, by the scope decision:** a public Verified Member badge on reviews (Review.md 1.1, 2.1), visit month, traveller type and comfort tier on public reviews, and filters by them. The public feed (`GET /destinations/{id}/reviews`, API.md 5.8) does not send these; it needs the backend fields first. Live data shows the gap: Cox's Bazar lists four member reviews, of which one counts.

Files: `frontend/src/components/destination/RatingExplainer.tsx` (new), `components/destination/RatingSummary.tsx` (exports the prior), `components/reviews/reviewLabels.ts` (`STATUS_HELP`, `eligibilityText`), `components/reviews/ReviewFeedSection.tsx`, `components/reviews/ReceiptStatusPanel.tsx`, `pages/ReviewDetailPage.tsx`, `pages/DestinationDetailPage.tsx`, `pages/DestinationsPage.tsx`; test `components/reviews/reviewLabels.test.ts` (new: every `ReviewStatus` and `RatingEligibility` member in `backend/app/models.py` has its own text; the prior and score).

Evidence (20 Dec 2026): `npm test` 42 files, 394 tests pass (3 new); `tsc -b` clean. Headless Chrome on the dev server reading the live API (public reads only): Cox's Bazar shows the explainer with "Here: 1 counted review of the 5 needed" and "Here: 1 review averaging 3.0", the feed intro, and the card labels (four member reviews, one guest review "not in the Community Rating"); Bangla shows Bangla numerals; no horizontal overflow at 390 px; no console errors. The author view (status and eligibility lines) is covered by the unit test, not by a browser run.

## 5z.30 Offline reliability: packs from an older app version (H03) (20 December 2026)

Gantt H03 (owner Abdullah, with Muhtasim and Irfan): "Harden cache versioning, invalidation and storage recovery".
Acceptance: "Old packs refresh safely; refusal/eviction handled"; note: "Test on real Android". Scope chosen by Abdullah:
the old-format pack fix, plus a written phone checklist. Not built, by that choice: a time limit on a database open
that another tab blocks, re-saving pack photos after a cache-version change, and the persistence warning at save time.

- **Before:** a stored pack was read as it was. When the pack format (`schema_version`) changes, a pack saved by the
  older app stays on phones, and the new readers would get a shape they do not expect.
- **Now:** one check (`offline/packFormat.ts`, `isReadablePack`) decides whether this app can read a pack: its format
  version and every field the readers use. Downloads pass it before storing (as before, now the same check), and
  every read passes it: `readPack` and `listPacks` return only readable packs, so destination pages, the review feed
  and offline lists fall back to the network or saved pages instead of showing the old copy.
- **Needs an update:** the rest are listed by `listStoredPacks` (`splitPacks`) and shown on `/offline-packs` and in the
  destination's save box as "Needs an update", with the old saved date and size, Update when online, and Delete (with
  the same confirmation). The reconnect check asks the server about them too: still published → downloaded again
  whatever the versions (`planFreshness`, `why: 'format'`); withdrawn or not found → removed with a notice naming it;
  a failed check or download → kept. Nothing is deleted on a failed check (guideline 2, rule 10).
- **Phone tests:** `Docs/Frontend/Offline-Frontend-Guideline.md` 9.8 (H1 to H6, with a console snippet that turns a stored
  pack into an old-format one); not yet run.

Files: `frontend/src/offline/packFormat.ts` (new), `offline/packs.ts`, `offline/packStore.ts`, `offline/freshness.ts`,
`offline/packManager.ts`, `pages/OfflinePacksPage.tsx` (`OutdatedRow`, shared `DeletePackButton`),
`components/offline/PackDownloadButton.tsx`; tests `offline/packFormat.test.ts` (new), `offline/freshness.test.ts`.

Evidence (20 Dec 2026): `npm test` 45 files, 442 tests pass (8 new); `tsc -b` clean; build passes. Chrome on the dev
server with the API mocked and an old-format pack written into IndexedDB: online, `/offline-packs` showed "হালনাগাদ
দরকার" with the name, saved date and size in Bangla digits, Update and Delete; offline, the Update button went and the
text said it updates when back online; Delete asked for confirmation; on reconnect the pack was downloaded again
(stored format 1, new content) and the row showed "প্রস্তুত". The destination page with an old-format pack was not
opened in the browser; `readPack` returning nothing for it is covered by a test.

## 6. Defects found, reported to their owners, not fixed here

| #    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Owner                                                                                         | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1   | `counted_rating` is returned as the rating value for Guest reviews.                                                                                                                                                                                                                                                                                                                                                                                            | Backend (Muhtasim)                                                                            | API.md 5.10 says it is `null` for Guest reviews. The aggregates are correct (only Guest Feedback moves); the service keeps the value to subtract it later. Either the contract text or the response needs to change. **Closed 6 Nov 2026: the contract was corrected (API.md 5.10); see `Handoff-Backend.md`.**                                                                                                                                                                                                                                                                                                                                                                                                                   |
| B2   | `tests/test_config.py::test_unset_environment_fails_closed` fails unless `DATABASE_URL` is set in the shell.                                                                                                                                                                                                                                                                                                                                                   | Backend (Muhtasim)                                                                            | The test does not clear `DATABASE_URL`, and production now requires an explicit one. CI passes only because CI sets the variable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| B4   | The Railway deployment (`https://abhijatri-backend.up.railway.app`) runs backend code from before the `backend-dev` merge.                                                                                                                                                                                                                                                                                                                                     | Railway owner (Muhtasim or Shahriar)                                                          | Checked 19 Oct 2026: `/health` and `/health/ready` return `200` and CORS allows `http://localhost:5173`, but `GET /destinations` is `404`, `POST /review-receipts/exchange` (removed) still exists, `POST /review-receipts/status` is `404`, errors use the old `{"detail": ...}` shape, and `GET /destinations/{id}/reviews` returns `500` for every valid id. Redeploy from current code. If it shares the Supabase database migrated to `0005` on 19 Oct, its old receipt routes will also fail (`0004` renamed `review_receipts.token_hash` to `digest`). The current frontend cannot use this deployment until then.                                                                                                         |
| B3   | The local `backend/.env` lists `https://abhijatri-backend.up.railway.app/` as an allowed CORS origin.                                                                                                                                                                                                                                                                                                                                                          | Whoever owns that `.env`                                                                      | That is the API's own address, not a browser origin. The architecture also names Render, not Railway; the deployment target needs one answer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| B5   | **Withdrawn 7 Nov 2026: not a defect.** The check used `curl -I`, a HEAD request; the API answers HEAD with `405` and `no-store`, and the status line was filtered out. With GET, the live API (through Vercel and on Railway) sends `Cache-Control: public, max-age=60` on `/destinations`, `/destinations/{id}`, `/destinations/{id}/reviews` and `/destinations/{id}/pack/manifest`. Check headers with `curl -s -D - -o /dev/null <url>`, never `curl -I`. | Railway owner (Muhtasim or Shahriar)                                                          | See the note.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| DEP1 | **Closed 7 Nov 2026.** `abd` reached `main` through PR #38 and Vercel deployed it: `/sw.js` is served as `application/javascript` and `/manifest.webmanifest` as `application/manifest+json`.                                                                                                                                                                                                                                                                  | Abdullah (pull request `abd` to `main`); whoever reviews and merges (Shahriar deploys Vercel) | See the note.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| B6   | **Open (6 Nov 2026).** The shared Supabase database refuses connections: `FATAL: (EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15`. The local backend then answers 503 to everything.                                                                                                                                                                                                                          | Backend (Muhtasim); whoever manages the Supabase project                                      | `DATABASE_URL` uses the session-mode pooler (`aws-0-ap-southeast-1.pooler.supabase.com:5432`), capped at 15 clients for everyone together. Each backend process may hold `DB_POOL_SIZE` 5 + `DB_MAX_OVERFLOW` 2 = 7 (`app/config.py`), so Railway plus two local backends already exceed the cap. **Options:** (a) local `.env`: `DB_POOL_SIZE=2`, `DB_MAX_OVERFLOW=0`; (b) use the transaction-mode pooler (port 6543), which needs psycopg prepared statements off (`prepare_threshold=None` in the engine's `connect_args`) and a test pass; (c) give local development its own database (the test database on `127.0.0.1:54322` already exists). **Done when** two local backends and Railway run together without the error. |

## 7. Verification evidence (19 October 2026)

All runs were local against an embedded PostgreSQL 16 server (the project targets 17; the embedded build was used
because Docker is not installed on this machine).

**Shared Supabase database, 19 October 2026** (the project in the local `backend/.env`, `APP_ENV=development`): it was
at `0002_enable_rls` with no destinations or reviews. With the team's approval, `alembic upgrade head` applied `0003` to
`0005`, then `seed_destinations.py` loaded 5 destinations, 21 guide items, 6 advisories, 18 contacts and 5 rating rows.
`GET /destinations` and the Sajek profile returned `200` from that database. This was run from a developer machine, not
the protected migration workflow (PF 22); staging and production must still migrate only through that workflow.

| Check                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `alembic upgrade head` on an empty database                                     | 0001 to 0005 applied                                                                                                                                                                                                                                                                                                                                                                                            |
| `seed_destination.py`, then `seed_destinations.py` twice                        | Five destinations; the second run reused every id (idempotent)                                                                                                                                                                                                                                                                                                                                                  |
| Backend unit tests (`-m "not integration"`, with `DATABASE_URL` set as in CI)   | 180 passed                                                                                                                                                                                                                                                                                                                                                                                                      |
| Backend integration tests (`-m integration`)                                    | 54 passed                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ruff check .`                                                                  | clean                                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm run build` (strict `tsc` and Vite)                                         | clean; initial JS 84 KB gzip (budget 200 KB), CSS 6.3 KB gzip                                                                                                                                                                                                                                                                                                                                                   |
| API lifecycle by script                                                         | submit `201`, same-draft retry `200` with `duplicate_recovered: true`, unknown field `422 UNKNOWN_FIELD`, status `200`, staff publish `200`, public feed shows the review, Guest Feedback `5.0 (1)`, Community Rating unchanged                                                                                                                                                                                 |
| Browser run (Microsoft Edge through Playwright, against Vite and the local API) | Overview, list and Sajek detail rendered in Bangla and English; "Write a review" preselected Sajek; empty-form validation shown; review submitted through the UI; receipt matched `abr1_` plus 43 characters; status "Waiting for moderation"; withdrawal reached "Withdrawn"; unknown destination showed "Destination not found"; no horizontal overflow at 390 px; only console error was that deliberate 404 |

## 8. Not implemented

Checked against the code on 22 December 2026 (#179): the Turnstile widget, offline drafts, the installable app with its
service worker and destination packs, the member review path with sign-in, registration and verification, review
filters, appeals, reports and the staff build are implemented and were taken off this list. Sending `category_ratings`, photo upload through media intents and the public Vercel deployment were taken off
later the same day: the review form sends both and the app is live on Vercel.

| Item                                                                                                                                                                                 | Task                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Guest scope secret with IndexedDB as the reader. `localStorage` stays the reader for M1; IndexedDB holds a write-through copy (section 5m, Decisions 2026-11-08).                    | Post-M1                                                         |
| Review edit-pending in the member app (filters, appeals and reports are built)                                                                                                       | R09, R07, R11                                                   |
| Self-hosted fonts (CSP `style-src 'self'`, 40 KiB Bangla font budget)                                                                                                                | F03 or R12                                                      |
| Frontend lint in CI (unit tests now run through `npm test`)                                                                                                                          | PF 27 item 2                                                    |

## R07/R09 review author controls, list and filters (30 October 2026)

Guide: `Docs/Review-Edit-Appeal-UIUX.md`. Test cases: `Docs/Review-Frontend-Manual-Test-Cases.docx`. API:
`Docs/api/API.md` 5.3 to 5.6, 5.5a.

**Built and tested**

- **My reviews** (`/account/reviews`): the member's own reviews, newest first, status and destination filters kept in
  the URL, "Show more reviews" with an announcement, loading, empty, error-with-Retry and offline states. A new filter
  restarts from page 1; an `INVALID_CURSOR` restarts the list.
- **Review detail** (`/account/reviews/:id`): content, version history, media states, the moderator's reason, appeal
  state, Edit and Withdraw with confirmation. An unknown or foreign id shows "not found".
- **Edit** (`/account/reviews/:id/edit` and the receipt panel): one form, two modes. Members edit the loaded review and
  only changed fields are sent; guests start with an empty form and only touched fields are sent, with the receipt in
  the body and no cookie. Handles version conflict (keeps the typed text, Reload), locked state, visit-month collision
  and field errors. Edit is offered only while PENDING or CHANGES_REQUESTED.
- **Guest appeal**: in the receipt status panel for a rejection before its deadline, 20 to 2000 characters with a live
  counter, the appeal state shown afterwards.
- **Public list filters** on the destination page: rating, author type, photos or video, sort. They apply to the reviews
  already loaded and the page says so.
- **Staff**: "Ask for changes" decision with four reasons and a note that the author can read the reason. The queue now
  refreshes every 5 s and the inbox every 10 s while visible, and on focus (it was 30 s), so a moderator sees a new
  review within seconds.
- Fixes found by testing: the top bar overflowed at 360 px; the create form said category ratings were unsupported (now
  sent by default); the CI secret check lists the new Word documents.

**Evidence (30 October 2026)**: 95 public-app, 28 staff-app and 19 ops-app unit tests pass; all three apps build; `tsc`
clean; the public build has no staff or ops code. A real-Chrome run on the local stack passed 59 of 59 checks
(`Docs/diagrams/e2e/review-author.e2e.mjs`, results in `last-results.json`).

**Still open**

- A person has not yet run the 92 manual cases on real devices, with a screen reader, or on Safari and Firefox.
- The online run was done as the signed-in superadmin (14 checks pass); the supplied member password was refused, and
  publishing, the guest appeal and a member request-changes round trip were not run online (they pass locally).
- ~~Photo and video upload from the edit screen is not built (upload remains on the create form).~~ **Built on `abd` (5
  Dec 2026, section 5z.23).**
- Public list filters are client-side; a server-side filter needs an API change.
- In development over HTTP/1.1, six open tabs can stall requests because each holds a notification stream (not an issue
  behind the HTTP/2 production proxy).

## Three-role Chrome run: fixes (8 November 2026)

Full record: [Testing-and-Implementation-Irfan.md](../Testing/Testing-and-Implementation-Irfan.md).

- Verification page: review-status screen while a case is pending (auto-refresh), data summary with Edit links on the
  review step.
- Tours: Safety tab rewritten (errors shown, saved details prefilled, inline SOS confirmation); suspended banner;
  workspace refresh every 15 s; chat refusals shown as "Not sent".
- Staff app: inline evidence viewer; report panel for tour, chat and SOS tasks (`TourReportForms.tsx`); Tour Operations
  uses an inline reason panel instead of `prompt()`.
- Staff 46 tests and member 192 tests pass; both builds clean.

## Community and account deletion screens (20 December 2026)

Built from `Docs/Frontend/Community-Frontend.md` (CF); its section 0 lists where the build differs. Backend: `Docs/api/API.md`
5.26 and 5.27.

**Member app (`frontend/`)**

| Part | Where |
| --- | --- |
| Client for every member route, types as the server sends them | `src/api/community.ts` |
| List, create private community, invitations and join requests, share-link join, blocked people, community feed, my posts | `src/features/community/CommunityPages.tsx` |
| Post page with replies, accepted answer, reply form | `CommunityPost.tsx` |
| Composer for questions, tips and field reports (subject, Dhaka-date window), photos (CD-1), edit while pending | `CommunityComposer.tsx` |
| Moderation queue (the server's decisions and flags, reason lists from the server), join requests | `CommunityModeration.tsx` |
| Members (mute, unmute, remove), manage (share link shown once, invitations, moderators, transfer, archive) | `CommunityManage.tsx` |
| Cards, freshness line, status banner, photos on request, dialogs, item menu | `components.tsx`, `dialogs.tsx`, `useItemMenu.tsx` |
| Rules without React: limits as the server counts, freshness words, list updates, share links, in-memory cache | `composer.ts`, `logic.ts`, `text.ts` |
| Delete my account (blockers, password, typed DELETE) | `src/pages/AccountDeletionPage.tsx`, account menu |
| Routes, sidebar entry for members, cache cleared on sign-out, community decisions on the appeals page | `App.tsx`, `Sidebar.tsx`, `SessionContext.tsx`, `AppealsPage.tsx` |

Nothing from the Community is stored on the device: no IndexedDB, Cache Storage or `localStorage`, and the service worker
matches none of its paths (both checked by tests). The share-link token stays in the `#` fragment and leaves the address
bar on load.

**Staff app (`staff/`)**: a Community section (`src/screens/Community.tsx`) with the queue (claim, lease, the server's
decisions, reporters' names, photos, field reports as advisory or price candidates), every community (create an open one,
moderators, transfer, archive) and the candidates. The main queue shows a community task's text and points there; an
appeal against a community decision shows the decided post.

**Evidence (20 December 2026)**

- Member app 428 tests and staff app 49 tests pass; `tsc` clean; both builds pass; the member bundle has no `/api/v1/admin`
  path. The Community code is five chunks of about 25 kB gzip together.
- Chrome, on the local stack (real API and PostgreSQL, stand-ins for sign-in, Redis and Storage), with a superadmin and three
  members: staff created an open community; a member joined and wrote a field report, which waited for review and was
  published from the staff queue; a private community, its share link, a join request and its approval; mute and unmute;
  a question edited while pending, flagged for a phone number and published by the owner; a reply; a privacy report hid the
  post at once; the owner restored it and the report stayed with staff, who hid it; the author saw the decision and
  appealed; staff saw the appeal with the post and were told someone else must decide it; an account was deleted with its
  password and typed DELETE, its post then showed "Deleted member" with only "Report" in its menu, its private community was
  archived, and signing in with it was refused. No console errors from the app.
- Fixed during that run: the share-link page lost its token in React's development double render (the reading is now pure);
  the staff queue showed nothing for community tasks; an appeal did not show the post it was about; a hidden post said
  "under review" after a moderator had decided.

**Leaving the composer and coming back to the feed (20 December 2026)**

- **Leaving unsent text (CF 3.5):** with unsent text in the composer, any in-app link (the sidebar, the navbar, the back
  link) asks "Discard this post?" first; "Keep writing" keeps the text and "Discard" goes where the link pointed. The click
  is held by `useLeaveGuard.ts` (a capture listener on the document; the decision is `leavingTo` in `logic.ts`, tested).
  New-tab clicks, downloads and other sites are left to the browser; the browser's Back button is not caught.
- **Back to the same place (CF 7.6):** the feed keeps its loaded pages and the post that was on screen in the in-memory
  cache when it is left (`useCursorList` with `keepFor`, `readScrollSpot`, `scrollBackTo`). Back within 5 minutes shows
  them without a request, at the same height; any other way in loads afresh. Posting, replying, accepting, withdrawing,
  reporting and blocking clear the saved feed.
- Evidence: `npm test` 44 files, 431 tests pass (3 new); `tsc -b` clean; build passes. Chrome on the dev server with the API mocked (a
  member, 40 posts in two pages): after "Show more" and opening post 30, Back put post 30 at the same height at 1280 px
  (191 px from the top before and after) and 390 px (239 and 239) with no new request; a link back into the feed fetched
  again from the top. In the composer, a sidebar link with unsent text was held and the question took focus; "Keep writing"
  kept the text, "Discard" opened the link's page, and a clean form left without asking.

**New posts on return (20 December 2026)**

- After more than 2 minutes away, the feed checks its first page quietly instead of reloading: loaded "Show more" pages
  and the reading position stay, posts on screen update in place, and newer posts wait behind a "{n} new posts" button
  (CF 6.4, 7.6; `newAtTop` in `logic.ts`, `CommunityFeed` in `CommunityPages.tsx`). More than a page of new posts shows
  "20+ new posts" and reloads the list.
- Evidence: `npm test` 44 files, 434 tests pass (3 new); `tsc -b` clean; build passes. Chrome on the dev server with the API
  mocked (40 posts in two pages, then 3 newer ones): the post being read stayed at the same height when the button
  appeared; the button sat under the navbar; tapping it gave 43 posts with the 3 new ones first, focus on the list and the
  Bangla announcement; nothing new showed no button; 33 new posts showed "20+" and reloaded; a reply count changed in place.

**Still open:** the items CF section 0 lists as not built; tests with a screen reader and on real phones.

## Screens that explain themselves (23 December 2026; #198, #200, #203, #208, #210, #222)

- **Verify phone (#200):** `PhoneField` (`components/common`, rules in `utils/phone.ts`) has a country list and says a wrong
  operator prefix while typing. Only Bangladesh can be picked for now. "Send code" waits for a full number, then counts down
  to the next code (also after a reload, a changed number or a refusal by the server). "Change number" asks once, then calls
  `DELETE /verifications/{id}/phone`.
- **Emergency contact (#198, #203):** relationship is a list with "Other", numbers abroad are accepted, Save waits until all
  three answers are complete, and the page says who sees the contact and when. Review says "Skipped" only after a skip.
- **Moderators' decisions (#208):** `DecisionDetails` shows the post's title, the reason and the moderator's note in the bell,
  the inbox, the post page, "My posts here" and the appeal form (which also names the community and the decision date).
- **Share link (#210):** `/communities/join` shows the community, its owner and its size before anything is sent. A dead link
  is said at once; a member gets a link to the community, and someone who already asked is told so.
- **Requests to join a tour (#222):** `RequestCard` is used on the dashboard, `/tours/requests` and the Tourmates tab, where
  requests now have their own "Requests (n)" section above the members.
- Evidence: `npm test` 80 files, 719 tests pass; `tsc -b` clean; build passes. Chrome against a local API and database, in
  Bangla and English, at desktop width and about 380 px, light and dark.
