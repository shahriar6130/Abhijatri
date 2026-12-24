# TourMate backend: contract, typing and gating defects (C-01 to C-04), route-table check, errors, test harness

All sources are local files. Paths are relative to `/home/muhtasim/Desktop/CSE 3102 LAB/Abhijatri/`. `R` = `backend/app/tours/routes.py`, `AR` = `backend/app/tours/admin_routes.py`, `TB` = `Docs/Backend/Tourmate-Backend.md`, `TM` = `Docs/Features/Tourmate.md`. No code was modified.

## C-01: untyped `body: dict[str, Any]` on tour writes; module conventions; OpenAPI guard

### Takeaway
Confirmed. Every member and staff tour write that reads a body takes `body: dict[str, Any]`. Some bad inputs crash with a 500 instead of a 422, and JSON strings such as `"false"` count as true. Ledgers and community already have the pattern to copy: a `_Body(BaseModel)` with `extra="forbid"`, Strict types and `Literal` enums, with FastAPI's `RequestValidationError` mapped to `422 VALIDATION_FAILED` and `field_errors`.

### Cited Findings
- **Member routes that take `body: dict[str, Any]`** (R line numbers): PUT /me/travel-preferences 123; PUT /me/discovery 129; POST /tours 209; PATCH /tours/{id} 232; publish 255; POST requests 272; decline request 305; leave 312; members remove 319; role 326; ownership 338; recruitment 345; minimum 364; cancel 371; POST invitations 386; decline invitation 404; PUT itinerary 424; itinerary suggestions 431; decide suggestion 438; deprecated expenses 459, PATCH expenses 469, settlements 478; PUT safety/me 496; meeting-points 503; checkins 517; sos 531; POST messages 547; PATCH message 554; pin 568; messages/read 575; mute 586; reports 597; message report 610. Writes without a body: block and unblock (140, 145), DELETE tour 244, copy 266, withdraw 293, approve 298, code regenerate 352, accept invitation 398, DELETE meeting point 510, answer checkin 524, DELETE message 561.
- **Staff routes that take `body: dict[str, Any]`:** resolve AR:37, suspend 66, restore 71, cancel 76, members remove 81, messages hide 86, users restrict 91, breakglass 96.
- **Bad input gives `500 INTERNAL_ERROR` instead of 422.** The catch-all handler maps any unhandled exception to 500 (`backend/app/errors.py:321-323`). These lines raise KeyError or ValueError on a missing or malformed field:
  - `uuid.UUID(str(body["member_id"]))` R:341
  - `int(body["min_members"])` R:367
  - `body["invitee_id"]` R:391
  - `body["client_msg_id"]` R:550
  - `subject_id` with a non-UUID value R:602
  - `int(body.get("seq") or 0)` with a non-numeric value R:579
  - `body["report_id"]` AR:87
  - `int(body.get("days") or 7)` with a non-numeric value AR:45 and AR:92
  - Only AR:39-42 catches KeyError/ValueError, and only for `task_id` and `lease_token`.
- **`bool(body.get(...))` treats any non-empty string as true** (so `"false"` is true):
  - `accept_rules` R:259, R:283
  - `code` R:280
  - `safe_checkout` R:315
  - `dont_invite_again` R:408
  - `accept` R:441
  - `pinned` R:571
  - `muted` R:590
  - `announcement` R:550
