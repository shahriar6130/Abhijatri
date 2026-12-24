# Community Backend Specification

**Feature:** Community (Execution step 11, XFR-02). **Source of truth:** `Features/Community.md` (called **CM** below;
`CM 6` means its section 6). **Companion:** `Docs/Frontend/Community-Frontend.md` (called **CF**). **Status:** built on
20 December 2026 (phases 1 to 8); section 0 lists where the code differs from the text below. Written against `main` at
commit `ab45ff4`.

This document says how to build the Community backend inside the existing FastAPI application without adding new
infrastructure. Every claim about existing code names the file it comes from. Where CM and the code disagree, the
disagreement is listed in section 2.8 with the choice this document makes, and choices that need the owner are listed in
section 13. Owner decisions taken since are recorded in `Docs/Decisions.md` "2026-12-20 (Community: owner decisions)" as CD-1 to CD-5 and referenced where they apply.

**Labels used in this document**

| Label        | Meaning                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------- |
| **Existing** | In the code today; the file is named.                                                         |
| **CM**       | Required by `Features/Community.md`.                                                          |
| **Proposed** | Not in CM and not in the code. Needed to make CM implementable; the reason is given.          |
| **Decision** | Needs the owner's confirmation before or during the build (section 13 lists every decision). |

---

## 0. What was built, and where it differs from this document

Everything in phases 1 to 8 exists in `backend/app/community/`, `backend/app/accounts/` and migrations `0028` and `0029`.
**Where this section and the rest disagree, this section is right.** Each row has a test. Rows marked (owner) were decided
by the owner on 20 December 2026 (`Docs/Decisions.md`, CD-6 to CD-9); the open decisions D-02 to D-16 were built with the
recommended default of section 13.

**Conflicts with the existing code**

| # | Section | Problem | Built |
| --- | --- | --- | --- |
| 1 | 4.6 | Migration `0027` was already used | `0028_community`, `0029_account_deletion` |
| 2 | 5.3 | Storing the answer for an `Idempotency-Key` would store the share token | `share-link` is not replayed; a lost answer means rotating again |
| 3 | 7.10 | `require_lease` locks the task first, this document locks it last: two staff and a moderator could wait for each other for ever | Staff decisions lock the content, then the task |
| 4 | 7.13 | `cancel_open_tasks` closed every task of a post, also an open report | Optional `task_type`; existing callers are unchanged |
| 5 | 7.8 | The staff queue answered `500` for a community appeal | `community_action` is handled in the queue, in `POST /appeals` and in the decision |

**Holes in the rules**

| # | Section | Problem | Built |
| --- | --- | --- | --- |
| 6 | 7.4 | Leaving and joining again ended a mute | `muted_until` stays on the row and applies again |
| 7 (owner) | 7.6 | An owner could clear a serious report about a friend | They may restore the content at once, but the staff task stays open until staff decide |
| 8 (owner) | 7.6 | The same restored post could be hidden again and again | After any `RESTORE` a report no longer hides it; a serious one still goes to the top of the staff queue |
| 9 | 7.5 | A community moderator could undo a staff decision | What staff hid, only staff restore |
| 10 | 7.9 | Nobody could see a photo before approving it | Author, the community's moderators and staff can open pending photos |
| 11 | 7.1, 7.3 | Parallel creates, or a transfer, could give someone more than 3 communities | Both paths lock the person and count. A handover after an account deletion is exempt |
| 12 | 5.3 | Invitations could be used to test account ids | Only someone the inviter shares a community with; every refusal is the same; blocks are checked again on accept |
| 13 | 7.11 | Text could be erased before the appeal deadline | The appeal deadline is used, and an open appeal keeps the text |
| 14 | 5.3 | Retrying a report that had hidden the post gave `404` | One's own open report is checked first: `409 DUPLICATE_OPEN_REPORT` |
| 15 | 7.9 | An upload that was never finished stayed for ever | Removed with its files after 24 hours, or when the post is decided or withdrawn |
| 16 (owner) | 6.10 | One network limit for everybody behind a mobile operator's address | 20 times the member limit, `COMMUNITY_NETWORK_LIMIT_FACTOR` |
| 17 | 5.3 | Case and reserved words in slugs | Slugs are lower case. Staff slugs may not start with `p-` or be `new`, `invitations`, `join`, `blocked` or `posts` |
| 18 | 7.5 | No decision closed a report on content that stays up, or is already gone | With an open report, `RESTORE` on published content keeps it and dismisses the report, and `HIDE` on hidden content confirms it. Staff may also `DELETE` withdrawn or deleted content to close the report as upheld. Queue items list their `decisions` and `flags` |
| 19 | 5.3 | May an author withdraw when muted, no longer verified, gone, or in an archived community? | Yes, always |
| 20 | 8 | When does an attempt count against a daily limit? | After it is valid |
| 21 | 5.4 | Body of a staff decision | `task_id` and `lease_token`; `MEMBERSHIP` needs `community_id` and no lease; `COMMUNITY` takes `ARCHIVE` from a superadmin |
| 22 | 7.8 | Only `REJECT` was appealable | `HIDE` and `DELETE` too. The author sees their own deleted post. An overturned appeal is the only way out of `REJECTED` and `DELETED` |
| 23 | 5.3 | Replying to somebody who blocked you | `403 BLOCKED_BY_AUTHOR`; opening their post is `404`. A `client_id` retry returns the first item with `200` |
| 24 | 7.2 | Two ways in at once | Joining closes the other one. Leaving without being a member is `COMMUNITY_MEMBERSHIP_REQUIRED` |
| 25 | 5.2, 7.12 | Content of a deleted account | `user_id: null`, `display_name: "Deleted member"` |
| 26 | 6.10 | Refused attempts used up the network's allowance, so one blocked person could lock out a mobile network | The member limit is checked first; only what it allows counts for the network |

Also: the title of a rejected post is erased with its text; restoring content sends no notice.

**Account deletion (7.12).** Author fields are emptied, as 7.12 allows; the `users` row stays, emptied, with status `deleted`.
A hard delete would remove other people's tour expenses, lose bans and sanctions, and let a sign-in token that is still valid
create the account again. A restriction that is still running is carried over to the verified document and phone as a
verification ban with the same end date. See `Docs/api/API.md` 5.27.

**Added after the build:** every post carries `community: { slug, name_bn, name_en }` (additive), because a post page
opened from a notice has to link back to its community. The member and staff screens are built
(`Docs/Frontend/Frontend-Implemented.md`, "Community"). `community` is in the production `FEATURE_FLAGS`
since 20 December 2026.

---

## 1. Feature overview

### 1.1 Purpose and scope

The Community answers "what is it like there now?" (CM 1). It is a moderated, text-first discussion space attached to
destinations, topics, or a small private group. It is **not** a social network or a chat:

| In scope (CM)                                                                     | Out of scope (CM 1, CM 7)                                          |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Open `DESTINATION` and `TOPIC` communities created by an Administrator            | Followers, likes, engagement ranking, activity profile pages       |
| `PRIVATE` communities owned by a Verified Member (max 3 per owner, 200 members)   | Direct messages, real-time chat, presence, "who is here now"       |
| Posts of kind `QUESTION`, `TIP`, `FIELD_REPORT`; one level of replies             | Location sharing or traveller monitoring                           |
| Dated field reports with read-time staleness on the Asia/Dhaka calendar           | Group tours (they belong to Tours, `app/tours/`)                   |
| Accepted answer on a question; "Reviewed this place" marker                       | Nested reply threads                                               |
| Invitations, share-link join requests, approval                                   | Offline storage or shared caching of any community content        |
| Community moderation (owner and community moderators) and platform moderation     |                                                                    |
| Reports, blocks, mutes, removals, archive, ownership transfer                     |                                                                    |
| Promotion of field reports to advisory or price candidates (staff)                |                                                                    |
| Up to 3 images per post through the existing media pipeline                       |                                                                    |

### 1.2 Core functions

1. Browse communities: open ones plus the caller's private ones.
2. Join and leave open communities; create, archive and transfer private ones.
3. Invite Verified Members to a private community; accept or decline; revoke.
4. Request to join a private community through its share link; approve or reject; withdraw.
5. Read a chronological feed (cursor paginated, filter by kind).
6. Post questions, tips and field reports; edit while `PENDING`; withdraw.
7. Reply (one level); mark one reply as the accepted answer.
8. Report posts and replies; block another member platform-wide.
9. Moderate: publish, reject, hide, restore, delete content; mute, unmute, remove members; decide join requests.
10. Staff: platform-wide queue, community creation, moderator appointment, archive, promotions.
11. Attach up to 3 images to a post.

### 1.3 Business rules that shape the backend (all CM)

| Rule                                                                                                                                                         | CM     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Guests see nothing. Reading needs a signed-in account; writing needs Verified Member status.                                                                 | 1, 3   |
| A private community answers `404 NOT_FOUND` to anyone who is not an active member, on every route, including posts, replies and media.                     | 2, 9   |
| At most one `DESTINATION` community per published destination.                                                                                              | 2, 4   |
| A Verified Member owns at most 3 private communities; a private community has at most 200 active members. Both are configuration values.                   | 2      |
| A share link or join request never admits anyone by itself.                                                                                                  | 6, 9   |
| Community authority lives in `community_memberships.role`, never in staff roles.                                                                            | 3      |
| A member whose Verified Member status is revoked keeps memberships but cannot post or reply.                                                                | 3      |
| The first 3 posts of a member in a community, and every `FIELD_REPORT` with subject `SAFETY` or `CLOSURE`, are pre-moderated.                              | 5      |
| A report with reason private information, harassment or safety misinformation hides the content until a recorded decision.                                 | 5      |
| Content is editable only while `PENDING`. Published content is withdrawn and re-posted.                                                                     | 5      |
| Every moderation decision writes a `community_moderation_actions` row and an audit event in the same transaction as the state change.                     | 5, 9   |
| Field report age and staleness are derived at read time, never stored.                                                                                       | 5      |
| Rejected content: 30-day appeal window, then the body is tombstoned.                                                                                        | 5      |
| Blocks are platform-wide, private, two-way invisible, and do not hide content from moderators.                                                              | 7      |
| Promotion never publishes anything; staff create advisories or price records through the normal provenance path.                                           | 1.1    |
| Every response is `Cache-Control: no-store`. Nothing enters a shared or offline cache.                                                                      | 6, 7   |
| Public launch is blocked until the account-deletion decision is made for reviews and community content together.                                           | 7      |

### 1.4 Actors and roles

CM 3 names the actors. The code's names differ for staff (section 2.4):

| CM actor                                       | How the backend recognises it                                                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Guest                                          | No session (`OptionalPrincipal` is `None`, `app/auth/sessions.py`). Every community route answers `401 AUTH_REQUIRED`.            |
| Member                                         | A valid member session (`MemberPrincipal`). Sign-in already requires a verified email (`EMAIL_NOT_VERIFIED`, `app/errors.py`).     |
| Verified Member                                | `app.admin.cases.is_verified_member(session, user_id)`: an `APPROVED`, unrevoked, unexpired `VERIFIED_MEMBER` row in `verifications`. |
| Community owner                                | `community_memberships.role = 'OWNER'` with `status = 'ACTIVE'` (private communities only).                                         |
| Community moderator                            | `community_memberships.role = 'MODERATOR'` with `status = 'ACTIVE'`, scoped to one community.                                       |
| Platform Moderator                             | Active `user_roles.role = 'moderator'` through `staff_principal("moderator", "superadmin")` (TOTP when configured).                |
| Administrator                                  | Active `user_roles.role = 'superadmin'` through `staff_principal("superadmin")`, plus `require_recent_auth` where CM asks for it.   |

### 1.5 Functional requirements (traceable list)

Each requirement has an ID used by the tests (section 10) and by CF.

| ID     | Requirement                                                                                                         | CM        |
| ------ | ------------------------------------------------------------------------------------------------------------------- | --------- |
| CB-01  | List open communities plus the caller's private ones; get one community by slug.                                    | 6         |
| CB-02  | A Verified Member creates a private community and becomes its owner; limit 3 per owner; 1 creation per day.       | 2, 6      |
| CB-03  | A Verified Member joins and leaves an open community.                                                               | 3, 6      |
| CB-04  | Owner or community moderator invites a Verified Member; invitee accepts or declines; inviter revokes; 14-day expiry. | 4, 6      |
| CB-05  | Owner rotates the share link; a Verified Member with the link requests to join; owner or moderator decides.        | 4, 6      |
| CB-06  | Chronological feed with cursor over `(published_at, id)`, limit 1 to 50 (default 20), `kind` filter.               | 6         |
| CB-07  | Create posts; field-report validation; trusted-publishing rule; edit while `PENDING`; withdraw.                    | 4, 5, 6   |
| CB-08  | Replies, one level, body 2 to 2000 code points; author of a `QUESTION` sets the accepted reply.                    | 4, 6      |
| CB-09  | Reports on posts and replies; one open report per reporter and target; auto-hide on serious reasons.               | 4, 5, 6   |
| CB-10  | Blocks: platform-wide, private, two-way.                                                                            | 7         |
| CB-11  | Community moderation queue and decisions; mute, unmute, remove member; join-request decisions.                     | 3, 5, 6   |
| CB-12  | Owner appoints or removes moderators, transfers ownership, archives.                                               | 2, 3, 6   |
| CB-13  | Staff queue and decisions across all communities; staff create, archive and staff open communities.               | 3, 6      |
| CB-14  | Staff promote a field report to an advisory or price candidate and record the outcome.                             | 1.1, 6    |
| CB-15  | Up to 3 images per post through the shared media pipeline.                                                         | 4, 6, 8   |
| CB-16  | Field report freshness derived at read time on the Asia/Dhaka date with configurable windows.                      | 1.1, 5    |
| CB-17  | "Reviewed this place" marker derived from published reviews of the community's destination.                       | 1.1       |
| CB-18  | Rate limits per account and per network digest.                                                                    | 6         |
| CB-19  | Audit: every moderation action has a `community_moderation_actions` row and an `audit_events` row in one transaction. | 4, 5, 9 |
| CB-20  | No response is publicly cacheable; nothing is stored offline.                                                       | 6, 7, 9   |

### 1.6 Non-functional requirements

| Area          | Requirement                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Latency       | Feed page (20 posts) under 150 ms p95 at the database for a community with 100 000 posts; one SQL round trip for posts plus at most 3 batched look-ups (section 8). |
| Network       | Slow 3G is the design target (PF 19.4, quoted in `frontend/src/api/client.ts`). Feed responses carry no image bytes, only signed URLs on request.                 |
| Consistency   | Every state change runs in one transaction with its audit rows. Versioned rows use optimistic concurrency.                                                         |
| Privacy       | No community content in logs; private community names never in URLs (section 4.3); `404` hides existence.                                                         |
| Availability  | No new external service. Redis is not required (rate limits use the durable Postgres counters in `app/abuse.py`).                                                |
| Observability | Request id on every response (`app/main.py`), audit events, a `community` panel on the System Monitoring Dashboard (`Docs/Backend/System-Monitoring-Dashboard.md` lists it as planned). |

---

## 2. Existing backend architecture analysis

### 2.1 Stack (Existing)

| Layer            | What exists                                                                                                         | File                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Runtime          | Python 3.12, FastAPI, Uvicorn                                                                                       | `backend/pyproject.toml`, `backend/Dockerfile`        |
| Database         | PostgreSQL (Supabase Postgres; CI uses `postgres:17-alpine`), SQLAlchemy 2 typed models, Alembic migrations `0001`–`0026` | `app/db.py`, `app/models.py`, `migrations/versions/` |
| Sessions         | Supabase Auth behind the API; `__Host-` HttpOnly cookies; synchronizer CSRF token                                  | `app/auth/sessions.py`, `app/auth/csrf.py`           |
| Errors           | One envelope `{"error": {code, message, request_id, field_errors}}`, bilingual catalogue                           | `app/errors.py`                                       |
| Rate limits      | slowapi burst filter (`app/limits.py`) in front of durable per-key counters in `rate_limit_buckets` (`app/abuse.py`) | `app/limits.py`, `app/abuse.py`                       |
| Idempotency      | `Idempotency-Key` reservation and replay                                                                            | `app/idempotency.py`                                  |
| Audit            | Append-only `audit_events` (DB triggers refuse UPDATE/DELETE), names listed in `app/audit_actions.py`              | `app/admin/audit.py`                                  |
| Work queue       | `moderation_tasks` with claim leases                                                                                | `app/admin/tasks.py`                                  |
| Notifications    | Outbox `outbox_events` -> worker -> in-app and email; allowlisted routes and templates                             | `app/notify/events.py`, `app/notify/registry.py`      |
| Media            | Quarantine upload with signed URL, server re-encoding without metadata, approval                                   | `app/media.py`, `app/storage.py`                      |
| Scheduler        | One in-process loop a minute under a Postgres advisory lock; modules contribute `JOBS`                             | `app/scheduler.py`                                    |
| Feature flags    | `Settings.enabled_features`; production has none on until listed in `FEATURE_FLAGS`                                | `app/config.py`                                       |
| Staff gate       | Every `/api/v1/admin/*` request needs the staff gate cookie, else `404`                                            | `app/main.py`, `app/staff_site.py`                    |

### 2.2 Request path (Existing)

`backend/Code-Map.md` documents it: `app/main.py` middleware (request id, body-size cap, timeout, security headers,
`Cache-Control: no-store` default, CORS) -> router (thin transport) -> service module (invariants, row locks) ->
models -> Postgres. One session and one transaction per request (`app/db.py get_session`). Route files commit through a
local `_commit` or `_run` helper and roll back on any exception (`app/tours/routes.py`, `app/ledgers/routes.py`).

### 2.3 Feature-module pattern to copy (Existing)

The two newest features, Tours and the Cost Splitter, are self-contained packages, and the Community should follow
them rather than the older flat files (`app/api.py`, `app/services.py`):

