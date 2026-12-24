# TourMate: Backend Architecture and Readiness

**Status:** Draft for owner review, 21 December 2026.

**Product source:** [`Docs/Features/Tourmate.md`](../Features/Tourmate.md) (TM). **Frontend:**
[`Docs/Frontend/Tourmate-Frontend.md`](../Frontend/Tourmate-Frontend.md) (TF). **Rules this backend implements:**
`Features/Verified Users Interface.md` (VUI), `Features/Verified Users Interface Architechture.md` (VUA),
`Features/Verified user sign-up form.md` (VSF), `Features/Cost-Splitter-System-Design.md` (CSD). **Route list:**
`Docs/api/API.md` section 10 and `Docs/api/openapi-v1.json`.

Every statement about current code was checked on `main` on 21 December 2026. Anything not in code is labelled
**Proposed** and is not an existing endpoint or table.

> **Implementation update, 21 December 2026 (migration `0030_tourmate_completion`).** The sections below describe
> the code as it was before this update and are kept as the record of what was wrong. Where they disagree with this
> note, this note is current.
>
> **Defects fixed.**
>
> - **C-01.** Typed request bodies with 422 field errors.
> - **C-02.** `expected_version` in the body, with `If-Match` accepted for one release. The response includes
>   `details.current_version`, and the tour row is locked.
> - **C-04.** Invitations need only `tours_core`, and every module needs `tours_core`.
> - **B-01.** Every Find Tours filter.
> - **B-02.** SQL ordering, count and paging, with an id tie-breaker. Best Match scores at most 500 candidates.
> - **B-03.** Due-only scheduler queries with partial indexes, one savepoint per tour, deduped warnings at 48 and
>   24 hours, and suspended tours still start and finish.
> - **B-04.** `budget_basis`, normalised to per person per day for matching.
> - **B-05.** Coverage is extended: real-thread tests for AC-07 (20 concurrent approvals) and concurrent edits, an
>   AC-17 purge test, and scheduler tests. AC-12, AC-14 and AC-15 at socket level are not yet covered.
> - **L-01.** Legacy expense routes send `Deprecation` and `Link` headers, and every call is counted. L-02 to L-04
>   are unchanged.
> - **Further fixes.**
>   - Idempotency no longer replays a refusal as a success. Refusals are written after rollback, never committed
>     inside the request.
>   - Moving a live tour keeps its deadline.
>   - Meeting times without an offset are read as Dhaka time.
>   - The chat read position is clamped.
>   - Read-only chats refuse delete and pin.
>   - Accepting an invitation closes a pending request, and approving a request closes a pending invitation.
>   - `AC-TM-17` sends one post-trip prompt per member.
>
> **Built.**
>
> - **TM-F20.** Private trips: `/trips`, invite links, confirm and convert.
> - **TM-F21.** Estimate snapshot.
> - **TM-F22.** Date polls.
> - **TM-F23.** Bookings.
> - **TM-F24.** Checklist.
> - **TM-F32.** `calendar.ics`.
>
> These sit behind flags `tours_private` and `tours_planning`. API.md section 10 lists the routes, and Schema.md
> section 2.1 lists the tables. Tests are in `backend/tests/test_tourmate_backend.py` and `test_tourmate_units.py`.
>
> **Deviations from section 5.6.**
>
> - The link token is sent in the body of `POST /trips/join`, never in a path, so it stays out of access logs.
> - The deprecation header carries no `Sunset` date until a removal date is decided.
>
> **Built later the same day (migrations `0031_web_push`, `0032_chat_media_polls`).**
>
> - **TM-F27 Web Push.** RFC 8291 encryption and RFC 8292 VAPID implemented on `cryptography` and `pyjwt` (no new
>   dependency; checked against the RFC 8291 test vector). It sends SOS, check-in, confirmation and cancellation to
>   subscribed browsers in the same worker pass that creates the notification (AC-TM-18). It needs the `web_push`
>   flag and VAPID keys (`scripts/generate_vapid_keys.py`).
> - **TM-F28 chat media and polls.** Photos and short videos through quarantine, checks and metadata stripping,
>   with signed 10-minute links and a 320 px preview. Videos are checked and stripped but not transcoded (no
>   ffmpeg in the image). Chat polls with changeable votes and counts only.
>
> **Not built.**
>
> - **C-03** still waits for Community decision D-03.
> - **TM-F25** (places) waits for TM-D5 and verified place data (TM-D12).
> - **TM-F29** (AI assistant) needs a provider, data boundaries and a cost ceiling (TM-D6).
> - **TM-F30** (hosted tours) waits for Vendors.
> - **TM-F31** (booking links) needs a verified provider list (TM-D9, TM-D12).
> - **Correction to section 5.2.** `GET /me/blocks` returns `{items}`.

---

## 1. Scope

The TourMate backend is the `backend/app/tours/` package, its migration `0024_tours_core_tours_core_and_workspace`,
its scheduler jobs, its notification topics, its staff routes, and its contracts with ledgers, verification,
destinations, moderation and notifications. Proposed additions for TM phases R1 to R3 are in sections 4.4 and 5.6.

---

## 2. Existing Architecture Assessment

### 2.1 Platform (verified)

| Concern          | Today                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------ |
| Runtime          | Python, FastAPI, SQLAlchemy 2, Psycopg 3, Alembic; Docker on Railway                                         |
| Database         | Supabase PostgreSQL through the transaction pooler; row-level security on every table; migrations 0001 to 0029 |
| Cache and fan-out | Upstash Redis: rate-limit counters, visit counters, chat fan-out across instances (`realtime.py`)            |
| Object storage   | Supabase Storage, private buckets (`app/storage.py`): verification evidence and review media                 |
| Auth             | Supabase Auth proxied by the API; `__Host-` HttpOnly cookies; CSRF synchronizer token on writes; staff TOTP  |
| Scheduler        | `app/scheduler.py`: one loop per minute guarded by `pg_try_advisory_xact_lock`; jobs idempotent             |
| Notifications    | `outbox_events` → rules and templates (`app/notify/registry.py`) → in-app, email (Gmail), SSE stream         |
| Audit            | Append-only `audit_events`; actions registered in `app/audit_actions.py`                                     |
| Feature flags    | `FEATURE_FLAGS` env (`config.enabled_features`): all on outside production; **none on in production** until listed (`tours_core`, `tours_chat`, `tours_people`, `tours_safety`, `tours_budget`) |
| CI               | ruff, strict mypy, unit and PostgreSQL integration tests, Alembic upgrade/check/downgrade, Docker build, pip-audit, secret scans, OpenAPI snapshot and API.md route-list guards |

### 2.2 Module map of `app/tours/` (verified)