- **A missing body is a 422.** A single un-embedded `dict` body parameter is required by FastAPI, so a request without a body gets `422` with `field: "body", code: "REQUIRED"`. That covers, for example, publish, leave, decline and mute. The field path is built at `errors.py:270-276` and `"missing"` is mapped to `REQUIRED` at `errors.py:161`.
- **Exemplar conventions in other modules.**
  - Ledgers: `backend/app/ledgers/schemas.py:19-20` defines `class _Body(BaseModel): model_config = ConfigDict(extra="forbid")`. The module docstring (lines 1-5) says unknown fields give `422 VALIDATION_FAILED / UNKNOWN_FIELD` and that JSON floats are refused for money. `LedgerPatch.expected_version: int` is at line 49.
  - Community: `backend/app/community/schemas.py:48-53` defines the same `_Body` plus `EmptyIn(_Body)` for `{}` bodies. It uses `StrictStr`, `StrictBool`, `StrictInt` and `Literal[...]` enums (for example `PostCreate` 64-72, `PostEdit.expected_version: StrictInt` 81).
  - Community routes type bodies (`body: S.BlockIn`, `body: S.EmptyIn`, `backend/app/community/routes.py:299,308`) but still return `dict[str, Any]` with no `response_model`.
  - Only the reviews API in `backend/app/api.py` uses `response_model=` (for example 133, 152, 413, 587), with models in `backend/app/schemas.py`. `schemas.py:22-23` also has a shared `StrictRequestModel` with `extra="forbid"`.
- **Error mapping:** `RequestValidationError` → `VALIDATION_FAILED` with `field_errors_from` (`errors.py:298-300`). The Pydantic error type maps to a code via `_FIELD_CODES` (`errors.py:160-180`), for example `extra_forbidden→UNKNOWN_FIELD`, `string_too_long→TOO_LONG`, `uuid_parsing→INVALID_UUID`, `literal_error→INVALID_VALUE`, `bool_parsing→INVALID_VALUE`. Submitted values are never echoed back.
- **OpenAPI snapshot:**
  - `backend/scripts/export_openapi.py` renders `create_app().openapi()` as sorted, indented JSON to `Docs/api/openapi-v1.json`. Regenerate with `uv run python scripts/export_openapi.py` from `backend/`.
  - `backend/tests/test_openapi_contract.py::test_openapi_snapshot_matches_code` fails on any drift.
  - The "API.md section 10 guard" is `test_every_implemented_route_is_documented` in the same file. It only checks that each OpenAPI path string (without `/api/v1`) appears somewhere in `Docs/api/API.md`. It does not check request or response shapes.
  - `backend/tests/test_docs_schema.py` checks tables against the schema doc, not routes (line 9).
  - Both OpenAPI tests passed locally (see the test-harness section below).

### Inferences
- **Fix:** add `backend/app/tours/schemas.py` that mirrors ledgers and community: `_Body` with `extra="forbid"`, `EmptyIn`, and one model per write. Keep the field names the code reads today, listed in TB 5.2. Use:
  - `StrictBool` for flags
  - `uuid.UUID` for `member_id`, `invitee_id`, `client_msg_id`, `report_id`, `subject_id`, `reply_to`
  - `StrictInt` with `ge`/`le` bounds for `min_members`, `seq`, `days`
  - `Literal` for `role`, recruitment `state`, decline and removal `reason_code`, report `subject_kind` and `reason_code`
  - optional fields with the same defaults the routes use now
- **Give empty-body routes `body: EmptyIn = EmptyIn()`** or an optional model, so a missing body stays accepted. Today a missing body is a 422, so making it optional only loosens the contract.
- **Avoid case breaks.** Routes upper-case decline and removal reasons (R:308, R:322) and lower-case report reasons (R:603, R:615). The models need validators that normalise case, or they will break clients that send another case.
- **Bodies that services read as dicts** (`create_draft`/`update_draft`, `put_preferences`, `put_discovery`, safety, itinerary) are validated field by field in the services. Two ways to type them:
  - pass `model.model_dump(exclude_unset=True)` to the services, so behaviour stays the same and PATCH can still tell a field that was not sent from an explicit null;
  - or keep a permissive model (`extra="forbid"` plus every wizard field optional).
- **Risks:**
  - `extra="forbid"` will start rejecting fields the frontend sends today but the server ignores. The frontend request payloads need an audit first.
  - Strict types will reject `"5"` for `min_members`, which `int()` accepts today.
  - The OpenAPI snapshot must be regenerated and committed, or `test_openapi_snapshot_matches_code` fails.
  - Adding `response_model` filters out undeclared keys, so response models must list every key the services return (dashboard, workspace, safety view), or they should be added later or with `extra="allow"`.

