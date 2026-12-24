# Guest sign-in delay · 24 December 2026

[Live site](https://abhijatri.vercel.app) · 390 × 844 · normal connection · fresh guest browser context per engine · one direct load per path in each engine. The deployed SHA is unknown. The local comparison revision is 8027a794484ad9911b6aa0b73a122ddfbe2acfb4.

[Timings by browser](guest-startup.csv) measure navigation to the first observed sign-in link, then the first animation frame where a pointer hit test reached it. The control route is Saved Trips. These samples describe reproducibility, not population percentiles.

A guest can see no actionable sign-in control until around 2.55 seconds on the affected pages. The response arrives earlier. The affected main regions have no level-one heading. In the comparison revision, frontend/src/components/common/BootCurtain.tsx waits for a heading or a 2,500 ms fallback. Check both readiness paths when fixing this.

## Language switching

Submit blank fields in Bangla, then switch to English without reloading. Labels update but errors keep their original language. This happened on guest entry, registration, sign-in and password reset request pages. Registration reproduced in all three browsers. The reverse direction also reproduced on the blank new-community form with writes blocked.

[Sign in](loginerr.png) · [Registration](registererr.png) · [Reset request](forgot-passworderr.png)

## Sylhet price data

The live estimate on 24 December returned HTTP 200 but listed meals in no_data. Two travellers, 15–17 January 2027, Economy, three meals per day, return bus from Dhaka, own stay and local transport. The result priced only the bus at ৳3,180. The branch seed includes a ৳205 expected meal price. Check the live catalogue version before closing #247.

[Estimate](estimate-heading.png) · [Budget](planner-budget-heading.png)

## Sylhet offline readiness

Fresh Chromium contexts at 390 × 844. Saved Sylhet without first visiting the guide. Disconnected when Open appeared, opened the guide and scrolled to Places to see.

| Delay before disconnect | Distinct photos decoded | Result |
|---|---:|---|
| 2 ms | 0 of 3 | Broken |
| 6,012 ms | 3 of 3 | Visible |
| 2 ms | 0 of 3 | Broken |

[Immediate disconnect](photos0.png) · [Delayed disconnect](photos6000.png)

Ratargul, Jaflong and Shatkora showed natural width 0 on failure and 640 px on success. Two carousel instances per image were counted once. In a separate restart test the saved guide still showed its offline notice and text.

## Issue tracking

- [#299 · Sylhet photos unavailable immediately after Ready](https://github.com/shahriar6130/Abhijatri/issues/299)
- [#300 · Guest sign-in blocked by the loading overlay](https://github.com/shahriar6130/Abhijatri/issues/300)
- [#301 · Stale validation messages after switching languages](https://github.com/shahriar6130/Abhijatri/issues/301)
- [#302 · Ledger migration fixture rejects valid local socket URLs](https://github.com/shahriar6130/Abhijatri/issues/302)
- [#247 · Sylhet economy meal price still missing in the live catalogue](https://github.com/shahriar6130/Abhijatri/issues/247#issuecomment-8024252600)

## Test coverage

[20 scenario records](test-cases.csv) · [Signed-in screen observations](routes.csv)

On the live public site, the signed-in Chromium sweep recorded 172 HTTP 200 responses from 35 navigations. It covered 26 direct routes, a destination guide link and eight sidebar transitions. A direct load is timed from navigation to stable main content and tracked fetch completion, including background requests. The 450 ms quiet check is excluded. These single observations do not represent population percentiles. HTTP success alone does not establish business correctness.

Guest checks covered 19 entry and public routes. Selected axe rules ran on signed-in pages at 320 and 1440 px and on guest pages at 320 px. This is partial accessibility coverage. Chromium, Firefox and WebKit opened the downloaded Bandarban guide without internet. On a separate offline Chromium restart, both Sylhet and Bandarban text guides reopened.

Ledger form checks covered date order, duplicate names and retaining Bangla budget values. Tour drafting preserved the title when changing language. Checks stopped before publishing content. No live staff decisions, identity submissions or load tests were performed. Automated backend and staff checks used isolated fixtures.

## Local checks at 8027a79

- Public frontend 806 passed, staff 52 passed, operations 19 passed. All built. The clean public frontend install passed the 1,024 KiB offline shell limit at 1,019 KiB. A previous build with pre-existing dependencies measured 1,039 KiB.
- An initial PostgreSQL run was interrupted by low local storage and discarded. The full isolated PostgreSQL 14.20 run finished with 1,662 passes, 2 setup errors (#302), 1 skip (missing local roles) and 2,843 warnings.
- Three targeted checks then passed with PGHOST and PGPORT and local NOLOGIN roles anon and authenticated. This includes both ledger migration checks and the row-level security and grants test. No production database was used.