| File in `app/tours/` or `app/ledgers/` | Role                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| `models.py`                            | Tables of the feature, imported at the bottom of `app/models.py` so Alembic sees them |
| `schemas.py` (ledgers)                 | Pydantic bodies with `extra="forbid"`                                                 |
| `policy.py`                            | Who may see and do what; `404` before membership is established                       |
| `service.py`                           | Locked transactions and invariants                                                    |
| `routes.py`                            | Thin HTTP layer; `Writer = Annotated[Principal, Depends(require_csrf)]`              |
| `admin_routes.py`                      | Staff routes under `/api/v1/admin/...`                                                |
| `invitations.py`, `reports.py`         | Sub-flows                                                                             |
| `jobs.py`                              | Scheduler jobs, registered in `app/scheduler.py jobs()`                              |

### 2.4 Authentication and authorization (Existing)

- `optional_principal` reads the session cookie and refreshes it; `require_member` gives `401 AUTH_REQUIRED`;
  `require_csrf` checks Origin and `X-CSRF-Token` (`app/auth/sessions.py`).
- **There is one session, not two.** CM 3 speaks of a separate staff session; the code implements staff as members who
  hold an active `user_roles` row (`moderator` or `superadmin`), read from the database on every request, with TOTP
  (`aal2`) required for superadmins and optionally for moderators (`staff_principal`). Non-staff get `404` on staff
  routes; staff of the wrong role get `403` and a `denied.role` audit event. `Docs/api/API.md 1.1` confirms this.
- **Staff route prefix is `/api/v1/admin`, not `/staff`.** `API.md 1.1` says `/admin/*` replaces `/staff/*`. The CM
  staff routes are therefore mapped to `/api/v1/admin/community/...` (section 5.4).
- **Role names.** CM "Platform Moderator" is `moderator`; CM "Administrator" is `superadmin`. The `platform_roles`
  table exists but staff authorisation does not use it; CM 3 also says community authority never goes there.
- Verified Member check: `is_verified_member` (`app/admin/cases.py`). Account sanctions: `sanctions.kind` includes
  `posting_restriction` and `suspension` (`app/models.py ck_sanctions_kind`).
- Tours uses a per-module gate (`app/tours/policy.py access`): feature flag, then eligibility, failing as `404`. The
  Community copies the idea but with CM's own rules (Member reads, Verified Member writes; no age rule in CM).

### 2.5 Database (Existing tables the Community reuses)

| Table                      | Use in the Community                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `users`                    | Authors, members, actors. `display_name` (80), `status` (`active`/`disabled`).                                                   |
| `verifications`            | Verified Member status (read only).                                                                                               |
| `user_roles`               | Platform staff authority.                                                                                                         |
| `sanctions`                | `posting_restriction` and `suspension` stop posting (`ACCOUNT_RESTRICTED`).                                                     |
| `destinations`             | `DESTINATION` communities point at a `PUBLISHED` destination.                                                                    |
| `reviews`                  | "Reviewed this place": `author_user_id`, `destination_id`, `status = 'PUBLISHED'`. Index `uq_reviews_member_active_visit` leads with `(author_user_id, destination_id)`. |
| **`user_blocks`**          | **Already exists** (`app/tours/models.py UserBlock`, docstring "One member blocking another (Community.md)"). PK `(blocker_id, blocked_id)`, check not self, index on `blocked_id`. |
| `audit_events`             | Shared append-only audit log (`app/admin/audit.py record`).                                                                       |
| `outbox_events`            | Notification events (`app/notify/events.py emit`).                                                                               |
| `moderation_tasks`         | Staff queue items; needs new `task_type` values (section 4.5).                                                                   |
| `appeals`                  | 30-day appeal of a rejection; needs a new target column (section 4.5, CD-3).                                           |
| `idempotency_keys` / `request_idempotency` | Write replay (`app/idempotency.py`).                                                                              |
| `rate_limit_buckets`       | Durable rate limits (`app/abuse.py`).                                                                                             |
| `destination_advisories`, `planner_price_records` | Targets of promotion (staff create them through their existing maintenance routes).                         |

Not reused: `moderation_actions` (its `review_id` is a required FK, CM 4) and `reports` (its `review_id` is a required
FK, `app/models.py Report`). The Community gets its own action and report tables, as CM 4 specifies.

### 2.6 API conventions (Existing, `Docs/api/API.md` and code)

| Topic        | Convention                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Base path    | `/api/v1`; additive changes stay in v1.                                                                                                          |
| Format       | JSON, UTF-8, UUID ids, UTC ISO-8601 timestamps, NFC-normalised text, unknown body fields refused (`422 VALIDATION_FAILED`, field code `UNKNOWN_FIELD`). |
| Errors       | `app/errors.py CATALOGUE`; clients branch on `code`. Field errors are `[{ "field", "code" }]`.                                                  |
| Lists        | `{ "items": [...], "next_cursor": "<opaque>" | null }`; `after` and `limit` query parameters (`app/api.py`, `app/member_routes.py`).           |
| Cursors      | URL-safe base64 of `"<iso timestamp>|<uuid>"` without padding (`app/services.py encode_cursor`); a bad cursor is `422 INVALID_CURSOR`.       |
| Concurrency  | `expected_version` in the body (reviews, ledgers). Tours uses `If-Match`; the Community follows CM and the ledgers: body field.                  |
| Idempotency  | `Idempotency-Key` header on writes; same key and same body replays the stored answer with `Idempotent-Replayed`; different body is `409 IDEMPOTENCY_KEY_REUSED`. |
| Caching      | `Cache-Control: no-store` on every response (middleware default plus a router dependency, as in Tours and Ledgers).                            |
| Methods      | CORS allows `GET, POST, PUT, PATCH, DELETE` (`app/main.py`); CM 6 limits the Community to `GET, POST, PUT, PATCH`. This spec uses no `DELETE`.  |

### 2.7 Integration points

