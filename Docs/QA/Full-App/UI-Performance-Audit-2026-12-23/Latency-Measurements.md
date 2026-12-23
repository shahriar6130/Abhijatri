# Latency measurements

## Method
- **Operation timing:** Playwright drives the real UI at 390x844 in English.
  - *Done* is the wall time from the tap until the expected result is visible.
  - *First feedback* is the first DOM change after pointerdown.
  - *INP* comes from the Event Timing API.
  - Each operation was run 5 times per profile, after one warm-up.
- **The first-visit notice:** it covers buttons on phones (F1). The Slow 4G timings for Reply and Calculate were re-run after waiting for the notice and dismissing it. The blocked first run, median 6175 ms for Reply, is kept in `performance/ops_slow4g.json`.
- **API timing:** 100 sequential requests per read and 30 per write, one client, on the local server only. This is not a load test. P95 is the nearest-rank 95th percentile. Rapid sequential calls hit the API rate limits on two endpoints; their 429 counts are shown and should be read as rate limiting working, not as failures.

## User operations
| Operation | Role | Broadband done ms (median [min-max]) | Slow 4G done ms (median [min-max]) | Slow 4G first feedback ms | INP ms (Slow 4G) |
|---|---|---|---|---|---|
| Guest entry | anonymous | 327 [308-336] | 353 [338-415] | 6 | 48 |
| Sign-in | anonymous | 376 [364-420] | 595 [592-607] | 7 | 16 |
| Open destinations list | VER | 9 [7-11] | 16 [15-17] | 14 | n/a |
| Open destination guide | VER | 29 [28-99] | 45 [44-136] | 2 | n/a |
| Search destinations | VER | 219 [215-224] | 258 [244-354] | n/a | 24 |
| Open Community | VER | 284 [284-286] | 797 [791-806] | 13 | n/a |
| Load community feed | VER | 283 [230-285] | 797 [795-798] | 11 | n/a |
| Open a post | VER | 290 [287-293] | 861 [829-880] | 22 | 16 |
| Publish a reply | CMOD | 49 [35-51] | 71 [60-76] | 5 | n/a |
| Open notifications (bell) | VER | 17 [13-19] | 42 [41-48] | 8 | n/a |
| Open Tourmate | VER | 7 [7-9] | 16 [16-18] | 14 | n/a |
| Search tours | VER | 70 [57-72] | 251 [245-262] | 7 | 24 |
| Open a tour | PART | 289 [285-293] | 828 [816-830] | 20 | 32 |
| Send a chat message | ORG | 123 [32-125] | 861 [859-875] | 6 | 16 |
| Open Cost Planner | VER | 208 [207-209] | 570 [391-712] | 27 | n/a |
| Calculate an estimate | VER | 66 [64-72] | 277 [270-286] | 9 | 16 |
| Open Cost Splitter ledger | VER | 296 [295-297] | 839 [832-841] | 18 | 32 |
| Save an expense | VER | 225 [222-227] | 1365 [1361-1383] | 7 | 24 |
| Open moderation queue | CMOD | 7 [5-8] | 15 [14-17] | 14 | n/a |
| Switch language | VER | 20 [15-22] | 59 [53-71] | 1 | n/a |
| Switch theme | VER | 43 [40-54] | 89 [83-157] | 3 | 32 |

## API requests (local server)
| Request | Samples | Median ms | P95 ms | Min ms | Max ms | Statuses |
|---|---|---|---|---|---|---|
| GET destinations | 100 | 4.2 | 5.2 | 3.1 | 6.7 | 200: 100 |
| GET destination guide (Sajek) | 100 | 5.4 | 6.7 | 3.8 | 32.7 | 200: 100 |
| GET planner options (Sajek) | 100 | 5.2 | 7.1 | 1.4 | 73.1 | 200: 59, 429: 41 |
| GET communities | 100 | 9.4 | 11.4 | 7.6 | 12.7 | 200: 100 |
| GET community feed | 100 | 13.2 | 14.8 | 11.1 | 15.7 | 200: 100 |
| GET post | 100 | 12.2 | 19.5 | 10.0 | 26.0 | 200: 100 |
| GET post replies | 100 | 11.4 | 12.5 | 9.2 | 52.8 | 200: 100 |
| GET notifications | 100 | 6.1 | 6.8 | 5.0 | 7.7 | 200: 100 |
| GET notifications unread-count | 100 | 5.2 | 5.8 | 4.1 | 6.1 | 200: 100 |
| GET tours search | 100 | 13.9 | 15.7 | 11.1 | 16.2 | 200: 100 |
| GET tour | 100 | 23.5 | 25.6 | 18.0 | 38.5 | 200: 100 |
| GET tour messages | 100 | 11.9 | 13.1 | 9.8 | 14.3 | 200: 100 |
| GET ledger | 100 | 12.1 | 13.7 | 10.0 | 15.8 | 200: 100 |
| GET community moderation queue | 100 | 16.6 | 18.6 | 12.8 | 52.7 | 200: 100 |
| GET health + health/ready (navbar pair) | 100 | 2.6 | 3.8 | 2.3 | 5.0 | 200: 100 |
| POST tour chat message | 30 | 14.7 | 16.6 | 11.2 | 17.2 | 201: 29, 429: 1 |
| POST planner estimate | 30 | 6.1 | 6.9 | 1.6 | 6.9 | 200: 28, 429: 2 |

## Request waterfall: saving an expense (Slow 4G, 3 traced runs)
The POST is answered after about 375 ms. The expense appears only after about 1350 ms, following three sequential `GET /ledgers/{id}` calls, two expense reads, one `/changes` read and the health pair (`performance/diag_expense_waterfall_slow4g.json`, F14).

## Health checks per page change (Slow 4G)
There were 20 health requests over 10 page changes, finishing a median 337.5 ms after each change (`performance/health_per_navigation_slow4g.json`, F4).

## Findings
### F4: [Latency] Every page change sends two back-to-back server health checks
**P3 / severity low / Always (10/10)**. Issue: [#234](https://github.com/shahriar6130/Abhijatri/issues/234).

20 health requests for 10 page changes (`/api/v1/health` then `/api/v1/health/ready`, in sequence). On Slow 4G the pair finishes about 337 ms (median) after each page change. They also appear in the middle of the expense-save waterfall.

*Cause (confirmed (source)):* The effect depends on the pathname, so it runs on every route change.

*Evidence:* [health_per_navigation_slow4g.json](performance/health_per_navigation_slow4g.json), [api_latency_local.json](performance/api_latency_local.json)

### F14: [Latency] Saving an expense waits for three back-to-back ledger reloads after the server has already saved it
**P3 / severity low / 5/5 timed, 3/3 traced**. Issue: [#243](https://github.com/shahriar6130/Abhijatri/issues/243).

The POST is answered after about 375 ms, but the expense appears only after about 1350 ms. In between, the app loads `GET /ledgers/{id}` three times one after another, the new expense twice, `/changes` once and the health pair. Timed median 1365 ms [1361-1383] over 5 samples; same pattern in 3 of 3 traced runs.

*Cause (confirmed (waterfall)):* Navigation back to the ledger refetches it, and separate effects refetch it again before rendering the list.

*Evidence:* [diag_expense_waterfall_slow4g.json](performance/diag_expense_waterfall_slow4g.json), [ops_slow4g.json](performance/ops_slow4g.json)
