# UI / UX, performance, latency and offline audit: 23 Dec 2026

Evidence-based audit of the Abhijatri member app, staff dashboard and API on `main` at **`112caeb`**. Everything was run on a local copy with synthetic accounts. No deployed service was load-tested or changed.

## Contents
| File | What it holds |
|---|---|
| [Executive-Summary.md](Executive-Summary.md) | Verdict, scores, top 10 lists, release blockers |
| [UI-UX-Audit.md](UI-UX-Audit.md) | Screens, journeys, responsiveness, localization |
| [Performance-Audit.md](Performance-Audit.md) | Launch metrics, Lighthouse, bundle, project suites |
| [Latency-Measurements.md](Latency-Measurements.md) | Every timed operation and API request, with method |
| [Accessibility-Audit.md](Accessibility-Audit.md) | axe results and keyboard, focus and text-size checks |
| [Offline-Pack-Audit.md](Offline-Pack-Audit.md) | Service worker, packs, offline restart, offline chat |
| [Regression-Report.md](Regression-Report.md) | Older issues: fixed, still present, blocked |
| [Test-Cases.md](Test-Cases.md) | All 376 test cases with status and evidence |
| [GitHub-Issues-Index.md](GitHub-Issues-Index.md) | Findings and the issues raised for them |
| `screenshots/` | Evidence screenshots (synthetic accounts only) |
| `performance/` | Raw measurement files (JSON) and Lighthouse summaries |
| `evidence/` | axe results, per-suite case logs, the test scripts |

## Environment
| Item | Value |
|---|---|
| Tested branch | `main` |
| Tested commit | `112caeb` (`112caeb4364c50f3e94d894fdc264d94a42ac8f2`). `main` later moved to `106a395`, which changes only backend test files, so the shipped app is the same. |
| QA evidence branch | `issues/Community` |
| OS | macOS 15.6.1 (Apple silicon) |
| Stack | Local only: production build of the member app (`vite preview`, `/api` proxied as on Vercel), FastAPI on a local PostgreSQL, local stand-ins for Supabase Auth and Redis. Synthetic accounts and made-up content only. No deployed service was used. |
| Test date | 23 Dec 2026 |
| Browsers | Chromium 161.0.8219.4, Firefox 162.0.1, WebKit 27.2 (Playwright 1.66, headless) |
| Viewports | 320x568, 360x800, 390x844, 412x915, 768x1024, 1024x768, 1366x768, 1440x900, 1920x1080, plus landscape 844x390 and 800x360 |
| Languages / themes | Bangla (default) and English; light and dark |
| Network profiles | Unthrottled; Fast 4G (40 ms, 9 Mbps); Slow 4G (150 ms, 1.6/0.75 Mbps, CPU x4); Slow 3G (400 ms, 400 kbps, CPU x4); high latency (800 ms) available but not used for reported numbers |
| Accounts | Synthetic personas only (guest, unverified member, verified members, tour organizer and members, community owner and moderator, staff moderator, superadmin); no real user data |

## Method in brief
- **Functional and UX:** Playwright journeys per role, in Bangla and English, on phone and desktop. Screenshots were reviewed by hand where an automated check was ambiguous; those rows say so.
- **UI sweep:** 1909 automated checks (overflow, clipping, raw error codes, wrong-language text, touch-target size) over every main page for 8 roles x 5 configurations. They are counted separately from the 376 test cases (see Test-Cases.md).
- **Performance:** cold and warm loads with PerformanceObserver (LCP, CLS, long tasks), CDP network and CPU throttling, 5 samples per page and profile. Lighthouse mobile runs 3 times per page.
- **Latency:** 20 user operations x 5 samples per profile (wall time until the result is on screen, first DOM change after the tap, INP). API: 100 sequential requests per read and 30 per write on the local server. P95 is reported only where there are at least 20 samples.
- **Offline:** a persistent browser profile, a real restart while offline, interrupted downloads, and a shared-phone sign-out.
- **Accessibility:** axe-core (WCAG 2.0/2.1/2.2 A and AA) in light and dark, keyboard-only flows, and 130 % and 200 % text.
- **Not done:** the deployed site was not measured, because it could not be reached from the test machine. No load testing was done (out of scope by instruction).

Totals: **376 test cases: 337 pass, 37 fail, 2 blocked**, plus 1909 sweep checks (1833 pass, 76 flagged, triaged in UI-UX-Audit.md).
