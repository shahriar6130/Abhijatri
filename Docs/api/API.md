# Abhijatri API Contract (v1)

**Status:** Approved target contract, 18 October 2026. **Contract version:** `1.0.0-draft` (`info.version` stays `0.1.0`
until the first frontend integration).

**Sources:** `Docs/Platform-Foundation.md` (PF) sections 5.3, 12, 13, 14 and 16; `Features/Review.md` (RV) sections 4,
5, 9; `Docs/Security.md` 7.1. Where this document and those sources differ, the sources win and this document is
corrected.

**Snapshot:** `Docs/api/openapi-v1.json` is the machine-readable snapshot of the routes in code. CI fails if it drifts.
Regenerate with `cd backend && uv run python scripts/export_openapi.py`.

**Status labels used below:**

| Label           | Meaning                                                                   |
| --------------- | ------------------------------------------------------------------------- |
| Implemented     | In code and matches this contract.                                        |
| Change required | In code, but differs from this contract. Section 6 lists the differences. |
| Planned         | Not in code. Built by the task named in the table.                        |

## 1. Conventions

| Topic       | Rule                                                                                                                                                                          | Source                |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Base path   | `/api/v1`. Additive fields and endpoints stay in v1. Breaking changes need `/api/v2` or a managed compatibility period recorded in `Decisions.md`.                            | PF 12.1               |
| Format      | JSON, UTF-8. Identifiers are UUIDs. Timestamps are UTC ISO-8601. Name fields are NFC-normalised.                                                                              | PF 11                 |
| Errors      | Section 2. Clients branch on `code`, never on `message`.                                                                                                                      | PF 12.3               |
| Concurrency | Every mutation of a review sends `expected_version`. A stale value returns `409 REVIEW_VERSION_CONFLICT`.                                                                     | RV 6.1                |
| Pagination  | Opaque `after` cursor over `(published_at, id)` descending. `limit` 1 to 50, default 20. `next_cursor` is `null` on the last page. Cursors are not reused across sort orders. | RV 9.3                |
| Idempotency | Section 3.                                                                                                                                                                    | PF 12.4               |
| Caching     | Every response is `Cache-Control: no-store` unless the route is marked Public in Section 4.                                                                                   | Security 7.1, PF 16.4 |
| Language    | `message` in errors is Bangla or English, chosen by `Accept-Language`. Bangla is the default.                                                                                 | PF 12.3               |
| Secrets     | Receipt and guest scope secrets travel only in JSON request bodies. They never appear in URLs, fragments, cookies, headers, logs, analytics or error bodies.                  | PF 13.3, 13.4         |

### 1.1 Credentials

| Credential         | Used by                          | How it is sent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------ | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| None               | Public reads, health             | Nothing. Public `GET` routes are CORS simple requests: no custom headers, no credentials.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Guest scope secret | Guest submission                 | `guest_scope_secret` in the body. Supplemental signal only, not an abuse boundary (PF 14.1).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Guest receipt      | Receipt operations               | `receipt_secret` in the body (Section 5.1).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Member session     | Member endpoints                 | Cookie `__Host-abhijatri_session` (the Supabase access token, `HttpOnly`, `SameSite=Lax`) with `__Host-abhijatri_refresh` (the refresh token); `X-CSRF-Token` on writes. Implemented 27 Oct 2026.                                                                                                                                                                                                                                                                                                                                                                                   |
| Staff session      | `/admin/*` (replaces `/staff/*`) | The same session cookies. Staff are members who hold an active row in `user_roles` and have passed TOTP (`aal2`). The role is read from the database on every request, never from the token. Non-staff get `404`, staff of the wrong role `403`. In front of all of this, every `/api/v1/admin/*` and `/api/v1/staff/*` request needs the staff gate cookie `__Host-abj_staff_gate`, which only the staff dashboard's secret address sets; without it the answer is `404 NOT_FOUND`, as for an unknown address. Production without `STAFF_PATH` answers `404` to every staff route. |

Identity is provided by Supabase Auth (decision of 27 Oct 2026, deviating from PF 8.1); the browser still talks only to
this API, which proxies Auth and keeps the tokens in cookies. The cookies are host-only, `Secure`, `HttpOnly`, `Path=/`,
with no `Domain` attribute (PF 5.3). No receipt cookie exists. Cookie sessions across different sites (for example
Vercel and Railway) need the owned same-site domain (PF 5.5).

The development-only `X-Test-Staff-Id` header remains for the old `/staff/moderation/*` routes while `APP_ENV` is
`development` or `test`; they return `501 STAFF_AUTH_NOT_CONFIGURED` in production and are replaced by `/admin/*`.

### 1.2 CORS and CSRF

| Setting                 | Value (PF 16.1)                                                                 |
| ----------------------- | ------------------------------------------------------------------------------- |
| Allowed origins         | `https://app.<owned-domain>`, `https://admin.<owned-domain>`. Never a wildcard. |
| `allow_credentials`     | `true`                                                                          |
| Allowed methods         | Only those routes use: `GET`, `POST`, `PUT`, `PATCH`                            |
| Allowed request headers | `Content-Type`, `Idempotency-Key`, `X-CSRF-Token`, `Accept-Language`            |
| Preflight cache         | 600 seconds                                                                     |

CSRF uses a synchronizer token (PF 16.2). `GET /auth/csrf` returns `{ "csrf_token": "..." }` for the current session.
Every state-changing cookie-authenticated request sends it in `X-CSRF-Token`. Guest submission and receipt endpoints use
no cookies and need no CSRF token.

## 2. Error format

Every error, including validation errors, uses one shape (PF 12.3). FastAPI's default `{"detail": ...}` and default 422
bodies are replaced by exception handlers.

```json
{
  "error": {
    "code": "REVIEW_VERSION_CONFLICT",
    "message": "এই রিভিউটি ইতিমধ্যে পরিবর্তিত হয়েছে।",
    "request_id": "8d1f5a0e-2c7b-4c55-9b0f-0a3e2f6b1c44",
    "field_errors": []
  }
}
```

`field_errors` is a list of `{ "field": "...", "code": "..." }` and is empty when not a validation error. Some errors
add a `details` object a client needs to recover (added 16 Dec 2026 for the Cost Splitter, additive): `STALE_VERSION`
and `CORRECTION_SUPERSEDED` give `{ "current": <version> }`, `OVERPAY_NOT_ACKNOWLEDGED` gives `{ "owed_paisa": <int> }`,
and closing a ledger with debts gives `{ "remaining": [...] }`. `details` never holds personal data or echoed input. The
`X-Request-ID` response header carries the same `request_id`. Errors never contain stack traces, SQL, secrets, internal
paths, or whether an account exists.

| HTTP | `code`                                                    | When                                                                                                                                     |
| ---- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 401  | `AUTH_REQUIRED`                                           | Missing or invalid session.                                                                                                              |
| 401  | `INVALID_CREDENTIALS`                                     | Wrong email or password, or a wrong TOTP code. Never says which.                                                                         |
| 403  | `EMAIL_NOT_VERIFIED`                                      | Correct password, address not yet verified.                                                                                              |
| 403  | `ACCOUNT_DISABLED`                                        | The account has been disabled.                                                                                                           |
| 403  | `MFA_REQUIRED`                                            | A staff action needs a session that passed TOTP (`aal2`).                                                                                |
| 403  | `REAUTH_REQUIRED`                                         | A high-impact action needs a password check within the last 10 minutes.                                                                  |
| 403  | `COMMUNITY_MEMBERSHIP_REQUIRED` | The caller can read this open community but has not joined it. |
| 403  | `COMMUNITY_MUTED` | Muted by a moderator of this community. |
| 403  | `BLOCKED_BY_AUTHOR` | One of the two people has blocked the other. |
| 409  | `COMMUNITY_FULL` | A private community already has 200 members. |
| 409  | `PRIVATE_COMMUNITY_LIMIT` | The person already owns 3 private communities (create, or receive by transfer). |
| 409  | `INVITATION_NOT_PENDING` | Already answered, revoked or expired. |
| 409  | `ACCOUNT_DELETION_BLOCKED` | Section 5.27; `details.blockers` says why. |
| 422  | `FIELD_REPORT_DATE_INVALID` | `observed_on` is in the future or more than 30 days ago (Asia/Dhaka date). |
| 403  | `FORBIDDEN`                                               | Authenticated but not permitted.                                                                                                         |
| 403  | `SELF_MODERATION_FORBIDDEN`                               | A moderator acts on their own review.                                                                                                    |
| 403  | `CSRF_INVALID`                                            | Missing or wrong `X-CSRF-Token`.                                                                                                         |
| 403  | `CHALLENGE_FAILED`                                        | Turnstile token missing, expired, reused or invalid.                                                                                     |
| 404  | `NOT_FOUND`                                               | Route, destination or review does not exist.                                                                                             |
| 404  | `RECEIPT_NOT_FOUND`                                       | Receipt does not match the review. Same response as a missing review, so existence is not leaked.                                        |
| 409  | `REVIEW_VERSION_CONFLICT`                                 | `expected_version` is stale.                                                                                                             |
| 409  | `INVALID_TRANSITION`                                      | The decision is not allowed from the current state.                                                                                      |
| 409  | `DRAFT_ALREADY_SUBMITTED`                                 | Duplicate draft with a different receipt (Section 5.2).                                                                                  |
| 409  | `MEMBER_REVIEW_EXISTS`                                    | A member already has an active review of that destination for that visit month (Section 5.20).                                           |
| 409  | `RESERVED_DISPLAY_NAME`                                   | Display name is reserved (for example `Admin`, `Moderator`).                                                                             |
| 409  | `IDEMPOTENCY_KEY_REUSED`                                  | Same `Idempotency-Key` with a different request body.                                                                                    |
| 409  | `IDEMPOTENCY_REQUEST_IN_PROGRESS`                         | A request with the same `Idempotency-Key` is still running. `Retry-After: 1`; retry with the same key.                                   |
| 409  | `DUPLICATE_OPEN_REPORT`                                   | The same scope already has an open report on this review.                                                                                |
| 409  | `APPEAL_WINDOW_CLOSED`                                    | Appeal sent after the 30-day window.                                                                                                     |
| 409  | `PACK_VERSION_SUPERSEDED`                                 | `GET /destinations/{id}/pack?version=N` named a pack version that is no longer current. Read the manifest again (Section 5.23).          |
| 410  | `PACK_WITHDRAWN`                                          | The destination of an offline pack was archived. The device deletes the pack (Section 5.23).                                             |
| 413  | `PAYLOAD_TOO_LARGE`                                       | Request body exceeds the configured limit.                                                                                               |
| 422  | `TOKEN_INVALID_OR_EXPIRED`                                | An email verification or password-reset link is wrong, used or expired.                                                                  |
| 422  | `VALIDATION_FAILED`                                       | Schema validation failed; see `field_errors`.                                                                                            |
| 409  | `MODULE_LOCKED`                                           | A tour's ledger (Budget tab) before the tour is confirmed (5.25).                                                                        |
| 409  | `LEDGER_CLOSED`, `LEDGER_LIMIT`, `LEDGER_FULL`            | Write to a closed ledger; 20 open ledgers per member; 30 participants (or 5,000 expenses, 2,000 settlements) per ledger.                 |
| 409  | `DUPLICATE_CLIENT_ID`                                     | An offline `client_id` reused with a different body.                                                                                     |
| 409  | `DUPLICATE_NAME`                                          | A participant name already in the ledger (NFC, trimmed, spaces collapsed, case ignored); `field_errors` names the field (#184).          |
| 403  | `NOT_AUTHOR`                                              | A direct edit of someone else's expense; request a correction instead.                                                                   |
| 409  | `CORRECTION_SUPERSEDED`, `OVERPAY_NOT_ACKNOWLEDGED`       | The expense changed after the correction was filed; a settlement above the confirmed debt without acknowledgement.                       |
| 404  | `INVITATION_INVALID`                                      | Unknown, expired, revoked or used-up ledger invitation (one code for all).                                                               |
| 409  | `ALREADY_PARTICIPANT`, `TOUR_LEDGER_USES_TOUR_MEMBERSHIP` | Joining twice; invitations, placeholders, roles and dates of a tour's ledger change only through the tour.                               |
| 422  | `INVALID_CURSOR`                                          | `after` cannot be decoded.                                                                                                               |
| 422  | `INVALID_RECEIPT_FORMAT`                                  | Receipt is not `abr1_` plus 43 base64url characters, or is a known weak value.                                                           |
| 429  | `RATE_LIMITED`                                            | A limit in Section 7 was hit. `Retry-After` is set.                                                                                      |
| 503  | `GUEST_WRITES_PAUSED`                                     | Pending ceiling reached or emergency switch on (PF 14.3, 14.6). Public reads continue.                                                   |
| 500  | `INTERNAL_ERROR`                                          | Unexpected failure.                                                                                                                      |
| 501  | `AUTH_NOT_CONFIGURED`                                     | The Supabase settings are missing, so no sign-in route works.                                                                            |
| 501  | `STAFF_AUTH_NOT_CONFIGURED`                               | Old `/staff/*` route in production (replaced by `/admin/*`).                                                                             |
| 503  | `LIVE_PLACES_UNAVAILABLE`                                 | Google results cannot be shown: no key, the daily limit is reached (`Retry-After` is set), or Google failed. Estimates are not affected. |
| 503  | `SERVICE_UNAVAILABLE`                                     | Database unavailable or pool exhausted. `Retry-After` is set.                                                                            |
| 504  | `REQUEST_TIMEOUT`                                         | Request exceeded the server timeout.                                                                                                     |

## 3. Idempotency

Retryable writes accept `Idempotency-Key: <UUID>` (PF 12.4). **Implemented 6 November 2026 (R16, migration `0022`).**

- Routes: `POST /reviews/guest`, `POST /reviews/member`, `POST /reviews/{id}/withdraw`, `PATCH /reviews/{id}/pending`
  and `POST /review-receipts/appeals`. The header is optional; without it the route behaves as before. A key that is not
  a UUID returns `422 VALIDATION_FAILED` with field `Idempotency-Key`, code `INVALID_VALUE`.
- The server stores, in `request_idempotency`, a keyed digest of the caller (member id, guest scope or receipt), the
  endpoint, the SHA-256 of the key, a request fingerprint, the success response, the creation time and an expiry 72
  hours later (`IDEMPOTENCY_TTL_HOURS`). The raw key and every secret are never stored.
- The primary key (scope digest, endpoint, key digest) is the unique constraint. The reservation is written in the
  business transaction, so a concurrent request with the same key waits for the first and then replays it, or runs
  itself if the first failed. A twin that waits longer than the lock timeout gets `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`
  with `Retry-After: 1`.
- The same key with the same request returns the stored status and body with `Idempotent-Replayed: true` (readable by
  browsers through CORS `Access-Control-Expose-Headers`). On `POST /reviews/guest` a replay spends no durable counter
  and no Turnstile check (only the in-memory burst limit applies). On the receipt routes the receipt is checked first,
  so a replay counts as a receipt operation and a wrong receipt never reaches a stored response. Member routes keep
  their session, CSRF and burst checks. The same key with a different request returns `409 IDEMPOTENCY_KEY_REUSED`. On
  `POST /reviews/guest`, a retry of a stored draft is recovered at step 2 of Section 5.2 (`200`,
  `duplicate_recovered: true`) before the key is looked up, so a key reused with the same `client_draft_id` and receipt
  is not refused.
- The request fingerprint covers the method, the path parameters (so the review id) and the body, without the single-use
  `turnstile_token`.
- Only successful (2xx) responses are stored. An error rolls the reservation back, so a retry after a failure runs
  again.
- The retention job deletes expired rows.
- Idempotency only replays recent responses. Permanent duplicate prevention for reviews is the `client_draft_id`
  uniqueness in RV 4.1.

## 4. Endpoints

### 4.1 Platform

| Method and path                        | Credential                                            | Cache    | Status                                                                                                 |
| -------------------------------------- | ----------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| `GET /health` (also `HEAD`)            | none                                                  | no-store | Implemented                                                                                            |
| `GET /health/ready` (also `HEAD`)      | none                                                  | no-store | Change required                                                                                        |
| `GET /auth/csrf`                       | member or staff session                               | no-store | Implemented 27 Oct 2026 (section 5.17)                                                                 |
| `POST /guest-visits`                   | none (body `{ "first_visit": bool }` only, no cookie) | no-store | Implemented; Redis day counters since 22 Oct 2026 (section 5.14)                                       |
| `GET /guest-visits/stats`              | —                                                     | —        | **Removed 22 Oct 2026**: traffic volume is not public; the numbers moved to `GET /ops/overview` (5.16) |
| `GET /ops/panels`                      | ops token (`Authorization: Bearer`)                   | no-store | Implemented 22 Oct 2026 (section 5.16)                                                                 |
| `GET /ops/panels/{panel_id}`           | ops token                                             | no-store | Implemented 22 Oct 2026 (section 5.16)                                                                 |
| `GET /ops/overview`                    | ops token                                             | no-store | Implemented 22 Oct 2026 (section 5.16)                                                                 |
| `POST /ops/jobs/visit-rollup`          | ops token                                             | no-store | Implemented 22 Oct 2026 (section 5.16)                                                                 |
| `POST /ops/jobs/rating-reconciliation` | ops token                                             | no-store | Implemented 31 Oct 2026 (R08)                                                                          |

`/health` returns `{ "status": "ok" }`. `/health/ready` checks the database and returns `503 SERVICE_UNAVAILABLE` if it
is down. It must also report the deployed build and the database migration revision, because the deploy workflow polls
it for both (PF 22.1):

```json
{ "status": "ok", "build": "82ecb52", "db_revision": "0002" }
```

### 4.2 Guest reviews and receipts

| Method and path                      | Credential                        | Cache    | Status                                                                                                                                                                                                           |
| ------------------------------------ | --------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /reviews/guest`                | guest scope + receipt + Turnstile | no-store | Implemented, including `Idempotency-Key` replay (order-of-checks step 3, R16, 6 Nov 2026). Client receipt, `201`/`200`, `409`, Turnstile, durable limits, ceilings and the emergency switch are done (WP3, WP5). |
| `POST /review-receipts/status`       | receipt                           | no-store | Implemented (WP3). Replaced the legacy `POST /review-receipts/exchange`, which is removed.                                                                                                                       |
| `POST /reviews/{review_id}/withdraw` | receipt or owner                  | no-store | Implemented (WP3, WP5 receipt limits); `Idempotency-Key` replay since 6 Nov 2026 (R16)                                                                                                                           |
| `PATCH /reviews/{review_id}/pending` | receipt or owner                  | no-store | Implemented 29 Oct 2026 (R07, section 5.5); `Idempotency-Key` replay since 6 Nov 2026 (R16)                                                                                                                      |
| `POST /review-receipts/appeals`      | receipt                           | no-store | Implemented 29 Oct 2026 (R07, section 5.6); `Idempotency-Key` replay since 6 Nov 2026 (R16)                                                                                                                      |

### 4.3 Public reads

| Method and path                                    | Credential | Cache                                       | Status                                     |
| -------------------------------------------------- | ---------- | ------------------------------------------- | ------------------------------------------ |
| `GET /destinations/{destination_id}/reviews`       | none       | Public, short TTL                           | Implemented (error body aside)             |
| `GET /destinations`                                | none       | Public, short TTL                           | Implemented (R02)                          |
| `GET /destinations/{destination_id}`               | none       | Public, short TTL                           | Implemented (R02)                          |
| `GET /destinations/{destination_id}/pack/manifest` | none       | Public, versioned                           | Implemented 6 Nov 2026 (R14, section 5.23) |
| `GET /destinations/{destination_id}/pack?version=` | none       | Public, versioned (strong `ETag` = SHA-256) | Implemented 6 Nov 2026 (R14, section 5.23) |
| `GET /packs/freshness?destination_id=`             | none       | Public, versioned                           | Implemented 6 Nov 2026 (R14, section 5.23) |
| `GET /review-parameters`                           | none       | Public, short TTL                           | Implemented 20 Oct 2026 (section 5.15)     |

Public responses vary by `Accept-Language` and are purged on moderation or deletion (Security 7.1).

### 4.4 Reports and removal

| Method and path                     | Credential              | Cache    | Status        |
| ----------------------------------- | ----------------------- | -------- | ------------- |
| `POST /public/review-reports`       | guest scope + Turnstile | no-store | Planned (R11) |
| `POST /public/removal-requests`     | guest scope + Turnstile | no-store | Planned (R11) |
| `POST /reviews/{review_id}/reports` | member                  | no-store | Planned (R11) |

### 4.5 Members and verification

| Method and path                                                                                                                                                                                                                                           | Credential                     | Cache    | Status                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | -------- | --------------------------------------------------------------------------------- |
| `POST /auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/login`, `/auth/logout`, `/auth/password-reset/request`, `/auth/password-reset/confirm`, `GET /auth/session`, `POST /auth/mfa/enroll`, `/auth/mfa/verify`, `/auth/reauth` | none or member                 | no-store | Implemented 27 Oct 2026 (R04, section 5.17)                                       |
| `POST /reviews/member`                                                                                                                                                                                                                                    | member                         | no-store | Implemented 27 Oct 2026 (section 5.20)                                            |
| `GET /reviews/mine`                                                                                                                                                                                                                                       | member                         | no-store | Implemented 29 Oct 2026 (R07, section 5.5a); `q` and `reported` added 12 Nov 2026 |
| `POST /reviews/guest/mine`                                                                                                                                                                                                                                | guest scope secret in the body | no-store | Implemented 12 Nov 2026 (section 5.5a, P4a)                                       |
| `GET /reviews/{review_id}`                                                                                                                                                                                                                                | owner or staff                 | no-store | Implemented 29 Oct 2026 (R07, section 5.5a)                                       |
| `POST /verifications`                                                                                                                                                                                                                                     | member                         | no-store | Planned (R04)                                                                     |

### 4.6 Staff

| Method and path                                         | Credential                                   | Cache    | Status                         |
| ------------------------------------------------------- | -------------------------------------------- | -------- | ------------------------------ |
| `GET /staff/moderation/reviews`                         | staff                                        | no-store | Change required                |
| `POST /staff/moderation/reviews/{review_id}/decisions`  | staff                                        | no-store | Implemented (error body aside) |
| `PUT /staff/moderation/reviews/{review_id}/conflict`    | staff                                        | no-store | Implemented (error body aside) |
| `GET /staff/verifications`                              | staff                                        | no-store | Planned (R11)                  |
| `POST /staff/verifications/{verification_id}/decisions` | staff                                        | no-store | Planned (R11)                  |
| `POST /staff/users/{user_id}/roles`                     | super administrator, recent reauthentication | no-store | Planned (R11)                  |

`POST /reviews/{review_id}/media-intents` (Verified Member only, constrained presigned upload into quarantine) is in
core scope since Review.md amendment A1 (20 Oct 2026). Planned with R07 and the media pipeline; its shape is set when
Review.md section 8 is implemented.

### 4.7 Cost planner, saved trip briefs and catalogue maintenance (E06, E07, E09, E10)

| Method and path                                                                                                                                                        | Credential                                                       | Cache             | Status                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------ |
| `GET /planner/rules`                                                                                                                                                   | none                                                             | public 60 s, ETag | Implemented 2 Dec 2026 (section 5.24.1)                                  |
| `GET /planner/destinations`                                                                                                                                            | none                                                             | public 60 s, ETag | Implemented 2 Dec 2026 (5.24.1)                                          |
| `GET /planner/destinations/{destination_id}/options`                                                                                                                   | none                                                             | public 60 s, ETag | Implemented 2 Dec 2026 (5.24.1)                                          |
| `POST /planner/estimates`                                                                                                                                              | none                                                             | no-store          | Implemented 2 Dec 2026 (5.24.2)                                          |
| `POST /planner/estimates/compare`                                                                                                                                      | none                                                             | no-store          | Implemented 24 Dec 2026 (5.24.2a)                                        |
| `POST /planner/suggestions`                                                                                                                                            | none                                                             | no-store          | Implemented 7 Dec 2026 (5.24.6)                                          |
| `GET /planner/destinations/{destination_id}/live-places`                                                                                                               | none                                                             | no-store          | Implemented 7 Dec 2026 (5.24.7); answers `503` until a Google key is set |
| `GET /trip-briefs`, `POST /trip-briefs`                                                                                                                                | member; CSRF on writes; `Idempotency-Key` on create              | no-store          | Implemented 2 Dec 2026 (5.24.3)                                          |
| `GET`, `PATCH`, `DELETE /trip-briefs/{brief_id}`                                                                                                                       | member (owner); CSRF on writes; `If-Match`                       | no-store          | Implemented 2 Dec 2026 (5.24.3)                                          |
| `POST /trip-briefs/{brief_id}/recalculate`, `POST /trip-briefs/{brief_id}/copy`                                                                                        | member (owner), CSRF                                             | no-store          | Implemented 2 Dec 2026 (5.24.3)                                          |
| `GET`, `POST /admin/planner/items`; `PATCH /admin/planner/items/{item_id}`                                                                                             | moderator or superadmin                                          | no-store          | Implemented 2 Dec 2026 (5.24.4)                                          |
| `GET`, `POST /admin/planner/records`; `PATCH /admin/planner/records/{record_id}`                                                                                       | moderator or superadmin; `If-Match`; `Idempotency-Key` on create | no-store          | Implemented 2 Dec 2026 (5.24.4)                                          |
| `POST /admin/planner/records/{record_id}/publish`, `POST /admin/planner/records/{record_id}/retire`, `POST /admin/planner/records/{record_id}/verify`                  | moderator or superadmin; `If-Match`                              | no-store          | Implemented 2 Dec 2026 (5.24.4)                                          |
| `GET`, `POST /admin/planner/season-dates`; `DELETE /admin/planner/season-dates/{season_id}`                                                                            | moderator or superadmin                                          | no-store          | Implemented 2 Dec 2026 (5.24.4)                                          |
| `GET /admin/planner/coverage`                                                                                                                                          | moderator or superadmin                                          | no-store          | Implemented 2 Dec 2026 (5.24.4)                                          |
| `GET`, `POST /admin/advisories`; `PATCH /admin/advisories/{advisory_id}`; `POST /admin/advisories/{advisory_id}/verify`, `POST /admin/advisories/{advisory_id}/expire` | moderator or superadmin                                          | no-store          | Implemented 2 Dec 2026 (5.24.5)                                          |

## 5. Request and response shapes

### 5.1 Guest receipt

The client generates the receipt before the first submission: 32 bytes from `crypto.getRandomValues`, encoded as
unpadded base64url, with the prefix `abr1_`. The result is 48 characters (PF 13.2).

The server:

- validates the prefix, length and character set, and rejects known weak values;
- stores only `(key_id, HMAC-SHA-256 digest)` under a versioned keyring, with the context label
  `abhijatri:review-receipt:v1`;
- never generates, returns or reissues a receipt.

The guest scope digest uses the same keyring with the label `abhijatri:guest-scope:v1` and its own `guest_scope_key_id`
(PF 13.4).

A receipt allows status, withdrawal, appeal, and editing while the review is `PENDING` or `CHANGES_REQUESTED`. It
reveals only its own review. A lost receipt cannot be recovered; the user files a removal request instead.

### 5.2 `POST /reviews/guest`

```http
POST /api/v1/reviews/guest
Content-Type: application/json
Idempotency-Key: 4a7e0b52-3f6d-4c1a-9a2e-6c1f0d7b8e21
```

```json
{
  "destination_id": "6f1c2c9e-0c0e-4a3b-9a55-2f4f7e1d2b10",
  "client_draft_id": "0b9b2b1e-7a43-4c2e-8b57-0e0d8f6d6a11",
  "guest_scope_secret": "<43 to 200 character random secret kept by the client>",
  "receipt_secret": "abr1_<43 base64url characters>",
  "turnstile_token": "<token from the managed widget>",
  "guest_display_name": "Sadia Rahman",
  "language": "BN",
  "traveller_type": "FAMILY",
  "comfort_tier": "STANDARD",
  "visit_month": "2026-09-01",
  "title": "Good family trip",
  "body": "A short note is fine; plain text, up to 6000 characters.",
  "overall_rating": 4,
  "category_ratings": {
    "CLEANLINESS": 4,
    "ACCESSIBILITY": 4,
    "HOSPITALITY": 4,
    "FOOD": 4,
    "TRANSPORT": 4,
    "SAFETY_PERCEPTION": 5,
    "VALUE": 4
  },
  "consent_version": "2026-10-01"
}
```

Field rules: `guest_display_name` 1 to 80 characters; `title` 3 to 160; `body` 1 to 6000, plain text (the 20-character
minimum was removed on 12 Nov 2026, Decisions 2026-11-12); `overall_rating` optional, see below; `visit_month` is the
first day of a month, not in the future in the display time zone and at most 10 years back; `title` and `body` are
trimmed before their length is counted, so text of only spaces is refused; `consent_version` must be a consent text the
server has published (today `2026-10-01`). Each refused value returns 422 naming its field (#151). Unknown fields
return 422.

**Overall rating is calculated (12 Nov 2026, Review.md amendment A6, Decisions 2026-11-11 and 2026-11-12).**
`category_ratings` is now **required with all seven keys**, each 1 to 5; "not applicable" no longer exists. The server
sets `overall_rating` to the mean of the seven, rounded to the nearest whole number (`(2·sum + 7) // 14`; 5,5,5,5,4,4,4
gives 5). `overall_rating` may be omitted. If it is sent and differs from the calculated value the request fails with
`422 VALIDATION_FAILED`. Fewer than seven keys, or an empty object, also returns 422. Older stored reviews keep the
overall rating they were given; nothing recalculates them.

