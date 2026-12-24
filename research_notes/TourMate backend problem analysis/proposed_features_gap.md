# Proposed TourMate features (TM-F20 to TM-F32): gap between spec and code

All sources are local files in the repository (paths relative to the repo root `/home/muhtasim/Desktop/CSE 3102 LAB/Abhijatri`). Specs: `Docs/Features/Tourmate.md` (TM), `Docs/Backend/Tourmate-Backend.md` (TMB). No external web sources were used; this was a codebase read only.

## Classification summary (all 13 features)

### Takeaway
Seven features can be built now with no external service: F21, F22, F23, F24, F26, F32, and F28 polls. Four depend on owner decisions: F20 (TM-D1), F25 (TM-D5), F30 (TM-D9 plus Vendors), and F31 (TM-D9 plus TM-D12 provider list). Two need keys or providers: F27 (VAPID keys) and F29 (an LLM provider, TM-D6). F28 media is buildable on the existing Supabase Storage. If the build follows the doc's recommendations instead of waiting for sign-off, F20 can also be built now.

### Cited Findings
| Feature | Class | Blocking decision (doc recommendation) | Source |
|---|---|---|---|
| F20 private trips | Blocked by TM-D1 (rec: yes; creator = Member with verified email, 18+ kept for creators; invited under-18 only as companions); TM-D7 (rec: same native chat) | TM-D1, TM-D7 | [TM 15](Docs/Features/Tourmate.md) |
| F21 estimate | Buildable now; TM-D2 (rec: trip carries its own snapshot; "start a trip from this brief" copies inputs) | TM-D2 | [TM 15](Docs/Features/Tourmate.md) |
| F22 date poll | Buildable now; no decision | none | [TMB 4.4](Docs/Backend/Tourmate-Backend.md) |
| F23 bookings | Buildable now; TM-D10 (rec: no ticket images/PDFs in R3) | TM-D10 | [TM 15](Docs/Features/Tourmate.md) |
| F24 checklist | Buildable now; only templates wait on TM-D12 (verified per-destination content) | TM-D12 | [TMB 4.4](Docs/Backend/Tourmate-Backend.md) |
| F25 places | Blocked by TM-D5 (rec: new `places` table owned by Destinations) | TM-D5 | [TM 15](Docs/Features/Tourmate.md) |
| F26 post-trip | Buildable now; no decision | none | [TMB 15](Docs/Backend/Tourmate-Backend.md) |
| F27 Web Push | Needs VAPID keys (env); no decision | none | [TMB 10, 13](Docs/Backend/Tourmate-Backend.md) |
| F28 media/polls | Buildable now on existing Supabase Storage | none | [TMB 10](Docs/Backend/Tourmate-Backend.md) |
| F29 AI assistant | Needs an LLM provider; blocked by TM-D6 (rec: Phase R4, server-side tools only, behind a flag) | TM-D6 | [TM 9.12, 15](Docs/Features/Tourmate.md) |
| F30 hosted tours | Blocked by TM-D9 (rec: wait for Vendors, step 13) | TM-D9 | [TM 15](Docs/Features/Tourmate.md) |
| F31 booking links | Blocked by TM-D9/TM-D12 (rec: R3 after verifying providers; links as data, https only) | TM-D9 | [TMB 15](Docs/Backend/Tourmate-Backend.md) |
| F32 .ics | Buildable now; no decision | none | [TMB 5.6](Docs/Backend/Tourmate-Backend.md) |

- Migration conventions: the latest migration is `0029_account_deletion`, so the next is `0030`. Migrations are additive first, `alembic check` stays clean, every migration has a downgrade, and RLS is enabled on every new table — [TMB 4.3](Docs/Backend/Tourmate-Backend.md); [versions dir](backend/migrations/versions/)
- RLS pattern: `op.execute("ALTER TABLE public.<t> ENABLE ROW LEVEL SECURITY")`, wrapped in a `_lock_down(table)` helper in 0028 — [0029](backend/migrations/versions/0029_account_deletion.py) line 58; [0028](backend/migrations/versions/0028_community.py) lines 44-50
- Feature flags come from `config.enabled_features`. All flags are on outside production and none are on in production. The gate is `policy.feature_on(name)` — [policy.py](backend/app/tours/policy.py); [TMB 2.1](Docs/Backend/Tourmate-Backend.md)

