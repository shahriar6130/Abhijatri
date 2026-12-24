# TourMate backend: behaviour, scale and test-coverage defects (code audit)

All sources are local files. Paths are relative to `/home/muhtasim/Desktop/CSE 3102 LAB/Abhijatri/`. Line numbers are from the files as read on 2026-12-21. No code was changed.

## B-01: Find Tours route vs `search.find_tours` filters

### Takeaway
CONFIRMED. The route (`routes.py:152-174`) accepts `activity` (singular) and drops `budget_min`, `budget_max`, `size`, `starts_within`, `seats_left` and `q`. The service supports all of these, but it reads `activities` (plural). So the activity filter is silently ignored and six VUI 10.1 filters cannot be reached. The route also does no type validation, so a bad date or UUID causes a 500.

### Cited Findings
- The route takes these query parameters: `destination, date_from, date_to, policy (alias), style, pace, activity, status, departure_city, sort, limit (1-50), offset`. It builds `filters` with the key `"activity"`. — [backend/app/tours/routes.py:152-174](backend/app/tours/routes.py)
- The service reads `filters.get("activities")` and applies `Tour.activities.overlap(list(...))`. The `"activity"` key is never read, so the filter has no effect. If a bare string were passed as `activities`, `list("HIKING")` would split it into characters. The route must pass a list. — [backend/app/tours/search.py:290-291](backend/app/tours/search.py)
- What the service supports, and how it applies each filter:
  - `destination` is an exact destination id, via an EXISTS on `tour_destinations` (`search.py:267-268`).
  - `date_from` filters on `end_date >= from`, and `date_to` on `start_date <= to`. These are overlap semantics (`:269-272`).
  - `budget_max` keeps tours where `budget_min_bdt` is NULL or `<= max`. `budget_min` keeps tours where `budget_max_bdt` is NULL or `>= min`. This is overlap semantics, and tours with no budget always pass (`:273-276`).
  - `size`: SMALL is `max_members <= 5`, MEDIUM is 6-12 and LARGE is `>= 13` (`:277-283`).
  - `policy`, `style` and `pace` are equality filters (`:284-289`). `status` is RECRUITING or CONFIRMED (`:292-295`).
  - `starts_within` is `start_date <= dhaka_today + N days` (`:296-297`). `seats_left` is `max_members - seats_taken >= N` (`:298-299`).
  - `departure_city` is a case-insensitive equality match (`:300-301`). `q` is an ILIKE on the title only, with no escaping of `%` and `_` (`:302-303`).
  - `sort` is BEST, SOONEST, SEATS or NEWEST (`:315-323`). — [backend/app/tours/search.py](backend/app/tours/search.py)
- VUI 10.1 lists these filters: destination or region, dates (from/to plus "Flexible"), budget per person, group size (Small ≤5 / Medium 6-12 / Large 13-30), access policy, style and pace, activities, status, starts within (7/14/30/60), seats left (≥1/2/4) and departure city. Sorts are Best, Soonest, Seats and Newest. Pages hold 20 items. — [Docs/Features/Verified Users Interface.md:413-433](Docs/Features/Verified%20Users%20Interface.md)
- The backend spec records the same defect and documents `activity` as "ignored, B-01". — [Docs/Backend/Tourmate-Backend.md:93, 240](Docs/Backend/Tourmate-Backend.md)
- `date_from` and `date_to` are passed through as raw strings and compared against a `Date` column. `destination` is a raw string compared against a UUID column. Bad values reach PostgreSQL as DataError (500), not 422. `policy`, `style`, `pace`, `status`, `size` and `sort` are not checked against their enums: an unknown value returns an empty result or falls back to BEST without any error. — [routes.py:156-173](backend/app/tours/routes.py), [search.py:267-303](backend/app/tours/search.py)

### Inferences
- **Fix, route side:**
  - Add the query params `activity` / `activities` as `list[str] = Query(None)` (accept the repeated `activity=` form too), plus `budget_min` and `budget_max` (int, 0-1,000,000), `size` (enum SMALL/MEDIUM/LARGE), `starts_within` (`Literal[7,14,30,60]`), `seats_left` (`Literal[1,2,4]`), `q` (str, max 80) and `region`.
  - Type `date_from` and `date_to` as `date`, and `destination` as `uuid.UUID`, so FastAPI returns 422 for bad values.
  - Validate `policy`, `style`, `pace`, `status` and `sort` against their enums.
  - Map everything to the service keys (`activities` as a list).