| File                | Lines | Responsibility                                                                                                    |
| ------------------- | ----- | ----------------------------------------------------------------------------------------------------------------- |
| `models.py`         | 603   | 28 tables (section 4), CHECK constraints, partial unique indexes, `confirmed_at` once trigger                     |
| `policy.py`         | 234   | Viewer (verified, adult, gender, student, restricted), gate order, eligibility, blocks, permission matrix, row lock |
| `service.py`        | 1,199 | Draft, publish, edit, key changes, requests, approve and confirm, leave, remove, roles, transfer, recruitment, code, minimum, cancel, scheduled transitions, views |
| `routes.py`         | 618   | 58 member HTTP routes; idempotency and commit helpers                                                              |
| `search.py`         | 438   | Preferences, compatibility score, Find Tours, Find People                                                         |
| `invitations.py`    | 161   | Invite, accept, decline, opt-out, expiry                                                                          |
| `workspace.py`      | 140   | Itinerary and suggestions; budget hand-off to ledgers                                                             |
| `chat.py`           | 278   | Ordered messages, idempotent post, edit, delete, pin, read, mute                                                  |
| `realtime.py`       | 299   | WebSocket gateway, after-commit fan-out, Redis pub/sub, revocation                                                |
| `safety.py`         | 312   | Sealed contacts and notes, meeting points, check-ins, SOS, purge, reminders                                       |
| `reports.py`        | 70    | Member reports into the staff queue                                                                                |
| `tour_ops.py`       | 298   | Staff actions, break-glass, two-person cancel, report resolution                                                  |
| `admin_routes.py`   | 106   | 11 staff routes under `/api/v1/admin/tours`                                                                       |
| `jobs.py`           | 49    | Five scheduler jobs                                                                                               |

Integration points: `app/ledgers/tour_link.py` (ledger sync in the tour transaction), `app/ledgers/legacy.py`
(deprecated tour expense routes), `app/admin/cases.is_verified_member`, `VerificationAttributes`, `Sanction`
(`tourmate_restriction`, `suspension`), destinations, advisories and contacts, `app/idempotency.py`, `app/abuse.py`
counters, `app/fieldcrypt.py`.

### 2.3 Strengths to retain

1. Invariants in the database: capacity CHECK on `seats_taken`, one active membership, one pending request, one creator,
   `confirmed_at` set once.
2. One lock order (tour row first, then ledger) and confirmation in the approving transaction (AC-06, AC-07).
3. Deny by default with 404 for hidden tours; eligibility from moderator-set attributes only.
4. Outbox-driven notifications and after-commit realtime fan-out.
5. Sealed personal data with row-bound associated data; scheduled purge.
6. Idempotency on create, request, decide, invite, invitation answer, SOS and chat (`client_msg_id`).
7. Reads settle overdue transitions (`service.settle`), so a missed scheduler tick is never visible.

---

## 3. Limitations and Defects (verified)

### 3.1 Contract and typing

| ID   | Finding                                                                                                                             | Impact                                                       | Proposed fix                                                                 | Phase |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----- |
| C-01 | Every tour write takes `body: dict[str, Any]`; validation is hand-written in services                                               | OpenAPI shows no request schemas; API.md section 10 lists paths only | Add Pydantic request and response models per route without changing field names or behaviour; regenerate `openapi-v1.json` | R0 |
| C-02 | Tours use `If-Match` (header); reviews, ledgers and community use `expected_version` (body)                                         | Two conventions for clients                                  | Accept both on `PATCH /tours/{id}` for one release; then body only (TM-D14)   | R0    |
| C-03 | `/me/blocks` routes sit behind the Tours gate (`tours_core`, verified, 18+) while blocks are platform-wide                           | Members who are not verified cannot block                    | Community decision D-03                                                      | R1    |
| C-04 | `/me/invitations` and invitation answers require `tours_people`                                                                     | Turning Find People off also disables invitations from codes and links | Gate invitations on `tours_core`; keep `/people/search` on `tours_people` | R0 |

### 3.2 Behaviour and scale