### Inferences
- Plan one migration `0030` for the R1 tables (`tours.mode`, `trip_invite_links`, `trip_estimates`, poll tables). Put `trip_bookings`, `trip_checklist_items` and `push_subscriptions` in 0030 or `0031`. Each new table calls the `_lock_down` pattern.
- New feature flags are a cheap way to keep unapproved features dark: `tours_private`, `tours_planning` and `tours_push`.

### Gaps
- None of TM-D1 to TM-D14 is signed off: the TM doc header says "Nothing in this document is approved".

---

## TM-F20 Private trips: mode, gates, lifecycle, ledger, chat, safety, Find Tours

### Takeaway
Private trips are the deepest change. Four existing invariants assume an open tour and must branch on `tours.mode`:
- `policy.access` requires verified + adult.
- `ck_tours_deadline` and the NOT NULL `recruit_deadline` column.
- `_after_seats_change` auto-confirmation.
- `tour_link.viewer_allowed`, which requires verified + adult for TOUR ledgers.

"Email-verified" already exists as `User.email_verified_at`; the standalone ledger uses it the same way.

### Cited Findings
- `policy.access(session, principal, feature="tours_core")` raises 404 unless the feature is on and `viewer.verified and viewer.adult`. `verified` = `is_verified_member(...) and attributes is not None`, and `adult` comes from `verification_attributes.birth_year` in Asia/Dhaka — [policy.py](backend/app/tours/policy.py) `viewer_for`, `access`
- An email-verified member is `User.email_verified_at IS NOT NULL` — [models.py](backend/app/models.py) line 337. The standalone ledger already gates on it with `raise ApiError("EMAIL_NOT_VERIFIED")` — [ledgers/service.py](backend/app/ledgers/service.py) `create_ledger` lines ~448-452. The auth `/me` response exposes `"email_verified"` — [auth/routes.py](backend/app/auth/routes.py) line 129.
- Constraints on `tours` that conflict with private trips:
  - `recruit_deadline` is NOT NULL, and `ck_tours_deadline` requires the deadline to be at least 24 h before the start.
  - `min_members BETWEEN 2 AND 30`.
  - `policy IN (...INVITE_ONLY)`.
  - `confirmed_at` can be set once (trigger).
  — [tours/models.py](backend/app/tours/models.py) lines 72-160
- `_apply_fields` defaults `recruit_deadline` to start − 3 days and raises `TOO_LATE` if it is later than start − 24 h. `publish` requires the start to be at least 3 days away and the 3-per-day publish limit — [service.py](backend/app/tours/service.py) lines 148-376
- Auto-confirmation, chat channel creation, copying of safety contacts, the `tour.confirmed` emit and the ledger sync all happen in `_after_seats_change` when `lifecycle == "RECRUITING" and seats_taken >= min_members` — [service.py](backend/app/tours/service.py) lines 593-627
- Scheduler `apply_due`: RECRUITING past the deadline → cancel. CONFIRMED + At Risk → cancel 24 h before start. CONFIRMED → ONGOING on the start date. ONGOING → COMPLETED after the end date. Archive after 90 days, which deletes the chat — [service.py](backend/app/tours/service.py) lines 848-891
- The ledger opens only when `tour.confirmed_at` is set: `sync_tour` returns early otherwise. `open_for_tour` creates a `kind="TOUR"` ledger. `viewer_allowed` requires `viewer.verified and viewer.adult`, and ledger service lines 175 and 498 use it to gate TOUR ledgers — [tour_link.py](backend/app/ledgers/tour_link.py); [ledgers/service.py](backend/app/ledgers/service.py)
- Find Tours exclusion today: `visible_or_404` hides `INVITE_ONLY` tours unless the viewer reached them by code or has a pending invitation. `lookup_code` matches only `OPEN_LIFECYCLES` — [service.py](backend/app/tours/service.py) lines 1170-1199
- Spec draft: `tours.mode` takes `OPEN_TOUR` (default) or `PRIVATE_TRIP`, with a CHECK that private trips are `INVITE_ONLY`. `trip_invite_links` stores `token_hash` (HMAC) plus `expires_at`, `max_uses`, `uses`, `revoked_at` and `created_by`. Routes: `POST /trips`, `POST/DELETE /trips/{id}/invite-links`, `POST /trips/join/{token}` and `POST /trips/{id}/confirm`. A second gate, `policy.access_private`, applies; upgrading to an open tour re-checks every member under the tour lock; join gets per-IP limits — [TMB 4.4, 5.6, 6, 9](Docs/Backend/Tourmate-Backend.md)
- Private trip lifecycle: DRAFT → CONFIRMED → ONGOING → COMPLETED → ARCHIVED, with CANCELLED from any live state, no RECRUITING and no At Risk. The ledger opens at creation. Private trips are never listed — [TM 5.2, 5.3](Docs/Features/Tourmate.md)
- `TourMember.joined_via` allows only `('CREATED','REQUEST','INVITATION')` — [tours/models.py](backend/app/tours/models.py) line 175

