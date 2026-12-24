# Meal Prices for Sylhet, Bandarban and Sajek Premium: Sourcing Notes (#247)

**Date:** 24 December 2026. **Status:** candidates only. Nothing has been added to the catalogue. The team must choose and second-review before any record is created.

The December research (Planner-Price-Sources.md) found no trusted meal price for these places. A fresh search today found a few dated sources, but none states a clean "price per meal, per person, per tier" in the way the catalogue needs.

| Destination | Source (publisher, date) | What it actually says | Usable as a record? |
|---|---|---|---|
| Bandarban | TourVill, "বান্দরবান ট্যুরের আসল খরচ কত? ৩ দিনের Real Breakdown ২০২৬", 20 Aug 2026 (updated 24 Aug), https://tourvill.com/bandarban-tour-cost/ | Self-arranged food for 5 meals: ৳1,000–2,000, **not stated whether this is per person or per group**. Bamboo chicken or local food extra: ৳250–500 per person | Weak. If per person: ৳200–400 a meal (economy to standard). The basis has to be confirmed first. TourVill sells packages (a commercial source) |
| Bandarban | The Financial Express, "A budget-friendly day trip to Bandarban", 7 Jan 2026 | Day-trip package ৳1,500–2,000 per person, including transport, meals, rides and entry. No meal price on its own | No (bundled) |
| Sylhet | HelloSylhetCity, Pach Bhai Restaurant listing, verified 10 Aug 2026, https://hellosylhetcity.com/listings/pach-bhai-restaurant | Dish prices: chicken biryani ৳160, beef bhuna ৳140, beef kalavuna ৳150, fish bhorta ৳25, shutki bhorta ৳20, satkora beef ৳400 | Partly. Dish prices from a well-known economy restaurant. A meal price (for example rice + bhorta + curry ≈ ৳200–250) would be **our assumption**, and would have to be labelled as one |
| Sylhet | Vromon Guide, 3-day Sylhet plan, 2019 | Breakfast for 5 people at Pach Bhai: ৳280 | No (2019, too old) |
| Sylhet | Jaintia Hill Resort blog, 18 Aug 2026 | No prices ("pocket-friendly") | No |
| Sajek premium | No dated source found for premium (resort restaurant) meal prices | | No |

## Options for the team

1. **Collect real prices (recommended).** One team member writes down meal prices from 2–3 restaurants per tier (menu photo plus date). This is entered as `community_report` with `reports` = the number of restaurants, and someone else reviews it. This is the most defensible option, and it can also feed the 10-trip accuracy check.
2. **Use the candidates above with a visible assumption.** Sylhet economy is built from Pach Bhai dish prices, Bandarban economy/standard comes from TourVill once its basis is confirmed. Confidence stays low (one report, wide range). Premium tiers remain "no data".
3. **Leave the gap and make it obvious.** Show "Food not included" beside the headline total (this UI part of #247 is planned in M1 anyway).

Claude will not enter any of these prices into the catalogue without the team's choice and a second reviewer.

## Update, 24 December 2026

- **Sylhet economy: proposed as our estimate** (`sylhet.json`, waiting for the owner's review). Source: Prothom Alo, 21 Dec 2026, Panch Bhai Restaurant (Dariapara): lunch and dinner dishes Tk 155 to Tk 255 (lower prices of 13 dishes), rice and dal free with any fish or meat dish. Record: per meal, low 155, expected 205 (median), high 255, `community_report`, `reports` 1, publisher "Our estimate from Prothom Alo (Panch Bhai menu)". Planner confidence for the line: 68%.
- **Sylhet standard and premium:** no source. They stay "no data".
- **Bandarban:** still waiting, because TourVill does not say whether its food cost is per person or per group.