| ID   | Finding                                                                                                                             | Impact                                                       | Proposed fix                                                                 | Phase |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----- |
| B-01 | `GET /tours/search` passes `activity` but `search.find_tours` reads `activities`; `budget_min`, `budget_max`, `size`, `starts_within`, `seats_left` and `q` are handled by the service but not accepted by the route | Activity filter silently ignored; five VUI 10.1 filters unreachable | Accept all filters on the route; repeatable `activity`; tests per filter | R0 |
| B-02 | Find Tours loads up to 500 candidates, then scores and sorts in Python, calling `_main_destination` and `service.card` per tour (N+1 queries) | Latency grows with tours; results beyond 500 never seen      | Push hard filters and non-score sorts to SQL; batch-load destinations; keyset paging for non-score sorts; cache preferences per request | R0 (batch), R2 (keyset) |
| B-03 | `jobs.transitions` selects up to 1,000 tour ids in live and final states every minute and processes up to 1,000                     | Work grows with all tours, not with due tours                | Select only tours with a due timestamp (`recruit_deadline`, `start_date`, `end_date`, archive date, At Risk warning times) through a partial index | R0 |
| B-04 | Tour budget columns have no basis (per day, per trip, group)                                                                        | Mismatch with CSD CS-05                                      | TM-D8                                                                        | R1    |
| B-05 | Test coverage: `tests/test_tours.py` has 7 tests; no automated test for AC-07 (concurrent approvals), AC-12, AC-14, AC-15, AC-17 at the HTTP or socket level | Regressions in the hardest invariants would pass CI          | Section 15                                                                   | R0    |
| B-06 | **Fixed (GitHub #235, 23 Dec 2026).** `service.system_message` stored English sentences as the chat `body` ("SOS raised by {name}. Check the Safety tab.", "{name} joined the tour.", "The tour is confirmed…", and "Key details changed: start_date, title…", which also prints field names). Callers: `planning.py:158, 476`, `safety.py:255`, `service.py:388, 651, 670, 788, 900, 986, 991` | A member in Bangla mode reads English in the discussion, including the SOS line (GitHub #153). The app labels these lines "অভিযাত্রী" but cannot translate free text | Done: `app/tours/system_text.py` holds every line in Bangla and English. `body` still stores the English sentence; reading it adds `body_bn`, so lines written before the fix are translated too and no migration is needed. Changed fields are named in words. A live English sentence is never edited, because stored lines are recognised by it | R0 |
| B-07 | Tour member cards and join requests carry `member_id` and request `id` only; `POST /me/blocks/{user_id}` needs a user id, so a member can't block a fellow tour member or a requester from the tour screens (only from Find People, which returns `user_id`) | The safety control is missing where it matters most: inside a tour (TM-F18, FE-11) | Add `POST /tours/{public_id}/members/{member_id}/block` and `POST /tours/{public_id}/requests/{request_id}/block` (map to the user with `reports.member_user`, never return the user id), with the same `{blocked: true}` answer and audit as `/me/blocks` | R0 |
| B-08 | The chat gateway `GET /api/v1/realtime` (realtime.py) authenticates with the session cookie and an allowed `Origin`, but production reaches the API through Vercel rewrites (`frontend/vercel.json`), which do not carry WebSocket upgrades; a direct socket to the Railway host is cross-site, so the `__Host-` cookie set for the app site is not sent | The app cannot use the gateway in production; chat stays on HTTP polling (FE-05) | Decide with the frontend owner: either a short-lived socket ticket (`POST /api/v1/realtime/ticket` over the rewrite returns a one-use token, sent in the first socket message, checked with the same `Origin` rule) or serving the API on a subdomain of the app site with a WebSocket-capable route. The frontend connects only after this lands | R0    |
| B-09 | `search.find_tours` matched `q` against the tour title and description only (GitHub #236). **Fixed (23 Dec 2026):** `q` also matches the tour's destinations (`name_en`, `name_bn`, `region_en`, `region_bn`), case-insensitive, as a literal substring; test `test_search_text_finds_the_destination_in_either_language` | "Sajek" or "sajek valley" found nothing although the card said "Sajek Valley"; only a Bangla word in the title worked | Match destination names and regions in both languages | R0 |

### 3.3 Leftovers and production gaps

| ID   | Finding                                                                                                                       | Proposed action                                                                                   |
| ---- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| L-01 | Legacy tables `expenses`, `expense_shares`, `expense_history`, `settlements` and three deprecated routes remain (read-only after migration 0026) | Remove routes after one release with no calls (log counter); drop tables in a later migration |
| L-02 | Phone OTP auto-verifies while there is no SMS gateway (`PHONE_AUTO_VERIFY`)                                                   | Integrate an SMS provider before production flags go on (TM-D12 lists provider research)          |
| L-03 | No KMS or Vault for envelope keys; no malware scan or OCR for evidence                                                        | Required before public launch (VSF 12)                                                            |
| L-04 | No Web Push                                                                                                                   | R3 (section 12)                                                                                    |

---

## 4. Data Model

### 4.1 Existing entities (migration 0024 and later)

```mermaid
erDiagram
  users ||--o{ tours : "creates"
  tours ||--|{ tour_destinations : "visits"
  destinations ||--o{ tour_destinations : ""
  tours ||--|{ tour_members : "has"
  users ||--o{ tour_members : "is"
  tours ||--o{ tour_join_requests : "receives"
  users ||--o{ tour_join_requests : "sends"
  tours ||--o{ tour_invitations : ""
  tours ||--o{ tour_changes : "logs"
  tours ||--o| chat_channels : "opens at confirmation"
  tours ||--o{ chat_messages : ""
  tours ||--o{ chat_reads : ""
  tours ||--o{ itinerary_items : ""
  tours ||--o{ itinerary_suggestions : ""
  tour_members ||--o| safety_profiles : "sealed contact and notes"
  tours ||--o{ meeting_points : ""
  tours ||--o{ checkins : ""
  checkins ||--o{ checkin_answers : ""
  tours ||--o{ sos_events : ""
  tours ||--o{ tour_reports : ""
  tours ||--o{ breakglass_grants : ""
  tours ||--o{ tour_staff_actions : ""
  tours ||--o| ledgers : "tour ledger (kind TOUR)"
  users ||--o| travel_preferences : ""
  users ||--o| discovery_settings : ""
  users ||--o{ user_blocks : "blocks"
  users ||--o| verification_attributes : "gender, birth year, student"
```

| Table                    | Key columns and constraints                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `tours`                  | `public_id` (unique, `T-YYYY-XXXXX`), `code` (unique, `ABH-XXXXXX`), `lifecycle`, `recruitment`, `recruitment_choice`, `is_at_risk`, `suspended_at`, `policy`, dates, `recruit_deadline` (CHECK ≥ 24 h before start in Asia/Dhaka), `min_members`/`max_members` 2 to 30, `seats_taken` CHECK ≤ max, budget range, style, pace, transport, `activities[]` (GIN), `rules[]`, `custom_rules[]`, `version`, lifecycle timestamps, `change_window_until`, `safety_purged_at`; index `ix_tours_discovery (lifecycle, recruitment, start_date) WHERE suspended_at IS NULL` |
| `tour_destinations`      | PK `(tour_id, position)`; unique `(tour_id, destination_id)`                                                                   |
| `tour_members`           | `role` CREATOR/CO_ORGANIZER/TOURMATE; `state` ACTIVE/LEFT/REMOVED/INACTIVE; `seats` 1 to 5; sealed `companions_sealed`; partial unique `one_active_membership`, `one_creator` |
| `tour_join_requests`     | `state` PENDING/APPROVED/DECLINED/WITHDRAWN/EXPIRED/CLOSED; partial unique `one_pending_request`; `decline_code`               |
| `tour_invitations`       | PENDING/ACCEPTED/DECLINED/EXPIRED/CLOSED; one pending and one declined per pair; `expires_at`                                  |
| `invitation_optouts`     | Invitee and organiser pair                                                                                                     |
| `tour_changes`           | `kind`, `key_change`, `before`, `after` (JSONB)                                                                                |
| `travel_preferences`, `discovery_settings` | Per user; discovery `audience` ALL/WOMEN/MEN                                                                 |
| `user_blocks`            | PK `(blocker_id, blocked_id)`; shared with Community                                                                           |
| `abuse_signals`          | `kind`, `detail` per user                                                                                                      |
| `chat_channels`, `chat_messages`, `chat_reads` | `seq` per tour from `chat_channels.last_seq` under lock; unique `(tour_id, sender_id, client_msg_id)`; kinds TEXT/SYSTEM/ANNOUNCEMENT |
| `itinerary_items`, `itinerary_suggestions` | Day 1 to 31, kind STOP/TRANSPORT/STAY/NOTE, optional `destination_id`                                        |
| `safety_profiles`, `meeting_points`, `checkins`, `checkin_answers`, `sos_events` | Sealed contact and medical notes per member                              |
| `tour_reports`, `breakglass_grants`, `tour_staff_actions` | Moderation and staff                                                                          |
| `expenses`, `expense_shares`, `expense_history`, `settlements` | **Legacy, read-only** since migration 0026 (L-01)                                     |

### 4.2 Indexing assessment

Present: discovery partial index, creator, GIN on activities, membership and request lookups by user, chat client id,
invitations by invitee, abuse signals by user and kind. Proposed for B-02 and B-03:

| Index (Proposed)                                                                 | Serves                       |
| -------------------------------------------------------------------------------- | ---------------------------- |
| `tours (recruit_deadline) WHERE lifecycle = 'RECRUITING'`                        | Deadline job                 |
| `tours (start_date) WHERE lifecycle IN ('CONFIRMED','ONGOING')`                  | Start, end and At Risk jobs  |
| `tours (published_at DESC, id) WHERE lifecycle IN ('RECRUITING','CONFIRMED') AND suspended_at IS NULL` | NEWEST sort, keyset paging |
| `tour_destinations (destination_id)`                                             | Destination filter            |

### 4.3 Migration strategy

1. One Alembic migration per phase, numbered after `0029_account_deletion` (next: `0030`).
2. Additive first: new columns nullable or with defaults; new tables; backfill in the same migration only when cheap.
3. `alembic check` must stay clean (CI); every migration has a working downgrade.
4. Row-level security enabled on every new table, matching existing tables.
5. Destructive steps (dropping L-01 tables) only in a separate migration after a release with zero use.

### 4.4 Proposed entities (not in code; depend on TM decisions)

```mermaid
erDiagram
  tours ||--o{ trip_invite_links : "private trips (TM-D1)"
  tours ||--o| trip_estimates : "estimate snapshot (TM-D2)"
  tours ||--o{ trip_polls : "date poll"
  trip_polls ||--|{ trip_poll_options : ""
  trip_poll_options ||--o{ trip_poll_votes : ""
  tours ||--o{ trip_bookings : "bookings tracker"
  tours ||--o{ trip_checklist_items : "checklist"
  destinations ||--o{ places : "TM-D5"
  places ||--o{ itinerary_items : "place_id"
  users ||--o{ push_subscriptions : "Web Push"
```

| Entity (Proposed)        | Columns (draft)                                                                                                      | Phase | Decision |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- | ----- | -------- |
| `tours.mode`             | `OPEN_TOUR` (default, all existing rows) or `PRIVATE_TRIP`; CHECK that private trips have `policy = 'INVITE_ONLY'`, no deadline rule | R1 | TM-D1 |
| `tours.budget_basis`     | `PER_PERSON_PER_DAY` default, `PER_PERSON_TRIP`, `GROUP_TRIP`                                                         | R1    | TM-D8    |
| `trip_invite_links`      | `id`, `tour_id`, `token_hash` (HMAC, never the token), `expires_at`, `max_uses`, `uses`, `revoked_at`, `created_by`   | R1    | TM-D1    |
| `trip_estimates`         | `tour_id` PK, `inputs` JSONB, `estimate` JSONB, `rules_version`, `catalogue_version`, `calculated_at`, `stale` bool, `version` | R1 | TM-D2 |
| `trip_polls`, `trip_poll_options`, `trip_poll_votes` | Poll kind `DATES`; options with `start_date`, `end_date`; votes YES/MAYBE/NO per member; `closed_at`, `applied_option_id` | R1 | none |
| `trip_bookings`          | `id`, `tour_id`, `kind`, `title` ≤ 120, `assignee_member_id`, `status` TODO/BOOKED/CANCELLED, `reference` ≤ 60 (pattern-checked against card, bank and wallet numbers), `for_date`, `version` | R3 | TM-D10 |
| `trip_checklist_items`   | `id`, `tour_id`, `member_id` NULL for shared, `title` ≤ 120, `done_at`, `position`                                   | R3    | TM-D12 (templates) |
| `places`                 | `id`, `destination_id`, `kind`, `name_bn`, `name_en`, `latitude`, `longitude`, provenance columns, `is_published`     | R2    | TM-D5    |
| `itinerary_items.place_id` | Nullable FK to `places`                                                                                            | R2    | TM-D5    |
| `push_subscriptions`     | `id`, `user_id`, `endpoint`, `p256dh`, `auth` (sealed), `created_at`, `last_ok_at`                                   | R3    | none     |

---

## 5. API Specification

### 5.1 Conventions (implemented)

- Base `/api/v1`; JSON; `Cache-Control: no-store` on every tour response.
- Reads need the member session; writes also need `X-CSRF-Token`.
- `Idempotency-Key` accepted (and replayed) on: `POST /tours`, `POST /tours/{id}/requests`, approve, decline,
  `POST /tours/{id}/invitations`, invitation accept and decline, `POST /tours/{id}/sos`, deprecated
  `POST /tours/{id}/expenses`. Chat uses `client_msg_id` instead.
- `PATCH /tours/{id}` accepts `If-Match: <version>`; a stale value returns `409 STALE_VERSION`.
- Errors use the platform format (API.md 2): `{code, message, request_id, field_errors[]}`; `message` in Bangla or
  English by `Accept-Language`.
- Gate order (policy.py): feature flag → Verified Member and 18+ → not restricted (writes) → member or eligible viewer
  → role → resource state. Failures before "member or eligible viewer" are `404 NOT_FOUND`.

### 5.2 Member routes (implemented)

`{id}` is the public ID (`T-2026-7Q3MK`). Feature flag in brackets when it is not `tours_core`.

| Method and path                                        | Body (fields read by the code)                                                                                                     | Response                                              | Notable errors                                                                 |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| `GET /tours/access`                                    | none                                                                                                                               | `{access, reason, restricted?, features?}`            | never 404                                                                      |
| `GET /me/tours`                                        | none                                                                                                                               | dashboard: `alerts`, `my_tours`, `drafts`, `requests{sent,to_review}`, `invitations`, `suggested`, `preferences_completion`, `discoverable` | 404 gate |
| `GET`, `PUT /me/travel-preferences`                    | `date_ranges[]`, `flexible_dates`, `budget_min_bdt`, `budget_max_bdt`, `destinations[]`, `regions[]`, `style`, `pace`, `activities[]`, `languages[]`, `smoking`, `must_no_smoking` | preferences                                    | `VALIDATION_FAILED`                                                            |
| `PUT /me/discovery`                                    | `discoverable`, `audience`                                                                                                        | settings                                              |                                                                                |
| `GET /me/blocks`; `POST`, `DELETE /me/blocks/{user_id}` | none                                                                                                                              | list or `{ok}`                                        |                                                                                |
| `GET /tours/search`                                    | query: `destination`, `date_from`, `date_to`, `policy`, `style`, `pace`, `activity` (ignored, B-01), `status`, `departure_city`, `sort` (BEST, SOONEST, SEATS, NEWEST), `limit` 1 to 50, `offset` | `{items[card+match], total, next_offset, preferences_completion}` |                                         |
| `GET /people/search` [tours_people]                    | query: `tour_id`, `destination`, `age_band`, `division`, `style`, `pace`, `activity`, `language`, `sort`                         | `{items[coarse person cards]}`                        | `RATE_LIMITED` after 100 cards a day                                           |
| `GET /tours/by-code/{code}`                            | none                                                                                                                               | summary                                               | 404; throttled after 10 failures an hour                                       |
| `POST /tours` (idempotent)                             | wizard fields (TM 9.2)                                                                                                            | 201 workspace                                         | `VALIDATION_FAILED` (`title LENGTH`, `recruit_deadline TOO_LATE`, `end_date OUT_OF_RANGE`, ...), `TOUR_LIMIT_REACHED` |
| `GET /tours/{id}/summary`                              | none                                                                                                                               | summary (`open_to_you`, `members_list`, `match`, `can_request`, `request_blocker`, `advisories`) | 404                                          |
| `GET /tours/{id}`                                      | none                                                                                                                               | workspace (summary + `version`, `modules`, `permissions`, `code` and `private_link` for organisers, `pending_requests`, `pending_invitations`, `changes`, `pinned`, `seats_needed`, `change_window_until`) | 404 for non-members |
| `PATCH /tours/{id}` (`If-Match`)                       | any wizard field                                                                                                                   | workspace                                             | `STALE_VERSION`, `FORBIDDEN` (key fields need creator), stricter policy with tourmates refused |
| `DELETE /tours/{id}`                                   | none                                                                                                                               | `{deleted: true}`                                     | drafts only                                                                    |
| `POST /tours/{id}/publish`                             | `accept_rules`                                                                                                                     | workspace                                             | `recruit_deadline IN_THE_PAST`, limits                                         |
| `POST /tours/{id}/copy`                                | none                                                                                                                               | new draft workspace                                   |                                                                                |
| `POST /tours/{id}/requests` (idempotent)               | `answer`, `message`, `accept_rules`, `companions[]` (Family: first name, age band `0-5`/`6-12`/`13-17`, relationship), `code`      | 201 `{id, state}`                                     | `REQUEST_NOT_ALLOWED`, `REQUEST_COOLDOWN`, `DATE_OVERLAP`, `POLICY_NOT_MET`, `RECRUITMENT_CLOSED`, `TOUR_FULL` |
| `DELETE /me/requests/{request_id}`                     | none                                                                                                                               | `{id, state}`                                         |                                                                                |
| `POST /tours/{id}/requests/{rid}/approve` (idempotent) | none                                                                                                                               | `{id, state}`                                         | `TOUR_FULL`, `REQUESTER_NOT_ELIGIBLE` with field `requester`                   |
| `POST /tours/{id}/requests/{rid}/decline` (idempotent) | `reason_code`: `NOT_A_FIT`, `GROUP_COMPOSITION`, `DATES`, `OTHER`                                                                  | `{id, state}`                                         |                                                                                |
| `POST /tours/{id}/leave`                               | `safe_checkout`                                                                                                                    | card                                                  | creator must transfer or cancel                                                |
| `POST /tours/{id}/members/{mid}/remove`                | `reason_code`: `NO_SHOW`, `RULE_BREAK`, `SAFETY`, `PLAN_CHANGED`, `OTHER`                                                          | card                                                  | `FORBIDDEN` for another organiser                                              |
| `POST /tours/{id}/members/{mid}/role`                  | `role`: `CO_ORGANIZER` or `TOURMATE`                                                                                               | `{id, role}`                                          | at most 3 co-organizers                                                        |
| `POST /tours/{id}/ownership`                           | `member_id`                                                                                                                        | card                                                  |                                                                                |
| `POST /tours/{id}/recruitment`                         | `state`: `OPEN`, `PAUSED`, `CLOSED`                                                                                                | card                                                  |                                                                                |
| `POST /tours/{id}/code/regenerate`                     | none                                                                                                                               | `{code, version}`                                     |                                                                                |
| `POST /tours/{id}/minimum`                             | `min_members`                                                                                                                      | card                                                  | not below current count or 2                                                   |
| `POST /tours/{id}/cancel`                              | `reason`                                                                                                                           | card                                                  | creator only                                                                   |
| `GET /me/invitations` [tours_people]                   | none                                                                                                                               | `{items}`                                             |                                                                                |
| `POST /tours/{id}/invitations` [tours_people] (idempotent) | `invitee_id`                                                                                                                   | 201 `{id, state, expires_at}`                         | limits, eligibility, blocks                                                    |
| `POST /me/invitations/{iid}/accept` [tours_people] (idempotent) | none                                                                                                                      | card                                                  | `TOUR_FULL`                                                                    |
| `POST /me/invitations/{iid}/decline` [tours_people] (idempotent) | `dont_invite_again`                                                                                                      | `{id, state}`                                         |                                                                                |
| `GET`, `PUT /tours/{id}/itinerary`                     | PUT: `items[]` (`day`, `position`, `kind`, `title`, `destination_id`, `starts_at`, `notes`)                                        | `{days, start_date, can_edit, items}`                 | organisers only for PUT                                                        |
| `POST /tours/{id}/itinerary/suggestions`               | suggestion proposal                                                                                                               | suggestion                                            | tourmates only                                                                 |
| `POST /tours/{id}/itinerary/suggestions/{sid}`         | `accept`                                                                                                                           | suggestion                                            |                                                                                |
| `GET /tours/{id}/budget` [tours_budget]                | none                                                                                                                               | `{ledger_id, locked, summary}`                        |                                                                                |
| `POST /tours/{id}/expenses`, `PATCH /tours/{id}/expenses/{eid}`, `POST /tours/{id}/settlements` [tours_budget] | legacy | **Deprecated** (`app/ledgers/legacy.py`); no client may call them | |
| `GET /tours/{id}/safety` [tours_safety]                | none                                                                                                                               | safety view (`mine`, `members`, `reveal_open`, `meeting_points`, `checkins`, `sos`, `can_manage`) | `MODULE_LOCKED` before confirmation |
| `PUT /tours/{id}/safety/me`                            | `contact{name, relationship, phone}` or null, `medical_notes`                                                                       | safety view                                           |                                                                                |
| `POST`, `DELETE /tours/{id}/safety/meeting-points[/{pid}]` | `title`, `meet_at`, `map_url`, `notes`                                                                                         | safety view                                           | organisers only                                                                |
| `POST /tours/{id}/checkins`; `POST .../checkins/{cid}/answer` | `message`                                                                                                                   | safety view                                           |                                                                                |
| `POST /tours/{id}/sos` (idempotent)                    | `message`                                                                                                                          | 201 safety view                                       |                                                                                |
| `GET /tours/{id}/messages` [tours_chat]                | query `after_seq`, `before_seq`, `limit`                                                                                           | `{items, last_seq, writable, muted, last_read_seq}`   | `CHAT_LOCKED`                                                                  |
| `POST /tours/{id}/messages`                            | `client_msg_id` (required UUID), `body` ≤ 2,000, `reply_to`, `announcement`                                                        | 201 `{seq, duplicate, message}`                       | read-only states, rate limit 30 a minute                                       |
| `PATCH`, `DELETE /tours/{id}/messages/{seq}`           | PATCH: `body`                                                                                                                      | message                                               | edit window, ownership                                                         |
| `POST /tours/{id}/messages/{seq}/pin`                  | `pinned`                                                                                                                           | message                                               | organisers only                                                                |
| `POST /tours/{id}/messages/read`; `POST /tours/{id}/mute` | `seq`; `muted`                                                                                                                  | `{ok: true}`                                          |                                                                                |
| `POST /tours/{id}/reports`                             | `subject_kind` (TOUR, MEMBER, REQUEST, INVITATION, MESSAGE, REMOVAL, SAFETY), `subject_id`, `reason_code`, `details`               | 201 report                                            | duplicate open report                                                          |
| `POST /tours/{id}/messages/{seq}/report`               | `reason_code`, `details`                                                                                                           | 201 report (with 20 surrounding messages)             |                                                                                |

Example: approve the last seat.

```http
POST /api/v1/tours/T-2026-7Q3MK/requests/5b0c.../approve
X-CSRF-Token: ...
Idempotency-Key: 0f9b5c2e-...

200 OK
{"id": "5b0c...", "state": "APPROVED"}
```

The same transaction sets `lifecycle = CONFIRMED`, creates `chat_channels`, copies default emergency contacts into
Safety, posts a system message, writes `tour.confirmed` to the outbox, records `audit_events`, and syncs the ledger.

### 5.3 Staff routes (implemented, `/api/v1/admin/tours`)

| Method and path                                   | Purpose                                                                 |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET ""`                                          | Search by public ID, code or creator; filters by status and flags       |
| `GET /{id}`                                       | Detail with members and change history                                  |
| `POST /{id}/suspend`, `/{id}/restore`             | Flag and restore with reason code                                       |
| `POST /{id}/cancel`                               | Cancel; confirmed tours need a second staff approval (`tour_staff_actions`) |
| `POST /{id}/members/{mid}/remove`                 | Remove a member                                                         |
| `POST /{id}/messages/{message_id}/hide`           | Hide a message                                                          |
| `POST /users/{user_id}/restrict`                  | `tourmate_restriction` sanction with end date                          |
| `POST /{id}/breakglass`; `GET /{id}/private/{scope}` | 60-minute grant with reason; read chat, safety or expenses under the grant |
| `POST /reports/{report_id}/resolve`               | `dismiss`, `noted`, `hide_message`, `restrict_user`, `suspend_tour` under the task lease |

### 5.4 WebSocket (implemented)

`GET /api/v1/realtime` upgrades with the session cookie and an allowed `Origin`. Messages: `subscribe {tour_id,
after_seq}` → `history`; live `message` and `update`; `send {tour_id, client_msg_id, body, reply_to}` → `ack` or
`nack {code}`; `unsubscribe`; `ping` → `pong`; server `revoked` and `error`. Fan-out happens after commit; with
`REDIS_URL` set, notices go through Redis to every instance; membership is re-checked against a 5-second cache.

### 5.5 Notification topics (implemented)

Listed in TM 9.13. Recipients and priorities are in `notify/registry.py` rules (`critical` for approval,
confirmation, cancellation, removal; `high` for new requests, At Risk, key changes).

### 5.6 Proposed endpoints (not in code)

Draft contracts for R1 to R3. Names follow existing conventions. None exists until built and added to API.md.

| Method and path (Proposed)                          | Body                                                          | Response                    | Phase | Decision |
| --------------------------------------------------- | ------------------------------------------------------------- | --------------------------- | ----- | -------- |
| `POST /trips`                                       | `title`, `destinations[]`, `start_date`, `end_date`            | 201 workspace (`mode: PRIVATE_TRIP`) | R1 | TM-D1 |
| `POST /trips/{id}/invite-links`; `DELETE .../{link_id}` | `expires_in_days`, `max_uses`                              | `{url, expires_at}` (token shown once) | R1 | TM-D1 |
| `POST /trips/join/{token}`                          | none                                                          | workspace                   | R1    | TM-D1    |
| `POST /trips/{id}/confirm`                          | none                                                          | workspace                   | R1    | TM-D1    |
| `PUT /tours/{id}/estimate`; `POST .../estimate/recalculate` | planner `EstimateRequest` inputs                        | estimate snapshot           | R1    | TM-D2    |
| `POST /tours/{id}/polls`; `POST .../polls/{pid}/votes`; `POST .../polls/{pid}/close` | options; `option_id`, `vote`; `apply` | poll                          | R1    | none     |
| `GET`, `POST`, `PATCH`, `DELETE /tours/{id}/bookings[/{bid}]` | booking fields, `expected_version`                    | booking list                | R3    | TM-D10   |
| `GET`, `POST`, `PATCH`, `DELETE /tours/{id}/checklist[/{cid}]` | item fields                                          | checklist                   | R3    | TM-D12   |
| `POST`, `DELETE /me/push-subscriptions`             | Web Push subscription                                         | `{ok}`                      | R3    | none     |
| `GET /tours/{id}/calendar.ics`                      | none                                                          | `text/calendar`             | R3    | none     |

New writes take `expected_version` in the body (TM-D14) and `Idempotency-Key` where a retry could duplicate.

---

## 6. Authentication and Authorization

- **Authentication:** member cookie session (Supabase access token in `__Host-abhijatri_session`, refresh cookie),
  CSRF on writes; staff routes need an active `user_roles` row and TOTP (`aal2`), read from the database each request.
- **Account gate:** `policy.access` (feature on, `is_verified_member`, `verification_attributes` present, adult by birth
  year in Asia/Dhaka).
- **Resource gate:** `policy.membership` and `policy.require(member, action)` with the `PERMISSIONS` matrix (TM 3.3);
  `FORBIDDEN` (403) only after membership is proven, otherwise 404.
- **Restriction:** active `tourmate_restriction` or `suspension` sanction blocks writes (`ACCOUNT_RESTRICTED`).
- **Proposed for private trips (TM-D1):** a second gate `policy.access_private` (feature on, email-verified member);
  every route reads `tour.mode` and applies the open-tour gate or the private gate; converting to an open tour checks
  every member against the open-tour gate inside the tour lock.

---

## 7. Business Workflows

### 7.1 Approve and confirm (implemented)

```mermaid
sequenceDiagram
  participant O as Organiser
  participant API as routes.approve_request
  participant S as service
  participant DB as PostgreSQL
  O->>API: POST approve (Idempotency-Key)
  API->>DB: reserve idempotency key
  API->>S: approve_request
  S->>DB: SELECT tour FOR UPDATE
  S->>DB: SELECT request FOR UPDATE
  S->>S: requester_problem (seats, eligibility, blocks, overlap)
  S->>DB: INSERT tour_members, seats_taken += seats
  S->>S: _after_seats_change: CONFIRMED? At Risk? FULL?
  S->>DB: chat_channels, safety copy, system message, outbox tour.confirmed, audit
  S->>DB: tour_link.sync_tour (lock ledger after tour)
  API->>DB: finish idempotency, COMMIT
  DB-->>API: after-commit realtime fan-out
```

### 7.2 Scheduled transitions (implemented, `jobs.py`)

| Job                         | Effect                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `tours.transitions`         | Deadline cancel, At Risk warnings at 48 h and 24 h, At Risk cancel, start, end, archive (`service.apply_due`) |
| `tours.expire_invitations`  | Pending invitations past `expires_at`                                                          |
| `tours.safety_purge`        | Delete sealed safety data 30 days after the end                                                |
| `tours.contact_reminders`   | `tour.contact_missing` 3 days before the start                                                 |
| `tours.breakglass_notices`  | Tell organisers after a grant, unless withheld for safety                                      |

### 7.3 Other workflows

Leave and removal (`_end_membership`, At Risk recalculation), key-detail change (`tour_changes`, 72-hour window),
invitations (`invitations.py`), chat (`chat.py`), safety and SOS (`safety.py`, `tour_safety` task) are implemented as in
VUI 7.5, 7.6, 11, 13.4 and 14.

---

## 8. Validation and Errors

Validation is in `service._apply_fields` and module functions; failures return `422 VALIDATION_FAILED` with
`field_errors[{field, code}]` such as `LENGTH`, `INVALID_FORMAT`, `OUT_OF_RANGE`, `TOO_LATE`, `BELOW_MINIMUM`,
`BELOW_CURRENT`, `TOO_MANY`, `IN_THE_PAST`. Tour-specific codes (`app/errors.py`): `STALE_VERSION`,
`REQUEST_NOT_ALLOWED`, `REQUEST_COOLDOWN`, `DATE_OVERLAP`, `TOUR_FULL`, `RECRUITMENT_CLOSED`, `TOUR_SUSPENDED`,
`REQUESTER_NOT_ELIGIBLE`, `POLICY_NOT_MET`, `TOUR_LIMIT_REACHED`, `CHAT_LOCKED`, `MODULE_LOCKED`,
`TOUR_LEDGER_USES_TOUR_MEMBERSHIP`, `TRANSITION_NOT_ALLOWED` (422), `INVALID_TRANSITION` (409), `ACCOUNT_RESTRICTED`.
Every code has Bangla and English text. C-01 moves shape validation to Pydantic models; business rules stay in services.

---

## 9. Security and Abuse Prevention

| Control                         | Implementation                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------- |
| Hidden existence                | 404 for every gate failure before membership                                                       |
| Rate limits (config)            | `tours_active_per_user` 3, `tours_drafts_per_user` 5, `tours_publish_per_day` 3, `tour_requests_pending_total` 10, `tour_requests_per_day` 20, `tour_code_failures_per_hour` 10, `tour_people_cards_per_day` 100, `tour_invitations_per_day` 10, `tour_chat_messages_per_minute` 30 |
| Abuse signals                   | `abuse_signals` rows (code guessing, mass requests); shown to staff                                |
| Personal data                   | `fieldcrypt.seal` with row-bound associated data for companions, contacts, notes                   |
| Staff access                    | Report-scoped context or 60-minute break-glass, audited, organisers told                          |
| Two-person rule                 | Cancelling a confirmed tour needs a second staff member                                            |
| WebSocket                       | Cookie auth plus Origin allow-list; membership re-checked; revoke on removal                       |
| Content                         | Text cleaned; links shown as plain text by clients                                                 |
| Database                        | Row-level security on every table; API role only                                                   |

Proposed: invite-link tokens stored as HMAC only; booking `reference` pattern check (AC-TM-19); per-IP limits on
`/trips/join/{token}`.

---

## 10. Background Processing, Notifications and Media

- Scheduler: section 7.2; B-03 makes it scale with due tours only.
- Notifications: outbox rules for 26 tour topics; email for critical topics; SSE for live counters. Proposed: Web Push
  worker sending to `push_subscriptions` for `tour.sos`, `tour.confirmed`, `tour.cancelled`, `tour.checkin_requested`
  with VAPID keys from the environment.
- Media: chat media (VUI 14.3) is not built. When built, reuse the review media pattern in `app/media.py` (presigned
  upload to `quarantine/`, server validation, `processed/` copy, metadata stripping) with a tour-scoped bucket prefix;
  no new storage service.

---

## 11. Caching and Query Optimisation

1. Keep `no-store` on responses (private data).
2. Per-request memo of the viewer and preferences (search calls them repeatedly).
3. B-02: batch-load tour destinations and member counts for a page of cards in two queries.
4. Destinations and advisories in summaries: reuse the destination module's cached reads.
5. Chat history pages by `seq` (already keyset).

---

## 12. Scalability and Observability

- **Scale path:** modular monolith first (VUA 1.5). Chat is the first part to split into its own process if socket
  count requires; Redis pub/sub already decouples instances.
- **Targets:** NFR-TM-01, NFR-TM-03, NFR-TM-12 in TM 10.
- **Observability:** structured logs with `request_id`; audit for every state change; ops counters for abuse signals;
  Proposed counters: active sockets, fan-out latency, scheduler job duration and rows, search latency, legacy-route
  calls (L-01).

---

## 13. External Services

| Service                 | Use                                     | State                          |
| ----------------------- | --------------------------------------- | ------------------------------ |
| Supabase Postgres, Auth, Storage | Data, identity, evidence and media | In use                        |
| Upstash Redis           | Rate limits, counters, chat fan-out     | In use                         |
| Gmail SMTP              | Email notifications                     | In use                         |
| SMS gateway             | Phone OTP                               | **Missing** (L-02)             |
| KMS or Vault            | Envelope keys                           | **Missing** (L-03)             |
| Web Push (VAPID)        | Push notifications                      | Proposed (R3)                  |
| Google Places           | Live places in the planner              | Implemented; no key configured |
| LLM provider            | AI assistant                            | Proposed (TM-D6)               |

---

## 14. Testing and Reliability

Existing: `tests/test_tours.py` (7 tests: AC-01, creation idempotency, AC-04, AC-06, AC-13 with suspend and restore,
permission matrix, reports to the staff queue), plus tour paths in `test_verification_application.py`,
`test_ledgers_api.py`, `test_account_deletion.py`, `test_audit_log.py`.

Required before production flags go on:

| Test                                                                     | Criterion            |
| ------------------------------------------------------------------------ | -------------------- |
| 20 concurrent approvals against 5 seats (threads, real PostgreSQL)       | AC-07                |
| At Risk and deadline transitions with a frozen clock                     | AC-08, AC-09         |
| Request limits, overlap, cooldown, blocks                                | AC-10, AC-11         |
| Code throttling                                                          | AC-12                |
| WebSocket: removed member stops receiving within 5 s; 10 offline sends deliver once in order | AC-14, AC-15 |
| Safety reveal windows and purge                                          | AC-17                |
| Every Find Tours filter (after B-01)                                     | AC-TM-06             |
| Scheduler selects only due tours (after B-03)                            | NFR-TM-12            |
| Load: 100 concurrent users on search, workspace and chat                 | NFR-TM-01, NFR-TM-03 |

---

## 15. Implementation Readiness

Every backend feature in TM section 4.

| Module / Feature | Current Status | Already Prepared | Remaining Work | Dependencies | Completion Criteria |
|---|---|---|---|---|---|
| TM-F01 Access gate | Implemented | `policy.access`, `access_state` | Guest explainer needs no backend | Production flags | AC-01, AC-02 tests pass (exist for AC-01) |
| TM-F02 Dashboard | Implemented | `service.dashboard` | None | None | Response fields documented in API.md |
| TM-F03 Preferences | Implemented | `search` preferences | Pydantic schema (C-01) | None | OpenAPI shows the schema |
| TM-F04 Create and publish | Implemented | `create_draft`, `update_draft`, `publish` | Pydantic schemas; `expected_version` body support (C-02); budget basis (B-04) | TM-D8, TM-D14 | AC-03 tests per rule |
| TM-F05 Policies | Implemented | `policy.eligible`, attributes | None | None | AC-04 test exists |
| TM-F06 Lifecycle and scheduler | Implemented | `apply_due`, `settle`, jobs | B-03 due-only selection and indexes; tests | None | AC-08, AC-09 tests; job runtime under 1 s at 10,000 tours |
| TM-F07 Requests and approval | Implemented | Locked approval, idempotency | Concurrency test | None | AC-07, AC-10, AC-11 tests |
| TM-F08 Find Tours | Partial | Score, filters in service | B-01 route filters; B-02 batching and paging | None | AC-TM-06; p95 under 400 ms with 2,000 recruiting tours |
| TM-F09 Codes and links | Implemented | Code alphabet, throttle, regenerate | AC-12 test | None | AC-12, AC-13 tests |
| TM-F10 Workspace Overview, Tourmates | Implemented | `workspace_view`, member routes | None | None | Response documented |
| TM-F11 Itinerary | Implemented | `workspace.py` | `place_id` (R2) | TM-D5 | Suggest, accept, reject tests |
| TM-F12 Chat | Implemented | REST, WebSocket, Redis fan-out | Socket tests | None | AC-14, AC-15 tests |
| TM-F13 Budget (ledger) | Implemented | `tour_link.py`, `GET /budget` | Remove legacy routes and tables (L-01) | One release with zero calls | Legacy routes return 410, then removed |
| TM-F14 Safety | Implemented | `safety.py`, purge job | AC-17 test | KMS (L-03) for production | AC-17 test |
| TM-F15 Find People and invitations | Implemented | `search.find_people`, `invitations.py` | C-04 gate split | TM-D4 | Invitations work with `tours_people` off |
| TM-F16 Organiser controls | Implemented | Role, transfer, recruitment, minimum, code routes | Tests for each | None | One test per route |
| TM-F17 Change notice | Implemented | `tour_changes`, `change_window_until` | None | None | Leave within window recorded as "Plan changed" |
| TM-F18 Reports, blocks, Tour Operations | Implemented | `reports.py`, `tour_ops.py`, staff routes | Blocks gate (C-03) | Community D-03 | Report-to-resolve test exists |
| TM-F19 Notifications | Implemented | 26 topics, rules, templates | None for R0 | None | Each topic has a rule and bn/en template (exists) |
| TM-F20 Private trips | Proposed | Tour tables, ledger standalone pattern | `tours.mode`, invite links, private gate, routes in 5.6 | TM-D1 | AC-TM-11, AC-TM-12 tests |
| TM-F21 Estimate in trip | Proposed | Planner engine and `TripBrief` snapshot pattern | `trip_estimates`, routes | TM-D2 | AC-TM-13 test |
| TM-F22 Date poll | Proposed | Key-change machinery | Poll tables, routes, apply through `update_draft` | None | AC-TM-14 test |
| TM-F23 Bookings | Proposed | None | Table, routes, pattern check | TM-D10 | AC-TM-19 test |
| TM-F24 Checklist | Proposed | None | Table, routes | TM-D12 | CRUD tests with permissions |
| TM-F25 Places | Proposed | Destination coordinates; guide items (no coordinates) | `places` table, staff maintenance, pack inclusion | TM-D5 | AC-TM-15 |
| TM-F26 Post-trip loop | Specified | `tour.completed` topic | Post-trip notification with three links | None | AC-TM-17 |
| TM-F27 Web Push | Proposed | Outbox, rules | Subscriptions, worker, VAPID | None | AC-TM-18 |
| TM-F28 Chat media and polls | Specified | Review media pipeline | Tour media prefix, message kinds | None | VUI 14.3 limits enforced server-side |
| TM-F29 AI assistant | Proposed | Planner and destination services usable as tools | Provider adapter, tool layer, limits | TM-D6 | Defined after TM-D6 |
| TM-F30 Hosted tours | Proposed | None | With Vendors (step 13) | TM-D9 | Defined with Vendors |
| TM-F31 Booking links | Proposed | None | Provider list as data | TM-D9, TM-D12 | Links validated as https |
| TM-F32 Calendar export | Specified | Dates in Asia/Dhaka | `.ics` route | None | AC-TM-20 |
| Cross-cutting: typed contracts | Partial | OpenAPI export and guards | C-01 schemas; API.md section 10 shapes | None | OpenAPI lists request and response bodies for every tour route |
| Cross-cutting: production readiness | Partial | Flags, CI | SMS (L-02), KMS and scanning (L-03) | Providers | Flags on in production with these done |

### 15.1 Work to reach 100% for R0

1. B-01 search route filters, with tests.
2. C-01 Pydantic request and response models for tour routes; regenerate OpenAPI; add shapes to API.md section 10.
3. C-02 accept `expected_version` in the `PATCH` body alongside `If-Match`.
4. C-04 move invitation routes to the `tours_core` gate.
5. B-03 due-only scheduler selection with partial indexes (migration `0030`).
6. B-02 batch loading in search.
7. Tests in section 14.
8. L-01 count legacy route calls; plan removal.
