# Tours guest loading

The guest entry screen settled in 9,039 ms. In a separate trace the session check ended at 5,433 ms, the Tours and LedgerView bundles started at 4,751 ms, and the access request ran from 8,432 to 8,943 ms. A signed-out visitor waited for a sign-in prompt. The 401 was expected.

[Selected resource timings](resources.csv) from the second trace. Transfers overlap.

## Method

[Live application](https://abhijatri.vercel.app) on 24 December 2026, Chromium 161. Deployment revision unknown. [Route timings](timings.csv) include direct signed-in loads at 1440 × 900 and 390 × 844, desktop sidebar navigation and a fresh guest session on simulated slow 3G at 400 kbps with 400 ms latency. One sample per route and condition. Mobile sizes are emulated.

Settled time tracks main text, loading indicators and API completion, including background checks. A 450 ms quiet window confirmed stability and is excluded. The measurements exclude final image decoding and later polling.

## GitHub tracking

- [PERF-01 · #292](https://github.com/shahriar6130/Abhijatri/issues/292) Tours: guests wait 9 seconds for a sign-in prompt on slow 3G
