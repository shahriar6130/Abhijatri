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