- **Fix, service side:**
  - Escape `%` and `_` in `q`.
  - Add a region filter: `Destination.region_en`, or division via `search.division_of_destination`. Today only a destination id works, while VUI asks for "Destination or region".
  - Add a "Flexible dates" filter. Today it would mean "no date filter", so the UI can simply omit dates, but this needs to be stated.
  - Validate `budget_min <= budget_max`.
- The "budget per person" meaning depends on B-04 (the basis is not stored).
- Missing in both route and service: region filter, "Flexible" dates, and enum validation. Present in the service but not the route: budget_min, budget_max, size, starts_within, seats_left, q, and activities (key mismatch).

### Gaps
- No HTTP test exercises any Find Tours filter (see B-05). The defect was confirmed by reading the code only, not by running it.

## B-02: Find Tours candidate loading, scoring, sorting and N+1 queries

### Takeaway
CONFIRMED. Find Tours loads up to 500 unordered candidates, then filters, scores, sorts and pages them in Python. It runs one `_main_destination` query per candidate and one `tour_destinations` query per card on the page. Results beyond the arbitrary 500 are never seen, and `total` is capped at 500. The dashboard calls the whole thing on every load.

### Cited Findings
- `candidates = list(session.scalars(statement.limit(500)))`. There is no ORDER BY before the LIMIT, so the 500 are an arbitrary subset. With more than 500 eligible tours, the result is nondeterministic and the best matches may be missing. — [search.py:304](backend/app/tours/search.py)
- The `must_no_smoking` hard filter runs in Python after the LIMIT (`:310-311`), so pages can be short. — [search.py:309-314](backend/app/tours/search.py)
- In the per-candidate loop, `_main_destination(session, tour.id)` is one SELECT per tour (`:223-225`, `:312`). The page then calls `service.card(session, tour)` per item, and each call runs `tour_destinations` again (`service.py:917-923`, `:953`). `preferences_completion` does another `session.get`. — [search.py:312-329](backend/app/tours/search.py), [service.py:948-970](backend/app/tours/service.py)
- Sorting happens in Python: SOONEST by `start_date`, SEATS by seats left, NEWEST by `published_at`/`created_at`, and BEST by score with the earlier start date as tie-break. `total = len(scored)` and `next_offset` are computed from the capped list. — [search.py:315-330](backend/app/tours/search.py)
- `service.dashboard` calls `search.find_tours(session, viewer, {}, limit=3)` on every dashboard load, which scores up to 500 tours to show 3. The dashboard also runs, per tour row: `settle()` (FOR UPDATE plus a possible commit), `card()`, `chat.unread()` (2 gets) and a pending-count query. — [service.py:1101-1160](backend/app/tours/service.py)
- `invitations.mine` and `request_for_organiser` also run `card`/`score_for` per row, which runs `_main_destination` again. That is N+1 as well. — [invitations.py:94-102](backend/app/tours/invitations.py), [service.py:1075-1098](backend/app/tours/service.py)
- `find_people` scans 400 rows and, per row, calls `is_verified_member`, `viewer_for` (about 4 queries), a destinations SELECT, a completed-tours COUNT and `_main_destination`. That comes to roughly 8 queries per person, up to about 3,000 queries per request. — [search.py:374-426](backend/app/tours/search.py)
- The spec's target is p95 under 400 ms with 2,000 recruiting tours, and paging beyond 20 (AC-TM-06). — [Tourmate-Backend.md:516](Docs/Backend/Tourmate-Backend.md), [Docs/Features/Tourmate.md:580](Docs/Features/Tourmate.md)

### Inferences
- **Feasible batching:**
  1. After the SQL hard filters, load `(tour_id, position, Destination)` for all candidate ids in one query: `select(TourDestination.tour_id, Destination).join(...).where(TourDestination.tour_id.in_(ids)).order_by(tour_id, position)`. Group the rows in Python. This gives `main` and `all_ids` for scoring and the destinations list for `card`, replacing about 2N queries with 1.
  2. Change `card()` to accept a pre-loaded `destinations` argument.
  3. Push `must_no_smoking` into SQL: `Tour.rules.any("NO_SMOKING")`, or `Tour.rules.contains(["NO_SMOKING"])` (ARRAY).
  4. For the SOONEST, SEATS and NEWEST sorts, do ORDER BY plus LIMIT/OFFSET (or keyset on `(start_date, id)`) in SQL and count with `func.count()`. Only BEST needs Python scoring. Bound it by ordering the candidate SQL by `start_date` with a deterministic tie-break, and keep the 500 cap with a documented "best of the soonest 500".
  5. On the dashboard, use a cheaper "suggested" query, or cache it.
  6. For `find_people`, batch `verification`/`sanction` lookups with IN queries.