### Inferences (minimal design following the recommendations)
- **Columns.** Add `tours.mode VARCHAR(12) NOT NULL DEFAULT 'OPEN_TOUR'` with the CHECK `mode <> 'PRIVATE_TRIP' OR policy = 'INVITE_ONLY'`. The simplest approach keeps `recruit_deadline` NOT NULL: set it to `start_instant(start) − 24h`, which satisfies `ck_tours_deadline`, and have `apply_due` skip the deadline and At Risk branches when `mode = 'PRIVATE_TRIP'`. The alternative relaxes the CHECK with `OR mode = 'PRIVATE_TRIP'`. Extend `joined_via` with `'LINK'`.
- **Access gate.** Add `policy.access_private(session, principal)`: the feature flag, then `principal.user.email_verified_at is not None`, then for the creator 18+ when `birth_year` is known (TM-D1). Under-18 status is unknowable without `verification_attributes`, so the "creator 18+" rule effectively needs a self-declared age or identity verification. This is an open point for TM-D1. Every tour route then loads the tour, branches on `tour.mode` and calls `access` or `access_private`. The `Viewer` dataclass can be reused, with `verified=False` for email-only members.
- **Lifecycle.** `create_trip` builds a DRAFT with `mode=PRIVATE_TRIP` and `policy=INVITE_ONLY`, creates the `ChatChannel` (TM-D7 recommends native chat), and calls `open_for_tour`. `confirm_trip` moves DRAFT → CONFIRMED (creator only), sets `confirmed_at` once (the trigger allows that) and emits `tour.confirmed`.
- **Ledger.** `sync_tour` must open the ledger when `mode == PRIVATE_TRIP` even if `confirmed_at` is None. `tour_link.viewer_allowed` needs a tour-aware variant so that private-trip members who are only email-verified can read the ledger.
- **Join flow.** The invite-link token is `secrets.token_urlsafe(32)`, stored as HMAC-SHA256 with the server secret; the pattern is in `app/crypto.py`/`fieldcrypt`, and `notify.delivery.destination_hmac` is an HMAC example. `POST /trips/join/{token}` locks the tour, checks expiry, revocation, `uses < max_uses`, `max_members` and blocks (`policy.blocked_between`), then inserts the `TourMember` through `_join`. `_join` calls `_after_seats_change`, which must not auto-confirm for private trips: guard the RECRUITING branch, which cannot happen anyway because private trips never enter RECRUITING.
- **Safety and chat.** These reuse existing code unchanged. The `safety.copy_default_contact` verification contact does not exist for unverified members and must tolerate None.
- **Find Tours.** Add an explicit `Tour.mode == 'OPEN_TOUR'` filter in `search.py` and `lookup_code`, as defence in depth beyond INVITE_ONLY.
- **Upgrade to an open tour.** Lock the tour and re-run `viewer_for(...).verified and adult` for every active member (AC-TM-12).

### Gaps
- How a creator's 18+ status is proven without identity verification is undefined (TM-D1).
- Whether `tours_active_per_user` and the drafts limits apply to private trips is not specified.

---

## TM-F21 Estimate inside a trip