### Gaps
- I did not audit `service._apply_fields` or the frontend request payloads, so the full list of wizard fields and the extra keys clients send today is not verified.

## C-02: `If-Match` versus `expected_version`

### Takeaway
Confirmed. `PATCH /tours/{id}` takes only the optional `If-Match` header; with no header the edit is unconditional. Ledgers and community take `expected_version` in the body. The tour `STALE_VERSION` error also lacks the `details.current` value that the ledger raise of `STALE_VERSION` includes.

### Cited Findings
- **Header parsing:** `IfMatch = Annotated[str | None, Header(alias="If-Match")]` R:26. `_expected` strips whitespace and quotes, then calls `int()`; a non-integer gives `422` with field `If-Match`, code `INVALID_VALUE` (R:82-89). A weak ETag such as `W/"3"` would fail this parse.
- **Version check:** `service.update_draft(..., expected_version)` R:237 checks it at `backend/app/tours/service.py:286-287`: `if expected_version is not None and expected_version != tour.version: raise ApiError("STALE_VERSION")`. There is no `details`.
- **Other modules:**
  - Ledgers: `_check_version(ledger.version, body.expected_version)` (`backend/app/ledgers/service.py:524,564,1052`) raises `STALE_VERSION` with `details={"current": current}` (192).
  - Community raises `EDIT_CONFLICT` with `details={"current": current}` (`backend/app/community/policy.py:243`).
  - `STALE_VERSION` is a 409 with tour-specific Bangla and English text (`errors.py:77`).
- **Decision text:** TM-D14 recommends "Accept both on tour routes for one release, then `expected_version` only" (TM:644; TB 3.1 C-02 and 15.1 item 3).

### Inferences
- **Fix:** add `expected_version: StrictInt | None = None` to the tour PATCH model.
  - In the route, resolve `header = _expected(if_match)` and `body_v = model.expected_version`.
  - If both are present and differ, raise `422` with field `expected_version`, code `CONFLICTS_WITH_IF_MATCH` (or simply prefer the body; either way, document it).
  - Pass the resolved value. Remove `expected_version` from the dict passed to `update_draft`, or `_apply_fields` may treat it as an unknown wizard field.
  - Raise `STALE_VERSION` with `details={"current": tour.version}` so it matches ledgers.
  - Optionally mark `If-Match` as deprecated in the OpenAPI description.
- **Risk:** check whether `_apply_fields` rejects unknown keys today; if it does, sending `expected_version` would fail. Also decide whether a missing version stays allowed. TB 5.1 implies it is optional.

### Gaps
- I did not read `service._apply_fields` to see how it treats unknown keys.

## C-03: `/me/blocks` gated by Tours

### Takeaway
Confirmed. All three tour block routes call `policy.access` with the default `tours_core` gate, which requires a Verified Member aged 18 or over; any failure is a 404. The community block routes write the same `user_blocks` table under a different gate (the `community` flag plus `VERIFICATION_REQUIRED`) and return different shapes. TB 5.2 also documents the wrong response for the tour routes.

### Cited Findings
- **Tour block routes:**
  - `GET /me/blocks` R:134-136, `POST /me/blocks/{user_id}` R:139-141 and `DELETE /me/blocks/{user_id}` R:144-146 all go through `_viewer(session, principal)`, which defaults to `tours_core` (R:78-79).
  - `policy.access` returns 404 unless the flag is on and the viewer is verified and adult (`backend/app/tours/policy.py:124-131`).
  - The list returns `{"items":[{"user_id","first_name"}]}` (`backend/app/tours/reports.py:61-63`). Block returns `{"blocked": true}` (reports.py:50); unblock returns `{"blocked": false}` (58). TB 5.2 says "list or `{ok}`", which is wrong.