- The existing indexes `ix_tours_discovery (lifecycle, recruitment, start_date) WHERE suspended_at IS NULL` and the GIN index on `activities` already support SQL-side filtering. — [backend/app/tours/models.py:93-95](backend/app/tours/models.py)

### Gaps
- There is no benchmark or fixture with thousands of tours, so the actual latency was not measured.

## B-03: Scheduler selection, `apply_due` / `settle`, due timestamps, indexes, migration naming

### Takeaway
CONFIRMED, plus extra bugs:
1. `jobs.transitions` selects any 1,000 ids in five lifecycles, with no due filter and no ordering. Due tours past the first 1,000 can starve indefinitely.
2. The whole tick runs in one transaction, so the FOR UPDATE row locks on up to 1,000 tours are held until the end of the tick, which blocks API writers.
3. In `apply_due`, the 24 h At Risk warning can never be sent.
4. The At Risk warning dedupe key includes `tour.version`, so the 48 h warning repeats after any version bump.

### Cited Findings
- **Selection:** `select(Tour.id).where(Tour.lifecycle.in_(("RECRUITING","CONFIRMED","ONGOING","COMPLETED","CANCELLED"))).limit(1000)` has no ORDER BY and no due predicate. Each tour is then re-selected `with_for_update(skip_locked=True)` and passed to `service.apply_due(session, tour, now)`. — [backend/app/tours/jobs.py:452-460](backend/app/tours/jobs.py)
- **Scheduler transaction:** `run_once` takes `pg_try_advisory_xact_lock`, runs every job inside `session.begin_nested()` (a savepoint) and calls `session.commit()` once at the end. Row locks taken by `transitions` are held across all later jobs. `policy.locked_tour` (a plain FOR UPDATE with no NOWAIT) in API writes waits on them. — [backend/app/scheduler.py:39-55](backend/app/scheduler.py), [policy.py:229-234](backend/app/tours/policy.py)
- **`apply_due`, which timestamps make a tour due** (`service.py:847-893`):
  - RECRUITING and `at >= recruit_deadline`: cancel with reason NOT_ENOUGH_TOURMATES.
  - CONFIRMED and `at >= recruit_deadline` and recruitment is not EXPIRED: recruitment becomes EXPIRED, and pending requests and invitations expire.
  - CONFIRMED and At Risk: `cancel_at = start_instant(start_date) - 24h`. If `at >= cancel_at`, cancel with NOT_ENOUGH_BEFORE_START. Otherwise warnings fire at 48 h and 24 h before `cancel_at`.
  - CONFIRMED and Dhaka `today >= start_date` and not suspended: becomes ONGOING.
  - CONFIRMED and `today == start_date - 1`: emits `starts_tomorrow`.
  - ONGOING and `today > end_date`: becomes COMPLETED.
  - COMPLETED or CANCELLED with `completed_at`/`cancelled_at` at least 90 days ago: becomes ARCHIVED and chat is deleted, except messages held for a report.
- **The 24 h warning bug:** the code is `for hours in (48, 24): if at >= cancel_at - timedelta(hours=hours): emit(..., count=hours); break`. Whenever the 24 h condition is true, the 48 h condition is also true, so the loop always emits "48" and breaks. The "24" warning never fires. Spec: "Tour At Risk; 48 h and 24 h cancellation warnings". — [service.py:861-864](backend/app/tours/service.py), [VUI:636](Docs/Features/Verified%20Users%20Interface.md)
- **The dedupe bug:** the warning dedupe key is `f"tour.at_risk_warning:{tour.id}:{hours}:{tour.version}"`. The version changes on every join, leave, edit or transition, so the "48" warning is re-emitted on the next tick after any version change. — [service.py:863](backend/app/tours/service.py)
- **Suspended tours:** a CONFIRMED tour that is suspended when its start date arrives never becomes ONGOING. The `today >= start_date` branch requires `suspended_at is None`, and no other branch handles a suspended CONFIRMED tour after its end date. It stays CONFIRMED indefinitely, and the scheduler re-reads it every tick. — [service.py:866-875](backend/app/tours/service.py)
- **`settle`:** it runs `SELECT ... FOR UPDATE SKIP LOCKED` on the tour, then calls `apply_due`. If anything changed, it calls `session.commit()` in the middle of the request. If nothing changed, the row lock is still held until the request's transaction ends. Every member route calls it through `_tour()`, and the dashboard calls it once per tour. — [service.py:896-902](backend/app/tours/service.py), [routes.py:92-96](backend/app/tours/routes.py)
- **`safety.purge_due` has the same starvation pattern:** it takes the first 100 COMPLETED, CANCELLED or ARCHIVED tours with `safety_purged_at IS NULL` (no due filter, no order), then skips those that are not yet due (`moment - ended < 30 days`). With more than 100 non-due finished tours, due tours are never purged, which is a privacy commitment (AC-17 / 30-day purge). — [backend/app/tours/safety.py:276-297](backend/app/tours/safety.py)
- **Existing indexes:** `ix_tours_discovery (lifecycle, recruitment, start_date) WHERE suspended_at IS NULL`, `ix_tours_creator`, and a GIN index on `activities`. There is no index on `recruit_deadline`, `end_date`, `completed_at`/`cancelled_at` or `safety_purged_at`. — [models.py:84-95](backend/app/tours/models.py)
- **Migrations:** the latest is `backend/migrations/versions/0029_account_deletion.py` (`revision = "0029_account_deletion"`, `down_revision = "0028_community"`). The naming convention is `NNNN_snake_name.py`, with a revision string equal to the file stem. The spec says the next one is `0030` and that destructive steps go in a separate migration. — [0029_account_deletion.py:21-22](backend/migrations/versions/0029_account_deletion.py), [Tourmate-Backend.md:177-181](Docs/Backend/Tourmate-Backend.md)
- **Spec target:** job runtime under 1 s at 10,000 tours (NFR-TM-12). — [Tourmate-Backend.md:498, 514](Docs/Backend/Tourmate-Backend.md)