### Takeaway
The planner already exposes a pure service call, `planner.service.calculate(session, EstimateRequest) -> EstimateResult`, and `planner/briefs.py` holds the exact snapshot and recalculate pattern to copy into a `trip_estimates` table.

### Cited Findings
- `calculate(session, request: S.EstimateRequest, *, as_of=None) -> S.EstimateResult`. It raises `VALIDATION_FAILED` (start date `IN_PAST` or `TOO_FAR`) and `PLANNER_NO_CATALOGUE` — [planner/service.py](backend/app/planner/service.py) lines 55-74
- `EstimateRequest(TripIn)` fields: `destination_id`, `start_date`, `days`, `nights`, `party`, `tier`, `meals_per_day`, `vehicle_days`, `choices`, `traveller_types`. `EstimateResult` carries `rules_version`, `catalogue_version`, `as_of`, `total`, `per_person`, `display_*`, `confidence`, `lines[].source` and `warnings` — [planner/schemas.py](backend/app/planner/schemas.py) lines 39-197
- `TripBrief` stores `inputs` JSONB, `estimate` JSONB, `rules_version` and `catalogue_version`, uses `version_id_col`, and computes `catalogue_changed` against the current catalogue. `recalculate` re-validates the stored inputs, recomputes, and returns `previous_display_total` and `changed` — [planner/models.py](backend/app/planner/models.py) lines 176-207; [planner/briefs.py](backend/app/planner/briefs.py) lines 77-172
- Spec: `trip_estimates` has `tour_id` PK, `inputs`, `estimate`, `rules_version`, `catalogue_version`, `calculated_at`, `stale` bool and `version`. Routes: `PUT /tours/{id}/estimate` and `POST .../estimate/recalculate`. AC-TM-13 says the snapshot stays unchanged after a catalogue price change until a recalculate. AC-TM-16 says an itinerary change marks the estimate stale — [TMB 4.4, 5.6](Docs/Backend/Tourmate-Backend.md); [TM 12](Docs/Features/Tourmate.md)
- The ledger plan already links planner briefs to tour ledgers: `ledgers/plan.py` checks that `brief.destination_id` is in `tour_link.destination_ids` — [ledgers/plan.py](backend/app/ledgers/plan.py) line 86

### Inferences
- **Writes.** `PUT /tours/{id}/estimate` requires organiser permission (new `PERMISSIONS["trip.estimate"] = {CREATOR, CO_ORGANIZER}`). It validates the body as `EstimateRequest`, requires `destination_id` to be one of the tour's destinations, calls `calculate`, and upserts the snapshot with `stale=False`.
- **Recalculate.** Copy `briefs.recalculate`.
- **Staleness.** Workspace itinerary writes in `tours/workspace.py`, and key-detail changes to dates, destinations or party, set `stale=True`.
- **Reads.** All members can read the snapshot.
- **New topic (optional).** `tour.estimate_updated`.

### Gaps
- A multi-destination trip against a single-destination `EstimateRequest` is unresolved. The minimal answer is one estimate per trip, for the primary destination.

---

## TM-F22 Date poll

### Takeaway
Applying the winning range should call `service.update_draft(session, viewer, tour, {"start_date":..., "end_date":...}, expected_version)`. That function already routes live tours through `_key_change`, which writes a `TourChange`, opens the 72 h window, emits `tour.key_details_changed` and posts a system message. AC-TM-14 is therefore satisfied by reuse.

### Cited Findings
- `update_draft`:
  - On a DRAFT it applies fields directly. On a live tour it requires CREATOR for key fields (`KEY_FIELDS` includes `start_date` and `end_date`) and forbids date changes while ONGOING.
  - It calls `_key_change` when anything changed, then `_after_seats_change`, then bumps `version`.
  - `STALE_VERSION` is returned when `expected_version` is stale.
  — [service.py](backend/app/tours/service.py) lines 284-338
