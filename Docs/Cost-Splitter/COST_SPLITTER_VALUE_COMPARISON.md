# Cost Splitter Value Comparison: Abhijatri Against All Four Competitors Combined

**Date:** 22 December 2026. **Status:** Pending Team Approval. **Question answered:** what does the Abhijatri Cost Splitter give a user that they cannot get even by using Splitwise, Tricount, Settle Up and Splid together, and where do those four, combined, still beat it?

This file adds a table and charts to the [Competitive Analysis](COST_SPLITTER_COMPETITIVE_ANALYSIS.md). It uses only the evidence there: tags, sources S1 to S9, and audit test IDs. No new claims are made about the competitors.

---

## 1. How to Read This

- **"Best of the four combined"** is an imaginary app that takes the strongest documented answer from any of the four competitors for each need. Beating that app is a higher bar than beating any single competitor.
- **Tags:**
  - **[T]**: tested in our audit.
  - **[T\*]**: built, with passing automated tests.
  - **[O]**: stated on the provider's official page.
  - **[3]**: third-party report.
  - **[?]**: not stated in the sources read.
- **[?] is not a claim that a feature is missing.** It means the official listing or help page does not mention it. Before using any "only Abhijatri" row in public, check it by hand (decision D-08 in the V2 Specification).
- **The needs below are chosen for a group trip in Bangladesh, which is our target user.** A flat-sharing user in Europe would pick different needs and would score the competitors higher.

## 2. Comparison Table

| # | User need | Abhijatri today | Best of the four combined | Who offers that | Verdict for the user |
| --- | --- | --- | --- | --- | --- |
| 1 | Use the app in Bangla, with bKash, Nagad and Rocket as payment labels | Available [T] | Not in any listing [?] | None | **Only Abhijatri** |
| 2 | A payment counts only after the receiver confirms it | Available [T\*] (CS-SET-07) | Not stated [?] | None | **Only Abhijatri** (verify, D-08) |
| 3 | See exactly who got the extra paisa when a split does not divide evenly | Available [T] (CS-ALG-01) | Not stated [?] | None | **Only Abhijatri** |
| 4 | Nobody can silently change my expense; corrections need my approval | Available [T\*] (CS-EXP-08) | Not stated [?] | None | **Only Abhijatri** |
| 5 | Budget from the trip plan, then compare planned against actual | Available [T\*]: Trip Brief budget, TourMate Budget tab | No link to a trip planner [?] | None of the four. TravelSpend and Wanderlog (S8, S9) have trip budgets, but they are separate products | **Only Abhijatri** among the four |
| 6 | Spending charts without paying | Available, free [T\*] | Available [O] | Tricount ("review group spending"); Splitwise and Settle Up charge for it | Equal to Tricount |
| 7 | Equal, exact, percent and share splits in one app | Available [T] | Available [O] | Splitwise | Equal to Splitwise |
| 8 | Fewest transfers to settle up | Available [T]: exact minimum for up to 16 balances | Available [O] | Splitwise, Settle Up, Splid | Equal. Theirs can be switched off; ours cannot yet (V2-14) |
| 9 | Works offline | Available [T\*], not yet tried on a phone | Available [O] | All four | Equal on paper; ours is unproven in the field (V2-06) |
| 10 | Free, with no ads | Available | Available [O] | Tricount | Equal to Tricount |
| 11 | Enter an expense in a foreign currency | **Partial**: API only, no form field | Available [O], 150+ currencies | Splid, Tricount, Settle Up | **Competitors win** (V2-09) |
| 12 | Attach a receipt photo | **Not available** | Available, free [O] | Tricount | **Competitors win** (V2-08) |
| 13 | Push notification when someone pays or adds an expense | **Not available** for ledgers | Available [O] | Splitwise, Settle Up | **Competitors win** (V2-11) |

**Summary:** Abhijatri gives the user **5 things that none of the four documents** (rows 1 to 5), matches the best of them on **5** (rows 6 to 10), and is behind on **3** (rows 11 to 13). Of the 5 unique rows, 4 rest on competitors' silence, not on proof of absence ([?]). Row 5 is the most defensible, because none of the four is a trip-planning product.

## 3. Charts

Scoring used for the charts (one score per need from the table, 13 needs in all):

- **1:** Available.
- **0.5:** Partial, or behind a paid tier.
- **0:** not available, or not stated.

These are counts from the table, not measurements of quality. Section 2 of the Competitive Analysis has the cell-by-cell evidence.

### 3.1 Score out of 13 on the trip-in-Bangladesh needs

```mermaid
xychart-beta
    title "Needs met, out of 13 (from the table above)"
    x-axis ["Abhijatri", "Best of 4 combined", "Splitwise", "Tricount", "Settle Up", "Splid"]
    y-axis "Score" 0 --> 13
    bar [10.5, 8, 6.5, 6, 6, 4]
```

| App | Score | How it adds up |
| --- | --- | --- |
| Abhijatri | 10.5 | Rows 1 to 10 count 1 each; row 11 is Partial (0.5); rows 12 and 13 count 0 |
| Best of the four combined | 8 | Rows 6 to 13 count 1 each; rows 1 to 5 are not stated anywhere |
| Splitwise | 6.5 | Charts (0.5, Pro), splits 1, transfers 1, offline 1, currency 1, receipts 0.5 (Pro), push 1, price 0.5 (freemium) |
| Tricount | 6 | Charts 1, splits 0.5, transfers 0.5 (suggestions), offline 1, free 1, currency 1, receipts 1 |
| Settle Up | 6 | Charts 0.5 (Premium), splits 0.5, transfers 1, offline 1, price 0.5, currency 1, receipts 0.5 (Premium), push 1 |
| Splid | 4 | Splits 0.5, transfers 1, offline 1, price 0.5, currency 1 |

### 3.2 Where the 13 needs fall

```mermaid
pie showData
    title Abhijatri against the best of all four combined
    "Only Abhijatri (rows 1-5)" : 5
    "Equal to the best (rows 6-10)" : 5
    "Competitors ahead (rows 11-13)" : 3
```

## 4. What This Means for the User

1. **A Bangladeshi group can use one app instead of four and still get more.** Even a user who installed all four competitors would not get Bangla, bKash/Nagad labels, receiver-confirmed payments, visible paisa rounding, consent-based edits, or a budget that comes from their trip plan.
2. **The three gaps are the V2 travel priorities.** Foreign currency (V2-09), receipts (V2-08) and push notifications (V2-11) are exactly where the combined competitors win. Closing them would leave Abhijatri equal or ahead on all 13 needs.
3. **Do not overclaim.** Rows 2 to 4 are "only Abhijatri" because the competitors' official pages say nothing about them. Check them by hand before they go on a slide (D-08).

---

*Prepared for team review. It changes no product decision; the V2 Specification's decision register still governs.*