### Inferences
- **Fix the selection:** select only due ids, ordered by the due instant, with LIMIT 200, using these OR'd predicates (`now` is the tick time, `today_dhaka` its Dhaka date):
  - `lifecycle='RECRUITING' AND recruit_deadline <= now`
  - `lifecycle='CONFIRMED' AND recruit_deadline <= now AND recruitment <> 'EXPIRED'`
  - `lifecycle='CONFIRMED' AND is_at_risk AND start_date <= (today_dhaka + 3)` (this covers the 48 h warning, the 24 h warning and the cancel)
  - `lifecycle='CONFIRMED' AND start_date <= today_dhaka + 1` (covers starts-tomorrow and start)
  - `lifecycle='ONGOING' AND end_date < today_dhaka`
  - `lifecycle='COMPLETED' AND completed_at <= now - 90d`
  - `lifecycle='CANCELLED' AND cancelled_at <= now - 90d`
- **Partial indexes for migration `0030_tours_due_indexes`:**
  - `ix_tours_due_deadline ON tours (recruit_deadline) WHERE lifecycle IN ('RECRUITING','CONFIRMED') AND recruitment <> 'EXPIRED'`
  - `ix_tours_due_start ON tours (start_date) WHERE lifecycle = 'CONFIRMED'`
  - `ix_tours_due_end ON tours (end_date) WHERE lifecycle = 'ONGOING'`
  - `ix_tours_due_archive_completed ON tours (completed_at) WHERE lifecycle = 'COMPLETED'`
  - `ix_tours_due_archive_cancelled ON tours (cancelled_at) WHERE lifecycle = 'CANCELLED'`
  - `ix_tours_safety_purge ON tours (end_date) WHERE safety_purged_at IS NULL AND lifecycle IN ('COMPLETED','CANCELLED','ARCHIVED')`
  - Use `CREATE INDEX CONCURRENTLY` inside `op.get_context().autocommit_block()` if the tables are large.
- **Lock duration:** commit per tour (or per small batch) inside `transitions`. Alternatively, have `run_once` give each job its own transaction, so tour locks are not held across the whole tick.
- **Fix the warnings:** iterate `(24, 48)`, or pick the smallest threshold crossed. Use the dedupe key `tour.at_risk_warning:{tour.id}:{hours}:{start_date}` (or `:{at_risk_since}`) rather than `version`.
- **Fix suspended tours:** decide the intended behaviour. One option is to let ONGOING and COMPLETED proceed while suspended (the suspension only blocks writes). Another is to cancel a suspended tour at its start date. Then add a test.

### Gaps
- The intended behaviour for a tour that is still suspended at its start date is not stated in the specs I read.

## B-04: Budget columns and the CS-05 basis

### Takeaway
CONFIRMED. `tours.budget_min_bdt` and `tours.budget_max_bdt` are bare integers with no basis column. CSD CS-05 makes "per person per day" the default and lets the creator choose "per person per trip" or "group per trip" instead. The scoring and card text hard-code "a day".

