# Abhijatri loading review · 24 December 2026

Live Chromium 161 run on [Abhijatri](https://abhijatri.vercel.app). The deployed revision was unknown.

## Priorities

1. **Slow first visit.** In fresh guest sessions at 400 kbps and 400 ms latency, Tours took 9.04 s to present the sign-in state. A second trace recorded the entry script at 0.57–4.71 s, Tours and LedgerView downloads starting at 4.75 s, then the access check at 8.43–8.94 s. The guest 401 was expected. Render the signed-out state once the session is known and defer member-only bundles. Retain server-side authorization.
2. **Serial requests.** On desktop My Reports, the session request finished at 566 ms, the CSRF request at 1,192 ms and reports at 1,614 ms. Check whether token preparation can safely overlap other work. Keep protections intact. On mobile Ledgers, session took 834 ms before a 720 ms ledger request.
3. **Feedback while loading.** On four signed-in planner loads, the form existed 500–800 ms before the selector received pointer events. Consider showing non-personalized controls earlier while keeping account actions gated.

## Signed-in screen timings

Normal connection. Same authenticated browser context across navigations. Desktop 1440 × 900 and phone-width 390 × 844. One observation per route per viewport, without CPU throttling. Each direct navigation reloaded the page. An emulated viewport does not measure physical phone performance.

Settled time estimates when main text stabilized, visible loading indicators cleared and tracked API fetches finished. It includes background checks such as notifications and excludes later requests and final image decoding. A 450 ms quiet period confirmed stability and is excluded from reported times. Link measurements start at click. See [request timings](timings.csv).

| Route | Desktop ms | Phone width ms |
|---|---:|---:|
| /overview | 1722 | 1140 |
| /destinations | 992 | 977 |
| /communities | 1329 | 1197 |
| /tours | 1106 | 1210 |
| /tours/find | 1078 | 1113 |
| /tours/find/people | 997 | 977 |
| /tours/new | 979 | 880 |
| /ledgers | 1152 | 1648 |
| /ledgers/new | 977 | 1108 |
| /trips | 1360 | 1111 |
| /offline-packs | 1021 | 1130 |
| /reviews/write | 1145 | 1046 |
| /account/reviews | 1247 | 963 |
| /account/reports | 1624 | — |
| /account/appeals | 1079 | — |
| /communities/invitations | 949 | — |
| /communities/new | 947 | — |
| /tours/requests | 1064 | — |
| /tours/invitations | 1097 | — |
| /tours/preferences | 1178 | — |

## Signed-in sidebar clicks, desktop

| Route | Settled ms |
|---|---:|
| /overview | 1031 |
| /destinations | 183 |
| /communities | 581 |
| /tours | 1147 |
| /ledgers | 582 |
| /offline-packs | 245 |
| /trips | 596 |
| /planner | 622 |

## Fresh guest sessions, simulated slow 3G

| Route | Settled ms |
|---|---:|
| /overview | 6870 |
| /destinations | 5793 |
| /communities | 6375 |
| /tours | 9039 |
| /ledgers | 7241 |
| /offline-packs | 6834 |

The guest results for sign-in gated routes cover the entry screen only.

## Actions and planner

- Guest Sylhet search filtered the list to one result in 10–13 ms in three trials. The guide heading appeared in 17–50 ms in two trials.
- A fresh guest saved Bandarban from Offline Packs. Saving feedback appeared after 10 ms and Open after 804 ms. Disconnected, the heading appeared 188 ms after Open and 122 ms after refresh with the offline-copy notice.
- Signed-in Cost Planner, four trials. Selectable at 618, 914, 709 and 805 ms. Cox’s Bazar choices arrived in 441, 78, 199 and 176 ms. Calculation feedback took 12–14 ms. Results appeared in 502, 445, 723 and 570 ms.
- Planner guest fresh visits took 1,722, 914 and 790 ms to become selectable. Repeat visits took 552, 908 and 557 ms. Slow 3G fresh visits took 6,228 and 6,257 ms, repeats 1,606 and 1,497 ms.

![Slow network planner sequence showing boot screen, loading card and form](planner-loading.jpg)

No posting, moderation, purchasing or load testing was performed. No signed-in API errors were recorded in the screen sweep. These are lab observations, not production percentiles.

[Planner timing](planner.csv) measures the gap between the destination field appearing in the DOM and passing a pointer hit test. This includes session restoration.

## GitHub tracking

- [PERF-01 · #292](https://github.com/shahriar6130/Abhijatri/issues/292) Tours: guests wait 9 seconds for a sign-in prompt on slow 3G
- [PERF-02 · #262](https://github.com/shahriar6130/Abhijatri/issues/262#issuecomment-8023641352) Shared entry script timing on slow 3G
- [PERF-03 · #293](https://github.com/shahriar6130/Abhijatri/issues/293) Cost Planner: destination selector stays blocked for 500–800 ms after rendering
- [PERF-04 · #294](https://github.com/shahriar6130/Abhijatri/issues/294) My Reports: session, CSRF and report requests run in sequence on reload
- [PERF-05 · #295](https://github.com/shahriar6130/Abhijatri/issues/295) Cost Splitter: ledger list waits for session restoration on mobile reload
- [PERF-06 · #296](https://github.com/shahriar6130/Abhijatri/issues/296) Cost Planner: slow first visit switches from full-page loader to another spinner