- **Community block routes:**
  - `GET /community-blocks`, `POST /community-blocks` (body `BlockIn.user_id`, idempotent `COMMUNITY_BLOCK`) and `POST /community-blocks/{user_id}/remove` (body `EmptyIn`) are at `backend/app/community/routes.py:292-312`.
  - Writes call `policy.require_verified`, which raises `VERIFICATION_REQUIRED` (`backend/app/community/policy.py:208-210`). There is no 18+ check.
  - Reads go through `_reader` (routes.py:115-119), with the router gated by `require_enabled` on the `community` flag (policy.py:36-39).
  - The list returns `{items:[{user_id, display_name, created_at}]}` (`backend/app/community/blocks.py:67-70`). The community block inserts with `ON CONFLICT DO NOTHING` (blocks.py:53); the tour block does get-then-add (reports.py:46-49).
- **Status:** TB marks C-03 as R1 and dependent on Community decision D-03 (TB 3.1; TM:460-461).

### Inferences
- **Same data, two incompatible gates.** Both modules share `user_blocks` and the same audit action `block.created`. A block made in Community is enforced in Tours and the reverse, but an unverified or under-18 member can block only through Community, and only when the `community` flag is on.
- **Fix once D-03 is decided:** gate `/me/blocks` on `MemberPrincipal` only, or with `require_verified`, and not on `policy.access`. Share one `blocks` service (community `blocks.py` already has the race-safe insert). Align the response shapes, or keep the tour shape and document it.
- **Risk:** under-18 users being able to block is a safety improvement, not a risk.
- **Before D-03:** at minimum, correct TB 5.2 to `{blocked}`.

### Gaps
- Community decision D-03 itself was not found or read; TM only references it.

## C-04: invitations gated on `tours_people`; how the feature flags work

### Takeaway
Confirmed, with nuance:
- **Routes:** `GET /me/invitations`, `POST /tours/{id}/invitations`, accept and decline all use `tours_people`.
- **Dashboard inconsistency (not in the docs):** `GET /me/tours`, on `tours_core`, lists pending invitations whether or not `tours_people` is on. With `tours_people` off, members see invitations they cannot open, accept or decline (404).
- **Wrong impact wording:** TB's line "disables invitations from codes and links" is wrong, because codes and links go through `by-code` and `requests` on `tours_core`.
- **Separate problem:** a sub-flag gate does not require `tours_core`.

### Cited Findings
- **Invitation routes:** `_viewer(..., "tours_people")` at R:382 (mine), R:387 (invite), R:399 (accept), R:405 (decline). People search is R:192; discovery settings R:130.
- **Dashboard:** `"invitations": invitations.mine(session, viewer)` is not gated by flag (`backend/app/tours/service.py:1155`). `suggested` checks `feature_on("tours_core")` (1156).
- **Flag mechanism:**
  - `Settings.feature_flags` is a comma-separated env value (`backend/app/config.py:251`).
  - `enabled_features` parses it. When it is unset, everything is on outside production (`tours_core, tours_chat, tours_people, tours_safety, tours_budget, ledgers, community`) and nothing is on in production (config.py:253-259).
  - `policy.feature_on(name)` (policy.py:120-121).
  - `policy.access(session, principal, feature)` checks only the named feature, then verified and adult (policy.py:124-131). So `access(..., "tours_people")` does not check `tours_core`.
  - `access_state` reports `FEATURE_OFF` on `tours_core` and lists the enabled `tours_*` flags (policy.py:134-148).
- **Other flag checks:** `chat.py:47` (tours_chat), `realtime.py:200`, `safety.py:50`, workspace `modules` (service.py:1046-1048).
- **Restriction is not part of `policy.access`.** Services call `require_unrestricted`, for example in `invitations.invite` and `accept` (`backend/app/tours/invitations.py:57,121`). TB 5.1's gate order ("feature flag → verified/18+ → not restricted (writes) → ...") describes what happens overall, not what `policy.access` does.
- **Planned fix in the docs:** TB 3.1 C-04 says "Gate invitations on `tours_core`; keep `/people/search` on `tours_people`". The TM-F15 completion criterion is "Invitations work with `tours_people` off" (TB 15; 15.1 item 4). TM-D4 recommends hiding Find People until there is user density but keeping the API (TM:634).
- **Side effects in `invitations.accept`:** it calls `session.commit()` when it marks an invitation `CLOSED` and then raises (invitations.py:126-135), all inside the `_idempotent` wrapper (R:400). On the expiry path it sets `state="EXPIRED"` and raises without committing, so the change is rolled back (invitations.py:122-124).