### Cited Findings
- Columns: `budget_min_bdt: int | None`, `budget_max_bdt: int | None`, with a CHECK that max ≥ min. Travel preferences have the same pair. — [models.py:89, 117-118, 271, 277-278](backend/app/tours/models.py)
- Validation is 0 to 1,000,000 with max ≥ min. There is no basis field. — [service.py:224-232](backend/app/tours/service.py)
- The reason text says "৳{min} to ৳{max} a day", and scoring compares the user's preference range directly with the tour range, assuming the same basis. — [search.py:188-197](backend/app/tours/search.py)
- CS-05: "Per person per day (BDT) is the default basis; per person per trip and group per trip can be chosen instead." — [Docs/Features/Cost-Splitter-System-Design.md:46, 103](Docs/Features/Cost-Splitter-System-Design.md)
- The backend spec lists B-04 under decision TM-D8 for release R1. — [Tourmate-Backend.md:96, 512](Docs/Backend/Tourmate-Backend.md)

### Inferences
- **Fix:** migration `0030` (or a later number) adds `tours.budget_basis VARCHAR NOT NULL DEFAULT 'PER_PERSON_PER_DAY'`, with a CHECK that it is one of `PER_PERSON_PER_DAY`, `PER_PERSON_PER_TRIP` or `GROUP_PER_TRIP`.
- Validate the new field in `_apply_fields` and copy it in `copy_to_draft`.
- Return it in `card`.
- Normalise to per person per day before scoring and before the `budget_min`/`budget_max` filter: divide by days for per-trip, and by days × max_members (or seats_taken) for group.
- Preferences stay per person per day.

### Gaps
- Whether the group basis divides by `max_members` or by `seats_taken` is not specified.

## B-05: Test coverage, test helpers, clock and concurrency

### Takeaway
CONFIRMED.
- `backend/tests/test_tours.py` has 7 tests, all integration tests against real PostgreSQL.
- Most VUI acceptance criteria (AC-02, 03, 05, 07-12, 14-17, 19) and the backend-testable AC-TM ones (04, 06, 07, 08, 14, 17) have no tests.
- There is no injectable clock. Service code imports `now` by name, so monkeypatching `policy.now` does not reach it.
- A threading pattern with a Barrier exists in `test_restrictions.py` and can be reused.

### Cited Findings
- **Tests in `test_tours.py`:**
  - `test_ac01_unverified_member_sees_landing_state_but_no_tour_data`
  - `test_tour_creation_idempotency_replays_and_rejects_key_reuse`
  - `test_ac04_policy_uses_verified_attributes_not_request_data`
  - `test_ac06_confirmation_chat_budget_and_safety_are_transactional`
  - `test_ac13_code_rotation_and_staff_suspend_restore`
  - `test_permission_matrix_matches_spec_table`
  - `test_chat_and_tour_reports_reach_the_staff_queue_and_resolve_under_lease`
  - Source: [backend/tests/test_tours.py:88-206](backend/tests/test_tours.py)
- **Other tests that touch tours:**
  - `test_account_deletion.py::test_a_running_tour_blocks_and_an_upcoming_one_is_left` (`:318`)
  - `test_ledgers_api.py::test_cst_z12_tour_ledgers_use_tour_membership` (`:343`) and `test_cst_m03_corrupt_data_aborts_with_the_tour_id` (`:631`)
  - Tours are also referenced in `test_audit_log.py`, `test_community_*.py` and `test_verification_application.py`.
  - Source: grep of `backend/tests/*.py`.
- **How the tests set things up:**
  - A verified user is created by `verified(template, session, fake_auth, email, ip, gender=, birth_year=)`, which calls `admin.staff_client(...)` and then `admin.make_verified(session, user_id, gender=, birth_year=)`.
  - Destinations come from `destination(session)`, and draft bodies from `draft_body(place, minimum, maximum, policy_name)`.
  - Tests are marked `pytestmark = pytest.mark.integration`.
  - `draft_body` uses `date.today()` (the host date, not Dhaka) for the start date, and a deadline at 12:00 UTC.
  - Source: [test_tours.py:1-80](backend/tests/test_tours.py)
- **Clock:**
  - `policy.now()` returns `datetime.now(UTC)` directly, and `dhaka_today(at=None)` uses it. — [policy.py:31-36](backend/app/tours/policy.py)
  - `service.py`, `invitations.py`, `chat.py`, `safety.py` and `workspace.py` all do `from app.tours.policy import ... now`, which binds the function at import time. — [service.py:43](backend/app/tours/service.py), [invitations.py:18](backend/app/tours/invitations.py), [chat.py:34](backend/app/tours/chat.py), [safety.py:35](backend/app/tours/safety.py)
  - `apply_due(session, tour, moment)` and `run_once(sessions, now)` accept a time, but the helpers they call (`cancel`, `_expire_pending`, `system_message`, `_after_seats_change`) use `now()` internally.
  - `test_tours.py` does not freeze time anywhere: the grep found no `now`, `setattr` or `run_once`.
