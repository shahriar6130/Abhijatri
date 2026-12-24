# Fix TourMate's correctness bugs before adding features

All ten defects listed in the backend spec (C-01 to C-04, B-01 to B-05, L-01) exist in `backend/app/tours/`. The code review also found several worse bugs that the spec never lists. The worst is in the idempotency layer: some requests commit partway through, so a retry that should fail with an error is instead replayed as a false `200 {}`. Next, `PATCH /tours/{id}` edits the tour without locking it, so two edits sent with the same `If-Match` version can both succeed and one overwrites the other. The 24-hour At Risk cancellation warning can never fire. The scheduler picks an arbitrary 1,000 tours each tick and holds their row locks until the tick ends, and the 30-day safety-data purge can starve indefinitely, which breaks a privacy commitment. Behind these sits a test gap. `test_tours.py` has only 7 tests, 6 of them were skipped locally because no PostgreSQL was running, and there is no clock that tests can control, so none of the lifecycle, concurrency or filter acceptance criteria is checked by a test. Of the 13 proposed features (TM-F20 to TM-F32), seven can be built now on existing code: .ics export, the post-trip loop, the date poll, chat polls, the in-trip estimate, bookings and the checklist. Web Push needs VAPID keys. Chat media can use the existing Supabase Storage but first needs an 8 MB or 10 MB size decision. Private trips, places, the AI assistant, hosted tours and booking links wait on owner decisions TM-D1, D5, D6 and D9. The recommended order is: build the test harness and a clock tests can control first; then fix data-integrity bugs; then type the API contract; then fix scale; and only then add features, each with a test that fails if its lock or guard is removed.

> **How this was checked.** Every code fact below comes from reading the code, not from running it. The integration suite could not run because no PostgreSQL was available locally. Code links are relative to this report's folder, so `../backend/...` points into the repository.

## All ten documented defects are real, and three are worse than the spec says

Every documented defect was confirmed in the code. For four of them (C-01, C-03, C-04 and B-03), the code is worse than the spec says.

| ID | Verdict | What the code actually does | Beyond what the spec records |
|---|---|---|---|
| C-01 untyped bodies | Confirmed | About 35 member writes and 8 staff writes take `body: dict[str, Any]` | Missing or malformed fields cause **500, not 422**. `bool("false")` is `True` for nine flags. |
| C-02 `If-Match` only | Confirmed | `If-Match` is optional; without it the edit is unconditional. `STALE_VERSION` has no `details.current`. | A weak ETag such as `W/"3"` cannot be parsed. **The edit takes no row lock.** |
| C-03 blocks gated by Tours | Confirmed | `/me/blocks` requires the `tours_core` flag, a verified member and age 18+ | Community writes the **same `user_blocks` table** under a different gate. The spec (TB 5.2) documents the wrong response shape. |
| C-04 invitations on `tours_people` | Confirmed and worse | All four invitation routes require the `tours_people` flag | The dashboard lists invitations that the user then cannot open (404). A route behind a sub-flag never checks `tours_core`. |
| B-01 Find Tours filters | Confirmed | The route sends `activity`; the service reads `activities`. Six filters are not exposed. | Bad dates or UUIDs give 500. `q` does not escape `%`. There is no region filter. |
| B-02 candidate loading | Confirmed | Up to 500 tours are loaded in no particular order, then scored and sorted in Python, with N+1 queries | `total` never exceeds 500. Find People makes about 3,000 queries per request. |
| B-03 scheduler | Confirmed and worse | Each tick picks 1,000 tours in no particular order, with no "is it due" filter | Row locks last the whole tick. The **24 h warning never fires**. Suspended tours stay CONFIRMED forever. The safety purge can starve. |
| B-04 budget basis | Confirmed | Only a min and max integer are stored, with no basis | The card text and scoring hard-code "a day". |
| B-05 tests | Confirmed | 7 tests, all integration tests | No clock that tests can control; 6 of 7 were skipped locally. |
| L-01 legacy expenses | Confirmed | Three `deprecated=True` routes are still mounted | Nothing counts calls, so "remove after zero calls" cannot be measured. |

### Contract defects turn bad input into server errors

**C-01: request bodies are untyped.** About 35 member routes and 8 staff routes read `body: dict[str, Any]` and parse fields by hand. The catch-all error handler turns any unhandled exception into `500 INTERNAL_ERROR` ([errors.py:321-323](../backend/app/errors.py)), so a missing or malformed field becomes a server error. Examples include `int(body["min_members"])`, `uuid.UUID(str(body["member_id"]))`, `body["invitee_id"]` and `body["client_msg_id"]` ([routes.py:341, 367, 391, 550](../backend/app/tours/routes.py)), and staff `body["report_id"]` and `int(body.get("days") or 7)` ([admin_routes.py:45, 87, 92](../backend/app/tours/admin_routes.py)). The same pattern sits deeper in the services, for example `int(body[field])` in `service.py:196` and `put_preferences` in `search.py:87`.