### Inferences
- **Fix:**
  - Change R:382, R:399 and R:405 (mine, accept, decline) to the default `tours_core`.
  - For `POST /tours/{id}/invitations` (R:387) the docs say `tours_core` (15.1 item 4 says "move invitation routes"). The invitee id usually comes from Find People, though, so a product call is needed. Recommended: `tours_core`, consistent with the TM-F15 criterion.
  - Make sub-flags imply core: in `policy.access`, when `feature != "tours_core"`, also require `feature_on("tours_core")`. Otherwise turning off `tours_core` alone in production leaves `/people/search`, chat, safety, budget and invitations reachable.
  - Apply the same core check in `realtime.py:200`.
- **Risk:** low; the change only widens access within verified adults. Tests should flip `FEATURE_FLAGS` to "tours_core" alone and assert that invitations work while `/people/search` returns 404.
- **Commit inside the idempotent wrapper:** `accept`'s mid-request `session.commit()` may leave the idempotency claim stored in a half-finished state. Worth a test (retry after `TOUR_FULL` with the same key).

### Gaps
- I did not trace what the `idem.begin`/`finish_json` state is after an inner `commit()` followed by an exception.

## Route table check: TB 5.2 and 5.3 against the code

### Takeaway
Every route in TB 5.2 and 5.3 exists in code, and no tour route is missing from the doc. The mismatches are in response shapes, accepted enums and documented bodies.

### Cited Findings
- **Path match:** all member paths match R:106-618 and all 11 staff paths match AR:36-106.
- **Status codes match:** 201 on POST /tours, requests, invitations, meeting-points, checkins, sos, messages, reports, message report and breakglass. Idempotency coverage matches TB 5.1: R:216, 289, 301, 308, 394, 400, 411, 465, 534.
- **Mismatch, report `subject_kind`:** TB lists TOUR, MEMBER, REQUEST, INVITATION, MESSAGE, REMOVAL, SAFETY. The code accepts only TOUR, MEMBER, REQUEST, INVITATION, REMOVAL (`reports.py:17`); MESSAGE and SAFETY give `422 subject_kind INVALID_VALUE` (reports.py:31-32). Reasons are `spam, harassment, safety, false_information, privacy, fraud, other` (reports.py:16).
- **Mismatch, report responses:** POST /tours/{id}/reports and /messages/{seq}/report return only `{id, state}` (R:604, R:616). TB says "201 report" and "(with 20 surrounding messages)".
- **Mismatch, block responses:** `{blocked: bool}`, not `{ok}` (reports.py:50,58).
- **Mismatch, checkin answer body:** `POST .../checkins/{cid}/answer` takes no body (R:524). TB lists `message` for both checkin routes; `message` defaults to "Please check in" (R:520).
- **Gating of non-member reporters:** report requires membership except for REMOVAL (reports.py:33-34) and is gated by `tours_core` (R:598), while message report uses `tours_chat` (R:611).
- **Staff `GET ""`:** query is `q` (max 80), `lifecycle`, `flag` (AR:50-57). Staff writes take untyped bodies with defaults, for example suspend `reason_code` defaults to `"safety"` and resolve `action` to `"dismiss"` (AR:44,67). The staff gate is `staff_principal("moderator","superadmin")` (AR:16).

### Inferences
- When the C-01 models are written, either align the code with TB (add MESSAGE and SAFETY to `SUBJECTS`, if staff tooling handles them) or correct TB. Then regenerate OpenAPI and add the shapes to API.md section 10.

### Gaps
- I did not verify response keys for the dashboard, workspace, safety view or `find_people` against TB beyond the route layer.

## Errors and languages

### Takeaway
All errors go through `ApiError(code)`. The code must be in `CATALOGUE`, which holds the HTTP status and the Bangla and English text. The body is `{"error": {code, message, request_id, field_errors[, details]}}`. Messages are Bangla by default and English when `Accept-Language` prefers `en`.

