# Backend best practices for TourMate (FastAPI + SQLAlchemy 2 + psycopg 3 + Supabase Postgres + Alembic)

Note on evidence: items under "Cited Findings" come from pages fetched in this session (Dec 2026). Items under "Inferences" are engineering recommendations drawn from those findings plus well-established practice. They were **not** checked against a fetched source this session, so verify them in tests. Fetches of RFC 5545, RFC 8030, RFC 9110 and the time-machine usage docs were interrupted and never completed, so those topics rest mostly on inference (see Gaps).

## 1. Testing concurrency invariants (e.g. 20 concurrent approvals vs 5 seats) against real PostgreSQL

### Takeaway
Use real, separate DB connections per worker: one thread plus its own Session/Connection each. Line them up with a `threading.Barrier` and serialise the seat check with `SELECT ... FOR UPDATE` on the parent (trip) row. Then assert from a fresh connection that approved count <= capacity, and that exactly `capacity` approvals succeeded. On the Supabase transaction pooler, turn psycopg prepared statements off.

### Cited Findings
- `FOR UPDATE` locks the row so it can't be "locked, modified or deleted by other transactions until the current transaction ends". Row locks "block only writers and lockers to the same row", not plain reads. — [PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- Under REPEATABLE READ or SERIALIZABLE, "an error will be thrown if a row to be locked has changed since the transaction started". Under READ COMMITTED (the default), the locker waits and then proceeds. — [PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- Deadlocks: "The best defense ... acquire locks on multiple objects in a consistent order". Also, "the first lock acquired on an object in a transaction [should be] the most restrictive mode that will be needed". The fallback is to retry transactions aborted by deadlock. — [PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- With `NOWAIT` the statement errors instead of waiting. A top-level locking clause locks exactly the returned rows, but "rows skipped over by OFFSET will get locked". — [PostgreSQL: SELECT](https://www.postgresql.org/docs/current/sql-select.html)
- At READ COMMITTED, `ORDER BY ... FOR UPDATE` can return rows out of order when ordering columns change while the statement waits. At RR/SERIALIZABLE the same situation raises SQLSTATE 40001 instead. — [PostgreSQL: SELECT](https://www.postgresql.org/docs/current/sql-select.html)
- Supabase transaction pooler (port 6543): "doesn't support prepared statements in transaction mode". Session state is lost between transactions, including `SET`, **session-level advisory locks**, LISTEN/NOTIFY and temp tables. Cursors last only within one transaction, and pipelining is not supported. — [Supabase: Connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres)
- Supabase direct connections (IPv6 unless you have the IPv4 add-on) and session mode (5432) support prepared statements and session features. Supabase recommends direct connections for migrations, pg_dump and long-running backends. The dedicated pooler supports prepared statements on PgBouncer >= 1.21. — [Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)
- psycopg 3: unless the pooler explicitly declares support, "disable prepared statements, by setting the Connection.prepare_threshold attribute to None". Since psycopg 3.2, prepared statements work with PgBouncer only if PgBouncer is >= 1.22, `max_prepared_statements` > 0 and client libpq is >= 17 (`has_send_close_prepared()`). With PgBouncer 1.22 but no libpq 17, set `prepared_max = None`. — [psycopg: Prepared statements](https://www.psycopg.org/psycopg3/docs/advanced/prepare.html)
- (Conflict to note: Supabase says the dedicated pooler supports prepared statements on PgBouncer 1.21+, while psycopg documents 1.22 as its minimum.) — [Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres); [psycopg](https://www.psycopg.org/psycopg3/docs/advanced/prepare.html)

### Inferences
- SQLAlchemy URL/engine shape for the transaction pooler: `create_engine("postgresql+psycopg://...:6543/postgres", connect_args={"prepare_threshold": None}, poolclass=NullPool or small QueuePool, pool_pre_ping=True)`. Run Alembic against the direct or session (5432) URL, not 6543.
- Test shape (sync, threads; threads are simpler than asyncio because each needs its own blocking connection anyway):
  ```python
  def test_no_overbooking(engine, trip_id, requester_ids):  # 20 requesters, capacity 5
      barrier = threading.Barrier(len(requester_ids))
      results = []
      def worker(uid):
          with Session(engine) as s:           # one connection per thread
              barrier.wait()                    # maximise contention
              try:
                  approve(s, trip_id, uid); s.commit(); results.append("ok")
              except CapacityFull:
                  s.rollback(); results.append("full")
      with ThreadPoolExecutor(20) as ex: list(ex.map(worker, requester_ids))
      with engine.connect() as c:               # fresh connection for the assert
          n = c.scalar(select(func.count()).where(Member.trip_id == trip_id, Member.status == "approved"))
      assert n <= 5 and results.count("ok") == 5
  ```
  The engine pool needs `pool_size + max_overflow >= 20`. Otherwise threads queue on the pool instead of in Postgres, and the test proves nothing.
- Inside `approve()`, lock the trip row first (`select(Trip).where(Trip.id==id).with_for_update()`), then count or increment. Use the same lock order everywhere (trip, then member) to avoid deadlocks. Back it up with a DB-level guard such as `CHECK (approved_count <= capacity)` on a counter column, or an atomic `UPDATE trips SET approved_count = approved_count+1 WHERE id=:id AND approved_count < capacity RETURNING ...`. Then a code bug still can't over-book.
- Make the test fail loudly when the lock is removed: run it once with the `with_for_update()` monkeypatched away and check that it can over-book. This proves the test has teeth.
- Don't rely on session-level advisory locks or `SET` statements through 6543. Use `pg_advisory_xact_lock` and `SET LOCAL` inside the transaction.

### Gaps
- No source was fetched on asyncio vs threads for this test pattern, or on pytest-xdist and DB isolation. The code above is a recommendation, not a sourced pattern.

## 2. Freezing time for scheduler/lifecycle tests when SQL also uses now()

### Takeaway
Python time-mockers (time-machine, freezegun) cannot change the database server's `now()`. Inject the clock instead: pass `now` as a bound parameter into every SQL query that needs "current time", and use time-machine only for pure-Python code.

### Cited Findings
- time-machine 3.6.0 (released Oct 25 2026) requires Python >= 3.11 and supports CPython 3.11–3.15. Usage is `@time_machine.travel(datetime(..., tzinfo=...))`. It is maintained by Adam Johnson. — [PyPI: time-machine](https://pypi.org/project/time-machine/)

### Inferences
- Pattern: a `Clock` protocol (`def now(self) -> datetime` returning an aware UTC datetime), provided as a FastAPI dependency and passed to services and jobs. SQL uses `WHERE next_due_at <= :now`, never `now()`, in code paths that tests exercise. DB defaults (`server_default=func.now()`) are fine for audit columns that tests don't assert on.
- Postgres `now()` / `transaction_timestamp()` is frozen at transaction start. A long scheduler transaction therefore sees a stale "now". That is another reason to pass the time in explicitly.
- Asia/Dhaka is UTC+06:00 with no DST, but "a trip's date" must still be computed as `datetime.now(ZoneInfo("Asia/Dhaka")).date()`, not `date.today()` (server TZ) or a UTC date. Between 18:00 and 24:00 UTC, the Dhaka date is already the next day. Store instants as `timestamptz` (UTC) and store trip start and end days as `date`. In SQL use `(now() AT TIME ZONE 'Asia/Dhaka')::date` (or `:now AT TIME ZONE ...`).
- Write tests at the boundaries: 17:59:59Z and 18:00:00Z (the Dhaka midnight), and the last second of the trip's end day.

### Gaps
- The time-machine usage page fetch was interrupted, so `tick=False`, the `time_machine` pytest fixture (`move_to`, `shift`) and the comparison with freezegun are unverified this session.

## 3. Keyset (seek) pagination with composite sort keys

### Takeaway
Use row-value comparison on `(published_at, id)` with a matching composite index, and encode the last row's key as an opaque base64url cursor. Score-sorted feeds whose scores change can't use keyset reliably. Use offset (bounded) or a snapshot cursor for those.

### Cited Findings
- Keyset "uses a simple filter to only select what follows the entry we have seen last". It avoids drifting results and the cost of fetching and discarding offset rows, and is "even faster than offset". It can't jump to arbitrary pages, and the client must send the full keyset, often several columns. — [Use The Index, Luke: No Offset](https://use-the-index-luke.com/no-offset)

### Inferences
- SQL shape for `ORDER BY published_at DESC, id DESC`:
  `WHERE (published_at, id) < (:ts, :id) ORDER BY published_at DESC, id DESC LIMIT :n+1` (fetch n+1 to compute `has_more`). The index is `(published_at DESC, id DESC)`, or a **partial index** `... WHERE status = 'published' AND deleted_at IS NULL` that matches the list query's fixed predicates exactly. Postgres only uses a partial index when the query's WHERE implies the index predicate.
- Row-value comparison only works when all sort columns go the same direction. Mixed directions (e.g. `price ASC, id DESC`) need expanded `OR` logic or a negated key.
- `id` must be unique and part of the sort to break ties. `published_at` must be NOT NULL in the indexed set, or the partial index must exclude NULLs.
- Cursor: `base64url(json({"v":1,"ts":iso,"id":uuid}))`. Optionally HMAC-sign it so clients can't build arbitrary keys. On decode, validate and return a 400 with code `invalid_cursor`. Bind the cursor to its sort mode (include `sort` in the payload) so a cursor from one sort is rejected when used with another.
- For a "relevance/score" sort, either keep offset with a hard cap (e.g. max offset of 500) or use keyset on `(score, id)` with the score frozen at query time. State which one in the API contract.

### Gaps
- The detailed use-the-index-luke article on row values and mixed ASC/DESC directions was not fetched.

## 4. Due-only scheduler selection, advisory locks, SKIP LOCKED

### Takeaway
Keep one indexed `next_due_at timestamptz` column, maintained by the application or a trigger. Select due rows with a partial index, claim them with `FOR UPDATE SKIP LOCKED` in small batches, and guard singleton jobs with `pg_try_advisory_xact_lock`. Make every job idempotent.

### Cited Findings
- `SKIP LOCKED`: "Skipping locked rows provides an inconsistent view of the data, so this is not suitable for general purpose work, but can be used to avoid lock contention with multiple consumers accessing a queue-like table." `NOWAIT`/`SKIP LOCKED` apply only to row-level locks. — [PostgreSQL: SELECT](https://www.postgresql.org/docs/current/sql-select.html)
- With `LIMIT`, "locking stops once enough rows have been returned to satisfy the limit". To lock rows inside a CTE, the locking clause must be inside the `WITH`. — [PostgreSQL: SELECT](https://www.postgresql.org/docs/current/sql-select.html)
- Transaction-level advisory locks "are automatically released at the end of the transaction, and there is no explicit unlock operation". Session-level locks are held across rollback until explicitly released. — [PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- Advisory-lock functions combined with `LIMIT` can lock unexpected rows, because "the LIMIT is not guaranteed to be applied before the locking function is executed". Apply the LIMIT in a subquery. — [PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- The transaction pooler drops session-level advisory locks between transactions. — [Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)

### Inferences
- Use a single `next_due_at` column rather than `OR`-ing several conditions such as `start_date <= today OR end_date < today OR ...`. A query with ORs over different columns can't use one index well. Recompute `next_due_at` whenever a lifecycle field changes, and set it NULL when nothing is due. A Postgres `GENERATED ALWAYS AS (...) STORED` column can't depend on `now()` (generated expressions must be immutable), but it *can* be `LEAST(start_at, end_at + interval ...)` over row columns.
- Index: `CREATE INDEX ix_trips_due ON trips (next_due_at) WHERE next_due_at IS NOT NULL;`
- Batch claim:
  ```sql
  WITH due AS (
    SELECT id FROM trips WHERE next_due_at <= :now
    ORDER BY next_due_at LIMIT 100 FOR UPDATE SKIP LOCKED)
  UPDATE trips t SET ... FROM due WHERE t.id = due.id RETURNING t.id;
  ```
- Singleton tick: `SELECT pg_try_advisory_xact_lock(hashtext('tourmate.lifecycle'))` at the start of the job transaction. If it returns false, skip this run. This works through the transaction pooler because the lock is transaction-scoped.
- Idempotency: transitions are written as conditional updates (`UPDATE ... WHERE status='open' AND start_at <= :now`), so running the job twice has no extra effect. Outbox rows carry a unique `(event_type, aggregate_id, dedupe_key)` with `ON CONFLICT DO NOTHING`.

### Gaps
- `pg_try_advisory_xact_lock` itself is documented in PostgreSQL docs §9.27 (advisory lock functions), which was not fetched. Its semantics (non-blocking, returns boolean, transaction-scoped) are standard but unverified here.

## 5. Pydantic v2 request models with a custom error envelope

### Takeaway
Register a `RequestValidationError` handler that maps `exc.errors()` (`loc`, `msg`, `type`) to `{code, message, field_errors:[{field, code}]}`. Also register the handler for Starlette's `HTTPException`. Use `model_config = ConfigDict(extra="forbid")`, and for PATCH use `model_dump(exclude_unset=True)` / `model_fields_set`.

### Cited Findings
- Override with `@app.exception_handler(RequestValidationError)`. `exc.errors()` is a list of dicts with `loc` (e.g. `["body","size"]`), `msg` and `type`. `exc.body` holds the invalid body. Wrap content with `jsonable_encoder`. — [FastAPI: Handling Errors](https://fastapi.tiangolo.com/tutorial/handling-errors/)
- Security: don't return `str(exc)`, which can leak file and line info. Format each error individually. — [FastAPI: Handling Errors](https://fastapi.tiangolo.com/tutorial/handling-errors/)
- Register handlers for **Starlette's** `HTTPException`, so errors raised by Starlette internals (404 routes, 405) also get the envelope. Keep raising FastAPI's `HTTPException` in your own code. — [FastAPI: Handling Errors](https://fastapi.tiangolo.com/tutorial/handling-errors/)
- PATCH: `update_data = item.model_dump(exclude_unset=True)`, then `stored.model_copy(update=update_data)`. Input is still validated, so every field in a partial model must be optional or defaulted. — [FastAPI: Body - Updates](https://fastapi.tiangolo.com/tutorial/body-updates/)

### Inferences
- Mapping: `field = ".".join(str(p) for p in loc if p not in ("body",))`, `code = err["type"]` (Pydantic v2 types such as `missing`, `extra_forbidden`, `string_too_long`, `value_error`). Custom validators should raise `PydanticCustomError("payment_details_not_allowed", "...")` so the envelope gets a stable app-specific code.
- `extra="forbid"` produces `extra_forbidden` errors, which is good for catching client typos. Put it on a shared `StrictModel` base class.
- PATCH: to tell "field omitted" apart from "field explicitly null", check `"field" in body.model_fields_set`. Explicit `null` then means clear the field, and omission means leave it unchanged. Reject `null` for non-nullable columns with a per-field validator.
- Keep OpenAPI stable: declare the error envelope as a Pydantic model and list it in `responses={422: {"model": ErrorEnvelope}, 409: ...}` at router level. Without this, the docs still show FastAPI's default `HTTPValidationError` schema even after the handler is overridden.

### Gaps
- No Pydantic docs page was fetched this session for `model_fields_set` / `PydanticCustomError`. These are stable Pydantic v2 APIs but unverified here.

## 6. Optimistic concurrency: If-Match/ETag vs expected_version in body

### Takeaway
Use the standard approach as primary: respond with `ETag: "<version>"`, require `If-Match` on mutations, and return 412 on mismatch. During a deprecation window also accept a body `expected_version`, reject requests where both are present and disagree, and add a deprecation response header when the body field is used.

### Cited Findings
- None fetched (the RFC 9110 fetch was interrupted).

### Inferences
- The atomic update is `UPDATE trips SET ..., version = version + 1 WHERE id=:id AND version=:expected RETURNING version`. Zero rows means distinguish 404 (row gone) from 412/409 (stale version) with a follow-up existence check.
- Use **strong** ETags (`"7"`, not `W/"7"`) because If-Match uses strong comparison. Parse comma lists and `*`.
- If the spec's existing contract returns 409 `version_conflict` with a body field, keep 409 for the body path and use 412 for the header path, or pick one code and document it. Optionally return 428 Precondition Required when neither is supplied on endpoints that need it.

### Gaps
- RFC 9110 §13.1.1 (If-Match) and RFC 6585 (428) were not fetched. Verify the status-code semantics against the RFCs.

## 7. Invite-link tokens

### Takeaway
Generate tokens with `secrets.token_urlsafe(32)` and store only `sha256(token)` (or an HMAC with a server pepper) in a unique index. Look tokens up by hash, enforce expiry, revocation and max-uses in one atomic `UPDATE ... RETURNING`, rate-limit by IP and user, and keep the raw token out of logs and Referer headers.

### Cited Findings
- Tokens must be generated with a cryptographically secure RNG, be long enough to resist brute force, be stored securely, be single-use or invalidated after use, and expire after an appropriate period. — [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- "Implement appropriate protection to prevent users from brute-forcing tokens in the URL, such as rate limiting." — [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- Add `Referrer-Policy: no-referrer` on pages that carry the token. "Don't rely on the Host header" when building links. Hard-code or allowlist the base URL. — [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)

### Inferences
- Shape:
  ```python
  raw = secrets.token_urlsafe(32)                       # ~256 bits
  digest = hashlib.sha256(raw.encode()).digest()        # or hmac.new(PEPPER, raw.encode(), sha256)
  # store digest (bytea, UNIQUE), return raw once to the creator
  ```
  Redeem in one statement: `UPDATE trip_invites SET use_count = use_count+1 WHERE token_hash=:h AND revoked_at IS NULL AND expires_at > :now AND (max_uses IS NULL OR use_count < max_uses) RETURNING trip_id`. Atomic increment stops two concurrent redemptions from both taking the last use.
- Lookup by hash avoids timing leaks in the comparison. If you ever compare in Python, use `hmac.compare_digest`.
- Return the same generic error (e.g. 404 `invite_invalid`) for unknown, expired, revoked and exhausted tokens, to avoid an oracle. Log only a hash prefix, never the raw token. Prefer putting the token in the POST body (`POST /invites/redeem {token}`) rather than in the path or query string, so it doesn't end up in access logs.
- Rate-limit redemption per IP and per user (e.g. a fixed window in Postgres or Redis). Return 429 with `Retry-After`.

### Gaps
- No source fetched for a specific minimum token entropy. OWASP gives no number.

## 8. iCalendar (.ics) export (RFC 5545)

### Takeaway
For date-only trips, emit all-day events with `DTSTART;VALUE=DATE` and an **exclusive** `DTEND;VALUE=DATE` (end_date + 1 day). This avoids needing a VTIMEZONE. Use a stable UID per trip, CRLF line endings, 75-octet line folding and TEXT escaping. The `icalendar` Python library handles folding and escaping correctly.

### Cited Findings
- None fetched (the RFC 5545 fetch was interrupted).

### Inferences
- Minimum body: `BEGIN:VCALENDAR`, `VERSION:2.0`, `PRODID:-//Abhijatri//TourMate//EN`, `CALSCALE:GREGORIAN`, and per event `UID`, `DTSTAMP` (UTC, `...Z`), `DTSTART;VALUE=DATE:20270105`, `DTEND;VALUE=DATE:20270108` (for a trip ending Jan 7), `SUMMARY`, `SEQUENCE` (= the trip's version, so clients see updates), `STATUS:CANCELLED` for cancelled trips.
- UID is stable, e.g. `trip-<uuid>@abhijatri.app`, and never changes when the trip is edited.
- Escape `\` `;` `,` and newlines (`\n`) in TEXT. Fold lines longer than 75 octets (counted in octets, not characters, which matters for Bangla UTF-8) with CRLF + space. Hand-written code often gets octet counting wrong, so prefer the `icalendar` library (`Calendar().to_ical()`).
- If times are present, use `DTSTART;TZID=Asia/Dhaka` with a VTIMEZONE block (Dhaka is a fixed +0600 with no DST), or simply emit UTC `Z` times.
- Response: `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment; filename="trip-<id>.ics"`, and `Cache-Control: private, no-store` if the trip is private.

### Gaps
- RFC 5545 text was not verified this session (sections 3.1 folding, 3.3.11 TEXT, 3.6.1 VEVENT, 3.8.2.2 DTEND exclusivity, 3.8.4.7 UID).

## 9. Web Push (VAPID, RFC 8030/8291/8292)

### Takeaway
Send from an outbox worker with `pywebpush` (`aes128gcm`), with VAPID claims `sub: mailto:` or https and a TTL. Delete the subscription on 404/410, retry with backoff on 429/5xx (respect `Retry-After`), and never send from inside the request transaction.

### Cited Findings
- Usage: `webpush(subscription_info, data, vapid_private_key=..., vapid_claims={"sub": "mailto:..."})`. The lower-level `WebPusher(...).send(data, headers={}, ttl=0, content_encoding="aes128gcm", timeout=None)`. `aes128gcm` (RFC 8188) is the default, and "not all User Agents can decrypt 'aesgcm'". — [pywebpush README](https://github.com/web-push-libs/pywebpush)
- `WebPushException` exposes `status_code`, `retry_after` and `response`. The README example retries on 429/503. `webpush_async()` exists. If `aud` is missing it is filled in from the endpoint, and if `exp` is missing or past it becomes now + 12h. The `vapid_claims` dict is **mutated** by the call, so pass a fresh copy each time. — [pywebpush README](https://github.com/web-push-libs/pywebpush)
- The VAPID private key can be a PEM path or a (base64) DER string. Generate one with `openssl ecparam -name prime256v1 -genkey -noout -out private_key.pem`. — [pywebpush README](https://github.com/web-push-libs/pywebpush)

### Inferences
- On `status_code in (404, 410)`, delete or deactivate the subscription. These are the push service's "subscription gone" signals (RFC 8030). On 413, shrink the payload: keep it under about 4 KB and send IDs plus a title, not full objects.
- Headers: set `TTL` (e.g. 86400 for reminders, 0 for ephemeral messages) and `Urgency` (`high` for imminent trip-start messages, `normal` otherwise) via `headers={"Urgency": "high"}`. `Topic` lets a newer message replace an older undelivered one, e.g. a per-trip topic.
- Store `p256dh`/`auth` keys encrypted at rest (e.g. Fernet with a key in env or KMS). Unique constraint on `endpoint`. Upsert on re-subscribe.
- Outbox worker: claim rows with `FOR UPDATE SKIP LOCKED` (see section 4), send outside the DB transaction or with short timeouts (`timeout=10`), record `attempts`/`next_attempt_at`, and dead-letter after N attempts.

### Gaps
- The RFC 8030/8291/8292 text was not fetched (TTL/Urgency/Topic semantics, 404/410 meaning, payload limits). The README does not itself mention 404/410.

## 10. Detecting card, bank account and BD mobile-wallet numbers in free text

### Takeaway
Normalise the text first: strip spaces, dashes and dots, and convert Bangla digits ০-৯ to ASCII. Then reject any 13–19 digit run that passes Luhn (card), any `(?:\+?880|0)?1[3-9]\d{8}` (BD mobile, which covers bKash, Nagad and Rocket wallets since they are tied to mobile numbers), and long 10–17 digit runs near banking keywords (account numbers).

### Cited Findings
- Bangladesh mobile prefixes: 013 and 017 Grameenphone, 014 and 019 Banglalink, 015 Teletalk, 016 and 018 Robi/Airtel. 011 was Citycell (closed 2016). Format is `01XNN-NNNNNN`, or `+880 1X...` internationally (11 digits domestically). — [Wikipedia: Telephone numbers in Bangladesh](https://en.wikipedia.org/wiki/Telephone_numbers_in_Bangladesh); [Dhaka Tribune: GP given new 013 series](https://www.dhakatribune.com/amp/business/3652/gp-given-new-%E2%80%98013%E2%80%99-number-series); [Daily Star](https://www.thedailystar.net/node/1624651)

### Inferences
- Regex (own construction, needs testing): `(?<!\d)(?:\+?880|0)?1[3-9]\d{8}(?!\d)` applied to digit-normalised text (separators removed between digits). Rocket numbers can be the 11-digit mobile number plus a check digit (12 digits), so also match `01[3-9]\d{9}` when a wallet keyword is nearby.
- Luhn: double every second digit from the right, subtract 9 if the result is over 9, and require the sum % 10 == 0. Only apply it to 13–19 digit runs, to limit false positives (about 10% of random digit strings pass Luhn).
- Bank accounts in BD have no universal checksum. Use a heuristic: a 10–17 digit run together with keywords (`account`, `a/c`, `acc no`, `ব্যাংক`, `হিসাব`, `bkash`, `nagad`, `rocket`, `বিকাশ`, `নগদ`, `রকেট`, `send money`).
- Also catch obfuscation: digits separated by spaces or dashes and Bangla numerals. Optionally catch spelled-out digits, but expect false positives. Return a stable error code (e.g. `payment_details_not_allowed`) through the Pydantic validator, and include field paths in `field_errors`.
- Watch for false positives on dates and times, prices (`৳ 12,000`) and trip IDs. Keep the patterns anchored on digit boundaries and test against a corpus of legitimate trip descriptions.

### Gaps
- No authoritative source was found for bKash/Nagad/Rocket number formats (in particular the Rocket check digit) or for BD bank account lengths. Wallet rules above are inferred from the fact that wallets are tied to mobile numbers.