**`category_ratings` (first implemented 20 Oct 2026, Review.md amendment A2; now required, see above):** object whose
keys are the `ReviewCategory` values (Section 8) and whose values are integers 1 to 5; at most seven keys. A missing key
means not applicable; an empty object is the same as omitting the field. An unknown key or a value outside 1 to 5
returns `422 VALIDATION_FAILED` with a field error under `category_ratings`. Ratings are stored per revision in
`review_category_ratings`. On publication they move the per-category Guest Feedback (or, for an eligible Verified
Member, Community) aggregate in the same transaction as the overall rating, and leave it on hide, withdrawal or
conflict. The client sends the field when `VITE_REVIEW_CATEGORY_RATINGS=true`. `body` is the reviewer's free-text note.
A Guest submission never carries images.

Response `201`:

```json
{
  "review_id": "d3a8f0a4-5d0e-4c43-9a0b-1f7e55c0a001",
  "status": "PENDING",
  "version": 1,
  "duplicate_recovered": false
}
```

The response contains no receipt. The client already holds it.

**Order of checks (PF 14.4):**

1. Validate the schema and the receipt format.
2. Look up an existing review for (guest scope digest, `client_draft_id`). If found, compare receipt digests: a match
   returns `200` with the existing review and `duplicate_recovered: true`; a mismatch returns
   `409 DRAFT_ALREADY_SUBMITTED` without the review id. Turnstile is not checked and nothing is counted.
3. Look up an `Idempotency-Key` replay (R16, implemented). If a stored response exists for the same request, return it
   with `Idempotent-Replayed: true` without counting it or checking the challenge; the same key with a different request
   is `409 IDEMPOTENCY_KEY_REUSED`.
4. Validate the Turnstile token (hostname and action checked).
5. Increment rate-limit counters in their own committed transaction.
6. Check limits and pending ceilings.
7. Create the review.

A retry after a lost response is recovered at step 2 and needs no new challenge. Queued offline drafts are not
auto-submitted; the user submits them on reconnection and completes the challenge.

### 5.3 `POST /review-receipts/status`

```json
{ "review_id": "d3a8f0a4-5d0e-4c43-9a0b-1f7e55c0a001", "receipt_secret": "abr1_..." }
```

Response `200`:

```json
{
  "review_id": "d3a8f0a4-5d0e-4c43-9a0b-1f7e55c0a001",
  "status": "REJECTED",
  "version": 2,
  "published_at": null,
  "decision_reason": "PERSONAL_INFORMATION",
  "appeal_deadline": "2026-11-17T17:59:59Z",
  "appeal_state": null
}
```

`appeal_state` is `null`, `received`, `in_review`, `upheld` or `overturned`.