Flags are worse. `bool(body.get(...))` turns any non-empty string into `True`, so a client sending `"accept_rules": "false"` or `"muted": "false"` gets the opposite of what it asked for ([routes.py:259-590](../backend/app/tours/routes.py)).

The fix already exists elsewhere in the codebase. Ledgers and community declare a `_Body(BaseModel)` with `extra="forbid"`, `StrictStr`, `StrictBool`, `StrictInt` and `Literal` enums ([ledgers/schemas.py:19-20](../backend/app/ledgers/schemas.py), [community/schemas.py:48-81](../backend/app/community/schemas.py)). The shared handler already maps Pydantic errors to `VALIDATION_FAILED` with stable codes such as `UNKNOWN_FIELD`, `INVALID_UUID` and `INVALID_VALUE` ([errors.py:160-180, 298-300](../backend/app/errors.py)).

**C-02: version checking differs from the rest of the API.** On `PATCH /tours/{id}` the version check runs only when an `If-Match` header is sent. Ledgers instead take `expected_version` in the body and return `STALE_VERSION` with `details={"current": …}` ([ledgers/service.py:192](../backend/app/ledgers/service.py)). The tour check at [service.py:286-287](../backend/app/tours/service.py) gives no current version.

The more serious problem is underneath. `update_draft` compares versions and changes the tour without calling `policy.locked_tour`. Two concurrent PATCH requests carrying the same version can both pass the check and both write, so one silently overwrites the other ([service.py:259-293](../backend/app/tours/service.py)). Adding `expected_version` alone does not fix this lost update.

**C-03: blocking is gated by Tours.** The block routes go through `policy.access` with the `tours_core` gate, which requires a verified member aged 18 or over and returns 404 to everyone else ([policy.py:124-131](../backend/app/tours/policy.py)). Community writes the same `user_blocks` table under its own gate: the `community` flag plus `VERIFICATION_REQUIRED`, with no age check ([community/policy.py:208-210](../backend/app/community/policy.py)). It also inserts in a race-safe way with `ON CONFLICT DO NOTHING` ([community/blocks.py:53](../backend/app/community/blocks.py)), while Tours reads first and then inserts.

The result is that an under-18 or unverified member can block someone only through Community, and only while the community flag is on. That is a safety gap, not a convenience issue. The spec also documents `{ok}` as the tour block response, but the code returns `{blocked: bool}` ([reports.py:50, 58](../backend/app/tours/reports.py)).

**C-04: invitations hang off the wrong flag.** The spec understates this one in two ways. First, the dashboard, which runs under `tours_core`, lists pending invitations whether or not `tours_people` is on ([service.py:1155](../backend/app/tours/service.py)). With `tours_people` off, members see invitations that return 404 when they try to open, accept or decline them. Second, `policy.access(..., "tours_people")` checks only the flag it is given ([policy.py:124-131](../backend/app/tours/policy.py)). Turning off `tours_core` in production therefore still leaves people search, chat, safety, budget and invitations reachable.

The spec's impact line ("disables invitations from codes and links") is also wrong: codes and links go through `by-code` and `requests` routes, which use `tours_core`.

**Other mismatches between the code and spec sections TB 5.2 and 5.3.**
- Every documented path exists in the code, and every code path is documented.
- Reports accept only `TOUR, MEMBER, REQUEST, INVITATION, REMOVAL` as subject kinds, not `MESSAGE` or `SAFETY` ([reports.py:17](../backend/app/tours/reports.py)).
- Reports return only `{id, state}`.
- The check-in answer route takes no body.
- The real error body is wrapped in `"error"` ([errors.py:251](../backend/app/errors.py)), which TB 5.1 does not show.
- The OpenAPI guard test checks only that each route path appears in `API.md`, not the request or response shapes ([test_openapi_contract.py](../backend/tests/test_openapi_contract.py)).

### Behaviour defects hide tours, flood the database and drop warnings

**B-01: Find Tours drops most filters.** The route builds `filters["activity"]`, but `search.find_tours` reads `filters.get("activities")`, so the activity filter does nothing ([routes.py:152-174](../backend/app/tours/routes.py), [search.py:290-291](../backend/app/tours/search.py)). The service already supports `budget_min`, `budget_max`, `size`, `starts_within`, `seats_left` and `q`, but the route never passes them on. VUI 10.1 needs all of them ([Verified Users Interface.md:413-433](../Docs/Features/Verified%20Users%20Interface.md)). Dates and destination ids reach PostgreSQL as raw strings, so a bad value is a `DataError` and a 500. The title search `q` does not escape `%` or `_`. The service has no region filter, although VUI asks for "destination or region".