- `_apply_fields` recomputes `recruit_deadline` when `start_date` changes and raises `TOO_LATE`. It enforces `end ≥ start` and at most 30 days — [service.py](backend/app/tours/service.py) lines 148-243
- Spec: 2 to 5 date ranges; votes YES, MAYBE or NO; the organiser closes the poll and applies it. Open tours allow a poll only before publish; private trips allow one any time before ONGOING. Tables: `trip_polls` (kind `DATES`, `closed_at`, `applied_option_id`), `trip_poll_options` and `trip_poll_votes` (one per member per option) — [TM 9.9](Docs/Features/Tourmate.md); [TMB 4.4, 5.6](Docs/Backend/Tourmate-Backend.md)

### Inferences
- **Constraints.** Unique `(option_id, user_id)` on votes, with an upsert for vote changes. At most one open poll per tour (partial unique index on `tour_id WHERE closed_at IS NULL`). A CHECK that `end_date >= start_date` and that the span is at most 30 days on options.
- **Close with apply.** Lock the tour, then the poll. Set `closed_at` and `applied_option_id`, then call `update_draft` in the same transaction.
- **Guards.** Refuse with `TRANSITION_NOT_ALLOWED` when `mode == OPEN_TOUR and lifecycle != DRAFT`, or when the tour is ONGOING or later.
- **Deleted members.** Votes of members who left are excluded from tallies by joining on active membership.
- **Topics.** `tour.poll_opened` and `tour.poll_closed` (member_ids), with bn/en templates.

### Gaps
- None material.

---

## TM-F23 Bookings and TM-F24 Checklist (pattern check)

### Takeaway
A pattern check for account numbers already exists and should be reused: `ledgers/service.py` defines `ACCOUNT_NUMBER = re.compile(r"(?:\d[\s\-.]?){10}\d")` (11 or more digits, separators allowed). It first converts Bangla digits with `_BANGLA_DIGITS` and rejects with `LOOKS_LIKE_ACCOUNT_NUMBER`. The check covers bKash, Nagad and Rocket numbers (11-digit mobile numbers) and card and bank numbers.

### Cited Findings
- `ACCOUNT_NUMBER` regex, commented "11+ digits in a row: a bKash or bank number (14.1)". `_note()` applies it after `translate(_BANGLA_DIGITS)` — [ledgers/service.py](backend/app/ledgers/service.py) lines 67 and 1468-1474
- Settlement method labels are `BKASH`, `NAGAD`, `ROCKET`, `CASH`, `BANK` and `OTHER`. Labels only; no numbers are stored — [ledgers/models.py](backend/app/ledgers/models.py) line 51
- The tours workspace docstring says it "never stores payment account numbers (SRS C3, C8)" — [tours/workspace.py](backend/app/tours/workspace.py) line 4
- Spec for `trip_bookings`:
  - Columns: `kind` (transport, stay, activity, other), `title` ≤ 120, `assignee_member_id`, `status` (TODO, BOOKED, CANCELLED), `reference` ≤ 60 (pattern-checked), `for_date` and `version`.
  - No prices, payment data or images (TM-D10).
  - `trip_checklist_items` has `member_id` (NULL means shared), `title` ≤ 120, `done_at` and `position`.
  - Writes take `expected_version`.
  — [TMB 4.4, 5.6](Docs/Backend/Tourmate-Backend.md); [TM 9.9](Docs/Features/Tourmate.md)

### Inferences
- **Shared validator.** Move `ACCOUNT_NUMBER` and `_BANGLA_DIGITS` into a shared helper, for example `app/text_guards.py` or a reuse import, and apply it to booking `title` and `reference` and checklist `title` (AC-TM-19).
- **Card numbers.** A 13 to 19 digit Luhn check could add precision, but the 11+ digits rule already covers cards.
- **Booking references.** Airline PNRs (6 letters and digits) and short train or bus ticket numbers pass, while 11+ digit runs are refused. Accept this false-positive risk, for example a long train ticket number, as the ledger does.
- **Permissions.**
  - Bookings: organisers create and delete; the assignee or an organiser updates `status`.
  - Checklist: members edit their own personal items; organisers edit shared items, and any member toggles `done` on shared items.
- **Templates.** Checklist templates wait on TM-D12; ship without templates.

### Gaps
- No existing Luhn or card-specific detector exists in the codebase.

---

## TM-F25 Places

