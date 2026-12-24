# Cost Splitter startup

At phone width the signed-in ledger list settled at 1,648 ms. The session check took 834 ms starting at 22 ms. The ledger request started at 859 ms and took 720 ms. Compare with 1,152 ms for the desktop reload and 582 ms for a desktop sidebar click. These observations use different entry paths and cache states.

## Method

[Live application](https://abhijatri.vercel.app) on 24 December 2026, Chromium 161. Deployment revision unknown. [Route timings](timings.csv) include direct signed-in loads at 1440 × 900 and 390 × 844, desktop sidebar navigation and a fresh guest session on simulated slow 3G at 400 kbps with 400 ms latency. One sample per route and condition. Mobile sizes are emulated.

Settled time tracks main text, loading indicators and API completion, including background checks. A 450 ms quiet window confirmed stability and is excluded. The measurements exclude final image decoding and later polling.

## GitHub tracking

- [PERF-05 · #295](https://github.com/shahriar6130/Abhijatri/issues/295) Cost Splitter: ledger list waits for session restoration on mobile reload