`decision_reason` is the public-safe reason code and `appeal_deadline` is 30 days after rejection. Both are `null`
unless the review was rejected (RV 4.2). `decision_reason_label` is the same reason as the sentence staff chose,
`{ "code", "bn", "en" }`, for the author to read; `null` when there is no reason (#160). A wrong receipt returns `404 RECEIPT_NOT_FOUND`.

### 5.4 `POST /reviews/{review_id}/withdraw`

```json
{ "receipt_secret": "abr1_...", "expected_version": 2 }
```

Response `200`: the same body as 5.3. Withdrawal removes the review from public view and its rating contribution in one
transaction. A signed-in member omits `receipt_secret` and uses their session and CSRF token; another person's review
answers `404 NOT_FOUND`.

Withdrawal is idempotent. If the review is already `WITHDRAWN` or `DELETED`, the server returns `200` with the current
state **before** checking `expected_version`, so a retry after a lost response succeeds.

### 5.5 `PATCH /reviews/{review_id}/pending`

Allowed only while the review is `PENDING` or `CHANGES_REQUESTED` (RV 4.2, 5.2). Creates a new `review_revision`.
Published reviews cannot be edited in the MVP; the author withdraws and submits a new review.

```json
{
  "receipt_secret": "abr1_...",
  "expected_version": 2,
  "title": "Good family trip",
  "body": "Edited text, at least twenty characters.",
  "overall_rating": 4,
  "visit_month": "2026-09-01"
}
```

**Calculated overall rating on edit (12 Nov 2026).** When `category_ratings` is sent it must contain all seven keys
(`{}` and partial sets return 422) and the server recalculates `overall_rating`; a sent `overall_rating` must equal it.
`overall_rating` alone returns 422. Every content field is optional (`language`, `traveller_type`, `comfort_tier`,
`visit_month`, `title`, `body`, `overall_rating`, `category_ratings`, `consent_version`); at least one is required, and
`null` is refused (omit a field to keep it). `category_ratings`, when sent, replaces the whole set and `{}` clears it.
The destination cannot change. Unknown fields return 422.

Response `200`: `{ "review_id": "...", "status": "PENDING", "version": 3, "revision": 2 }`. The previous revision
becomes `SUPERSEDED`, the review returns to the moderation queue and nothing is counted. A member owner sends no
`receipt_secret` and uses their session and CSRF token instead; another person's review answers `404 NOT_FOUND`. Any
state other than `PENDING` or `CHANGES_REQUESTED` returns `409 INVALID_TRANSITION`; a stale `expected_version` returns
`409 REVIEW_VERSION_CONFLICT`; moving a member review onto a month they already reviewed returns
`409 MEMBER_REVIEW_EXISTS`. A wrong receipt returns `404 RECEIPT_NOT_FOUND` and counts toward the progressive block.

`CHANGES_REQUESTED` is reached when a moderator decides `REQUEST_CHANGES` (Section 5.10); the receipt status then shows
the public-safe `decision_reason`.

### 5.5a Owner reads: `GET /reviews/{review_id}` and `GET /reviews/mine`

Both need a member session and answer `Cache-Control: no-store`.

`GET /reviews/{review_id}` is for the review's author or a moderator; anyone else gets `404 NOT_FOUND`. It returns the
current revision (`language`, `traveller_type`, `comfort_tier`, `title`, `body`, `overall_rating`, `category_ratings`,
`consent_version`), `status`, `version`, `rating_eligibility`, `visit_month`, `created_at`, `published_at`,
`withdrawn_at`, `decision_reason`, `decision_reason_label` (`{ code, bn, en }`, #160), `appeal_deadline`, `appeal_state`, the `revisions` history (`sequence`, `status`,
`created_at`) and the review's `media` (`id`, `kind`, `state`, `alt_text`, `caption`). Moderators also get
`guest_display_name`, `author_user_id` and `conflict_declared`; authors get them as `null`.

`GET /reviews/mine?status=&destination_id=&q=&reported=&after=&limit=` lists the signed-in member's own reviews, newest
first by the stable tuple `(created_at, id)`. `limit` defaults to 20 (maximum 50). `after` is the opaque `next_cursor`
of the previous page; a cursor from another listing returns `422 INVALID_CURSOR`. Response:
`{ "items": [{ "id", "destination_id", "status", "version", "overall_rating", "title", "visit_month", "created_at", "published_at", "appeal_deadline", "reported" }], "next_cursor": "..." | null }`.

**Keyword search (`q`, 12 Nov 2026, P4b).** Case-insensitive match on the title or text of the current revision, Bangla
and English. Trimmed; an empty `q` means no filter; more than 100 characters returns `422`. `%` and `_` are literal. It
combines with `status`, `destination_id`, `reported` and the cursor.

**Reported (`reported`, 12 Nov 2026, P4c).** Each item carries `reported: true` once someone reported the review **and a
moderator has decided the report** (`actioned` or `dismissed`). An undecided report is never shown to the author, and
the reporter and the reason are never shown. `reported=true` keeps only those reviews, `reported=false` only the others.
Hidden, Rejected and Published are ordinary `status` values.

**Guest list (`POST /reviews/guest/mine`, 12 Nov 2026, P4a).** Body:
`{ "guest_scope_secret": "<43 to 200 characters>", "status"?, "destination_id"?, "q"?, "reported"?, "after"?, "limit"? }`.
It returns the same `{ items, next_cursor }` for the reviews written from that browser, so a Guest needs no review ID
and no receipt to see statuses. Read only: edit, withdraw and appeal still need the receipt. The secret travels in the
body, never in the URL. A wrong secret returns an empty list.

### 5.6 `POST /review-receipts/appeals`

```json
{ "review_id": "...", "receipt_secret": "abr1_...", "statement": "Plain text, 20 to 2000 characters." }
```

Response `201`: `{ "appeal_id": "...", "status": "OPEN", "deadline_at": "..." }`. Only for a `REJECTED` review within
its appeal window (the end of the 30th day after the rejection in Asia/Dhaka); otherwise `409 APPEAL_WINDOW_CLOSED`. A
second appeal against the same decision returns `409 DUPLICATE_APPEAL`. The appeal joins the staff appeal queue and is
decided by a moderator other than the one who rejected the review. The outcome appears as `appeal_state` in the receipt
status (5.3); an overturned rejection returns the review to `PENDING`.

### 5.7 Reports and removal requests

Report reasons (RV 5.4): `SPAM`, `HARASSMENT`, `FALSE_INFORMATION`, `PRIVATE_INFORMATION`, `IMPERSONATION`,
`SAFETY_MISINFORMATION`, `COPYRIGHT`, `CONFLICT_OF_INTEREST`, `OTHER`.

`POST /public/review-reports`:

```json
{
  "review_id": "...",
  "guest_scope_secret": "...",
  "turnstile_token": "...",
  "reason": "PRIVATE_INFORMATION",
  "details": "Optional plain text, up to 1000 characters.",
  "contact_email": null
}
```

`POST /public/removal-requests` uses the same body without `reason`, with `details` explaining the request, and is the
recovery path for a lost receipt. Both return `202 { "status": "RECEIVED" }`. A report never removes a review by itself.
Duplicate open reports from the same scope return `409 DUPLICATE_OPEN_REPORT`.

`POST /reviews/{review_id}/reports` is the member version: same `reason` and `details`, no guest scope or Turnstile,
session and CSRF instead.

### 5.8 `GET /destinations/{destination_id}/reviews`

Query: `after` (optional cursor, at most 200 characters), `limit` (1 to 50, default 20). An unknown or unpublished
destination returns `404 NOT_FOUND`, as `GET /destinations/{destination_id}` does; a published one without reviews
returns `200` with an empty list (#164).

```json
{
  "items": [
    {
      "id": "...",
      "author_type": "GUEST",
      "guest_tag": "1C669-J0TDY",
      "status": "PUBLISHED",
      "overall_rating": 4,
      "published_at": "2026-10-15T08:30:00Z",
      "title": "Good family trip",
      "body": "...",
      "category_ratings": { "FOOD": 4, "SAFETY_PERCEPTION": 5 }
    }
  ],
  "next_cursor": "MjAyNi0xMC0xNVQwODozMDowMCswMDowMHwuLi4",
  "guest_rating_average": 4.0,
  "guest_rating_count": 1,
  "guest_category_averages": [
    { "category": "FOOD", "average": 4.0, "count": 1 },
    { "category": "SAFETY_PERCEPTION", "average": 5.0, "count": 1 }
  ]
}
```

**The guest's typed name is never in the public feed** (owner, 22 Oct 2026): `author_type` is `GUEST` or `MEMBER`, and a
guest review is shown only as "Anonymous guest · tag". Moderators still see `guest_display_name` in
`GET /staff/moderation/reviews`. `guest_tag` is the guest's public pseudonym, computed by the server from the scope
secret (Guest-Identity-and-Visits 3.1). Clients show it as "Anonymous guest · 1C669-J0TDY" (বেনামী অতিথি). It is `null`
for member reviews and for guest reviews written before 22 Oct 2026. `category_ratings` is `{}` when the reviewer rated
no category. `guest_category_averages` lists only categories with at least one counted rating, in the Section 8 order,
each with its own count.

Only `PUBLISHED` reviews appear. Guest ratings feed Guest Feedback only, never Community Rating (RV 6.2). The response
carries a short public `Cache-Control` TTL (Security 7.1), not `no-store`.

### 5.9 `GET /staff/moderation/reviews`

Query: `after` (cursor over submission time and id, ascending), `limit` (1 to 50, default 20). Returns reviews in
`PENDING` or `UNDER_REVIEW`, oldest first.

```json
{
  "items": [
    {
      "review_id": "...",
      "destination_id": "...",
      "status": "PENDING",
      "version": 1,
      "author_kind": "GUEST",
      "guest_display_name": "Sadia Rahman",
      "language": "BN",
      "overall_rating": 4,
      "visit_month": "2026-09-01",
      "title": "Good family trip",
      "body": "...",
      "conflict_declared": false,
      "submitted_at": "2026-10-15T07:10:00Z"
    }
  ],
  "next_cursor": null
}
```

Moderators need the content to decide, so the queue returns it. The response is `no-store`.

**Current code (20 Oct 2026):** a bare list (at most 100, oldest first) of `review_id`, `status`, `version`,
`counted_rating`, `destination_id`, `guest_display_name`, `overall_rating`, `title`, `body`, `category_ratings` and
`created_at`. Paging and the remaining fields above are still a change required (Section 6).

### 5.10 `POST /staff/moderation/reviews/{review_id}/decisions`

```json
{ "expected_version": 1, "decision": "PUBLISH", "reason_code": "OK", "note": null }
```

`decision` is one of `PUBLISH`, `REJECT`, `HIDE`, `RESTORE`. `reason_code` is 2 to 60 characters; `note` is at most 500.

Allowed transitions: `PUBLISH` and `REJECT` from `PENDING` or `UNDER_REVIEW`; `HIDE` from `PUBLISHED`; `RESTORE` from
`HIDDEN`. Anything else returns `409 INVALID_TRANSITION`.

Response `200`:

```json
{ "review_id": "...", "status": "PUBLISHED", "version": 2, "counted_rating": 4 }
```

`counted_rating` is the contribution of this review currently present in a rating aggregate (Security.md, Schema.md):
the 1 to 5 value when it counts, in Guest Feedback for a Guest review or in the Community score for an eligible Verified
Member review, and `null` when it counts nowhere (never published, rejected, or excluded). It can stay set on a `HIDDEN`
review whose rating was kept. Corrected 6 November 2026 (B1): this text used to say `null` for every Guest review, which
contradicted the rating model. It is a staff-only field and is not in public review responses. Every decision records
actor, reason, note, previous state, new state and time in the audit log, in the same transaction as the rating delta.

### 5.11 `PUT /staff/moderation/reviews/{review_id}/conflict`

```json
{ "expected_version": 2, "conflict_declared": true, "reason_code": "OWNER_LINK", "note": null }
```

Response `200`: same shape as 5.10. Changing the flag on a published review locks the review and the destination
aggregate, removes any previous `counted_rating`, recalculates eligibility and applies the new delta in one transaction
(RV 6.1). The audit log records it as `SET_CONFLICT` or `CLEAR_CONFLICT`.

### 5.12 `GET /destinations`

Query: `after` (optional cursor, at most 300 characters), `limit` (1 to 50, default 20). Returns `PUBLISHED`
destinations ordered by `name_en`, then `id`. The cursor is over `(name_en, id)` and is not reusable on other routes. An
undecodable cursor returns `422`.

```json
{
  "items": [
    {
      "id": "6f1c2c9e-0c0e-4a3b-9a55-2f4f7e1d2b10",
      "name_bn": "কক্সবাজার",
      "name_en": "Cox's Bazar",
      "region_bn": "চট্টগ্রাম বিভাগ",
      "region_en": "Chattogram Division",
      "summary_bn": "...",
      "summary_en": "...",
      "latitude": 21.4272,
      "longitude": 92.0058,
      "community_rating": { "average": null, "count": 0, "category_averages": [] },
      "guest_feedback": {
        "average": 4.5,
        "count": 2,
        "category_averages": [{ "category": "FOOD", "average": 4.5, "count": 2 }]
      },
      "active_advisory_count": 1,
      "last_updated": "2026-10-19T06:00:00Z"
    }
  ],
  "next_cursor": null
}
```

All text fields carry both languages in every response, so the client picks the language and an offline pack needs only
one fetch. Profile fields are `null` until content is entered (R01). `community_rating.average` stays `null` until
Verified Member ratings exist; Guest Feedback is never mixed into it (RV 6.2). `active_advisory_count` counts published
advisories that are in effect and not expired on the Asia/Dhaka date.

### 5.13 `GET /destinations/{destination_id}`

Query: `include_expired` (boolean, default `false`). Returns one `PUBLISHED` destination. A draft, archived or unknown
destination returns `404` with the same body, so existence is not leaked.

```json
{
  "id": "6f1c2c9e-0c0e-4a3b-9a55-2f4f7e1d2b10",
  "name_bn": "...",
  "name_en": "...",
  "region_bn": "...",
  "region_en": "...",
  "summary_bn": "...",
  "summary_en": "...",
  "seasonality_bn": "...",
  "seasonality_en": "...",
  "restrictions_bn": "...",
  "restrictions_en": "...",
  "latitude": 21.4272,
  "longitude": 92.0058,
  "community_rating": { "average": null, "count": 0, "category_averages": [] },
  "guest_feedback": { "average": null, "count": 0, "category_averages": [] },
  "guide_items": [
    {
      "id": "...",
      "category": "ATTRACTION",
      "sort_order": 0,
      "title_bn": "...",
      "title_en": "...",
      "body_bn": "...",
      "body_en": "...",
      "provenance": {
        "source_type": "TEAM_RESEARCH",
        "source_ref": "https://example.org/source",
        "publisher": "Abhijatri content team",
        "effective_on": "2026-10-01",
        "verified_on": "2026-10-15",
        "next_review_on": "2027-01-15",
        "licence": "CC-BY-4.0"
      }
    }
  ],
  "advisories": [
    {
      "id": "...",
      "severity": "CAUTION",
      "title_bn": "...",
      "title_en": "...",
      "text_bn": "...",
      "text_en": "...",
      "effective_on": "2026-10-01",
      "valid_until": "2026-12-01",
      "state": "CURRENT",
      "provenance": {
        "source_type": "OFFICIAL",
        "source_ref": "...",
        "publisher": "...",
        "effective_on": "2026-10-01",
        "verified_on": "2026-10-15",
        "next_review_on": null,
        "licence": "..."
      }
    }
  ],
  "contacts": [
    {
      "id": "...",
      "kind": "TOURIST_POLICE",
      "name_bn": "...",
      "name_en": "...",
      "phone": "+880 341-62000",
      "address_bn": null,
      "address_en": null,
      "latitude": null,
      "longitude": null,
      "provenance": { "...": "same shape as above" }
    }
  ],
  "content_licence": "CC-BY-4.0",
  "content_verified_on": "2026-10-15",
  "as_of": "2026-10-19",
  "stale_after_days": 30,
  "last_updated": "2026-10-19T06:00:00Z"
}
```

Rules:

- Only published guide items, advisories and contacts appear. `guide_items` are ordered by category, then `sort_order`;
  `advisories` by severity (most severe first), then `valid_until`; `contacts` by kind, then name.
- **Advisory state** is computed on read from the Asia/Dhaka date `as_of`, never stored:

| `state`             | Meaning                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `CURRENT`           | In effect (`effective_on <= as_of <= valid_until`) and verified within `stale_after_days`.                                 |
| `STALE`             | In effect, but last verified more than `stale_after_days` ago. The client shows it distinctly with its `verified_on` date. |
| `EXPIRED`           | `as_of > valid_until`. Returned only with `include_expired=true`; never presented as current.                              |
| `NOT_YET_EFFECTIVE` | `as_of < effective_on`. Never returned by this route.                                                                      |

- Every advisory and contact carries `provenance` (PF 17). `researcher` and `reviewer` names stay internal and are never
  returned.
- Contacts are public institution and emergency numbers only; no personal contacts are stored.
- `phone` matches `^\+?[0-9][0-9 -]{2,30}$` (for example `999`).
- Both public destination routes send `Cache-Control: public, max-age=60` and a weak `ETag`; a matching `If-None-Match`
  returns `304` with no body. They are CORS simple requests (no custom headers, no credentials). Because the payload
  carries both languages, it does not vary by `Accept-Language`.
- `category_averages` (in both rating objects, list and profile) has the same shape and rules as
  `guest_category_averages` in 5.8: only counted categories, Section 8 order, each with its count. Guest and Community
  category averages are never merged.
- `community_rating` also carries `score` and `seeded_selection` (added 20 Oct 2026).
  - `score` is the Bayesian Community Rating `(sum + 5 × 3.5) / (count + 5)` (RV 6.1). It is `null` until `count >= 5`.
  - `seeded_selection` is `true` while the score is `null`. The client then shows "Seeded Destination Selection" instead
    of a score (RV 6.4).
  - Clients display these values and never compute the rating themselves.

### 5.14 `POST /guest-visits`

Counts one visitor-day (Guest-Identity-and-Visits 4.2). Nothing identifies the guest; the guest tag, name and scope
secret never reach this route.

```http
POST /api/v1/guest-visits
Content-Type: application/json

{ "first_visit": true }
```

Response `204 No Content`, `Cache-Control: no-store`.

- **The body is exactly one boolean.** Any other field (name, tag, secret, device id) returns `422 UNKNOWN_FIELD`; a
  missing `first_visit` returns `422 REQUIRED`.
- **What is stored:** one `HINCRBY` on the Redis hash `abj:{APP_ENV}:visits:{YYYY-MM-DD}` (field `guest_new` or
  `guest_returning`, TTL 8 days). Finished days are rolled up into `visit_daily_stats` (four integers per day). No
  server row per visit or per guest exists.
- **Once per Asia/Dhaka day per browser.** The client sends nothing when `abhijatri_last_visit_on` is today.
  `first_visit` is `true` only when the browser has never been counted.
- **Best effort.** If Redis is slow or down the route still returns `204`; the miss is counted as `visits_dropped` and
  shown on the ops dashboard. `VISIT_COUNTER_ENABLED=false` stops counting.
- **Limits.** Burst `RATE_LIMIT_GUEST_VISIT` (default `20/minute`), then the durable `GUEST_VISITS_PER_NETWORK_PER_HOUR`
  (default 60) returning `429 RATE_LIMITED` with `Retry-After`.
- The response carries no number, so traffic volume is not public.

**Client flow** (`frontend/src/api/guests.ts`, `recordDailyVisit`): on every app load, if this browser was not counted
today, send `{ "first_visit": <no abhijatri_first_visit_on yet> }`, then store today in `abhijatri_last_visit_on` (and
`abhijatri_first_visit_on` the first time).

### 5.15 `GET /review-parameters`

This route returns the review form and the rating rules, so the client renders them from the server and never hard-codes
them. `POST /reviews/guest` validates against the same constants (`backend/app/review_parameters.py`). A test fails if
the published limits and the validation schema ever disagree. The response is public, with a short TTL.

```json
{
  "version": "2026-10-20",
  "overall_rating": { "required": true, "min": 1, "max": 5 },
  "categories": [
    {
      "code": "CLEANLINESS",
      "name": { "bn": "পরিচ্ছন্নতা", "en": "Cleanliness" },
      "prompt": { "bn": "...", "en": "How clean were the area, stay and toilets?" },
      "required": false,
      "min": 1,
      "max": 5
    }
  ],
  "note": { "field": "body", "required": true, "min_length": 20, "max_length": 6000 },
  "title": { "field": "title", "required": true, "min_length": 3, "max_length": 160 },
  "display_name": { "field": "guest_display_name", "required": true, "min_length": 1, "max_length": 80 },
  "traveller_types": [{ "value": "SOLO", "label": { "bn": "একা", "en": "Solo" } }],
  "comfort_tiers": [{ "value": "ECONOMY", "label": { "bn": "সাশ্রয়ী", "en": "Economy" } }],
  "languages": [{ "value": "BN", "label": { "bn": "বাংলা", "en": "Bangla" } }],
  "rating_rules": {
    "guest_feedback": "...",
    "community_rating": "...",
    "category_averages": "...",
    "community_prior_mean": 3.5,
    "community_prior_weight": 5,
    "community_min_reviews": 5
  }
}
```

**How the rating is calculated** (RV 3.1, A2 and 6):

- A review has one required overall rating from 1 to 5, any of the seven optional category ratings (1 to 5; missing
  means not applicable), and a required note (`body`).
- **Guest Feedback** is the mean overall rating of published Guest reviews.
- **Community Rating** is the Bayesian `score` over eligible Verified Member reviews (5.12). It is shown only from five
  reviews.
- **Category averages** are computed per audience and never merged.
- The overall rating **is calculated by the server** since 12 Nov 2026: the mean of the seven required category ratings,
  rounded to a whole number, published here in `rating_rules.overall_rating`. Every category has `required: true`. The
  note's `min_length` is 1 (Review.md amendment A6, Decisions 2026-11-11 and 2026-11-12).

### 5.16 Operations API: `/ops/*` (System Monitoring Dashboard)

Private, read-only API for the ops dashboard (`Docs/System-Monitoring-Dashboard.md` 3 to 6).

- **Credential:** `Authorization: Bearer <OPS_DASHBOARD_TOKEN>` only (never a URL, cookie or log). When the variable is
  unset every `/ops` route is `404`. A wrong or missing token is `401 AUTH_REQUIRED`; after 10 failures per network per
  hour the network gets `429 RATE_LIMITED`.
- **Caching:** every response is `no-store`. Burst limit 60 requests per minute.
- **Content:** aggregates and system state only. No names, guest tags, secrets, receipts, IP addresses, emails or review
  bodies.

| Route                                       | Returns                                                                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /ops/panels`                           | `{ "panels": [{ id, title {bn,en}, version, refresh_seconds, permission, sources, owner }] }`                                                   |
| `GET /ops/panels/{panel_id}?days=7\|30\|90` | One panel (shape below); unknown id is `404`                                                                                                    |
| `GET /ops/overview?days=7\|30\|90`          | `{ generated_at, days, panels: [...] }`. First rolls up any missing finished day (best effort).                                                 |
| `POST /ops/jobs/visit-rollup`               | `{ "rolled_up": ["2026-10-21"] }`. Idempotent; `503` when Redis is not reachable.                                                               |
| `POST /ops/jobs/rating-reconciliation`      | `{ destinations_checked, drifts, clean }`. Detect-only nightly reconciliation (Review.md 6.3); never changes a total; drift alerts superadmins. |

Panel shape (dashboard doc 6.2):
`{ id, version, title, status: ok|degraded|unavailable, generated_at, refresh_seconds, sources: [{name, fresh_at}], blocks: [...], notes: [{bn,en}] }`.
Block types are `stat` (`value`, optional `limit`, `level`, `hint`), `series` (`points: [{date, value}]`, `null` = no
data), `table` (`columns`, `rows`) and `status` (`value`, `level`). A missing number is `null`, never `0`.

Panels: `visitors`, `content`, `reviews`, `traffic`, `health`, `members`.

### 5.17 Authentication: `/auth/*` (R04, implemented 27 October 2026)

All responses are `no-store`. Identity is Supabase Auth, proxied by this API; no body ever contains a token. A write
from a browser must carry an allowed `Origin`. Cookie-authenticated writes also need `X-CSRF-Token` from
`GET /auth/csrf`.

| Route                               | Request body                                                                                                                                                                                                                                                                                                                                                                                                                     | Response                                                                                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /auth/register`               | `{ email, password, display_name, turnstile_token? }`; password at least 10 characters with a letter and a digit, and not listed in a known data breach (`422` field `password`, code `BREACHED`; the same rule applies to `/auth/password-reset/confirm`, before the one-time link is spent; the check fails open and sends only a 5-character hash prefix to Have I Been Pwned); display name 1 to 80 characters, not reserved | `202 { "status": "verification_sent" }`, identical for new and existing addresses. `409 RESERVED_DISPLAY_NAME`, `422 VALIDATION_FAILED` |
| `POST /auth/verify-email`           | `{ token_hash }` from the emailed link                                                                                                                                                                                                                                                                                                                                                                                           | `200 { "status": "verified" }`; no session is created. `422 TOKEN_INVALID_OR_EXPIRED`                                                   |
| `POST /auth/resend-verification`    | `{ email }`                                                                                                                                                                                                                                                                                                                                                                                                                      | `202`, identical for any address                                                                                                        |
| `POST /auth/login`                  | `{ email, password }`                                                                                                                                                                                                                                                                                                                                                                                                            | `200` session payload (below) and the two cookies. `401 INVALID_CREDENTIALS`, `403 EMAIL_NOT_VERIFIED`, `403 ACCOUNT_DISABLED`, `429`   |
| `POST /auth/logout?scope=local\|global` | none; needs `X-CSRF-Token`; `scope` defaults to `local` (this device only); `global` is the separate "sign out on all devices" action (#170)                                                                                                                                                                                                                                                                                                                                                                                                       | `204`; cookies cleared and the Auth session revoked                                                                                     |
| `POST /auth/password-reset/request` | `{ email, turnstile_token? }`                                                                                                                                                                                                                                                                                                                                                                                                    | `202 { "status": "reset_sent" }`, identical for any address                                                                             |
| `POST /auth/password-reset/confirm` | `{ token_hash, new_password }`                                                                                                                                                                                                                                                                                                                                                                                                   | `200 { "status": "password_changed" }`; every session of the account ends. The password is checked before the one-time link is spent    |
| `GET /auth/csrf`                    | none                                                                                                                                                                                                                                                                                                                                                                                                                             | `{ "csrf_token": "..." }` bound to the session                                                                                          |
| `GET /auth/session`                 | none                                                                                                                                                                                                                                                                                                                                                                                                                             | `{ "authenticated": false }` or the session payload. Counts the member's visit day once per Dhaka day                                   |
| `POST /auth/mfa/enroll`             | none (CSRF)                                                                                                                                                                                                                                                                                                                                                                                                                      | `{ factor_id, secret, uri, qr_code }` for an authenticator app                                                                          |
| `POST /auth/mfa/verify`             | `{ factor_id, code }` (6 digits, CSRF)                                                                                                                                                                                                                                                                                                                                                                                           | `{ aal: "aal2", auth_time, csrf_token }` and new cookies                                                                                |
| `POST /auth/reauth`                 | `{ password, code? }` (CSRF); `code` required when TOTP is enrolled                                                                                                                                                                                                                                                                                                                                                              | `{ aal, auth_time, csrf_token }` and new cookies                                                                                        |

Session payload:
`{ authenticated: true, user: { id, email, display_name, email_verified }, role: null | "moderator" | "superadmin", aal: "aal1" | "aal2", mfa_factors: [{ id, type }], auth_time }`.
Cookies: `__Host-abhijatri_session` (access token, lifetime of the token) and `__Host-abhijatri_refresh` (30 days), both
`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`.

### 5.18 Staff API: `/admin/*` (Moderation spec 8, Gantt R10 and R11; implemented 27 October 2026)

Needs a member session that holds an active staff role (`user_roles`, read from the database on every request) and
passed TOTP (`aal2`). Everyone else gets `404`; a role that is too low gets `403`. All responses are `no-store`; writes
need `X-CSRF-Token`. Decisions accept an `Idempotency-Key` (8 to 100 characters of letters, digits, `-`, `_`): the same
key and payload returns the first result, the same key with another payload is `409 IDEMPOTENCY_KEY_REUSED`.

| Route                                                                                   | Who                                              | Body and result                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/queue?task_type=&limit=&after=`                                             | staff                                            | `{ items: [{ id, task_type, subject_id, status, required_role, escalated, claimed_by, lease_expires_at, version, claimable, lease_active, lease_token (holder only), subject }], next_cursor, total_open, generated_at }`, oldest and highest priority first. `next_cursor` (or `null`) is passed as `after` for the next page; `total_open` counts every open task under the same `task_type` filter (#152). `subject` carries the review or report content.                                                                                                                                                         |
| `POST /admin/tasks/{task_id}/claim`                                                     | staff                                            | The task with `lease_token`. `409 TASK_NOT_AVAILABLE` while another live lease exists; `403` when escalated above the caller. A lease lasts 5 minutes; an expired one can be taken over.                                                                                                                                                                                                                                                     |
| `POST /admin/tasks/{task_id}/heartbeat` and `POST /admin/tasks/{task_id}/release`       | holder                                           | `{ lease_token }`. `409 LEASE_LOST` when the lease expired or moved.                                                                                                                                                                                                                                                                                                                                                                         |
| `POST /admin/tasks/{task_id}/escalate`                                                  | holder                                           | `{ lease_token, reason }`. The task now needs a superadmin and the holder's lease ends.                                                                                                                                                                                                                                                                                                                                                      |
| `POST /admin/submissions/{review_id}/moderation-actions`                                | staff                                            | `{ task_id, lease_token, expected_version, decision: PUBLISH\|REJECT\|HIDE\|RESTORE, reason_code, note? }` -> `{ review_id, status, version, counted_rating, task_id }`. Order: role, lease, state and version, action row, audit row, event, one commit. `409 REVIEW_VERSION_CONFLICT`, `409 LEASE_LOST`, `422 TRANSITION_NOT_ALLOWED`, `403 SELF_MODERATION_FORBIDDEN`.                                                                    |
| `POST /admin/submissions/{review_id}/conflict`                                          | staff                                            | `{ expected_version, conflict_declared, reason_code, note? }`                                                                                                                                                                                                                                                                                                                                                                                |
| `POST /admin/members/{user_id}/verification/revoke`                                     | staff                                            | `{ reason_code }` -> `{ user_id, verification_id, reviews_uncounted }`. Ends the member's Verified status for abuse and removes every rating they contributed from the destination totals, in one transaction (Review.md 6.3). The reviews stay published. `404` when no active Verified Member record exists (also the answer to a repeat), `403` for your own account. Audited as `verification.revoke_for_abuse`; the member is notified. |
| `POST /admin/ratings/reconcile`                                                         | superadmin                                       | `{ repair?: false }` -> `{ destinations_checked, repaired, drifts: [{ destination_id, kind: community\|guest\|category\|review, key, stored, expected, repairable }] }`. Recomputes every destination's totals from the review rows. `repair: false` never changes a total; `repair: true` overwrites drifting totals under row locks with one `ratings.reconcile_repair` audit event each. `review` drifts are reported only.               |
| `GET /admin/rating-evidence`                                                            | staff                                            | `{ threshold, verified_members: { active, ever_approved }, verification_turnaround_hours: { decisions, median, maximum }, destinations: [{ destination_id, name_en, eligible_reviews, mode: top_rated\|seeded }] }` (Review.md 6.4 semester evidence).                                                                                                                                                                                       |
| `POST /admin/bulk/moderation-actions`                                                   | staff                                            | `{ items: [{ review_id, ...decision body }] }` (at most 25). Each item is atomic; the answer lists `{ review_id, ok, result \| error }` per item plus `succeeded` and `failed`.                                                                                                                                                                                                                                                              |
| `POST /admin/reports/{report_id}/transition`                                            | staff                                            | `{ to: in_review\|actioned\|dismissed, expected_version, reason_code, note?, task_id, lease_token }`. Allowed: `open` -> `in_review`, `actioned`, `dismissed`; `in_review` -> `actioned`, `dismissed`. Anything else is `422 TRANSITION_NOT_ALLOWED`.                                                                                                                                                                                        |
| `GET /admin/audit-events?action=&target_type=&target_id=&actor_user_id=&before=&limit=` | staff                                            | Newest first, `{ items, next_before }`                                                                                                                                                                                                                                                                                                                                                                                                       |
| `GET /admin/audit-events/{event_id}`                                                    | staff                                            | One event; `id` is globally unique                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET /admin/staff`                                                                      | superadmin                                       | Active staff and roles                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `GET /admin/users?q=`                                                                   | superadmin                                       | `{ items: [{ user_id, display_name, email, status, role }] }`: accounts whose email contains `q` (3 or more characters, at most 10 rows), to pick someone for a role                                                                                                                                                                                                                                                                         |
| `POST /admin/staff/{user_id}/role`                                                      | superadmin, password confirmed within 10 minutes | `{ role: moderator\|superadmin\|null, reason }`. Serialised on a guard row; `409 LAST_SUPERADMIN` when it would remove the last superadmin; `403 REAUTH_REQUIRED` when the confirmation is old.                                                                                                                                                                                                                                              |
| `GET /admin/monitoring/summary`                                                         | staff                                            | `{ queue_depth, oldest_open_task_age_seconds, escalated_open, expired_claims, open_reports, outbox_pending, denied_last_24h, generated_at }`                                                                                                                                                                                                                                                                                                 |
| `POST /reviews/{review_id}/reports`                                                     | member (CSRF)                                    | `{ reason_code: spam\|offensive\|false_information\|privacy\|conflict_of_interest\|other, details? }` -> `201 { report_id, state, version }`. Only published reviews can be reported (`404` otherwise); `409 DUPLICATE_OPEN_REPORT`; `403` for your own review.                                                                                                                                                                              |

Denied attempts by staff (`403`) are written to the audit log as `denied.<action>`.

### 5.19 Verification, enforcement, appeals and notifications (implemented 27 October 2026)

Member routes need a session (writes: CSRF). Staff routes follow 5.18 (404 for non-staff, 403 for a lower role, lease
and version checks, audit and outbox in one transaction).

| Route                                                                 | Who                                                | Body and result                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /verifications/mine`                                             | member                                             | `{ verified_member, case: { id, state, version, statement, decision_note, evidence: [{id, status, content_type}] } \| null }`                                                                                                                                                                                                                |
| `POST /verifications`                                                 | member                                             | `{ statement? }` -> `201` case. `409 VERIFICATION_ALREADY_OPEN`, `409 ALREADY_VERIFIED`, `403 ACCOUNT_RESTRICTED`                                                                                                                                                                                                                            |
| `POST /verifications/{case_id}/evidence`                              | applicant                                          | `{ content_type: image/jpeg\|image/png\|application/pdf, size_bytes <= 5 MB }` -> `{ evidence_id, upload_url }`; the browser `PUT`s the file to `upload_url` (one-time, private bucket). At most 3 files                                                                                                                                     |
| `POST /verifications/{case_id}/evidence/{evidence_id}/complete`       | applicant                                          | Confirms the file is in Storage -> `{ id, status: "uploaded" }`; `422` if it is not there                                                                                                                                                                                                                                                    |
| `POST /verifications/{case_id}/respond`                               | applicant                                          | `{ statement }` while `needs_clarification` -> back to `in_review` and the queue                                                                                                                                                                                                                                                             |
| `POST /verifications/{case_id}/withdraw`                              | applicant                                          | Withdraws an open case                                                                                                                                                                                                                                                                                                                       |
| `POST /admin/verification-cases/{case_id}/transition`                 | staff holding the task                             | `{ to: in_review\|needs_clarification\|approved\|rejected\|escalated, expected_version, reason_code, note?, task_id, lease_token }`. Approval needs an uploaded file (`422 EVIDENCE_REQUIRED`); a question needs `note`; escalated cases are decided by a superadmin. Nobody decides their own case                                          |
| `POST /admin/verification-cases/{case_id}/evidence/{evidence_id}/url` | the staff member holding the case, or a superadmin | `{ url, expires_in: 60 }`; every view is audited as `evidence.viewed`                                                                                                                                                                                                                                                                        |
| `GET /admin/enforcement-cases?state=`                                 | staff                                              | Cases with their review or account and sanctions                                                                                                                                                                                                                                                                                             |
| `POST /admin/enforcement-cases`                                       | staff                                              | `{ review_id \| user_id, reason_code, note?, emergency, counts_toward_rating, sanction?: { kind: warning\|posting_restriction\|suspension, ends_at? , review_on? } }` -> `201`. A review is taken down (hidden); an emergency gets a superadmin follow-up within 24 h; a suspension needs a superadmin and disables the account while active |
| `POST /admin/enforcement-cases/{case_id}/actions`                     | staff (emergency: superadmin)                      | `{ action: remove\|restore\|close\|reverse_sanction, expected_version, reason_code, note?, counts_toward_rating?, sanction_id? }`                                                                                                                                                                                                            |
| `GET /appeals/mine`                                                   | member                                             | `{ appeals: [...], appealable: [{ target_type, target_id, label, decided_at, deadline_at, open, appeal_state }] }`                                                                                                                                                                                                                           |
| `POST /appeals`                                                       | member with standing                               | `{ target_type: moderation_action\|enforcement_case\|verification_case, target_id, reason }` -> `201`. Deadline: end of the 30th day after the decision, Asia/Dhaka (`409 APPEAL_WINDOW_CLOSED`); one appeal per decision (`409 DUPLICATE_APPEAL`, also after a decision; a withdrawn appeal may be filed again)                             |
| `POST /appeals/{appeal_id}/withdraw`                                  | appellant                                          | While `received` or `in_review`                                                                                                                                                                                                                                                                                                              |
| `POST /admin/appeals/{appeal_id}/decision`                            | staff holding the task, not the original decider   | `{ outcome: upheld\|overturned, expected_version, note, task_id, lease_token }`; `403 APPEAL_REVIEWER_NOT_INDEPENDENT`. Overturning restores a hidden review, sends a rejected review back to the queue, grants a rejected verification, or reverses an enforcement and its sanctions. The original decision is kept                         |
| Notifications                                                         | member                                             | Moved to section 5.21 (Notification system v1.1).                                                                                                                                                                                                                                                                                            |

### 5.20 Member reviews with photos and videos (implemented 27 October 2026)

Owner decisions, 27 Oct 2026: any signed-in member (confirmed email) may attach media, not only Verified Members; video
follows Review.md amendment A4 **without transcoding**. Guests stay text-only. Member routes need a session and the CSRF
token.

| Route                                                       | Who                                                | Body and result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /reviews/member`                                      | member (CSRF), 20/hour                             | The 5.2 body without `guest_scope_secret`, `guest_display_name` and `turnstile_token`. The author and public name come from the session. `201 { review_id, status, version, duplicate_recovered }`; the same `client_draft_id` and receipt return `200` with `duplicate_recovered: true`; an `Idempotency-Key` (Section 3) replays the first response. `409 MEMBER_REVIEW_EXISTS` for a second active review of the same destination and visit month                                                                                                                             |
| `POST /reviews/{review_id}/media-intents`                   | the author, while the review is `PENDING`, 30/hour | `{ content_type: image/jpeg\|image/png\|image/webp\|video/mp4, size_bytes, alt_text (1-250), caption? (<=300), ownership_declared: true }` -> `201 { media_id, kind, upload_url, max_bytes }`. The browser `PUT`s the file to `upload_url` (one-time, private bucket `review-media`, `quarantine/`). At most 5 images (8 MiB each) and 1 video (50 MiB); field errors `TYPE`, `TOO_LARGE`, `TOO_MANY`. Someone else's review is `404`; after the moderator's decision `422 TRANSITION_NOT_ALLOWED`                                                                               |
| `POST /reviews/{review_id}/media/{media_id}/complete`       | the author                                         | The server reads the object: images must really be JPEG, PNG or WebP of at most 20 megapixels and are re-encoded to WebP (long edge <= 2048 px) with no EXIF/GPS; videos must be MP4 with H.264 video, AAC audio and at most 60 s, and their metadata boxes and extra tracks are blanked in place (no transcoding). `200 { id, kind, state: "pending", content_type, width, height, duration_ms, size_bytes }`. A bad file is deleted and answers `422` with field `file` and code `BROKEN`, `TYPE`, `TOO_MANY_PIXELS`, `TOO_LARGE`, `TOO_LONG`, `VIDEO_CODEC` or `NOT_UPLOADED` |
| `POST /reviews/{review_id}/media/{media_id}/remove`         | the author, while `PENDING`                        | `204`; deletes the objects and frees the place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST /admin/submissions/{review_id}/media/{media_id}/url`  | staff                                              | `{ url, expires_in: 300 }` for the checked copy, to look before deciding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `GET /admin/media?state=pending\|approved\|rejected&limit=` | staff                                              | Recent media with `review_id`, `review_status`, `destination_id`, `decided_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST /admin/media/{media_id}/decision`                     | staff                                              | `{ decision: approve\|reject, reason_code }`: corrects a decision made with the review (`422 TRANSITION_NOT_ALLOWED` for pending or removed media). Audited as `media.approve` / `media.reject` with `from` and `to`                                                                                                                                                                                                                                                                                                                                                             |

Moderation: the queue item of a review lists its pending media (`subject.media`).
`POST /admin/submissions/{review_id}/moderation-actions` accepts `rejected_media_ids` (PUBLISH only): those are rejected
and the rest approved; REJECT rejects all. The decision, the media states and the audit record (`metadata.media`) commit
together. The public feed (5.8) adds `author_display_name` for member reviews and
`media: [{ id, kind, content_type, url, alt_text, caption, width, height, duration_ms }]` with approved media only;
`url` is a signed link valid for one hour. Uploads not completed within 24 hours are purged by the retention job.

### 5.21 Notification system v1.1 (implemented 28 October 2026)

Implements `Docs/Notification-Documentation.md`. Member routes need a session (writes: CSRF). Superadmin routes follow
5.18 (404 for non-staff, 403 for moderators, TOTP) and every write is audited. Responses never contain an email address,
subject or message body of an email; deliveries show only a prefix of the address HMAC.

**Member inbox**

| Route                                                                     | Body and result                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /notifications?limit=1..50&cursor=&archived=false&unread_only=false` | `{ items: [{ id, kind, category, priority, critical, audience, title {bn,en}, body {bn,en}, link, created_at, read, archived }], next_cursor, unread }`, newest first. `422 INVALID_CURSOR`. Staff notices (`audience: staff`) appear only while the person holds a staff role. |
| `GET /notifications/unread-count`                                         | `{ unread }` (archived items are not counted)                                                                                                                                                                                                                                   |
| `PATCH /notifications/{notification_id}`                                  | `{ read?: bool, archived?: bool }` on your own item only (`404` otherwise; any other field `422`) → the item plus `unread`                                                                                                                                                      |
| `POST /notifications/mark-all-read`                                       | `{ unread: 0 }`                                                                                                                                                                                                                                                                 |
| `GET /notification-preferences`                                           | `{ standard_email_mode: immediate\|digest\|off, digest_timezone, digest_local_time: "HH:MM", always_immediate: ["critical","high"] }`; default `digest`, `Asia/Dhaka`, `08:00`                                                                                                  |
| `PUT /notification-preferences`                                           | Same three fields; the zone must be an IANA name. Critical and high-priority notices are always emailed at once and cannot be switched off.                                                                                                                                     |
| `GET /notifications/stream`                                               | Server-Sent Events: `unread` on connect, then `notification` events. Best effort only: the inbox above is the source of truth, and the page refetches after a reconnect.                                                                                                        |

**Superadmin monitoring and templates**

| Route                                                                                             | Body and result                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/notification-deliveries?status=&limit=`                                               | `{ items: [{ id, notification_id, digest_id, kind, channel, status, attempt_count, next_attempt_at, provider, destination_ref, last_error_code, created_at, updated_at }], counts }`                                               |
| `GET /admin/notification-deliveries/{delivery_id}`                                                | The delivery plus `provider_message_id`, `last_error_summary` (redacted) and `attempts: [{ attempt_number, outcome, started_at, finished_at, error_class, error_code, redacted_error_summary }]`                                   |
| `POST /admin/notification-deliveries/{delivery_id}/retry`                                         | `{ reason }`; only `ambiguous` or `failed_permanently` (`422 TRANSITION_NOT_ALLOWED` otherwise). Audited `notification.delivery_retried`.                                                                                          |
| `GET /admin/notification-outbox?status=pending\|processing\|processed\|retry\|dead_letter&limit=` | `{ items: [{ id, event_type, aggregate_type, aggregate_id, status, attempts, next_attempt_at, last_error_code, created_at, processed_at }], counts, oldest_unprocessed_at }`                                                       |
| `GET /admin/notification-suppressions?active=true`                                                | Suppressions with an HMAC prefix, never the address                                                                                                                                                                                |
| `POST /admin/notification-suppressions`                                                           | `{ email, channel: "email", reason_code }` → `201`; `422 ALREADY_SUPPRESSED` field code. Audited.                                                                                                                                  |
| `DELETE /admin/notification-suppressions/{suppression_id}`                                        | `{ removal_reason }` → the removed row. Audited.                                                                                                                                                                                   |
| `GET /admin/notification-templates`                                                               | Every template key with its allowed variables, audience, live priority/email/enabled and active versions                                                                                                                           |
| `GET /admin/notification-templates/{template_key}/versions`                                       | All versions of every channel and language                                                                                                                                                                                         |
| `POST /admin/notification-templates/{template_key}/versions`                                      | `{ channel: in_app\|email, locale: bn\|en, subject_template?, title_template?, body_template }` → `201` draft with the next version number. Only the key's allowed `{variables}` (`UNKNOWN_VARIABLE`, `BAD_PLACEHOLDER`). Audited. |
| `POST /admin/notification-templates/{template_key}/versions/{version}/activate`                   | `{ channel, locale }`: the version becomes active and the previous active one is retired (one active per key/channel/locale; a retired version cannot come back, `422`). Audited.                                                  |
| `PATCH /admin/notification-rules/{template_key}`                                                  | `{ priority?, email?, enabled? }` for an existing catalogue rule only (`404` otherwise). Audited.                                                                                                                                  |
| `POST /admin/tasks/{task_id}/assign`                                                              | Superadmin: `{ user_id: uuid \| null }`. Notifies the assignee (task or appeal assigned) and the previous assignee (unassigned). Audited.                                                                                          |

**Provider webhook (no session; provider authentication instead)**

`POST /webhooks/notifications/{provider}` (`resend` or `brevo`): Resend uses the Svix signature (`svix-id`,
`svix-timestamp`, `svix-signature`, secret `RESEND_WEBHOOK_SECRET`); Brevo sends
`Authorization: Bearer <BREVO_WEBHOOK_TOKEN>`. A timestamp outside 5 minutes, a wrong signature or a non-JSON body is
refused (`403`/`422`) and counted for the anomaly alert; a provider without a configured secret is `404`. Each
`(provider, provider_event_id)` is processed once (`{ status: "processed" | "duplicate" }`). Delivered marks the
delivery `delivered`; a hard bounce marks it `bounced` and suppresses the address; a complaint suppresses it.

**Behaviour**

- Producers write `outbox_events` in the business transaction (`app/notify/events.py`, unique `dedupe_key`, captured
  staff recipients and the recipient policy). The worker claims with `FOR UPDATE SKIP LOCKED` and a lease, creates one
  notification per event, recipient and kind, and retries a failing event with backoff until `dead_letter` (6 tries).
- The catalogue (`app/notify/registry.py`) maps events to the kinds of spec section 3. Staff captured at event time are
  re-checked against their current role; the person whose role is revoked is still told (as a member notice).
- Email: critical and high-priority items at once, others by preference (immediate, daily digest at the person's local
  time, or off). The current verified address is read at send time; unverified or suppressed addresses are `skipped`.
  Retries after about 1 min, 5 min, 30 min and 2 h with jitter, then `failed_permanently`; a timeout is `ambiguous` and
  never resent automatically; a worker that dies mid-send leaves `ambiguous` (lease reconciliation). Every try has an
  attempt row.
- Alerts (deduplicated per window, also logged at ERROR): lease expiring (holder), queue overdue (moderators, daily),
  escalation, repeated denials, delivery failures (5/hour), outbox backlog (older than 10 minutes), webhook anomalies
  (5/hour).
- Retention: per-row `expires_at` (90 days, critical 24 months); items linked to an open appeal are kept until it
  closes; processed outbox rows go after 30 days unless still referenced.

### 5.22 Review reporting, moderation actions and the audit log (R11, implemented 1 November 2026)

**Report reasons** (one list, `app/report_reasons.py`): `spam`, `harassment`, `false_information`, `privacy`,
`impersonation`, `safety_misinformation`, `copyright`, `conflict_of_interest`, `other`. The older `offensive` is
accepted and stored as `harassment`. `removal_request` exists only for the anonymous removal route below. `privacy`,
`safety_misinformation` and `conflict_of_interest` reports from a **member** take the review's rating out of the totals
while the report is open; the review text stays public (Review.md 5.4, 6.1). Anonymous reports never touch a rating.

| Route                                                      | Who           | Body and result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /reviews/{review_id}/reports`                        | member (CSRF) | `{ reason_code, details? }` (details at most 1000) -> `201 { report_id, state, version }`. `404` unpublished or unknown, `403` your own review or `ACCOUNT_RESTRICTED`, `409 DUPLICATE_OPEN_REPORT`, `422` unknown reason, `429` over 20 reports an hour or 5 for one review a day. Audited `report.create`.                                                                                                                                                                                                                                                           |
| `GET /reports/mine?limit=&cursor=`                         | member        | `{ items: [{ id, review_id, reason_code, state, created_at }], next_cursor }`. Only your own; no staff notes or contact.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `POST /public/review-reports`                              | anyone        | `{ review_id, reason_code, details?, contact?, turnstile_token }` -> `202 { received: true }`. Origin check, Turnstile, 5 an hour and 20 a day per network. The answer is the same whether or not the review exists, is published, or the visitor already reported it. `contact` is an email or a phone number, optional, staff-only, erased 30 days after the report closes. Audited `report.create_anonymous` (no address, contact or text in the row).                                                                                                              |
| `POST /public/removal-requests`                            | anyone        | `{ review_id, statement (10 to 1000), contact (required), turnstile_token }` -> `202 { received: true }`. The author lost the receipt; a moderator checks ownership out of band. Queue priority 2. Audited `removal_request.create`.                                                                                                                                                                                                                                                                                                                                   |
| `POST /admin/reports/{report_id}/hide-pending`             | staff         | `{ expected_version, reason_code (group hide), counts_toward_rating?: false, task_id, lease_token }` -> `{ report_id, state: in_review, version, case_id, review_status: HIDDEN, review_version, counted_rating }`. Hides a reported review until a decision is recorded, as a takedown case; a moderator's choice, never automatic. `counts_toward_rating: true` keeps the review's counted rating while it is hidden. `422 TRANSITION_NOT_ALLOWED` when the review is not published or the report is closed. Audited `report.hide_pending` and `enforcement.opened`. |
| `POST /admin/reviews/{review_id}/reopen`                   | superadmin    | `{ expected_version, reason_code (group reopen), note? }` -> `{ review_id, status: PENDING, version }`. A rejected review goes back to the queue within 30 days of the rejection; `409 REOPEN_WINDOW_CLOSED` after that or once its text was purged. Audited `review.reopen`; the author is told.                                                                                                                                                                                                                                                                      |
| `GET /admin/reviews?status=REJECTED\|HIDDEN&limit=&after=` | staff         | `{ items: [{ review_id, destination_id, status, version, author, title, overall_rating, counted_rating, decided_at, reason_code, purged, recoverable_until }], next_cursor }`. Newest decision first. A purged review shows `title: "[removed]"` and no deadline.                                                                                                                                                                                                                                                                                                      |
| `GET /admin/reason-codes`                                  | staff         | `{ groups: { <group>: { strict, reasons: [{ code, bn, en }] } } }`. Groups publish, reject, hide, restore, request_changes, reopen, report_resolution are strict (anything else is `422 VALIDATION_FAILED`, field `reason_code`); enforcement is guidance only.                                                                                                                                                                                                                                                                                                        |
| `GET /admin/audit-events`                                  | staff         | Filters `action`, `target_type`, `target_id`, `actor_user_id`, `actor_role`, `request_id`, `from` (inclusive), `to` (exclusive), `limit` 1 to 100, `cursor`. `{ items, next_cursor, next_before }`. The cursor is a keyset on time and id, so rows with the same timestamp are never skipped; `next_before` is the older form.                                                                                                                                                                                                                                         |
| `GET /admin/audit-events/actions`                          | staff         | `{ actions: [...], denied_prefix: "denied." }`, every action the log can hold.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `GET /admin/audit-events/export`                           | superadmin    | Same filters; CSV of at most 10,000 rows with headers `X-Row-Count` and `X-Truncated`. Cells starting with `= + - @` are neutralised. The export is audited as `audit.exported`.                                                                                                                                                                                                                                                                                                                                                                                       |
| `POST /ops/jobs/retention`                                 | ops token     | Idempotent daily sweep: `{ evidence_files, cases, notifications, outbox_events, sanctions_expired, rejected_reviews, report_contacts, abandoned_media }`. Run by `.github/workflows/retention.yml`.                                                                                                                                                                                                                                                                                                                                                                    |

**Other changes in this release.** A posting restriction or suspension now blocks `POST /reviews/member`,
`PATCH /reviews/{id}/pending` (member), the media routes and reporting with `403 ACCOUNT_RESTRICTED`; withdrawing,
appeals and reading stay open. A sanction ends when its time passes, on the next request that meets it (audited
`sanction.expired`), not only when the retention job runs. A staff member refused for their role is audited as
`denied.role` with the route and the role that was needed. A database "data exception" (for example a NUL character in a
text field) answers `422 VALIDATION_FAILED` instead of `503`. `POST /admin/enforcement-cases` now defaults
`counts_toward_rating` to `false`: a hidden review leaves the rating unless the moderator says otherwise.

### 5.23 Offline destination packs (R14, implemented 6 November 2026)

A pack is the public content of one published destination for offline use (PF 18, Security 7.4, FR10, FR14, FR15). It
holds the bilingual profile, published guide items and contacts, the advisories of the pack's lifetime, ratings, the
newest published reviews and the published planner prices (`costs`). It never holds researcher or reviewer names, account, receipt, staff or moderation data, or
signed media links. The three routes are `GET`-only CORS simple requests with no credentials, and every success is
`Cache-Control: public, max-age=60` with an `ETag` and a `304` on a matching `If-None-Match`. Errors are `no-store`. The
body never varies with cookies, `Authorization` or `Accept-Language` (both languages are always present).

**Versions.**

| Field                                           | Meaning                                                                                                                                                                                                                                 |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema_version`                                | Pack format, `1`. A change rebuilds every pack.                                                                                                                                                                                         |
| `content_version`                               | SHA-256 (hex) of the canonical JSON of the content alone. It changes exactly when something a reader sees changes, including a review hidden or withdrawn.                                                                              |
| `pack_version`                                  | Build counter per destination. A new build happens when the content version changes, when the newest build is older than 24 hours (`PACK_REBUILD_AFTER_HOURS`), or when it expired. A rebuild for age keeps the same `content_version`. |
| `sha256`                                        | SHA-256 (hex) of the exact bytes of `GET .../pack`. The device checks it before replacing a stored pack.                                                                                                                                |
| `generated_at`, `expires_at`, `max_age_seconds` | UTC. `expires_at` is `generated_at` plus 7 days (`PACK_MAX_AGE_DAYS`, the PF 18.4 default until Decisions Step 8). After it, the pack is shown as out of date, never as current safety guidance.                                        |

Canonical JSON is UTF-8 (Bangla is not escaped), keys sorted, no whitespace.

**`GET /destinations/{destination_id}/pack/manifest`** (60 a minute per network)

```json
{
  "schema_version": 1,
  "destination_id": "...",
  "pack_version": 3,
  "content_version": "<64 hex>",
  "sha256": "<64 hex>",
  "size_bytes": 18234,
  "generated_at": "2026-11-06T04:00:00Z",
  "expires_at": "2026-11-13T04:00:00Z",
  "max_age_seconds": 604800,
  "stale_after_days": 30,
  "advisories_verified_on": "2026-11-01",
  "languages": ["bn", "en"],
  "review_snapshot": { "count": 20, "limit": 20 },
  "pack_url": "/api/v1/destinations/.../pack?version=3"
}
```

`advisories_verified_on` is the oldest verification date of the included advisories, or `null` when there are none.

**`GET /destinations/{destination_id}/pack?version=N`** (20 a minute per network)

The stored bytes, `Content-Type: application/json`, a strong `ETag: "<sha256>"` and `Content-Digest: sha-256=:<base64>:`
(RFC 9530). `version` is optional (1 to 2147483647). When it is not the current version the answer is
`409 PACK_VERSION_SUPERSEDED`, so a device never mixes two builds. Body:

| Field                     | Content                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest fields           | `schema_version`, `destination_id`, `pack_version`, `content_version`, `generated_at`, `generated_on` (the Asia/Dhaka date of generation), `expires_at`, `max_age_seconds`, `stale_after_days`, `advisories_verified_on`, `languages`                                                                                                                                         |
| `destination`             | `id`, `name_*`, `region_*`, `summary_*`, `seasonality_*`, `restrictions_*`, `latitude`, `longitude`, `content_licence`, `content_verified_on`, `community_rating`, `guest_feedback` (as in 5.13)                                                                                                                                                                              |
| `guide_items`, `contacts` | As in 5.13, published rows only                                                                                                                                                                                                                                                                                                                                               |
| `advisories`              | `id`, `severity`, `title_*`, `text_*`, `effective_on`, `valid_until`, `provenance`. Included when published, `valid_until` is today or later, and `effective_on` is no later than today plus `PACK_MAX_AGE_DAYS` (Dhaka dates). An advisory that starts during the pack's lifetime is therefore included. Expired advisories are not.                                         |
| `advisory_states`         | `[{ id, state }]` in the order of `advisories`, evaluated on `generated_on`. Offline, the device recomputes the state from the dates with the 5.13 rules on the current Dhaka date.                                                                                                                                                                                           |
| `reviews`                 | `{ limit, count, items }`: the newest `PACK_REVIEW_SNAPSHOT_LIMIT` (default 20) published reviews on `(published_at, id)` descending. Each item has `id`, `author_type`, `guest_tag`, `author_display_name`, `overall_rating`, `category_ratings`, `published_at`, `title`, `body`, `media: [{ id, kind, alt_text, caption }]`. Media has no link: it opens only when online. |
| `costs`                   | Added 22 Dec 2026 (#181, FR10; `schema_version` stays `1`, older readers ignore it). The destination's published planner prices: `{ catalogue_version, rules_version, is_demo, tiers, groups, season_dates }`, the same values as `GET /planner/destinations/{id}/options` (5.24) evaluated on `generated_on`, without `destination`, `defaults` and `as_of`. `null` when the destination has no price list. A production server never includes demo prices. A price change changes `content_version`. |

**`GET /packs/freshness?destination_id=<id>&destination_id=<id>`** (1 to 20 distinct ids, 30 a minute per network)

The reconnect check for every pack on a device.
`{ items: [{ destination_id, status, pack_version, content_version, sha256, size_bytes, generated_at, expires_at, pack_url }] }`
in request order. `status` is `AVAILABLE` (fields set), `WITHDRAWN` (archived: delete the pack; other fields `null`) or
`NOT_FOUND` (unknown or draft; other fields `null`). Repeated ids are `422 VALIDATION_FAILED` with field code
`DUPLICATE`.

**Errors.** Unknown and draft destinations return the same `404 NOT_FOUND` body. An archived destination returns
`410 PACK_WITHDRAWN`. Malformed ids or parameters return `422 VALIDATION_FAILED`, other methods `405`, and a burst over
the limits `429 RATE_LIMITED` with `Retry-After`.

**Client update flow (FR14).** Read the manifest (or freshness). When `content_version` differs from the stored one,
download `pack_url`, check `sha256` and `schema_version`, then replace the stored pack in one IndexedDB transaction.
When only `pack_version` changed, the content is the same and the new download only extends `expires_at`. A `409` means
a newer build appeared during the download: read the manifest again.

### 5.24 Cost planner (E06, E07, E09, E10; implemented 2 December 2026)

The rules are frozen in `Features/Cost-Planner.md` (`planner-rules-1.0.0`). The engine is
`backend/app/planner/engine.py`; it reproduces the twelve hand examples of that document. **Money:** exact values are
decimal strings (`"6939.5"`), never floats; display values are whole BDT integers rounded to the nearest 10, halves up.
Every user-facing text has `bn` and `en`. `as_of` is always the server's Asia/Dhaka date. A planner response never
contains personal data.

#### 5.24.1 Rules, destinations and options (public, cached)

- **`GET /planner/rules`**: `rules_version`, `limits` (`party` [1, 30], `days` [1, 14], `meals_per_day` [0, 3],
  `default_meals_per_day` 3, `max_days_ahead` 730), `tiers`, `units` (quantity, period, shared, season_scaled),
  `categories`, `season_factors`, `weekend`, `confidence_weights`, `authority`, `thresholds`, `refresh_months`,
  `display_step`.
- **`GET /planner/destinations`**:
  `{ items: [{ id, name{bn,en}, region{bn,en}|null, tiers[], items, stale_records, is_demo, catalogue_version }] }`.
  Only published destinations with at least one published price. `stale_records` counts records that are stale or
  expired today.
- **`GET /planner/destinations/{destination_id}/options`**: what a trip can choose. `groups` in the order `required`,
  `intercity_transport`, `accommodation`, `local_transport`, `optional`; each
  `{ group, selection, label{bn,en}, items: [{ item_key, name, description|null, category, category_label, tiers: [{ tier, unit, unit_label, display{low,expected,high}, source_type, verified_on, freshness }], fixed_days|null, fixed_nights|null }] }`
  (unit prices, for showing choices; `fixed_days`/`fixed_nights` mark a package that fits only a trip of exactly that
  length, #249). Also `tiers`, `defaults`, `season_dates` for the next 12 months
  (`{ date, band, label, nationwide }`), `catalogue_version` (SHA-256 of everything that can change an estimate),
  `is_demo`. `404 PLANNER_NO_CATALOGUE` when the destination is unknown, unpublished or has no published price.

All three are `Cache-Control: public, max-age=60` with a weak `ETag` and `304` on `If-None-Match`.

#### 5.24.2 `POST /planner/estimates`

Request (unknown fields are refused):

```json
{
  "destination_id": "…",
  "start_date": "2027-01-14",
  "days": 3,
  "nights": 2,
  "party": 4,
  "tier": "standard",
  "meals_per_day": 3,
  "vehicle_days": 3,
  "choices": {
    "intercity_transport": "bus-dhaka",
    "accommodation": "hotel-room",
    "local_transport": "cng-day",
    "activities": ["himchari-entry"]
  },
  "traveller_types": { "adults": 0, "students": 4, "children": 0 }
}
```

`nights` defaults to `days - 1`, `vehicle_days` to `days`, `meals_per_day` to 3. A choice left out or `null` means "not
needed" (own transport, staying with family). Required items (meals when `meals_per_day > 0`, entry fees, permits) are
always priced. `traveller_types` is optional, must add up to `party`, and never changes a price (D2).

Response `200` (`no-store`): `rules_version`, `catalogue_version`, `as_of`, `is_demo`, `destination{id, name}`, `trip`
(inputs echoed with defaults filled, `end_date`, `tier_label`), `lines[]`, `total`, `display_total`, `per_person`,
`display_per_person` (each `{low, expected, high}`), `shared_expected`, `individual_expected`,
`display_shared_expected`, `display_individual_expected`, `confidence{score "0.7898", label High|Medium|Low, text}`,
`assumptions[]`, `expired[]` (record ids), `no_data[]` (`{item_key, name}`), `warnings[]`, `disclaimer`.

Each line: `item_key`, `name`, `category`, `category_label`, `unit`, `unit_label`, `quantity` (q), `periods` (Σs,
exact), `shared`, `cost{low,expected,high}` (exact), `display`, `record_id`,
`source{type, label, reference, url, publisher, verified_on, valid_until}`, `stale`, `confidence` (4 decimals) and
`confidence_components{authority, freshness, reports, agreement}`, `is_demo`. Lines come in catalogue order.

Notices (`assumptions`, `warnings`) are `{ code, record_id|null, text{bn,en} }`. Warning codes: `stale` (record older
than its refresh interval; used with F = 0.5), `validity_before_trip` (valid today, expires before the trip starts,
D14), `incomplete` (an item has no usable record; the label is capped at Medium, D7), `low_confidence`. Assumption
codes: `tier`, `eligible_travellers`, `meals_per_day`, `vehicle_days`, `rounding`, `band:weekend|peak|public_holiday`
(bands that applied), `demo_data`.

Errors: `422 VALIDATION_FAILED` with field codes `TOO_SMALL`/`TOO_LARGE` (simple limits), `OUT_OF_RANGE` (`nights` above
`days`, `vehicle_days` above `days`), `INVALID_CHOICE` (unknown key, wrong group, or not optional), `PACKAGE_LENGTH` (a fixed-length package chosen for a trip
of another length, #249), `IN_PAST`, `TOO_FAR`
(`start_date` more than 730 days ahead), `UNKNOWN_FIELD`; `404 PLANNER_NO_CATALOGUE`; `429 RATE_LIMITED` (30 a minute
per network). Nothing is stored.

#### 5.24.2a `POST /planner/estimates/compare`

What changes the total (#253, proposal PC-13 iii). Request: the 5.24.2 request. Each alternative is the same trip
priced by the same engine with one change: another tier that the destination has prices for, or another option in a
choice group that has a price in the chosen tier (a newly chosen vehicle is counted for 1 day). The frozen rules are
not changed and no tier falls back to another (D8).

Response `200` (`no-store`): `rules_version`, `catalogue_version`, `base_display_total{low, expected, high}`,
`base_incomplete`, `alternatives[]` with `change` (`tier` | `intercity_transport` | `accommodation` |
`local_transport`), `key` (the tier or item key), `name{bn,en}`, `display_total`, `difference` (expected display total
minus the current one, BDT; negative saves money) and `incomplete` (some costs have no price, D7).

Errors: as 5.24.2; `429 RATE_LIMITED` (10 a minute per network). Nothing is stored.

#### 5.24.3 Saved Trip Briefs (member)

A brief stores the inputs, the **full estimate snapshot** (the 5.24.2 response, calculated by the server, never sent by
the client), `notes` (up to 2,000 characters) and up to 5 `contacts` (`{name, phone?, note?}`, sealed at rest with field
encryption). At most 50 briefs per member (`409 TRIP_BRIEF_LIMIT`). The snapshot is self-contained, so the client can
keep `GET /trip-briefs/{id}` on the device and show it offline.

- **`POST /trip-briefs`** `{ title, trip: <5.24.2 request>, notes?, contacts? }` → `201` with the brief, `ETag: "1"`,
  `Location`. With `Idempotency-Key` a retry returns the same brief; the stored replay holds only the id.
- **`GET /trip-briefs?limit=20&after=<cursor>`** → `{ items: [summary], next_cursor }`, newest change first. A summary
  is
  `{ id, title, destination, start_date, days, party, tier, display_total_expected, display_per_person_expected, confidence_label, rules_version, catalogue_version, catalogue_changed, is_demo, version, created_at, updated_at }`.
  `catalogue_changed` is `true` when today's catalogue differs from the one the snapshot used (`null` when the
  destination has no prices now).
- **`GET /trip-briefs/{brief_id}`** → summary plus `notes`, `contacts`, `estimate`; `ETag: "<version>"`.
- **`PATCH /trip-briefs/{brief_id}`** `{ title?, notes?, contacts? }` with `If-Match: "<version>"` → the brief; a stale
  version is `409 EDIT_CONFLICT`.
- **`POST /trip-briefs/{brief_id}/recalculate`** →
  `{ brief, previous_display_total, previous_catalogue_version, changed }`. A start date now in the past is
  `422 IN_PAST`.
- **`POST /trip-briefs/{brief_id}/copy`** → `201` with the new brief (title + " (copy)").
- **`DELETE /trip-briefs/{brief_id}`** → `204`; permanent, contacts included.

Another member's brief is always `404`, never `403`.

#### 5.24.4 Catalogue maintenance (staff)

Moderators and superadmins. A member gets `404` (staff routes are hidden), anonymous `401`. Every write is one
transaction with its audit row (`planner_item.*`, `planner_record.*`, `planner_season.*`); updates keep `before` and
`after` in the audit metadata. Price records are never deleted: retire them. Demo data cannot be created here (`is_demo`
is an unknown field).

- **Items** `POST /admin/planner/items`
  `{ destination_id, item_key (slug), category, selection: required|choice|optional, choice_group (exactly when selection is choice: intercity_transport|accommodation|local_transport), name_bn, name_en, description_bn?, description_en?, sort_order? }`;
  `PATCH /admin/planner/items/{item_id}` for names, descriptions, order and `is_active`. A repeated key is
  `422 DUPLICATE`.
- **Records** `POST /admin/planner/records`
  `{ item_id, tier, unit, capacity?, basis?, low, expected, high, source_type, source_ref, source_url?, publisher, verified_on, valid_until?, reports?, language?, licence, researcher, reviewer?, notes?, status: draft|published }`.
  Field codes: `AMOUNT_ORDER`, `REQUIRED`/`NOT_ALLOWED` (capacity and basis by unit), `IN_FUTURE`, `BEFORE_VERIFIED_ON`.
  `GET /admin/planner/records?destination_id&item_id&tier&status&freshness=fresh|stale|expired&is_demo&limit&offset`
  adds `freshness` to each record.
- `PATCH /admin/planner/records/{record_id}` (partial, optional `reason`), `POST .../publish` (draft only),
  `POST .../retire {reason}`,
  `POST .../verify {source_ref, source_url?, verified_on? (default today), low?, expected?, high?, valid_until?, reports?}`
  all take `If-Match: "<version>"` (`409 EDIT_CONFLICT`); a wrong state is `409 INVALID_TRANSITION`.
- **Season dates** `GET /admin/planner/season-dates?destination_id&from&to`,
  `POST { destination_id|null (nationwide), day, band: peak|public_holiday, label_bn, label_en, source_ref }`,
  `DELETE /admin/planner/season-dates/{season_id} {reason}`.
- **Coverage** `GET /admin/planner/coverage?destination_id` →
  `{ as_of, items: [{ destination_id, item_id, item_key, category, selection, choice_group, name_en, tiers: { economy|standard|premium: { state: missing|expired|stale|demo|fresh, records } } }] }`.

#### 5.24.5 Advisory maintenance (staff)

`GET /admin/advisories?destination_id`, `POST /admin/advisories` (all fields of a destination advisory with provenance,
`is_published`), `PATCH /admin/advisories/{advisory_id}` (text, severity, window, publication, optional `reason`),
`POST .../verify {source_ref, verified_on?, next_review_on?, valid_until?}`, `POST .../expire {reason}` (ends it
yesterday, or unpublishes one that has not started). Audited as `advisory.*`. Changes reach `GET /destinations/{id}` and
the next offline pack build.

#### 5.24.6 `POST /planner/suggestions` (public)

Which destinations suit a trip. Request: the 5.24.2 trip fields without `destination_id`, `choices` and
`traveller_types`, plus `budget_total` (optional, whole BDT for the **whole party**) and `limit` (1 to 20, default 5).

```json
{ "start_date": "2027-01-11", "days": 3, "party": 4, "tier": "standard", "vehicle_days": 1, "budget_total": 60000 }
```

In each choice group the server takes the option with the lowest expected cost in that tier and prices the trip with the
normal engine. Response `200` (`no-store`): `{ as_of, rules_version, items[], disclaimer }`, best first. Each item:

- `rank`, `destination{id, name}`, `region|null`, `is_demo`, `catalogue_version`.
- `availability`: `open`; `check_first` (a `CRITICAL` advisory is in force today but ends before the trip); `avoid` (one
  covers a day of the trip). Show `avoid` as a warning, not as a recommendation.
- `budget_fit`: `within` (even the high estimate fits), `tight` (the expected cost fits), `unknown` (the known costs fit
  but prices are missing), `over`, or `null` without a budget.
- `complete` and `missing[]` (names of what has no price; the real cost is higher).
- `rating{score, count}|null`: the Abhijatri community rating, `null` below the public minimum of reviews.
- `choices[]` (`group`, `group_label`, `item_key`, `name`, `description|null`) and `estimate_choices`, which can be sent
  unchanged as `choices` to `POST /planner/estimates` to open the same estimate.
- `total` (exact), `display_total`, `display_per_person`, `confidence`.
- `advisories[]` (`severity`, `title`, `text`, `effective_on`, `valid_until`) in force today or during the trip, most
  severe first.
- `reasons[]`: notices with the codes above, `incomplete` and `cheapest`.

Order: availability, budget fit, complete before incomplete, community rating (none last), expected cost, name. A
destination with no priced option in the tier is left out, so `items` can be empty. A day trip (`nights` 0) needs no
room; where the stay is a whole-trip package (Sundarbans), the day trip is reported as incomplete.

Errors: the `422` codes of 5.24.2, `429 RATE_LIMITED`.

#### 5.24.7 `GET /planner/destinations/{destination_id}/live-places?kind=hotel|restaurant|attraction&lang=bn|en` (public)

Up to 10 open, rated places from Google Maps at this moment, best first. `lang` defaults to `bn`. Response `200`
(`no-store`): `{ destination, kind, language, attribution, note, items[] }`; each item is
`{ rank, place_id, name, address|null, type_label|null, rating, rating_count, price_level|null, price_range{currency, low|null, high|null}|null, google_maps_uri, attributions[{provider, uri|null}] }`.

The order uses the rating weighted by the number of ratings: `(rating × count + 4.0 × 50) / (count + 50)`. The `rating`
shown is Google's own.

**Rules for the client (Google Maps Platform terms):**

- Show `attribution` ("Google Maps") with the results, unchanged, and each place's `attributions`.
- Do not keep the results: no IndexedDB, Service Worker cache, offline pack, saved brief or analytics.
- Do not show them on or next to the OpenStreetMap map.
- Do not add these prices to an estimate. Show `note`.
- Call only when the traveller asks (a button), not on page load: each call counts towards the daily limit.

Errors: `404 NOT_FOUND` (unknown or unpublished destination), `422 VALIDATION_FAILED`, `429 RATE_LIMITED`,
`503 LIVE_PLACES_UNAVAILABLE`. Hide the section on `503`.

### 5.25 Cost Splitter ledgers (implemented 16 December 2026)

Specification: `Features/Cost-Splitter-System-Design.md` sections 11 to 16. One API serves **standalone** ledgers (any
member with a verified email address) and **tour-linked** ledgers (opened in the transaction that confirms a tour).
Money is integer paisa in `*_paisa` fields plus `{ "amount": "1200.50", "currency": "BDT" }`; amounts in requests are
decimal strings (Bangla digits and lakh commas accepted, at most 2 decimals, never JSON floats). Every route is
`Cache-Control: no-store`; a non-participant gets `404`; writes need `X-CSRF-Token`; the creates and answers below take
an `Idempotency-Key` that the client keeps across retries of one action, and creates also take a permanent `client_id`
(same id and body after the 72-hour key window: `200` with `duplicate_recovered: true`; different body:
`409 DUPLICATE_CLIENT_ID`). Unknown body fields are `422 UNKNOWN_FIELD`. Abhijatri never moves or holds money: a
settlement records a payment made elsewhere and counts only when the receiver confirms it.

- **`POST /ledgers`** `{ client_id?, title, start_date?, end_date?, placeholders?: [{label}], plan? }` → `201` with the
  summary and `Location`. `403 EMAIL_NOT_VERIFIED`, `409 LEDGER_LIMIT`, `409 DUPLICATE_NAME` (field
  `placeholders[i].label`: two placeholders, or a placeholder and the owner, with the same name).
- **`GET /ledgers?state=&after=&limit=`** →
  `{ items: [{ id, kind, title, state, tour_public_id, role, my_confirmed_balance_paisa, my_pending_incoming_paisa, my_pending_outgoing_paisa, total_paisa, needs_my_confirmation, ... }], next, open_count, open_limit }`.
- **`GET /ledgers/{ledger_id}`** →
  `{ ledger, you, participants[], transfers[], transfers_optimal, pending_settlements[], open_corrections, totals, plan, permissions[], notice }`.
  Balances and transfers use **confirmed** settlements only; pending amounts are beside them (`pending_incoming_paisa`,
  `pending_outgoing_paisa`, `waiting_paisa` on a transfer). Former participants see the summary, their own lines and
  their own settlements.
- **`PATCH /ledgers/{ledger_id}`**
  `{ expected_version, title?, start_date?, end_date?, clear_dates?, owner_participant_id? }` (standalone; owner for
  ownership).
- **`POST /ledgers/{ledger_id}/close`** `{ expected_version?, confirm_unsettled }` (with debts and no confirmation:
  `409 INVALID_TRANSITION` with `details.remaining`) and **`POST /ledgers/{ledger_id}/reopen`** (owner).
- **`GET /ledgers/{ledger_id}/activity?before_seq=&limit=`**: the event feed as an activity list (no amounts or notes).
- **`POST /ledgers/{ledger_id}/participants`** `{ kind: PLACEHOLDER|COMPANION, label, responsible_participant_id? }` and
  **`PATCH /ledgers/{ledger_id}/participants/{participant_id}`**
  `{ role?, include_in_new?, default_weight?, label?, remove? }`. Owner for `role`, organisers for the rest, also on
  their own row (`403 FORBIDDEN` otherwise); every participant may `remove` themselves (balances stay).
  Names tell people apart (#184): adding or renaming to a name someone in the ledger has, or had, is
  `409 DUPLICATE_NAME` (field `label`), compared after NFC, trimming, collapsing spaces and ignoring case. A member who
  joins is never refused for their own name; every `label`, `from_name` and `to_name` in the summary, settlements and
  `export.csv` is distinct, the later participant (by position) being shown as "Name (2)".
- **`GET /ledgers/{ledger_id}/participants/{participant_id}/balance`** →
  `{ participant, equation: { paid_paisa, share_paisa, sent_paisa, received_paisa, net_paisa }, expenses[], settlements[], transfers[] }`
  (screen 7; the equation always reproduces the balance).
- **`POST /ledgers/{ledger_id}/invitations`** `{ kind: LINK, max_uses?, expires_in_days? }` or
  `{ kind: PERSONAL, placeholder_participant_id }` → `201 { invitation_id, token, expires_at }`; the token is shown once
  and is shared as `/ledgers/join#<token>`. **`GET /ledgers/{ledger_id}/invitations`**,
  **`PATCH /ledgers/{ledger_id}/invitations/{invitation_id}`** `{ revoke: true }`.
- **`POST /ledger-invitations/preview`** `{ token }` →
  `{ ledger_title, inviter_first_name, kind, placeholder_label, ledger_state }`; **`POST /ledger-invitations/accept`**
  `{ token }` → `{ ledger_id, participant_id, claimed_placeholder, summary }`. `404 INVITATION_INVALID`,
  `409 ALREADY_PARTICIPANT`, `409 LEDGER_FULL`, `409 LEDGER_CLOSED`, `409 TOUR_LEDGER_USES_TOUR_MEMBERSHIP`.
- **`GET /ledgers/{ledger_id}/expenses?after=&limit=&category=&payer=&participant=&day=&include_deleted=`** and
  **`GET /ledgers/{ledger_id}/expenses/{expense_id}`** (with `revisions`, `corrections`, `flags`, `can_edit`,
  `can_request_correction`).
- **`POST /ledgers/{ledger_id}/expenses`**
  `{ client_id, description, amount, currency: "BDT", category, incurred_on?, payers?: [{participant_id, amount}], split?: { method: EQUAL|EXACT|PERCENT|SHARES, entries: [{participant_id, value?}] }, note?, original? }`
  → `201 { expense, ledger: { seq, my_confirmed_balance_paisa, total_paisa } }`. Categories are the planner's eight.
  Shares use the largest remainder with a rotating tie-break and always add up; `split.extra_paisa_to` names who got an
  extra paisa; `split.rotation` is the expense's tie-break offset (kept by edits) and the summary's
  `totals.next_rotation` the one the next expense gets, so a client can preview the same split. `original` (Phase 5) is
  `{ amount, currency, exponent, rate, source }`, converted once, half up. `receipt_object` is refused until receipt
  upload ships: a non-null value on create or edit is `422 VALIDATION_FAILED` (field `receipt_object`, code
  `NOT_SUPPORTED`), and `has_receipt` is always `false` (#185).
- **`PATCH /ledgers/{ledger_id}/expenses/{expense_id}`** (author only) `{ expected_version, ...fields }`,
  `{ expected_version, delete: true }` or `{ expected_version, restore: true }` →
  `{ expense, ledger, changed_balances }`. `403 NOT_AUTHOR`, `409 STALE_VERSION` with `details.current`.
- **`POST /ledgers/{ledger_id}/expenses/{expense_id}/flag`** `{ action: FLAG|RESOLVE, reason }`.
- **`POST /ledgers/{ledger_id}/expenses/{expense_id}/corrections`**
  `{ base_version, justification (10 to 500), changes }` → `201 { correction }` with the engine's preview;
  **`GET /ledgers/{ledger_id}/corrections?state=`**; **`POST /ledgers/{ledger_id}/corrections/{correction_id}/answer`**
  `{ decision: APPROVE|REJECT|WITHDRAW, reason? }`. The author approves; after 7 days, or when the author is gone, the
  owner plus one other organiser or affected participant (never the requester). Approval applies the change as a
  `CORRECTED` revision in the same transaction.
- **`POST /ledgers/{ledger_id}/settlements`**
  `{ client_id, direction: PAID|RECEIVED, counterparty_id, amount, method_label?, paid_on?, note?, acknowledge_overpay }`
  (organisers may instead give `from_participant_id` and `to_participant_id`) → `201`. `PAID` is `PENDING`; `RECEIVED`
  is the receiver's own confirmation and is `CONFIRMED`. `409 OVERPAY_NOT_ACKNOWLEDGED` with `details.owed_paisa`; `422`
  `note` `LOOKS_LIKE_ACCOUNT_NUMBER` (11 or more digits).
- **`POST /ledgers/{ledger_id}/settlements/{settlement_id}/answer`**
  `{ answer: CONFIRM|REJECT|VOID|KEEP, expected_version, reason? }`.
  - `CONFIRM`, `REJECT`: the receiver, from `PENDING`, also on a closed ledger.
  - `VOID`: the recorder from `PENDING`. From `CONFIRMED`, both people of the payment: the first sets
    `void_requested_by`, the second voids it. When the other side has no account (a placeholder or a deleted account),
    the side with an account voids it alone, whoever recorded it.
  - `KEEP`: ends an open cancel request on a `CONFIRMED` payment and clears `void_requested_by`. From the person who
    asked it is a withdrawal (`VOID_WITHDRAWN` in the history), from the other side a refusal (`VOID_DECLINED`).
    `409 INVALID_TRANSITION` when there is no open request.

  **`GET /ledgers/{ledger_id}/settlements?state=`** returns each settlement with its
  own history.
- **`PUT /ledgers/{ledger_id}/plan`**
  `{ expected_version, source: MANUAL|TOUR_RANGE|TRIP_BRIEF|NONE, basis?, min?, max?, party_size?, brief_id? }` → the
  comparison. `TRIP_BRIEF` copies the estimate of one of the caller's own Trip Briefs (another member's is `404`; a
  tour-linked ledger needs a brief for one of the tour's destinations, else `DESTINATION_NOT_IN_TOUR`). The per-day
  basis needs dates (`DATES_REQUIRED`).
- **`GET /ledgers/{ledger_id}/plan/comparison`** →
  `{ plan, normalised: { group_total, per_person_trip, per_person_day }, actual, remaining, status, by_category, warnings }`.
  Nothing is re-estimated; the planner engine is never called.
- **`GET /ledgers/{ledger_id}/changes?after_seq=`** →
  `{ seq, full_resync, expenses, settlements, corrections, participants, ledger }`, everything changed after `after_seq`
  (sync feed; `full_resync` after 30 days or a migration).
- **`GET /ledgers/{ledger_id}/export.csv`** (Phase 5): every expense and confirmed settlement with each person's effect;
  the last row equals the confirmed balances. **`GET /ledgers/{ledger_id}/report`**: totals by category, comparison
  group and day.
- **`POST /ledgers/{ledger_id}/feedback`** `{ action: OFFER|AGREE|DECLINE }` (Phase 5, closed ledgers): when every
  member agrees, an anonymised category summary becomes a candidate for staff. **`POST /ledgers/{ledger_id}/link-tour`**
  `{ tour_public_id, expected_version }` (owner; the tour must be recruiting and include every ledger member).
- **`GET /tours/{public_id}/budget`** now returns `{ ledger_id, locked, summary }`. `POST /tours/{public_id}/expenses`,
  `PATCH /tours/{public_id}/expenses/{expense_id}` and `POST /tours/{public_id}/settlements` are deprecated aliases
  answered by the ledger service for one release; before confirmation they return `409 MODULE_LOCKED`, and a settlement
  recorded there is pending until the receiver confirms.

### 5.26 Community (implemented 20 December 2026)

Specification: `Docs/Backend/Community-Backend.md` (CB; fields, limits and rules in its section 5, differences found while
building in its section 0). The whole feature answers `404` unless `FEATURE_FLAGS` contains `community`. Every route needs a
session, is `Cache-Control: no-store`, and every write needs `X-CSRF-Token` and accepts an `Idempotency-Key`. Writing needs
a Verified Member without a posting restriction. **A private community does not exist for anyone outside it:** every route
answers `404` for a stranger, a removed member, a moderator of another community and staff. Lists use `after` and `limit`
(at most 50) and return `{ items, next_cursor }`.

| Method and path | Who | What |
| --- | --- | --- |
| `GET /communities` | member | Open communities and one's own. `kind`, `mine`, `q`, `destination_id` |
| `POST /communities` | verified | Creates a private community; `409 PRIVATE_COMMUNITY_LIMIT` above 3 owned |
| `GET /communities/{slug}` | reader | Detail with `my_membership`, `permissions`, `moderators` and, for its moderators, `pending_counts` |
| `POST /communities/{slug}/membership`, `POST /communities/{slug}/membership/leave` | member | Join an open community; leave. An owner must hand over first (`409 OWNER_MUST_TRANSFER`) |
| `GET /communities/{slug}/members` | members (open: moderators only) | `status` filter |
| `PUT /communities/{slug}/moderators`, `POST /communities/{slug}/owner-transfer`, `POST /communities/{slug}/archive` | owner | All take `expected_version` |
| `POST /communities/{slug}/share-link` | owner | `201 { share_token, rotated_at }`, shown **once**. A retry with the same key does not return it again; rotate instead |
| `GET`/`POST /communities/{slug}/invitations` | owner, moderators | Only for someone the inviter already shares a community with; every refusal is the same `409 INVITATION_NOT_ALLOWED` |
| `GET /community-invitations`, `POST /community-invitations/{invitation_id}/accept`, `/community-invitations/{invitation_id}/decline`, `/community-invitations/{invitation_id}/revoke` | invitee; sender's side for revoke | Expire after 14 days |
| `POST /communities/{slug}/share-link/preview` | Verified Member with the link | `{ share_token }` -> what the link opens: names, descriptions, destination, `member_count`, `owner {display_name, verified_member}`, `my_status` (`MEMBER`, `PENDING`, `null`). Any dead link is `404`; wrong guesses count with those of join requests (#210) |
| `POST`/`GET /communities/{slug}/join-requests`, `GET /community-join-requests/mine`, `POST /community-join-requests/{request_id}/withdraw`, `POST /community-join-requests/{request_id}/decisions` | share-link holder; owner and moderators decide | `APPROVE_JOIN`, `REJECT_JOIN` |
| `GET`/`POST /communities/{slug}/posts`, `GET /communities/{slug}/my-posts` | reader; member | First 3 posts, and every post with photos, start `PENDING`. `client_id` retry: `200` with the earlier post |
| `GET /community-posts/{post_id}`, `PATCH /community-posts/{post_id}/pending`, `POST /community-posts/{post_id}/withdraw`, `PUT /community-posts/{post_id}/accepted-reply` | reader; author | `freshness` is set on field reports only. Every post carries `community: { slug, name_bn, name_en }` |
| `GET`/`POST /community-posts/{post_id}/replies`, `POST /community-replies/{reply_id}/withdraw` | reader; member; author | `403 BLOCKED_BY_AUTHOR` between blocked people |
| `POST /community-posts/{post_id}/media-intents`, `POST /community-posts/{post_id}/media/{media_id}/complete`, `POST /community-posts/{post_id}/media/{media_id}/remove`, `GET /community-posts/{post_id}/media/{media_id}` | author; readers for the last | At most 3 photos; the link is private and lasts 10 minutes |
| `POST /community-reports` | reader | `privacy`, `harassment` and `safety_misinformation` hide the item at once, unless a moderator restored it before |
| `GET`/`POST /community-blocks`, `POST /community-blocks/{user_id}/remove` | member | The same blocks as `/me/blocks` |
| `GET /communities/{slug}/moderation/queue`, `POST /communities/{slug}/moderation/{target_kind}/{target_id}/decisions` | owner, moderators | `target_kind`: `POST`, `REPLY`, `MEMBERSHIP`. Each item lists its allowed `decisions` and `flags`; `reason_codes` holds the labels |

Staff (moderator or superadmin, `404` for everybody else):

| Method and path | What |
| --- | --- |
| `GET /admin/community/queue` | Posts, replies and serious reports, urgent first, each with its `task` |
| `POST /admin/community/{target_kind}/{target_id}/decisions` | Posts and replies need `task_id` and `lease_token` from `POST /admin/tasks/{task_id}/claim`; `MEMBERSHIP` needs `community_id`; `COMMUNITY` with `ARCHIVE` needs a superadmin |
| `GET /admin/community/posts/{post_id}/media/{media_id}` | Private link to a photo under review |
| `GET`/`POST /admin/community/communities` | List every community; create an open one (superadmin) |
| `PUT /admin/community/communities/{community_id}/moderators`, `POST /admin/community/communities/{community_id}/owner-transfer`, `POST /admin/community/communities/{community_id}/archive` | Superadmin |
| `GET /admin/community/promotions`, `POST /admin/community/posts/{post_id}/promotions`, `POST /admin/community/promotions/{promotion_id}/decisions` | Mark a field report as a candidate for an advisory or a price. Nothing is written there: `ACCEPTED` needs `result_ref`, the id of the record staff made by hand |

**Moderation states.** `PENDING` → `PUBLISHED` or `REJECTED`; `PUBLISHED` → `HIDDEN` or `DELETED`; `HIDDEN` → `PUBLISHED` or
`DELETED`; the author may withdraw from `PENDING` and `PUBLISHED`. With an open report, `RESTORE` on published content means
"keep it and dismiss the report". Dismissing a **serious** report in the community does not close it: staff still decide.

**Changed for existing clients (additive).** `POST /appeals` accepts `target_type: "community_action"` (the id is in
`GET /appeals/mine`); `SourceType` gains `COMMUNITY_REPORT`; `GET /admin/queue` accepts `community_content` and
`community_report`. English and Bangla messages of `ALREADY_MEMBER`, `DUPLICATE_OPEN_REPORT`, `OWNER_MUST_TRANSFER`,
`INVITATION_NOT_ALLOWED` and `SELF_MODERATION_FORBIDDEN` were reworded; their codes were not.

### 5.27 Deleting an account: `/me/deletion` (implemented 20 December 2026)

Decision CD-5: content stays and shows "Deleted member"; nothing leads back to the person.

- **`GET /me/deletion`** → `{ can_delete, blockers: [{ code, tours: [{ public_id, title }] }] }`. Codes: `STAFF_ROLE` (give up
  the role first), `TOUR_CREATOR` (a tour that is recruiting, confirmed or running), `ONGOING_TOUR` (travelling right now).
- **`POST /me/deletion`** `{ "confirmation": "DELETE" }` → `200 { "status": "deleted" }`, and the session cookies are cleared.
  Needs a password check within the last 10 minutes (`403 REAUTH_REQUIRED`, then `POST /auth/reauth`). With a blocker:
  `409 ACCOUNT_DELETION_BLOCKED`, `details.blockers` as above. **It happens at once and cannot be undone.** A retry after a
  lost answer gets `403 ACCOUNT_DISABLED`, which means it worked.

Published reviews, posts and replies stay without an author (`author_type: "MEMBER"`,
`author_display_name: "Deleted member"`; in the Community `user_id: null`). The rating of a deleted member's review stops
counting. The email address is free again once the sign-in account is gone, normally within a minute.

## 6. Changes required in the current code

The routes marked "Change required" in Section 4 differ from this contract as follows. Each item is a code defect, not a
reason to change this contract.

| Route                                        | Current behaviour                                                                                                                                                                                                                                                                                   | Required                                                                               | Source                |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------- |
| All                                          | ~~`{"detail": ...}` errors and FastAPI's default 422 body~~ Done 19 Oct (WP2): every error uses the Section 2 body, `app/errors.py`                                                                                                                                                                 | Section 2 format                                                                       | PF 12.3               |
| All writes                                   | ~~`Idempotency-Key` allowed by CORS but ignored~~ Done 6 Nov 2026 (R16) for the five review write routes of Section 3                                                                                                                                                                               | Section 3                                                                              | PF 12.4               |
| `POST /reviews/guest`                        | ~~Server generates `receipt_token`, returns it, and issues a new one on every duplicate retry~~ Done 19 Oct (WP3): client `receipt_secret`, nothing returned, never reissued, match `200` / mismatch `409`. Order-of-checks steps 3 to 6 (idempotency, Turnstile, counters, limits) pending WP4/WP5 | Client `receipt_secret`, nothing returned, never reissued, Section 5.2 order of checks | PF 13.1 to 13.3, 14.4 |
| `POST /reviews/guest`                        | ~~No Turnstile; limits keyed on remote address only~~ Done 19 Oct (WP5): server-side Turnstile, durable per-scope and per-network limits, pending ceilings, emergency switch                                                                                                                        | Turnstile plus Section 7 limits                                                        | PF 14.1, 14.3         |
| Receipt and scope digests                    | ~~One pepper, no `key_id`, no context labels~~ Done 19 Oct (WP3): versioned keyring (`RECEIPT_KEYS`, `RECEIPT_KEY_CURRENT`), labels, `key_id`/`guest_scope_key_id`, unique `(key_id, digest)`, re-digest on use                                                                                     | Keyring with `key_id` and labels                                                       | PF 13.4               |
| `POST /review-receipts/exchange`             | ~~Legacy name; returns no reason or deadline~~ Removed 19 Oct (WP3); `POST /review-receipts/status` (5.3) added                                                                                                                                                                                     | Remove; add `POST /review-receipts/status` (5.3)                                       | PF Annex A.7, RV 4.2  |
| `POST /reviews/{review_id}/withdraw`         | ~~Checks `expected_version` before the already-withdrawn check, so a retry returns 409~~ Done 19 Oct (WP3)                                                                                                                                                                                          | 5.4                                                                                    | PF 12.4               |
| `GET /destinations/{destination_id}/reviews` | ~~Middleware sets `no-store`~~ Done 19 Oct: `Cache-Control: public, max-age=60`                                                                                                                                                                                                                     | Short public TTL                                                                       | Security 7.1          |
| `POST /reviews/guest`                        | ~~Rejects `category_ratings` as an unknown field~~ Done 20 Oct: accepted, stored per revision, counted on publish, returned in 5.8, 5.12, 5.13                                                                                                                                                      | Accept and store the optional `category_ratings` (5.2)                                 | RV 3.1, amendment A2  |
| `POST /reviews/{review_id}/media-intents`    | Absent                                                                                                                                                                                                                                                                                              | Verified Member image upload intent                                                    | RV 8, amendment A1    |
| `GET /staff/moderation/reviews`              | Returns content (title, body, display name, overall and category ratings) since 20 Oct, but still a bare list capped at 100 without cursor                                                                                                                                                          | 5.9                                                                                    | RV 9.3                |
| `GET /health/ready`                          | Returns `status` only                                                                                                                                                                                                                                                                               | Add `build` and `db_revision`                                                          | PF 22.1               |
| CORS                                         | ~~`allow_credentials=false`; no `X-CSRF-Token` header~~ Done 27 Oct 2026 (R04): `allow_credentials=true`, `X-CSRF-Token` allowed, origins an explicit list. `Accept-Language` is a CORS-safelisted header already                                                                                   | Section 1.2                                                                            | PF 16.1               |
| Client address                               | ~~Uvicorn runs with `--proxy-headers` and `FORWARDED_ALLOW_IPS` defaulting to `*`~~ Done 19 Oct (WP5): `--no-proxy-headers`; `app/client_address.py` reads only the configured provider-appended entry; the forged-header test on staging is still outstanding (Gate A)                             | Provider-appended address only                                                         | PF 14.2               |

## 7. Rate limits

Limits are configuration values. Starting values (PF 14.3):

| Action                                     | Per credential                             | Per network digest                             | Other control                                                                                   |
| ------------------------------------------ | ------------------------------------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Guest review submission                    | 3 new drafts per guest scope per 24 h      | 30 per hour, 100 per 24 h                      | Fresh Turnstile token per new draft                                                             |
| Guest reports                              | 10 per guest scope per hour                | 60 per hour                                    | Fresh Turnstile token                                                                           |
| Guest removal requests                     | 3 per guest scope per 24 h                 | 20 per 24 h                                    | Fresh Turnstile token                                                                           |
| Receipt operations                         | 20 per receipt digest per hour             | 100 per hour                                   | Progressive delay after repeated failures                                                       |
| Pending guest reviews                      | 50 per destination, 500 total              | n/a                                            | Administrator alert at 80 %                                                                     |
| Sign-up                                    | n/a                                        | 10 per hour                                    | Fresh Turnstile token                                                                           |
| Sign-in failures                           | 5 per email digest per 15 minutes          | 100 per hour                                   | Refused with `429` while exhausted; a wrong TOTP code or password in `/auth/reauth` also counts |
| Password-reset and resend requests         | 3 per email digest per hour                | 30 per hour                                    | Fresh Turnstile token on reset                                                                  |
| Email-link confirmations                   | n/a                                        | 30 per hour                                    | The one-time token is single use                                                                |
| Offline pack manifest, download, freshness | n/a                                        | 60, 20 and 30 per minute (`RATE_LIMIT_PACK_*`) | In-memory burst pre-filter only; responses are publicly cacheable for 60 seconds                |
| Planner rules, destinations, options       | n/a                                        | 60 per minute                                  | Publicly cacheable for 60 seconds                                                               |
| Planner estimates                          | n/a                                        | 30 per minute                                  | Nothing stored                                                                                  |
| Planner suggestions                        | n/a                                        | 20 per minute                                  | Nothing stored                                                                                  |
| Live places (Google)                       | n/a                                        | 5 per minute, 15 per day                       | Durable cap for the whole app: `GOOGLE_PLACES_DAILY_LIMIT` (30) calls per UTC day, then `503`   |
| Trip brief create, recalculate             | n/a                                        | 20 per minute                                  | At most 50 briefs per member                                                                    |
| Ledger writes                              | 60 per minute and 1,000 per day per member | n/a                                            | Durable counters; ledger creation 10 per day; invitations 20 per day per ledger                 |
| Ledger reads                               | n/a                                        | 120 per minute                                 | `changes` 30 per minute per member                                                              |
| Ledger invitation preview and accept       | 10 per hour per member                     | 30 per minute                                  | One error code for every invalid token                                                          |
| Community posts, replies, reports | 10, 60 and 20 per 24 h per member (`COMMUNITY_*_PER_DAY`) | 20 times the member limit (`COMMUNITY_NETWORK_LIMIT_FACTOR`) | Durable counters, counted once the request is valid. Only attempts the member may still make count against the network, so one person cannot lock out a shared mobile network |
| Community writes; invitations; new private communities; share-link guesses | 30 per minute for every write; 30 invitations per 24 h per sender and community; 1 private community per 24 h; 10 wrong share links per hour | n/a | Reads: 120 per minute |
| Deleting an account | n/a | 10 per hour | Password check within 10 minutes |

The client address is the provider-appended entry only (PF 14.2). IPv6 is truncated to /64 and stored only as a keyed
digest. Public reads and staff routes have independent limits. Hitting a pending ceiling returns
`503 GUEST_WRITES_PAUSED` for guest submissions only.

## 8. Enumerations

| Name                                 | Values                                                                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ReviewStatus`                       | `PENDING`, `UNDER_REVIEW`, `CHANGES_REQUESTED`, `PUBLISHED`, `HIDDEN`, `REJECTED`, `WITHDRAWN`, `DELETED`                                                               |
| `RatingEligibility`                  | `NOT_EVALUATED`, `ELIGIBLE`, `INELIGIBLE_GUEST`, `INELIGIBLE_UNVERIFIED`, `INELIGIBLE_DUPLICATE`, `INELIGIBLE_CONFLICT`, `INELIGIBLE_REPORTED`, `INELIGIBLE_REMOVED`    |
| `ReviewLanguage`                     | `BN`, `EN`, `MIXED`                                                                                                                                                     |
| `TravellerType`                      | `SOLO`, `STUDENT`, `COUPLE`, `FAMILY`, `GROUP`                                                                                                                          |
| `ComfortTier`                        | `ECONOMY`, `STANDARD`, `PREMIUM`                                                                                                                                        |
| `ReviewCategory`                     | `CLEANLINESS`, `ACCESSIBILITY`, `HOSPITALITY`, `FOOD`, `TRANSPORT`, `SAFETY_PERCEPTION`, `VALUE` (implemented 20 Oct 2026; also the display order of category averages) |
| `GuideCategory`                      | `ATTRACTION`, `ACCOMMODATION`, `FOOD`, `TRANSPORT`, `LOCAL_PRACTICE`                                                                                                    |
| `AdvisorySeverity`                   | `INFO`, `CAUTION`, `WARNING`, `CRITICAL`                                                                                                                                |
| `AdvisoryState`                      | `CURRENT`, `STALE`, `EXPIRED`, `NOT_YET_EFFECTIVE` (Section 5.13)                                                                                                       |
| `ContactKind`                        | `POLICE`, `TOURIST_POLICE`, `AMBULANCE`, `FIRE`, `HOSPITAL`, `COAST_GUARD`, `FOREST_OFFICE`, `LOCAL_GUIDE`, `OTHER`                                                     |
| `SourceType`                         | `OFFICIAL`, `TEAM_RESEARCH`, `OPEN_LICENCE`, `VENDOR_LICENSED`, `OTHER`, `COMMUNITY_REPORT`                                                                                                 |
| Pack freshness `status`              | `AVAILABLE`, `WITHDRAWN`, `NOT_FOUND` (Section 5.23)                                                                                                                    |
| Suggestion `availability`            | `open`, `check_first`, `avoid` (5.24.6)                                                                                                                                 |
| Suggestion `budget_fit`              | `within`, `tight`, `unknown`, `over` (5.24.6)                                                                                                                           |
| Live place `kind`                    | `hotel`, `restaurant`, `attraction` (5.24.7)                                                                                                                            |
| Live place `price_level`             | `free`, `inexpensive`, `moderate`, `expensive`, `very_expensive` (5.24.7)                                                                                               |
| Planner `tier`                       | `economy`, `standard`, `premium` (Section 5.24; lower case, the planner's own enumeration)                                                                              |
| Planner `unit`                       | `per_person`, `per_entry`, `per_room`, `per_vehicle`, `per_group`, `per_meal`, `per_day_night`, `per_trip`                                                              |
| Planner `category`                   | `intercity_transport`, `accommodation`, `food`, `local_transport`, `entry_fee`, `guide_permit`, `activity`, `other`                                                     |
| Planner `source_type`                | `official`, `verified_operator`, `community_report`                                                                                                                     |
| Planner `selection` / `choice_group` | `required`, `choice`, `optional` / `intercity_transport`, `accommodation`, `local_transport`                                                                            |
| Planner record `status`              | `draft`, `published`, `retired`                                                                                                                                         |
| Planner season `band`                | `regular`, `weekend` (derived), `peak`, `public_holiday` (stored)                                                                                                       |
| Planner confidence `label`           | `High`, `Medium`, `Low`                                                                                                                                                 |
| Moderation `decision`                | `PUBLISH`, `REJECT`, `HIDE`, `RESTORE`                                                                                                                                  |
| Report `reason`                      | Section 5.7                                                                                                                                                             |
| Platform roles                       | `MODERATOR`, `ADMINISTRATOR`, `SUPER_ADMINISTRATOR`                                                                                                                     |

`LOCAL_DRAFT` exists only on the device and is never sent to the API.

## 9. Change process

## 10. Verified Member application and Tours (0023–0024)

All member writes below require the session CSRF token. Retryable state changes also accept `Idempotency-Key`; tour
edits accept `If-Match`. Tour resources are private: callers who fail the verified/adult/membership visibility gate
receive `404`, not a disclosure-producing `403`.

Verification application paths:

`/verifications/districts`, `/verifications/institutions`, `/verifications/{case_id}/steps/{step}`,
`/verifications/{case_id}/phone/send-code`, `/verifications/{case_id}/phone/verify`,
`/verifications/{case_id}/student-email/send-code`, `/verifications/{case_id}/student-email/verify`,
`/verifications/{case_id}/liveness-challenge`, and `/verifications/{case_id}/submit`.

`DELETE /verifications/{case_id}/phone` clears the number of a case that can still be edited and returns the case
(`422 TRANSITION_NOT_ALLOWED` when there is none or it was sent) (#200). A first application lists `emergency` in
`required_steps`; `steps.emergency` is `true` only when a contact is saved, and `{ "skip": true }` is then refused with
`422` on `emergency_name` (#198, #203).

The staff review additions are `/admin/verification-cases/{case_id}/evidence/{evidence_id}/content`,
`/admin/verification-cases/{case_id}/reopen`, `/admin/verification-bans`, and `/admin/verification-bans/{ban_id}/lift`.

Tours discovery and account paths:

`/tours/access`, `/me/tours`, `/me/travel-preferences`, `/me/discovery`, `/me/blocks`, `/me/blocks/{user_id}`,
`/tours/search`, `/people/search`, `/tours/by-code/{code}`, and `/tours`.

`pending_requests` of a tour and `requests.to_review` of `/me/tours` say who is asking: `first_name`, `verified`,
`age_band`, `gender` (Women only and Men only tours, else `null`), `home_division` (only if they let this organiser find
them, else `null`), `shared_communities` (private ones both are in), `seats`, `companions`, `answer`, `message`,
`completed_tours`, `match`, `can_be_approved`, `problem` and `created_at` (#222).

Tour lifecycle and membership paths:

`/tours/{public_id}/summary`, `/tours/{public_id}`, `/tours/{public_id}/publish`, `/tours/{public_id}/copy`,
`/tours/{public_id}/requests`, `/me/requests/{request_id}`, `/tours/{public_id}/requests/{request_id}/approve`,
`/tours/{public_id}/requests/{request_id}/decline`, `/tours/{public_id}/leave`,
`/tours/{public_id}/members/{member_id}/remove`, `/tours/{public_id}/members/{member_id}/role`,
`/tours/{public_id}/ownership`, `/tours/{public_id}/recruitment`, `/tours/{public_id}/code/regenerate`,
`/tours/{public_id}/minimum`, and `/tours/{public_id}/cancel`.

Invitation and workspace paths:

`/me/invitations`, `/tours/{public_id}/invitations`, `/me/invitations/{invitation_id}/accept`,
`/me/invitations/{invitation_id}/decline`, `/tours/{public_id}/itinerary`, `/tours/{public_id}/itinerary/suggestions`,
`/tours/{public_id}/itinerary/suggestions/{suggestion_id}`, `/tours/{public_id}/budget`, `/tours/{public_id}/expenses`,
`/tours/{public_id}/expenses/{expense_id}`, and `/tours/{public_id}/settlements`.

Safety and chat paths:

`/tours/{public_id}/safety`, `/tours/{public_id}/safety/me`, `/tours/{public_id}/safety/meeting-points`,
`/tours/{public_id}/safety/meeting-points/{point_id}`, `/tours/{public_id}/checkins`,
`/tours/{public_id}/checkins/{checkin_id}/answer`, `/tours/{public_id}/sos`, `/tours/{public_id}/messages`,
`/tours/{public_id}/messages/{seq}`, `/tours/{public_id}/messages/{seq}/pin`, `/tours/{public_id}/messages/read`,
`/tours/{public_id}/mute`, `/tours/{public_id}/reports`, and `/tours/{public_id}/messages/{seq}/report`. WebSocket chat
uses `/api/v1/realtime` with the same session cookie plus an allowed `Origin`. An automatic line (`kind: SYSTEM`) carries
its text in English in `body` and in Bangla in `body_bn`; `body_bn` is null on everything a member wrote (#235).

Tour Operations paths:

`/admin/tours`, `/admin/tours/reports/{report_id}/resolve`, `/admin/tours/{public_id}`,
`/admin/tours/{public_id}/suspend`, `/admin/tours/{public_id}/restore`, `/admin/tours/{public_id}/cancel`,
`/admin/tours/{public_id}/members/{member_id}/remove`, `/admin/tours/{public_id}/messages/{message_id}/hide`,
`/admin/tours/users/{user_id}/restrict`, `/admin/tours/{public_id}/breakglass`, and
`/admin/tours/{public_id}/private/{scope}`.

TourMate completion (migration 0030, Docs/Backend/Tourmate-Backend.md):

- **Typed bodies (C-01).** Every tour and Tour Operations write has a request model in OpenAPI. A missing or
  malformed field is `422 VALIDATION_FAILED` with `field_errors`, never a 500, and `"false"` is false. Bodies of
  routes that existed before ignore unknown fields; bodies of the new routes below refuse them (`UNKNOWN_FIELD`).
- **Versions (C-02, TM-D14).** `PATCH /tours/{public_id}` takes `expected_version` in the body; `If-Match` is still
  read for one release and must agree with it. A stale version is `409 STALE_VERSION` with
  `details.current_version`. The tour row is locked, so two edits from one version cannot both win.
- **Retries (AC-TM-04).** Tour writes accept `Idempotency-Key`: a retry with the same key and body replays the
  first response. A refused request is never stored, so a retry after a refusal runs again.
- **Flags (C-04).** Every `tours_*` flag needs `tours_core` as well. Invitations need only `tours_core`; Find People
  keeps `tours_people`. New flags: `tours_private` (private trips) and `tours_planning` (estimate, polls, bookings,
  checklist).
- **Find Tours (B-01).** `GET /tours/search` accepts `destination`, `region`, `date_from`, `date_to`, `budget_min`,
  `budget_max` (taka per person per day, whatever basis a tour uses), `size` (`SMALL`, `MEDIUM`, `LARGE`),
  `policy`, `style`, `pace`, repeatable `activity` (or a comma list in `activities`), `status`, `starts_within`
  (7, 14, 30, 60), `seats_left` (1, 2, 4), `departure_city`, `q` (matched literally, at most 80 characters), `sort`
  (`BEST`, `SOONEST`, `SEATS`, `NEWEST`), `limit` and `offset`.
- **Budget basis (B-04).** Tour bodies and cards carry `budget_basis`: `PER_PERSON_PER_DAY` (default),
  `PER_PERSON_TRIP` or `GROUP_TRIP`.
- **Legacy expense routes (L-01).** `/tours/{public_id}/expenses` and `/tours/{public_id}/settlements` answer with
  `Deprecation: true` and a `Link` to `/ledgers`; every call is counted and logged.

Private trip paths (TM-F20, TM-D1): `/trips`, `/trips/join`, `/trips/{public_id}/invite-links`,
`/trips/{public_id}/invite-links/{link_id}`, `/trips/{public_id}/confirm`, and `/trips/{public_id}/convert`.

- A private trip is a tour with `mode: PRIVATE_TRIP`: invite-only, never in Find Tours or code lookup. It is open to
  members with a verified email address. Its creator declares `confirm_adult: true`; a verified identity under 18 is
  `403 ADULT_REQUIRED`. Discussion, budget and safety open at creation. There is no minimum, deadline or At Risk rule;
  the creator confirms it, and on its start date an unconfirmed trip is confirmed and starts.
- `POST /trips/{public_id}/invite-links` returns the token once, with a share `url` that carries it in the fragment.
  `POST /trips/join` takes `{token}` in the body, so the token reaches no server log. Every unusable token is
  `404 TRIP_LINK_INVALID`; failed attempts are rate-limited. Opening a link again as a member changes nothing.
- `POST /trips/{public_id}/convert` (`accept_rules`) makes an unconfirmed trip an open, recruiting tour only when every
  member is a Verified Member aged 18+; otherwise `409 TRIP_NOT_CONVERTIBLE` with `details.members_not_eligible`.

Web Push paths (TM-F27): `/me/push-subscriptions` (`GET` status and VAPID public key, `POST` the browser's
`PushSubscription.toJSON()`, `DELETE` with `{endpoint}`).

- Pushed kinds: `tour.sos`, `tour.checkin_requested` (urgency high, TTL 1 hour), `tour.confirmed` and
  `tour.cancelled` (TTL 1 day). The payload carries titles, bodies in both languages, the in-app link and the
  notification id as `tag`; never the SOS message text.
- Only HTTPS endpoints of known browser push services are accepted (`NOT_A_PUSH_SERVICE`), so the server cannot be
  aimed at another address. Endpoints and keys are sealed; at most 10 browsers per member.
- Needs the `web_push` flag and `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; otherwise `POST` and `DELETE`
  answer 404 and `GET` says `enabled: false`.

Chat media and poll paths (TM-F28): `/tours/{public_id}/messages/uploads`,
`/tours/{public_id}/messages/uploads/{attachment_id}/complete`, `/tours/{public_id}/media/{attachment_id}`,
`/tours/{public_id}/messages/polls`, `/tours/{public_id}/messages/polls/{poll_id}/vote`, and
`/tours/{public_id}/messages/polls/{poll_id}/close`.

- Photos: JPEG, PNG or WebP up to 10 MB, re-encoded as WebP at 1080 px plus a 320 px preview, with EXIF and GPS
  removed. Videos: H.264/AAC MP4 up to 50 MB and 60 s, metadata boxes stripped (not transcoded). 30 uploads per
  member per day, 500 files per tour.
- The `MEDIA` message is posted only after the server has checked the file. Messages carry file metadata; `GET
  /media/{attachment_id}` returns a 10-minute signed link (`preview=true` for the 320 px image).
- Polls: 2 to 6 options, one changeable vote per member (`{"option": null}` withdraws it), counts only, optional
  `closes_in_hours` (1 to 168). The author or an organiser closes it; poll questions cannot be edited.
- Deleting a message removes its file; archiving removes the chat's files and polls. The daily retention job
  deletes stored files.

Planning paths (TM-F21 to TM-F24, TM-F32): `/tours/{public_id}/estimate`, `/tours/{public_id}/estimate/recalculate`,
`/tours/{public_id}/polls`, `/tours/{public_id}/polls/{poll_id}/votes`, `/tours/{public_id}/polls/{poll_id}/close`,
`/tours/{public_id}/bookings`, `/tours/{public_id}/bookings/{booking_id}`, `/tours/{public_id}/checklist`,
`/tours/{public_id}/checklist/{item_id}`, and `/tours/{public_id}/calendar.ics`.

- The estimate is a planner snapshot (`PUT` with `{trip}`, the planner inputs; dates, days and party default to the
  tour's). It never changes by itself; itinerary and key-detail changes set `stale: true` until `recalculate`.
- One open date poll per tour (`409 POLL_ALREADY_OPEN`). Voting again replaces the vote. Closing with `apply` moves the
  tour's dates through `PATCH /tours/{public_id}` rules: creator only, notice and the 72-hour leave window.
- Bookings and checklist items hold no prices, payment data or files. Titles and references that look like a card,
  bank or mobile-wallet number are `422` with `LOOKS_LIKE_ACCOUNT_NUMBER`. A member's own checklist items are
  visible to that member only. Edits take `expected_version`.
- `calendar.ics` is an RFC 5545 file: the trip as an all-day event (exclusive `DTEND`), timed itinerary items in
  `Asia/Dhaka`, and meeting points.

1. Change the code, run the export script and commit the new `Docs/api/openapi-v1.json`.
2. Update this document in the same pull request. CI fails if an implemented path is missing here.
3. Record breaking or rule-changing changes in `Docs/Decisions.md`.
4. The frontend owner is notified through the pull request.