| With                         | How                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Verification                 | `is_verified_member` on every write; revocation needs no community change (CM 3).                            |
| Enforcement                  | Active `posting_restriction` or `suspension` sanction blocks community writes; `users.status = 'disabled'` already fails sign-in. |
| Reviews                      | Read-only marker query (CB-17).                                                                              |
| Destinations                 | `DESTINATION` communities; promotion candidates point at the community's destination.                       |
| Staff dashboard (`staff/`)   | New screens call `/api/v1/admin/community/*` (outside this document's frontend scope; CF covers the member app). |
| Notifications                | Outbox topics `community.*` (section 7.9, CD-4).                                                     |
| Media                        | `app/media.py process_image`, `app/storage.py` signed URLs, private bucket.                                  |
| Monitoring                   | A `community` provider under `app/ops/providers/` (planned in `Docs/Backend/System-Monitoring-Dashboard.md`). |
| Retention                    | `app/jobs/retention.py` tombstones rejected bodies after 30 days.                                            |

### 2.8 Conflicts between CM and the code, and the choice made here

| #   | CM says                                                                     | Code says                                                                                       | This document                                                                                                                                                                            |
| --- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Staff routes under `/staff/...` with a separate staff session               | Staff routes under `/api/v1/admin/...`, same cookie plus `user_roles` and TOTP                  | `/api/v1/admin/community/...` with `staff_principal`. Same authority model, current paths.                                                                                              |
| C2  | New table `community_blocks`                                                | `user_blocks` already exists, cites Community.md, and is checked by Tours                       | **Reuse `user_blocks`.** One platform-wide block list, as CM 7 wants ("platform-wide between two accounts"). No `community_blocks` table.                                               |
| C3  | Block routes `POST /community-blocks`, `POST /community-blocks/{user_id}/remove` | `GET/POST/DELETE /api/v1/me/blocks/{user_id}` exist but sit behind the Tours gate (feature `tours_core`, Verified, 18+) | Implement the CM routes on the shared table through a shared `blocks` service (section 3.2). Leave `/me/blocks` unchanged. Decision D-03 asks whether to merge them later.          |
| C4  | New error `403 VERIFIED_MEMBER_REQUIRED`                                    | `403 VERIFICATION_REQUIRED` exists with the message "This needs a Verified Member."            | **Reuse `VERIFICATION_REQUIRED`.** A second code with the same meaning would split client handling. Decision D-02.                                                                       |
| C5  | `409 ALREADY_MEMBER`, `409 DUPLICATE_OPEN_REPORT` (reused)                  | Both exist, but the messages say "this tour" and "this review"                                  | Reuse the codes and make the two messages generic in `app/errors.py` (section 9.2). Clients branch on `code`, so nothing breaks.                                                       |
| C6  | Version conflicts not named                                                 | `REVIEW_VERSION_CONFLICT` (review text), `STALE_VERSION` (tour text), `EDIT_CONFLICT` (generic) | Use **`409 EDIT_CONFLICT`** for every community version conflict.                                                                                                                        |
| C7  | Report reasons "the Review.md 5.4 list" and `PRIVATE_INFORMATION`, `HARASSMENT`, `SAFETY_MISINFORMATION` in upper case | `app/report_reasons.py REASONS` lower case: `privacy`, `harassment`, `safety_misinformation`, ... | Use `report_reasons.REASONS` exactly (lower case). `PRIVATE_INFORMATION` is `privacy`.                                                                                                   |
| C8  | Moderation decisions for staff use "the review moderation service pattern"  | Staff work is driven by `moderation_tasks` with claim leases                                    | Staff community items are `moderation_tasks` rows with new `task_type` values; community moderators use their own queue view without leases (section 7.6).                             |
| C9  | Rejected content has a 30-day appeal                                        | `appeals` targets `moderation_action_id` (review actions), `enforcement_case_id` or `verification_case_id` only | Add a nullable `community_action_id` target to `appeals` (section 4.5). Decision CD-3, decided.                                                                                                   |
| C10 | Promotion uses `source_type` pointing at the report                         | Advisory `source_type` enum is `OFFICIAL, TEAM_RESEARCH, OPEN_LICENCE, VENDOR_LICENSED, OTHER`; planner records have `community_report` | Planner price records already have `community_report`. Advisories have no matching value; decision D-08 (add `COMMUNITY_REPORT` or use `OTHER` with `source_ref`).                      |
| C11 | "Community Rating"                                                          | "Community Rating" already names the Verified-Member review average (`CommunityRatingSummary`) | No code change; the module is named `community` and its tables `community_*`, which do not collide. CF uses distinct UI words.                                                         |

---

## 3. Proposed backend architecture

### 3.1 Module layout

```text
backend/app/community/
  __init__.py
  models.py          # every community_* table (section 4); imported at the bottom of app/models.py
  schemas.py         # request bodies (extra="forbid") and response builders
  policy.py          # Actor, can(), load_readable(), require_*() helpers; all 404/403 decisions
  communities.py     # create, archive, transfer, moderators, share link, list and get
  membership.py      # join, leave, mute/unmute/remove, member list
  invitations.py     # invite, accept, decline, revoke, expiry
  join_requests.py   # request, withdraw, decide
  posts.py           # create, edit pending, withdraw, accepted reply, feed, my posts, detail
  replies.py         # list, create
  freshness.py       # field-report age and staleness (pure functions)
  reports.py         # community reports and auto-hide
  moderation.py      # decision state machine, action rows, audit, task bookkeeping
  promotions.py      # staff promotions
  media.py           # community_media intents, completion, signed reads (wraps app/media.py helpers)
  blocks.py          # shared block service on user_blocks (also usable by Tours later)
  limits.py          # abuse.Rule definitions and the enforce helper
  jobs.py            # invitation expiry, mute expiry; registered in app/scheduler.py
  routes.py          # member routes, prefix /api/v1
  admin_routes.py    # staff routes, prefix /api/v1/admin/community
```

Wiring changes outside the package (each is one or two lines):

| File                      | Change                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| `app/models.py`           | `from app.community import models as _community_models  # noqa: E402, F401` at the bottom.   |
| `app/main.py`             | `include_router` for `community.routes.router` and `community.admin_routes.router`.          |
| `app/scheduler.py`        | Add `*community_jobs.JOBS` to `jobs()`.                                                      |
| `app/config.py`           | Settings in section 3.4; add `"community"` to the non-production default feature set.        |
| `app/errors.py`           | New codes (section 9.2) and two generic messages.                                            |
| `app/audit_actions.py`    | Every `community.*` action name (the test suite fails on an unlisted name).                  |
| `app/notify/registry.py`  | Routes, templates and rules for `community.*` topics (CD-4).                       |
| `app/jobs/retention.py`   | Tombstone rejected community bodies after the appeal window.                                 |
| `app/ops/providers/`      | `community.py` panel (phase 7).                                                              |

### 3.2 Separation of concerns

| Layer          | Rule                                                                                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routes         | Parse, call `policy` to load the actor and resource, call one service function inside `_run` (idempotency + commit), return a dict. No SQL, no business rules.                             |
| Policy         | The only place that decides visibility and permission. Returns `Actor` and loaded rows, or raises `NOT_FOUND` / `FORBIDDEN` / `VERIFICATION_REQUIRED` / `COMMUNITY_MUTED` etc.             |
| Services       | Lock rows in one fixed order (community -> membership -> post -> reply), check invariants and versions, write state, write `community_moderation_actions` and `audit_events`, emit outbox. |
| Builders       | Turn rows into response dicts with batched look-ups (authors, markers, reply counts, media) so routes never trigger N+1 queries.                                                          |
| Models         | Constraints that must hold even if a service is wrong (checks, partial unique indexes, FKs, append-only triggers).                                                                         |

**Shared block service.** `app/community/blocks.py` exposes `block(session, actor_id, other_id)`,
`unblock(...)`, `blocked_between(session, a, b) -> bool`, and `blocked_ids(session, user_id) -> set[UUID]`
(both directions). It writes the same `block.created` / `block.removed` audit actions as `app/tours/reports.py`.
Tours keeps its own functions until decision D-03; both modules write the same table, so the block list is one.

### 3.3 Policy object

```python
@dataclass(frozen=True)
class Actor:
    user_id: uuid.UUID
    display_name: str
    verified: bool                 # is_verified_member()
    restricted: bool               # active posting_restriction or suspension
    staff_role: str | None         # principal.role: 'moderator' | 'superadmin' | None

@dataclass(frozen=True)
class Access:
    community: Community
    membership: CommunityMembership | None   # ACTIVE or MUTED row of the actor, else None
    via_staff: bool                           # True only on /admin routes
```

`can(actor, action, access)` implements CM 3 exactly:

| Action                | True when                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `community.read`      | community is open (`DESTINATION`/`TOPIC`) and actor is signed in, **or** actor has an `ACTIVE` or `MUTED` membership           |
| `community.post`      | `actor.verified` and not `actor.restricted` and membership `status = 'ACTIVE'` and community `status = 'ACTIVE'`              |
| `community.moderate`  | membership `role IN ('OWNER','MODERATOR')` and `status = 'ACTIVE'`, **or** `via_staff` and `staff_role IN ('moderator','superadmin')` |
| `community.manage`    | private community and membership `role = 'OWNER'` and `status = 'ACTIVE'`, **or** `via_staff` and `staff_role = 'superadmin'` |

Gate order on every member route (copied from Tours, `app/tours/policy.py` docstring): feature flag -> signed in ->
community exists and is readable (else `404`) -> action permission (`403` with a specific code) -> resource state
(`409`). A failure before "readable" is always `404`, so a private community is never revealed (CM 2, AC 2).

Staff authority is used **only on `/admin` routes**. A staff member browsing the member app is treated as an ordinary
member there, so a staff role never leaks private-community content through member routes, and every staff action
goes through the staff gate, TOTP and the audit trail (CM 3: "cannot bypass the audit trail").

### 3.4 Configuration (new `Settings` fields, `app/config.py`)

All are CM "configuration values"; defaults are the CM numbers.

| Setting                                    | Default | CM      |
| ------------------------------------------ | ------- | ------- |
| `community_private_owned_max`              | 3       | 2       |
| `community_private_members_max`            | 200     | 2       |
| `community_invitation_days`                | 14      | 4       |
| `community_trusted_after_posts`            | 3       | 5       |
| `community_field_report_max_age_days`      | 30      | 4       |
| `community_stale_days_weather`             | 3       | 5       |
| `community_stale_days_crowd`               | 3       | 5       |
| `community_stale_days_road`                | 3       | 5       |
| `community_stale_days_price`               | 30      | 5       |
| `community_stale_days_closure`             | 7       | 5       |
| `community_stale_days_safety`              | 7       | 5       |
| `community_posts_per_day`                  | 10      | 6       |
| `community_replies_per_day`                | 60      | 6       |
| `community_reports_per_day`                | 20      | 6       |
| `community_invitations_per_day`            | 30 (per community) | 6 |
| `community_private_creates_per_day`        | 1       | 6       |
| `community_appeal_days`                    | 30      | 5       |

Feature flag: `community`. With the flag off every community route answers `404 NOT_FOUND` (Tours pattern). In
production nothing is on until `FEATURE_FLAGS` lists it (`Settings.enabled_features`), which also implements CM 7's
"public launch is blocked until the account-deletion decision is made".

---

## 4. Database design

### 4.1 Entity relationship diagram

```mermaid
erDiagram
    users ||--o{ community_memberships : "has"
    users ||--o{ community_posts : "writes"
    users ||--o{ community_replies : "writes"
    users ||--o{ user_blocks : "blocks"
    destinations |o--o{ communities : "named by"
    communities ||--o{ community_memberships : "has"
    communities ||--o{ community_invitations : "has"
    communities ||--o{ community_join_requests : "has"
    communities ||--o{ community_posts : "contains"
    communities ||--o{ community_moderation_actions : "logs"
    community_posts ||--o{ community_replies : "has"
    community_posts ||--o{ community_media : "has"
    community_posts ||--o{ community_reports : "reported in"
    community_replies ||--o{ community_reports : "reported in"
    community_posts ||--o{ community_promotions : "promoted as"
    community_posts |o--o| community_replies : "accepted reply"
    community_moderation_actions |o--o{ appeals : "appealed by"

    communities {
        uuid id PK
        varchar slug UK
        varchar kind
        uuid destination_id FK
        varchar name_bn
        varchar name_en
        varchar description_bn
        varchar description_en
        varchar status
        bytea share_token_digest
        uuid created_by FK
        int version
        timestamptz created_at
    }
    community_memberships {
        uuid community_id PK
        uuid user_id PK
        varchar role
        varchar status
        smallint published_posts
        timestamptz joined_at
        timestamptz muted_until
        int version
    }
    community_posts {
        uuid id PK
        uuid community_id FK
        uuid author_user_id FK
        varchar kind
        varchar report_subject
        date observed_on
        varchar title
        text body
        varchar language
        varchar status
        uuid accepted_reply_id FK
        int version
        timestamptz published_at
    }
    community_replies {
        uuid id PK
        uuid post_id FK
        uuid author_user_id FK
        text body
        varchar status
        int version
        timestamptz published_at
    }
```

(The other tables are specified in 4.2; the diagram shows the core relationships.)

### 4.2 Tables

Conventions for every table (Existing practice): UUID primary keys with `default=uuid.uuid4`, `timestamptz` columns
defaulting to `utcnow`, enumerations as `varchar` plus a named `CHECK` (the newer modules do this instead of PG
enums, e.g. `app/tours/models.py`), named constraints and indexes, row-level security enabled (migration `0002`
pattern, checked by `tests/test_rls.py`), and every table documented in `Docs/Backend/Schema.md`
(`tests/test_docs_schema.py` fails otherwise).

**Content status enumeration** (`CONTENT_STATUSES`), shared by posts and replies (CM 5):
`PENDING`, `PUBLISHED`, `HIDDEN`, `REJECTED`, `WITHDRAWN`, `DELETED`.

#### 4.2.1 `communities` (CM)

| Column               | Type             | Req | Default            | Constraints and notes                                                                                                          |
| -------------------- | ---------------- | --- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`                 | uuid             | yes | `uuid4`            | PK                                                                                                                             |
| `slug`               | varchar(60)      | yes | —                  | Unique `uq_communities_slug`; check `slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'`                                                       |
| `kind`               | varchar(12)      | yes | —                  | `DESTINATION`, `TOPIC`, `PRIVATE`                                                                                              |
| `destination_id`     | uuid             | no  | null               | FK `destinations.id ON DELETE RESTRICT`; required when `kind = 'DESTINATION'` (check); optional for `PRIVATE`; null for `TOPIC` |
| `name_bn`            | varchar(80)      | no  | null               | At least one of `name_bn`, `name_en` (check `ck_communities_name`). Length 3–80 after trim (Proposed, D-12).                   |
| `name_en`            | varchar(80)      | no  | null               | as above                                                                                                                       |
| `description_bn`     | varchar(300)     | no  | null               | 0–300 (Proposed, D-12)                                                                                                         |
| `description_en`     | varchar(300)     | no  | null               | 0–300                                                                                                                          |
| `status`             | varchar(10)      | yes | `ACTIVE`           | `ACTIVE`, `ARCHIVED`                                                                                                           |
| `share_token_digest` | bytea(32)        | no  | null               | **Proposed** (CM 6 requires a rotatable share link). Keyed digest of the token (`app/crypto.py digest`), never the token. Private only (check). |
| `share_token_key_id` | smallint         | no  | null               | **Proposed.** Key id used for the digest, for key rotation (receipt keyring pattern).                                          |
| `share_rotated_at`   | timestamptz      | no  | null               | **Proposed.**                                                                                                                  |
| `created_by`         | uuid             | yes | —                  | FK `users.id ON DELETE RESTRICT` (account deletion: CD-5)                                                                      |
| `archived_at`        | timestamptz      | no  | null               | **Proposed** for audit and sorting.                                                                                            |
| `version`            | integer          | yes | 1                  | check `version >= 1`                                                                                                           |
| `created_at`         | timestamptz      | yes | now                |                                                                                                                                |

Indexes: `uq_communities_destination` unique on `(destination_id) WHERE kind = 'DESTINATION'` (CM: one per
destination); `ix_communities_open_list` on `(status, kind, name_en)` `WHERE kind <> 'PRIVATE'`.

Slugs: an Administrator chooses the slug of an open community. A **private community gets a random slug**
(`p-` + 10 characters of the Tours alphabet, `app/tours/policy.py ALPHABET`). Reason: a slug appears in URLs, server
logs and browser history; deriving it from a private name would leak the name (CM 2: "its existence is not leaked").

Reserved slugs (Proposed): `new`, `invitations`, `join`, `blocked`, `posts` are refused for open communities because
the member app uses them as fixed paths under `/communities/` (CF 3.1). Private slugs cannot collide (they start with
`p-` and contain digits).

#### 4.2.2 `community_memberships` (CM)

| Column            | Type        | Req | Default  | Constraints and notes                                                                                                   |
| ----------------- | ----------- | --- | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| `community_id`    | uuid        | yes | —        | PK part; FK `communities.id ON DELETE RESTRICT`                                                                          |
| `user_id`         | uuid        | yes | —        | PK part; FK `users.id ON DELETE RESTRICT` (CD-5)                                                                         |
| `role`            | varchar(10) | yes | `MEMBER` | `OWNER`, `MODERATOR`, `MEMBER`                                                                                           |
| `status`          | varchar(8)  | yes | `ACTIVE` | `ACTIVE`, `MUTED`, `LEFT`, `REMOVED`                                                                                     |
| `published_posts` | smallint    | yes | 0        | **Proposed** counter for the trusted-publishing rule (first 3 posts pre-moderated); increments when a post of this member in this community is first published. Avoids a `COUNT(*)` on every post. |
| `joined_at`       | timestamptz | yes | now      | reset on re-join                                                                                                        |
| `muted_until`     | timestamptz | no  | null     | set with `status = 'MUTED'`; check `status = 'MUTED' OR muted_until IS NULL`                                             |
| `left_at`         | timestamptz | no  | null     | **Proposed**, for history                                                                                               |
| `version`         | integer     | yes | 1        |                                                                                                                         |

Constraints: `uq_community_one_owner` unique on `(community_id) WHERE role = 'OWNER' AND status IN ('ACTIVE','MUTED')`
(CM: exactly one owner of a private community; the "exactly" part is enforced by the service and a deferred test,
because a partial unique index can only enforce "at most one"). A service invariant also refuses an `OWNER` row in an
open community. Indexes: `ix_community_memberships_user` on `(user_id, status)` (my communities list);
`ix_community_memberships_active` on `(community_id, status)` (member count, member list).

Leaving and re-joining reuse the same row (`status` back to `ACTIVE`), which keeps the PK from CM. `REMOVED` members
cannot re-join an open community by themselves (decision D-05) and need an invitation for a private one.

#### 4.2.3 `community_invitations` (CM)

| Column            | Type        | Req | Default   | Constraints                                                                                   |
| ----------------- | ----------- | --- | --------- | --------------------------------------------------------------------------------------------- |
| `id`              | uuid        | yes | `uuid4`   | PK                                                                                            |
| `community_id`    | uuid        | yes | —         | FK `communities.id RESTRICT`                                                                  |
| `invitee_user_id` | uuid        | yes | —         | FK `users.id RESTRICT`                                                                        |
| `invited_by`      | uuid        | yes | —         | FK `users.id RESTRICT`                                                                        |
| `status`          | varchar(9)  | yes | `PENDING` | `PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED`, `EXPIRED`                                       |
| `created_at`      | timestamptz | yes | now       |                                                                                               |
| `expires_at`      | timestamptz | yes | now + 14 days | check `expires_at > created_at`                                                         |
| `decided_at`      | timestamptz | no  | null      | **Proposed**                                                                                  |

Indexes: `uq_community_invitations_pending` unique on `(community_id, invitee_user_id) WHERE status = 'PENDING'` (CM);
`ix_community_invitations_invitee` on `(invitee_user_id, status, created_at DESC)`; `ix_community_invitations_expiry`
on `(expires_at) WHERE status = 'PENDING'` (job).

#### 4.2.4 `community_join_requests` (CM)

| Column         | Type         | Req | Default   | Constraints                                         |
| -------------- | ------------ | --- | --------- | --------------------------------------------------- |
| `id`           | uuid         | yes | `uuid4`   | PK                                                  |
| `community_id` | uuid         | yes | —         | FK RESTRICT; community must be `PRIVATE` (service)  |
| `user_id`      | uuid         | yes | —         | FK RESTRICT                                         |
| `message`      | varchar(500) | no  | null      | Plain text, 0–500 (Proposed length, D-12)           |
| `status`       | varchar(9)   | yes | `PENDING` | `PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`      |
| `decided_by`   | uuid         | no  | null      | FK `users.id SET NULL`                              |
| `created_at`   | timestamptz  | yes | now       |                                                     |
| `decided_at`   | timestamptz  | no  | null      |                                                     |

Indexes: `uq_community_join_requests_pending` unique on `(community_id, user_id) WHERE status = 'PENDING'` (CM);
`ix_community_join_requests_queue` on `(community_id, status, created_at)`.

#### 4.2.5 `community_posts` (CM)

| Column              | Type          | Req | Default   | Constraints                                                                                                                       |
| ------------------- | ------------- | --- | --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | uuid          | yes | `uuid4`   | PK                                                                                                                                |
| `community_id`      | uuid          | yes | —         | FK RESTRICT                                                                                                                       |
| `author_user_id`    | uuid          | yes | —         | FK `users.id RESTRICT` (becomes nullable `SET NULL` under CD-5, 7.12)                                                                       |
| `kind`              | varchar(12)   | yes | —         | `QUESTION`, `TIP`, `FIELD_REPORT`                                                                                                 |
| `report_subject`    | varchar(8)    | no  | null      | `ROAD`, `WEATHER`, `CROWD`, `PRICE`, `CLOSURE`, `SAFETY`; check: set iff `kind = 'FIELD_REPORT'`                                 |
| `observed_on`       | date          | no  | null      | check: set iff `kind = 'FIELD_REPORT'`. "Not future, not older than 30 days at posting" is a service rule (depends on the Dhaka date). |
| `title`             | varchar(480)  | yes | —         | 5–120 **code points** (service: `len(str)` after NFC and trim; the column allows 4 bytes per code point headroom)                |
| `body`              | text          | no  | —         | 20–4000 code points; null only after tombstoning (retention)                                                                     |
| `language`          | varchar(5)    | yes | —         | `BN`, `EN`, `MIXED` (same values as `ReviewLanguage`, `app/models.py`)                                                           |
| `status`            | varchar(9)    | yes | `PENDING` | `CONTENT_STATUSES`                                                                                                                |
| `hidden_by_report`  | boolean       | yes | false     | **Proposed.** True when an auto-hide (CM 5) moved it to `HIDDEN`, so a later dismissal knows to restore.                         |
| `accepted_reply_id` | uuid          | no  | null      | FK `community_replies.id ON DELETE SET NULL`, `DEFERRABLE INITIALLY DEFERRED` (circular FK); only for `QUESTION` (check)          |
| `version`           | integer       | yes | 1         |                                                                                                                                   |
| `created_at`        | timestamptz   | yes | now       |                                                                                                                                   |
| `published_at`      | timestamptz   | no  | null      | set on first publish; check `status <> 'PUBLISHED' OR published_at IS NOT NULL`                                                  |
| `decided_at`        | timestamptz   | no  | null      | **Proposed**: last moderation decision time; drives the 30-day appeal and tombstone windows                                     |
| `tombstoned_at`     | timestamptz   | no  | null      | **Proposed**: body erased by retention                                                                                            |

Indexes:

| Name                               | Columns                                                         | Why                                                         |
| ---------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------- |
| `ix_community_posts_feed`          | `(community_id, status, published_at DESC, id DESC)`            | CM feed index; serves the feed with `status = 'PUBLISHED'`. |
| `ix_community_posts_feed_kind`     | `(community_id, kind, published_at DESC, id DESC) WHERE status = 'PUBLISHED'` | `kind` filter without scanning other kinds.     |
| `ix_community_posts_author`        | `(author_user_id, community_id, created_at DESC, id DESC)`      | "My posts" and the daily limit look-ups.                    |
| `ix_community_posts_queue`         | `(community_id, created_at) WHERE status = 'PENDING'`           | Community moderation queue.                                 |
| `ix_community_posts_retention`     | `(decided_at) WHERE status = 'REJECTED' AND tombstoned_at IS NULL` | Retention sweep.                                         |

#### 4.2.6 `community_replies` (CM)

| Column           | Type        | Req | Default     | Constraints                                     |
| ---------------- | ----------- | --- | ----------- | ----------------------------------------------- |
| `id`             | uuid        | yes | `uuid4`     | PK                                              |
| `post_id`        | uuid        | yes | —           | FK `community_posts.id RESTRICT`                |
| `author_user_id` | uuid        | yes | —           | FK `users.id RESTRICT`; nullable `SET NULL` under CD-5 (7.12) |
| `body`           | text        | no  | —           | 2–2000 code points; null after tombstoning      |
| `status`         | varchar(9)  | yes | `PUBLISHED` | `CONTENT_STATUSES`                              |
| `hidden_by_report` | boolean   | yes | false       | **Proposed**, as for posts                      |
| `version`        | integer     | yes | 1           |                                                 |
| `created_at`     | timestamptz | yes | now         |                                                 |
| `published_at`   | timestamptz | no  | null        |                                                 |
| `decided_at`     | timestamptz | no  | null        | **Proposed**                                    |
| `tombstoned_at`  | timestamptz | no  | null        | **Proposed**                                    |

Replies have no parent reply column: one level only (CM 4). Index `ix_community_replies_thread` on
`(post_id, status, published_at, id)`; `ix_community_replies_count` on `(post_id) WHERE status = 'PUBLISHED'`.

CM's trusted-publishing rule names posts only. Replies therefore publish immediately (default `PUBLISHED`) and stay
reportable. Whether replies of a member who is still in their first 3 posts are pre-moderated is decision D-06.

#### 4.2.7 Blocks: reuse `user_blocks` (Existing; replaces CM `community_blocks`)

No new table. See C2. The Community reads it both ways (`blocker_id = me OR blocked_id = me`) using the PK and
`ix_user_blocks_blocked`.

#### 4.2.8 `community_media` (CM: "same columns as `review_media` with `post_id`")

Columns are exactly `review_media`'s (`app/models.py ReviewMedia`) with `post_id` FK `community_posts.id ON DELETE
CASCADE` in place of `review_id`, and with `kind` restricted to `'image'` (CM: images only, at most 3 per post).
Checks: `ck_community_media_kind (kind = 'image')`, the same state, ownership and processed-key checks.
Index `ix_community_media_post (post_id, position)`. Bucket: the existing private media bucket, object keys
`community/quarantine/{post_id}/{media_id}` and `community/processed/{post_id}/{media_id}`.

#### 4.2.9 `community_reports` (CM)

| Column             | Type          | Req | Default | Constraints                                                                               |
| ------------------ | ------------- | --- | ------- | ----------------------------------------------------------------------------------------- |
| `id`               | uuid          | yes | `uuid4` | PK                                                                                        |
| `community_id`     | uuid          | yes | —       | **Proposed** denormalised FK for queue filtering by community                              |
| `target_kind`      | varchar(5)    | yes | —       | `POST`, `REPLY`                                                                           |
| `post_id`          | uuid          | no  | null    | FK `community_posts.id RESTRICT`                                                          |
| `reply_id`         | uuid          | no  | null    | FK `community_replies.id RESTRICT`                                                        |
| `reporter_user_id` | uuid          | yes | —       | FK `users.id RESTRICT`                                                                    |
| `reason`           | varchar(40)   | yes | —       | `app/report_reasons.REASONS` (check built from the tuple, as `reports.ck_reports_reason`) |
| `details`          | varchar(1000) | no  | null    |                                                                                           |
| `status`           | varchar(9)    | yes | `OPEN`  | `OPEN`, `ACTIONED`, `DISMISSED`                                                           |
| `resolved_by`      | uuid          | no  | null    | FK `users.id SET NULL`                                                                    |
| `resolved_at`      | timestamptz   | no  | null    |                                                                                           |
| `created_at`       | timestamptz   | yes | now     |                                                                                           |

Checks: `(target_kind = 'POST' AND post_id IS NOT NULL AND reply_id IS NULL) OR (target_kind = 'REPLY' AND reply_id IS
NOT NULL AND post_id IS NULL)` (CM). Indexes: `uq_community_reports_open_post` unique on `(reporter_user_id, post_id)
WHERE status = 'OPEN' AND post_id IS NOT NULL`; the same for `reply_id` (CM: one open report per reporter and target);
`ix_community_reports_queue` on `(community_id, status, created_at)`.

#### 4.2.10 `community_moderation_actions` (CM; append-only)

| Column            | Type         | Req | Notes                                                                                               |
| ----------------- | ------------ | --- | --------------------------------------------------------------------------------------------------- |
| `id`              | uuid         | yes | PK                                                                                                  |
| `community_id`    | uuid         | yes | FK RESTRICT                                                                                         |
| `target_kind`     | varchar(12)  | yes | `POST`, `REPLY`, `MEMBERSHIP`, `JOIN_REQUEST`, `COMMUNITY`                                          |
| `post_id`         | uuid         | no  | FK RESTRICT                                                                                         |
| `reply_id`        | uuid         | no  | FK RESTRICT                                                                                         |
| `member_user_id`  | uuid         | no  | FK `users.id RESTRICT`                                                                              |
| `join_request_id` | uuid         | no  | **Proposed** FK RESTRICT. CM's check says "the FK named by `target_kind` is set"; `JOIN_REQUEST` needs its own FK. |
| `actor_user_id`   | uuid         | yes | FK RESTRICT                                                                                         |
| `actor_authority` | varchar(13)  | yes | `COMMUNITY_ROLE`, `PLATFORM_ROLE`                                                                   |
| `decision`        | varchar(13)  | yes | `PUBLISH`, `REJECT`, `HIDE`, `RESTORE`, `DELETE`, `MUTE`, `UNMUTE`, `REMOVE_MEMBER`, `APPROVE_JOIN`, `REJECT_JOIN`, `ARCHIVE` (CM 5) |
| `previous_state`  | varchar(12)  | yes | status before                                                                                       |
| `new_state`       | varchar(12)  | yes | status after                                                                                        |
| `reason_code`     | varchar(60)  | yes |                                                                                                     |
| `note`            | varchar(500) | no  |                                                                                                     |
| `report_id`       | uuid         | no  | **Proposed**: the report this decision resolved                                                     |
| `task_id`         | uuid         | no  | **Proposed**: the staff task it closed (as `moderation_actions.task_id`)                            |
| `request_id`      | varchar(64)  | no  | **Proposed**: request id for correlation (as `moderation_actions.request_id`)                       |
| `created_at`      | timestamptz  | yes |                                                                                                     |

Check `ck_cma_target`: exactly the FK named by `target_kind` is set and the others are null (`COMMUNITY` sets none of
them). Append-only: the same trigger pattern as `moderation_actions` (`app/models.py` installs it through
`event.listen(... DDL ...)` for test databases and the migration installs it in real ones) plus `REVOKE UPDATE, DELETE,
TRUNCATE` from the application role (CM 4). Indexes: `(community_id, created_at DESC)`, `(post_id)`, `(reply_id)`,
`(member_user_id)`.

Ownership transfers and moderator appointments are **not** in CM's decision list. They are recorded in `audit_events`
only (`community.owner_transferred`, `community.moderators_changed`), which keeps the CM enumeration intact.

#### 4.2.11 `community_promotions` (CM)

| Column        | Type         | Req | Default | Notes                                                                                          |
| ------------- | ------------ | --- | ------- | ---------------------------------------------------------------------------------------------- |
| `id`          | uuid         | yes | `uuid4` | PK                                                                                             |
| `post_id`     | uuid         | yes | —       | FK RESTRICT; post must be a `PUBLISHED` `FIELD_REPORT`                                          |
| `promoted_by` | uuid         | yes | —       | FK `users.id RESTRICT`                                                                         |
| `target`      | varchar(18)  | yes | —       | `ADVISORY_CANDIDATE`, `PRICE_CANDIDATE`; `PRICE_CANDIDATE` only for `report_subject = 'PRICE'` (service) |
| `status`      | varchar(8)   | yes | `OPEN`  | `OPEN`, `ACCEPTED`, `DECLINED`                                                                 |
| `result_ref`  | varchar(120) | no  | null    | id of the advisory or price record staff created; required when `ACCEPTED` (check)            |
| `decided_by`  | uuid         | no  | null    | **Proposed**                                                                                   |
| `note`        | varchar(500) | no  | null    | **Proposed**                                                                                   |
| `created_at`  | timestamptz  | yes | now     |                                                                                                |
| `decided_at`  | timestamptz  | no  | null    |                                                                                                |

Index `uq_community_promotions_open` unique on `(post_id, target) WHERE status = 'OPEN'`.

### 4.3 Normalisation and integrity

- Third normal form, with two deliberate denormalisations: `community_memberships.published_posts` (a counter kept in
  the same transaction as the publish, avoiding a count per post) and `community_reports.community_id` (immutable,
  copied from the target at insert).
- No counters for member count or reply count are stored; they are computed with indexed counts per page (section 8),
  because stored counters need their own locking and reconciliation (the rating aggregates in `app/rating_integrity.py`
  show the cost).
- Freshness is never stored (CM 5).
- FKs are `RESTRICT` on content and audit rows so nothing disappears under an audit row; `CASCADE` only for media rows
  owned by a post, like `review_media`.

### 4.4 Pagination support

| List                      | Order                                    | Cursor                         | Index                                     |
| ------------------------- | ---------------------------------------- | ------------------------------ | ----------------------------------------- |
| Feed                      | `published_at DESC, id DESC`             | `(published_at, id)` (CM 6)    | `ix_community_posts_feed[_kind]`          |
| Replies                   | `published_at ASC, id ASC` (conversation order) | `(published_at, id)`    | `ix_community_replies_thread`             |
| Community list            | open by `name_en, id`; then the caller's private ones | `(sort_key, id)`  | `ix_communities_open_list`, `ix_community_memberships_user` |
| Members                   | role order, then `joined_at, user_id`    | `(role_rank, joined_at, user_id)` | `ix_community_memberships_active`      |
| My posts                  | `created_at DESC, id DESC`               | `(created_at, id)`             | `ix_community_posts_author`               |
| Queues                    | `created_at ASC, id ASC` (oldest first)  | `(created_at, id)`             | queue indexes                             |

Cursors encode a listing tag so a cursor from one list or sort order is refused in another (the
`decode_history_cursor` rule in `app/services.py`), giving `422 INVALID_CURSOR`.

### 4.5 Changes to existing tables (Proposed)

| Table              | Change                                                                                                                                                           | Why                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `moderation_tasks` | Extend `ck_moderation_tasks_type` with `community_content` (pre-moderated post) and `community_report`.                                                         | Staff queue items (C8). `subject_id` holds the post, reply or report id. |
| `appeals`          | Add nullable `community_action_id` FK `community_moderation_actions.id ON DELETE RESTRICT`; extend `ck_appeals_one_target` to `num_nonnulls(moderation_action_id, enforcement_case_id, verification_case_id, community_action_id) = 1`; unique open appeal per action. | CM 5 30-day appeal (C9, CD-3).                         |
| `destination_advisories` | Optional `COMMUNITY_REPORT` value in `source_type` (D-08).                                                                                                 | Provenance of a promoted advisory (C10).                |

### 4.6 Migration strategy

1. One Alembic revision `0028_community.py` (next after `0027_settlement_void_answers.py`) creates every table, index, check, the
   append-only trigger and revokes, enables RLS on each new table, and applies the 4.5 changes. Downgrade drops them in
   reverse order and restores the old checks.
2. Run CI's existing checks: `alembic upgrade head`, `alembic check` (models match), `alembic downgrade base`.
3. Add every table to `Docs/Backend/Schema.md` in the same change.
4. Media (phase 5) and promotions (phase 4) may ship in later revisions (`0028`, ...) if the build is split; the
   tables are independent.
5. No data migration: nothing exists yet. Open `DESTINATION` communities are created by staff through the API, never
   seeded automatically, because CM says an Administrator creates them.

---

## 5. API specification

### 5.1 Common rules for every route

| Rule              | Value                                                                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base              | `/api/v1`                                                                                                                                                                     |
| Feature flag      | `community` off -> `404 NOT_FOUND`                                                                                                                                            |
| Auth              | Member session cookies (`__Host-abhijatri_session`, `__Host-abhijatri_refresh`). No session -> `401 AUTH_REQUIRED`.                                                          |
| Writes            | `X-CSRF-Token` (else `403 CSRF_INVALID`), `Content-Type: application/json`, `Idempotency-Key: <uuid>` (recommended; replayed per `app/idempotency.py`).                       |
| Staff routes      | `/api/v1/admin/community/...`; staff gate cookie, `staff_principal`, TOTP per policy. Non-staff `404`, wrong role `403`.                                                     |
| Language          | `Accept-Language: bn|en` chooses the error `message`.                                                                                                                         |
| Caching           | `Cache-Control: no-store` on every response.                                                                                                                                  |
| Versioned writes  | Body `expected_version`; mismatch `409 EDIT_CONFLICT` with `details: { "current": <n> }`.                                                                                     |
| Validation        | `422 VALIDATION_FAILED` with `field_errors`. Field codes from `app/errors.py _FIELD_CODES` (`REQUIRED`, `TOO_SHORT`, `TOO_LONG`, `INVALID_VALUE`, `UNKNOWN_FIELD`, ...).     |
| Rate limits       | `429 RATE_LIMITED` with `Retry-After`.                                                                                                                                        |
| Private existence | Any private-community resource the caller cannot read -> `404 NOT_FOUND`, never `403` (CM 6).                                                                                 |
| Archived          | Writes to an archived community (except reads and leave) -> `409 INVALID_TRANSITION`.                                                                                         |

Error example (shape from `app/errors.py`):

```json
{
  "error": {
    "code": "COMMUNITY_MUTED",
    "message": "You are muted in this community until 22 Dec 2026.",
    "request_id": "6f1d0a3e-0f0b-4a3e-9b37-1e9d0c8f2a11",
    "field_errors": []
  }
}
```

### 5.2 Shared response objects

These shapes are the contract CF uses. Every field is always present (nullable where marked).

**`CommunitySummary`**

```json
{
  "id": "0b8b2c4e-2b9e-4d0a-9c55-4a1f9b7d3e10",
  "slug": "bandarban",
  "kind": "DESTINATION",
  "destination": { "id": "7c1e...", "name_bn": "বান্দরবান", "name_en": "Bandarban" },
  "name_bn": "বান্দরবান কমিউনিটি",
  "name_en": "Bandarban Community",
  "description_bn": "রাস্তা, আবহাওয়া আর খরচের হালনাগাদ",
  "description_en": "Roads, weather and prices, now",
  "status": "ACTIVE",
  "member_count": 412,
  "my_membership": { "role": "MEMBER", "status": "ACTIVE", "muted_until": null },
  "permissions": ["community.read", "community.post"]
}
```

`destination` is `null` unless set. `my_membership` is `null` when the caller has no `ACTIVE`/`MUTED` row.
`permissions` is the subset of `community.read`, `community.post`, `community.join`, `community.leave`,
`community.moderate`, `community.manage` that `can()` grants **on member routes** (the Tours pattern of returning
`permissions`, `frontend/src/api/tours.ts TourWorkspace.permissions`). `community.join` means "an open community the
Verified caller is not in"; `community.leave` means "a member who is not the owner".

**`CommunityDetail`** = `CommunitySummary` plus:

```json
{
  "version": 3,
  "created_at": "2026-12-20T05:00:00Z",
  "moderators": [{ "user_id": "e2...", "display_name": "Rahim", "role": "OWNER" }],
  "pending_counts": { "queue": 4, "join_requests": 2 }
}
```

`pending_counts` is `null` unless the caller has `community.moderate`. `moderators` lists `OWNER` and `MODERATOR`
members (names only, CM 7).

**`Author`**

```json
{ "user_id": "a3c1...", "display_name": "Nusrat", "verified_member": true, "reviewed_this_place": true, "is_you": false }
```

`user_id` is needed for blocking and inviting (CB-10, CB-04). After account deletion (CD-5) `user_id` is `null` and `display_name` is
"Deleted member" (Bangla text from the catalogue). `reviewed_this_place` is CB-17 and is `false` when the
community has no destination. No other profile data is returned (CM 7).

**`Freshness`** (field reports only; otherwise `null`)

```json
{ "age_days": 2, "stale": false, "stale_after_days": 3 }
```

**`Post`**

```json
{
  "id": "5d2f...",
  "community_id": "0b8b...",
  "kind": "FIELD_REPORT",
  "report_subject": "ROAD",
  "observed_on": "2026-12-18",
  "freshness": { "age_days": 2, "stale": false, "stale_after_days": 3 },
  "title": "Thanchi road open after rain",
  "body": "Took a jeep from Bandarban town at 7am. Two short muddy stretches, passable.",
  "language": "EN",
  "status": "PUBLISHED",
  "author": { "user_id": "a3c1...", "display_name": "Nusrat", "verified_member": true, "reviewed_this_place": true, "is_you": false },
  "accepted_reply_id": null,
  "reply_count": 3,
  "media": [{ "id": "91aa...", "width": 1280, "height": 960, "alt_text": "Muddy stretch near Thanchi" }],
  "created_at": "2026-12-20T03:10:00Z",
  "published_at": "2026-12-20T03:10:00Z",
  "version": 1,
  "actions": ["reply", "report", "block_author"]
}
```

`media` carries metadata only; image bytes are fetched through 5.3.27. `actions` lists what the caller may do with
this post: any of `edit`, `withdraw`, `accept_answer`, `reply`, `report`, `block_author`, `moderate`. For the
author's own `PENDING`/`REJECTED` posts (only in "my posts" and detail), `status`, plus `decision`:

```json
{ "decision": { "decision": "REJECT", "reason_code": "off-topic", "decided_at": "2026-12-20T04:00:00Z", "appeal_until": "2027-01-19T04:00:00Z" } }
```

`decision` is `null` otherwise. `body` is `null` after tombstoning.

**`Reply`**

```json
{
  "id": "c771...",
  "post_id": "5d2f...",
  "body": "Same yesterday, but avoid after 4pm.",
  "status": "PUBLISHED",
  "author": { "user_id": "...", "display_name": "Tanvir", "verified_member": true, "reviewed_this_place": false, "is_you": false },
  "is_accepted": false,
  "created_at": "2026-12-20T03:40:00Z",
  "published_at": "2026-12-20T03:40:00Z",
  "version": 1,
  "actions": ["report", "block_author"]
}
```

**`Invitation`**

```json
{
  "id": "1f0e...",
  "community": { "slug": "p-7KQ2M9XRTA", "name_bn": null, "name_en": "Sylhet trekking friends", "description_bn": null, "description_en": "Weekend treks" },
  "invited_by": "Rahim",
  "status": "PENDING",
  "created_at": "2026-12-20T05:00:00Z",
  "expires_at": "2027-01-03T05:00:00Z"
}
```

Only name and short description are shown (CM 2).

**`JoinRequest`**

```json
{ "id": "77d0...", "user": { "user_id": "...", "display_name": "Mitu" }, "message": "Friend of Rahim", "status": "PENDING", "created_at": "2026-12-20T05:00:00Z" }
```

**`Member`**

```json
{ "user_id": "...", "display_name": "Mitu", "role": "MEMBER", "status": "ACTIVE", "muted_until": null, "joined_at": "2026-12-01T10:00:00Z", "version": 2 }
```

`status`, `muted_until` and `version` are returned only to callers with `community.moderate`; others see `null`.

**`QueueItem`** (community and staff queues)

```json
{
  "target_kind": "POST",
  "id": "5d2f...",
  "community": { "slug": "bandarban", "name_en": "Bandarban Community", "name_bn": "..." },
  "reason": "PRE_MODERATION",
  "reports": [{ "id": "r1...", "reason": "safety_misinformation", "details": "This bridge collapsed in October", "created_at": "..." }],
  "content": { "...": "Post or Reply object, including HIDDEN/PENDING content" },
  "version": 1,
  "task": { "id": "t1...", "claimed_by_me": false, "lease_expires_at": null }
}
```

`reason` is `PRE_MODERATION`, `REPORTED` or `AUTO_HIDDEN`. `task` is present on staff queue items only.

### 5.3 Member routes

Notation: **Auth** M = signed-in Member, V = Verified Member, R = can read the community, MOD = `community.moderate`,
OWN = `community.manage`. Every write takes `Idempotency-Key`. Error lists omit the common `401`, `403 CSRF_INVALID`,
`404` (flag off), `422 VALIDATION_FAILED`, `429` and `500`.

#### 5.3.1 `GET /communities` (CM)

List open communities plus the caller's private ones (CB-01).

| Item      | Value                                                                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth      | M                                                                                                                                             |
| Query     | `kind` (optional: `DESTINATION`, `TOPIC`, `PRIVATE`), `mine` (optional bool: only communities with an `ACTIVE`/`MUTED` membership), `q` (optional, 2–60 chars, case-insensitive match on `name_bn`/`name_en`), `destination_id` (optional uuid), `after`, `limit` (1–50, default 20) |
| Response  | `200 { "items": CommunitySummary[], "next_cursor": string|null }`                                                                             |
| DB        | Open communities `WHERE status = 'ACTIVE' AND kind <> 'PRIVATE'` UNION the caller's private memberships; archived communities appear only with `mine=true`. Member counts and `my_membership` are batched for the page (section 8.2). |
| Sort      | `mine=true`: private first, then by name. Otherwise by `name_en` (fallback `name_bn`), `id`.                                                  |

`q`, `destination_id` and `mine` are **Proposed** filters: CM lists only the route. They are needed for the destination
page link (`destination_id`) and "My communities" (`mine`) in CF; `q` is optional and may be dropped (D-12).

#### 5.3.2 `GET /communities/{slug}` (CM)

| Item     | Value                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------- |
| Auth     | M and R                                                                                               |
| Path     | `slug`                                                                                                |
| Response | `200 CommunityDetail`                                                                                 |
| Errors   | `404 NOT_FOUND` (unknown, or private and caller not an `ACTIVE`/`MUTED` member)                     |

#### 5.3.3 `POST /communities` (CM): create a private community

| Item       | Value                                                                                                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth       | V, not restricted                                                                                                                                                                                     |
| Body       | `{ "name_bn": string|null, "name_en": string|null, "description_bn": string|null, "description_en": string|null, "destination_id": uuid|null }`                                                    |
| Validation | at least one name (`field_errors: [{field:"name_en", code:"REQUIRED"}]` when both missing); names 3–80, descriptions ≤300 after NFC and trim; `destination_id` must be a `PUBLISHED` destination (`INVALID_VALUE`). |
| Logic      | Count the caller's `OWNER` memberships in `ACTIVE` private communities; at the limit -> `409 PRIVATE_COMMUNITY_LIMIT`. Rate limit 1/day. Insert community (`kind = 'PRIVATE'`, random slug, no share token yet) and an `OWNER`/`ACTIVE` membership. Audit `community.created`. |
| Response   | `201 CommunityDetail`                                                                                                                                                                                 |
| Errors     | `403 VERIFICATION_REQUIRED`, `403 ACCOUNT_RESTRICTED`, `409 PRIVATE_COMMUNITY_LIMIT`, `429 RATE_LIMITED`                                                                                              |

```json
POST /api/v1/communities
{ "name_bn": null, "name_en": "Sylhet trekking friends", "description_bn": null, "description_en": "Weekend treks", "destination_id": null }
```

#### 5.3.4 `POST /communities/{slug}/membership` (CM): join an open community

| Item     | Value                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth     | V (restriction does not block joining; it blocks posting)                                                                                                                                  |
| Body     | `{}`                                                                                                                                                                                        |
| Logic    | Community must be open and `ACTIVE` (private -> `404`, since this route never admits to a private one). Existing `ACTIVE`/`MUTED` row -> `409 ALREADY_MEMBER`. `REMOVED` row -> `403 FORBIDDEN` (D-05). `LEFT` row or none -> upsert `MEMBER`/`ACTIVE`, `joined_at = now`. Audit `community.joined`. |
| Response | `200 CommunityDetail`                                                                                                                                                                       |
| Errors   | `403 VERIFICATION_REQUIRED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 ALREADY_MEMBER`, `409 INVALID_TRANSITION` (archived)                                                                   |

#### 5.3.5 `POST /communities/{slug}/membership/leave` (CM)

| Item     | Value                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Auth     | M and an `ACTIVE`/`MUTED` membership (Verified status not needed to leave)                                                                            |
| Body     | `{}`                                                                                                                                                   |
| Logic    | Owner cannot leave: `409 OWNER_MUST_TRANSFER` (existing code; message names a co-organizer today and is made generic, 9.2). Otherwise status `LEFT`, role `MEMBER`, `left_at = now`. Audit `community.left`. |
| Response | `200 { "left": true }`                                                                                                                                 |

#### 5.3.6 `GET /communities/{slug}/posts` (CM): feed

| Item      | Value                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth      | M and R                                                                                                                                                       |
| Query     | `kind` (optional `QUESTION`/`TIP`/`FIELD_REPORT`), `after` (cursor), `limit` 1–50 default 20                                                                 |
| Response  | `200 { "items": Post[], "next_cursor": string|null }`                                                                                                         |
| Logic     | Only `status = 'PUBLISHED'` (CM 9: hidden, rejected, withdrawn and deleted never appear). Excludes posts whose author is blocked by or blocks the caller (CM 7). Moderators see the same feed here; hidden content is in the queue, not the feed. |
| DB        | Keyset query on `ix_community_posts_feed[_kind]` with `NOT EXISTS (user_blocks ...)`, `LIMIT limit+1`; batched authors, markers, reply counts, media (8.2). |

```http
GET /api/v1/communities/bandarban/posts?kind=FIELD_REPORT&limit=20
```

#### 5.3.7 `GET /communities/{slug}/my-posts` (Proposed)

The author's own posts in this community in every status, newest first, with `decision` filled. **Why:** CM lets an
author edit while `PENDING` and appeal a rejection, but the feed only shows `PUBLISHED`, so without this route an author
cannot find a pending or rejected post. Auth M and R. Query `after`, `limit`. Response `{ items: Post[], next_cursor }`.

#### 5.3.8 `GET /community-posts/{id}` (Proposed)

One post. **Why:** CF needs a post page that can be opened from a link or a notification; CM's replies route alone
cannot show the post body.

| Item     | Value                                                                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth     | M and R on the post's community                                                                                                                                             |
| Response | `200 Post`                                                                                                                                                                  |
| Logic    | `PUBLISHED` posts to readers; the author also sees own `PENDING`/`REJECTED`/`HIDDEN`/`WITHDRAWN` posts (with `decision`); anyone else gets `404`. Blocked either way -> `404`. |

#### 5.3.9 `POST /communities/{slug}/posts` (CM): create a post

| Item       | Value |
| ---------- | ----- |
| Auth       | V, R, `community.post` |
| Body       | `{ "kind": "QUESTION"|"TIP"|"FIELD_REPORT", "title": string, "body": string, "language": "BN"|"EN"|"MIXED", "report_subject": string|null, "observed_on": "YYYY-MM-DD"|null, "with_images": boolean, "client_id": uuid }` (`with_images` optional, default `false`, CD-1) |
| Validation | Title 5–120, body 20–4000 code points after NFC and trim (`TOO_SHORT`/`TOO_LONG`); `report_subject` and `observed_on` required for `FIELD_REPORT` and must be null otherwise (`REQUIRED`/`INVALID_VALUE`); `observed_on` not after today and not before today − 30 days on the Asia/Dhaka calendar, else `422 FIELD_REPORT_DATE_INVALID` with field `observed_on`. |
| Logic      | See 7.3. Rate limit 10/day. Status `PENDING` if `published_posts < 3`, `report_subject IN ('SAFETY','CLOSURE')` or `with_images` (CD-1), else `PUBLISHED` (CM 5). Pending posts create a staff task `community_content`. `client_id` (Proposed, as in ledgers) is unique per author and makes a lost-response retry safe even without `Idempotency-Key`. |
| Response   | `201 Post` (`status` tells the client whether it is live or waiting) |
| Photos (CD-1) | Body field `with_images: boolean` (default `false`). `true` forces `PENDING` so images are attached and approved with the text before the post shows (decided 20 Dec 2026, CD-1). |
| Errors     | `403 VERIFICATION_REQUIRED`, `403 COMMUNITY_MEMBERSHIP_REQUIRED` (open community, not a member), `403 COMMUNITY_MUTED`, `403 ACCOUNT_RESTRICTED`, `409 INVALID_TRANSITION` (archived), `409 DUPLICATE_CLIENT_ID` (existing code, same `client_id` with a different body), `422 FIELD_REPORT_DATE_INVALID` |

```json
POST /api/v1/communities/bandarban/posts
{
  "kind": "FIELD_REPORT",
  "title": "Thanchi road open after rain",
  "body": "Took a jeep from Bandarban town at 7am. Two short muddy stretches, passable.",
  "language": "EN",
  "report_subject": "ROAD",
  "observed_on": "2026-12-18",
  "with_images": false,
  "client_id": "3e0c7a2b-4b7f-4f61-8a55-2f1f0b6f6d01"
}
```

#### 5.3.10 `PATCH /community-posts/{id}/pending` (CM): edit a pending post

| Item       | Value                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Auth       | V, author, `community.post`                                                                                                             |
| Body       | `{ "expected_version": int, "title"?: string, "body"?: string, "language"?: string, "report_subject"?: string|null, "observed_on"?: date|null }` (`kind` cannot change) |
| Logic      | Lock post; not author -> `404`; `status <> 'PENDING'` -> `409 INVALID_TRANSITION`; version check; same validation as create (date window counted from today); `version += 1`. The staff task stays open. |
| Response   | `200 Post`                                                                                                                              |
| Errors     | `409 EDIT_CONFLICT`, `409 INVALID_TRANSITION`, `422 FIELD_REPORT_DATE_INVALID`                                                         |

#### 5.3.11 `POST /community-posts/{id}/withdraw` (CM)

| Item     | Value                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Auth     | M, author (Verified status not required: a member must always be able to remove their own content)                                                     |
| Body     | `{ "expected_version": int }`                                                                                                                          |
| Logic    | Allowed from `PENDING` and `PUBLISHED` (CM 5: "PUBLISHED -> WITHDRAWN (author)"; withdrawing a pending post is the review rule, Review.md 5.2). `HIDDEN`/`REJECTED` -> `409 INVALID_TRANSITION`. Cancels open staff tasks for the post (`tasks.cancel_open_tasks`). Audit `community.post_withdrawn`. |
| Response | `200 Post`                                                                                                                                             |

#### 5.3.12 `PUT /community-posts/{id}/accepted-reply` (CM)

| Item     | Value                                                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth     | M, author of the post, R                                                                                                                                               |
| Body     | `{ "reply_id": uuid|null, "expected_version": int }` (`null` clears the accepted answer)                                                                               |
| Logic    | Post must be `PUBLISHED` `QUESTION` (else `409 INVALID_TRANSITION`); reply must belong to the post and be `PUBLISHED` (else `422 VALIDATION_FAILED` on `reply_id`). Accepting one's own reply is allowed (CM does not forbid it; D-12). `version += 1`. |
| Response | `200 Post`                                                                                                                                                             |

If the accepted reply is later hidden, withdrawn or deleted, the post keeps `accepted_reply_id` but responses show it
as not accepted until restored (the FK keeps history; the builder checks the reply status).

#### 5.3.13 `GET /community-posts/{id}/replies` (CM)

| Item      | Value                                                                                                     |
| --------- | --------------------------------------------------------------------------------------------------------- |
| Auth      | M, R, post visible to caller (5.3.8 rules)                                                                |
| Query     | `after`, `limit` 1–50 default 50 (Proposed: CM gives no limit)                                            |
| Response  | `200 { "items": Reply[], "next_cursor": string|null }`, oldest first                                      |
| Logic     | `PUBLISHED` replies only; replies from users blocked either way are excluded; the caller's own pending reply (if D-06 adds pre-moderation) is included with its status. |

#### 5.3.14 `POST /community-posts/{id}/replies` (CM)

| Item       | Value |
| ---------- | ----- |
| Auth       | V, `community.post` in the post's community |
| Body       | `{ "body": string, "client_id": uuid }` |
| Validation | body 2–2000 code points |
| Logic      | Post must be `PUBLISHED`; if the post author blocked the caller (or the caller blocked the author) -> `403 BLOCKED_BY_AUTHOR` (CM 6, CM 7; a block is private, so the message says only "You can't reply to this post"). Rate limit 60/day. Insert `PUBLISHED` reply (D-06). |
| Response   | `201 Reply` |
| Errors     | `403 VERIFICATION_REQUIRED`, `403 COMMUNITY_MEMBERSHIP_REQUIRED`, `403 COMMUNITY_MUTED`, `403 ACCOUNT_RESTRICTED`, `403 BLOCKED_BY_AUTHOR`, `409 INVALID_TRANSITION` |

Replies have no edit route in CM (edits only while `PENDING`, and replies publish immediately). An author removes a
reply by reporting it to moderators or, if D-06 adds it, through a withdraw route. This is recorded as decision D-06.

#### 5.3.15 `POST /community-posts/{id}/media-intents` (CM)

| Item       | Value |
| ---------- | ----- |
| Auth       | V, author, post `PENDING` (CD-1) |
| Body       | `{ "content_type": "image/jpeg"|"image/png"|"image/webp", "size_bytes": int, "alt_text": string(1–250), "caption": string|null(≤300), "ownership_declared": true }` (same shape as `MediaIntentRequest`, `app/schemas.py`, images only) |
| Logic      | At most 3 live media per post (`422 VALIDATION_FAILED`, field `content_type`, code `TOO_MANY`); size ≤ `IMAGE_MAX_BYTES` (`app/media.py`). Insert `awaiting_upload` row, return signed upload URL. |
| Response   | `201 { "media_id": uuid, "kind": "image", "upload_url": string, "max_bytes": int }` |

Companion routes, **Proposed** because CM names only the intent but the existing pipeline needs them
(`app/member_routes.py` has the same three for reviews):

| Route                                                          | Purpose                                                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `POST /community-posts/{id}/media/{media_id}/complete`         | Server checks and re-encodes the upload (`process_image`), state `pending`; `200 MediaStatus` |
| `POST /community-posts/{id}/media/{media_id}/remove`           | Author removes a media item while the post is `PENDING`; `204`                              |
| `GET /community-posts/{id}/media/{media_id}`                   | `200 { "url": <signed URL, 10 min>, "expires_at": ... }` for an `approved` image of a post the caller can read; `404` otherwise (CM 9: private media is 404 to non-members) |

Image bytes are never proxied through the API and never put in the feed response, so low-data mode loads nothing until
the reader taps (CM 1.1 rule 4).

#### 5.3.16 `POST /community-reports` (CM)

| Item       | Value |
| ---------- | ----- |
| Auth       | M who can read the target (Verified status not required: CM 3 lets every Member report) |
| Body       | `{ "target_kind": "POST"|"REPLY", "target_id": uuid, "reason": one of app/report_reasons.REASONS, "details": string|null(≤1000) }` |
| Logic      | Target must be visible to the caller (else `404`); duplicate open report -> `409 DUPLICATE_OPEN_REPORT`; rate limit 20/day. Insert report, ensure a staff task `community_report` (priority 2 for `report_reasons.HIGH_PRIORITY`), and if `reason IN ('privacy','harassment','safety_misinformation')` and the target is `PUBLISHED`, move it to `HIDDEN` with `hidden_by_report = true` (7.7). Audit `community.report_created`. |
| Response   | `201 { "id": uuid, "status": "OPEN" }` |
| Errors     | `404 NOT_FOUND`, `409 DUPLICATE_OPEN_REPORT` |

#### 5.3.17 `POST /community-blocks` (CM, on `user_blocks`)

| Item     | Value                                                                                                                |
| -------- | -------------------------------------------------------------------------------------------------------------------- |
| Auth     | V (CM 3)                                                                                                             |
| Body     | `{ "user_id": uuid }`                                                                                                |
| Logic    | Self or unknown user -> `404`; idempotent insert into `user_blocks`; audit `block.created` (existing action name). Nothing is sent to the blocked user. |
| Response | `200 { "blocked": true }`                                                                                            |

#### 5.3.18 `POST /community-blocks/{user_id}/remove` (CM)

Auth V. Body `{}`. Idempotent delete; audit `block.removed`. Response `200 { "blocked": false }`.

#### 5.3.19 `GET /community-blocks` (Proposed)

The caller's block list `{ "items": [{ "user_id", "display_name", "created_at" }] }`, so a member can undo a block (CF
settings screen). Auth M. Same data as the existing Tours `GET /me/blocks`, without the Tours gate.

#### 5.3.20 `GET /community-invitations` (CM)

Auth M. Query `status` (default `PENDING`), `after`, `limit`. Response `{ items: Invitation[], next_cursor }`. Expired
invitations are reported as `EXPIRED` even before the job runs (lazy check `expires_at <= now`).

#### 5.3.21 `POST /community-invitations/{id}/accept` (CM)

| Item     | Value                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth     | V, invitee                                                                                                                                                                                |
| Body     | `{}`                                                                                                                                                                                      |
| Logic    | Lock community then invitation; not invitee -> `404`; not `PENDING` or expired -> `409 INVITATION_NOT_PENDING`; community archived -> `409 INVALID_TRANSITION`; active members ≥ 200 -> `409 COMMUNITY_FULL`; upsert membership `MEMBER`/`ACTIVE` (a `REMOVED` row is re-activated: the invitation is the approval). Invitation `ACCEPTED`. Audit `community.invitation_accepted`. |
| Response | `200 CommunityDetail`                                                                                                                                                                     |

#### 5.3.22 `POST /community-invitations/{id}/decline` (CM)

Auth M, invitee. `PENDING` -> `DECLINED`, else `409 INVITATION_NOT_PENDING`. Response `200 Invitation`.

#### 5.3.23 `POST /communities/{slug}/join-requests` (CM)

| Item       | Value |
| ---------- | ----- |
| Auth       | V |
| Body       | `{ "share_token": string(20–64), "message": string|null(≤500) }` (token in the body, never the query string, CM 6) |
| Logic      | Community must be `PRIVATE`, `ACTIVE`, with a share token whose digest matches in constant time (`hmac.compare_digest`); any mismatch, unknown slug, archived community -> `404 NOT_FOUND` (no oracle). Already a member -> `409 ALREADY_MEMBER`. Pending request exists -> return it (`200`, idempotent). Blocked by the owner -> still accepted (a block is private) but D-09 asks whether to auto-reject. Insert `PENDING`. Failed token attempts count toward a per-account limit (10/hour, Proposed, copying `tour_code_failures_per_hour`). Audit `community.join_requested`. |
| Response   | `201 { "id": uuid, "status": "PENDING" }` |

The request never admits (CM 6, AC 3). The holder of the working link learns what it opens from 5.3.25a (#210, which
replaces D-11). The list of own requests (5.3.25) still names no community before approval.

#### 5.3.25a `POST /communities/{slug}/share-link/preview` (#210)

| Item       | Value |
| ---------- | ----- |
| Auth       | V |
| Body       | `{ "share_token": string(20–64) }`. A POST that changes nothing, so the token stays out of URLs and logs (CM 6) |
| Logic      | The same check as 5.3.23: a wrong or replaced token, unknown slug, open or archived community -> `404 NOT_FOUND`. Both routes share the count of wrong guesses (10/hour per account -> `429`). |
| Response   | `200 { name_bn, name_en, description_bn, description_en, destination: {name_bn, name_en} \| null, member_count, owner: {display_name, verified_member}, my_status: "MEMBER" \| "PENDING" \| null }`. No ids, posts or other names |

#### 5.3.24 `POST /community-join-requests/{id}/withdraw` (CM)

Auth M, requester. `PENDING` -> `WITHDRAWN`, else `409 INVALID_TRANSITION`. Response `200 { "id", "status": "WITHDRAWN" }`.

#### 5.3.25 `GET /community-join-requests/mine` (Proposed)

The caller's own requests `{ items: [{ id, status, created_at, community: {slug, name_bn, name_en} | null }] }`.
`community` is `null` until `APPROVED` (no leak). **Why:** the requester needs to see and withdraw a pending request.

#### 5.3.26 `GET /communities/{slug}/members` (Proposed)

CM 7: "A private community's member list is visible to its members and moderators only." No route exists in CM; the
list is needed for moderator appointment, ownership transfer, mute and remove.

| Item     | Value                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth     | M; private: active member; open: **MOD only** (D-12: CM does not say whether open-community member lists are visible to all members)       |
| Query    | `status` (`ACTIVE`, `MUTED`; MOD only), `after`, `limit` 1–50 default 50                                                                   |
| Response | `{ items: Member[], next_cursor }`                                                                                                          |

#### 5.3.27 Signed media read

See 5.3.15 (`GET /community-posts/{id}/media/{media_id}`).

### 5.4 Community moderation routes (member session, community role; CM 6)

All need MOD on the community unless marked OWN. A non-member of a private community gets `404`; a member without the
role gets `403 FORBIDDEN`.

#### 5.4.1 `GET /communities/{slug}/moderation/queue` (CM)

| Item     | Value |
| -------- | ----- |
| Query    | `reason` (`PRE_MODERATION`, `REPORTED`, `AUTO_HIDDEN`), `after`, `limit` 1–50 default 20 |
| Response | `200 { "items": QueueItem[], "next_cursor": string|null, "reason_codes": { "publish": [...], "reject": [...], "hide": [...], "restore": [...], "delete": [...], "mute": [...], "remove_member": [...], "reject_join": [...] } }` |
| Logic    | `PENDING` posts (and replies if D-06), `HIDDEN` items with `hidden_by_report`, and published items with open reports, in this community. Blocks do not hide anything here (CM 7). The queue shows content but **not** the reporter's identity to community moderators (reports carry `reason`, `details`, `created_at` only; the reporter is visible to staff), to protect reporters inside small private groups. |

`reason_codes` comes from `app/reasons.py GROUPS` (existing publish/reject/hide groups) plus new community groups in the
same file. Returning them here avoids a member-accessible copy of `/admin/reason-codes`.

#### 5.4.2 `POST /communities/{slug}/moderation/{target_kind}/{id}/decisions` (CM)

| Item       | Value |
| ---------- | ----- |
| Path       | `target_kind`: `POST`, `REPLY`, `MEMBERSHIP` (`id` is the member's `user_id`); `id` |
| Body       | `{ "decision": string, "reason_code": string, "note": string|null(≤500), "expected_version": int, "muted_until": timestamp|null, "report_id": uuid|null }` |
| Decisions  | content: `PUBLISH`, `REJECT`, `HIDE`, `RESTORE`, `DELETE`; membership: `MUTE` (needs `muted_until` in the future, ≤ 90 days, Proposed cap D-12), `UNMUTE`, `REMOVE_MEMBER` |
| Logic      | Transition table 7.5; self-moderation refused (`403 SELF_MODERATION_FORBIDDEN`, existing code) for own content and own membership; a community moderator cannot mute or remove the owner or another moderator (only the owner can, and staff). `reason_code` must be in the group (strict, as `app/reasons.py` strict groups). Writes state + `community_moderation_actions` + audit in one transaction (CM 5, AC 10); closes the matching staff task; resolves `report_id` (and every other open report on the target for `REJECT`/`HIDE`/`DELETE` as `ACTIONED`; for `PUBLISH`/`RESTORE` as `DISMISSED`). |
| Response   | `200 QueueItem` (updated content) |
| Errors     | `403 FORBIDDEN`, `403 SELF_MODERATION_FORBIDDEN`, `409 EDIT_CONFLICT`, `409 INVALID_TRANSITION` |

```json
POST /api/v1/communities/bandarban/moderation/POST/5d2f.../decisions
{ "decision": "REJECT", "reason_code": "off-topic", "note": null, "expected_version": 1, "muted_until": null, "report_id": null }
```

#### 5.4.3 `POST /communities/{slug}/invitations` (CM)

| Item     | Value |
| -------- | ----- |
| Body     | `{ "invitee_user_id": uuid }` |
| Logic    | Private communities only (open -> `409 INVALID_TRANSITION`). Invitee must exist and be a Verified Member (`409 INVITATION_NOT_ALLOWED`, existing code, generic message "This person can't be invited"); already member -> `409 ALREADY_MEMBER`; blocked either way -> `409 INVITATION_NOT_ALLOWED` (CM 7: neither can invite the other; same code so the block is not revealed); pending invitation exists -> return it; members ≥ 200 -> `409 COMMUNITY_FULL`; rate limit 30/day per community. Insert `PENDING` with `expires_at = now + 14 days`. Outbox `community.invitation_received` (CD-4). Audit `community.invitation_sent`. |
| Response | `201 Invitation` (inviter view: adds `invitee: { user_id, display_name }`) |

How an inviter finds the invitee's `user_id` was decided as CD-2 (CF uses the author menu and member lists of shared communities).

#### 5.4.4 `POST /community-invitations/{id}/revoke` (CM)

MOD of the invitation's community. `PENDING` -> `REVOKED`, else `409 INVITATION_NOT_PENDING`. Response `200`.

#### 5.4.5 `GET /communities/{slug}/invitations` (Proposed)

Pending invitations of the community for moderators (needed to revoke). `{ items: [Invitation + invitee], next_cursor }`.

#### 5.4.6 `GET /communities/{slug}/join-requests` (CM)

Query `status` (default `PENDING`), `after`, `limit`. Response `{ items: JoinRequest[], next_cursor }`.

#### 5.4.7 `POST /community-join-requests/{id}/decisions` (CM)

| Item     | Value |
| -------- | ----- |
| Body     | `{ "decision": "APPROVE_JOIN"|"REJECT_JOIN", "reason_code": string, "note": string|null }` |
| Logic    | Lock community -> request. Not `PENDING` -> `409 INVALID_TRANSITION`. Approve: requester must still be a Verified Member (else `409 INVITATION_NOT_ALLOWED`), members < 200 (else `409 COMMUNITY_FULL`); upsert membership `ACTIVE`. Action row `target_kind = 'JOIN_REQUEST'`, audit. Outbox `community.join_request_decided` (CD-4). |
| Response | `200 JoinRequest` |

#### 5.4.8 `PUT /communities/{slug}/moderators` (CM, OWN)

| Item     | Value |
| -------- | ----- |
| Body     | `{ "moderator_user_ids": uuid[] (0–20, Proposed cap), "expected_version": int }` (community version) |
| Logic    | Private only (open communities use the staff route). Every id must be an `ACTIVE` member and not the owner (`422` on `moderator_user_ids`). Sets `role = 'MODERATOR'` for listed members and `MEMBER` for unlisted moderators. `communities.version += 1`. Audit `community.moderators_changed` with added and removed ids. |
| Response | `200 CommunityDetail` |

#### 5.4.9 `POST /communities/{slug}/owner-transfer` (CM, OWN)

Body `{ "new_owner_user_id": uuid, "expected_version": int }`. New owner must be an `ACTIVE` member and a Verified
Member (`409 INVITATION_NOT_ALLOWED` otherwise; D-12 asks whether Verified status is required, CM 3 lets an owner who
lost it keep the role). Old owner becomes `MODERATOR`. Both membership rows and the community are locked in order;
`uq_community_one_owner` guarantees one owner. Audit `community.owner_transferred`. `200 CommunityDetail`.

#### 5.4.10 `POST /communities/{slug}/archive` (CM, OWN)

Body `{ "expected_version": int, "reason_code": string }`. `ACTIVE` -> `ARCHIVED`, `archived_at = now`; pending
invitations `REVOKED`, pending join requests `REJECTED`, share token cleared. Action row `ARCHIVE` /
`target_kind = 'COMMUNITY'`. Archived communities stay readable by members (CM does not say they vanish; D-12) and
accept no writes. `200 CommunityDetail`.

#### 5.4.11 `POST /communities/{slug}/share-link` (CM, OWN)

Body `{}`. Generates 32 random bytes, URL-safe base64 (`secrets.token_urlsafe(32)`), stores only the keyed digest,
returns `201 { "share_token": "<token>", "rotated_at": "..." }` **once**. The old token stops working immediately.
The token is not retrievable later; the owner rotates to get a new one. Audit `community.share_link_rotated`
(no token in metadata).

### 5.5 Staff routes (staff session; mapped from CM `/staff/*` to `/api/v1/admin/community/*`, conflict C1)

| CM route                                         | Implemented as                                                          | Role                                      |
| ------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------- |
| `GET /staff/community/queue`                     | `GET /admin/community/queue`                                            | moderator, superadmin                     |
| `POST /staff/community/{target_kind}/{id}/decisions` | `POST /admin/community/{target_kind}/{id}/decisions`                | moderator, superadmin                     |
| `POST /staff/community/posts/{id}/promotions`    | `POST /admin/community/posts/{id}/promotions`                           | moderator, superadmin                     |
| `POST /staff/community/promotions/{id}/decisions`| `POST /admin/community/promotions/{id}/decisions`                       | moderator, superadmin                     |
| `POST /staff/communities`                        | `POST /admin/community/communities`                                     | superadmin + `require_recent_auth`        |
| `PUT /staff/communities/{id}/moderators`         | `PUT /admin/community/communities/{id}/moderators`                      | superadmin + `require_recent_auth`        |
| `POST /staff/communities/{id}/archive`           | `POST /admin/community/communities/{id}/archive`                        | superadmin + `require_recent_auth`        |
| (Proposed) list communities                      | `GET /admin/community/communities?kind=&status=&q=&after=&limit=`       | moderator, superadmin                     |
| (Proposed) list promotions                       | `GET /admin/community/promotions?status=&after=&limit=`                 | moderator, superadmin                     |
| (Proposed) owner transfer by staff (CM 3: "staff can transfer ownership") | `POST /admin/community/communities/{id}/owner-transfer` | superadmin + `require_recent_auth`        |

Staff queue and decisions:

- `GET /admin/community/queue` lists open `moderation_tasks` of type `community_content` and `community_report`,
  joined to their targets, oldest and highest priority first, with lease state. Staff claim and release through the
  existing task routes (`app/admin/routes.py` claim/heartbeat/release); a decision requires the lease token like other
  staff decisions (`tasks.require_lease`).
- `POST /admin/community/{target_kind}/{id}/decisions` takes the community decision body plus `"lease_token": uuid`.
  `target_kind` additionally allows `COMMUNITY` (`ARCHIVE`). Action rows get `actor_authority = 'PLATFORM_ROLE'`.
- Staff see reporter identities and content hidden from members, and can act in every community (CM 3).

Create an open community:

```json
POST /api/v1/admin/community/communities
{ "kind": "DESTINATION", "slug": "bandarban", "destination_id": "7c1e...", "name_bn": "বান্দরবান কমিউনিটি", "name_en": "Bandarban Community", "description_bn": "...", "description_en": "..." }
```

Errors: a second `DESTINATION` for the same destination or a used slug ->
`409 EDIT_CONFLICT` with `field_errors` on `destination_id` / `slug` (unique violation mapped by the service).
`TOPIC` requires `destination_id = null`. Response `201 CommunityDetail`.

Promotions:

```json
POST /api/v1/admin/community/posts/5d2f.../promotions
{ "target": "PRICE_CANDIDATE", "note": "Matches two operator quotes" }
-> 201 { "id": "p1...", "post_id": "5d2f...", "target": "PRICE_CANDIDATE", "status": "OPEN", "result_ref": null, "created_at": "..." }

POST /api/v1/admin/community/promotions/p1.../decisions
{ "decision": "ACCEPTED", "result_ref": "planner_price_records:4b1e...", "note": null }
```

`ACCEPTED` requires `result_ref` naming a record that exists (the service checks the table and id); creating that
record is done beforehand through the existing staff maintenance routes (`/admin/planner/...` records with
`source_type = 'community_report'`, advisory maintenance in `app/planner/admin_routes.py`), never by this route (CM
1.1, AC 8).

### 5.6 Error codes

| Code                              | HTTP | Status in catalogue | Used for                                                         |
| --------------------------------- | ---- | ------------------- | ---------------------------------------------------------------- |
| `AUTH_REQUIRED`                   | 401  | Existing            | no session                                                       |
| `VERIFICATION_REQUIRED`           | 403  | Existing (C4)       | write without Verified Member status                             |
| `ACCOUNT_RESTRICTED`              | 403  | Existing            | active `posting_restriction` / `suspension`                     |
| `FORBIDDEN`                       | 403  | Existing            | missing community role; removed member re-joining                |
| `SELF_MODERATION_FORBIDDEN`       | 403  | Existing (message generalised, 9.2) | moderating own content or membership              |
| `COMMUNITY_MEMBERSHIP_REQUIRED`   | 403  | **New** (CM)        | posting or replying in an open community without joining         |
| `COMMUNITY_MUTED`                 | 403  | **New** (CM)        | posting while muted                                              |
| `BLOCKED_BY_AUTHOR`               | 403  | **New** (CM)        | replying across a block                                          |
| `NOT_FOUND`                       | 404  | Existing            | unknown or unreadable, private communities, flag off             |
| `ALREADY_MEMBER`                  | 409  | Existing (C5)       | join or invite a member                                          |
| `COMMUNITY_FULL`                  | 409  | **New** (CM)        | 200 active members                                               |
| `PRIVATE_COMMUNITY_LIMIT`         | 409  | **New** (CM)        | 3 private communities owned                                      |
| `INVITATION_NOT_PENDING`          | 409  | **New** (CM)        | accept/decline/revoke a non-pending or expired invitation        |
| `INVITATION_NOT_ALLOWED`          | 409  | Existing (message generalised) | invitee not verified or block                         |
| `DUPLICATE_OPEN_REPORT`           | 409  | Existing (C5)       | second open report                                               |
| `DUPLICATE_CLIENT_ID`             | 409  | Existing            | same `client_id`, different body                                 |
| `OWNER_MUST_TRANSFER`             | 409  | Existing (message generalised) | owner tries to leave                                   |
| `EDIT_CONFLICT`                   | 409  | Existing (C6)       | stale `expected_version`                                         |
| `INVALID_TRANSITION`              | 409  | Existing            | state does not allow the action; archived community              |
| `LEASE_LOST`                      | 409  | Existing            | staff decision without a valid lease                             |
| `FIELD_REPORT_DATE_INVALID`       | 422  | **New** (CM)        | `observed_on` in the future or > 30 days old                    |
| `VALIDATION_FAILED`, `INVALID_CURSOR` | 422 | Existing         | body or cursor                                                   |
| `RATE_LIMITED`                    | 429  | Existing            | limits                                                           |
| `IDEMPOTENCY_KEY_REUSED`, `IDEMPOTENCY_REQUEST_IN_PROGRESS` | 409 | Existing | idempotency                                           |

### 5.7 Sequence diagrams

**Create a post (trusted publishing)**

```mermaid
sequenceDiagram
    participant C as Member app
    participant R as community/routes.py
    participant P as policy.py
    participant L as limits (abuse.enforce)
    participant S as posts.py
    participant DB as Postgres
    C->>R: POST /communities/{slug}/posts (CSRF, Idempotency-Key)
    R->>P: load_readable(slug), require("community.post")
    P->>DB: community, membership, is_verified_member, sanctions
    P-->>R: Access or 404/403
    R->>L: posts_per_day(account), posts_per_day(network)
    L->>DB: upsert rate_limit_buckets (own commit)
    R->>S: create_post(access, body) inside idempotency claim
    S->>DB: SELECT membership FOR UPDATE
    alt fewer than 3 published posts, or SAFETY or CLOSURE report
        S->>DB: INSERT post PENDING
        S->>DB: INSERT moderation_tasks community_content
    else trusted
        S->>DB: INSERT post PUBLISHED, published_posts += 1
    end
    S->>DB: INSERT audit_events community.post_created
    R->>DB: store idempotent response, COMMIT
    R-->>C: 201 Post (status PENDING or PUBLISHED)
```

**Share-link join request and approval**

```mermaid
sequenceDiagram
    participant O as Owner app
    participant A as API
    participant DB as Postgres
    participant V as Requester app
    O->>A: POST /communities/{slug}/share-link
    A->>DB: store digest(token), rotated_at
    A-->>O: 201 { share_token } (shown once)
    O-->>V: shares the join link (outside the platform)
    V->>A: POST /communities/{slug}/join-requests { share_token, message }
    A->>DB: compare digest (constant time)
    alt mismatch or not private or archived
        A-->>V: 404 NOT_FOUND
    else match
        A->>DB: INSERT join_request PENDING
        A-->>V: 201 { id, status: PENDING }
    end
    O->>A: POST /community-join-requests/{id}/decisions APPROVE_JOIN
    A->>DB: lock community and request, count members, upsert membership ACTIVE
    A->>DB: INSERT community_moderation_actions APPROVE_JOIN + audit
    A-->>O: 200 JoinRequest APPROVED
```

**Report with auto-hide and moderator decision**

```mermaid
sequenceDiagram
    participant M as Member
    participant A as API
    participant DB as Postgres
    participant Mod as Community moderator or staff
    M->>A: POST /community-reports { POST, id, reason: privacy }
    A->>DB: INSERT community_reports OPEN
    A->>DB: ensure moderation_tasks community_report (priority 2)
    A->>DB: post PUBLISHED -> HIDDEN, hidden_by_report = true, action HIDE (system), audit
    A-->>M: 201
    Mod->>A: GET .../moderation/queue (AUTO_HIDDEN)
    Mod->>A: POST .../decisions { RESTORE or DELETE, expected_version }
    A->>DB: lock post, transition, action row, audit, resolve reports, close task
    A-->>Mod: 200
```

---

## 6. Authentication, authorization and security

### 6.1 Authentication integration

Reuse `MemberPrincipal`, `require_csrf` and `staff_principal` unchanged. Community routes add no cookies and no tokens
of their own except the share token, which travels only in a JSON body (CM 6).

### 6.2 Permission matrix (route level)

| Capability                         | Guest | Member | Verified | Muted member | Community MOD | Owner | Staff moderator (`/admin`) | Superadmin (`/admin`) |
| ---------------------------------- | ----- | ------ | -------- | ------------ | ------------- | ----- | -------------------------- | --------------------- |
| Read open community                | 401   | yes    | yes      | yes          | yes           | yes   | via queue                  | via queue             |
| Read private community             | 401   | 404    | 404 unless member | yes  | yes           | yes   | via queue                  | via queue             |
| Join open / create private         | 401   | 403    | yes      | —            | —             | —     | —                          | —                     |
| Post, reply                        | 401   | 403    | if member | 403 MUTED   | yes           | yes   | —                          | —                     |
| Report                             | 401   | yes    | yes      | yes          | yes           | yes   | —                          | —                     |
| Block                              | 401   | 403    | yes      | yes          | yes           | yes   | —                          | —                     |
| Moderate content, members, joins   | 401   | 403/404 | 403/404 | 403          | yes (this community) | yes | all communities       | all communities       |
| Appoint moderators, transfer, archive, share link (private) | — | — | — | —       | 403           | yes   | —                          | archive, transfer     |
| Create open community, appoint open moderators | — | — | —   | —            | —             | —     | 403                        | yes                   |
| Promotions                         | —     | —      | —        | —            | —             | —     | yes                        | yes                   |

### 6.3 Resource-level checks (ownership and scope)

- Every route resolves the community **from the resource**, never from the client: `/community-posts/{id}` loads the
  post, then its community, then runs `can()`. A moderator of community A sending a post id from community B gets `404`
  (private) or `403` (open), never an action (AC 4).
- Author-only routes compare `author_user_id` to the principal and answer `404` on mismatch, matching
  `edit_pending_review` in `app/services.py`.
- Community roles are checked on the current membership row under lock, so a just-removed moderator cannot act.
- Community roles never reach `/admin/*`: those routes use `staff_principal`, which reads `user_roles` only (AC 4).

### 6.4 Input validation and sanitisation

- Pydantic models with `extra="forbid"`, strict string types (`StrictStr`) as in `app/ledgers/schemas.py`.
- Text: NFC-normalise, trim, refuse control characters except newline and tab, count code points (not bytes or
  UTF-16 units). Bangla conjuncts count as several code points; the limits are CM's and are applied as written.
- Stored as plain text. **No HTML, no Markdown rendering on the server.** The API returns the text as is; CF renders it
  as text (React escapes), so XSS through content is not possible unless a client opts into raw HTML (forbidden, CF 11).
- Phone numbers and similar personal details: CM 7 says they are "flagged for moderator redaction". Proposed: the
  service runs a Bangladesh phone-number pattern (`01[3-9]\d{8}` with optional `+880`, Bangla digits normalised) and
  forces such posts to `PENDING` with queue reason `PRE_MODERATION` and a `flags: ["PHONE_NUMBER"]` hint (D-14).
  Moderators edit nothing; they reject with reason `privacy` and the author re-posts.
- SQL injection: SQLAlchemy bound parameters only; the `q` search uses `ILIKE` with escaped `%` and `_`.

### 6.5 CSRF, CORS, cookies

Unchanged from `app/auth/csrf.py`: Origin check plus synchronizer token on every write. CORS already allows the
headers the Community uses (`Content-Type`, `Idempotency-Key`, `X-CSRF-Token`).

### 6.6 Rate limiting and abuse

`app/community/limits.py` defines `abuse.Rule`s and keys like `app/ledgers/routes.py`:

| Rule                              | Window | Limit (setting)                     | Keys                              |
| --------------------------------- | ------ | ----------------------------------- | --------------------------------- |
| `community_posts_day`             | day    | 10                                  | account digest, network digest    |
| `community_replies_day`           | day    | 60                                  | account, network                  |
| `community_reports_day`           | day    | 20                                  | account, network                  |
| `community_invitations_day`       | day    | 30                                  | community id + inviter            |
| `community_private_creates_day`   | day    | 1                                   | account                           |
| `community_share_failures_hour`   | hour   | 10 (Proposed)                       | account                           |
| `community_writes_minute`         | minute | 30 (Proposed burst guard)           | account                           |

Account key: `crypto.digest("abhijatri:community-limits:v1", key_id, user_id)`. Network key: the existing client
address digest (`app/client_address.py`, used by `abuse` rule sets). Read routes get the slowapi burst limit `120/minute`
like ledger reads. Counters commit on their own (`abuse.hit`) so a failed request still counts.

### 6.7 Spam and abuse prevention

Trusted publishing (first 3 posts pre-moderated); rate limits; auto-hide on serious report reasons; mute (per
community) and platform sanctions (`posting_restriction`) honoured; removed members cannot re-join open communities by
themselves (D-05); share tokens rotate and never admit; duplicate-report unique index; private-community creation
limit and daily cap.

### 6.8 File uploads

Reuse `app/media.py` exactly: declared type and size checked at intent, upload to a private quarantine object through a
signed URL, server downloads with a byte cap, verifies the real image type, re-encodes without EXIF/metadata
(`process_image`), stores the processed object, deletes the quarantine object, and serves only through short-lived
signed URLs to authorised readers. Abandoned intents are purged by the existing `purge_abandoned` pattern. Images only
for the Community.

### 6.9 Sensitive data

- Logs: never log titles, bodies, share tokens or report details. `RedactIdentifiers` in `app/main.py` covers receipts
  and guest tags only; the share token is protected by never placing it in a URL and by not logging bodies.
- Audit metadata holds ids, decisions and reason codes only.
- Responses expose `user_id`, `display_name` and the verified badge for authors, nothing else (CM 7).
- Reporter identity is visible to staff only (5.4.1).
- Private community slugs are random (4.2.1).

### 6.10 Secure error handling

Every failure uses the catalogue; existence-revealing cases collapse to `404`; the block reply error does not say
"blocked by" in its message; no stack traces or SQL leave the API (`app/errors.py` handlers).

### 6.11 Audit logging

| Action name (add to `app/audit_actions.py`) | When                              |
| ------------------------------------------- | --------------------------------- |
| `community.created`, `community.archived`   | create, archive                   |
| `community.joined`, `community.left`        | membership changes by the member  |
| `community.moderators_changed`, `community.owner_transferred`, `community.share_link_rotated` | owner/staff management |
| `community.invitation_sent`, `community.invitation_accepted`, `community.invitation_declined`, `community.invitation_revoked`, `community.invitation_expired` | invitations |
| `community.join_requested`, `community.join_withdrawn` | join requests             |
| `community.post_created`, `community.post_edited`, `community.post_withdrawn`, `community.reply_created`, `community.answer_accepted` | content |
| `community.report_created`, `community.auto_hidden` | report, automatic hide (7.7) |
| `community.mute_expired`, `retention.community_tombstoned` | jobs (7.8, 7.11)       |
| `community.decision`                        | every moderation decision (with `decision` in metadata), alongside the `community_moderation_actions` row |
| `community.promotion_created`, `community.promotion_decided` | staff promotions  |
| `block.created`, `block.removed`            | Existing names                    |

---

## 7. Business logic and workflows

### 7.1 Lock order

Community -> membership(s) in `user_id` order -> post -> reply -> report -> task. Every service follows it, so
concurrent writes cannot deadlock (the Tours rule, `app/tours/policy.py locked_tour`).

### 7.2 Communities

- **Create private:** 5.3.3. The creator becomes `OWNER`. No share link until the owner creates one.
- **Create open (staff):** `DESTINATION` requires a `PUBLISHED` destination and is unique per destination; `TOPIC`
  has no destination. No owner; staff appoint moderators.
- **Archive:** 5.4.10 and staff archive. Archived communities are read-only, excluded from the default list, and keep
  their content for members. **Un-archive** is not in CM and is not specified.
- **Transfer:** 5.4.9 and staff transfer (needed when the owner lost Verified status or left the platform, CM 3, CM 7).
- **Verified status revoked:** nothing changes in community tables; `can("community.post")` simply fails. An owner who
  lost status keeps `community.manage` (CM 3: "keeps working") but cannot post.

### 7.3 Posts

```text
create:
  require V, ACTIVE membership, community ACTIVE, not restricted
  validate (CM 4 lengths, field-report rules on Dhaka date)
  pre = membership.published_posts < trusted_after_posts
        or (kind == FIELD_REPORT and subject in {SAFETY, CLOSURE})
        or with_images (CD-1)
        or phone_number_flag (D-14)
  status = PENDING if pre else PUBLISHED
  if PUBLISHED: published_at = now; membership.published_posts += 1
  if PENDING: tasks.ensure_task("community_content", post.id, priority = 2 if subject in {SAFETY, CLOSURE} else 1)
```

- `published_posts` increments only on the **first** transition to `PUBLISHED` (create or moderator `PUBLISH`), never
  on `RESTORE`.
- **Edit:** only `PENDING` (5.3.10). **Withdraw:** `PENDING` or `PUBLISHED` (5.3.11).
- **Re-post after withdrawal:** a new post (CM 5). It counts toward the daily limit.

### 7.4 Field report freshness (`community/freshness.py`, pure)

```python
def freshness(subject: str, observed_on: date, today_dhaka: date, windows: Mapping[str, int]) -> dict:
    age = (today_dhaka - observed_on).days
    window = windows[subject]
    return {"age_days": age, "stale": age > window, "stale_after_days": window}
```

`today_dhaka` comes from `app/tours/policy.dhaka_today` (move it to a shared helper or import it). Windows come from
settings (3.4). "Stale after 3 days" means stale when `age_days > 3` (day 3 is still fresh). This is the same reading the
advisory freshness uses in the frontend (`frontend/src/offline/advisoryState.ts`); D-12 asks the owner to confirm the
boundary. Field-report dates are calendar dates, so no time zone conversion happens on `observed_on` itself.

### 7.5 Content state machine

```mermaid
stateDiagram-v2
    [*] --> PENDING: create (pre-moderated)
    [*] --> PUBLISHED: create (trusted)
    PENDING --> PUBLISHED: PUBLISH
    PENDING --> REJECTED: REJECT
    PENDING --> WITHDRAWN: author withdraw
    PUBLISHED --> HIDDEN: HIDE or auto-hide by report
    HIDDEN --> PUBLISHED: RESTORE
    PUBLISHED --> WITHDRAWN: author withdraw
    PUBLISHED --> DELETED: DELETE
    HIDDEN --> DELETED: DELETE
    REJECTED --> [*]: tombstone after 30 days
```

| From \ decision | PUBLISH | REJECT | HIDE | RESTORE | DELETE |
| --------------- | ------- | ------ | ---- | ------- | ------ |
| PENDING         | yes     | yes    | no   | no      | no     |
| PUBLISHED       | no      | no     | yes  | no      | yes    |
| HIDDEN          | no      | no     | no   | yes     | yes    |
| REJECTED, WITHDRAWN, DELETED | no | no | no | no   | no     |

Any other combination is `409 INVALID_TRANSITION`. `DELETE` from `HIDDEN` is Proposed (CM lists `PUBLISHED ->
DELETED (policy)` only; deleting hidden content that turns out to break policy is the obvious need; D-12).
Appeal outcome "overturned" for a `REJECTED` post sets it to `PUBLISHED` through a staff `PUBLISH` with a recorded
appeal (CD-3).

### 7.6 Moderation authority and queues

- **Community moderators** (owner, moderators) act through 5.4. They do not use leases: they are few per community and
  the `expected_version` check prevents two conflicting decisions.
- **Staff** see every pre-moderated item and every report through `moderation_tasks`, so nothing waits forever in a
  community without active moderators. When a community moderator decides first, the service completes the staff
  task (`tasks.cancel_open_tasks(session, subject_id)`); when staff decide first, the item leaves the community queue
  because its state changed. Decision D-15 asks whether staff should see pre-moderated items of communities that have
  active moderators, or only reports.
- Each decision: lock target, check transition and version, update status/`decided_at`/`hidden_by_report`, insert
  `community_moderation_actions` (`actor_authority` `COMMUNITY_ROLE` or `PLATFORM_ROLE`), `audit.record(...,
  "community.decision")`, resolve reports, complete task, emit outbox, commit. One transaction (CM 5, AC 10).

### 7.7 Reports and auto-hide

1. Insert report; ensure staff task.
2. If reason in `{privacy, harassment, safety_misinformation}` and target `PUBLISHED`: set `HIDDEN`,
   `hidden_by_report = true`, bump `version`, and write an audit event `community.auto_hidden` (reason, report id). No
   `community_moderation_actions` row is written for this automatic step: that table records decisions by a person
   with an authority (`actor_user_id` is required and `actor_authority` is a community or platform role), and CM 5 says
   the content stays hidden "until a recorded decision". The later human decision is the recorded decision (D-16).
3. Dismissal (`RESTORE` by a moderator) clears `hidden_by_report` and resolves reports `DISMISSED`; `DELETE`/`REJECT`
   resolves them `ACTIONED`.

### 7.8 Membership workflows

| Workflow            | Steps                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Join open           | 5.3.4                                                                                                                         |
| Leave               | 5.3.5                                                                                                                         |
| Invite -> accept    | 5.4.3, 5.3.21; expiry job sets `EXPIRED` after 14 days                                                                        |
| Share link -> request -> decide | 5.4.11, 5.3.23, 5.4.7                                                                                             |
| Mute                | `status = MUTED`, `muted_until`; muted members still read; job (or lazy check on next write) sets `ACTIVE` after `muted_until` with an audit event `community.mute_expired` and no action row (D-16) |
| Remove              | `status = REMOVED`; role reset to `MEMBER`; their content stays (moderators hide it separately)                               |

Full community: every path that adds an `ACTIVE` member (accept, approve) locks the community row and counts
`ACTIVE`+`MUTED` members before inserting, so two concurrent approvals cannot pass 200.

### 7.9 Notifications (decided: CD-4)

CM names no notifications. The owner chose this set on 20 Dec 2026 (CD-4, `Docs/Decisions.md` "2026-12-20 (Community: owner decisions)"). Without them an invitee or requester has no way to learn about an invitation or decision
except by opening the page, and a rejected author cannot use the 30-day appeal. Through `app/notify/events.emit`
and new registry rules, in-app only, email off:

| Topic                               | Recipient           | Route (add to `ROUTES`)              |
| ----------------------------------- | ------------------- | ------------------------------------ |
| `community.invitation_received`     | invitee             | `/communities/invitations`           |
| `community.join_request_decided`    | requester           | `/communities/{slug}` if approved, else `/communities` |
| `community.content_decided` (`REJECT`, `HIDE`, `DELETE`, `PUBLISH` of a pending post) | author | `/communities/posts/{post_id}` |

Never notify about new posts or replies (CD-4).
| `community.removed`                 | removed member      | `/communities`                       |

Notification text never includes post titles, bodies or private-community names (names come from the route on open,
after an access check). A decision against the author gives its reason in words. `GET /notifications` adds `about` to a
`community.content_*` item: `{ subject: {kind, post_id, post_title, community}, decision, reason: {code, bn, en}, note }`,
looked up when it is read, so an erased title is gone and a removed member no longer sees names (#208). Items of
`appealable` in `GET /appeals/mine` carry the same fields, and the author's `decision` on a post has `reason` and `note`.

### 7.10 Promotions

1. Staff open a promotion on a `PUBLISHED` `FIELD_REPORT` (price target only for `PRICE`).
2. Staff verify outside the system, then create the advisory or price record with existing tools and provenance
   (`source_type` per D-08, `source_ref = "community_post:<id>"`, `verified_on`).
3. Staff decide the promotion `ACCEPTED` with `result_ref`, or `DECLINED`.
4. Nothing on the member side changes, and nothing is published by the promotion itself (AC 8).

### 7.11 Appeals and retention

- On `REJECT`, `decided_at` is set; the author may appeal until `decided_at + 30 days` through the existing appeal flow
  once `appeals.community_action_id` exists (CD-3). Appeals are decided by staff, independent of the original decider
  (`APPEAL_REVIEWER_NOT_INDEPENDENT` exists).
- `app/jobs/retention.py`: rejected posts and replies with `decided_at < now - 30 days` and no open appeal: set `body =
  NULL`, `tombstoned_at = now`, delete their media objects, audit `retention.community_tombstoned` (add to the list).
- Hidden and deleted content is never served to members (CM 5); staff can still read it until retention policy says
  otherwise (CM gives no purge rule for hidden/deleted; D-12).

### 7.12 Account deletion (decided: CD-5, anonymise)

Decided 20 Dec 2026 for reviews and community content together (CD-5, `Docs/Decisions.md` "2026-12-20 (Community: owner decisions)"):

1. Posts and replies stay and show "Deleted member"; the personal link is removed. Build-time choice: make
   `author_user_id` nullable with `ON DELETE SET NULL` (and the `Author` object returns `user_id: null`,
   `display_name: "Deleted member"`), or point it at one tombstone account. Either way no field leads back to the person.
2. Owned private communities pass to an active moderator (oldest appointment first); with no moderator they are
   archived.
3. The person's `PENDING` posts and invitations are withdrawn or revoked; memberships become `LEFT`.
4. An audit event and an outbox event are written; `community_moderation_actions` rows keep the actor id because the
   audit trail outlives accounts (as `audit_events.actor_user_id` already does, no FK).
5. For reviews, the existing guardrail in `Docs/Decisions.md` (subtract `counted_rating` under lock, minimum deletion
   ledger) still applies.

The `RESTRICT` FKs in section 4 are the starting point; the migration that implements CD-5 changes the author FKs as in
point 1. This removes the CM 7 launch block once implemented and tested.

### 7.13 Edge cases

| Case                                                             | Behaviour                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Member blocks the author of a post they are reading              | Next feed fetch excludes the author's posts and replies; post detail answers `404`.              |
| Author blocks a member who already replied                       | Existing replies are hidden from both sides; moderators still see them.                           |
| Moderator blocks a member                                         | The moderator still sees the member's content in the queue (CM 7).                                |
| Accepted reply is hidden                                          | `accepted_reply_id` kept; `is_accepted` false while hidden.                                        |
| Post withdrawn with an open report                                | Proposed: reports stay `OPEN` so staff can still review a pattern of abuse; the pre-moderation task is cancelled, the report task stays (D-12). |
| Owner removed by staff sanction                                   | Community keeps working; staff transfer ownership.                                                |
| Invitation accepted after 200 reached                             | `409 COMMUNITY_FULL`; invitation stays `PENDING` until expiry.                                    |
| Share token rotated while a request is pending                    | The pending request stays valid (it was made with a valid token).                                 |
| Field report posted at 23:59 Dhaka with `observed_on` = today     | Valid; age computed on the Dhaka date.                                                            |
| Muted member's mute expires                                       | Next write succeeds (lazy check), the job also clears it.                                        |
| Community archived with pending posts                             | Pending posts stay `PENDING` and can still be decided by staff (Proposed; D-12).                  |

---

## 8. Performance and scalability

### 8.1 Query design for the feed

```sql
SELECT p.*
FROM community_posts p
WHERE p.community_id = :cid
  AND p.status = 'PUBLISHED'
  AND (:kind IS NULL OR p.kind = :kind)
  AND (p.published_at, p.id) < (:after_ts, :after_id)          -- only with a cursor
  AND NOT EXISTS (
        SELECT 1 FROM user_blocks b
        WHERE (b.blocker_id = :me AND b.blocked_id = p.author_user_id)
           OR (b.blocked_id = :me AND b.blocker_id = p.author_user_id))
ORDER BY p.published_at DESC, p.id DESC
LIMIT :limit + 1;
```

The block filter is evaluated per candidate row with PK and `ix_user_blocks_blocked` probes. When the caller has
blocks, the service may first load `blocked_ids(me)` (usually tiny) and use `author_user_id <> ALL(:ids)` instead.

### 8.2 Avoiding N+1 queries

After the page query, the builder runs at most these batched queries, each with `= ANY(:ids)`:

| Look-up                 | Query                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| Authors                 | `users` by ids (display names) and verified set (`verifications` approved and unrevoked, by user ids)   |
| Reviewed this place     | `SELECT DISTINCT author_user_id FROM reviews WHERE destination_id = :d AND status = 'PUBLISHED' AND author_user_id = ANY(:ids)` (index `uq_reviews_member_active_visit` leads with these columns) |
| Reply counts            | `SELECT post_id, count(*) FROM community_replies WHERE post_id = ANY(:ids) AND status = 'PUBLISHED' GROUP BY post_id` |
| Media metadata          | `community_media` approved by post ids (no signed URLs here)                                            |

The community list batches member counts and the caller's membership rows the same way. A test asserts the number of
SQL statements per feed request is constant in the page size (SQLAlchemy `before_cursor_execute` counter, as used for
other hot paths).

### 8.3 Pagination

Keyset only (no `OFFSET`). Limit capped at 50. `LIMIT n+1` to compute `next_cursor` without a count.

### 8.4 Caching

No HTTP caching (`no-store`, CM 6) and no shared server cache: content is access-controlled per caller, so a shared
cache would need per-user keys and invalidation for blocks, mutes and moderation, which is more risk than the
indexed queries cost. **No Redis is introduced.** The only in-process cache is the reason-code list (static).

### 8.5 Background work

Uses the existing scheduler; no queue system.

| Job (`community/jobs.py JOBS`) | Every   | Work                                                           |
| ------------------------------ | ------- | -------------------------------------------------------------- |
| `community_invitation_expiry`  | minute  | `PENDING` invitations with `expires_at <= now` -> `EXPIRED` (indexed, batched 500) |
| `community_mute_expiry`        | minute  | `MUTED` with `muted_until <= now` -> `ACTIVE`                  |
| retention (existing job)       | daily   | tombstone rejected bodies (7.11)                               |

Media checking runs inline in the `complete` request, as for reviews (`complete_upload`); the request timeout
(`REQUEST_TIMEOUT_SECONDS`) and image size cap bound it.

### 8.6 Real-time

**No WebSockets or polling streams.** CM 1 and 7 exclude real-time chat and presence. Tours has a WebSocket gateway
(`app/tours/realtime.py`) for tour chat; the Community does not use it. Fresh content appears on the next fetch or a
pull-to-refresh (CF 7).

### 8.7 Connection management

One pooled session per request (`app/db.py`); the rate-limit counters use their own short sessions (`CounterSessions`),
as today. No long transactions: media processing downloads the object before opening the row lock.

### 8.8 Monitoring

- `app/ops/providers/community.py`: communities by kind and status, posts per day by status, pending queue size and
  oldest age, open reports by reason, auto-hides per day, join requests pending. Counts only, no content (Dashboard
  doc 6.3 rule).
- Route 5xx counters already exist per route template (`app/main.py _count_response`).
- Slow-query watch: the feed and queue queries are the hot paths; `EXPLAIN` plans are checked in the integration tests
  for index use on a seeded 10 000-post community (section 10).

---

## 9. Error handling and reliability

### 9.1 Standard behaviour

All errors through `ApiError(code, field_errors=..., details=...)` and the catalogue. Unknown exceptions become
`500 INTERNAL_ERROR` with the request id; database pool timeouts become `503 SERVICE_UNAVAILABLE` (existing handlers in
`app/errors.py`).

### 9.2 Catalogue changes (`app/errors.py`)

| Code                            | HTTP | English message (Bangla written in the same change)                    |
| ------------------------------- | ---- | ---------------------------------------------------------------------- |
| `COMMUNITY_MEMBERSHIP_REQUIRED` | 403  | Join this community to post here.                                      |
| `COMMUNITY_MUTED`               | 403  | You can't post in this community right now.                            |
| `BLOCKED_BY_AUTHOR`             | 403  | You can't reply to this post.                                          |
| `COMMUNITY_FULL`                | 409  | This community already has the most members allowed.                   |
| `PRIVATE_COMMUNITY_LIMIT`       | 409  | You already own the most private communities allowed.                  |
| `INVITATION_NOT_PENDING`        | 409  | This invitation is no longer open.                                     |
| `FIELD_REPORT_DATE_INVALID`     | 422  | The date you saw this must be today or within the last 30 days.        |
| `ALREADY_MEMBER` (reword)       | 409  | You are already a member.                                              |
| `DUPLICATE_OPEN_REPORT` (reword)| 409  | You already have an open report on this.                               |
| `OWNER_MUST_TRANSFER` (reword)  | 409  | Transfer ownership before leaving.                                     |
| `INVITATION_NOT_ALLOWED` (reword)| 409 | This person can't be invited.                                          |
| `SELF_MODERATION_FORBIDDEN` (reword) | 403 | You can't moderate your own content.                              |

Rewording changes only messages; codes and statuses stay, and clients branch on codes (API.md 1). Tours and reviews keep
working; their UI texts come from the frontend, not from these messages, except where they fall back to `message`.

### 9.3 Validation errors

`422 VALIDATION_FAILED` with every failing field at once, codes from `_FIELD_CODES`. Business date rule uses its own code
`FIELD_REPORT_DATE_INVALID` so the client can place the message on the date field.

### 9.4 Transactions

One transaction per write, opened by the request session; services flush, routes commit in `_run`. Audit rows and action
rows are in that transaction. Rate-limit counters commit separately on purpose.

### 9.5 Idempotency

Every write route uses the `_run` helper from `app/ledgers/routes.py` (reserve key, replay, store result). Create routes
also take `client_id` (posts, replies), unique per author (`uq_community_posts_client (author_user_id, client_id)`), so
a client that lost both the response and the key still cannot double-post. Decisions are naturally idempotent through
`expected_version` (a replay without the key gets `409 EDIT_CONFLICT`, which the client resolves by reloading).

### 9.6 Retries

Clients retry reads freely and writes only with the same `Idempotency-Key`. The server does not retry database writes.
Storage calls in media completion raise `StorageUnavailable` -> `503 SERVICE_UNAVAILABLE` (existing `_storage_down`
pattern) and the client retries `complete` later; the intent row stays `awaiting_upload`.

### 9.7 External services

Only Supabase Storage (media) and the outbox worker (notifications). Storage failure affects only media routes. Outbox
delivery is already retried with backoff and dead-lettering by `app/notify/worker.py`.

### 9.8 Observability

Request id on every response and in error bodies; audit events for every privileged or state-changing action; ops panel
counts; warnings logged for unlisted audit actions (turned into test failures).

---

## 10. Testing strategy

Tests follow the repository layout: `backend/tests/test_community_*.py`; unit tests unmarked, PostgreSQL tests marked
`integration` (CI runs `pytest -m "not integration"` then `pytest -m integration --cov`). Use the existing fixtures in
`tests/conftest.py` and helpers in `tests/verification_support.py` to create Verified Members.

### 10.1 Unit tests (no database)

| File                                | Covers                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `test_community_freshness.py`       | windows per subject, boundary day, Dhaka date across UTC midnight, config overrides             |
| `test_community_validation.py`      | code-point lengths with Bangla text, NFC, control characters, field-report rules, phone flag    |
| `test_community_policy_unit.py`     | `can()` truth table for every actor and state                                                   |
| `test_community_cursor.py`          | encode/decode, listing tag mismatch -> `INVALID_CURSOR`                                         |
| `test_community_transitions.py`     | full transition table 7.5                                                                       |

### 10.2 Integration and API tests (PostgreSQL)

| File                               | Covers                                                                                               |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `test_community_migration.py`      | constraints: one destination community, one owner, one pending invitation/request, report target check, append-only trigger refuses UPDATE/DELETE/TRUNCATE |
| `test_community_api.py`            | every member route: happy path, validation, errors, response shape matches section 5.2             |
| `test_community_moderation.py`     | decisions, action row + audit in same transaction (force failure after action insert -> nothing persisted), task completion, reports resolution |
| `test_community_admin.py`          | staff routes, leases, superadmin + recent auth, non-staff 404, moderator 403 on superadmin routes   |
| `test_community_media.py`          | intent limits, completion re-encode, signed read 404 for non-members                               |
| `test_community_jobs.py`           | invitation and mute expiry via `scheduler.run_once`                                                 |
| `test_rls.py` (existing)           | new tables have RLS on                                                                              |
| `test_docs_schema.py` (existing)   | new tables documented in `Docs/Backend/Schema.md`                                                   |
| `test_openapi_contract.py` (existing) | regenerate `Docs/api/openapi-v1.json` with `scripts/export_openapi.py`                         |

### 10.3 Authorization tests (CM 9 acceptance, one test each)

1. A Member who is not Verified gets `403 VERIFICATION_REQUIRED` on post, reply, join, create (AC 1).
2. A non-member gets `404` on every private route: detail, feed, my-posts, post detail, replies, media, reports on its
   content, join-requests list, members, queue (AC 2). Parametrised over the route table.
3. A share-link join request never creates a membership until `APPROVE_JOIN` (AC 3).
4. A community moderator of A gets `404`/`403` acting on B, and `404` on every `/admin/community/*` route (AC 4).
5. A blocked user gets `403 BLOCKED_BY_AUTHOR` replying, and neither sees the other's posts or replies (AC 5).
6. Hidden, rejected, withdrawn and deleted content never appears in the feed, replies list or detail for non-authors (AC 6).
7. A stale field report is labelled stale on the Dhaka date (AC 7).
8. A promotion changes no advisory or price record (AC 8): compare row counts before and after.
9. Marker only with a published review of that destination; `PENDING`/`HIDDEN` reviews do not count (AC 9).
10. Every moderation action has both rows in one transaction (AC 10).
11. Every community response has `Cache-Control: no-store` (AC 11): a middleware-level test over all routes.

### 10.4 Edge-case and concurrency tests

Two concurrent approvals at 199 members (one gets `COMMUNITY_FULL`); two concurrent decisions with the same version (one
gets `EDIT_CONFLICT`); concurrent owner transfer and leave; idempotent replay of create post; duplicate report race (unique
index -> `DUPLICATE_OPEN_REPORT`).

### 10.5 Performance tests

Seed 10 000 posts and 1 000 blocks in one community; assert the feed query uses `ix_community_posts_feed` (`EXPLAIN`
contains the index name), constant statement count per page, and p95 under the budget in CI-friendly form (relative
check, not wall clock).

### 10.6 Security tests

CSRF missing -> 403; share token only accepted in body (query parameter ignored); token mismatch timing uses
`compare_digest` (code review item); no body text in logs (capture logs during create); reporter identity absent from
community queue response; XSS strings stored and returned verbatim (the API does not sanitise into HTML, and the
frontend test asserts text rendering).

### 10.7 Feature checklist

- [ ] CB-01 list and detail, private hidden
- [ ] CB-02 create private, limits
- [ ] CB-03 join/leave, removed cannot re-join
- [ ] CB-04 invitations incl. expiry and full community
- [ ] CB-05 share link rotate, request, decide, withdraw
- [ ] CB-06 feed cursor, kind filter, blocks
- [ ] CB-07 posts create/edit/withdraw, trusted publishing, field-report dates
- [ ] CB-08 replies, accepted answer
- [ ] CB-09 reports, duplicate, auto-hide
- [ ] CB-10 blocks
- [ ] CB-11 community moderation and members
- [ ] CB-12 moderators, transfer, archive
- [ ] CB-13 staff queue and decisions, open community creation
- [ ] CB-14 promotions
- [ ] CB-15 media
- [ ] CB-16 freshness
- [ ] CB-17 marker
- [ ] CB-18 rate limits
- [ ] CB-19 audit atomicity
- [ ] CB-20 no-store

---

## 11. Implementation roadmap

Follows CM 8 and the dependency on Execution steps 3 (accounts), 5 (moderation) and 10 (media), all of which exist in
code today.

| Phase | Work                                                                                                                                  | Depends on | Acceptance criteria                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| 0     | Remaining owner decisions that block a phase (section 13; CD-1 to CD-5 already decided)                                                                 | —          | Recorded in `Docs/Decisions.md`.                                                                                          |
| 1     | Migration `0028` (all tables, 4.5 changes); `policy.py`; communities, membership, invitations, join requests, share link, blocks routes; settings; flag; errors; audit names | 0          | Migration up/down/check clean; AC 1, 2, 3; CB-01 to CB-05, CB-10 tests pass; Schema.md updated.                           |
| 2     | Posts and replies (text), freshness, trusted publishing, accepted answer, reports with auto-hide, rate limits, my-posts, detail       | 1          | CB-06 to CB-09, CB-16 to CB-18 tests; AC 5, 6, 7, 9; feed performance test.                                              |
| 3     | Community moderation routes, staff queue/decisions with tasks, staff community management, members list, archive, transfer, appeals link | 2      | CB-11 to CB-13, CB-19; AC 4, 10; staff dashboard screens can be built on it.                                             |
| 4     | Promotions                                                                                                                            | 3          | CB-14; AC 8.                                                                                                              |
| 5     | Media (CD-1)                                                                                                                    | 2          | CB-15; private media 404 for non-members.                                                                                 |
| 6     | Notifications (CD-4), retention tombstones, jobs                                                                                | 3          | Notification rules tested like `test_notifications.py`; retention test.                                                   |
| 7     | Ops panel, OpenAPI snapshot, API.md section for Community, Implemented.md and Backend-Implemented.md entries                         | 1–6        | `test_openapi_contract.py` green; docs updated.                                                                           |
| 8     | Launch gate: account deletion (CD-5) implemented and tested (CM 7); `FEATURE_FLAGS` includes `community` in production              | 7, CD-5    | AC 11 and deletion tests pass.                                                                                            |

---

## 12. Backend maintenance guidelines

1. **One gate.** Every permission decision goes through `community/policy.py`. Never check roles in a route or a
   service by hand.
2. **404 before 403.** Anything that could reveal a private community fails as `404`. New routes must be added to the
   parametrised AC 2 test.
3. **Audit is not optional.** Any new state change by a moderator writes a `community_moderation_actions` row (if it is
   one of CM's decisions) and an `audit_events` row in the same transaction; any new audit name goes into
   `app/audit_actions.py`.
4. **Append-only stays append-only.** Never add an UPDATE path to `community_moderation_actions`.
5. **Versioned writes.** Any new mutation of a row with `version` takes `expected_version` and answers `EDIT_CONFLICT`.
6. **Lock order** community -> membership -> post -> reply -> report -> task.
7. **No N+1.** New response fields are filled by batched look-ups in the builders, and the statement-count test is kept.
8. **No new infrastructure** (Redis, queues, WebSockets) without a decision in `Docs/Decisions.md` explaining why the
   database and scheduler are not enough.
9. **Text stays plain.** Never add HTML or Markdown rendering on the server; never return HTML.
10. **No content in logs, metrics or notifications.**
11. **Config, not constants,** for every CM number.
12. **Docs move with code:** `Docs/Backend/Schema.md`, `Docs/api/API.md`, `Docs/api/openapi-v1.json`,
    `Docs/Implemented.md`, and this document when the contract changes; then update `Docs/Frontend/Community-Frontend.md`
    section 5 so the two stay in step.
13. **Reuse shared modules** (`app/media.py`, `app/admin/tasks.py`, `app/idempotency.py`, `app/abuse.py`,
    `app/notify/events.py`) instead of copying them.

---

## 13. Open decisions and ambiguities

D-01, D-04, D-07, D-10 and D-13 were decided by the owner on 20 December 2026 and are recorded as CD-1 to CD-5 in
`Docs/Decisions.md` "2026-12-20 (Community: owner decisions)". The other rows are still open; each section marks its default.

| ID   | Question                                                                                                                                                       | Recommendation                                                                                                     | Blocks |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------ |
| D-01 | Account deletion for authors (CM 7). | **Decided: CD-5, anonymise** (7.12). | launch |
| D-02 | New `VERIFIED_MEMBER_REQUIRED` (CM) or reuse `VERIFICATION_REQUIRED` (exists, same meaning)?                                                                   | Reuse. CF handles both codes the same way, so either choice is safe.                                              | 1      |
| D-03 | Two block route sets on one table (CM `/community-blocks`, Tours `/me/blocks`)?                                                                               | Build CM routes now; later move Tours to the shared service and retire one set.                                    | —      |
| D-04 | How images attach to a post that publishes immediately. | **Decided: CD-1.** A post created with `with_images: true` starts `PENDING`; images are approved with the text. | 5 |
| D-05 | May a `REMOVED` member re-join an open community by themselves?                                                                                               | No; only staff can lift it.                                                                                         | 1      |
| D-06 | Are replies pre-moderated during a member's first posts? Can an author withdraw a reply?                                                                      | No pre-moderation (CM names posts only); add `POST /community-replies/{id}/withdraw` for authors.                 | 2      |
| D-07 | Appeals for rejected community content. | **Decided: CD-3.** Extend `appeals` with `community_action_id`; 30 days; decided by staff. | 3 |
| D-08 | Advisory provenance for promoted reports: new `COMMUNITY_REPORT` source type or `OTHER`?                                                                       | Add `COMMUNITY_REPORT` to `source_type`.                                                                            | 4      |
| D-09 | Join request from someone the owner blocked: accept silently or auto-reject?                                                                                  | Accept and let moderators see it; moderators are not hidden from blocked content.                                  | 1      |
| D-10 | Which notifications? | **Decided: CD-4.** The four in-app notifications in 7.9; email off; never for new posts or replies. | 6 |
| D-11 | Share-link preview: should a requester see the community name before requesting? CM 2 allows name and description "on an invitation" only.                   | **Built 23 Dec 2026 (#210).** Token-checked preview, 5.3.25a.                                                  | —      |
| D-12 | Small rules CM leaves open: reserved slugs for open communities, name/description lengths, member-list visibility in open communities, delete from `HIDDEN`, archived readability, accepting own reply, mute cap, stale boundary, reports on withdrawn posts, `q` search. | As written in each section, marked Proposed.                                                | —      |
| D-13 | How an inviter identifies the invitee. | **Decided: CD-2.** From a post or reply author menu and from member lists of shared communities; no search, no email invite. | 1 |
| D-14 | Automatic phone-number flag (CM 7 "flagged for moderator redaction").                                                                                         | Pattern flag forces `PENDING`; no automatic editing.                                                               | 2      |
| D-15 | Should staff see pre-moderated posts of communities that have active moderators?                                                                              | Yes (nothing gets stuck); community moderators usually decide first.                                               | 3      |
| D-16 | Action row for automatic actions (auto-hide, mute expiry): add `SYSTEM_RULE` authority, or audit event only?                                                  | Audit event only; the later human decision is the recorded decision (CM 5 wording).                                | 2      |
