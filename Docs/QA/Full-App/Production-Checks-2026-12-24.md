# Live readiness and deletion checks · 24 December 2026

Railway reported success for the API deployment of 9cf638188a912edda53dbb9f9ba4456297ff5f7e at 07:23:03 UTC. The live Vercel entry asset was index-CvtZZwig.js. Its references to PlacePage and ReviewReceiptPage match features in the comparison revision. The exact frontend revision remains unverified.

## First-visit offline reload

Chromium, 390 × 844, three separate fresh guest contexts. Go directly to /offline-packs, save Bandarban and wait for Ready and Open. Go offline and reload. The delay is measured from observing Open to the service worker state check immediately before disconnecting.

| Run | Delay | Controlled page | Worker installing | Offline reload |
|---|---:|---|---|---|
| 1 | 2 ms | No | Yes | ERR_INTERNET_DISCONNECTED |
| 2 | 2 ms | No | Yes | ERR_INTERNET_DISCONNECTED |
| 3 | 1,534 ms | Yes | No | Pack list and Open available |

The control waited for navigator.serviceWorker.controller, not a fixed delay. No packs were deleted in these three runs. The result concerns the entire application shell. Issue #299 concerns individual images when the guide itself works.

## Local data deletion on the live site

In a separate disposable profile, save Sylhet and Bandarban. Cancel deletion of Sylhet and verify two saved packs remain. Confirm deletion, reload online, and verify only Bandarban remains. After service worker activation, reload offline. Bandarban remained available and Sylhet was absent.

## Public API sample

Three k6 virtual users each visited three read-only routes once, with two seconds between requests per user. All nine responses were HTTP 200 and passed content checks. Median HTTP duration was 60.54 ms and maximum was 690.62 ms. These times include any edge caching. This small sample does not measure sustained capacity or authentication concurrency.

| Public API route | Observed durations in ms, rounded |
|---|---|
| /api/v1/health/ready | 691, 448, 448 |
| /api/v1/destinations | 672, 59, 56 |
| /api/v1/planner/destinations | 52, 61, 60 |

## Isolated checks

At 9cf6381 the staff suite passed 60 tests and operations passed 19. All 64 moderation and account deletion checks passed with disposable PostgreSQL fixtures after supplying the matching staff source required by a catalogue test. No live accounts were deleted and no live moderation decisions were submitted.