- **Concurrency helper:** `test_restrictions.py` uses `ThreadPoolExecutor` and `threading.Barrier(2)` (`:6, 205-214`), and `community_support.py:219` starts `threading.Thread` workers. No tours test uses threads. — [backend/tests/test_restrictions.py:205-214](backend/tests/test_restrictions.py)
- **Acceptance criteria without any test:**
  - VUI: AC-02 (under 18), AC-03 (publish rules), AC-05 (Invite only never listed, code opens summary), AC-07 (20 concurrent approvals, 5 seats), AC-08 (At Risk then cancel), AC-09 (deadline cancel), AC-10 (pending limits and overlap), AC-11 (blocks), AC-12 (10 failed code lookups), AC-14 (chat access for non-member, pending and removed, including over WebSocket), AC-15 (10 offline messages delivered once and in order), AC-16 (Find People opt-in and coarse fields), AC-17 (contacts sealed, organiser-only window, audit, 30-day purge), AC-19 (settlement zero-sum, partly covered by the ledger tests).
  - AC-TM: AC-TM-04 (idempotent writes; only tour creation is tested), AC-TM-06 (every filter), AC-TM-07 (organiser actions), AC-TM-08 (itinerary), AC-TM-14, AC-TM-17.
  - Sources: [VUI:754-801](Docs/Features/Verified%20Users%20Interface.md), [Tourmate.md:575-594](Docs/Features/Tourmate.md)

### Inferences
- **Clock fix:** add `app/tours/clock.py` with `now()` and a settable override (`set_now`/`freeze`), and import the module, not the name (`policy.now()` called through the module). Alternatively, thread `at` through `cancel`, `_expire_pending` and `_after_seats_change`. Tests can then freeze time and call `scheduler.run_once(SessionLocal, now=frozen)` for AC-08 and AC-09.
- **AC-07 test:** open 20 sessions or TestClients, use a `threading.Barrier(20)`, and have each approve a different pending request. Assert 5 APPROVED, 15 refused with TOUR_FULL or CLOSED, `seats_taken == max_members`, and exactly one `tour.confirmed` outbox event.

### Gaps
- I did not run the test suite, so I cannot confirm that the current tests pass.

## L-01: Legacy expense routes

### Takeaway
CONFIRMED. Three routes are still mounted and marked `deprecated=True`: POST `/expenses`, PATCH `/expenses/{id}` and POST `/settlements`. They translate requests into the ledger service through `app/ledgers/legacy.py`. Nothing counts their use, so the spec's "remove after a release with zero calls" condition cannot be measured.

### Cited Findings
- Routes in `routes.py`:
  - `@router.post("/tours/{public_id}/expenses", deprecated=True)` calls `legacy.add_expense` and is idempotent with `TOUR_EXPENSE`.
  - `@router.patch(".../expenses/{expense_id}", deprecated=True)` calls `legacy.edit_expense`.
  - `@router.post(".../settlements", deprecated=True)` calls `legacy.settle`.
  - All three are mounted through `tours_router` in `main.py:207`.
  - Source: [routes.py:453-480](backend/app/tours/routes.py), [backend/app/main.py:207](backend/app/main.py)
- `legacy.py` defines `add_expense` (`:108`), `edit_expense` (`:115`) and `settle` (`:126`). A grep for `counter` and `Sunset` found nothing: there is no metric or log counter and no Deprecation or Sunset header. — [backend/app/ledgers/legacy.py](backend/app/ledgers/legacy.py)
- The spec says: count calls with a log counter, then return 410, remove the routes after one release with zero calls, and drop the tables in a later migration. — [Tourmate-Backend.md:103, 181, 462, 521, 553](Docs/Backend/Tourmate-Backend.md)

### Inferences
- **Fix:**
  - Add a counter, either `logger.warning("legacy_route_used", extra={route})` or an `app.abuse`/metrics counter, plus the response headers `Deprecation: true` and `Sunset: <date>`.
  - Plan a follow-up that returns 410 Gone, and a later migration that drops the `expenses`, `expense_shares`, `expense_history` and `settlements` tables.

### Gaps
- Whether a metrics backend exists for the counter, as opposed to logs only, was not checked.

## Additional real bugs and edge cases found

### Takeaway
I found several further defects:
1. Commits in the middle of idempotent requests store a false "200 {}" replay.
2. `update_draft` runs without the tour lock, so concurrent edits can overwrite each other despite `If-Match`.
3. Accepting an invitation leaves the invitee's own pending request open.
4. `int()` on body values returns 500 instead of 422.
5. A naive `meet_at` is read in the wrong timezone.
6. `mark_read` accepts a seq beyond the end of the chat.
7. Chat delete and pin work on read-only tours.
8. The dashboard holds row locks on every tour it shows.

