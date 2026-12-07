# Abhijatri test cases (register)

> **Generated file, do not edit by hand.** Every local test run updates it (`tools/test-records/`). To change a description, change the test: the first line of its docstring, otherwise its name. The run-by-run history is in [Test-Runs.md](Test-Runs.md).

**Last updated:** 2 Dec 2026 23:21 (Dhaka), run R0006.

**How to read it.** Each automated test case has a stable ID: suite (`BE` backend, `FE` member app, `ST` staff app), test file, number. IDs are never reused; a deleted test moves to section 4 with its removal date. *Last result* is from the most recent run that included the test. `× n` means a parametrised test that runs n cases. *Type* `integration` needs PostgreSQL (`TEST_DATABASE_URL`); without it those tests are skipped.

## 1. Summary

| Suite | Command | Test files | Test cases | Last run | Result |
|---|---|---|---|---|---|
| Backend API (pytest) | `cd backend && uv run pytest` | 55 | 695 | R0006, 2 Dec 2026 23:21 | PASSED: 496 passed · 0 failed · 1 skipped · 0 errors |
| Member app (Vitest) | `cd frontend && npm test` | 27 | 261 | R0005, 2 Dec 2026 23:20 | PASSED: 262 passed · 0 failed · 0 skipped · 0 errors |
| Staff app (Vitest) | `cd staff && npm test` | 3 | 46 | R0001, 2 Dec 2026 22:32 | PASSED: 46 passed · 0 failed · 0 skipped · 0 errors |

## 2. Automated test suites

### 2.1 Backend API (pytest)

Run with `cd backend && uv run pytest` (folder `backend/`).