### Takeaway
This is blocked on TM-D5. Destinations and contacts already have `latitude`/`longitude` `Numeric(9,6)` columns with range and pairing CHECKs to copy. Guide items have no coordinates. `planner/places.py` is a live Google Places search with no key configured, not a stored table.

### Cited Findings
- Coordinate CHECK pattern: `latitude BETWEEN -90 AND 90`, `(latitude IS NULL) = (longitude IS NULL)` — [models.py](backend/app/models.py) lines 187-218 and 272-293
- `planner/places.py` calls `places.googleapis.com` with `google_places_api_key` — [planner/places.py](backend/app/planner/places.py) lines 37-106
- Spec: `places` has `destination_id`, `kind`, `name_bn`, `name_en`, lat/long, provenance and `is_published`. `itinerary_items.place_id` is a nullable FK. AC-TM-15 requires places offline in the destination pack — [TMB 4.4](Docs/Backend/Tourmate-Backend.md)

### Inferences
- If TM-D5 is accepted, this needs a staff CRUD in destination admin, inclusion in the offline pack (`app/offline`), and `ItineraryItem.place_id`. Provenance columns follow the `source_type` pattern of `destination_guide_items` (0028 `PROVENANCE_TABLES`).

### Gaps
- Verified place data per destination does not exist (TM-D12-style research).

---

## TM-F26 Post-trip loop (exactly once per member)

### Takeaway
`tour.completed` is emitted once in `apply_due` on the ONGOING → COMPLETED transition, under the row lock. Exactly-once delivery per member comes from the unique `(event_id, recipient_user_id, kind)` on `notifications` plus an outbox `dedupe_key`.

### Cited Findings
- `_emit(session, "tour.completed", tour, {"member_ids": ...})` inside `apply_due` with no `dedupe_key`; the default is a random key — [service.py](backend/app/tours/service.py) line ~880; [notify/events.py](backend/app/notify/events.py)
- `events.emit(..., dedupe_key=...)` inserts with `ON CONFLICT DO NOTHING` on `dedupe_key` and returns False on a duplicate — [notify/events.py](backend/app/notify/events.py)
- Worker inserts use `on_conflict_do_nothing(constraint="uq_notifications_identity")` with `(event_id, recipient_user_id, kind)` unique — [notify/worker.py](backend/app/notify/worker.py) lines 86-133; [models.py](backend/app/models.py) lines 1233-1245
- Registry structure:
  - `TEMPLATES: dict[str, Template]`, where `Template` has the fields `title_bn`, `title_en`, `body_bn` and `body_en`, plus `variables`.
  - `RULES: tuple[Rule, ...]`, where `Rule` takes `(event_type, template_key, resolver, source, priority, route=..., email=...)`.
  - Allowlists: `RESOLVERS` (`payload_user`, `payload_users`, `captured_staff`), `ROUTES` (includes `/tours/{public_id}`, `/ledgers/{ledger_id}` and `/destinations/{destination_id}`) and `VARIABLES`.
  - `_check()` runs at import and asserts that every rule's template exists and that its resolver, priority and route are allowed.
  — [notify/registry.py](backend/app/notify/registry.py) lines 20-300
- The bilingual guarantee is structural: `Template` cannot be built without both bn and en. `worker.sync_defaults` stores bn and en `in_app` template rows for every key. `tests/test_notifications.py` iterates `registry.TEMPLATES[rule.template_key]` (line ~478) — [worker.py](backend/app/notify/worker.py) lines 136-167; [tests/test_notifications.py](backend/tests/test_notifications.py)
- Spec: one notification on `tour.completed` with three actions (settle the ledger, review places, post a field report); TourMate stores nothing. AC-TM-17 — [TM J5, 9.11, 12](Docs/Features/Tourmate.md)

### Inferences
- Add `Rule("tour.completed", "tour.post_trip", "payload_users", "member_ids", "normal", route="/tours/{public_id}")` and a `Template("tour.post_trip", bn, en, ..., ("tour",))`. Two rules on one event give two kinds, and therefore two separate notifications. Alternatively, replace the existing `tour.completed` template text with the post-trip prompt so there is one notification per member.
- Add `dedupe_key=f"tour.completed:{tour.id}"` to the emit for belt-and-braces protection.
- A notification has a single route from the allowlist, so the three deep links (ledger, review form, community composer) need a post-trip panel on `/tours/{public_id}`. The workspace view can return `post_trip: {ledger_id, destination_ids}` when `lifecycle == COMPLETED`.