### Cited Findings
- **False idempotent success (high severity).**
  - `_idempotent` inserts a placeholder row (`status_code=200, response={}`) and expects `finish_json` to fill it in the same transaction. — [backend/app/idempotency.py:206-228](backend/app/idempotency.py), [routes.py:46-75](backend/app/tours/routes.py)
  - These paths call `session.commit()` inside `work()`, which commits the placeholder:
    - `invitations.accept` commits before raising TOUR_FULL or RECRUITMENT_CLOSED (`invitations.py:125-135`).
    - `request_join`'s work calls `_tour()`, and `service.settle` commits if a transition was due (`routes.py:280`, `service.py:896-902`).
  - The error then rolls back only what came after the commit. A retry with the same key replays `200 {}`, a false success, instead of the error.
  - Fix: never commit inside work. Return the "close invitation" side effect as a value and persist it after the rollback in a new transaction, or record the error response with `finish_json` (status 409) before committing. Call `_tour`/`settle` before `idem.begin`, as `approve_request` already does.
- **`update_draft` / PATCH without a lock.**
  - The PATCH route loads the tour through `_tour()`. `settle` takes the lock only with SKIP LOCKED and does not hold it if a commit happened. `update_draft` then compares `expected_version != tour.version` and mutates without `policy.locked_tour`.
  - Two concurrent PATCH requests with the same `If-Match` can both pass the check and both write (lost update). The approval path's invariants (`_after_seats_change`) also run unlocked here.
  - The `If-Match` header is optional: it is only checked when it is supplied.
  - Fix: `tour = policy.locked_tour(session, tour.id)` at the top of `update_draft`, the same as every other writer. Consider requiring `If-Match` for live tours.
  - Source: [service.py:259-293](backend/app/tours/service.py), [routes.py:231-240](backend/app/tours/routes.py)
- **Live edit of `start_date` silently resets `recruit_deadline`.** When `start_date` changes without `recruit_deadline`, the deadline is set to `start − 3 days`, which can already be in the past for a CONFIRMED or RECRUITING tour. The next `settle` would then cancel a RECRUITING tour immediately. There is no check that the deadline is later than `now()` on live edits. — [service.py:184-192](backend/app/tours/service.py)
- **Unhandled ValueError, KeyError and TypeError produce 500s:**
  - `int(body[field])` for `min_members`/`max_members` (`service.py:196`), `int(budget_value)` (`:227`)
  - `int(body["min_members"])` in the `/minimum` route (`routes.py:367`)
  - `uuid.UUID(str(body["member_id"]))` and `body["invitee_id"]` / `body["client_msg_id"]` KeyError (`routes.py:341, 391, 518`)
  - `int(body.get("seq"))` (`routes.py:546`)
  - Companions items that are not dicts (`item.get` on a str) (`service.py:436`)
  - `put_preferences` `int(high)` (`search.py:87`)
  - The `starts_within`/`seats_left` `int()` (`search.py:297-299`)
  - Fix: typed Pydantic bodies or explicit try/except that returns `VALIDATION_FAILED`.
- **Invitation accept vs pending request.**
  - `request_blockers` does not look at pending invitations, so an invitee can also send a join request; `_problem` only blocks the invite when a request already exists.
  - On accept, `_join` adds the member but leaves the user's PENDING request open. It keeps counting toward the user's 10-pending limit. If an organiser later approves it, `_join` fails with ALREADY_MEMBER.
  - Fix: in `_join`, run `UPDATE tour_join_requests SET state='CLOSED' WHERE tour_id=? AND user_id=? AND state='PENDING'`, and close the user's pending invitation on approval.
  - Source: [invitations.py:23-41, 115-141](backend/app/tours/invitations.py), [service.py:458-483, 531-551](backend/app/tours/service.py)
- **Expired invitation accept is not persisted.** `invitation.state = "EXPIRED"` is set and then `ApiError` is raised; the route's rollback discards the state change. The scheduler fixes it later. — [invitations.py:122-124](backend/app/tours/invitations.py)
- **Seat accounting for INACTIVE members (latent).**
  - `_end_membership` decrements `seats_taken` only when `was_active`.
  - An INACTIVE member, who still holds the `one_active_membership` slot and appears in `member_list` and dashboards, would keep their seats counted forever after removal or leave.
  - No code currently writes `state='INACTIVE'`: the grep finds only reads, in `accounts/service.py:88`, `ledgers/tour_link.py:29` and `policy.py:187`. The bug is therefore latent.
  - Fix: decrement when `state in ("ACTIVE","INACTIVE")`, or define INACTIVE as seat-holding and say so.
  - Source: [service.py:682-692](backend/app/tours/service.py)
