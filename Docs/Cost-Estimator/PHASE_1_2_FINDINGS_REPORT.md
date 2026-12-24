# Cost Estimator: Phase 1 and 2 Findings (Live E2E Testing and QA)

**Date:** 24 December 2026
**Tested by:** Claude, on the project leader's signed-in account in the Claude app's built-in browser on their MacBook, plus a local copy of `main` in the cloud for failure injection.
**Nothing was changed** in the code, the repository or GitHub. One test trip brief (and its copy) was created on your account to test saving, and both were deleted again (your brief list is back to 0). Three test estimates are still kept in that browser's local storage (Cox's Bazar, Sylhet, Sundarbans). You can delete them from the planner page.
**Status:** reviewed and approved by the project leader, who delegated the check to Claude (24 Dec 2026). F01–F17 are filed as GitHub issues #246–#262 with the `cost-estimator` label. F18 (app-wide) was filed later as #264 without the `cost-estimator` label.

---

## 1. Test environment

| Item | Value |
|---|---|
| Live frontend | https://abhijatri.vercel.app (Vercel). The planner chunk `PlannerPage-*.js` is byte-for-byte the same size (27,559 B) as a local build of `main` @ `834bb0a`. The main chunk differs by 72 bytes, which fits build-time environment keys. **Conclusion: the live planner runs `main` @ 834bb0a**, which matches what you said. |
| Live backend | https://abhijatri-backend.up.railway.app, Railway deployment `834bb0a` |
| Catalogue | Real (`is_demo: false`), rules `planner-rules-1.0.0`. Price-list hashes: Cox's Bazar `a2709166`, Sundarbans `f65bf4e0` |
| Browser | Claude built-in browser (Chromium) on macOS, signed in as a Verified Member. The pane was hidden for most of the session, so **paint metrics on live could not be measured** (a hidden page doesn't paint). |
| Local replica | `frontend/dist` built from `834bb0a`, served with gzip, `/api` proxied to the live Railway backend (same as `vercel.json`). Used for Lighthouse, axe and failure injection (Playwright + Chromium). |
| API scenario runs | Direct calls from the cloud container to the live API, spaced 2.2 s apart, so you never come near the 30/min limit |

Evidence folders: `screenshots/` (01–11 live, L01–L11 local replica) and `evidence/` (scripts, raw JSON responses, Lighthouse reports).

---

## 2. What works (verified)

| Area | Result | Evidence |
|---|---|---|
| **Arithmetic** | **44 of 44 cost lines across 13 successful scenarios recomputed independently and exactly matched**: unit price × quantity × Σ season factor, ceiling capacity, weekend 1.15 on Fri/Sat, public holiday 1.25 (21 Feb 2027), totals, per person, shared vs individual, rounding to BDT 10, weighted confidence and labels. | `evidence/verify.py`, `scenarios.json` |
| Worked UI case (Cox's Bazar, 4 people, Thu–Sat, standard, bus + hotel + CNG + Himchari) | Total ৳68,040 (range 49,610–90,880), ৳17,010 per person, shared ৳31,340, individual ৳36,700, confidence 0.7097 Medium. All checked by hand, line by line. | 03, 04 |
| Validation | Party 31, days 0 or 15, nights > days, past date, more than 730 days ahead, mismatched traveller types, unknown item, item from another destination, unknown field, empty body: all refused with `422` and a field code. Unknown destination: `404`. Client-side messages for missing destination and date. | `scenarios.json` S11–S27, 02 |
| Error handling (local replica) | Network failure, offline, 429 (shows "try again in 40 seconds"), 5xx, HTML 502 and a 30 s timeout all show clear bilingual messages and keep the form. | L02, L05, L07, L09, L11 |
| Double submission | The button switches to "Calculating…" and is disabled. Three extra clicks and five Enter presses sent **1** request. | `slow.js`, L06 |
| Changing the trip after a result | The old result dims and says "You changed the trip. The estimate below is for the previous details". | L10 |
| Offline copy | The last estimate per destination is kept on the device and listed after a reload. | reload test |
| Trip brief | Save, open, recalculate ("price list has not changed"), copy, export/print and delete (with an in-page confirmation) all work. | 05 |
| Bangla and mobile (375 px) | Full Bangla UI with Bangla digits, no horizontal overflow, readable cards. | 10, 11 |
| Keyboard | Logical tab order through all form fields, the button and the kept estimates, plus a skip link. | `axe.js` output |
| Transparency | Every line shows its unit, source type, publisher, check date, confidence and a source link. The rule version and price-list hash are shown. There's a disclaimer. | 04, 05 |

---

## 3. Performance (measured, with conditions)

| Metric | Value | Conditions |
|---|---|---|
| Live estimate API | p50 **349 ms**, p95 **521 ms**, max 571 ms (n = 20) | Single user, from the cloud container to Railway. |
| Live options API | p50 355 ms, p95 405 ms (n = 20) | Same |
| Live in-browser timings (your Mac) | TTFB 248 ms, DOMContentLoaded 926 ms. Options 393–810 ms, destinations 867 ms, `auth/session` **2,067 ms** | Hidden pane, first load of /planner. Paint metrics not available. |
| Lighthouse mobile, local replica | Performance **94–96** (3 runs), FCP 1.9–2.0 s, **LCP 2.4–2.6 s**, TBT 60–140 ms, CLS 0.006, total transfer 391 KiB | Simulated slow 4G, 4× CPU, gzip on. LCP element: the intro paragraph. |
| Lighthouse desktop, local replica | Performance 99, LCP 0.9 s | Desktop preset |
| Bundle | Main chunk `index-*.js` **517 KB raw / 164 KB over the wire**, loaded on every route. Lighthouse reports **71 KiB unused JS** in it. Planner chunk 27.5 KB raw / 9 KB. | Live resource timings + local build |
| Accessibility (Lighthouse) | 100 (en). axe found 1 serious contrast issue (see F12). | |

**Not measured, and why:** live LCP/INP (the pane was hidden), slow-network runs on live (throttling isn't available in this browser), and the NFR 50-user p95 load test. I didn't run it against production because it would trip the shared rate limits. It belongs on a local or staging stack in Phase 8.

---

## 4. Findings

Severity: Critical / High / Medium / Low / Enhancement. "Proposal" means the item is checked against the proposal commitments PC-xx from the Phase 0 report.

| ID | Severity | Type | Finding | Evidence | Issue |
|---|---|---|---|---|---|
| **F01** | **High** | UX / data integrity | **The planner starts with "Not needed" selected for transport, accommodation and local transport.** If a first-time user fills in the top of the form and presses Calculate, a 3-day Cox's Bazar trip for 4 shows **৳6,140 per person** (meals and a transfer only), not about ৳17,010 with bus, hotel and CNG. Nothing warns that travel and stay are left out, and the confidence still says "Medium". | 09 | [#246](https://github.com/shahriar6130/Abhijatri/issues/246) |
| **F02** | **High** | Missing data | **Food has no price for Sylhet or Bandarban (any tier), or for Sajek premium.** Every estimate there leaves meals out of the total and the per-person headline. Sylhet, 4 people, 3 days: ৳5,450 per person with no food. The only signal is the "incomplete" warning. Price-Sources.md lists this gap, but no issue tracks it. | 07, S04, S06, S07 | [#247](https://github.com/shahriar6130/Abhijatri/issues/247) |
| **F03** | **High** | Functional | **An estimate can total ৳0.** Options with no price for the chosen tier stay selectable (labelled "No price for this tier"). Sylhet premium with bus + hotel returns **৳0 total, ৳0 per person, an empty breakdown**, and is still kept on the device and offered for saving as a trip brief. Sylhet premium has no hotel, bus or CNG record at all. | 06, S05 | [#248](https://github.com/shahriar6130/Abhijatri/issues/248) |
| **F04** | **Medium** | Data integrity | **The Sundarbans 3-day boat package costs the same for a 1-day and a 6-day trip** (৳32,900 for 2 people), with **High** confidence and no warning. A 1-day, 0-night trip is charged a full cabin package. A 6-day trip leaves 3 days of stay and food out. Price-Sources.md mentions it as a known limit, but the user is never told. | 08, S08, S09 | [#249](https://github.com/shahriar6130/Abhijatri/issues/249) |
| **F05** | Medium | UX / trust | **The confidence percentage contradicts the label.** When an item is missing, the label is capped at Medium (spec D7), but the score shown is above 80%, for example "Medium (84%)" or "(88%)". Nothing says why. It reads as a bug. | 07 | [#250](https://github.com/shahriar6130/Abhijatri/issues/250) |
| **F06** | Medium | UX / calculation default | **Vehicle days default to every day of the trip**, while the option text says "one day is enough for most trips". Cox's Bazar, 4 people, 3 days: 2 CNGs × 3.3 season-days = ৳9,900. With 1 day it would be ৳3,000. | 03, 04 | [#251](https://github.com/shahriar6130/Abhijatri/issues/251) |
| **F07** | Medium | Proposal gap (PC-13) | **No budget input and no "can we afford it" answer.** The backend has `/planner/suggestions` with `budget_total` and `budget_fit`, but no screen calls it. | Code + UI | [#252](https://github.com/shahriar6130/Abhijatri/issues/252) |
| **F08** | Medium | Proposal gap (PC-13) | **No way to see "which choices change the total most"** (no compare or what-if). Users have to recalculate and remember the numbers themselves. | UI | [#253](https://github.com/shahriar6130/Abhijatri/issues/253) |
| **F09** | Medium | UX | **Reloading or going back loses every input and the result.** There's no URL state, so an estimate can't be bookmarked or shared. Only the device copy survives. | reload + back test | [#254](https://github.com/shahriar6130/Abhijatri/issues/254) |
| **F10** | Medium | Accessibility | **The primary button text has 4.28:1 contrast** (white on #528740 at 16 px; AA needs 4.5:1). Found by axe in both languages. Not covered by closed #177, which was about other elements. | `axe.js` | [#255](https://github.com/shahriar6130/Abhijatri/issues/255) |
| **F11** | Low | UX | **Quantities like "2 × 2.15" or "4 × 9.90" aren't explained.** 2.15 is two season-weighted nights and 9.90 is weekend-weighted meals. Capacities that aren't in the name (the transfer, capacity 3) explain why "2 ×" appears for 4 people. A lay user can't follow this. | 04 | [#256](https://github.com/shahriar6130/Abhijatri/issues/256) |
| **F12** | Low | Content | **The assumptions list things that weren't used**: "Vehicle for 3 days" when no vehicle was chosen, and "3 meals a day" for the Sundarbans, where meals are part of the package. | 08, 11 | [#257](https://github.com/shahriar6130/Abhijatri/issues/257) |
| **F13** | Low | Logic | **The station/airport transfer is "always included"**, even when intercity transport is "Not needed (own arrangement)". | 09 | [#258](https://github.com/shahriar6130/Abhijatri/issues/258) |
| **F14** | Low | Functional | **A malformed `200` response crashes the whole page** ("Something went wrong…", `Cannot read properties of undefined (reading 'id')`) instead of showing an error in place. It only happens if the backend misbehaves. | L03 | [#259](https://github.com/shahriar6130/Abhijatri/issues/259) |
| **F15** | Low | Copy | "1 days" and "Vehicle for 1 days" (plurals). "A copy of this estimate is kept on this phone" is shown on a desktop. | 05, 08 | [#260](https://github.com/shahriar6130/Abhijatri/issues/260) |
| **F16** | Low | UX | A trip-brief **Copy** is described as a way "to plan a variant", but a brief's trip details can't be edited. Only title, notes and contacts can. | brief test | [#261](https://github.com/shahriar6130/Abhijatri/issues/261) |
| **F17** | Enhancement | Performance | The main bundle (164 KB over the wire, 71 KiB unused) loads on every route. Mobile LCP is right at the 2.5 s "good" line on slow 4G. `auth/session` took 2.1 s on your first load. | §3 | [#262](https://github.com/shahriar6130/Abhijatri/issues/262) |
| **F18** | Low | SEO | No meta description (Lighthouse). This is app-wide, not specific to the planner. | Lighthouse | [#264](https://github.com/shahriar6130/Abhijatri/issues/264) |

**Already known, recorded rather than re-filed:** traveller type never changes a price (spec D2, audit GAP-15). The 10-trip accuracy check (PC-16) hasn't been done (audit GAP-16). No second-person review of prices (audit GAP-08). The Himchari entry fee has agreement G = 0 (sources disagree), and the Cox's Bazar premium bus fare is stale. Both are visible in the UI, which is correct behaviour.

**Retracted during testing:** the first slow-response test suggested double submission was possible. A targeted re-test showed the button is disabled and only one request is sent. That test was faulty, not the app.

---

## 5. Verified, estimated and assumed prices

Every price in the estimate comes from a catalogue record with a source type. The UI already separates them:

| Source type (as labelled) | Example | Classification |
|---|---|---|
| Official source | Bangladesh Railway fares (Sylhet train, confidence 100%) | Verified published tariff, as of its check date |
| Verified operator | Parjatan hotel tariff (Cox's Bazar), Sundarbans packages | Operator's published price, not a quote |
| Moderated traveller report | Bus fares, meals, CNG, Himchari | Estimate from dated guides or news, often a range midpoint |
| Planner assumption | CNG capacity 3 | Assumption, marked in the record |
| User input | Party, dates, tier, choices | User-provided |

Nothing on the live site presents a speculative price as verified. The gaps are coverage (F02, F03) and how stale or uncertain prices are summarised (F05).

---

## 6. Proposed next step (Phase 3, after your OK)

File F01–F17 as GitHub issues (F18 only if you want it), each with steps, expected vs actual results, screenshots, impact, a fix and acceptance criteria. I'd use the existing labels (`bug`, `severity: *`, `priority: P1–P3`, `area: *`, `ux`, `accessibility`, `type: missing-feature`) plus a new **`cost-estimator`** label, which I'd create only if you agree. F07 and F08 would go in as missing proposal requirements, and F17 as a performance enhancement.

Suggested priorities: **P1** for F01, F02, F03. **P2** for F04–F10. **P3** for F11–F18.