### Gaps
- None material.

---

## TM-F27 Web Push

### Takeaway
Channels today are in-app (the `notifications` row plus SSE) and email (`notification_deliveries.channel` defaults to `'email'`; `send_due` is email-only). No push code exists and `pywebpush` is not a dependency. `cryptography` is present transitively through `pyjwt[crypto]`, so VAPID (ES256 JWT) and RFC 8291 aes128gcm encryption could be hand-built without new dependencies. Adding `pywebpush` is simpler. Either way, VAPID keys are needed in the environment.

### Cited Findings
- `NotificationDelivery` has a unique `(notification_id, channel)` and a `channel` column with default `email`. Statuses: queued, sending, accepted, delivered, bounced, failed_permanently, skipped and ambiguous. The worker queues a delivery only when `mode == "immediate"` — [models.py](backend/app/models.py) lines 1295-1330; [worker.py](backend/app/notify/worker.py)
- `send_due` resolves the verified email address and the provider — email-specific — [notify/delivery.py](backend/app/notify/delivery.py) lines 166-250
- Dependencies: fastapi, httpx, pillow, psycopg, pyjwt[crypto], redis, sqlalchemy and others. No pywebpush, icalendar or LLM SDK. `cryptography` is in `uv.lock` — [pyproject.toml](backend/pyproject.toml); [uv.lock](backend/uv.lock) line 485
- Spec: `push_subscriptions` has `id`, `user_id`, `endpoint`, `p256dh`, `auth` (sealed), `created_at` and `last_ok_at`. `POST/DELETE /me/push-subscriptions`. A push worker serves `tour.sos`, `tour.confirmed`, `tour.cancelled` and `tour.checkin_requested`. AC-TM-18: 30 s p95 — [TMB 4.4, 5.6, 10](Docs/Backend/Tourmate-Backend.md)

### Inferences
- **Push deliveries.** In `process_event`, for messages whose kind is in a `PUSH_KINDS` set, also insert `NotificationDelivery(channel="push")`. The `(notification_id, channel)` uniqueness already allows email plus push.
- **Sending.** Add `delivery.send_push_due` with the same claim and lease pattern. It sends to every subscription of the recipient and deletes a subscription on 404/410. With no VAPID key configured it marks the delivery `skipped` with `no_provider`, mirroring email.
- **Sealing.** Seal `auth` and `p256dh` with `fieldcrypt.seal`.
- **Key handling.** The worker runs fully in tests with a fake transport. VAPID keys are needed only for real sending.

### Gaps
- Whether the 5-second worker poll (`notify_poll_seconds`) meets 30 s p95 in production is not measured.

---

## TM-F28 Chat media and polls

### Takeaway
Reuse `app/media.py` (the intent, then quarantine PUT, then `complete_upload`, which re-encodes images to WebP without EXIF and strips MP4 metadata boxes) with a tour-scoped prefix. `chat_messages.kind` must be extended beyond `('TEXT','SYSTEM','ANNOUNCEMENT')`. VUI says images up to 10 MB, while `media.py` caps images at 8 MB.

### Cited Findings
- `media.py`: `IMAGE_MAX_BYTES = 8 MB`, `VIDEO_MAX_BYTES = 50 MB`, `VIDEO_MAX_MS = 60_000`, `IMAGE_TYPES` (jpeg, png, webp), mp4 only. Functions: `process_image`, `check_and_strip_video`, `create_intent`, `complete_upload` and `purge_abandoned`. They are tied to `Review`/`ReviewMedia` and moderator approval — [media.py](backend/app/media.py)
- Buckets: `MEDIA_BUCKET = "review-media"` (50 MB; jpeg/png/webp/mp4) — [storage.py](backend/app/storage.py) lines 24-26
- VUI 14.3: photos up to 10 MB, videos up to 60 s and 50 MB, resumable upload, a placeholder until processed, and low-data mode loads on tap — [VUI 14.3](Docs/Features/Verified%20Users%20Interface.md)
- `ck_chat_messages_kind IN ('TEXT','SYSTEM','ANNOUNCEMENT')` — [tours/models.py](backend/app/tours/models.py) line 329

