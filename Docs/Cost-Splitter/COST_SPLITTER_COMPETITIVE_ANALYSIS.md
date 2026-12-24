# Cost Splitter Competitive Analysis

**Date:** 22 December 2026. **Purpose:** compare the Cost Splitter as it is today with leading expense-sharing apps, find where it is stronger or weaker, and give the team an honest story for a demonstration or a technical defence. **Status:** for team review.

Companion documents: [Audit Report](COST_SPLITTER_AUDIT_REPORT.md), [V2 Specification](COST_SPLITTER_V2_SPECIFICATION.md), [Value Comparison](COST_SPLITTER_VALUE_COMPARISON.md) (Abhijatri against all four competitors combined, with charts). The longer competitor research from 4 to 13 December is in [`Docs/Features/Cost-Splitter-System-Design.md`](https://github.com/shahriar6130/Abhijatri/blob/main/Docs/Features/Cost-Splitter-System-Design.md) section 4, with store reviews and Bangladesh context. This document updates that research against the feature as built and does not repeat it.

---

## 1. How Claims Are Labelled

| Tag | Meaning |
| --- | --- |
| **[T]** | Tested by us in this audit (our product only; see the Audit Report) |
| **[O]** | Documented by the provider on an official page: website, help centre or app-store description |
| **[3]** | Reported by a third party (store review, article) |
| **[?]** | Not verified: the sources read do not say. This is not a claim that the feature is missing |

Availability values in the matrix: **Available**, **Partial**, **Not available**, **Paid**, **Platform/region dependent**, **Not verified**.

- **Competitor apps:** none was installed or used, because that would have meant creating accounts in services outside the project. Every competitor cell is therefore [O], [3] or [?].
- **Our product:** "Available" for us means tested in this audit [T], or built and covered by passing automated tests [T*].

### Sources (all read in December 2026)

| # | Source | Read |
| --- | --- | --- |
| S1 | [Splitwise, App Store listing (UK)](https://apps.apple.com/gb/app/id458023433) | store copy of 17 Nov 2026, re-read 22 Dec |
| S2 | [Splitwise help: What is Simplify debts?](https://kb.splitwise.com/balances-and-expenses/what-is-simplify-debts) | 13 Dec |
| S3 | [Tricount features](https://tricount.com/en-us/expense-tracker-features) | 22 Dec |
| S4 | [Tricount help (currencies, group size, removed members)](https://help.tricount.com/d/61447) | 13 Dec |
| S5 | [Splid, App Store listing (UK)](https://apps.apple.com/gb/app/splid-split-group-bills/id991473495) | store copy of 19 Nov 2026, re-read 22 Dec |
| S6 | [Settle Up, App Store listing](https://apps.apple.com/app/id737534985) | store copy of 13 Dec 2026, re-read 22 Dec |
| S7 | [Settle Up tips](https://settleup.io/tips) | 13 Dec |
| S8 | [TravelSpend, App Store listing](https://apps.apple.com/us/app/id1434284824) | 13 Dec |
| S9 | [Wanderlog budgeting and expense splitting](https://wanderlog.com/travel-budget-expense-splitting-app) | 13 Dec |

TravelSpend and Wanderlog are the "other relevant" products. Both are travel apps that combine a trip budget with group splitting, which is the space Abhijatri is entering.

## 2. Feature Comparison

| Capability | Our Cost Splitter (today) | Splitwise | Tricount | Settle Up | Splid | Competitive assessment | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Groups, invitations | Available [T]: ledgers, invite links and personal links, placeholders who claim their name later | Available [O] | Available [O]; joining needs a login [O] | Available [O]; view-only browser link [O] | Available, no sign-up [O] | On par. Placeholders who claim a name later are unusual among the four | S1, S3, S5, S6; Audit CS-GRP-01, 09 |
| Roles and permissions | Available [T]: owner, organiser, participant, former; only the author edits; others request corrections | Not verified [?] | Not verified [?] | Owner restores archived groups [O] | Not verified [?] | Stronger: none of the four official pages describes author-only editing with approval | S6/S7; CS-EXP-08 |
| Expense entry | Available [T]; category chips; date; note | Available [O]; categories | Available [O] | Available [O] | Available [O] | On par | S1, S3, S5, S6 |
| Multiple payers | Available [T] | Available [O] | Not verified [?] | Available [O] | Available [O] | On par | CS-EXP-03 |
| Split: equal | Available [T] | Available [O] | Available [O] | Available [O] | Available [O] | On par | |
| Split: exact amounts | Available [T] | Available [O] | Available [O] ("set each person's share") | Not verified [?] | Available [O] ("unequally") | On par | |
| Split: percent | Available [T] | Available [O] | Not verified [?] | Not verified [?] | Reported [3] | On par with Splitwise | |
| Split: shares / weights | Available [T]; default weight per person | Available [O] | Not verified [?] | Available [O]; default weight per member [O] | Reported [3] | On par with Settle Up | S7 |
| Rounding transparency | Available [T]: integer paisa; "X got one extra paisa" shown | Not verified [?] | Not verified [?] | Not verified [?] | Not verified [?] | A real strength we can demonstrate | CS-ALG-01 |
| Balance calculation | Available [T]: sums to zero; matches independent recomputation | Available [O] | Available [O] | Available [O] | Available [O] | Accuracy proven only for ours | CS-BAL-01 |
| Debt simplification | Available [T]: exact minimum up to 16 balances | Available [O], optional per group [O] | "Suggested repayments" [O]; minimum not claimed | "Fewest possible transfers" [O]; can be switched off [O] | "As few payments as possible" [O] | On par. Ours cannot be switched off (V2-14) | S2, S3, S5, S6 |
| Settlement recording | Available [T]: bKash, Nagad, Rocket, cash, bank labels; overpay needs acknowledgement | Available [O]; Venmo/PayPal (US), Paytm (India): **Region dependent** [O] | "Payment request" [O]; bunq integration [O] | Available [O] | Available [O] | Ours fits Bangladesh; theirs link wallets we cannot use here | S1, S3 |
| Receiver confirms a payment | Available [T*]: pending until the receiver confirms; never counted as paid before | Not verified [?] | Not verified [?] | Not verified [?] | Not verified [?] | Possible differentiator, but we have not shown that the others lack it | CS-SET-07 |
| Settlement history | Available [T] with event trail | Activity feed [O] | Not verified [?] | Not verified [?] | Not verified [?] | On par or better | CS-SET-01 |
| Multiple currencies | **Partial**: API supports a foreign amount with a manual rate; no form field | 100+ currencies [O]; conversion is **Paid** (Pro) [O] | Available, daily rate [O] | Available, real-time rates [O]; editable rate [O] | 150+ currencies, auto-convert [O] | **Weaker**: the biggest travel gap (V2-09) | S1, S3, S4, S6, S5; CS-EXP-12 |
| Travel support | Available [T]: dates, budget per person per day, link to a TourMate tour, budget from a saved Trip Brief | Trips as groups [O] | "Strong focus" on trips [O] | Groups [O] | Groups [O] | Stronger on budget and planning; TravelSpend and Wanderlog are closest | S3, S8, S9 |
| Receipts | **Not available** (#185) | **Paid**: Pro storage and OCR [O] | Available, photos [O] | **Paid**: Premium photos [O] | Not described [?] | Weaker than Tricount (V2-08) | S1, S3, S6 |
| Analytics | Available [T*]: by category and day, budget versus actual | **Paid**: Pro charts [O] | "Review group spending" [O] | **Paid**: Premium statistics [O] | Not described [?] | Ours is free | S1, S3, S6 |
| Collaboration | Available [T*]: shared ledger, flags, corrections, activity feed | Comments, activity feed [O] | Shared [O] | Shared [O] | Optional online sharing [O] | On par; no comments (V2-16) | |
| Notifications | Partial [T*]: in-app; no push for ledgers yet | Push [O] | Not described [?] | Push [O] | Requested by reviewers [3] | Weaker (V2-11) | S1, S6, S5 |
| Offline | Available [T*]: device copy and queue; not field-tested | Offline entry [O] | Offline, sync later [O] | Works offline [O] | Fully offline [O] | On par in code; unproven on a phone (V2-06) | |
| Search, export, recovery | CSV export [T]; restore deleted expenses [T*]; no text search | CSV export [O]; search is **Paid** [O]; restore deleted [O] | Export not described [?] | CSV [O]; Excel is **Paid** [O] | PDF; Excel is **Paid** [O] | On par; search missing (V2-15) | |
| Security and privacy | Available [T]: 404 to outsiders, CSRF, no payment data, no ads, account numbers refused in notes | Not verified [?] | Privacy label mentions tracking [O] (Dec research) | Privacy label mentions tracking [O] (Dec research) | No account needed [O] | Stronger, but privacy labels change, so re-check before claiming | Design doc 4.2, 4.4 |
| Language | Bangla first, English toggle [T] | 7+ languages [O]; Bangla [?] | [?] | [?] | [?] | Stronger for Bangladesh | |
| Pricing | Free, no ads (current product) | Free with Pro subscription [O] | Free, no ads, no daily cap [O] | Free with Premium and Group Premium [O] | Free with in-app purchases [O] | Stronger today; long-term cost is unmodelled | S1, S3, S5, S6 |

## 3. Analysis

### 3.1 What our Cost Splitter already does better (verified)

1. **Bangladesh fit.** The product is Bangla-first, reads Bangla digits and lakh commas, and offers bKash, Nagad and Rocket payment labels. None of the four store descriptions mentions bKash or Nagad [O].
2. **Money you can check.** Amounts are stored as integer paisa. The rotating extra paisa is shown to the user, and the CSV export reconciles with the balances to the paisa [T].
3. **Edits need consent.** Only the author edits an expense. Organisers ask for a correction that the author approves, and every change is versioned [T*].
4. **Free analytics and budget versus actual.** Splitwise and Settle Up keep their charts behind a payment [O]. Ours are free and tied to the Trip Brief estimate [T*].
5. **Connected to trip planning.** A tour's Budget tab is the same ledger. A standalone ledger can link to a tour later, and a budget can come from the Cost Planner [T*].

### 3.2 Where it is weaker

1. **Foreign currency** has no form field (Partial). This matters for cross-border trips.
2. **Receipts** are missing. Tricount offers them free [O].
3. **Push notifications** are not used for ledgers. A payment waiting for confirmation may sit unseen.
4. **Not proven on real phones offline**, and not proven on the live stack with two people. The tests pass, but no field evidence exists (Audit sections 4 and 8).
5. **Duplicate names** (#184): a basic piece of hygiene that every account-based app gets for free.

### 3.3 Standard elsewhere but missing here

Foreign-currency entry, receipt photos, push notifications, text search, and a "simplify debts" off switch.

### 3.4 Done particularly well by competitors

| Idea | Who | Why it is good |
| --- | --- | --- |
| Editable exchange rate remembered for the next expense | Settle Up [O] | Fast and honest about the rate used |
| Default weight per member (a couple counts as 2) | Settle Up [O] | Fewer taps on every expense. We have it too |
| A view-only balance link that works without installing | Settle Up [O] | Easy for people who never sign up |
| Free, no daily cap, no ads | Tricount [O] | Trust. We match it today |
| Help page that says simplification never changes a total | Splitwise [O] | Explains a confusing feature. Our "Why?" link does the same per transfer |

### 3.5 One coherent product, not a clone

The strongest combination for Abhijatri has four parts:

- **Already built:** Settle Up-style weights and confirmed settlements.
- **Proposed for V2:** Tricount-style free receipts and a trip focus, plus foreign-currency entry with a manual rate.
- **Already built:** Abhijatri's own link from planned budget to actual spending.

All of it is delivered in Bangla, works on weak networks, and never touches money. V2 should close the travel gaps (currency, receipts, push, field-tested offline) rather than add generic features.

### 3.6 Unnecessary complexity for our users

| Skip | Reason |
| --- | --- |
| Recurring expenses | For flatmates and rent, not trips |
| Receipt OCR and itemisation | Expensive, paid-tier at Splitwise; revisit after receipts exist |
| In-app payments through bKash or Nagad APIs | Licensing and liability; the agreed rule is "track settlements, do not process payments" |
| Public or discoverable groups | Privacy risk; ledgers are private |
| 100+ currency live-rate feeds | A manual rate covers the realistic trips (India, Nepal, Bhutan, Thailand) without a paid data feed |

### 3.7 Features that could become a real advantage

1. Budget versus actual, per person per day, inside a group trip (V2-12). This builds on the Cost Planner, which competitors do not have.
2. Itinerary-linked expenses for TourMate tours (V2-13).
3. A Bangla "Ask to pay" message that the payer opens straight onto the settle screen (V2-10), with no wallet data stored.
4. Receiver-confirmed settlements as a visible trust feature. Before calling this unique, check by hand whether the four competitors offer anything similar (decision D-08).

## 4. Product Positioning and Defence

### 4.1 Talking points

- **What problem does it solve?** On a group trip, one person pays for the bus, another for the hotel, a third for dinner. At the end nobody agrees on who owes whom, and the shared money is settled by bKash, Nagad or cash. The Cost Splitter records each payment, splits it fairly to the paisa, and shows the fewest payments that settle everyone. A payment counts only after the person who received it confirms it.

- **Why inside a travel platform?** The same trip is already planned in Abhijatri:
  - the Cost Planner gives the expected budget
  - TourMate gives the group and the dates
  - the offline pack works without signal

  The ledger uses all three. A standalone app starts from zero every trip.

- **How does it compare with Splitwise or Tricount?**
  - **Matches:** the core features: groups, the four split methods, several payers, minimal repayments, settlement history and offline entry.
  - **Ahead:** Bangla, BDT and local payment labels; free analytics; budget versus actual; author-approved corrections.
  - **Behind:** foreign currency in the form, receipts and push notifications.

- **What is valuable today (verified)?** Correct maths, proven on the live site with ten controlled cases and an independent recomputation. Permission checks that refuse the risky actions. A clear record of every change. A free product with no ads.

- **What are the actual differentiators today?**
  1. Bangla-first, with local payment methods and paisa-exact rounding that is shown to the user.
  2. Budget versus actual linked to the Cost Planner and to tours.
  3. Author-approved corrections and receiver-confirmed settlements.

- **Which differentiators are only V2 proposals?** Receipts, foreign-currency entry, push reminders, the "Ask to pay" message, itinerary-linked expenses and a field-tested offline mode.

- **Why would a traveller use ours instead of a separate app?** The trip is already in Abhijatri, so there is nothing to set up twice. It speaks Bangla, it is free and ad-free, it never asks for wallet details, and it shows the budget beside the spending.

- **What limitations should we admit?**
  - There is no foreign-currency field yet.
  - There are no receipts.
  - Ledgers send no push notifications.
  - Offline mode has not been tried on a phone.
  - Two-person journeys have not been run on production.
  - Five open defects remain (#183 to #187), all P2 or P3.
  - No competitor app was hands-on tested. The comparison rests on official listings.

### 4.2 Slide-ready comparison

| | Abhijatri today | Splitwise | Tricount | Settle Up | Splid |
| --- | --- | --- | --- | --- | --- |
| Bangla and bKash/Nagad labels | ✔ | ✘ in listing | ✘ in listing | ✘ in listing | ✘ in listing |
| Equal, exact, percent, shares | ✔ | ✔ | Equal and custom | Equal and weights | Unequal |
| Fewest repayments | ✔ | ✔ (optional) | Suggestions | ✔ (optional) | ✔ |
| Payment counts only after the receiver confirms | ✔ | not stated | not stated | not stated | not stated |
| Budget versus actual | ✔ free | Pro charts | Insights | Premium stats | ✘ described |
| Foreign currency | API only | ✔ (conversion Pro) | ✔ | ✔ | ✔ |
| Receipts | V2 | Pro | ✔ | Premium | not stated |
| Offline | ✔ (unit-tested) | ✔ | ✔ | ✔ | ✔ |
| Price | Free, no ads | Freemium | Free | Freemium | Freemium |

"✘ in listing" and "not stated" mean the official listing does not mention the feature. It is not proof that the feature is absent.

### 4.3 Defence narrative (about 90 seconds)

> Group trips in Bangladesh end with a messy question: who owes whom? Apps like Splitwise and Tricount solve it well for their markets. They do not speak Bangla, do not know bKash, and some keep charts and currency conversion behind a paywall. Our Cost Splitter is built into Abhijatri, where the trip is already planned. It records every shared cost in exact paisa, splits it four ways, and suggests the fewest payments. A payment counts only when the receiver confirms it, and only the person who entered a cost can change it unless they approve a correction. We tested it on the live site with controlled cases, and every balance matched an independent recomputation. It is not finished. Foreign currency, receipts and push reminders are next, and we have five small open defects with owners. What makes it different is not a longer feature list. It is a trustworthy ledger joined to the trip's plan, in the traveller's own language.