**B-02: Find Tours scores in Python.** The service runs `statement.limit(500)` with no `ORDER BY`, so above 500 eligible tours the candidate set is arbitrary and the best matches can vanish ([search.py:304](../backend/app/tours/search.py)). It then filters, scores, sorts and pages in Python. It also runs one `_main_destination` query per candidate and another destinations query per card, so `total` can never exceed 500. The dashboard runs all of this to show three suggestions on every load ([service.py:1101-1160](../backend/app/tours/service.py)). Find People costs about eight queries per person over 400 rows, roughly 3,000 queries per request ([search.py:374-426](../backend/app/tours/search.py)). The spec's target is p95 under 400 ms at 2,000 recruiting tours ([Tourmate-Backend.md:516](../Docs/Backend/Tourmate-Backend.md)). Nobody has measured it.

**B-03: the scheduler is the most damaged component.** `jobs.transitions` runs `select(Tour.id).where(lifecycle IN …).limit(1000)` with no "is it due" filter and no ordering ([jobs.py:452-460](../backend/app/tours/jobs.py)). Once more than 1,000 live or finished tours exist, a tour that is due can go unprocessed indefinitely. `run_once` runs every job inside one transaction, using savepoints, and commits once at the end ([scheduler.py:39-55](../backend/app/scheduler.py)). Up to 1,000 `FOR UPDATE` row locks are therefore held across every later job, and API writers that call the blocking `policy.locked_tour` wait for them.

Inside `apply_due` ([service.py:847-893](../backend/app/tours/service.py)) there are three more bugs:
- **The 24-hour warning never fires.** The loop `for hours in (48, 24): if at >= cancel_at - hours: emit(hours); break` always matches 48 first, because whenever the 24-hour condition is true the 48-hour one is too.
- **The 48-hour warning repeats.** Its dedupe key includes `tour.version`, so it is sent again after any join, leave or edit.
- **Suspended tours get stuck.** A CONFIRMED tour that is suspended on its start date never moves forward and is re-read every tick, forever.

The safety purge in `safety.purge_due` ([safety.py:276-297](../backend/app/tours/safety.py)) has the same starvation problem. It takes the first 100 finished tours in no order, then skips those not yet 30 days past their end. With more than 100 recent tours, sealed emergency contacts are never purged, which breaks AC-17. None of the columns these jobs depend on has an index: there is no index on `recruit_deadline`, `end_date`, `completed_at`, `cancelled_at` or `safety_purged_at` ([models.py:84-95](../backend/app/tours/models.py)).

**B-04: the budget has no basis.** Budgets are stored as `budget_min_bdt` and `budget_max_bdt` with no basis column ([models.py:89, 117-118](../backend/app/tours/models.py)). CS-05 makes "per person per day" the default and lets the creator choose "per person per trip" or "group per trip" ([Cost-Splitter-System-Design.md:46, 103](../Docs/Features/Cost-Splitter-System-Design.md)). Scoring and the card text assume "a day" ([search.py:188-197](../backend/app/tours/search.py)).