### Inferences
- **Media.** Generalise `process_image` and `check_and_strip_video`; they are pure functions and reusable as they are. Add a `chat_media` table (`tour_id`, `message seq/id`, `kind`, `state`, `object_key` under `tours/{tour_id}/quarantine|processed/`). Approval is automatic after the checks; there is no moderator gate in chat, and reports hold the content. Add message kinds `MEDIA` and `POLL`. Short-lived signed URLs are issued to members only. Purge media at archive together with chat (`apply_due`).
- **Polls.** Chat polls can reuse the TM-F22 poll tables with `kind='CHOICE'`.
- **Discrepancy.** Decide between 8 MB and 10 MB.

### Gaps
- Resumable uploads (tus) through Supabase signed URLs have not been verified in code.

---

## TM-F29 AI assistant

### Takeaway
This needs an LLM provider and TM-D6. Tools would wrap `planner.service.calculate`, `planner.service.options` and `planner.service.destinations`, and the destination advisories reads. No LLM SDK is present.

### Cited Findings
- Constraints: drafts only; prices only from planner tool calls; no other members' personal data; sources and dates shown; bn/en — [TM 9.12](Docs/Features/Tourmate.md)
- The planner exposes `options(session, destination_id)`, `destinations(session)` and `rules_summary()` — [planner/service.py](backend/app/planner/service.py) lines 218-365

### Inferences
- Defer it. If it is built, use a server-side provider adapter behind a `tours_ai` flag that returns proposals the client saves through the normal itinerary routes.

### Gaps
- No provider, cost ceiling or data policy has been decided.

---

## TM-F30 Hosted tours and TM-F31 Booking links

### Takeaway
F30 waits for the Vendors module (TM-D9); there is no code. For F31 the doc recommends a provider list as data with https-only validation, after the providers are verified. It can be scaffolded as a staff-maintained table with no seeded providers.

### Cited Findings
- F31 completion: "Links validated as https"; dependencies TM-D9 and TM-D12 — [TMB 15](Docs/Backend/Tourmate-Backend.md)
- An https validator exists in `planner/places.py` `_https()` — [planner/places.py](backend/app/planner/places.py) line 129

### Inferences
- Do not invent provider names; leave the provider list empty until it is verified.

### Gaps
- There is no verified provider list (TM-D9, TM-D12).

---

## TM-F32 Calendar export (.ics)

### Takeaway
No .ics or `text/calendar` code exists, and no icalendar dependency is present. A hand-written RFC 5545 generator is small. Asia/Dhaka helpers already exist (`get_settings().display_tz`, `policy.start_instant`).

### Cited Findings
- No matches for `vcalendar` or `text/calendar` in `backend/app` (grep).
- `start_instant(day)` returns Dhaka midnight as UTC; `dhaka_today()`; `display_tz` from config — [policy.py](backend/app/tours/policy.py)
- `GET /tours/{id}/calendar.ics` returns `text/calendar`; AC-TM-20 requires valid .ics in Asia/Dhaka time — [TMB 5.6](Docs/Backend/Tourmate-Backend.md); [TM 12](Docs/Features/Tourmate.md)
- `ItineraryItem` has `day` (1-31) and `starts_at` (time) — [tours/models.py](backend/app/tours/models.py) lines 364-382

### Inferences
- **Events.** One all-day VEVENT (`DTSTART;VALUE=DATE` = start, `DTEND;VALUE=DATE` = end + 1). Timed itinerary items become `DTSTART;TZID=Asia/Dhaka:YYYYMMDDTHHMMSS` with a VTIMEZONE block (Asia/Dhaka is fixed +0600 with no DST). The alternative is converting to UTC `Z` form.
- **Format details.** UIDs are `{item_id}@abhijatri`. Escape `, ; \` and newlines. Fold lines at 75 octets and use CRLF.
- **Access and privacy.** Members only (404 otherwise), `Cache-Control: no-store`. Exclude safety data and meeting-point personal data.

### Gaps
- None.
