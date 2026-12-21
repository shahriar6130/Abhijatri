# Community Module Audit Report

**Scope:** commits `e1879e0`, `7a04153`, `42ade03`, `12aa418` and the whole Community module (backend `backend/app/community/`,
member app `frontend/src/features/community/`, staff app `staff/src/screens/Community.tsx`, account deletion).
**Audited code:** `main` at `b46225d` (21 December 2026), which contains all four commits.
**Date:** 21 December 2026. **Branch for evidence and reproducing tests:** `issues/Community`.

## 1. Executive Summary

The Community module is in good health. Every main journey worked end to end in a real browser against the real API and
PostgreSQL: open and private communities, share link and join request, posting with pre-moderation, editing while pending,
replies and accepted answers, reports with automatic hiding, community and staff moderation, blocking, account deletion, and
the staff queue. Access control held in every probe (private communities answer 404 to outsiders, cross-community decisions
are refused, unverified members cannot join, post or block). All automated checks pass.

| | |
| --- | --- |
| Confirmed findings | **6** (all filed as GitHub issues #132 to #137) |
| Severity | Critical 0, High 0, **Medium 1**, Low 5 |
| Priority | P0 0, P1 0, **P2 1**, P3 5 |
| Production readiness | **Ready, with one P2 fix recommended first** (CA-01, photo upload failure). No finding blocks release. |

Production was checked read-only and signed out: the Community API is switched on there (section 4.4). No signed-in
production journeys were run, because no test accounts exist there and they would create real content.

## 2. Commit Review

### 2.1 `e1879e0` "minimal frontend uploaded for community functionality testing" (muhtasim-apon, 20 Dec 2026)

**Purpose.** Despite the message, this is the full Community UI plus more: the member screens (13 routes, about 2,700 lines
in `frontend/src/features/community/`), the API client `src/api/community.ts`, the staff Community section
(`staff/src/screens/Community.tsx`), the Delete my account page, a backup-restore script for account deletions
(`backend/scripts/account_deletions.py`, `service.reapply`), the additive `community` label on every post
(`schemas.py`), and doc updates. 42 files, +4,487 / -29.

**Quality.** High overall. The client follows the backend contract field for field (checked against `routes.py` and
`schemas.py`); menus are built from the server's `actions`, so the UI never offers what the server refuses; requests are
abortable; idempotency keys are kept per user action; the share token stays in the URL fragment and is removed from the
address bar on load (verified live); community data is kept in memory only and cleared on sign-out. Lazy routes split the
feature into five chunks. Unit tests: 25 new member-app tests, 3 staff tests, 2 restore-script tests.

**Problems found.**

- CA-01 (Medium): a failed photo upload leaves a pending post and a form that can no longer be sent (#132).
- CA-03 (Low): a malformed post address shows a generic error with Retry instead of Not found (#134).
- CA-04 (Low): the Delete permanently button is primary green, not danger red (#135).
- CA-05 (Low): the first `POST /me/deletion` always fails with `CSRF_INVALID` because the token rotated by reauth is ignored (#136).
- Process: the commit message does not describe the change, and unrelated work (account-deletion restore) is mixed in, which
  makes review and revert harder. Not filed as a defect.

**Backend part.** `service.reapply` correctly reuses `_erase`; the restore script is dry-run by default and refuses
mistakes (tested). Moving `audit.record` and `events.emit` out of `_erase` keeps `delete_account` behaviour unchanged
(`test_account_deletion.py` passes).

### 2.2 `7a04153` merge of PR #129

A merge commit with exactly the tree of `e1879e0` on top of `5e87b64`; no conflict resolution, nothing extra. Same findings.

### 2.3 `42ade03` "testing community endpoints phase 1" (muhtasim-apon, 20 Dec 2026)

**Purpose.** Rebuilds the staff bundle served by the API (`backend/app/staff_site/`) and states in three docs that
`community` was added to the production `FEATURE_FLAGS` (`ledgers,community`).

**Quality.** The bundle is reproducible: building `staff/` from this tree with `VITE_API_BASE_URL= npm run build -- --base=./`
produced the same file names (`index-BHAfzgCZ.js`, `index-BvsRC_Nx.css`), so the committed bundle matches the reviewed source.
The commit message again does not describe the change (no endpoints are tested in it). A signed-out check of the production API confirms the flag is on
(section 4.4).

### 2.4 `12aa418` merge of PR #130

A merge commit with exactly the tree of `42ade03`; nothing extra.

### 2.5 Interaction between the commits

`42ade03` correctly follows up `e1879e0`: the staff screens added in `e1879e0` only reach staff once the bundle is rebuilt,
and it was. Neither later commit fixes or regresses anything from `e1879e0`. Docs in both commits are consistent with each
other and with the code.

## 3. Full Module Assessment

### 3.1 What was checked

Backend: routes, policy (gate order and 404-before-403), posts, replies, reports and automatic hiding, moderation (community
and staff paths, leases, self-moderation, cross-community ids), membership, invitations, join requests, blocks, media,
limits, error catalogue. Frontend: routing, client, composer, post page, item menu and dialogs, cursor lists, cache,
moderation and manage screens, account deletion. Staff: Community queue, claim and decide.

### 3.2 Confirmed defects

| ID | Finding | Area |
| --- | --- | --- |
| CA-01 | Failed photo upload leaves a hidden pending post; resending is refused (`DUPLICATE_CLIENT_ID`), reloading creates a duplicate | Member composer, posts API |
| CA-02 | `reply_count` counts replies from blocked people; the feed says 1 reply, the post shows none | `schemas.posts()` |
| CA-03 | Malformed post id: generic error with useless Retry instead of Not found | Post page, edit page |
| CA-04 | Delete permanently button rendered in primary green | Account deletion page |
| CA-05 | Reauth's rotated CSRF token ignored; first delete request always 403 | Account deletion client |
| CA-06 | Bangla `DUPLICATE_CLIENT_ID` message says "expense" for Community posts and replies | Error catalogue |

Details, reproduction, root cause and fix are in each issue (section 5).

### 3.3 Risks and recommendations (not defects, no issue filed)

- **One report hides content at once (abuse risk).** Any signed-in account, including an unverified one that is not a member,
  can hide a published post in an open community with a privacy, harassment or safety report, until a moderator acts. This
  is the specified behaviour (Community.md, CB 5.3.16, 7.7) and is bounded by 20 reports a day per account and network and
  by "restored once, never auto-hidden again". Recommendation: watch the `community.auto_hidden` rate after launch and
  consider requiring a verified or member reporter, or two reporters, for the automatic hide.
- **Moderation badge counts what the owner cannot decide.** The owner's own reported post is counted in the badge and shown
  in the queue with "you cannot decide your own content" (it waits for staff). Consider leaving it out of the badge.
- **No end-to-end tests.** CF 12.2's Playwright journeys are not built (CF section 0 says so); the journeys were walked by
  hand. The scripts used for this audit could seed them.
- **Frontend has no lint script.** CI runs `npm run lint --if-present`, so the member app is never linted.
- **Commit hygiene.** Messages for `e1879e0` and `42ade03` do not describe their content.
- **Known, documented gaps** (CF section 0): scroll restoration, "new posts" pill, chunk prefetch. Not re-filed.

### 3.4 Verified as correct (selected)

Private community is 404 for outsiders, also by direct URL; moderator of one community cannot decide content of another
(404); only owner and moderators list join requests and invitations (403); unverified member cannot join, create, post or
block (`VERIFICATION_REQUIRED`); owner cannot leave without transfer (`OWNER_MUST_TRANSFER`); stale `expected_version` gives
`EDIT_CONFLICT`; invitation to an unknown or unverified person gives the same `INVITATION_NOT_ALLOWED` (no enumeration);
self-moderation refused in the UI and API; first posts and posts with a phone number wait for review and are flagged;
the share link works once in the fragment and is gone after reload; staff claim and publish from the staff queue; account
deletion anonymises posts as "Deleted member"; the public build carries no `/api/v1/admin` or ops reference.

## 4. Testing Report

### 4.1 Environment

- Code: `main` at `b46225d`. Python 3.13, uv 0.5.x, Node 22.23, PostgreSQL **16** (CI uses 17).
- Live stack: the real FastAPI app served by uvicorn on `:8000`, started from a pytest harness (`make_world` from
  `tests/community_support.py`) with the repository's stand-ins for Supabase Auth (`FakeGoTrue`), Redis (`fakeredis`) and
  Storage (`MediaStorage`), feature flags `community,ledgers`; member app on Vite `:5173` (proxy to `:8000`); staff app on
  Vite `:5175`. Seeded: superadmin, moderator, verified members Rina, Tanvir, Farhan, unverified member Nadia, open
  communities `sajek-valley` and `solo-travel`, private "Weekend hikers".
- Browser: Chromium (Playwright), desktop 1366x900 and 1280x800, tablet 768x1024, mobile 375x812. Session cookie
  `__Host-abhijatri_session` set directly.

### 4.2 Automated checks

| Check | Command | Result |
| --- | --- | --- |
| Backend lint | `uv run ruff check .` | Pass |
| Backend types | `uv run mypy` | Pass (167 files) |
| Backend unit tests | `uv run pytest -m "not integration"` | **628 passed** |
| Migrations | `alembic upgrade head`, `alembic check`, `alembic downgrade base` | Pass, models match |
| Backend integration (PostgreSQL) | `uv run pytest -m integration` | **802 passed**, 1 skipped (17.5 min) |
| Audit reproductions | `pytest tests/test_community_audit_findings.py` | 2 xfailed (defects reproduced) |
| Dependency audit (Python) | `uvx pip-audit` | No known vulnerabilities |
| Committed secrets | `.github/scripts/check_committed_secrets.py` | Pass |
| Member app audit | `npm audit --audit-level=moderate` | 0 vulnerabilities |
| Member app lint | `npm run lint` | **Not run: no lint script** (CI skips it too) |
| Member app types and build | `tsc -b`, `npm run build` | Pass |
| Member app tests | `npm test` (vitest) | **428 passed** (44 files, 25 Community) |
| Public build has no admin/ops code | grep of `dist` as in CI | Pass |
| Staff app types, build, tests | `tsc -b`, `vite build`, `vitest run` | Pass, **49 passed**; bundle identical to committed |
| Secret scan (gitleaks) | CI action | Not run locally (CI-only action) |
| Docker image build | `docker build` | Not run (no Docker daemon in the audit environment) |

### 4.3 Live journeys (all in Chromium, results checked on screen and in the API)

| Journey | Result | Evidence |
| --- | --- | --- |
| Community list, feed, filters | Pass | `journeys/a-list.png`, `a-feed.png` |
| New member posts a question: waits for review, edit while pending, My posts, not in feed | Pass | `b-composer.png`, `c-after-post.png`, `c-my-posts.png` |
| Unverified member: reads, gets "verify to write", can only report | Pass | `d-unverified-post.png` |
| Outsider opens a private community by URL: Not found | Pass | `d-private-nonmember.png` |
| Owner makes a share link; member opens it, sends a request; token gone after reload | Pass | `e-share-link.png`, `e-join-page.png`, `e-join-sent.png` |
| Owner approves the request; member sees the community | Pass | `f-join-requests.png`, `f-members.png` |
| Privacy report hides a post at once; owner cannot decide own post | Pass | `g-report-dialog.png`, `g-owner-queue.png` |
| Post with a phone number waits and is flagged | Pass | `h-queue-pending.png` |
| Accept an answer, reload keeps it; too-short reply refused in the form | Pass | `i-accepted.png` |
| Block author: their posts and replies disappear; blocked list | Pass (count bug CA-02) | `j-blocked-list.png` |
| Mobile and tablet: list, feed, manage, moderation, composer; no horizontal overflow | Pass | `k-mobile-*.png`, `k-tablet-*.png` |
| Staff: Community queue, claim, publish | Pass | `s-community.png`, `s-task.png`, `s-after-confirm.png` |
| Delete my account: wrong password refused, right password deletes and signs out | Pass (CA-04, CA-05) | `l-delete-page.png` |
| Photo post when the upload fails | **Fail (CA-01)** | `CA-01-*` |
| Malformed post address | **Fail (CA-03)** | `CA-03-*` |
| API probes: cross-community decision, member lists, invitations, join, leave, transfer, client-id reuse | Pass except CA-06 | `CA-06-api.log` |

No console errors from the Community screens other than the expected `4xx` answers in the adverse tests. One React warning
(`fetchPriority` prop) appears on the public entry page, outside the Community.

### 4.4 Blocked or not tested

| What | Why |
| --- | --- |
| Production, signed in | No production test accounts, and testing there would create real content. **Signed-out check done (21 Dec 2026, about 05:20 UTC):** `GET https://abhijatri-backend.up.railway.app/api/v1/health` -> 200; `GET /api/v1/communities` -> **401 `AUTH_REQUIRED`**. The local app answers 404 with the flag off and 401 with it on, so `community` **is** in production `FEATURE_FLAGS`, as `42ade03` says. |
| Real Supabase Auth and Storage | Only the repository's stand-ins were used. A successful photo upload in the browser could not be tested, because the stand-in upload URL is not a real server; photo approval is covered by the backend tests. |
| Email notifications | Not tested. In-app notifications appeared (bell count 2 for the member whose request and post were approved, see `CA-01-2`). |
| Firefox, Safari, real phones, screen readers | Only Chromium was available. Keyboard and screen-reader passes are still open (also noted in Frontend-Implemented.md). |
| Docker build, gitleaks | Not available locally; both run in CI. |

## 5. Issue Register

| ID | Title | Type | Severity | Priority | Area | Source | Issue |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CA-01 | Failed photo upload leaves a hidden pending post and the form cannot be sent | Bug | Medium | P2 | Member composer, posts API | `e1879e0` | [#132](https://github.com/shahriar6130/Abhijatri/issues/132) |
| CA-02 | `reply_count` includes replies from blocked people | Bug | Low | P3 | `schemas.posts()` | Pre-existing (`6d34786`) | [#133](https://github.com/shahriar6130/Abhijatri/issues/133) |
| CA-03 | Malformed post address shows generic error instead of Not found | UI-UX | Low | P3 | Post page, edit page | `e1879e0` | [#134](https://github.com/shahriar6130/Abhijatri/issues/134) |
| CA-04 | Delete permanently button is green, not red | UI-UX | Low | P3 | Account deletion page | `e1879e0` | [#135](https://github.com/shahriar6130/Abhijatri/issues/135) |
| CA-05 | First account-delete request always fails `CSRF_INVALID` | Integration | Low | P3 | Deletion client, CSRF cache | `e1879e0` | [#136](https://github.com/shahriar6130/Abhijatri/issues/136) |
| CA-06 | Bangla `DUPLICATE_CLIENT_ID` message mentions an expense | Bug | Low | P3 | Error catalogue | Pre-existing (Cost Splitter) | [#137](https://github.com/shahriar6130/Abhijatri/issues/137) |

**Why these classifications.** CA-01 is Medium/P2: no data is lost and nothing is exposed, but a normal failure (a dropped
upload on a phone) strands the author on a form that cannot be sent, leaves an invisible post for moderators, and leads to
duplicates on reload. The others are Low/P3: cosmetic or self-correcting, with no effect on data or access.

## 6. Evidence

All files are in `Docs/QA/Community/Evidence/` on branch `issues/Community`. Screenshots are unedited captures from the
running application.

| Finding | Files |
| --- | --- |
| CA-01 | `CA-01-1-upload-fails-after-post-saved.png`, `CA-01-2-retry-without-photo-already-sent.png`, `CA-01-3-orphan-pending-post-in-my-posts.png`, `CA-01-network.log` |
| CA-02 | `CA-02-1-feed-says-one-reply.png`, `CA-02-2-post-page-no-replies.png`, `CA-02-api.log`; test `test_reply_count_matches_the_replies_a_blocked_viewer_can_see` |
| CA-03 | `CA-03-1-malformed-post-id-generic-error.png`, `CA-03-2-missing-post-id-not-found-expected.png` |
| CA-04 | `CA-04-1-delete-button-is-green.png`, `CA-04-computed-style.log` |
| CA-05 | `CA-05-network.log` |
| CA-06 | `CA-06-api.log`; test `test_duplicate_client_id_message_is_not_about_expenses` |
| Passing journeys | `journeys/*.png` (section 4.3) |

Code references: `frontend/src/features/community/CommunityComposer.tsx` (`PostForm.submit`),
`backend/app/community/posts.py` (`create`, client-id check), `backend/app/community/schemas.py` (`posts`, reply counts),
`frontend/src/features/community/CommunityPost.tsx` (`PostView` error handling), `frontend/src/pages/AccountDeletionPage.tsx:104`,
`frontend/src/api/community.ts:178` (`confirmPassword`), `backend/app/errors.py:107`.

Reproducing tests: `backend/tests/test_community_audit_findings.py`, marked `xfail(strict=True)` so the suite stays green
now and fails as soon as a fix lands without removing the marker.

## 7. Production Readiness

**Blockers before release:** none.

**Fix before or soon after release (P2):** CA-01. Photos are a core part of field reports, and an upload failure on a
mobile connection is common.

**Lower priority (P3):** CA-02 to CA-06.

**Before relying on production:** the Community API is live there (flag confirmed on, section 4.4). Confirm that migrations
`0028` and `0029` ran on Supabase and run one photo post against real Storage.

## 8. Recommendations (in order)

1. **CA-01** (#132): keep the created post after a failed upload, offer Retry or Continue; add a component test.
2. **CA-02** (#133) and **CA-06** (#137): one-line backend fixes; remove the `xfail` markers in the same PR.
3. **CA-05** (#136): refresh the CSRF token after reauth; check the other reauth callers.
4. **CA-03** (#134) and **CA-04** (#135): small UI fixes.
5. Add Playwright journeys for the flows in section 4.3 (the audit scripts are a starting point), and a lint script for the
   member app so CI checks it.
6. After launch, monitor the automatic-hide rate (section 3.3) and decide whether reporters need to be verified.