- **Account deletion calls `leave()` for each open tour.** `leave()` raises OWNER_MUST_TRANSFER for a CREATOR, so deletion of a user who created an open tour depends on that path being handled elsewhere. Verify it. — [backend/app/accounts/service.py:218-225](backend/app/accounts/service.py), [service.py:695-701](backend/app/tours/service.py)
- **Timezone: naive `meet_at`.** `datetime.fromisoformat(body["meet_at"])` is stored into a `timestamptz` column without attaching Asia/Dhaka. A naive local time is interpreted as UTC, 6 hours off. `recruit_deadline` handles this correctly with `display_tz`. — [safety.py:184-188](backend/app/tours/safety.py), [models.py:500](backend/app/tours/models.py), [service.py:184-189](backend/app/tours/service.py)
- **Timezone in tests.** `draft_body` uses `date.today()` (the host timezone) rather than `dhaka_today()`. Between 18:00 and 24:00 UTC, the Dhaka date is one day ahead, which can make "start in 14 days" boundary tests flaky. — [test_tours.py:59-61](backend/tests/test_tours.py)
- **Age check uses the year only.** `Viewer.adult` is `dhaka_today().year - birth_year >= 18`, so someone turning 18 in December is treated as an adult from 1 January. Only the birth year is stored, so this is a design limit; document it. — [policy.py:77-79](backend/app/tours/policy.py)
- **Chat:**
  - `mark_read` accepts any `seq`, including one beyond `channel.last_seq`. This inflates `seen_by` for future messages and zeroes unread. Fix: clamp to `last_seq`. — [chat.py:227-232](backend/app/tours/chat.py), [routes.py:541-549](backend/app/tours/routes.py)
  - `delete` and `pin` do not check `writable(tour)`, so messages can be deleted or pinned in Cancelled, Completed or Suspended (read-only) tours. — [chat.py:203-224](backend/app/tours/chat.py)
  - The per-minute rate limit is a COUNT taken before the channel lock, so concurrent posts can exceed it slightly. — [chat.py:142-147](backend/app/tours/chat.py)
- **Dashboard locks every tour.** `dashboard` calls `settle()` for each of the user's tours. Each call takes `FOR UPDATE SKIP LOCKED` and holds the lock until the GET finishes, unless something committed. Concurrent approvals or leaves on those tours, which use a blocking `locked_tour`, wait for the dashboard request. `settle` should release the lock: use `FOR UPDATE SKIP LOCKED NOWAIT` only when `apply_due` would change something, check due-ness without a lock first, or commit or rollback after `settle`. — [service.py:1101-1114, 896-902](backend/app/tours/service.py)
- **`find_tours` and blocks.** Blocked users are excluded only when the blocked person is an ACTIVE member. That matches `request_blockers` and is consistent. — [search.py:260](backend/app/tours/search.py)
- **404 vs 403:** `policy.require` returns 404 for non-members or inactive members and 403 FORBIDDEN for members without the role. That is consistent with the "404 before member" rule (`policy.py:221-226`).
  - `copy_to_draft` returns NOT_FOUND for non-creators, but `_tour()` → `visible_or_404` already lets a member see the tour. It is correct that a non-creator member gets 404, but inconsistent with the 403 used elsewhere. Minor. — [service.py:385-388](backend/app/tours/service.py)
  - `delete_draft` returns TRANSITION_NOT_ALLOWED for a non-creator member of a draft. Drafts have only the creator, so this is harmless. — [service.py:378-382](backend/app/tours/service.py)
- **`lookup_code` commits inside a GET** after recording the `code_guessing` signal. That is acceptable, but `count >= limit` fires the signal on every failure after the limit until the window resets. — [service.py:1178-1199](backend/app/tours/service.py)

### Inferences
- **Priority order for fixes:**
  1. The idempotent mid-commit bug, because it reports a false success to clients.
  2. The `update_draft` lock.
  3. The 24 h At Risk warning bug and its dedupe key.
  4. Due-only scheduler selection and per-tour commits, and the `purge_due` starvation.
  5. B-01 route filters with typed validation.
  6. B-02 batching.
  7. Closing a pending request when an invitation is accepted.
  8. Chat `mark_read` clamp and read-only checks.
  9. Naive `meet_at`.
  10. B-04 budget basis.
  11. L-01 counter.

### Gaps
- None of these bugs was reproduced by running code. All findings come from static reading.
- The realtime WebSocket gateway (`realtime.py`), `tour_ops.py`, `reports.py` and `admin_routes.py` were not audited in depth because they were outside the assigned file list.