| Suite ID | Test file | What it covers | Cases | Last results |
|---|---|---|---|---|
| [BE-ABUSE](#be-abuse) | `backend/tests/test_abuse.py` | Durable counters, limits, pending ceilings, kill switch and the submission order (PF 14). | 25 | 25 pass |
| [BE-ADMIN](#be-admin) | `backend/tests/test_admin.py` | Staff API (Moderation-Dashboard-Specification 14; Gantt R10 and R11) against real PostgreSQL. | 27 | 27 pass |
| [BE-API-HTTP](#be-api-http) | `backend/tests/test_api_http.py` | HTTP-level behaviour: guardrails, error fallbacks, rate limits and receipt rotation. | 8 | 8 pass |
| [BE-AUDIT-ADDITIONS](#be-audit-additions) | `backend/tests/test_audit_additions.py` | Regression tests from the Security & QA audit of 21 Oct 2026 (section 6) and its fixes F-06, F-09. | 9 | 9 pass |
| [BE-AUDIT-LOG](#be-audit-log) | `backend/tests/test_audit_log.py` | R11 audit log (Moderation spec 6.6, 12.6; Review.md 5.4): immutability, search and paging, the action | 21 | 21 pass |
| [BE-AUTH](#be-auth) | `backend/tests/test_auth.py` | Member authentication (Gantt R04, API.md 5.17) against a fake Auth provider. | 39 | 38 pass, 1 skip |
| [BE-BOOTSTRAP-ADMIN](#be-bootstrap-admin) | `backend/tests/test_bootstrap_admin.py` | The bootstrap command (Platform Foundation 8.4). | 4 | 4 pass |
| [BE-BREACH](#be-breach) | `backend/tests/test_breach.py` | The leaked-password check: k-anonymity, fail-open behaviour and the two routes that set a password. | 12 | 12 pass |
| [BE-CASES](#be-cases) | `backend/tests/test_cases.py` | Verification, enforcement, appeals, notifications and retention (Moderation spec 6.2 to 6.7, 10, 11, 14). | 17 | 17 pass |
| [BE-CATEGORY-RATINGS](#be-category-ratings) | `backend/tests/test_category_ratings.py` | Seven category ratings (Review.md 3.1, amendment A2): validation, storage and aggregates. | 12 | 12 pass |
| [BE-CLIENT-ADDRESS](#be-client-address) | `backend/tests/test_client_address.py` | The trusted client address is derived in one place and cannot be forged (PF 14.2). | 11 | 11 pass |
| [BE-CONFIG](#be-config) | `backend/tests/test_config.py` |  | 10 | 10 pass |
| [BE-DESTINATION-HTTP](#be-destination-http) | `backend/tests/test_destination_http.py` | HTTP behaviour of the public destination routes that needs no database. | 5 | 5 pass |
| [BE-DESTINATION-POSTGRES](#be-destination-postgres) | `backend/tests/test_destination_postgres.py` | Destination, advisory and contact services against real PostgreSQL. | 11 | 11 pass |
| [BE-DESTINATION-UNIT](#be-destination-unit) | `backend/tests/test_destination_unit.py` | Pure-logic tests for destination services: advisory freshness, cursors, cache helpers. | 10 | 10 pass |
| [BE-DOCS-SCHEMA](#be-docs-schema) | `backend/tests/test_docs_schema.py` |  | 1 | 1 pass |
| [BE-ERRORS](#be-errors) | `backend/tests/test_errors.py` | The standard error body (Docs/api/API.md section 2) on every failure path. | 12 | 12 pass |
| [BE-GMAIL-PROVIDER](#be-gmail-provider) | `backend/tests/test_gmail_provider.py` | The Gmail API provider (EMAIL_PROVIDER=gmail), against a fake Google endpoint. | 4 | 4 pass |
| [BE-GUEST-TAG](#be-guest-tag) | `backend/tests/test_guest_tag.py` | The guest tag (Guest-Identity-and-Visits 3.1, tests "Tag parity" and "Tag from server only"). | 5 | 5 pass |
| [BE-GUEST-VISITS](#be-guest-visits) | `backend/tests/test_guest_visits.py` | Visit counting (Guest-Identity-and-Visits 4, 5 and 8): Redis day counters, nothing about who. | 16 | 16 pass |
| [BE-IDEMPOTENCY-POSTGRES](#be-idempotency-postgres) | `backend/tests/test_idempotency_postgres.py` | R16: Idempotency-Key replay on PostgreSQL (API.md section 3, Gantt R16 acceptance: | 24 | 24 pass |
| [BE-IDEMPOTENCY-UNIT](#be-idempotency-unit) | `backend/tests/test_idempotency_unit.py` | R16 and B6 without a database: key parsing, fingerprints, scopes and pooler settings. | 14 | 14 pass |
| [BE-LOG-REDACTION](#be-log-redaction) | `backend/tests/test_log_redaction.py` | The log filter keeps guest tags and receipts out of log output (Guest-Identity-and-Visits 6). | 2 | 2 pass |
| [BE-MEDIA](#be-media) | `backend/tests/test_media.py` | Member reviews with photos and videos (Review.md 3.3 and 8; amendment A4 without transcoding). | 12 | 12 pass |
| [BE-MODERATION-ACTIONS](#be-moderation-actions) | `backend/tests/test_moderation_actions.py` | R11 moderation actions (Review.md 5.4; Moderation spec 11.1, P-00, P-03, P-06): hide pending a decision, a | 40 | 40 pass |
| [BE-NOTIFICATIONS](#be-notifications) | `backend/tests/test_notifications.py` | Notification system v1.1 (Docs/Notification-Documentation.md): acceptance list (section 14) and | 26 | 26 pass |
| [BE-OPENAPI-CONTRACT](#be-openapi-contract) | `backend/tests/test_openapi_contract.py` |  | 2 | 2 pass |
| [BE-OPS](#be-ops) | `backend/tests/test_ops.py` | System Monitoring Dashboard API (System-Monitoring-Dashboard 11). | 20 | 20 pass |
| [BE-PACK-HTTP](#be-pack-http) | `backend/tests/test_pack_http.py` | HTTP behaviour of the R14 pack routes that needs no database. | 8 | 8 pass |
| [BE-PACK-POSTGRES](#be-pack-postgres) | `backend/tests/test_pack_postgres.py` | R14 offline packs against real PostgreSQL: contract, versioning, freshness, privacy and concurrency. | 19 | 19 pass |
| [BE-PACK-UNIT](#be-pack-unit) | `backend/tests/test_pack_unit.py` | R14 offline packs: canonical hashing, versioning rules and freshness arithmetic (no database). | 18 | 18 pass |
| [BE-PLANNER-ADMIN](#be-planner-admin) | `backend/tests/test_planner_admin.py` | E10: staff maintenance of prices, season dates and advisories (Docs/api/API.md 5.24.4). | 10 | 10 pass |
| [BE-PLANNER-ENGINE](#be-planner-engine) | `backend/tests/test_planner_engine.py` | E07: the rule engine (app/planner/engine.py) reproduces the frozen hand examples and the spec decisions. | 12 | 12 pass |
| [BE-PLANNER-HTTP](#be-planner-http) | `backend/tests/test_planner_http.py` | E07: the public planner API (Docs/api/API.md 5.24.1 and 5.24.2). Test IDs PLN-E07-20 to PLN-E07-34. | 15 | 15 pass |
| [BE-PLANNER-RULES](#be-planner-rules) | `backend/tests/test_planner_rules.py` | E01: the frozen cost-planner rules (Features/Cost-Planner.md) agree with the code and the hand examples. | 7 | 7 pass |
| [BE-PLANNER-SEED](#be-planner-seed) | `backend/tests/test_planner_seed.py` | E02 to E05 support: planner seed files, the loader, and the demo data. Test IDs PLN-SEED-01 to PLN-SEED-07. | 8 | 8 pass |
| [BE-PLANNER-VALIDATION](#be-planner-validation) | `backend/tests/test_planner_validation.py` | E11/E12: the accuracy metrics of Features/Cost-Planner.md 14 (app/planner/validation.py). PLN-VAL-01 to 03. | 3 | 3 pass |
| [BE-RATING-EXCLUSION](#be-rating-exclusion) | `backend/tests/test_rating_exclusion.py` | R08: who counts towards a rating, and the Bayesian score (Review.md 6.1, 6.4; Gantt R08). | 23 | 23 pass |
| [BE-RATING-INTEGRITY](#be-rating-integrity) | `backend/tests/test_rating_integrity.py` | R08: verification revoked for abuse, nightly reconciliation with audited repair, and the semester | 19 | 19 pass |
| [BE-RECEIPTS](#be-receipts) | `backend/tests/test_receipts.py` | Client-generated receipts, the keyring, and the receipt endpoints (API.md 5.1 to 5.4). | 21 | 21 pass |
| [BE-REPORTS](#be-reports) | `backend/tests/test_reports.py` | R11 review reporting (Review.md 5.4, 9.2): the nine reasons, member reports and their limits, anonymous reports | 29 | 29 pass |
| [BE-RESET-MFA](#be-reset-mfa) | `backend/tests/test_reset_mfa.py` | The operator command that removes a lost authenticator (app/jobs/reset_mfa.py). | 2 | 2 pass |
| [BE-RESTRICTIONS](#be-restrictions) | `backend/tests/test_restrictions.py` | R11 restrictions and sanction expiry (Moderation spec 6.4, P-01), the access matrix of the new routes, and the | 17 | 17 pass |
| [BE-REVIEW-CRUD](#be-review-crud) | `backend/tests/test_review_crud.py` | R07: edit an unpublished review, owner reads, member history, member withdraw, guest appeal, | 17 | 17 pass |
| [BE-REVIEW-PARAMETERS](#be-review-parameters) | `backend/tests/test_review_parameters.py` | `GET /review-parameters` publishes exactly the rules `GuestReviewCreate` enforces. | 5 | 5 pass |
| [BE-REVIEW-POSTGRES](#be-review-postgres) | `backend/tests/test_review_postgres.py` |  | 4 | 4 pass |
| [BE-REVIEW-UNIT](#be-review-unit) | `backend/tests/test_review_unit.py` |  | 5 | 5 pass |
| [BE-RLS](#be-rls) | `backend/tests/test_rls.py` |  | 1 | 1 skip |
| [BE-SEED-CONTENT](#be-seed-content) | `backend/tests/test_seed_content.py` | The destination seed content satisfies the database constraints and PF 17 provenance rules. | 4 | 4 pass |
| [BE-SMTP-PROVIDER](#be-smtp-provider) | `backend/tests/test_smtp_provider.py` | The SMTP email provider (Gmail and others), against a fake SMTP server. | 4 | 4 pass |
| [BE-STAFF-SITE](#be-staff-site) | `backend/tests/test_staff_site.py` | The staff dashboard served at /staff, and the same-host exemption in the Origin check. | 3 | 3 pass |
| [BE-TOURS](#be-tours) | `backend/tests/test_tours.py` | Tours P0/P1 acceptance paths against real PostgreSQL. | 7 | 7 pass |
| [BE-TRIP-BRIEFS](#be-trip-briefs) | `backend/tests/test_trip_briefs.py` | E09: Saved Trip Briefs (Docs/api/API.md 5.24.3). Test IDs PLN-E09-01 to PLN-E09-10. | 10 | 10 pass |
| [BE-TURNSTILE](#be-turnstile) | `backend/tests/test_turnstile.py` | Server-side Turnstile validation against a mocked siteverify endpoint (PF 14.1). | 8 | 8 pass |
| [BE-VERIFICATION-APPLICATION](#be-verification-application) | `backend/tests/test_verification_application.py` | The Verified Member application (Features/Verified user sign-up form.md): acceptance criteria VF-01 to VF-11 | 17 | 17 pass |

#### BE-ABUSE

`backend/tests/test_abuse.py`: Durable counters, limits, pending ceilings, kill switch and the submission order (PF 14).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-ABUSE-001 | Hit counts and reports retry after only over the limit | `test_hit_counts_and_reports_retry_after_only_over_the_limit` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-002 | Window rollover and key isolation | `test_window_rollover_and_key_isolation` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-003 | Concurrent hits are all counted exactly once | `test_concurrent_hits_are_all_counted_exactly_once` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-004 | Purge removes only old windows | `test_purge_removes_only_old_windows` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-005 | Hit purges old windows relative to its own clock | `test_hit_purges_old_windows_relative_to_its_own_clock` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-006 | Third new draft per scope passes and the fourth is rate limited | `test_third_new_draft_per_scope_passes_and_the_fourth_is_rate_limited` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-007 | Recovering a duplicate is free of counters and challenges | `test_recovering_a_duplicate_is_free_of_counters_and_challenges` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-008 | Recovery still works after the scope limit is reached | `test_recovery_still_works_after_the_scope_limit_is_reached` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-009 | Network hourly limit is per trusted address | `test_network_hourly_limit_is_per_trusted_address` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-010 | Forged left most address does not evade the network limit | `test_forged_left_most_address_does_not_evade_the_network_limit` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-011 | Network daily limit | `test_network_daily_limit` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-012 | Attempts are counted even when the business transaction fails | `test_attempts_are_counted_even_when_the_business_transaction_fails` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-013 | Invalid receipt is rejected before anything is counted or challenged | `test_invalid_receipt_is_rejected_before_anything_is_counted_or_challenged` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-014 | Challenge runs once per new draft with the review action | `test_challenge_runs_once_per_new_draft_with_the_review_action` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-015 | Failed challenge creates nothing and counts nothing | `test_failed_challenge_creates_nothing_and_counts_nothing` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-016 | Per destination pending ceiling pauses only that destination | `test_per_destination_pending_ceiling_pauses_only_that_destination` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-017 | Total pending ceiling pauses every destination | `test_total_pending_ceiling_pauses_every_destination` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-018 | Alert is logged at eighty percent | `test_alert_is_logged_at_eighty_percent` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-019 | Emergency switch pauses new guest writes but not reads or recovery | `test_emergency_switch_pauses_new_guest_writes_but_not_reads_or_recovery` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-020 | Per receipt hourly limit | `test_per_receipt_hourly_limit` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-021 | Per network hourly limit across different receipts | `test_per_network_hourly_limit_across_different_receipts` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-022 | Repeated failures trigger a progressive block even for the right receipt | `test_repeated_failures_trigger_a_progressive_block_even_for_the_right_receipt` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-023 | Failures against one receipt block it for every network | `test_failures_against_one_receipt_block_it_for_every_network` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-024 | Withdraw shares the receipt protections | `test_withdraw_shares_the_receipt_protections` | integration | 2 Dec 2026 | pass |
| BE-ABUSE-025 | In memory prefilter still caps bursts | `test_in_memory_prefilter_still_caps_bursts` | integration | 2 Dec 2026 | pass |

#### BE-ADMIN

`backend/tests/test_admin.py`: Staff API (Moderation-Dashboard-Specification 14; Gantt R10 and R11) against real PostgreSQL.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-ADMIN-001 | Staff routes are hidden from members and the public | `test_staff_routes_are_hidden_from_members_and_the_public` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-002 | A moderator without totp cannot use staff routes | `test_a_moderator_without_totp_cannot_use_staff_routes` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-003 | The database allows one active role per user | `test_the_database_allows_one_active_role_per_user` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-004 | Changing a role replaces it and is audited | `test_changing_a_role_replaces_it_and_is_audited` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-005 | Role changes need a superadmin and a recent password check | `test_role_changes_need_a_superadmin_and_a_recent_password_check` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-006 | Denied attempts are audited | `test_denied_attempts_are_audited` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-007 | The last superadmin cannot be removed | `test_the_last_superadmin_cannot_be_removed` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-008 | Two superadmins cannot remove each other at once | `test_two_superadmins_cannot_remove_each_other_at_once` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-009 | New reviews are queued and the queue shows content without leaking leases | `test_new_reviews_are_queued_and_the_queue_shows_content_without_leaking_leases` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-010 | Only one staff member can hold a task | `test_only_one_staff_member_can_hold_a_task` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-011 | Simultaneous claims produce one lease | `test_simultaneous_claims_produce_one_lease` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-012 | An expired lease can be taken over and the old holder is told to reload | `test_an_expired_lease_can_be_taken_over_and_the_old_holder_is_told_to_reload` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-013 | Heartbeat extends and release frees the task | `test_heartbeat_extends_and_release_frees_the_task` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-014 | A stale tab cannot decide a task that was escalated | `test_a_stale_tab_cannot_decide_a_task_that_was_escalated` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-015 | A decision writes action audit and outbox together | `test_a_decision_writes_action_audit_and_outbox_together` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-016 | A stale version is a conflict and changes nothing | `test_a_stale_version_is_a_conflict_and_changes_nothing` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-017 | An invalid transition is 422 and the lease survives | `test_an_invalid_transition_is_422_and_the_lease_survives` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-018 | A decision without the lease of that task is refused | `test_a_decision_without_the_lease_of_that_task_is_refused` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-019 | A retry with the same key returns the original result | `test_a_retry_with_the_same_key_returns_the_original_result` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-020 | Bulk decisions report each item | `test_bulk_decisions_report_each_item` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-021 | Withdrawing a pending review removes it from the queue | `test_withdrawing_a_pending_review_removes_it_from_the_queue` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-022 | Report to decision flow | `test_report_to_decision_flow` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-023 | A superadmin can find accounts by email | `test_a_superadmin_can_find_accounts_by_email` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-024 | Reports have rules | `test_reports_have_rules` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-025 | Audit events are append only and findable by id | `test_audit_events_are_append_only_and_findable_by_id` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-026 | The audit log has no secrets | `test_the_audit_log_has_no_secrets` | integration | 2 Dec 2026 | pass |
| BE-ADMIN-027 | Monitoring summary counts the queue | `test_monitoring_summary_counts_the_queue` | integration | 2 Dec 2026 | pass |

#### BE-API-HTTP

`backend/tests/test_api_http.py`: HTTP-level behaviour: guardrails, error fallbacks, rate limits and receipt rotation.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-API-HTTP-001 | Responses carry request id and security headers | `test_responses_carry_request_id_and_security_headers` | unit | 2 Dec 2026 | pass |
| BE-API-HTTP-002 | Oversized body is rejected before parsing | `test_oversized_body_is_rejected_before_parsing` | unit | 2 Dec 2026 | pass |
| BE-API-HTTP-003 | Staff endpoints refuse the test header by default | `test_staff_endpoints_refuse_the_test_header_by_default` | unit | 2 Dec 2026 | pass |
| BE-API-HTTP-004 | Unknown moderation decision is a 422 | `test_unknown_moderation_decision_is_a_422` | unit | 2 Dec 2026 | pass |
| BE-API-HTTP-005 | Invalid cursor and limit are 422 | `test_invalid_cursor_and_limit_are_422` | unit | 2 Dec 2026 | pass |
| BE-API-HTTP-006 | Database outage becomes 503 with retry after | `test_database_outage_becomes_503_with_retry_after` | unit | 2 Dec 2026 | pass |
| BE-API-HTTP-007 | Unexpected error is a generic 500 without internals | `test_unexpected_error_is_a_generic_500_without_internals` | unit | 2 Dec 2026 | pass |
| BE-API-HTTP-008 | Slow request times out with 504 | `test_slow_request_times_out_with_504` | unit | 2 Dec 2026 | pass |

#### BE-AUDIT-ADDITIONS

`backend/tests/test_audit_additions.py`: Regression tests from the Security & QA audit of 21 Oct 2026 (section 6) and its fixes F-06, F-09.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-AUDIT-ADDITIONS-001 | Well formed random receipts are accepted | `test_well_formed_random_receipts_are_accepted` | unit | 2 Dec 2026 | pass |
| BE-AUDIT-ADDITIONS-002 | Malformed or weak receipts are rejected × 7 | `test_malformed_or_weak_receipts_are_rejected` | unit | 2 Dec 2026 | pass |
| BE-AUDIT-ADDITIONS-003 | Language negotiation fails safe to bangla × 10 | `test_language_negotiation_fails_safe_to_bangla` | unit | 2 Dec 2026 | pass |
| BE-AUDIT-ADDITIONS-004 | Ipv6 addresses in one 64 share a key | `test_ipv6_addresses_in_one_64_share_a_key` | unit | 2 Dec 2026 | pass |
| BE-AUDIT-ADDITIONS-005 | Address parsing × 5 | `test_address_parsing` | unit | 2 Dec 2026 | pass |
| BE-AUDIT-ADDITIONS-006 | Oversized content length 413 carries every header | `test_oversized_content_length_413_carries_every_header` | unit | 2 Dec 2026 | pass |
| BE-AUDIT-ADDITIONS-007 | Oversized streamed body 413 carries every header | `test_oversized_streamed_body_413_carries_every_header` | unit | 2 Dec 2026 | pass |
| BE-AUDIT-ADDITIONS-008 | Normal and not found responses carry the csp | `test_normal_and_not_found_responses_carry_the_csp` | unit | 2 Dec 2026 | pass |
| BE-AUDIT-ADDITIONS-009 | Interactive docs are left without the csp | `test_interactive_docs_are_left_without_the_csp` | unit | 2 Dec 2026 | pass |

#### BE-AUDIT-LOG

`backend/tests/test_audit_log.py`: R11 audit log (Moderation spec 6.6, 12.6; Review.md 5.4): immutability, search and paging, the action

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-AUDIT-LOG-001 | The decision history is append only like the audit log | `test_the_decision_history_is_append_only_like_the_audit_log` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-002 | Audit events refuse update delete and truncate | `test_audit_events_refuse_update_delete_and_truncate` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-003 | Every action family is listed and denials are always known | `test_every_action_family_is_listed_and_denials_are_always_known` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-004 | An unlisted action fails in the suite and only warns in production | `test_an_unlisted_action_fails_in_the_suite_and_only_warns_in_production` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-005 | The catalogue endpoint lists actions for staff only | `test_the_catalogue_endpoint_lists_actions_for_staff_only` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-006 | Paging never skips or repeats rows that share a timestamp | `test_paging_never_skips_or_repeats_rows_that_share_a_timestamp` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-007 | Each filter alone and combined | `test_each_filter_alone_and_combined` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-008 | Date range includes from and excludes to | `test_date_range_includes_from_and_excludes_to` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-009 | Limit must be between one and one hundred × 3 | `test_limit_must_be_between_one_and_one_hundred` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-010 | A bad cursor is refused × 4 | `test_a_bad_cursor_is_refused` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-011 | The older before parameter still works | `test_the_older_before_parameter_still_works` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-012 | One event by id and unknown ids | `test_one_event_by_id_and_unknown_ids` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-013 | The log is for staff only | `test_the_log_is_for_staff_only` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-014 | A superadmin exports csv and the export is itself audited | `test_a_superadmin_exports_csv_and_the_export_is_itself_audited` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-015 | An export stops at the cap and says so | `test_an_export_stops_at_the_cap_and_says_so` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-016 | Export cells cannot run as spreadsheet formulas × 5 | `test_export_cells_cannot_run_as_spreadsheet_formulas` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-017 | A moderator cannot export and the attempt is audited | `test_a_moderator_cannot_export_and_the_attempt_is_audited` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-018 | An export with inverted dates is refused and not audited | `test_an_export_with_inverted_dates_is_refused_and_not_audited` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-019 | Every state changing staff and report route has a stated audit trail | `test_every_state_changing_staff_and_report_route_has_a_stated_audit_trail` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-020 | Every listed action is written somewhere in the code | `test_every_listed_action_is_written_somewhere_in_the_code` | integration | 2 Dec 2026 | pass |
| BE-AUDIT-LOG-021 | The new actions never write secrets or personal data | `test_the_new_actions_never_write_secrets_or_personal_data` | integration | 2 Dec 2026 | pass |

#### BE-AUTH

`backend/tests/test_auth.py`: Member authentication (Gantt R04, API.md 5.17) against a fake Auth provider.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-AUTH-001 | Every route is 501 until the provider is configured | `test_every_route_is_501_until_the_provider_is_configured` | unit | 2 Dec 2026 | skip |
| BE-AUTH-002 | Register answers the same for new and existing addresses | `test_register_answers_the_same_for_new_and_existing_addresses` | integration | 2 Dec 2026 | pass |
| BE-AUTH-003 | Register rejects invalid input with field errors × 4 | `test_register_rejects_invalid_input_with_field_errors` | integration | 2 Dec 2026 | pass |
| BE-AUTH-004 | Register refuses reserved and look alike names × 6 | `test_register_refuses_reserved_and_look_alike_names` | integration | 2 Dec 2026 | pass |
| BE-AUTH-005 | Register rejects unknown fields | `test_register_rejects_unknown_fields` | integration | 2 Dec 2026 | pass |
| BE-AUTH-006 | Register is limited per network | `test_register_is_limited_per_network` | integration | 2 Dec 2026 | pass |
| BE-AUTH-007 | Verify email confirms without creating a session | `test_verify_email_confirms_without_creating_a_session` | integration | 2 Dec 2026 | pass |
| BE-AUTH-008 | Verify email rejects a used or wrong link | `test_verify_email_rejects_a_used_or_wrong_link` | integration | 2 Dec 2026 | pass |
| BE-AUTH-009 | Login sets httponly cookies and never returns a token | `test_login_sets_httponly_cookies_and_never_returns_a_token` | integration | 2 Dec 2026 | pass |
| BE-AUTH-010 | Login failures look alike and are throttled | `test_login_failures_look_alike_and_are_throttled` | integration | 2 Dec 2026 | pass |
| BE-AUTH-011 | Unverified email is reported only after the right password | `test_unverified_email_is_reported_only_after_the_right_password` | integration | 2 Dec 2026 | pass |
| BE-AUTH-012 | A disabled account cannot sign in or use a session | `test_a_disabled_account_cannot_sign_in_or_use_a_session` | integration | 2 Dec 2026 | pass |
| BE-AUTH-013 | Session is anonymous without cookies and never a 401 | `test_session_is_anonymous_without_cookies_and_never_a_401` | integration | 2 Dec 2026 | pass |
| BE-AUTH-014 | Session refreshes an expired access token once | `test_session_refreshes_an_expired_access_token_once` | integration | 2 Dec 2026 | pass |
| BE-AUTH-015 | A tampered or foreign token is not a session | `test_a_tampered_or_foreign_token_is_not_a_session` | integration | 2 Dec 2026 | pass |
| BE-AUTH-016 | Csrf origin and logout | `test_csrf_origin_and_logout` | integration | 2 Dec 2026 | pass |
| BE-AUTH-017 | A csrf token belongs to one session | `test_a_csrf_token_belongs_to_one_session` | integration | 2 Dec 2026 | pass |
| BE-AUTH-018 | Csrf endpoint needs a session | `test_csrf_endpoint_needs_a_session` | integration | 2 Dec 2026 | pass |
| BE-AUTH-019 | Reset request is identical for known and unknown addresses | `test_reset_request_is_identical_for_known_and_unknown_addresses` | integration | 2 Dec 2026 | pass |
| BE-AUTH-020 | Reset request is limited per address | `test_reset_request_is_limited_per_address` | integration | 2 Dec 2026 | pass |
| BE-AUTH-021 | Reset confirm checks the password before spending the link | `test_reset_confirm_checks_the_password_before_spending_the_link` | integration | 2 Dec 2026 | pass |
| BE-AUTH-022 | Reset to the same password says so | `test_reset_to_the_same_password_says_so` | integration | 2 Dec 2026 | pass |
| BE-AUTH-023 | A member is counted once per dhaka day | `test_a_member_is_counted_once_per_dhaka_day` | integration | 2 Dec 2026 | pass |
| BE-AUTH-024 | Staff routes hide from members and demand totp | `test_staff_routes_hide_from_members_and_demand_totp` | integration | 2 Dec 2026 | pass |
| BE-AUTH-025 | A revoked role loses access even with a valid token | `test_a_revoked_role_loses_access_even_with_a_valid_token` | integration | 2 Dec 2026 | pass |
| BE-AUTH-026 | Staff writes need a csrf token | `test_staff_writes_need_a_csrf_token` | integration | 2 Dec 2026 | pass |
| BE-AUTH-027 | A superadmin session ends after inactivity | `test_a_superadmin_session_ends_after_inactivity` | integration | 2 Dec 2026 | pass |
| BE-AUTH-028 | Mfa enroll verify and reauth | `test_mfa_enroll_verify_and_reauth` | integration | 2 Dec 2026 | pass |
| BE-AUTH-029 | Recent authentication window | `test_recent_authentication_window` | unit | 2 Dec 2026 | pass |
| BE-AUTH-030 | Token verification rejects expiry audience and algorithm confusion | `test_token_verification_rejects_expiry_audience_and_algorithm_confusion` | unit | 2 Dec 2026 | pass |
| BE-AUTH-031 | Validators | `test_validators` | unit | 2 Dec 2026 | pass |
| BE-AUTH-032 | Skip verification creates a confirmed account without email | `test_skip_verification_creates_a_confirmed_account_without_email` | integration | 2 Dec 2026 | pass |
| BE-AUTH-033 | App mode sends the verification email itself | `test_app_mode_sends_the_verification_email_itself` | integration | 2 Dec 2026 | pass |
| BE-AUTH-034 | App mode answers the same for existing and unknown addresses | `test_app_mode_answers_the_same_for_existing_and_unknown_addresses` | integration | 2 Dec 2026 | pass |
| BE-AUTH-035 | Signing up with a taken address tells the owner by email | `test_signing_up_with_a_taken_address_tells_the_owner_by_email` | integration | 2 Dec 2026 | pass |
| BE-AUTH-036 | The taken address notice is limited per day and silently | `test_the_taken_address_notice_is_limited_per_day_and_silently` | integration | 2 Dec 2026 | pass |
| BE-AUTH-037 | Supabase mode sends no notice from this api | `test_supabase_mode_sends_no_notice_from_this_api` | integration | 2 Dec 2026 | pass |
| BE-AUTH-038 | App mode resend keeps the password | `test_app_mode_resend_keeps_the_password` | integration | 2 Dec 2026 | pass |
| BE-AUTH-039 | App mode reset link changes the password | `test_app_mode_reset_link_changes_the_password` | integration | 2 Dec 2026 | pass |

#### BE-BOOTSTRAP-ADMIN

`backend/tests/test_bootstrap_admin.py`: The bootstrap command (Platform Foundation 8.4).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-BOOTSTRAP-ADMIN-001 | It promotes a verified account once and audits it | `test_it_promotes_a_verified_account_once_and_audits_it` | integration | 2 Dec 2026 | pass |
| BE-BOOTSTRAP-ADMIN-002 | It refuses when a superadmin already exists | `test_it_refuses_when_a_superadmin_already_exists` | integration | 2 Dec 2026 | pass |
| BE-BOOTSTRAP-ADMIN-003 | It refuses unknown or unverified accounts | `test_it_refuses_unknown_or_unverified_accounts` | integration | 2 Dec 2026 | pass |
| BE-BOOTSTRAP-ADMIN-004 | A wrong confirmation cancels | `test_a_wrong_confirmation_cancels` | integration | 2 Dec 2026 | pass |

#### BE-BREACH

`backend/tests/test_breach.py`: The leaked-password check: k-anonymity, fail-open behaviour and the two routes that set a password.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-BREACH-001 | A listed password is breached | `test_a_listed_password_is_breached` | unit | 2 Dec 2026 | pass |
| BE-BREACH-002 | An unlisted password is not breached | `test_an_unlisted_password_is_not_breached` | unit | 2 Dec 2026 | pass |
| BE-BREACH-003 | A padding line with a zero count never matches | `test_a_padding_line_with_a_zero_count_never_matches` | unit | 2 Dec 2026 | pass |
| BE-BREACH-004 | Lower case suffixes still match | `test_lower_case_suffixes_still_match` | unit | 2 Dec 2026 | pass |
| BE-BREACH-005 | Only the five character prefix leaves the server | `test_only_the_five_character_prefix_leaves_the_server` | unit | 2 Dec 2026 | pass |
| BE-BREACH-006 | Any failure fails open × 6 | `test_any_failure_fails_open` | unit | 2 Dec 2026 | pass |
| BE-BREACH-007 | The password and hash are never logged | `test_the_password_and_hash_are_never_logged` | unit | 2 Dec 2026 | pass |
| BE-BREACH-008 | The switch turns the check off | `test_the_switch_turns_the_check_off` | unit | 2 Dec 2026 | pass |
| BE-BREACH-009 | The settings default on with a short timeout | `test_the_settings_default_on_with_a_short_timeout` | unit | 2 Dec 2026 | pass |
| BE-BREACH-010 | The refusal is a field error on password | `test_the_refusal_is_a_field_error_on_password` | unit | 2 Dec 2026 | pass |
| BE-BREACH-011 | Register refuses a breached password before the provider | `test_register_refuses_a_breached_password_before_the_provider` | integration | 2 Dec 2026 | pass |
| BE-BREACH-012 | Reset refuses a breached password and keeps the link | `test_reset_refuses_a_breached_password_and_keeps_the_link` | integration | 2 Dec 2026 | pass |

#### BE-CASES

`backend/tests/test_cases.py`: Verification, enforcement, appeals, notifications and retention (Moderation spec 6.2 to 6.7, 10, 11, 14).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-CASES-001 | A member becomes verified through the queue | `test_a_member_becomes_verified_through_the_queue` | integration | 2 Dec 2026 | pass |
| BE-CASES-002 | Evidence access is limited to the holder | `test_evidence_access_is_limited_to_the_holder` | integration | 2 Dec 2026 | pass |
| BE-CASES-003 | Approval needs the checklist and attributes and escalation needs a superadmin | `test_approval_needs_the_checklist_and_attributes_and_escalation_needs_a_superadmin` | integration | 2 Dec 2026 | pass |
| BE-CASES-004 | Clarification round trip | `test_clarification_round_trip` | integration | 2 Dec 2026 | pass |
| BE-CASES-005 | Emergency takedown and follow up | `test_emergency_takedown_and_follow_up` | integration | 2 Dec 2026 | pass |
| BE-CASES-006 | Sanctions restrict and expire | `test_sanctions_restrict_and_expire` | integration | 2 Dec 2026 | pass |
| BE-CASES-007 | Appeal received independent review and overturn | `test_appeal_received_independent_review_and_overturn` | integration | 2 Dec 2026 | pass |
| BE-CASES-008 | A late appeal is refused | `test_a_late_appeal_is_refused` | integration | 2 Dec 2026 | pass |
| BE-CASES-009 | Deadline is the end of the 30th day in dhaka | `test_deadline_is_the_end_of_the_30th_day_in_dhaka` | integration | 2 Dec 2026 | pass |
| BE-CASES-010 | Events become notifications once and critical ones are emailed | `test_events_become_notifications_once_and_critical_ones_are_emailed` | integration | 2 Dec 2026 | pass |
| BE-CASES-011 | An unclear send is ambiguous and a failure is retried | `test_an_unclear_send_is_ambiguous_and_a_failure_is_retried` | integration | 2 Dec 2026 | pass |
| BE-CASES-012 | A broken event is retried then parked | `test_a_broken_event_is_retried_then_parked` | integration | 2 Dec 2026 | pass |
| BE-CASES-013 | The daily digest bundles non critical notifications | `test_the_daily_digest_bundles_non_critical_notifications` | integration | 2 Dec 2026 | pass |
| BE-CASES-014 | The stream route needs a session | `test_the_stream_route_needs_a_session` | integration | 2 Dec 2026 | pass |
| BE-CASES-015 | Retention keeps what an open appeal needs then shreds | `test_retention_keeps_what_an_open_appeal_needs_then_shreds` | integration | 2 Dec 2026 | pass |
| BE-CASES-016 | Old notifications are purged by class | `test_old_notifications_are_purged_by_class` | integration | 2 Dec 2026 | pass |
| BE-CASES-017 | Monitoring counts each concern separately | `test_monitoring_counts_each_concern_separately` | integration | 2 Dec 2026 | pass |

#### BE-CATEGORY-RATINGS

`backend/tests/test_category_ratings.py`: Seven category ratings (Review.md 3.1, amendment A2): validation, storage and aggregates.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-CATEGORY-RATINGS-001 | Category ratings are required | `test_category_ratings_are_required` | unit | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-002 | Fewer than seven categories are refused × 3 | `test_fewer_than_seven_categories_are_refused` | unit | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-003 | Valid category ratings are kept as enum keys | `test_valid_category_ratings_are_kept_as_enum_keys` | unit | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-004 | Overall is the rounded mean of the seven × 9 | `test_overall_is_the_rounded_mean_of_the_seven` | unit | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-005 | A sent overall that differs from the calculated one is refused | `test_a_sent_overall_that_differs_from_the_calculated_one_is_refused` | unit | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-006 | All seven categories are accepted | `test_all_seven_categories_are_accepted` | unit | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-007 | Invalid category ratings are rejected × 5 | `test_invalid_category_ratings_are_rejected` | unit | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-008 | Unknown category is a field error over http | `test_unknown_category_is_a_field_error_over_http` | unit | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-009 | Category rows follow every rating transition | `test_category_rows_follow_every_rating_transition` | integration | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-010 | Rejected review never counts categories | `test_rejected_review_never_counts_categories` | integration | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-011 | Api returns category ratings and averages | `test_api_returns_category_ratings_and_averages` | integration | 2 Dec 2026 | pass |
| BE-CATEGORY-RATINGS-012 | Moderation queue shows the full review | `test_moderation_queue_shows_the_full_review` | integration | 2 Dec 2026 | pass |

#### BE-CLIENT-ADDRESS

`backend/tests/test_client_address.py`: The trusted client address is derived in one place and cannot be forged (PF 14.2).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-CLIENT-ADDRESS-001 | Right most provider entry is used not the client supplied left most | `test_right_most_provider_entry_is_used_not_the_client_supplied_left_most` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-002 | Forged forwarding headers cannot replace the provider address | `test_forged_forwarding_headers_cannot_replace_the_provider_address` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-003 | Other headers are ignored when the provider header is missing | `test_other_headers_are_ignored_when_the_provider_header_is_missing` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-004 | Malformed provider value never falls back to client input × 3 | `test_malformed_provider_value_never_falls_back_to_client_input` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-005 | Ports and ipv6 brackets are stripped | `test_ports_and_ipv6_brackets_are_stripped` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-006 | Without a configured header forwarding headers are ignored | `test_without_a_configured_header_forwarding_headers_are_ignored` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-007 | Position selects another entry | `test_position_selects_another_entry` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-008 | Missing peer is unknown not a crash | `test_missing_peer_is_unknown_not_a_crash` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-009 | Ipv6 is truncated to its slash 64 | `test_ipv6_is_truncated_to_its_slash_64` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-010 | Ipv4 is used as is | `test_ipv4_is_used_as_is` | unit | 2 Dec 2026 | pass |
| BE-CLIENT-ADDRESS-011 | Network digest is a keyed digest never the address | `test_network_digest_is_a_keyed_digest_never_the_address` | unit | 2 Dec 2026 | pass |

#### BE-CONFIG

`backend/tests/test_config.py`

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-CONFIG-001 | Provider urls use psycopg driver × 2 | `test_provider_urls_use_psycopg_driver` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-002 | Explicit driver is untouched | `test_explicit_driver_is_untouched` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-003 | Production accepts valid configuration | `test_production_accepts_valid_configuration` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-004 | Production fails closed × 12 | `test_production_fails_closed` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-005 | Production accepts a long ops token | `test_production_accepts_a_long_ops_token` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-006 | Development keeps defaults | `test_development_keeps_defaults` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-007 | Cors origins ignore trailing slashes | `test_cors_origins_ignore_trailing_slashes` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-008 | Timezone defaults | `test_timezone_defaults` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-009 | Invalid timezones are rejected × 2 | `test_invalid_timezones_are_rejected` | unit | 2 Dec 2026 | pass |
| BE-CONFIG-010 | Unset environment fails closed | `test_unset_environment_fails_closed` | unit | 2 Dec 2026 | pass |

#### BE-DESTINATION-HTTP

`backend/tests/test_destination_http.py`: HTTP behaviour of the public destination routes that needs no database.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-DESTINATION-HTTP-001 | Unknown destination is 404 and not cacheable | `test_unknown_destination_is_404_and_not_cacheable` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-HTTP-002 | Malformed destination id is 422 | `test_malformed_destination_id_is_422` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-HTTP-003 | Invalid list parameters are 422 | `test_invalid_list_parameters_are_422` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-HTTP-004 | Advisories and contacts have no routes of their own | `test_advisories_and_contacts_have_no_routes_of_their_own` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-HTTP-005 | Destination routes are read only | `test_destination_routes_are_read_only` | unit | 2 Dec 2026 | pass |

#### BE-DESTINATION-POSTGRES

`backend/tests/test_destination_postgres.py`: Destination, advisory and contact services against real PostgreSQL.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-DESTINATION-POSTGRES-001 | List returns only published destinations in stable pages | `test_list_returns_only_published_destinations_in_stable_pages` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-002 | List item is bilingual and summarises ratings and active advisories | `test_list_item_is_bilingual_and_summarises_ratings_and_active_advisories` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-003 | Non published destination is 404 everywhere | `test_non_published_destination_is_404_everywhere` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-004 | Profile contains guide items advisories contacts and provenance | `test_profile_contains_guide_items_advisories_contacts_and_provenance` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-005 | Expired advisories are hidden unless requested and never current | `test_expired_advisories_are_hidden_unless_requested_and_never_current` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-006 | Advisories are ordered most severe first | `test_advisories_are_ordered_most_severe_first` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-007 | Profile contacts are destination scoped published and ordered | `test_profile_contacts_are_destination_scoped_published_and_ordered` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-008 | Public routes are cacheable and support conditional requests | `test_public_routes_are_cacheable_and_support_conditional_requests` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-009 | Changed content changes the etag | `test_changed_content_changes_the_etag` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-010 | Review feed has a short public ttl | `test_review_feed_has_a_short_public_ttl` | integration | 2 Dec 2026 | pass |
| BE-DESTINATION-POSTGRES-011 | Database rejects bad coordinates phone and validity window | `test_database_rejects_bad_coordinates_phone_and_validity_window` | integration | 2 Dec 2026 | pass |

#### BE-DESTINATION-UNIT

`backend/tests/test_destination_unit.py`: Pure-logic tests for destination services: advisory freshness, cursors, cache helpers.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-DESTINATION-UNIT-001 | Advisory valid through its last day is current | `test_advisory_valid_through_its_last_day_is_current` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-002 | Advisory is expired the day after valid until | `test_advisory_is_expired_the_day_after_valid_until` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-003 | Advisory before its effective date is not yet effective | `test_advisory_before_its_effective_date_is_not_yet_effective` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-004 | Advisory staleness threshold × 3 | `test_advisory_staleness_threshold` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-005 | Expired wins over stale | `test_expired_wins_over_stale` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-006 | Calendar day uses dhaka not utc | `test_calendar_day_uses_dhaka_not_utc` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-007 | Destination cursor round trips names containing the separator | `test_destination_cursor_round_trips_names_containing_the_separator` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-008 | Malformed destination cursor is rejected × 3 | `test_malformed_destination_cursor_is_rejected` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-009 | Etag is stable for equal payloads and changes with content | `test_etag_is_stable_for_equal_payloads_and_changes_with_content` | unit | 2 Dec 2026 | pass |
| BE-DESTINATION-UNIT-010 | If none match matching | `test_if_none_match_matching` | unit | 2 Dec 2026 | pass |

#### BE-DOCS-SCHEMA

`backend/tests/test_docs_schema.py`

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-DOCS-SCHEMA-001 | Every implemented table is in the schema doc | `test_every_implemented_table_is_in_the_schema_doc` | unit | 2 Dec 2026 | pass |

#### BE-ERRORS

`backend/tests/test_errors.py`: The standard error body (Docs/api/API.md section 2) on every failure path.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-ERRORS-001 | Every catalogue entry has both languages and a valid status | `test_every_catalogue_entry_has_both_languages_and_a_valid_status` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-002 | Contract codes are all present | `test_contract_codes_are_all_present` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-003 | Unknown error code cannot be raised | `test_unknown_error_code_cannot_be_raised` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-004 | Accept language negotiation × 9 | `test_accept_language_negotiation` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-005 | Message follows accept language and defaults to bangla | `test_message_follows_accept_language_and_defaults_to_bangla` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-006 | Unknown route and wrong method use the standard body | `test_unknown_route_and_wrong_method_use_the_standard_body` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-007 | Validation errors list field codes and never echo values | `test_validation_errors_list_field_codes_and_never_echo_values` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-008 | Future visit month has a specific field code | `test_future_visit_month_has_a_specific_field_code` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-009 | Malformed json body is a validation error | `test_malformed_json_body_is_a_validation_error` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-010 | Invalid cursor has its own code | `test_invalid_cursor_has_its_own_code` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-011 | Oversized body uses the standard body | `test_oversized_body_uses_the_standard_body` | unit | 2 Dec 2026 | pass |
| BE-ERRORS-012 | Staff routes use standard codes | `test_staff_routes_use_standard_codes` | unit | 2 Dec 2026 | pass |

#### BE-GMAIL-PROVIDER

`backend/tests/test_gmail_provider.py`: The Gmail API provider (EMAIL_PROVIDER=gmail), against a fake Google endpoint.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-GMAIL-PROVIDER-001 | It refreshes the token once and sends a mime message | `test_it_refreshes_the_token_once_and_sends_a_mime_message` | unit | 2 Dec 2026 | pass |
| BE-GMAIL-PROVIDER-002 | Failures are classified | `test_failures_are_classified` | unit | 2 Dec 2026 | pass |
| BE-GMAIL-PROVIDER-003 | The provider is selected and production needs all three settings | `test_the_provider_is_selected_and_production_needs_all_three_settings` | unit | 2 Dec 2026 | pass |
| BE-GMAIL-PROVIDER-004 | Such links in a real email are a strong spam signal and hurt the shared sender's reputation. | `test_real_providers_refuse_localhost_and_plain_http_links` | unit | 2 Dec 2026 | pass |

#### BE-GUEST-TAG

`backend/tests/test_guest_tag.py`: The guest tag (Guest-Identity-and-Visits 3.1, tests "Tag parity" and "Tag from server only").

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-GUEST-TAG-001 | Test vector matches the spec | `test_test_vector_matches_the_spec` | unit | 2 Dec 2026 | pass |
| BE-GUEST-TAG-002 | Tags use the crockford alphabet and differ per secret | `test_tags_use_the_crockford_alphabet_and_differ_per_secret` | unit | 2 Dec 2026 | pass |
| BE-GUEST-TAG-003 | Display handles reviews written before the tag | `test_display_handles_reviews_written_before_the_tag` | unit | 2 Dec 2026 | pass |
| BE-GUEST-TAG-004 | A client cannot send its own tag | `test_a_client_cannot_send_its_own_tag` | unit | 2 Dec 2026 | pass |
| BE-GUEST-TAG-005 | The stored tag is derived from the scope secret | `test_the_stored_tag_is_derived_from_the_scope_secret` | integration | 2 Dec 2026 | pass |

#### BE-GUEST-VISITS

`backend/tests/test_guest_visits.py`: Visit counting (Guest-Identity-and-Visits 4, 5 and 8): Redis day counters, nothing about who.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-GUEST-VISITS-001 | A visit increments one field with an eight day ttl | `test_a_visit_increments_one_field_with_an_eight_day_ttl` | unit | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-002 | Keys and values identify nobody | `test_keys_and_values_identify_nobody` | unit | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-003 | Redis down counts a drop and never raises | `test_redis_down_counts_a_drop_and_never_raises` | unit | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-004 | Old visits always equal a minus b | `test_old_visits_always_equal_a_minus_b` | unit | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-005 | Only the first visit flag is accepted × 4 | `test_only_the_first_visit_flag_is_accepted` | unit | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-006 | The flag is required | `test_the_flag_is_required` | unit | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-007 | The stats route is gone | `test_the_stats_route_is_gone` | unit | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-008 | A visit is 204 no store and lands in todays hash | `test_a_visit_is_204_no_store_and_lands_in_todays_hash` | integration | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-009 | Redis down still answers 204 | `test_redis_down_still_answers_204` | integration | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-010 | The kill switch counts nothing | `test_the_kill_switch_counts_nothing` | integration | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-011 | Guest visits are rate limited per network | `test_guest_visits_are_rate_limited_per_network` | integration | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-012 | Daily stats table has only numbers | `test_daily_stats_table_has_only_numbers` | integration | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-013 | Rollup copies finished days and is idempotent | `test_rollup_copies_finished_days_and_is_idempotent` | integration | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-014 | A missing hash never zeroes an existing row | `test_a_missing_hash_never_zeroes_an_existing_row` | integration | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-015 | The lock stops a second concurrent run | `test_the_lock_stops_a_second_concurrent_run` | integration | 2 Dec 2026 | pass |
| BE-GUEST-VISITS-016 | Member visit is counted once per day and new only once | `test_member_visit_is_counted_once_per_day_and_new_only_once` | integration | 2 Dec 2026 | pass |

#### BE-IDEMPOTENCY-POSTGRES

`backend/tests/test_idempotency_postgres.py`: R16: Idempotency-Key replay on PostgreSQL (API.md section 3, Gantt R16 acceptance:

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-IDEMPOTENCY-POSTGRES-001 | Guest create with a key stores one response and a retry creates nothing | `test_guest_create_with_a_key_stores_one_response_and_a_retry_creates_nothing` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-002 | Step 3 on its own: with step 2 out of the way, the stored 201 is returned unchanged. | `test_guest_create_replays_the_stored_response_when_the_draft_lookup_cannot` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-003 | A key reused for another draft is refused | `test_a_key_reused_for_another_draft_is_refused` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-004 | A malformed key is refused before anything is written | `test_a_malformed_key_is_refused_before_anything_is_written` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-005 | Without a key nothing is stored | `test_without_a_key_nothing_is_stored` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-006 | The same key in two guest scopes is two requests | `test_the_same_key_in_two_guest_scopes_is_two_requests` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-007 | Member create replays by key | `test_member_create_replays_by_key` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-008 | Handoff R16: the member route has the same client_draft_id recovery as the guest route. | `test_member_create_also_recovers_by_client_draft_id_without_a_key` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-009 | One key on two endpoints is two requests | `test_one_key_on_two_endpoints_is_two_requests` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-010 | A retried member edit replays instead of conflicting | `test_a_retried_member_edit_replays_instead_of_conflicting` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-011 | A retried guest edit replays with the receipt | `test_a_retried_guest_edit_replays_with_the_receipt` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-012 | A different body under the same edit key is refused | `test_a_different_body_under_the_same_edit_key_is_refused` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-013 | A retried guest withdraw replays the first answer | `test_a_retried_guest_withdraw_replays_the_first_answer` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-014 | A wrong receipt never reaches a stored replay | `test_a_wrong_receipt_never_reaches_a_stored_replay` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-015 | A failed write stores nothing and the retry runs again | `test_a_failed_write_stores_nothing_and_the_retry_runs_again` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-016 | A retried guest appeal creates one appeal | `test_a_retried_guest_appeal_creates_one_appeal` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-017 | Nothing secret is stored | `test_nothing_secret_is_stored` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-018 | The primary key is the unique constraint | `test_the_primary_key_is_the_unique_constraint` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-019 | An expired row is replaced and purged | `test_an_expired_row_is_replaced_and_purged` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-020 | A concurrent twin waits and then replays | `test_a_concurrent_twin_waits_and_then_replays` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-021 | A twin runs itself when the first request fails | `test_a_twin_runs_itself_when_the_first_request_fails` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-022 | A twin that waits too long is told to retry | `test_a_twin_that_waits_too_long_is_told_to_retry` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-023 | A guest replay spends no durable counter | `test_a_guest_replay_spends_no_durable_counter` | integration | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-POSTGRES-024 | The receipt is proven before the lookup, so its limits keep guarding brute force (API.md section 3). | `test_a_receipt_replay_still_counts_as_a_receipt_operation` | integration | 2 Dec 2026 | pass |

#### BE-IDEMPOTENCY-UNIT

`backend/tests/test_idempotency_unit.py`: R16 and B6 without a database: key parsing, fingerprints, scopes and pooler settings.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-IDEMPOTENCY-UNIT-001 | An absent header means no idempotency | `test_an_absent_header_means_no_idempotency` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-002 | A uuid key is accepted and canonical | `test_a_uuid_key_is_accepted_and_canonical` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-003 | A malformed key is a validation error on the header × 5 | `test_a_malformed_key_is_a_validation_error_on_the_header` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-004 | Fingerprint is stable and order independent | `test_fingerprint_is_stable_and_order_independent` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-005 | The turnstile token does not change the request fingerprint | `test_the_turnstile_token_does_not_change_the_request_fingerprint` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-006 | Body method and path all change the request fingerprint | `test_body_method_and_path_all_change_the_request_fingerprint` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-007 | Scopes are keyed digests separated by kind | `test_scopes_are_keyed_digests_separated_by_kind` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-008 | Only success responses are stored | `test_only_success_responses_are_stored` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-009 | A replay answers with the stored status body and marker | `test_a_replay_answers_with_the_stored_status_body_and_marker` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-010 | Prepared statements are off for the transaction pooler | `test_prepared_statements_are_off_for_the_transaction_pooler` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-011 | Prepared statements stay on for the session pooler and local databases | `test_prepared_statements_stay_on_for_the_session_pooler_and_local_databases` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-012 | The explicit setting wins over the port | `test_the_explicit_setting_wins_over_the_port` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-013 | Connect args always carry the connect timeout | `test_connect_args_always_carry_the_connect_timeout` | unit | 2 Dec 2026 | pass |
| BE-IDEMPOTENCY-UNIT-014 | The replay window defaults to 72 hours and is bounded | `test_the_replay_window_defaults_to_72_hours_and_is_bounded` | unit | 2 Dec 2026 | pass |

#### BE-LOG-REDACTION

`backend/tests/test_log_redaction.py`: The log filter keeps guest tags and receipts out of log output (Guest-Identity-and-Visits 6).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-LOG-REDACTION-001 | Tag and receipt are redacted from the message | `test_tag_and_receipt_are_redacted_from_the_message` | unit | 2 Dec 2026 | pass |
| BE-LOG-REDACTION-002 | Clean messages are left alone | `test_clean_messages_are_left_alone` | unit | 2 Dec 2026 | pass |

#### BE-MEDIA

`backend/tests/test_media.py`: Member reviews with photos and videos (Review.md 3.3 and 8; amendment A4 without transcoding).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-MEDIA-001 | Images are re encoded without location or camera data | `test_images_are_re_encoded_without_location_or_camera_data` | unit | 2 Dec 2026 | pass |
| BE-MEDIA-002 | Large images are scaled down | `test_large_images_are_scaled_down` | unit | 2 Dec 2026 | pass |
| BE-MEDIA-003 | Bad images are refused × 3 | `test_bad_images_are_refused` | unit | 2 Dec 2026 | pass |
| BE-MEDIA-004 | Gif and oversized images are refused | `test_gif_and_oversized_images_are_refused` | unit | 2 Dec 2026 | pass |
| BE-MEDIA-005 | A valid mp4 is accepted and its metadata blanked in place | `test_a_valid_mp4_is_accepted_and_its_metadata_blanked_in_place` | unit | 2 Dec 2026 | pass |
| BE-MEDIA-006 | Bad videos are refused × 5 | `test_bad_videos_are_refused` | unit | 2 Dec 2026 | pass |
| BE-MEDIA-007 | A signed in member submits a review in their own name | `test_a_signed_in_member_submits_a_review_in_their_own_name` | integration | 2 Dec 2026 | pass |
| BE-MEDIA-008 | Photos and a video are checked moderated and then shown | `test_photos_and_a_video_are_checked_moderated_and_then_shown` | integration | 2 Dec 2026 | pass |
| BE-MEDIA-009 | Upload rules | `test_upload_rules` | integration | 2 Dec 2026 | pass |
| BE-MEDIA-010 | A rejected review rejects its media | `test_a_rejected_review_rejects_its_media` | integration | 2 Dec 2026 | pass |
| BE-MEDIA-011 | Abandoned uploads are purged after a day | `test_abandoned_uploads_are_purged_after_a_day` | integration | 2 Dec 2026 | pass |
| BE-MEDIA-012 | Staff can correct a media decision and it is audited | `test_staff_can_correct_a_media_decision_and_it_is_audited` | integration | 2 Dec 2026 | pass |

#### BE-MODERATION-ACTIONS

`backend/tests/test_moderation_actions.py`: R11 moderation actions (Review.md 5.4; Moderation spec 11.1, P-00, P-03, P-06): hide pending a decision, a

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-MODERATION-ACTIONS-001 | A moderator hides a reported review until a decision is recorded | `test_a_moderator_hides_a_reported_review_until_a_decision_is_recorded` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-002 | The author is told when their review is hidden | `test_the_author_is_told_when_their_review_is_hidden` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-003 | The moderator chooses whether the rating stays × 2 | `test_the_moderator_chooses_whether_the_rating_stays` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-004 | Hide pending refuses the unauthorised the stale and the already hidden | `test_hide_pending_refuses_the_unauthorised_the_stale_and_the_already_hidden` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-005 | A moderator cannot hide their own review this way | `test_a_moderator_cannot_hide_their_own_review_this_way` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-006 | A failure while hiding leaves no half state | `test_a_failure_while_hiding_leaves_no_half_state` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-007 | Restoring after a hide pending counts the rating again | `test_restoring_after_a_hide_pending_counts_the_rating_again` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-008 | A kept rating stays in the totals while the review is hidden | `test_a_kept_rating_stays_in_the_totals_while_the_review_is_hidden` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-009 | A plain hide removes the rating by default | `test_a_plain_hide_removes_the_rating_by_default` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-010 | Changing the flag later moves the totals | `test_changing_the_flag_later_moves_the_totals` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-011 | A kept rating is still subject to the eligibility rules | `test_a_kept_rating_is_still_subject_to_the_eligibility_rules` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-012 | A kept guest rating stays in guest feedback | `test_a_kept_guest_rating_stays_in_guest_feedback` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-013 | Withdrawing a kept review uncounts it once | `test_withdrawing_a_kept_review_uncounts_it_once` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-014 | Reconciliation finds a kept rating missing from the totals | `test_reconciliation_finds_a_kept_rating_missing_from_the_totals` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-015 | A takedown opened over http keeps the rating only when asked | `test_a_takedown_opened_over_http_keeps_the_rating_only_when_asked` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-016 | Random takedowns keep the totals equal to a full recompute | `test_random_takedowns_keep_the_totals_equal_to_a_full_recompute` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-017 | Restore racing a flag change ends consistent | `test_restore_racing_a_flag_change_ends_consistent` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-018 | A superadmin reopens a rejected review inside the window × 2 | `test_a_superadmin_reopens_a_rejected_review_inside_the_window` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-019 | The window closes after thirty days | `test_the_window_closes_after_thirty_days` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-020 | A purged review cannot be reopened | `test_a_purged_review_cannot_be_reopened` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-021 | Only a superadmin can reopen and a refusal is audited | `test_only_a_superadmin_can_reopen_and_a_refusal_is_audited` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-022 | Reopen validates state version reason and input | `test_reopen_validates_state_version_reason_and_input` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-023 | A moderator cannot reopen their own rejected review | `test_a_moderator_cannot_reopen_their_own_rejected_review` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-024 | The lists show the recovery window and page without repeats | `test_the_lists_show_the_recovery_window_and_page_without_repeats` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-025 | A purged review shows no text and no deadline | `test_a_purged_review_shows_no_text_and_no_deadline` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-026 | List parameters are validated × 5 | `test_list_parameters_are_validated` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-027 | The lists are for staff only | `test_the_lists_are_for_staff_only` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-028 | Retention redacts a rejected review after thirty days | `test_retention_redacts_a_rejected_review_after_thirty_days` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-029 | A review rejected twenty nine days ago is kept | `test_a_review_rejected_twenty_nine_days_ago_is_kept` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-030 | An open appeal blocks the purge until it is decided | `test_an_open_appeal_blocks_the_purge_until_it_is_decided` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-031 | A reopened review is never purged | `test_a_reopened_review_is_never_purged` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-032 | A review another run is working on is skipped | `test_a_review_another_run_is_working_on_is_skipped` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-033 | Purged text never reaches an api response | `test_purged_text_never_reaches_an_api_response` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-034 | The catalogue is served to staff with both languages | `test_the_catalogue_is_served_to_staff_with_both_languages` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-035 | Every strict group refuses codes from another group | `test_every_strict_group_refuses_codes_from_another_group` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-036 | Decision routes apply the catalogue | `test_decision_routes_apply_the_catalogue` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-037 | Old free text reasons still render in the lists | `test_old_free_text_reasons_still_render_in_the_lists` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-038 | The service refuses an unknown decision group | `test_the_service_refuses_an_unknown_decision_group` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-039 | The staff screens fall back to their own lists when the catalogue cannot be loaded. Those lists are the codes | `test_the_staff_app_built_in_reason_lists_match_the_servers_catalogue` | integration | 2 Dec 2026 | pass |
| BE-MODERATION-ACTIONS-040 | Found in the browser: a hide-pending takedown stayed open as taken_down after the review was restored. | `test_restoring_from_the_report_closes_the_takedown_it_opened` | integration | 2 Dec 2026 | pass |

#### BE-NOTIFICATIONS

`backend/tests/test_notifications.py`: Notification system v1.1 (Docs/Notification-Documentation.md): acceptance list (section 14) and

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-NOTIFICATIONS-001 | A rolled back decision leaves no event | `test_a_rolled_back_decision_leaves_no_event` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-002 | Events wait for a stopped worker and are deduplicated | `test_events_wait_for_a_stopped_worker_and_are_deduplicated` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-003 | Two workers create one notification | `test_two_workers_create_one_notification` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-004 | A failing event is retried then dead lettered | `test_a_failing_event_is_retried_then_dead_lettered` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-005 | Inbox pages marks read archives and counts | `test_inbox_pages_marks_read_archives_and_counts` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-006 | Retries follow the schedule then fail permanently | `test_retries_follow_the_schedule_then_fail_permanently` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-007 | A permanent rejection is not retried | `test_a_permanent_rejection_is_not_retried` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-008 | A crash after the provider call is recorded as ambiguous | `test_a_crash_after_the_provider_call_is_recorded_as_ambiguous` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-009 | The current verified address is used at send time | `test_the_current_verified_address_is_used_at_send_time` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-010 | Suppressed addresses are skipped and suppressions are audited | `test_suppressed_addresses_are_skipped_and_suppressions_are_audited` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-011 | Superadmins retry only retryable deliveries and it is audited | `test_superadmins_retry_only_retryable_deliveries_and_it_is_audited` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-012 | Preferences choose standard email but never delay critical | `test_preferences_choose_standard_email_but_never_delay_critical` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-013 | The digest is sent once at the local time | `test_the_digest_is_sent_once_at_the_local_time` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-014 | Resend webhooks are verified and deduplicated | `test_resend_webhooks_are_verified_and_deduplicated` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-015 | Brevo webhooks need the token | `test_brevo_webhooks_need_the_token` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-016 | A revoked moderator is told but loses staff notices | `test_a_revoked_moderator_is_told_but_loses_staff_notices` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-017 | Staff captured at event time are rechecked before delivery | `test_staff_captured_at_event_time_are_rechecked_before_delivery` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-018 | Assignment notifies assignee and previous assignee | `test_assignment_notifies_assignee_and_previous_assignee` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-019 | Template versions are validated activated and audited | `test_template_versions_are_validated_activated_and_audited` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-020 | A rule can turn email off but not invent recipients | `test_a_rule_can_turn_email_off_but_not_invent_recipients` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-021 | The catalogue is consistent | `test_the_catalogue_is_consistent` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-022 | Scanners alert once per window | `test_scanners_alert_once_per_window` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-023 | Repeated denials alert superadmins | `test_repeated_denials_alert_superadmins` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-024 | Expired notifications linked to an open appeal are kept | `test_expired_notifications_linked_to_an_open_appeal_are_kept` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-025 | A password change sends a security notice | `test_a_password_change_sends_a_security_notice` | integration | 2 Dec 2026 | pass |
| BE-NOTIFICATIONS-026 | Logs never contain addresses or bodies | `test_logs_never_contain_addresses_or_bodies` | integration | 2 Dec 2026 | pass |

#### BE-OPENAPI-CONTRACT

`backend/tests/test_openapi_contract.py`

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-OPENAPI-CONTRACT-001 | Openapi snapshot matches code | `test_openapi_snapshot_matches_code` | unit | 2 Dec 2026 | pass |
| BE-OPENAPI-CONTRACT-002 | Every implemented route is documented | `test_every_implemented_route_is_documented` | unit | 2 Dec 2026 | pass |

#### BE-OPS

`backend/tests/test_ops.py`: System Monitoring Dashboard API (System-Monitoring-Dashboard 11).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-OPS-001 | Every route is 404 while the token is unset × 6 | `test_every_route_is_404_while_the_token_is_unset` | unit | 2 Dec 2026 | pass |
| BE-OPS-002 | Wrong token is 401 then 429 and never logged | `test_wrong_token_is_401_then_429_and_never_logged` | integration | 2 Dec 2026 | pass |
| BE-OPS-003 | Token in the url is not accepted | `test_token_in_the_url_is_not_accepted` | integration | 2 Dec 2026 | pass |
| BE-OPS-004 | Overview returns every panel in the shared shape without identifiers | `test_overview_returns_every_panel_in_the_shared_shape_without_identifiers` | integration | 2 Dec 2026 | pass |
| BE-OPS-005 | Missing past days are gaps not zeros | `test_missing_past_days_are_gaps_not_zeros` | integration | 2 Dec 2026 | pass |
| BE-OPS-006 | Redis down makes visitors degraded with nulls | `test_redis_down_makes_visitors_degraded_with_nulls` | integration | 2 Dec 2026 | pass |
| BE-OPS-007 | Unknown panel and days outside the selector | `test_unknown_panel_and_days_outside_the_selector` | integration | 2 Dec 2026 | pass |
| BE-OPS-008 | Rollup route is idempotent | `test_rollup_route_is_idempotent` | integration | 2 Dec 2026 | pass |
| BE-OPS-009 | One failing or slow provider leaves the others ok | `test_one_failing_or_slow_provider_leaves_the_others_ok` | unit | 2 Dec 2026 | pass |
| BE-OPS-010 | Every registered panel declares its catalogue fields | `test_every_registered_panel_declares_its_catalogue_fields` | unit | 2 Dec 2026 | pass |
| BE-OPS-011 | Unknown event names are rejected | `test_unknown_event_names_are_rejected` | unit | 2 Dec 2026 | pass |
| BE-OPS-012 | Events flush in one hash and survive a redis failure | `test_events_flush_in_one_hash_and_survive_a_redis_failure` | unit | 2 Dec 2026 | pass |
| BE-OPS-013 | The middleware counts status classes | `test_the_middleware_counts_status_classes` | unit | 2 Dec 2026 | pass |
| BE-OPS-014 | A 5xx is counted by route template never by raw path | `test_a_5xx_is_counted_by_route_template_never_by_raw_path` | unit | 2 Dec 2026 | pass |
| BE-OPS-015 | The disabled api still sends no store × 6 | `test_the_disabled_api_still_sends_no_store` | unit | 2 Dec 2026 | pass |
| BE-OPS-016 | The ops origin passes the preflight with the authorization header | `test_the_ops_origin_passes_the_preflight_with_the_authorization_header` | unit | 2 Dec 2026 | pass |
| BE-OPS-017 | More than 60 requests a minute are rate limited | `test_more_than_60_requests_a_minute_are_rate_limited` | integration | 2 Dec 2026 | pass |
| BE-OPS-018 | Error responses are never cached | `test_error_responses_are_never_cached` | integration | 2 Dec 2026 | pass |
| BE-OPS-019 | Content and traffic panels show real counts | `test_content_and_traffic_panels_show_real_counts` | integration | 2 Dec 2026 | pass |
| BE-OPS-020 | Health panel reports database and redis state | `test_health_panel_reports_database_and_redis_state` | integration | 2 Dec 2026 | pass |

#### BE-PACK-HTTP

`backend/tests/test_pack_http.py`: HTTP behaviour of the R14 pack routes that needs no database.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PACK-HTTP-001 | Unknown destination is 404 not cacheable and bangla by default × 2 | `test_unknown_destination_is_404_not_cacheable_and_bangla_by_default` | unit | 2 Dec 2026 | pass |
| BE-PACK-HTTP-002 | Error message follows accept language | `test_error_message_follows_accept_language` | unit | 2 Dec 2026 | pass |
| BE-PACK-HTTP-003 | Freshness of unknown ids reports not found in request order | `test_freshness_of_unknown_ids_reports_not_found_in_request_order` | unit | 2 Dec 2026 | pass |
| BE-PACK-HTTP-004 | Bad input is 422 without echoing values × 10 | `test_bad_input_is_422_without_echoing_values` | unit | 2 Dec 2026 | pass |
| BE-PACK-HTTP-005 | Twenty ids are accepted | `test_twenty_ids_are_accepted` | unit | 2 Dec 2026 | pass |
| BE-PACK-HTTP-006 | Pack routes are read only × 12 | `test_pack_routes_are_read_only` | unit | 2 Dec 2026 | pass |
| BE-PACK-HTTP-007 | Unknown pack paths are 404 × 4 | `test_unknown_pack_paths_are_404` | unit | 2 Dec 2026 | pass |
| BE-PACK-HTTP-008 | Pack routes carry the security headers | `test_pack_routes_carry_the_security_headers` | unit | 2 Dec 2026 | pass |

#### BE-PACK-POSTGRES

`backend/tests/test_pack_postgres.py`: R14 offline packs against real PostgreSQL: contract, versioning, freshness, privacy and concurrency.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PACK-POSTGRES-001 | Manifest describes exactly the served bytes | `test_manifest_describes_exactly_the_served_bytes` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-002 | Pack without version returns the current pack | `test_pack_without_version_returns_the_current_pack` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-003 | Repeated reads reuse one build | `test_repeated_reads_reuse_one_build` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-004 | Content change makes a new version and supersedes the old | `test_content_change_makes_a_new_version_and_supersedes_the_old` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-005 | A removed review leaves the next pack × 2 | `test_a_removed_review_leaves_the_next_pack` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-006 | An old build is refreshed with the same content version | `test_an_old_build_is_refreshed_with_the_same_content_version` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-007 | Snapshot limit keeps the newest reviews | `test_snapshot_limit_keeps_the_newest_reviews` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-008 | Matching etags return 304 on every route | `test_matching_etags_return_304_on_every_route` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-009 | Concurrent first requests build exactly once | `test_concurrent_first_requests_build_exactly_once` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-010 | A draft is indistinguishable from an unknown id | `test_a_draft_is_indistinguishable_from_an_unknown_id` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-011 | An archived destination is withdrawn | `test_an_archived_destination_is_withdrawn` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-012 | Freshness reports each pack in request order | `test_freshness_reports_each_pack_in_request_order` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-013 | Advisory window and states | `test_advisory_window_and_states` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-014 | A destination without advisories has no verification date | `test_a_destination_without_advisories_has_no_verification_date` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-015 | The pack holds only public content | `test_the_pack_holds_only_public_content` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-016 | Responses do not reflect request headers | `test_responses_do_not_reflect_request_headers` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-017 | Cors allows the public app without credentials | `test_cors_allows_the_public_app_without_credentials` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-018 | Pack downloads are rate limited | `test_pack_downloads_are_rate_limited` | integration | 2 Dec 2026 | pass |
| BE-PACK-POSTGRES-019 | A finished pack read must not keep its pooled connection idle in a transaction: under load | `test_every_path_ends_its_transaction` | integration | 2 Dec 2026 | pass |

#### BE-PACK-UNIT

`backend/tests/test_pack_unit.py`: R14 offline packs: canonical hashing, versioning rules and freshness arithmetic (no database).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PACK-UNIT-001 | Canonical json is compact sorted and keeps bangla | `test_canonical_json_is_compact_sorted_and_keeps_bangla` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-002 | Canonical json refuses nan | `test_canonical_json_refuses_nan` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-003 | Hash does not depend on key order | `test_hash_does_not_depend_on_key_order` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-004 | Bangla text survives byte for byte | `test_bangla_text_survives_byte_for_byte` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-005 | Sha256 and content digest agree | `test_sha256_and_content_digest_agree` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-006 | Pack url names the version | `test_pack_url_names_the_version` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-007 | First build is needed | `test_first_build_is_needed` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-008 | Same content young build is reused | `test_same_content_young_build_is_reused` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-009 | Changed content rebuilds | `test_changed_content_rebuilds` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-010 | Old build rebuilds even with same content | `test_old_build_rebuilds_even_with_same_content` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-011 | Expired build rebuilds | `test_expired_build_rebuilds` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-012 | Schema change rebuilds | `test_schema_change_rebuilds` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-013 | Advisory window spans the pack lifetime | `test_advisory_window_spans_the_pack_lifetime` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-014 | Pack dates use the dhaka day | `test_pack_dates_use_the_dhaka_day` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-015 | If none match uses weak comparison | `test_if_none_match_uses_weak_comparison` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-016 | Pack settings are bounded × 6 | `test_pack_settings_are_bounded` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-017 | Pack settings defaults | `test_pack_settings_defaults` | unit | 2 Dec 2026 | pass |
| BE-PACK-UNIT-018 | Pack error codes are catalogued | `test_pack_error_codes_are_catalogued` | unit | 2 Dec 2026 | pass |

#### BE-PLANNER-ADMIN

`backend/tests/test_planner_admin.py`: E10: staff maintenance of prices, season dates and advisories (Docs/api/API.md 5.24.4).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PLANNER-ADMIN-001 | Access | `test_access` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-002 | Create publish and audit | `test_create_publish_and_audit` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-003 | Record validation × 8 | `test_record_validation` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-004 | Update with version and history | `test_update_with_version_and_history` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-005 | Retire and verify | `test_retire_and_verify` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-006 | Season dates | `test_season_dates` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-007 | Coverage | `test_coverage` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-008 | Items | `test_items` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-009 | Advisories | `test_advisories` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-ADMIN-010 | Record create is idempotent | `test_record_create_is_idempotent` | integration | 2 Dec 2026 | pass |

#### BE-PLANNER-ENGINE

`backend/tests/test_planner_engine.py`: E07: the rule engine (app/planner/engine.py) reproduces the frozen hand examples and the spec decisions.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PLANNER-ENGINE-001 | Engine reproduces every hand example × 12 | `test_engine_reproduces_every_hand_example` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-002 | Engine agrees with the independent oracle × 12 | `test_engine_agrees_with_the_independent_oracle` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-003 | Invariants hold for random catalogues | `test_invariants_hold_for_random_catalogues` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-004 | Night uses the check in date | `test_night_uses_the_check_in_date` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-005 | Highest band wins and bands do not stack | `test_highest_band_wins_and_bands_do_not_stack` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-006 | Validity ending before the trip warns | `test_validity_ending_before_the_trip_warns` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-007 | Staleness boundaries × 4 | `test_staleness_boundaries` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-008 | Month arithmetic clamps to the last day | `test_month_arithmetic_clamps_to_the_last_day` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-009 | Input limits × 8 | `test_input_limits` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-010 | Defaults fill nights and vehicle days | `test_defaults_fill_nights_and_vehicle_days` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-011 | Record contract × 6 | `test_record_contract` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-ENGINE-012 | Duplicates and zero periods | `test_duplicates_and_zero_periods` | unit | 2 Dec 2026 | pass |

#### BE-PLANNER-HTTP

`backend/tests/test_planner_http.py`: E07: the public planner API (Docs/api/API.md 5.24.1 and 5.24.2). Test IDs PLN-E07-20 to PLN-E07-34.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PLANNER-HTTP-001 | Rules are public and cached | `test_rules_are_public_and_cached` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-002 | Destinations list only published destinations with published prices | `test_destinations_list_only_published_destinations_with_published_prices` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-003 | Options group the catalogue and answer 304 | `test_options_group_the_catalogue_and_answer_304` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-004 | Estimate matches the hand calculation | `test_estimate_matches_the_hand_calculation` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-005 | Season factors reach the estimate | `test_season_factors_reach_the_estimate` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-006 | A tier without a record is no data never another tier | `test_a_tier_without_a_record_is_no_data_never_another_tier` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-007 | Choices meals and record states | `test_choices_meals_and_record_states` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-008 | Only published records are priced | `test_only_published_records_are_priced` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-009 | Invalid input is a 422 with field errors × 11 | `test_invalid_input_is_a_422_with_field_errors` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-010 | Start date window × 2 | `test_start_date_window` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-011 | Traveller types are shown and must add up | `test_traveller_types_are_shown_and_must_add_up` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-012 | Unknown unpublished or unpriced destinations are 404 | `test_unknown_unpublished_or_unpriced_destinations_are_404` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-013 | Estimates are anonymous and stateless | `test_estimates_are_anonymous_and_stateless` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-014 | Estimates are rate limited | `test_estimates_are_rate_limited` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-HTTP-015 | Estimates are deterministic and versioned | `test_estimates_are_deterministic_and_versioned` | integration | 2 Dec 2026 | pass |

#### BE-PLANNER-RULES

`backend/tests/test_planner_rules.py`: E01: the frozen cost-planner rules (Features/Cost-Planner.md) agree with the code and the hand examples.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PLANNER-RULES-001 | Rule constants are internally valid | `test_rule_constants_are_internally_valid` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-RULES-002 | Specification and code state the same constants | `test_specification_and_code_state_the_same_constants` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-RULES-003 | Worked example matches the hand calculation × 12 | `test_worked_example_matches_the_hand_calculation` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-RULES-004 | The case in the proposal, recomputed with the season factor on meals (decision of 11 Nov 2026). | `test_proposal_example_with_meals_seasoned` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-RULES-005 | Invariants hold for every example × 12 | `test_invariants_hold_for_every_example` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-RULES-006 | Mutation check: the guard tests are not vacuous. × 4 | `test_changing_a_frozen_constant_is_detected` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-RULES-007 | The rules and the engine (E07) import no database, web or network layer: one calculation everywhere. × 2 | `test_the_planner_package_stays_pure` | unit | 2 Dec 2026 | pass |

#### BE-PLANNER-SEED

`backend/tests/test_planner_seed.py`: E02 to E05 support: planner seed files, the loader, and the demo data. Test IDs PLN-SEED-01 to PLN-SEED-07.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PLANNER-SEED-001 | Committed seed files are valid | `test_committed_seed_files_are_valid` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-SEED-002 | Demo data covers the catalogue | `test_demo_data_covers_the_catalogue` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-SEED-003 | Bad records are rejected × 6 | `test_bad_records_are_rejected` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-SEED-004 | Structural problems are rejected | `test_structural_problems_are_rejected` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-SEED-005 | Demo loads idempotently | `test_demo_loads_idempotently` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-SEED-006 | Demo is refused in production and removable | `test_demo_is_refused_in_production_and_removable` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-SEED-007 | Research files sync | `test_research_files_sync` | integration | 2 Dec 2026 | pass |
| BE-PLANNER-SEED-008 | Unknown destination | `test_unknown_destination` | integration | 2 Dec 2026 | pass |

#### BE-PLANNER-VALIDATION

`backend/tests/test_planner_validation.py`: E11/E12: the accuracy metrics of Features/Cost-Planner.md 14 (app/planner/validation.py). PLN-VAL-01 to 03.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-PLANNER-VALIDATION-001 | Metrics by hand | `test_metrics_by_hand` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-VALIDATION-002 | Acceptance rule | `test_acceptance_rule` | unit | 2 Dec 2026 | pass |
| BE-PLANNER-VALIDATION-003 | Invalid input | `test_invalid_input` | unit | 2 Dec 2026 | pass |

#### BE-RATING-EXCLUSION

`backend/tests/test_rating_exclusion.py`: R08: who counts towards a rating, and the Bayesian score (Review.md 6.1, 6.4; Gantt R08).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-RATING-EXCLUSION-001 | Score formula known values | `test_score_formula_known_values` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-002 | Score is hidden below five reviews and shown from five | `test_score_is_hidden_below_five_reviews_and_shown_from_five` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-003 | Score stays between one and five and moves towards the mean × 4 | `test_score_stays_between_one_and_five_and_moves_towards_the_mean` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-004 | Score is monotonic in the sum and in the count of good reviews | `test_score_is_monotonic_in_the_sum_and_in_the_count_of_good_reviews` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-005 | A verified member review counts | `test_a_verified_member_review_counts` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-006 | Guest review feeds guest feedback only | `test_guest_review_feeds_guest_feedback_only` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-007 | Conflict declared review counts nowhere | `test_conflict_declared_review_counts_nowhere` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-008 | Project team account is excluded | `test_project_team_account_is_excluded` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-009 | Only an active verification counts × 4 | `test_only_an_active_verification_counts` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-010 | Review.md 6.3: eligibility is frozen at publication; ordinary expiry never removes a rating. | `test_verification_expiry_after_publication_does_not_uncount` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-011 | A future visit month is not counted | `test_a_future_visit_month_is_not_counted` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-012 | A review without text is not counted | `test_a_review_without_text_is_not_counted` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-013 | The current month is allowed | `test_the_current_month_is_allowed` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-014 | A duplicate counts once and takes over when the first leaves | `test_a_duplicate_counts_once_and_takes_over_when_the_first_leaves` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-015 | An open serious report suspends the rating until it closes × 3 | `test_an_open_serious_report_suspends_the_rating_until_it_closes` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-016 | A routine report does not touch the rating × 6 | `test_a_routine_report_does_not_touch_the_rating` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-017 | Recheck changes nothing when the answer is the same | `test_recheck_changes_nothing_when_the_answer_is_the_same` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-018 | An unpublished review is never eligible | `test_an_unpublished_review_is_never_eligible` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-019 | The score appears with the fifth eligible review | `test_the_score_appears_with_the_fifth_eligible_review` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-020 | Guest and ineligible reviews never reach the score | `test_guest_and_ineligible_reviews_never_reach_the_score` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-021 | Hidden rejected withdrawn and deleted reviews are excluded everywhere | `test_hidden_rejected_withdrawn_and_deleted_reviews_are_excluded_everywhere` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-022 | Restoring a hidden review brings it back | `test_restoring_a_hidden_review_brings_it_back` | integration | 2 Dec 2026 | pass |
| BE-RATING-EXCLUSION-023 | Random transitions keep the totals equal to a full recompute | `test_random_transitions_keep_the_totals_equal_to_a_full_recompute` | integration | 2 Dec 2026 | pass |

#### BE-RATING-INTEGRITY

`backend/tests/test_rating_integrity.py`: R08: verification revoked for abuse, nightly reconciliation with audited repair, and the semester

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-RATING-INTEGRITY-001 | Revoking verification uncounts every rating of that member only | `test_revoking_verification_uncounts_every_rating_of_that_member_only` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-002 | A member whose verification was revoked no longer counts on new reviews | `test_a_member_whose_verification_was_revoked_no_longer_counts_on_new_reviews` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-003 | Revoking twice or without a record is not found and your own is forbidden | `test_revoking_twice_or_without_a_record_is_not_found_and_your_own_is_forbidden` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-004 | Revocation racing a publish of the same author ends consistent | `test_revocation_racing_a_publish_of_the_same_author_ends_consistent` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-005 | A failure midway leaves nothing half applied | `test_a_failure_midway_leaves_nothing_half_applied` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-006 | A consistent database reconciles clean | `test_a_consistent_database_reconciles_clean` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-007 | Drift is detected without writing and repair fixes it with an audit event | `test_drift_is_detected_without_writing_and_repair_fixes_it_with_an_audit_event` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-008 | A destination with counted reviews but no totals row is repaired | `test_a_destination_with_counted_reviews_but_no_totals_row_is_repaired` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-009 | A review row that disagrees with itself is reported but not repaired | `test_a_review_row_that_disagrees_with_itself_is_reported_but_not_repaired` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-010 | Reconciling one destination ignores the others | `test_reconciling_one_destination_ignores_the_others` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-011 | A run is audited and drift raises one alert a day | `test_a_run_is_audited_and_drift_raises_one_alert_a_day` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-012 | The nightly job detects then repairs | `test_the_nightly_job_detects_then_repairs` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-013 | Evidence reports members turnaround and the mode of each destination | `test_evidence_reports_members_turnaround_and_the_mode_of_each_destination` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-014 | Evidence with no data is empty not an error | `test_evidence_with_no_data_is_empty_not_an_error` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-015 | The routes are closed to the public and to members × 3 | `test_the_routes_are_closed_to_the_public_and_to_members` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-016 | A moderator can revoke and read evidence but not reconcile | `test_a_moderator_can_revoke_and_read_evidence_but_not_reconcile` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-017 | Revoking requires the csrf token and a totp session | `test_revoking_requires_the_csrf_token_and_a_totp_session` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-018 | A superadmin can reconcile and repair over http | `test_a_superadmin_can_reconcile_and_repair_over_http` | integration | 2 Dec 2026 | pass |
| BE-RATING-INTEGRITY-019 | The ops route detects without repairing | `test_the_ops_route_detects_without_repairing` | integration | 2 Dec 2026 | pass |

#### BE-RECEIPTS

`backend/tests/test_receipts.py`: Client-generated receipts, the keyring, and the receipt endpoints (API.md 5.1 to 5.4).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-RECEIPTS-001 | Generated receipt is accepted | `test_generated_receipt_is_accepted` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-002 | Bad receipts are rejected × 10 | `test_bad_receipts_are_rejected` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-003 | Documentation placeholder is not a receipt | `test_documentation_placeholder_is_not_a_receipt` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-004 | Labels separate receipt scope and network digests | `test_labels_separate_receipt_scope_and_network_digests` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-005 | Digest is deterministic and value dependent | `test_digest_is_deterministic_and_value_dependent` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-006 | Candidates cover every retained key current first | `test_candidates_cover_every_retained_key_current_first` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-007 | Default keyring is the pepper | `test_default_keyring_is_the_pepper` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-008 | Invalid keyring is rejected × 5 | `test_invalid_keyring_is_rejected` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-009 | Current key must exist | `test_current_key_must_exist` | unit | 2 Dec 2026 | pass |
| BE-RECEIPTS-010 | Submit returns 201 without any receipt | `test_submit_returns_201_without_any_receipt` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-011 | Retry with the same receipt is 200 and creates nothing new | `test_retry_with_the_same_receipt_is_200_and_creates_nothing_new` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-012 | Retry with a different receipt is 409 and hides the review | `test_retry_with_a_different_receipt_is_409_and_hides_the_review` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-013 | A receipt cannot be bound to two reviews | `test_a_receipt_cannot_be_bound_to_two_reviews` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-014 | Malformed or weak receipt is 422 invalid receipt format × 3 | `test_malformed_or_weak_receipt_is_422_invalid_receipt_format` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-015 | Unknown request fields are 422 | `test_unknown_request_fields_are_422` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-016 | Status requires the right receipt | `test_status_requires_the_right_receipt` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-017 | Legacy exchange route is gone | `test_legacy_exchange_route_is_gone` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-018 | Rejected review reports reason and appeal deadline | `test_rejected_review_reports_reason_and_appeal_deadline` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-019 | Withdraw is idempotent and checks the receipt | `test_withdraw_is_idempotent_and_checks_the_receipt` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-020 | Withdraw with a stale version conflicts while active | `test_withdraw_with_a_stale_version_conflicts_while_active` | integration | 2 Dec 2026 | pass |
| BE-RECEIPTS-021 | Key rotation keeps receipts and drafts working | `test_key_rotation_keeps_receipts_and_drafts_working` | integration | 2 Dec 2026 | pass |

#### BE-REPORTS

`backend/tests/test_reports.py`: R11 review reporting (Review.md 5.4, 9.2): the nine reasons, member reports and their limits, anonymous reports

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-REPORTS-001 | The reason lists agree with each other | `test_the_reason_lists_agree_with_each_other` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-002 | Every reason is accepted and queued with its priority × 9 | `test_every_reason_is_accepted_and_queued_with_its_priority` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-003 | The old offensive code is stored as harassment | `test_the_old_offensive_code_is_stored_as_harassment` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-004 | Unknown reasons and the removal code are refused for members × 6 | `test_unknown_reasons_and_the_removal_code_are_refused_for_members` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-005 | Only published reviews by someone else can be reported | `test_only_published_reviews_by_someone_else_can_be_reported` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-006 | A visitor or a request without csrf cannot report | `test_a_visitor_or_a_request_without_csrf_cannot_report` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-007 | A second open report is a conflict until the first is closed | `test_a_second_open_report_is_a_conflict_until_the_first_is_closed` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-008 | Details are limited to a thousand characters | `test_details_are_limited_to_a_thousand_characters` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-009 | Member limits count attempts and reset by window | `test_member_limits_count_attempts_and_reset_by_window` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-010 | The per review limit counts failed attempts too | `test_the_per_review_limit_counts_failed_attempts_too` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-011 | A restricted member cannot report | `test_a_restricted_member_cannot_report` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-012 | A member report writes the audit row and the outbox event together | `test_a_member_report_writes_the_audit_row_and_the_outbox_event_together` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-013 | A serious member report suspends the rating and closing it restores it × 3 | `test_a_serious_member_report_suspends_the_rating_and_closing_it_restores_it` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-014 | My reports lists only my own without staff fields | `test_my_reports_lists_only_my_own_without_staff_fields` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-015 | An anonymous report is accepted queued and keeps no address | `test_an_anonymous_report_is_accepted_queued_and_keeps_no_address` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-016 | An anonymous report is audited without personal data | `test_an_anonymous_report_is_audited_without_personal_data` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-017 | A failed challenge or a foreign origin creates nothing | `test_a_failed_challenge_or_a_foreign_origin_creates_nothing` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-018 | The network limit applies to everyone behind one address | `test_the_network_limit_applies_to_everyone_behind_one_address` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-019 | A repeat report from the same visitor answers the same and makes no second row | `test_a_repeat_report_from_the_same_visitor_answers_the_same_and_makes_no_second_row` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-020 | Unpublished and unknown reviews answer the same and create nothing | `test_unpublished_and_unknown_reviews_answer_the_same_and_create_nothing` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-021 | Malformed anonymous reports are refused × 9 | `test_malformed_anonymous_reports_are_refused` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-022 | The contact is for staff only | `test_the_contact_is_for_staff_only` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-023 | A removal request becomes a high priority report with a required contact | `test_a_removal_request_becomes_a_high_priority_report_with_a_required_contact` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-024 | A removal request needs a valid contact and a real statement × 6 | `test_a_removal_request_needs_a_valid_contact_and_a_real_statement` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-025 | Removal requests share the network limit and the challenge | `test_removal_requests_share_the_network_limit_and_the_challenge` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-026 | A phone number is a valid contact | `test_a_phone_number_is_a_valid_contact` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-027 | A nul character in a report is a validation error not a server error × 2 | `test_a_nul_character_in_a_report_is_a_validation_error_not_a_server_error` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-028 | A nul character in a member report is refused | `test_a_nul_character_in_a_member_report_is_refused` | integration | 2 Dec 2026 | pass |
| BE-REPORTS-029 | The same sample list is in `frontend/src/api/reports.test.ts`; a rule changed on one side must change on both. | `test_the_contact_check_agrees_with_the_one_in_the_public_form` | integration | 2 Dec 2026 | pass |

#### BE-RESET-MFA

`backend/tests/test_reset_mfa.py`: The operator command that removes a lost authenticator (app/jobs/reset_mfa.py).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-RESET-MFA-001 | It removes every factor audits and tells the person | `test_it_removes_every_factor_audits_and_tells_the_person` | integration | 2 Dec 2026 | pass |
| BE-RESET-MFA-002 | It refuses unknown accounts and a wrong confirmation | `test_it_refuses_unknown_accounts_and_a_wrong_confirmation` | integration | 2 Dec 2026 | pass |

#### BE-RESTRICTIONS

`backend/tests/test_restrictions.py`: R11 restrictions and sanction expiry (Moderation spec 6.4, P-01), the access matrix of the new routes, and the

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-RESTRICTIONS-001 | A restricted member cannot post edit attach or report but can still withdraw appeal and read | `test_a_restricted_member_cannot_post_edit_attach_or_report_but_can_still_withdraw_appeal_and_read` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-002 | A warning blocks nothing | `test_a_warning_blocks_nothing` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-003 | A suspended account is refused everywhere | `test_a_suspended_account_is_refused_everywhere` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-004 | A restriction created through the staff api takes effect at once | `test_a_restriction_created_through_the_staff_api_takes_effect_at_once` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-005 | An expired restriction stops blocking without the job and is ended and audited | `test_an_expired_restriction_stops_blocking_without_the_job_and_is_ended_and_audited` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-006 | An expired suspension re enables the account on the next request | `test_an_expired_suspension_re_enables_the_account_on_the_next_request` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-007 | A sanction with only a review date stays in force | `test_a_sanction_with_only_a_review_date_stays_in_force` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-008 | A reversed sanction does not block | `test_a_reversed_sanction_does_not_block` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-009 | The daily job still sweeps what no request met | `test_the_daily_job_still_sweeps_what_no_request_met` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-010 | Expiry by a request and by the job at once happens exactly once | `test_expiry_by_a_request_and_by_the_job_at_once_happens_exactly_once` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-011 | The retention route needs the token and is idempotent | `test_the_retention_route_needs_the_token_and_is_idempotent` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-012 | A wrong role request is audited with the route and what was needed | `test_a_wrong_role_request_is_audited_with_the_route_and_what_was_needed` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-013 | A stranger probing staff routes leaves no trace in the log | `test_a_stranger_probing_staff_routes_leaves_no_trace_in_the_log` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-014 | Repeated denials raise the security alert once | `test_repeated_denials_raise_the_security_alert_once` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-015 | Every caller gets the right answer on each new staff route × 7 | `test_every_caller_gets_the_right_answer_on_each_new_staff_route` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-016 | Staff writes need the csrf token and a trusted origin × 2 | `test_staff_writes_need_the_csrf_token_and_a_trusted_origin` | integration | 2 Dec 2026 | pass |
| BE-RESTRICTIONS-017 | Hostile input is refused or harmless and never leaks internals × 5 | `test_hostile_input_is_refused_or_harmless_and_never_leaks_internals` | integration | 2 Dec 2026 | pass |

#### BE-REVIEW-CRUD

`backend/tests/test_review_crud.py`: R07: edit an unpublished review, owner reads, member history, member withdraw, guest appeal,

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-REVIEW-CRUD-001 | A member edits a pending review as a new revision | `test_a_member_edits_a_pending_review_as_a_new_revision` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-002 | Edit validation and credentials | `test_edit_validation_and_credentials` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-003 | A guest edits with the receipt | `test_a_guest_edits_with_the_receipt` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-004 | Only unpublished reviews can be edited × 5 | `test_only_unpublished_reviews_can_be_edited` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-005 | Moving a member review onto a taken month is refused | `test_moving_a_member_review_onto_a_taken_month_is_refused` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-006 | Request changes sends a review back and the author resubmits | `test_request_changes_sends_a_review_back_and_the_author_resubmits` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-007 | The owner and staff can read one review and nobody else | `test_the_owner_and_staff_can_read_one_review_and_nobody_else` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-008 | Member history pages without gaps or repeats | `test_member_history_pages_without_gaps_or_repeats` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-009 | A member withdraws their own review by session | `test_a_member_withdraws_their_own_review_by_session` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-010 | A guest still withdraws with the receipt | `test_a_guest_still_withdraws_with_the_receipt` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-011 | B1, API.md 5.10: counted_rating is the contribution in an aggregate, for a Guest review as well. | `test_a_published_guest_review_reports_its_counted_rating` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-012 | A guest appeals a rejection with the receipt | `test_a_guest_appeals_a_rejection_with_the_receipt` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-013 | A late guest appeal is refused | `test_a_late_guest_appeal_is_refused` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-014 | My reviews keyword search and short note | `test_my_reviews_keyword_search_and_short_note` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-015 | My reviews reported filter only after a moderator decided | `test_my_reviews_reported_filter_only_after_a_moderator_decided` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-016 | Server calculates the overall rating for members | `test_server_calculates_the_overall_rating_for_members` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-CRUD-017 | Guest lists own reviews by scope secret without id or receipt | `test_guest_lists_own_reviews_by_scope_secret_without_id_or_receipt` | integration | 2 Dec 2026 | pass |

#### BE-REVIEW-PARAMETERS

`backend/tests/test_review_parameters.py`: `GET /review-parameters` publishes exactly the rules `GuestReviewCreate` enforces.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-REVIEW-PARAMETERS-001 | Seven required categories in review order | `test_seven_required_categories_in_review_order` | unit | 2 Dec 2026 | pass |
| BE-REVIEW-PARAMETERS-002 | Overall rating and note are required | `test_overall_rating_and_note_are_required` | unit | 2 Dec 2026 | pass |
| BE-REVIEW-PARAMETERS-003 | Published limits match the validation schema | `test_published_limits_match_the_validation_schema` | unit | 2 Dec 2026 | pass |
| BE-REVIEW-PARAMETERS-004 | Rating rules state the bayesian prior | `test_rating_rules_state_the_bayesian_prior` | unit | 2 Dec 2026 | pass |
| BE-REVIEW-PARAMETERS-005 | Community score × 4 | `test_community_score` | unit | 2 Dec 2026 | pass |

#### BE-REVIEW-POSTGRES

`backend/tests/test_review_postgres.py`

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-REVIEW-POSTGRES-001 | Guest vertical slice and retry deduplication | `test_guest_vertical_slice_and_retry_deduplication` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-POSTGRES-002 | Concurrent publish counts once | `test_concurrent_publish_counts_once` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-POSTGRES-003 | Random rating transitions equal full recompute | `test_random_rating_transitions_equal_full_recompute` | integration | 2 Dec 2026 | pass |
| BE-REVIEW-POSTGRES-004 | Conflict flag uses locked rating delta | `test_conflict_flag_uses_locked_rating_delta` | integration | 2 Dec 2026 | pass |

#### BE-REVIEW-UNIT

`backend/tests/test_review_unit.py`

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-REVIEW-UNIT-001 | Bangla guest name keeps nfc text | `test_bangla_guest_name_keeps_nfc_text` | unit | 2 Dec 2026 | pass |
| BE-REVIEW-UNIT-002 | Reserved guest names are rejected × 4 | `test_reserved_guest_names_are_rejected` | unit | 2 Dec 2026 | pass |
| BE-REVIEW-UNIT-003 | Feed cursor is stable and url safe | `test_feed_cursor_is_stable_and_url_safe` | unit | 2 Dec 2026 | pass |
| BE-REVIEW-UNIT-004 | Incremental rating aggregate matches full recompute | `test_incremental_rating_aggregate_matches_full_recompute` | unit | 2 Dec 2026 | pass |
| BE-REVIEW-UNIT-005 | Visit month rule uses configured display zone | `test_visit_month_rule_uses_configured_display_zone` | unit | 2 Dec 2026 | pass |

#### BE-RLS

`backend/tests/test_rls.py`

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-RLS-001 | Every public table has row level security | `test_every_public_table_has_row_level_security` | integration | 2 Dec 2026 | skip |

#### BE-SEED-CONTENT

`backend/tests/test_seed_content.py`: The destination seed content satisfies the database constraints and PF 17 provenance rules.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-SEED-CONTENT-001 | The five semester destinations are present once | `test_the_five_semester_destinations_are_present_once` | unit | 2 Dec 2026 | pass |
| BE-SEED-CONTENT-002 | Destination profile fields × 5 | `test_destination_profile_fields` | unit | 2 Dec 2026 | pass |
| BE-SEED-CONTENT-003 | Every record has provenance and fits its columns × 54 | `test_every_record_has_provenance_and_fits_its_columns` | unit | 2 Dec 2026 | pass |
| BE-SEED-CONTENT-004 | Record keys are unique within each destination | `test_record_keys_are_unique_within_each_destination` | unit | 2 Dec 2026 | pass |

#### BE-SMTP-PROVIDER

`backend/tests/test_smtp_provider.py`: The SMTP email provider (Gmail and others), against a fake SMTP server.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-SMTP-PROVIDER-001 | Sends with starttls and login | `test_sends_with_starttls_and_login` | unit | 2 Dec 2026 | pass |
| BE-SMTP-PROVIDER-002 | Bad credentials are a failure and a lost connection is ambiguous | `test_bad_credentials_are_a_failure_and_a_lost_connection_is_ambiguous` | unit | 2 Dec 2026 | pass |
| BE-SMTP-PROVIDER-003 | Production requires the smtp password | `test_production_requires_the_smtp_password` | unit | 2 Dec 2026 | pass |
| BE-SMTP-PROVIDER-004 | Brevo sends through the api and maps errors | `test_brevo_sends_through_the_api_and_maps_errors` | unit | 2 Dec 2026 | pass |

#### BE-STAFF-SITE

`backend/tests/test_staff_site.py`: The staff dashboard served at /staff, and the same-host exemption in the Origin check.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-STAFF-SITE-001 | Staff site is served with its own headers | `test_staff_site_is_served_with_its_own_headers` | unit | 2 Dec 2026 | pass |
| BE-STAFF-SITE-002 | Nothing is mounted without a bundle | `test_nothing_is_mounted_without_a_bundle` | unit | 2 Dec 2026 | pass |
| BE-STAFF-SITE-003 | Origin of the api own host is accepted and foreign is refused | `test_origin_of_the_api_own_host_is_accepted_and_foreign_is_refused` | unit | 2 Dec 2026 | pass |

#### BE-TOURS

`backend/tests/test_tours.py`: Tours P0/P1 acceptance paths against real PostgreSQL.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-TOURS-001 | Ac01 unverified member sees landing state but no tour data | `test_ac01_unverified_member_sees_landing_state_but_no_tour_data` | integration | 2 Dec 2026 | pass |
| BE-TOURS-002 | Tour creation idempotency replays and rejects key reuse | `test_tour_creation_idempotency_replays_and_rejects_key_reuse` | integration | 2 Dec 2026 | pass |
| BE-TOURS-003 | Ac04 policy uses verified attributes not request data | `test_ac04_policy_uses_verified_attributes_not_request_data` | integration | 2 Dec 2026 | pass |
| BE-TOURS-004 | Ac06 confirmation chat budget and safety are transactional | `test_ac06_confirmation_chat_budget_and_safety_are_transactional` | integration | 2 Dec 2026 | pass |
| BE-TOURS-005 | Ac13 code rotation and staff suspend restore | `test_ac13_code_rotation_and_staff_suspend_restore` | integration | 2 Dec 2026 | pass |
| BE-TOURS-006 | Permission matrix matches spec table | `test_permission_matrix_matches_spec_table` | integration | 2 Dec 2026 | pass |
| BE-TOURS-007 | Chat and tour reports reach the staff queue and resolve under lease | `test_chat_and_tour_reports_reach_the_staff_queue_and_resolve_under_lease` | integration | 2 Dec 2026 | pass |

#### BE-TRIP-BRIEFS

`backend/tests/test_trip_briefs.py`: E09: Saved Trip Briefs (Docs/api/API.md 5.24.3). Test IDs PLN-E09-01 to PLN-E09-10.

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-TRIP-BRIEFS-001 | Briefs need a member session and csrf | `test_briefs_need_a_member_session_and_csrf` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-002 | Create calculates on the server and seals contacts | `test_create_calculates_on_the_server_and_seals_contacts` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-003 | Create is idempotent without storing personal data | `test_create_is_idempotent_without_storing_personal_data` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-004 | Briefs are private to their owner | `test_briefs_are_private_to_their_owner` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-005 | Updates use the version | `test_updates_use_the_version` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-006 | Recalculate uses the current catalogue | `test_recalculate_uses_the_current_catalogue` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-007 | Copy and delete | `test_copy_and_delete` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-008 | List pages with a cursor | `test_list_pages_with_a_cursor` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-009 | The brief limit | `test_the_brief_limit` | integration | 2 Dec 2026 | pass |
| BE-TRIP-BRIEFS-010 | Brief validation × 4 | `test_brief_validation` | integration | 2 Dec 2026 | pass |

#### BE-TURNSTILE

`backend/tests/test_turnstile.py`: Server-side Turnstile validation against a mocked siteverify endpoint (PF 14.1).

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-TURNSTILE-001 | Disabled verifier does nothing and never calls cloudflare | `test_disabled_verifier_does_nothing_and_never_calls_cloudflare` | unit | 2 Dec 2026 | pass |
| BE-TURNSTILE-002 | Valid token is accepted and the form is complete | `test_valid_token_is_accepted_and_the_form_is_complete` | unit | 2 Dec 2026 | pass |
| BE-TURNSTILE-003 | Missing token fails without calling cloudflare × 1 | `test_missing_token_fails_without_calling_cloudflare` | unit | 2 Dec 2026 | pass |
| BE-TURNSTILE-004 | Success hostname and action must all match × 4 | `test_success_hostname_and_action_must_all_match` | unit | 2 Dec 2026 | pass |
| BE-TURNSTILE-005 | Network retry reuses the same idempotency key | `test_network_retry_reuses_the_same_idempotency_key` | unit | 2 Dec 2026 | pass |
| BE-TURNSTILE-006 | Server error is retried once then succeeds | `test_server_error_is_retried_once_then_succeeds` | unit | 2 Dec 2026 | pass |
| BE-TURNSTILE-007 | Unreachable cloudflare is a 503 never a pass and never a challenge failure × 4 | `test_unreachable_cloudflare_is_a_503_never_a_pass_and_never_a_challenge_failure` | unit | 2 Dec 2026 | pass |
| BE-TURNSTILE-008 | Remote address is optional | `test_remote_address_is_optional` | unit | 2 Dec 2026 | pass |

#### BE-VERIFICATION-APPLICATION

`backend/tests/test_verification_application.py`: The Verified Member application (Features/Verified user sign-up form.md): acceptance criteria VF-01 to VF-11

| ID | Test case | Test function | Type | Added | Last result |
|---|---|---|---|---|---|
| BE-VERIFICATION-APPLICATION-001 | Vf01 an unverified email cannot start | `test_vf01_an_unverified_email_cannot_start` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-002 | Vf02 under 18 is refused at step 2 and nothing is uploaded | `test_vf02_under_18_is_refused_at_step_2_and_nothing_is_uploaded` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-003 | Vf03 a linked phone or document is refused without naming the account | `test_vf03_a_linked_phone_or_document_is_refused_without_naming_the_account` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-004 | The same image on another account is a risk flag and escalates | `test_the_same_image_on_another_account_is_a_risk_flag_and_escalates` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-005 | A new account is flagged and a moderator cannot approve it | `test_a_new_account_is_flagged_and_a_moderator_cannot_approve_it` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-006 | Vf04 a selfie needs a server issued challenge | `test_vf04_a_selfie_needs_a_server_issued_challenge` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-007 | Evidence is cleaned sealed and the original deleted | `test_evidence_is_cleaned_sealed_and_the_original_deleted` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-008 | Vf05 approval writes one verification and one attribute row and destroys the number | `test_vf05_approval_writes_one_verification_and_one_attribute_row_and_destroys_the_number` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-009 | Vf06 two moderators cannot decide the same application | `test_vf06_two_moderators_cannot_decide_the_same_application` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-010 | Vf09 cooldowns grow and a fake document bans the person and the document | `test_vf09_cooldowns_grow_and_a_fake_document_bans_the_person_and_the_document` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-011 | Asking to reapply on the new form is no strike | `test_asking_to_reapply_on_the_new_form_is_no_strike` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-012 | Phone codes are limited and expire after three wrong tries | `test_phone_codes_are_limited_and_expire_after_three_wrong_tries` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-013 | Drafts expire and renewal reminders go out once | `test_drafts_expire_and_renewal_reminders_go_out_once` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-014 | A retried submit returns the first answer | `test_a_retried_submit_returns_the_first_answer` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-015 | An overturned appeal writes the attributes | `test_an_overturned_appeal_writes_the_attributes` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-016 | Before the fix: the badge said Verified Member, Tours said NOT_VERIFIED and a new application said ALREADY_VERIFIED. | `test_an_approval_without_identity_details_is_not_shown_as_verified_and_may_apply` | integration | 2 Dec 2026 | pass |
| BE-VERIFICATION-APPLICATION-017 | Phone auto verify marks the phone verified when the code is requested | `test_phone_auto_verify_marks_the_phone_verified_when_the_code_is_requested` | integration | 2 Dec 2026 | pass |

### 2.2 Member app (Vitest)

Run with `cd frontend && npm test` (folder `frontend/`).

| Suite ID | Test file | What it covers | Cases | Last results |
|---|---|---|---|---|
| [FE-API-ACCOUNT](#fe-api-account) | `frontend/src/api/account.test.ts` |  | 2 | 2 pass |
| [FE-API-AUTH](#fe-api-auth) | `frontend/src/api/auth.test.ts` |  | 10 | 10 pass |
| [FE-API-CLIENT](#fe-api-client) | `frontend/src/api/client.test.ts` |  | 12 | 12 pass |
| [FE-API-GUESTS](#fe-api-guests) | `frontend/src/api/guests.test.ts` |  | 18 | 18 pass |
| [FE-API-IDEMPOTENCY](#fe-api-idempotency) | `frontend/src/api/idempotency.test.ts` |  | 8 | 8 pass |
| [FE-API-REPORTS](#fe-api-reports) | `frontend/src/api/reports.test.ts` |  | 11 | 11 pass |
| [FE-API-REVIEW-AUTHOR](#fe-api-review-author) | `frontend/src/api/reviewAuthor.test.ts` |  | 12 | 12 pass |
| [FE-API-REVIEWS](#fe-api-reviews) | `frontend/src/api/reviews.test.ts` |  | 20 | 20 pass |
| [FE-COMPONENTS-AUTH-ACCOUNT-UI](#fe-components-auth-account-ui) | `frontend/src/components/auth/AccountUi.test.ts` |  | 1 | 1 pass |
| [FE-COMPONENTS-COMMON-STAFF-ONLY](#fe-components-common-staff-only) | `frontend/src/components/common/StaffOnly.test.ts` |  | 5 | 5 pass |
| [FE-COMPONENTS-DESTINATION-RATING-SUMMARY](#fe-components-destination-rating-summary) | `frontend/src/components/destination/RatingSummary.test.ts` |  | 4 | 4 pass |
| [FE-DATA-PLACE-IMAGES](#fe-data-place-images) | `frontend/src/data/placeImages.test.ts` |  | 4 | 4 pass |
| [FE-HOOKS-USE-DESTINATION-CATALOG](#fe-hooks-use-destination-catalog) | `frontend/src/hooks/useDestinationCatalog.test.ts` |  | 5 | 5 pass |
| [FE-OFFLINE-ADVISORY-STATE](#fe-offline-advisory-state) | `frontend/src/offline/advisoryState.test.ts` |  | 12 | 12 pass |
| [FE-OFFLINE-DB](#fe-offline-db) | `frontend/src/offline/db.test.ts` |  | 7 | 7 pass |
| [FE-OFFLINE-DESTINATION-SOURCE](#fe-offline-destination-source) | `frontend/src/offline/destinationSource.test.ts` |  | 6 | 6 pass |
| [FE-OFFLINE-DRAFT-STORE](#fe-offline-draft-store) | `frontend/src/offline/draftStore.test.ts` |  | 11 | 11 pass |
| [FE-OFFLINE-FRESHNESS](#fe-offline-freshness) | `frontend/src/offline/freshness.test.ts` |  | 10 | 10 pass |
| [FE-OFFLINE-OFFLINE-IMAGES](#fe-offline-offline-images) | `frontend/src/offline/offlineImages.test.ts` |  | 4 | 4 pass |
| [FE-OFFLINE-PACKS](#fe-offline-packs) | `frontend/src/offline/packs.test.ts` |  | 14 | 14 pass |
| [FE-OFFLINE-SUBMIT-DRAFT](#fe-offline-submit-draft) | `frontend/src/offline/submitDraft.test.ts` |  | 34 | 34 pass |
| [FE-UTILS-AUTH-VALIDATION](#fe-utils-auth-validation) | `frontend/src/utils/authValidation.test.ts` |  | 6 | 6 pass |
| [FE-UTILS-DESTINATION-SORT](#fe-utils-destination-sort) | `frontend/src/utils/destinationSort.test.ts` |  | 13 | 13 pass |
| [FE-UTILS-NOTIFICATIONS](#fe-utils-notifications) | `frontend/src/utils/notifications.test.ts` |  | 3 | 3 pass |
| [FE-UTILS-REVIEW-AUTHOR](#fe-utils-review-author) | `frontend/src/utils/reviewAuthor.test.ts` |  | 19 | 19 pass |
| [FE-UTILS-REVIEW-PHOTOS](#fe-utils-review-photos) | `frontend/src/utils/reviewPhotos.test.ts` |  | 7 | 7 pass |
| [FE-UTILS-SAFE-STORAGE](#fe-utils-safe-storage) | `frontend/src/utils/safeStorage.test.ts` |  | 3 | 3 pass |

#### FE-API-ACCOUNT

`frontend/src/api/account.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-API-ACCOUNT-001 | notification calls (API.md 5.21) > saves only the editable preference fields | 2 Dec 2026 | pass |
| FE-API-ACCOUNT-002 | notification calls (API.md 5.21) > marks one item with PATCH and builds the inbox query | 2 Dec 2026 | pass |

#### FE-API-AUTH

`frontend/src/api/auth.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-API-AUTH-001 | account calls > send credentials, and never put a secret in the URL | 2 Dec 2026 | pass |
| FE-API-AUTH-002 | account calls > asks for the session without a body or a CSRF header | 2 Dec 2026 | pass |
| FE-API-AUTH-003 | account calls > login forgets the CSRF token, because a new session has a new one | 2 Dec 2026 | pass |
| FE-API-AUTH-004 | account calls > a write with a session carries X-CSRF-Token | 2 Dec 2026 | pass |
| FE-API-AUTH-005 | account calls > refetches the token and retries once when the server rejects it | 2 Dec 2026 | pass |
| FE-API-AUTH-006 | account calls > does not retry other errors | 2 Dec 2026 | pass |
| FE-API-AUTH-007 | account calls > turns server errors into ApiError with the code | 2 Dec 2026 | pass |
| FE-API-AUTH-008 | account calls > sign-in gives up with TIMEOUT when the connection stalls, instead of waiting forever | 2 Dec 2026 | pass |
| FE-API-AUTH-009 | account calls > reports a review with the CSRF token, to the reviews route | 2 Dec 2026 | pass |
| FE-API-AUTH-010 | account calls > password reset request sends only the email and the optional challenge token | 2 Dec 2026 | pass |

#### FE-API-CLIENT

`frontend/src/api/client.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-API-CLIENT-001 | slow network: read deadline > turns a stalled GET into a TIMEOUT error after READ_TIMEOUT_MS | 2 Dec 2026 | pass |
| FE-API-CLIENT-002 | slow network: read deadline > gives writes no default deadline | 2 Dec 2026 | pass |
| FE-API-CLIENT-003 | slow network: read deadline > still lets the caller cancel, without calling it a timeout | 2 Dec 2026 | pass |
| FE-API-CLIENT-004 | no internet > maps a failed fetch to NETWORK_ERROR | 2 Dec 2026 | pass |
| FE-API-CLIENT-005 | session expired > announces 401 AUTH_REQUIRED so the session can end | 2 Dec 2026 | pass |
| FE-API-CLIENT-006 | session expired > does not announce wrong credentials as an expired session | 2 Dec 2026 | pass |
| FE-API-CLIENT-007 | failureKind picks the right error state > ApiError: x -> offline | 2 Dec 2026 | pass |
| FE-API-CLIENT-008 | failureKind picks the right error state > ApiError: x -> timeout | 2 Dec 2026 | pass |
| FE-API-CLIENT-009 | failureKind picks the right error state > ApiError: x -> signin | 2 Dec 2026 | pass |
| FE-API-CLIENT-010 | failureKind picks the right error state > ApiError: x -> forbidden | 2 Dec 2026 | pass |
| FE-API-CLIENT-011 | failureKind picks the right error state > ApiError: x -> other | 2 Dec 2026 | pass |
| FE-API-CLIENT-012 | failureKind picks the right error state > Error: boom -> other | 2 Dec 2026 | pass |

#### FE-API-GUESTS

`frontend/src/api/guests.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-API-GUESTS-001 | guestTag > matches the spec test vector (parity with backend/app/guest_tag.py) | 2 Dec 2026 | pass |
| FE-API-GUESTS-002 | guestTag > is stable per browser and changes only on "start as a new guest" | 2 Dec 2026 | pass |
| FE-API-GUESTS-003 | guestTag > keeps one tag for the tab when storage is blocked | 2 Dec 2026 | pass |
| FE-API-GUESTS-004 | normalizeGuestName > trims and NFC-normalises | 2 Dec 2026 | pass |
| FE-API-GUESTS-005 | normalizeGuestName > returns null for blank input | 2 Dec 2026 | pass |
| FE-API-GUESTS-006 | normalizeGuestName > caps the name at 80 code points, counting Bangla correctly | 2 Dec 2026 | pass |
| FE-API-GUESTS-007 | guest name session > round-trips through localStorage and can be cleared | 2 Dec 2026 | pass |
| FE-API-GUESTS-008 | guest name session > is remembered for 30 days and forgotten after | 2 Dec 2026 | pass |
| FE-API-GUESTS-009 | guest name session > a visit renews the 30 days | 2 Dec 2026 | pass |
| FE-API-GUESTS-010 | guest name session > tolerates blocked storage | 2 Dec 2026 | pass |
| FE-API-GUESTS-011 | recordDailyVisit > sends exactly { first_visit }: never the name, tag or secret | 2 Dec 2026 | pass |
| FE-API-GUESTS-012 | recordDailyVisit > counts a browser once per Dhaka day and is new only on its first day | 2 Dec 2026 | pass |
| FE-API-GUESTS-013 | recordDailyVisit > two overlapping calls (StrictMode, two effects) send one request | 2 Dec 2026 | pass |
| FE-API-GUESTS-014 | recordDailyVisit > a failed request is retried on the next load | 2 Dec 2026 | pass |
| FE-API-GUESTS-015 | recordDailyVisit > treats a browser with the retired Guest #N keys as returning, then removes them | 2 Dec 2026 | pass |
| FE-API-GUESTS-016 | recordDailyVisit > still works with storage blocked (counted as new) | 2 Dec 2026 | pass |
| FE-API-GUESTS-017 | signOutGuest > forgets the name only: tag, visit dates and scope stay, so it is not a new visitor | 2 Dec 2026 | pass |
| FE-API-GUESTS-018 | signOutGuest > tolerates blocked storage | 2 Dec 2026 | pass |

#### FE-API-IDEMPOTENCY

`frontend/src/api/idempotency.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-API-IDEMPOTENCY-001 | Idempotency-Key header (R16) > is sent only when a key is given | 2 Dec 2026 | pass |
| FE-API-IDEMPOTENCY-002 | Idempotency-Key header (R16) > is never sent on public reads, which stay CORS simple requests | 2 Dec 2026 | pass |
| FE-API-IDEMPOTENCY-003 | Idempotency-Key header (R16) > is passed through by the review write helpers | 2 Dec 2026 | pass |
| FE-API-IDEMPOTENCY-004 | createIdempotencyKeys > keeps one key while the same request is retried | 2 Dec 2026 | pass |
| FE-API-IDEMPOTENCY-005 | createIdempotencyKeys > gives a changed request a new key, so the server never sees a reused key | 2 Dec 2026 | pass |
| FE-API-IDEMPOTENCY-006 | createIdempotencyKeys > starts over after reset (a success) | 2 Dec 2026 | pass |
| FE-API-IDEMPOTENCY-007 | createIdempotencyKeys > uses random UUIDs by default | 2 Dec 2026 | pass |
| FE-API-IDEMPOTENCY-008 | stableStringify > sorts keys at every level and keeps arrays in order | 2 Dec 2026 | pass |

#### FE-API-REPORTS

`frontend/src/api/reports.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-API-REPORTS-001 | report reasons > lists the nine reasons of Review.md 5.4 with both languages and no removal code | 2 Dec 2026 | pass |
| FE-API-REPORTS-002 | member report > uses the session and the CSRF token and sends the details as typed | 2 Dec 2026 | pass |
| FE-API-REPORTS-003 | anonymous report > sends no cookie and no CSRF token, only the challenge token, and trims what was typed | 2 Dec 2026 | pass |
| FE-API-REPORTS-004 | anonymous report > leaves out an empty contact, empty details and a missing token | 2 Dec 2026 | pass |
| FE-API-REPORTS-005 | removal request > sends the review, the statement, the required contact and the challenge token | 2 Dec 2026 | pass |
| FE-API-REPORTS-006 | my reports > reads the list with the cursor and the session | 2 Dec 2026 | pass |
| FE-API-REPORTS-007 | what went wrong > maps the server codes to a kind the screens turn into a sentence | 2 Dec 2026 | pass |
| FE-API-REPORTS-008 | what went wrong > turns a real refusal from the API into the matching kind | 2 Dec 2026 | pass |
| FE-API-REPORTS-009 | contact and review id checks > accepts an email address or a phone number and nothing else | 2 Dec 2026 | pass |
| FE-API-REPORTS-010 | contact and review id checks > treats an empty contact as fine when optional and as missing when required | 2 Dec 2026 | pass |
| FE-API-REPORTS-011 | contact and review id checks > recognises a review id as a person pastes it | 2 Dec 2026 | pass |

#### FE-API-REVIEW-AUTHOR

`frontend/src/api/reviewAuthor.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-API-REVIEW-AUTHOR-001 | GET /reviews/mine query (API.md 5.5a) > leaves empty values out | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-002 | GET /reviews/mine query (API.md 5.5a) > builds status, destination, cursor and limit | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-003 | GET /reviews/mine query (API.md 5.5a) > passes the opaque cursor through untouched | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-004 | GET /reviews/mine query (API.md 5.5a) > is a credentialed GET without a CSRF token | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-005 | member edit and withdraw (session + CSRF, never a receipt) > sends the version and only the changed fields with the CSRF token | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-006 | member edit and withdraw (session + CSRF, never a receipt) > can send an empty category set to clear it | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-007 | member edit and withdraw (session + CSRF, never a receipt) > withdraws with only the version | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-008 | member edit and withdraw (session + CSRF, never a receipt) > refreshes the CSRF token once and retries when the server refuses it | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-009 | guest edit and appeal (receipt in the body only) > puts the receipt in the JSON body, sends no cookie and keeps it out of the URL | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-010 | guest edit and appeal (receipt in the body only) > posts the appeal with the review id, receipt and a trimmed statement | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-011 | guest edit and appeal (receipt in the body only) > turns an API error into an ApiError with the code, never echoing the receipt | 2 Dec 2026 | pass |
| FE-API-REVIEW-AUTHOR-012 | owner view > encodes the id and is a credentialed GET | 2 Dec 2026 | pass |

#### FE-API-REVIEWS

`frontend/src/api/reviews.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-API-REVIEWS-001 | receipt (PF 13.2) > is abr1_ plus 43 base64url characters | 2 Dec 2026 | pass |
| FE-API-REVIEWS-002 | receipt (PF 13.2) > is different every time | 2 Dec 2026 | pass |
| FE-API-REVIEWS-003 | receipt (PF 13.2) > rejects malformed values | 2 Dec 2026 | pass |
| FE-API-REVIEWS-004 | category ratings (Review.md 3.1) > lists the seven frozen categories once | 2 Dec 2026 | pass |
| FE-API-REVIEWS-005 | category ratings (Review.md 3.1) > keeps only integer ratings from 1 to 5 | 2 Dec 2026 | pass |
| FE-API-REVIEWS-006 | buildGuestReviewPayload (API.md 5.2) > maps the form to the contract, trimming text and normalising the name to NFC | 2 Dec 2026 | pass |
| FE-API-REVIEWS-007 | buildGuestReviewPayload (API.md 5.2) > never sends a guest tag: the server derives it from the scope secret | 2 Dec 2026 | pass |
| FE-API-REVIEWS-008 | buildGuestReviewPayload (API.md 5.2) > never sends unknown fields while the API does not accept category ratings | 2 Dec 2026 | pass |
| FE-API-REVIEWS-009 | buildGuestReviewPayload (API.md 5.2) > sends only the rated categories once enabled | 2 Dec 2026 | pass |
| FE-API-REVIEWS-010 | buildGuestReviewPayload (API.md 5.2) > omits category_ratings when nothing was rated, even when enabled | 2 Dec 2026 | pass |
| FE-API-REVIEWS-011 | review language follows the text, not the interface (Gantt R09) > labels Bangla script as BN | 2 Dec 2026 | pass |
| FE-API-REVIEWS-012 | review language follows the text, not the interface (Gantt R09) > labels English as EN | 2 Dec 2026 | pass |
| FE-API-REVIEWS-013 | review language follows the text, not the interface (Gantt R09) > labels a real mix as MIXED | 2 Dec 2026 | pass |
| FE-API-REVIEWS-014 | review language follows the text, not the interface (Gantt R09) > ignores a few borrowed words and numbers | 2 Dec 2026 | pass |
| FE-API-REVIEWS-015 | review language follows the text, not the interface (Gantt R09) > returns null before any letters are typed | 2 Dec 2026 | pass |
| FE-API-REVIEWS-016 | the note is sent exactly as written > keeps a Bangla note in Bangla and an English note in English | 2 Dec 2026 | pass |
| FE-API-REVIEWS-017 | overallFromCategories (Review.md amendment A6: the overall rating is calculated) > has no value until all seven categories are rated | 2 Dec 2026 | pass |
| FE-API-REVIEWS-018 | overallFromCategories (Review.md amendment A6: the overall rating is calculated) > is the mean of the seven, rounded to the nearest whole star | 2 Dec 2026 | pass |
| FE-API-REVIEWS-019 | overallFromCategories (Review.md amendment A6: the overall rating is calculated) > stays between 1 and 5 | 2 Dec 2026 | pass |
| FE-API-REVIEWS-020 | overallFromCategories (Review.md amendment A6: the overall rating is calculated) > does not count a value that is not a whole number from 1 to 5 | 2 Dec 2026 | pass |

#### FE-COMPONENTS-AUTH-ACCOUNT-UI

`frontend/src/components/auth/AccountUi.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-COMPONENTS-AUTH-ACCOUNT-UI-001 | problemMessage: a password found in a data breach > names the problem in the reader language, not the generic letter-and-digit rule | 2 Dec 2026 | pass |

#### FE-COMPONENTS-COMMON-STAFF-ONLY

`frontend/src/components/common/StaffOnly.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-COMPONENTS-COMMON-STAFF-ONLY-001 | staffPageAccess (the /health guard) > waits while the session is still being checked | 2 Dec 2026 | pass |
| FE-COMPONENTS-COMMON-STAFF-ONLY-002 | staffPageAccess (the /health guard) > sends a guest away, named or not | 2 Dec 2026 | pass |
| FE-COMPONENTS-COMMON-STAFF-ONLY-003 | staffPageAccess (the /health guard) > sends a member without a staff role away, verified or not | 2 Dec 2026 | pass |
| FE-COMPONENTS-COMMON-STAFF-ONLY-004 | staffPageAccess (the /health guard) > shows the page to a moderator or a superadmin | 2 Dec 2026 | pass |
| FE-COMPONENTS-COMMON-STAFF-ONLY-005 | staffPageAccess (the /health guard) > sends everyone away when the server cannot confirm the session | 2 Dec 2026 | pass |

#### FE-COMPONENTS-DESTINATION-RATING-SUMMARY

`frontend/src/components/destination/RatingSummary.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-COMPONENTS-DESTINATION-RATING-SUMMARY-001 | bayesianScore (fallback for the server score) > matches the server formula (sum + 5 * 3.5) / (count + 5) | 2 Dec 2026 | pass |
| FE-COMPONENTS-DESTINATION-RATING-SUMMARY-002 | bayesianScore (fallback for the server score) > has no score without reviews and uses the threshold of five | 2 Dec 2026 | pass |
| FE-COMPONENTS-DESTINATION-RATING-SUMMARY-003 | bayesianScore (fallback for the server score) > stays between 1 and 5 and rises with the average | 2 Dec 2026 | pass |
| FE-COMPONENTS-DESTINATION-RATING-SUMMARY-004 | seeded progress (Review.md 6.1: the count is always shown) > says how many verified reviews exist toward the five needed | 2 Dec 2026 | pass |

#### FE-DATA-PLACE-IMAGES

`frontend/src/data/placeImages.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-DATA-PLACE-IMAGES-001 | place photos > cover every seeded slide | 2 Dec 2026 | pass |
| FE-DATA-PLACE-IMAGES-002 | place photos > are self-hosted WebP files that exist | 2 Dec 2026 | pass |
| FE-DATA-PLACE-IMAGES-003 | place photos > carry a complete open licence record, also listed in Docs/Image-Credits.md | 2 Dec 2026 | pass |
| FE-DATA-PLACE-IMAGES-004 | place photos > returns nothing for an entry without a photo | 2 Dec 2026 | pass |

#### FE-HOOKS-USE-DESTINATION-CATALOG

`frontend/src/hooks/useDestinationCatalog.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-HOOKS-USE-DESTINATION-CATALOG-001 | sharedDestinationList (loaded once per tab) > asks the server once and reuses the list | 2 Dec 2026 | pass |
| FE-HOOKS-USE-DESTINATION-CATALOG-002 | sharedDestinationList (loaded once per tab) > shares one request between pages asking at the same moment | 2 Dec 2026 | pass |
| FE-HOOKS-USE-DESTINATION-CATALOG-003 | sharedDestinationList (loaded once per tab) > asks again when the copy is older than five minutes | 2 Dec 2026 | pass |
| FE-HOOKS-USE-DESTINATION-CATALOG-004 | sharedDestinationList (loaded once per tab) > asks again when forced ("Try again", a connection change) | 2 Dec 2026 | pass |
| FE-HOOKS-USE-DESTINATION-CATALOG-005 | sharedDestinationList (loaded once per tab) > does not keep a failure: the next call asks again | 2 Dec 2026 | pass |

#### FE-OFFLINE-ADVISORY-STATE

`frontend/src/offline/advisoryState.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-OFFLINE-ADVISORY-STATE-001 | dhakaToday > uses the Asia/Dhaka calendar (UTC+6), not UTC | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-002 | advisoryState (same rules as backend advisory_state) > each state | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-003 | advisoryState (same rules as backend advisory_state) > first and last valid day are shown | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-004 | advisoryState (same rules as backend advisory_state) > stale only after more than stale_after_days since verification | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-005 | advisoryState (same rules as backend advisory_state) > not yet effective wins over expired, as on the server | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-006 | advisoryState (same rules as backend advisory_state) > around midnight Dhaka the state follows the Dhaka date, not the UTC date | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-007 | packAdapter > shows only advisories in effect today, recomputed offline | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-008 | packAdapter > reads stale_after_days from the top of the pack | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-009 | packAdapter > never presents an advisory of an expired pack as current (Handoff F1) | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-010 | packAdapter > builds a list summary with the recomputed advisory count | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-011 | packAdapter > turns pack reviews into published reviews without media links | 2 Dec 2026 | pass |
| FE-OFFLINE-ADVISORY-STATE-012 | packAdapter > marks a pack out of date after expires_at | 2 Dec 2026 | pass |

#### FE-OFFLINE-DB

`frontend/src/offline/db.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-OFFLINE-DB-001 | offline database > creates the packs, drafts and meta stores | 2 Dec 2026 | pass |
| FE-OFFLINE-DB-002 | offline database > stores and reads a pack by destination id | 2 Dec 2026 | pass |
| FE-OFFLINE-DB-003 | offline database > indexes drafts by state | 2 Dec 2026 | pass |
| FE-OFFLINE-DB-004 | offline database > never throws: a failing operation becomes an honest result | 2 Dec 2026 | pass |
| FE-OFFLINE-DB-005 | offline database > reports storage as unavailable when IndexedDB is missing | 2 Dec 2026 | pass |
| FE-OFFLINE-DB-006 | offline database > classifies storage errors | 2 Dec 2026 | pass |
| FE-OFFLINE-DB-007 | storage status > says unknown, not durable, when the browser reports nothing | 2 Dec 2026 | pass |

#### FE-OFFLINE-DESTINATION-SOURCE

`frontend/src/offline/destinationSource.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-OFFLINE-DESTINATION-SOURCE-001 | apiRequest refuseSavedCopy > returns a saved copy when the caller did not ask to refuse it | 2 Dec 2026 | pass |
| FE-OFFLINE-DESTINATION-SOURCE-002 | apiRequest refuseSavedCopy > throws SAVED_COPY for a saved copy when asked to refuse it | 2 Dec 2026 | pass |
| FE-OFFLINE-DESTINATION-SOURCE-003 | apiRequest refuseSavedCopy > accepts a live answer even when refusing saved copies | 2 Dec 2026 | pass |
| FE-OFFLINE-DESTINATION-SOURCE-004 | loadDestination (F2: the pack wins over the saved copy) > uses the pack when the service worker answered from its saved copy | 2 Dec 2026 | pass |
| FE-OFFLINE-DESTINATION-SOURCE-005 | loadDestination (F2: the pack wins over the saved copy) > keeps the saved copy when no pack is stored (R12 behaviour unchanged) | 2 Dec 2026 | pass |
| FE-OFFLINE-DESTINATION-SOURCE-006 | loadDestination (F2: the pack wins over the saved copy) > prefers live content over the pack when the server answers | 2 Dec 2026 | pass |

#### FE-OFFLINE-DRAFT-STORE

`frontend/src/offline/draftStore.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-OFFLINE-DRAFT-STORE-001 | who sees which draft (owner decision 7 Nov 2026) > a guest sees only guest drafts | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-002 | who sees which draft (owner decision 7 Nov 2026) > a member sees only their own drafts and pending ones | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-003 | who sees which draft (owner decision 7 Nov 2026) > with the sign-in unknown (offline), member drafts stay hidden | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-004 | who sees which draft (owner decision 7 Nov 2026) > a new draft written with the sign-in unknown is pending | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-005 | draft store > finds the newest visible draft for a destination | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-006 | draft store > keeps Bangla text, receipt and revision exactly | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-007 | draft store > back online with nobody signed in, pending drafts go to the guest | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-008 | draft store > a member confirmed online takes over pending drafts | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-009 | draft store > deletes one draft only | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-010 | draft store > keeps only drafts with something written or chosen | 2 Dec 2026 | pass |
| FE-OFFLINE-DRAFT-STORE-011 | stored review parameters > round-trips the last answer for offline use | 2 Dec 2026 | pass |

#### FE-OFFLINE-FRESHNESS

`frontend/src/offline/freshness.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-OFFLINE-FRESHNESS-001 | planFreshness (guideline table 5.3) > content changed: download | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-002 | planFreshness (guideline table 5.3) > same content, newer build: download to extend the expiry | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-003 | planFreshness (guideline table 5.3) > nothing changed | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-004 | planFreshness (guideline table 5.3) > withdrawn and not found: remove | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-005 | planFreshness (guideline table 5.3) > ignores answers about packs this device does not hold | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-006 | planFreshness (guideline table 5.3) > batches of at most 20 ids | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-007 | checkFreshness (reconnect run) > a failed check deletes nothing | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-008 | checkFreshness (reconnect run) > removes a withdrawn pack with a notice, marks an unchanged one checked | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-009 | checkFreshness (reconnect run) > keeps the pack and marks it "update available" when the update download fails | 2 Dec 2026 | pass |
| FE-OFFLINE-FRESHNESS-010 | checkFreshness (reconnect run) > does nothing and asks nothing when no pack is stored | 2 Dec 2026 | pass |

#### FE-OFFLINE-OFFLINE-IMAGES

`frontend/src/offline/offlineImages.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-OFFLINE-OFFLINE-IMAGES-001 | offlineImageUrls > lists the heading photo in both sizes and every place photo, once each | 2 Dec 2026 | pass |
| FE-OFFLINE-OFFLINE-IMAGES-002 | offlineImageUrls > is empty for a destination without photos | 2 Dec 2026 | pass |
| FE-OFFLINE-OFFLINE-IMAGES-003 | offlineImageUrls > only ever names self-hosted /images/ files | 2 Dec 2026 | pass |
| FE-OFFLINE-OFFLINE-IMAGES-004 | MAP_TILE_PATH > matches map tile addresses only | 2 Dec 2026 | pass |

#### FE-OFFLINE-PACKS

`frontend/src/offline/packs.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-OFFLINE-PACKS-001 | downloadPack > stores a pack whose bytes match the manifest hash, and asks for persistent storage | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-002 | downloadPack > refuses bytes that do not match the hash and keeps the old pack | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-003 | downloadPack > refuses an unknown schema version | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-004 | downloadPack > refuses a pack for another destination or another build than the manifest says | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-005 | downloadPack > keeps the old pack when saving fails (storage full) | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-006 | downloadPack > retries once after 409 superseded, waiting first, then succeeds | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-007 | downloadPack > gives up after the second 409 and keeps the old pack | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-008 | downloadPack > retries a cold-start timeout once | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-009 | downloadPack > does not retry while the browser reports no connection | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-010 | downloadPack > removes a stored pack only on a clear server answer (410 withdrawn) | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-011 | downloadPack > never removes a pack when a check merely fails (network, 429, 503) | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-012 | downloadPack > reports a cancel without retrying | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-013 | packStore > saves, lists, replaces in place and deletes one pack only | 2 Dec 2026 | pass |
| FE-OFFLINE-PACKS-014 | packStore > records a freshness check without changing the content | 2 Dec 2026 | pass |

#### FE-OFFLINE-SUBMIT-DRAFT

`frontend/src/offline/submitDraft.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-OFFLINE-SUBMIT-DRAFT-001 | the answer table (guideline 6.4) > ApiError: NETWORK_ERROR → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-002 | the answer table (guideline 6.4) > ApiError: TIMEOUT → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-003 | the answer table (guideline 6.4) > ApiError: IDEMPOTENCY_REQUEST_IN_PROGRESS → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-004 | the answer table (guideline 6.4) > ApiError: CHALLENGE_FAILED → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-005 | the answer table (guideline 6.4) > ApiError: AUTH_REQUIRED → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-006 | the answer table (guideline 6.4) > ApiError: RATE_LIMITED → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-007 | the answer table (guideline 6.4) > ApiError: GUEST_WRITES_PAUSED → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-008 | the answer table (guideline 6.4) > ApiError: HTTP_502 → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-009 | the answer table (guideline 6.4) > ApiError: IDEMPOTENCY_KEY_REUSED → new-key | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-010 | the answer table (guideline 6.4) > ApiError: DRAFT_ALREADY_SUBMITTED → identity-spent | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-011 | the answer table (guideline 6.4) > ApiError: MEMBER_REVIEW_EXISTS → attention | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-012 | the answer table (guideline 6.4) > ApiError: RESERVED_DISPLAY_NAME → attention | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-013 | the answer table (guideline 6.4) > ApiError: VALIDATION_FAILED → attention | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-014 | the answer table (guideline 6.4) > ApiError: ACCOUNT_RESTRICTED → attention | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-015 | the answer table (guideline 6.4) > ApiError: NOT_FOUND → attention | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-016 | the answer table (guideline 6.4) > TypeError: x → retry | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-017 | the answer table (guideline 6.4) > reads Retry-After as seconds or as a date | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-018 | sending a stored draft > sends the draft identity and its own key, and keeps the receipt until confirmed | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-019 | sending a stored draft > D7: a lost response keeps the draft ready, and the retry reuses the same key | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-020 | sending a stored draft > D11 (trap 2): an edit after a lost response gets a new key and is reported as not applied | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-021 | sending a stored draft > D10: after "Start as a new guest" the draft still goes with the scope it was written under | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-022 | sending a stored draft > a draft saved before the scope copy existed takes the device scope once and keeps it | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-023 | sending a stored draft > D22: the daily limit keeps the draft ready and remembers when it can be sent | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-024 | sending a stored draft > D14: a field error needs a change; editing makes the draft ready again | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-025 | sending a stored draft > IDEMPOTENCY_KEY_REUSED gives a new key and keeps the identity | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-026 | sending a stored draft > DRAFT_ALREADY_SUBMITTED keeps the text under a new identity and removes the spent one | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-027 | sending a stored draft > a member request carries no guest scope or name | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-028 | start-up maintenance (guideline 6.1, 6.5) > D9: a send interrupted by a crash comes back as ready; receipts older than 7 days are deleted | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-029 | delete, clear all, export (guideline 6.6, 6.7) > Clear all removes this viewer’s unsent drafts only, never kept receipts or others’ drafts | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-030 | delete, clear all, export (guideline 6.6, 6.7) > D20: sign-out with "delete" removes that member’s unsent drafts only | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-031 | delete, clear all, export (guideline 6.6, 6.7) > D17: export has receipts only when confirmed, never acknowledged ones, never the scope or key | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-032 | guest scope write-through (Decisions 2026-11-08) > copies the existing value to IndexedDB without changing it | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-033 | guest scope write-through (Decisions 2026-11-08) > restores a lost localStorage value from IndexedDB, so the guest tag stays the same | 2 Dec 2026 | pass |
| FE-OFFLINE-SUBMIT-DRAFT-034 | guest scope write-through (Decisions 2026-11-08) > makes nothing up when both are empty | 2 Dec 2026 | pass |

#### FE-UTILS-AUTH-VALIDATION

`frontend/src/utils/authValidation.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-UTILS-AUTH-VALIDATION-001 | emailProblem > accepts ordinary addresses and ignores case and spaces | 2 Dec 2026 | pass |
| FE-UTILS-AUTH-VALIDATION-002 | emailProblem > rejects empty and malformed values | 2 Dec 2026 | pass |
| FE-UTILS-AUTH-VALIDATION-003 | passwordProblem (same rules as the API) > needs 10 to 128 characters with a letter and a digit | 2 Dec 2026 | pass |
| FE-UTILS-AUTH-VALIDATION-004 | passwordProblem (same rules as the API) > allows spaces and symbols (paste friendly) | 2 Dec 2026 | pass |
| FE-UTILS-AUTH-VALIDATION-005 | displayNameProblem > requires a name of at most 80 characters, trimmed | 2 Dec 2026 | pass |
| FE-UTILS-AUTH-VALIDATION-006 | passwordStrength > only rises with a valid, varied, longer password | 2 Dec 2026 | pass |

#### FE-UTILS-DESTINATION-SORT

`frontend/src/utils/destinationSort.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-UTILS-DESTINATION-SORT-001 | sortDestinations > keeps the server order for "name" and does not copy | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-002 | sortDestinations > puts Community Rating first, then Guest Feedback, then unrated | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-003 | sortDestinations > does not change the list it was given | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-004 | sortDestinations > keeps the name order between equal destinations | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-005 | sortDestinations > treats an older API build without `score` as unrated | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-006 | filterGuideItems > returns everything for ALL and an empty search | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-007 | filterGuideItems > filters by type | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-008 | filterGuideItems > searches titles and text in both languages, ignoring case | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-009 | filterGuideItems > combines type and search | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-010 | googleMapsUrl > builds the documented search link for a point | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-011 | googleMapsPlaceUrl > searches by name, region and country, encoded | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-012 | googleMapsPlaceUrl > leaves out a missing region | 2 Dec 2026 | pass |
| FE-UTILS-DESTINATION-SORT-013 | googleMapsPlaceUrl > falls back to the point without a name, and gives no link without either | 2 Dec 2026 | pass |

#### FE-UTILS-NOTIFICATIONS

`frontend/src/utils/notifications.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-UTILS-NOTIFICATIONS-001 | notification helpers > merges live items with a refetch, newest first and without duplicates | 2 Dec 2026 | pass |
| FE-UTILS-NOTIFICATIONS-002 | notification helpers > takes the category from the kind when the server does not send one | 2 Dec 2026 | pass |
| FE-UTILS-NOTIFICATIONS-003 | notification helpers > sends staff links to the staff dashboard and refuses anything that is not a route | 2 Dec 2026 | pass |

#### FE-UTILS-REVIEW-AUTHOR

`frontend/src/utils/reviewAuthor.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-UTILS-REVIEW-AUTHOR-001 | what an author may do in each state (Review.md 5.1, 5.2) > edits only PENDING and CHANGES_REQUESTED | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-002 | what an author may do in each state (Review.md 5.1, 5.2) > withdraws until the review is already withdrawn, deleted or rejected | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-003 | what an author may do in each state (Review.md 5.1, 5.2) > offers an appeal for a rejection before the deadline, once | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-004 | appeal statement length (API.md 5.6) > needs 20 to 2000 characters after trimming | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-005 | appeal statement length (API.md 5.6) > counts Bangla by code point, like the server | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-006 | diffEdit sends only what changed (API.md 5.5) > starts from the review as the server holds it | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-007 | diffEdit sends only what changed (API.md 5.5) > sends nothing when nothing changed | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-008 | diffEdit sends only what changed (API.md 5.5) > sends one changed field and no unchanged ones | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-009 | diffEdit sends only what changed (API.md 5.5) > turns the month input back into the first day of the month | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-010 | diffEdit sends only what changed (API.md 5.5) > ignores whitespace-only differences and normalises the text | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-011 | diffEdit sends only what changed (API.md 5.5) > sends the whole category set when it changed, and {} when cleared | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-012 | diffEdit sends only what changed (API.md 5.5) > does not resend an unchanged set, even in a different key order | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-013 | diffEdit sends only what changed (API.md 5.5) > drops out-of-range category scores instead of sending them | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-014 | diffEdit sends only what changed (API.md 5.5) > never sends null or undefined values | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-015 | public review filters (R09) > returns everything, in feed order, by default | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-016 | public review filters (R09) > filters by exact star rating | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-017 | public review filters (R09) > filters by photos and by author type | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-018 | public review filters (R09) > combines filters | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-AUTHOR-019 | public review filters (R09) > sorts without changing ties or the input | 2 Dec 2026 | pass |

#### FE-UTILS-REVIEW-PHOTOS

`frontend/src/utils/reviewPhotos.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-UTILS-REVIEW-PHOTOS-001 | checkMediaFiles (Review.md 8, A4) > accepts JPEG, PNG and WebP photos and an MP4 video | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-PHOTOS-002 | checkMediaFiles (Review.md 8, A4) > rejects SVG, GIF, other video formats and archives | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-PHOTOS-003 | checkMediaFiles (Review.md 8, A4) > applies 8 MiB to photos and 50 MiB to video | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-PHOTOS-004 | checkMediaFiles (Review.md 8, A4) > caps a review at five photos and one video, counting ones already attached | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-PHOTOS-005 | limits > allows 20 megapixels and rejects more | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-PHOTOS-006 | limits > allows a 60-second video and rejects longer ones | 2 Dec 2026 | pass |
| FE-UTILS-REVIEW-PHOTOS-007 | media metadata > needs a description and the ownership declaration | 2 Dec 2026 | pass |

#### FE-UTILS-SAFE-STORAGE

`frontend/src/utils/safeStorage.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| FE-UTILS-SAFE-STORAGE-001 | safeStorage (UI-Architecture U12) > returns null and does not throw when storage access is blocked | 2 Dec 2026 | pass |
| FE-UTILS-SAFE-STORAGE-002 | safeStorage (UI-Architecture U12) > reads and writes when storage works | 2 Dec 2026 | pass |
| FE-UTILS-SAFE-STORAGE-003 | safeStorage (UI-Architecture U12) > survives a full quota on write | 2 Dec 2026 | pass |

### 2.3 Staff app (Vitest)

Run with `cd staff && npm test` (folder `staff/`).

| Suite ID | Test file | What it covers | Cases | Last results |
|---|---|---|---|---|
| [ST-API](#st-api) | `staff/src/api.test.ts` |  | 9 | 9 pass |
| [ST-LOGIC](#st-logic) | `staff/src/logic.test.ts` |  | 19 | 19 pass |
| [ST-R11](#st-r11) | `staff/src/r11.test.ts` |  | 18 | 18 pass |

#### ST-API

`staff/src/api.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| ST-API-001 | staff API client > sends the session cookie, never caches, and keeps secrets out of the URL | 2 Dec 2026 | pass |
| ST-API-002 | staff API client > a write fetches the CSRF token once and reuses it | 2 Dec 2026 | pass |
| ST-API-003 | staff API client > refetches the token and retries once when the server rejects it | 2 Dec 2026 | pass |
| ST-API-004 | staff API client > sends decisions with an Idempotency-Key and the lease | 2 Dec 2026 | pass |
| ST-API-005 | staff API client > report transitions carry the lease and the version | 2 Dec 2026 | pass |
| ST-API-006 | staff API client > sign-in is made without a CSRF token, because no session exists yet | 2 Dec 2026 | pass |
| ST-API-007 | staff API client > turns API errors into StaffError with the code and field errors | 2 Dec 2026 | pass |
| ST-API-008 | staff API client > reports an unreachable API as NETWORK_ERROR | 2 Dec 2026 | pass |
| ST-API-009 | staff API client > notification operations use the right method, carry the CSRF token and never put addresses in the URL | 2 Dec 2026 | pass |

#### ST-LOGIC

`staff/src/logic.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| ST-LOGIC-001 | decisionsFor (mirrors the server state machine) > offers publish, reject or ask for changes for a waiting review | 2 Dec 2026 | pass |
| ST-LOGIC-002 | decisionsFor (mirrors the server state machine) > offers hide for a published review and restore for a hidden one | 2 Dec 2026 | pass |
| ST-LOGIC-003 | decisionsFor (mirrors the server state machine) > offers nothing for final states | 2 Dec 2026 | pass |
| ST-LOGIC-004 | decisionsFor (mirrors the server state machine) > has at least one reason for every decision | 2 Dec 2026 | pass |
| ST-LOGIC-005 | decisionsFor (mirrors the server state machine) > never offers ask-for-changes on a published, hidden or finished review | 2 Dec 2026 | pass |
| ST-LOGIC-006 | decisionsFor (mirrors the server state machine) > gives every reason a Bangla and an English text and a 2 to 60 character code | 2 Dec 2026 | pass |
| ST-LOGIC-007 | keeping staff screens fresh (no notification or queue delay) > polls the queue at least every 10 seconds and the inbox at least every 30 | 2 Dec 2026 | pass |
| ST-LOGIC-008 | keeping staff screens fresh (no notification or queue delay) > loads at once, on a timer while visible, and when the tab is shown again, and stops on cleanup | 2 Dec 2026 | pass |
| ST-LOGIC-009 | reportMoves > follows the report transition table | 2 Dec 2026 | pass |
| ST-LOGIC-010 | lease countdown > counts down and never goes negative | 2 Dec 2026 | pass |
| ST-LOGIC-011 | lease countdown > formats minutes and seconds | 2 Dec 2026 | pass |
| ST-LOGIC-012 | qrImageSource > encodes the raw SVG that Supabase returns so the browser can draw it | 2 Dec 2026 | pass |
| ST-LOGIC-013 | qrImageSource > draws a bare SVG document, as the API returns it | 2 Dec 2026 | pass |
| ST-LOGIC-014 | qrImageSource > accepts a base64 image and refuses anything else | 2 Dec 2026 | pass |
| ST-LOGIC-015 | idempotency keys > are unique and accepted by the API pattern | 2 Dec 2026 | pass |
| ST-LOGIC-016 | errorText > explains the codes staff meet, in both languages | 2 Dec 2026 | pass |
| ST-LOGIC-017 | errorText > falls back to the code for an unknown one, and to a plain line for a non-API error | 2 Dec 2026 | pass |
| ST-LOGIC-018 | errorText > knows which errors mean "reload" | 2 Dec 2026 | pass |
| ST-LOGIC-019 | verificationMoves and enforcementActions > mirror the server transition tables | 2 Dec 2026 | pass |

#### ST-R11

`staff/src/r11.test.ts`

| ID | Test case | Added | Last result |
|---|---|---|---|
| ST-R11-001 | report reasons > has a label in both languages for all nine reasons, the removal request and the older code | 2 Dec 2026 | pass |
| ST-R11-002 | reason catalogue > maps every review decision to a catalogue group with a built-in fallback | 2 Dec 2026 | pass |
| ST-R11-003 | reason catalogue > prefers the server list when it has arrived and falls back to the built-in one otherwise | 2 Dec 2026 | pass |
| ST-R11-004 | reason catalogue > is loaded once, shared, and a failed load is not remembered | 2 Dec 2026 | pass |
| ST-R11-005 | error messages for the new codes > explains a closed reopen window and a bad cursor in both languages | 2 Dec 2026 | pass |
| ST-R11-006 | recovery countdown and roles > counts whole days and hours left, and ends at the deadline | 2 Dec 2026 | pass |
| ST-R11-007 | recovery countdown and roles > offers reopen and export to a superadmin only | 2 Dec 2026 | pass |
| ST-R11-008 | audit filters > turns two chosen days into an inclusive start and an exclusive end | 2 Dec 2026 | pass |
| ST-R11-009 | audit filters > leaves empty fields out and trims the rest | 2 Dec 2026 | pass |
| ST-R11-010 | audit filters > sends every filter and the cursor, and nothing that is empty | 2 Dec 2026 | pass |
| ST-R11-011 | audit filters > loads the action list and the reason catalogue with plain reads | 2 Dec 2026 | pass |
| ST-R11-012 | audit export > returns the csv with the row count and whether it was cut off | 2 Dec 2026 | pass |
| ST-R11-013 | audit export > turns a refusal into a StaffError with the server code | 2 Dec 2026 | pass |
| ST-R11-014 | hide pending a decision, the lists and reopen > sends the report version, the lease and the keep-rating choice exactly as given | 2 Dec 2026 | pass |
| ST-R11-015 | hide pending a decision, the lists and reopen > lists rejected or hidden reviews with the cursor | 2 Dec 2026 | pass |
| ST-R11-016 | hide pending a decision, the lists and reopen > reopens with the version and reason and drops an empty note | 2 Dec 2026 | pass |
| ST-R11-017 | hide pending a decision, the lists and reopen > surfaces the server code when the window has closed | 2 Dec 2026 | pass |
| ST-R11-018 | queue row reason text > uses the server label, then the built-in one, then the code | 2 Dec 2026 | pass |

## 3. Manual test suites

Checked by hand; record a manual pass in the run log with `python tools/test-records/testrecords.py manual --suite "<name>" --passed N --failed N --blocked N --doc <file> --notes "..."`.

| Document | What it covers | Last recorded pass |
|---|---|---|
| [Docs/QA-Phase1-Manual-Test-Cases.md](../QA-Phase1-Manual-Test-Cases.md) | Phase 1 updates, moderation dashboard and member dashboard (manual QA) | none recorded |
| [Docs/Handoff-Testing.md](../Handoff-Testing.md) | R12 offline and installable app, R13 offline packs (manual, on devices) | none recorded |
| [Docs/Testing-and-Implementation-Irfan.md](../Testing-and-Implementation-Irfan.md) | Verified Members and Tours, staff dashboards (manual) | none recorded |
| [Docs/R08-Rating-Test-Cases.docx](../R08-Rating-Test-Cases.docx) | R08 ratings (manual) | none recorded |
| [Docs/R11-Reports-Moderation-Audit-Test-Cases.docx](../R11-Reports-Moderation-Audit-Test-Cases.docx) | R11 reports, moderation and audit (manual) | none recorded |

## 4. Removed test cases

None so far.

