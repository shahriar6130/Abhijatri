# Guest sign-in delay · 24 December 2026

[Live site](https://abhijatri.vercel.app) · 390 × 844 · normal connection · fresh guest browser context per engine · one direct load per path in each engine. The deployed SHA is unknown. The local comparison revision is 8027a794484ad9911b6aa0b73a122ddfbe2acfb4.

[Timings by browser](guest-startup.csv) measure navigation to the first observed sign-in link, then the first animation frame where a pointer hit test reached it. The control route is Saved Trips. These samples describe reproducibility, not population percentiles.

A guest can see no actionable sign-in control until around 2.55 seconds on the affected pages. The response arrives earlier. The affected main regions have no level-one heading. In the comparison revision, frontend/src/components/common/BootCurtain.tsx waits for a heading or a 2,500 ms fallback. Check both readiness paths when fixing this.

## Issue tracking

- [#300 · Guest sign-in blocked by the loading overlay](https://github.com/shahriar6130/Abhijatri/issues/300)
- [#302 · Ledger migration fixture rejects valid local socket URLs](https://github.com/shahriar6130/Abhijatri/issues/302)

[Migration test comparison](migration-test.md)