**B-05: the tests cannot reach the lifecycle.** `policy.now()` returns `datetime.now(UTC)`. Every service module imports `now` by name ([service.py:43](../backend/app/tours/service.py), [chat.py:34](../backend/app/tours/chat.py)), so patching `policy.now` in a test has no effect on them. The test fixture `draft_body` uses `date.today()` (the host's date) rather than the Dhaka date, so boundary tests become flaky between 18:00 and 24:00 UTC ([test_tours.py:59-61](../backend/tests/test_tours.py)).

These acceptance criteria have no test at all:
- From VUI: AC-02, AC-03, AC-05, AC-07 to AC-12 and AC-14 to AC-17.
- From the TourMate spec: AC-TM-04, AC-TM-06, AC-TM-07, AC-TM-08, AC-TM-14 and AC-TM-17.

**L-01: legacy expense routes have no usage counter.** The three deprecated expense routes are still mounted and forward to `ledgers/legacy.py` ([routes.py:453-480](../backend/app/tours/routes.py)). They have no counter and send no `Deprecation` or `Sunset` header, so the spec's exit condition ("remove after a release with zero calls") cannot be checked.

## Eight undocumented bugs outrank most of the listed ones

The code review found defects that the spec does not track. Several matter more than anything on the official list, because they corrupt state or lie to clients rather than just being slow or untidy.

| Severity | Bug | Evidence | Fix |
|---|---|---|---|
| Critical | **A retry after an error is replayed as success.** `_idempotent` inserts a placeholder `200 {}` row. `invitations.accept` and `settle` (reached through `_tour()` in `request_join`) call `session.commit()` inside the work and then raise. The placeholder is committed, and a retry with the same key replays `200 {}`. | [idempotency.py:206-228](../backend/app/idempotency.py), [invitations.py:125-135](../backend/app/tours/invitations.py), [service.py:896-902](../backend/app/tours/service.py) | Never commit inside idempotent work. Call `_tour()` before `idem.begin`, as `approve_request` already does. Record the error with `finish_json` before committing. |
| Critical | **PATCH can lose an update.** `update_draft` takes no row lock, so the version check can pass for two requests at once. | [service.py:259-293](../backend/app/tours/service.py) | Call `policy.locked_tour` at the top, as every other writer does. |
| High | **A live edit can cancel the tour by mistake.** Changing `start_date` silently resets `recruit_deadline` to start minus 3 days, which may already be in the past. The next `settle` then cancels a RECRUITING tour. | [service.py:184-192](../backend/app/tours/service.py) | On live tours, refuse or keep a deadline that is already in the past. |
| High | **At Risk warnings are wrong.** The 24 h warning never fires, and the 48 h warning repeats after every version bump. | [service.py:861-864](../backend/app/tours/service.py) | Iterate `(24, 48)`, or pick the smallest threshold crossed. Key the dedupe on `start_date` instead of `version`. |
| High | **Requests and dashboards hold row locks.** `settle()` holds a `FOR UPDATE SKIP LOCKED` lock until the request ends, and the dashboard settles every tour it shows. | [service.py:896-902, 1101-1114](../backend/app/tours/service.py) | Check whether anything is due without a lock, and lock only when a change is needed. |
| Medium | **Accepting an invitation leaves a pending request open.** The open request still counts toward the 10-request limit, and approving it later fails with `ALREADY_MEMBER`. | [invitations.py:115-141](../backend/app/tours/invitations.py), [service.py:531-551](../backend/app/tours/service.py) | In `_join`, close the user's pending requests and invitations for that tour. |
| Medium | **Meeting times are 6 hours off.** A naive `meet_at` is stored as UTC. `recruit_deadline` already handles this correctly using `display_tz`. | [safety.py:184-188](../backend/app/tours/safety.py) | Attach Asia/Dhaka to naive times, or require an explicit offset. |
| Medium | **Chat state can be corrupted.** `mark_read` accepts a `seq` beyond `last_seq`. Delete and pin skip the `writable(tour)` check, so they work on read-only tours. The rate limit is counted before the channel lock is taken. | [chat.py:142-147, 203-232](../backend/app/tours/chat.py) | Clamp `seq` to `last_seq`, check `writable(tour)`, and count under the lock. |

There are also several smaller or latent issues:
- **An expired invitation is not saved as expired.** The `EXPIRED` state is set and then rolled back by the raise ([invitations.py:122-124](../backend/app/tours/invitations.py)), and only the scheduler repairs it later.
- **INACTIVE members would keep their seats.** `_end_membership` gives back seats only for ACTIVE members, so INACTIVE members would hold seats forever. Nothing writes `INACTIVE` yet, so this is latent ([service.py:682-692](../backend/app/tours/service.py)).
- **Account deletion may fail for tour creators.** It calls `leave()` on each open tour, and `leave()` raises `OWNER_MUST_TRANSFER` for a creator ([accounts/service.py:218-225](../backend/app/accounts/service.py)). This needs a test.
- **Adulthood is checked by birth year only.** This is a design limit of storing only the year, and it should be documented.
- **New error codes must be added to `CATALOGUE`.** Every new code, such as a version-conflict code, needs Bangla and English text there, or `ApiError` itself raises `ValueError` and the request becomes a 500 ([errors.py:183-203](../backend/app/errors.py)).

## Seven of thirteen proposed features can be built now, on code that already exists

The gap to TM-F20 to F32 is smaller than it looks, because most features reuse services that already exist. None of the owner decisions TM-D1 to TM-D14 is signed off; the TourMate doc header says "Nothing in this document is approved". The table below shows what each feature waits on.

| Feature | Status | Reuses | Main design point |
|---|---|---|---|
| F32 calendar export (.ics) | Buildable now | `start_instant`, `display_tz` | One all-day event with an exclusive end date. Members only. Send `no-store`. |
| F26 post-trip loop | Buildable now | `tour.completed` emit, notify registry, unique `(event_id, recipient, kind)` | Add `dedupe_key=f"tour.completed:{id}"`. One route to a post-trip panel. |
| F22 date poll | Buildable now | `update_draft` → `_key_change` (72 h window, system message) | Lock the tour, then the poll. Apply the winning dates through `update_draft` in the same transaction. |
| F28 chat polls | Buildable now | F22 poll tables with `kind='CHOICE'` | Extend `ck_chat_messages_kind`. |
| F21 in-trip estimate | Buildable now (TM-D2 recommendation) | `planner.service.calculate`, `briefs.recalculate` | `trip_estimates` snapshot. Itinerary edits mark it stale. |
| F23 bookings and F24 checklist | Buildable now (templates wait on TM-D12) | Ledger `ACCOUNT_NUMBER` regex | Move the payment-number check into a shared module. |
| F28 chat media | Buildable on Supabase Storage | `media.process_image`, `check_and_strip_video` | Decide 8 MB vs 10 MB. Tour-scoped storage prefix. Purge at archive. |
| F27 Web Push | Needs VAPID keys | `NotificationDelivery` is unique on `(notification_id, channel)` | `channel="push"`. Mark `skipped`/`no_provider` when there are no keys. |
| F20 private trips | Blocked by TM-D1 (and TM-D7) | `email_verified_at`, `_join`, `open_for_tour` | Four invariants must branch on `tours.mode`. |
| F25 places | Blocked by TM-D5 | Lat/long CHECK pattern | No verified place data exists. |
| F29 AI assistant | Blocked by TM-D6 and a provider | Planner tool functions | No LLM SDK, budget or data policy. |
| F30 hosted tours and F31 booking links | Blocked by TM-D9 and TM-D12 | `_https()` validator | Do not invent a provider list. |

Sources for the table: [proposed features in Tourmate.md §15](../Docs/Features/Tourmate.md), [Tourmate-Backend.md §4.4, 5.6, 15](../Docs/Backend/Tourmate-Backend.md).

**F20 private trips is the deepest change.** Four existing parts of the code assume every tour is an open tour:
- `policy.access` requires a verified member aged 18+.
- `recruit_deadline` is NOT NULL, and `ck_tours_deadline` requires it to be at least 24 h before the start.
- `_after_seats_change` auto-confirms the tour when the minimum is reached.
- `tour_link.viewer_allowed` requires a verified adult before showing a TOUR ledger.

Sources: [tours/models.py:72-160](../backend/app/tours/models.py), [service.py:593-627](../backend/app/tours/service.py), [ledgers/tour_link.py](../backend/app/ledgers/tour_link.py).

The least disruptive design adds `tours.mode` with a CHECK that `PRIVATE_TRIP` implies `INVITE_ONLY`, so private trips are never listed. It keeps `recruit_deadline` NOT NULL by setting it to start minus 24 h, and makes `apply_due` skip the deadline and At Risk branches for private trips. It also adds `'LINK'` to `joined_via`, a `policy.access_private` gate based on `User.email_verified_at` (which the standalone ledger already uses), and a variant of `viewer_allowed` that knows about private trips.

One point cannot be designed around. "Creator must be 18+" cannot be checked for a member who is only email-verified, because the birth year exists only in `verification_attributes`. TM-D1 must either accept a self-declared age or require identity verification for creators.

**Payment-number detection already exists.** F23 and F24 can reuse `ACCOUNT_NUMBER = re.compile(r"(?:\d[\s\-.]?){10}\d")`, applied after Bangla digits are translated to ASCII ([ledgers/service.py:67, 1468-1474](../backend/app/ledgers/service.py)). The workspace module already promises it "never stores payment account numbers" ([workspace.py:4](../backend/app/tours/workspace.py)). Reusing the regex makes AC-TM-19 consistent with the ledgers.

## Proven patterns exist for every fix, and the repo already has half of them

### Concurrency tests that would catch the bug

To test 20 concurrent approvals against 5 seats (AC-07) honestly, each worker needs its own real database connection. `FOR UPDATE` blocks only "writers and lockers to the same row" ([PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)). Two Python threads sharing one session would serialise in the client, not in PostgreSQL, and the test would prove nothing.

The repo already has the pattern in `test_restrictions.py`, which uses `ThreadPoolExecutor` with `threading.Barrier` ([test_restrictions.py:205-214](../backend/tests/test_restrictions.py)). Four details make the test meaningful:
- The engine pool must allow at least 20 connections. Otherwise threads queue in the pool instead of in PostgreSQL.
- The final check must use a fresh connection.
- Assert exactly five `ok` results, `seats_taken == max_members`, and one `tour.confirmed` outbox event.
- Run the test once with `with_for_update()` patched out and confirm it then fails. That proves the test can catch the bug.

PostgreSQL's rule for avoiding deadlocks is to "acquire locks on multiple objects in a consistent order" ([PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)). TourMate should always lock the tour first, then the request, invitation or link row.

### Time that tests can freeze, including inside SQL

Python time-freezing libraries such as time-machine (3.6.0, Python 3.11 or later; [PyPI](https://pypi.org/project/time-machine/)) cannot change the database's `now()`. The fix is a `tours/clock.py` module that code calls through the module (`clock.now()`), plus passing `now` into SQL as a bound parameter wherever a test depends on it. `apply_due(session, tour, moment)` and `run_once(sessions, now)` already accept a time. Only the helpers they call (`cancel`, `_expire_pending`, `_after_seats_change`, `system_message`) read the global clock.

The boundaries to test are the Dhaka midnight, which is 17:59:59Z and 18:00:00Z, and the last second of a tour's end day.

### Scheduler that selects only due tours

The current scheduler fails because it selects tours that are not due and keeps their locks. Two designs fix this.

The behaviour audit proposes OR-ing per-state due conditions (deadline passed, start within 3 days, end passed, archive after 90 days), each backed by a partial index in migration `0030_tours_due_indexes`. The best-practice notes prefer a single `next_due_at` column with one partial index, claimed with `FOR UPDATE SKIP LOCKED` in small batches. PostgreSQL documents `SKIP LOCKED` as suitable "to avoid lock contention with multiple consumers accessing a queue-like table" ([PostgreSQL: SELECT](https://www.postgresql.org/docs/current/sql-select.html)).

**Recommendation: start with the per-state conditions, written as a `UNION ALL` of one indexed, ordered and limited sub-select per state.** The reason is that a `next_due_at` column must be recomputed on every write that touches lifecycle, dates, At Risk status or suspension. Missing one of those writes recreates the starvation bug. The per-state version can be introduced without that risk. Move to `next_due_at` only if a benchmark shows it is needed.

Either way:
- Commit after each tour (or small batch), so a tick never holds 1,000 locks.
- Keep the singleton guard as `pg_try_advisory_xact_lock`. Transaction-scoped locks survive Supabase's transaction pooler, but session-level advisory locks do not ([Supabase: Connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres)).
- Put any `LIMIT` in a subquery, because PostgreSQL warns that with advisory-lock functions "the LIMIT is not guaranteed to be applied before the locking function is executed" ([PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)).
- Apply the same due-only rewrite to `safety.purge_due`, with an index on `end_date WHERE safety_purged_at IS NULL`.
- If production connects through the 6543 pooler, set psycopg's `prepare_threshold=None` ([psycopg: Prepared statements](https://www.psycopg.org/psycopg3/docs/advanced/prepare.html)).

### Paging: keyset where the order is stable, offset where it is not

Keyset pagination "uses a simple filter to only select what follows the entry we have seen last". It is faster than offset and does not drift when rows are added, but it cannot jump to an arbitrary page ([Use The Index, Luke](https://use-the-index-luke.com/no-offset)). It fits Find Tours' SOONEST sort on `(start_date, id)` and NEWEST sort on `(published_at, id)`. The existing `ix_tours_discovery (lifecycle, recruitment, start_date) WHERE suspended_at IS NULL` index already supports filtering in SQL ([models.py:93-95](../backend/app/tours/models.py)).

The cursor should be opaque base64url JSON that records its sort mode, so a cursor from one sort is rejected under another. Fetch `n+1` rows to compute `has_more`.

The BEST sort ranks by a score that changes and is computed in Python, so it cannot use keyset honestly. **Keep bounded offset for BEST**, and order the SQL candidate set deterministically by `start_date, id` so that "best of the soonest 500" is stable. Document that bound in the API contract.

The seat count can be pushed into SQL as `max_members - seats_taken`. All four sorts still need `func.count()` instead of `len(scored)`. Push the `must_no_smoking` check into SQL with `Tour.rules.contains(["NO_SMOKING"])`. Batch the destination lookups into one `IN` query, which removes about 2N queries.

### Typed bodies and version checks

FastAPI's `RequestValidationError` handler and `model_dump(exclude_unset=True)` for PATCH are the documented approach ([FastAPI: Handling Errors](https://fastapi.tiangolo.com/tutorial/handling-errors/), [FastAPI: Body updates](https://fastapi.tiangolo.com/tutorial/body-updates/)). The repo already uses both. A new `tours/schemas.py` should keep today's field names. Fields need case-normalising validators, because routes upper-case decline reasons and lower-case report reasons today. Bodies that services read field by field should be passed on as `model_dump(exclude_unset=True)`, so an omitted field stays distinguishable from an explicit `null`.

On versioning, the HTTP-standard approach is `ETag` plus required `If-Match`, with `412 Precondition Failed`. That claim could not be checked against RFC 9110 here, because the fetch failed. TM-D14 instead recommends accepting both for one release, then moving to body `expected_version` only ([Tourmate.md:644](../Docs/Features/Tourmate.md)).

**Follow TM-D14.** Ledgers and community already use body `expected_version` with `409 STALE_VERSION` and `details.current`, and one convention across modules is worth more to the frontend than HTTP purity. If both the header and the body field are sent and disagree, reject with 422. Mark `If-Match` as deprecated in OpenAPI.

Before turning on `extra="forbid"`, audit the payloads the frontend actually sends. Today the server ignores unknown fields; after the change it would reject them.

### Invite tokens, .ics export, Web Push and payment numbers

**Invite tokens.** OWASP requires tokens from a cryptographically secure generator, stored securely, expiring, invalidated after use, and protected against brute force by rate limiting. It also recommends `Referrer-Policy: no-referrer` on pages that carry the token ([OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)).
- Generate the token with `secrets.token_urlsafe(32)` and store only its HMAC-SHA256 under a unique index, as the spec says.
- Redeem in one atomic `UPDATE … WHERE revoked_at IS NULL AND expires_at > :now AND uses < max_uses RETURNING`, run after taking the tour lock, so two people cannot both take the last use.
- Return the same 404 for unknown, expired, revoked and used-up tokens, so the response does not reveal which case applies.
- Rate-limit per IP and per user.
- The spec's `POST /trips/join/{token}` puts the token in the URL path, where it ends up in access logs. Move it into the POST body, or scrub it from logs.

**.ics export.** For tours with dates only, emit an all-day event with `DTSTART;VALUE=DATE` and an exclusive `DTEND` (end date plus one day). Use a stable `UID` and set `SEQUENCE` to the tour version, so calendar apps pick up edits. Set `STATUS:CANCELLED` for cancelled tours. Lines must use CRLF and be folded at 75 octets. Octets, not characters, are what matter for Bangla text in UTF-8, so prefer the `icalendar` library over hand-written folding. These details come from general practice; RFC 5545 itself could not be fetched to confirm them.

**Web Push.** `pywebpush` uses `aes128gcm` by default, and "not all User Agents can decrypt 'aesgcm'". It raises `WebPushException` with `status_code` and `retry_after`. It also **mutates the `vapid_claims` dict** passed to it, so pass a fresh copy on every call ([pywebpush README](https://github.com/web-push-libs/pywebpush)).
- Send from the existing notification worker, using the same claim-and-lease pattern as email, and never inside a request transaction.
- Delete the subscription on 404 or 410. Retry with backoff on 429 or 5xx.
- Seal `p256dh` and `auth` with `fieldcrypt`.

**Payment numbers.** Bangladeshi mobile numbers are `01X` plus 8 digits (11 digits), or `+880 1X…` in international form, with prefixes 013 to 019 ([Wikipedia: Telephone numbers in Bangladesh](https://en.wikipedia.org/wiki/Telephone_numbers_in_Bangladesh)). bKash, Nagad and Rocket wallets are tied to these numbers. The existing ledger rule of 11 or more digits, allowing separators, already catches these and every card number.

A Luhn check on 13 to 19 digit runs would only make the check more precise; it would not catch anything new. The one real miss is 10-digit bank account numbers. A 10-digit run near a keyword (`account`, `a/c`, `হিসাব`, `বিকাশ`) can cover that. Before shipping, test the check against legitimate booking references, such as long train ticket numbers, so it does not refuse them.

## A six-phase plan, with tests that prove each fix

### Build order

The order follows one rule: fix whatever can corrupt data or mislead a client before anything that is only slow or untidy, and make tests possible before relying on them.

| Phase | Scope | Items | Exit criterion |
|---|---|---|---|
| **0: Test foundation** | Infrastructure | Start Postgres (`docker compose up -d postgres`), create `abhijatri_test`, and set `TEST_DATABASE_URL`. Add `tours/clock.py` and switch modules to call it through the module. Fix `draft_body` to use the Dhaka date. Add a helper that counts concurrent workers and queries. | All 7 existing tests run instead of being skipped. A frozen clock reaches `cancel`, `_expire_pending` and `system_message`. |
| **1: Data integrity (P0)** | Undocumented bugs, plus the locking half of C-02 | Stop commits inside idempotent work. Lock the tour in `update_draft`. Fix the live-edit deadline reset. Fix the 24 h warning and its dedupe key. Make transitions and `purge_due` select only due tours, with per-tour commits. Stop `settle` holding locks. Make `_join` close pending requests and invitations. Persist the expired state. | Regression tests for each bug, listed below, pass and fail when the guard is removed. |
| **2: Contract (P1)** | C-01, C-02, C-03, C-04, route mismatches, chat and time bugs | `tours/schemas.py` with Strict types. `expected_version` plus `details.current`. Invitations move to `tours_core`. Sub-flags require `tours_core`. Fix TB 5.2 block shapes now; change the gate after D-03. Clamp `mark_read` and add `writable` checks. Attach Dhaka time to `meet_at`. Regenerate OpenAPI. | No tour route returns 500 for bad input. `FEATURE_FLAGS=tours_core` alone keeps invitations working and returns 404 for `/people/search`. |
| **3: Scale (P1/P2)** | B-01, B-02, migration 0030 | Typed Find Tours queries, including `activities` as a list, region, escaped `q` and enums. Batched destination loads. SQL sort and count. Keyset for SOONEST and NEWEST. Cheaper dashboard suggestions. Batched Find People. Partial due indexes. | p95 under 400 ms at 2,000 recruiting tours. Scheduler under 1 s at 10,000 tours. |
| **4: Data model and cleanup** | B-04, L-01 | `budget_basis` column, normalised to per person per day before scoring. Legacy usage counter plus `Deprecation` and `Sunset` headers, then 410, then drop the tables in a separate destructive migration. | A release with zero legacy calls has been measured. |
| **5: Buildable features** | F32, F26, F22 and F28 polls, F21, F23 and F24, F28 media, F27 when keys exist | Each feature behind a flag (`tours_planning`, `tours_push`). New tables use RLS `_lock_down`, are additive and have a downgrade. | AC-TM-13, 14, 16, 17, 18, 19 and 20 are tested. |
| **6: Decision-gated** | F20 after TM-D1 and TM-D7, F25 after TM-D5, F29 to F31 after TM-D6, D9 and D12 | `tours.mode`, `trip_invite_links`, `access_private` | Upgrading a private trip to an open tour re-checks every member (AC-TM-12). |

Phase 1 deliberately comes before C-01. The typed-body change touches every write route and needs the frontend audit first, while the idempotency and lost-update fixes are small, local and urgent.

C-02 is split. Its lock belongs in Phase 1 because the lost update corrupts data; its contract half belongs in Phase 2.

Migrations follow the repo's convention: `0030` next, file stem equal to revision id, additive steps first, destructive steps in a separate migration ([Tourmate-Backend.md:177-181](../Docs/Backend/Tourmate-Backend.md)). Large index builds should use `CREATE INDEX CONCURRENTLY` inside an autocommit block.

### Test strategy

**Layer 1: pure unit tests (no database).** These run in every CI job and need no PostgreSQL:
- request model validation, checking the exact `field_errors` codes for strings such as `"false"`, non-integer `min_members` and unknown fields;
- the `apply_due` decision table under a frozen clock;
- At Risk thresholds: the 48 h warning, then the 24 h warning, each exactly once;
- cursor encode and decode, including rejection when the sort mode differs;
- the .ics generator: octet folding with Bangla titles, escaping, exclusive `DTEND`, and `STATUS:CANCELLED`;
- the payment-number check against a corpus of real-looking booking references, Bangla-digit phone numbers, `+880` forms and card numbers.

**Layer 2: PostgreSQL integration tests**, one or more per open acceptance criterion:
- under-18 access (AC-02);
- publish rules (AC-03);
- Invite only tours stay unlisted (AC-05);
- At Risk then cancel, and cancel at the deadline, each driven by `run_once(now=frozen)` (AC-08, AC-09);
- pending limits (AC-10);
- blocks in both directions across Tours and Community (AC-11);
- the code-guessing limit (AC-12);
- chat access for non-members, including over WebSocket (AC-14);
- offline delivery exactly once and in order (AC-15);
- contact sealing and the 30-day purge (AC-17);
- one Find Tours test per filter and per sort (AC-TM-06).

Every Phase 1 bug gets its own regression test:
- Retry `accept` with the same idempotency key after `TOUR_FULL`. Expect 409, not `200 {}`.
- Create 1,001 tours that are not due plus one that is due. One tick must process the due one.
- Create 101 recently finished tours plus one finished 31 days ago. The old one must be purged.
- Bump the version after the 48 h warning. Expect no second warning.
- Run an API write during a scheduler tick. It must complete without waiting for the tick to end.

**Layer 3: concurrency tests**, each using a Barrier and one connection per worker, each asserted from a fresh connection, and each run once with the lock removed to prove it fails:
- 20 approvals against 5 seats (AC-07);
- two PATCH requests with the same `expected_version`: exactly one succeeds and one gets `STALE_VERSION`;
- the last use of an invite link redeemed concurrently: exactly one success;
- concurrent block inserts on the shared table.

**Layer 4: contract and performance guards.**
- Snapshot test after every schema change. Because the snapshot test only checks paths, add a schema-shape test for the tour request models.
- A flag matrix test with `FEATURE_FLAGS=tours_core` alone.
- A query-count assertion, using an SQLAlchemy `before_cursor_execute` listener, that fails Find Tours or the dashboard if query count grows with result size. This catches N+1 regressions without needing benchmark hardware.
- Seeded benchmarks at 2,000 recruiting tours and 10,000 total tours for the NFR targets.

## Conclusion

The defects listed in the spec describe a TourMate that is slow and inconsistent. The code shows something more serious: the integrity guarantees the spec takes for granted are not true today. Idempotent writes can replay false successes, versioned edits can overwrite each other, and the scheduler can silently skip warnings, cancellations and privacy purges. All of these come from transaction handling: commits in the middle of a request, writers that take no lock, and one transaction stretched across a whole job. They are not separate feature bugs. So the most valuable single change is a codebase rule, enforced by the Phase 0 harness: a request commits once, every writer locks the tour first, and every job commits per item. Once that rule holds and tests cover it, most of the proposed features are wiring on top of existing services.

The main uncertainty is that nothing here was run. Every finding comes from reading the code, the performance targets have never been measured, and the HTTP, RFC 5545 and Web Push details rest on sources that could not all be fetched. The first Phase 0 run against a real database should reproduce the Phase 1 bugs as failing tests before any of them is fixed. Decision TM-D1 also needs an answer beyond "allow private trips": the system cannot prove a creator is 18 or over without identity verification, and that is a product and legal choice, not an engineering one.