### Cited Findings
- **`ApiError`:** raises `ValueError` for an unknown code and carries `field_errors`, `headers` and `details` (`errors.py:183-203`).
- **`preferred_language`:** picks the q-weighted choice between `bn` and `en`, with `bn` as the default (errors.py:206-224).
- **`error_response`:** builds the body and sets `X-Request-ID` (231-255).
- **Handlers:** `ApiError`, HTTP exceptions, `RequestValidationError` → `VALIDATION_FAILED`, rate limit → `RATE_LIMITED` with `Retry-After`, `DBAPIError`, and a catch-all `INTERNAL_ERROR` (286-323).
- **The envelope differs from TB 5.1:** TB says `{code, message, request_id, field_errors[]}`, but the real body wraps these in `"error"` (errors.py:3, 251).

### Inferences
- New tour codes, for example a C-02 conflict code, must be added to `CATALOGUE` with Bangla and English text, or `ApiError` raises `ValueError` and the request becomes a 500.

### Gaps
- None material.

## Test harness and the local test run

### Takeaway
PostgreSQL integration tests need `TEST_DATABASE_URL` pointing at a database whose name ends in `_test`; without it they are skipped. No Postgres is running locally, so 6 of the 7 tests in `test_tours.py` were skipped. The 3 tests that need no database passed.

### Cited Findings
- **`backend/tests/conftest.py`:**
  - Copies `TEST_DATABASE_URL` into `DATABASE_URL` (lines 19-20).
  - `_test_database_url` skips when the variable is unset and fails when the database name does not end in `_test` (53-60).
  - A recorder plugin stacks each local run into `Docs/Testing` (around line 32). My run wrote "R0032 PASSED" into `Docs/Testing/Test-Runs.md`, a side effect of running tests.
- **Make targets:** `make test-backend` runs `cd backend && $(PY) -m pytest` (`Makefile:156-157`). `PY` is `uv run --no-sync python` or `.venv/bin/python` (Makefile:31-40). The help text says the backend "needs TEST_DATABASE_URL for integration" (Makefile:78).
- **Compose services** (`compose.yaml:2-16`):
  - `postgres:17-alpine` with database, user and password `abhijatri` / `abhijatri` / `abhijatri_dev` on `${POSTGRES_PORT:-5432}`, plus `redis:7-alpine`.
  - Compose creates only the `abhijatri` database, so a database ending in `_test` must be created separately: for example `createdb abhijatri_test`, then `TEST_DATABASE_URL=postgresql+psycopg://abhijatri:abhijatri_dev@localhost:5432/abhijatri_test`.
- **Local environment:**
  - `docker ps -a` listed no containers.
  - `pg_isready` is not installed.
  - Nothing listens on 5432 (only 127.0.0.1:54321 is open).
  - `TEST_DATABASE_URL` is not set.
  - `backend/.venv` exists and `uv` is at `~/.local/bin/uv`.
- **Command run:** `cd backend && .venv/bin/python -m pytest tests/test_tours.py tests/test_openapi_contract.py -q`. Result: `3 passed, 6 skipped` in 1.6 s.
  - Passed: `test_permission_matrix_matches_spec_table` and both OpenAPI tests. The committed snapshot and API.md currently match the code.
  - Skipped: AC-01, idempotency, AC-04, AC-06, AC-13 and the reports test (no database).

### Inferences
- **Command to run the tour suite with a database:**
  1. Start the database with `docker compose up -d postgres` from the repository root.
  2. Create `abhijatri_test`.
  3. Run `cd backend && TEST_DATABASE_URL=postgresql+psycopg://abhijatri:abhijatri_dev@localhost:5432/abhijatri_test .venv/bin/python -m pytest tests/test_tours.py -q`.
- After any C-01 or C-02 change, `scripts/export_openapi.py` must be rerun or `test_openapi_snapshot_matches_code` fails.

### Gaps
- Docker daemon availability and permission to start compose were not tested, so whether a local Postgres can be brought up was not confirmed. The integration tests were therefore not run.
