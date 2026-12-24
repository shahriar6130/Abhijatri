# Cost planner: where the prices come from

**Gantt:** E02 to E05 (price research for the five destinations). **Researched:** 6 and 7 December 2026. **Second-person
review:** not done yet (the `reviewer` field of every record is empty).

The prices are in `backend/scripts/planner_seed/`, one file per destination plus `calendar.json` (government holidays).
Every record there has its own source text, link, publisher, date and method, and the API returns them with each
estimate line. This page holds the rules, the gaps and what to do next. The raw notes with excerpts are in
`backend/research/research_notes/`.

## 1. Rules used

| Rule                | How it is applied                                                                                                                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Legal basis         | Only facts (a fare, a fee, a date) are recorded, always with attribution. No text, table or image is copied. This is the team's reading, not legal advice.                                                |
| `official`          | A government tariff, fee or regulated fare: BRTA bus chart, Bangladesh Railway, Forest Department, district administration. Some were read in a newspaper or guide that reports them; the record says so. |
| `verified_operator` | An operator's or owners' association's own price list. Includes Bangladesh Parjatan Corporation rooms (a state hotel, but a commercial rate) and operator packages on the Forest Department portal.       |
| `community_report`  | National news or a dated travel guide. `reports` is the number of independent publications.                                                                                                               |
| Transport           | Return fares: two times the one-way fare, because the planner charges `per_person` once.                                                                                                                  |
| `expected`          | A published typical price. If only a range was published, its midpoint, and the source text says so.                                                                                                      |
| `verified_on`       | 7 December 2026 for live official pages read that day, otherwise the date of the source. Old sources are therefore shown as stale, with lower confidence.                                                 |
| No source, no price | Nothing was guessed. A missing required price shows as "no data" and makes the estimate incomplete (Cost-Planner D7).                                                                                     |

CNG capacity (3 people) is an assumption of the planner, marked in the records.

## 2. Coverage

| Destination  | Priced                                                                               | No trusted price found                                                                              |
| ------------ | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Cox's Bazar  | Bus, train, flight, rooms, meals, transfers, CNG day, Himchari entry                 | Parasailing: left out because the district administration stopped it after a death on 1 August 2026 |
| Sajek Valley | Bus, cottages, economy and standard meals, jeep, entry                               | Premium meals, generator charge, Konglak guide                                                      |
| Sylhet       | Bus, train, economy and standard rooms, CNG day, Ratargul, Bholaganj, economy meals (our estimate, see below) | Standard and premium **meals**, business-class bus, premium hotel, premium car                      |
| Sundarbans   | Bus, train, 3-day boat packages in three tiers, entry and guard fees for a day visit | Boat hire for a day visit, canopy walk                                                              |
| Bandarban    | Bus, rooms, jeep day, Nilgiri entry                                                  | **Meals**, Nilachal and Meghla entry, a current trekking guide rate                                 |

Known limits:

- The Sundarbans package is always 3 days and 2 nights. For a longer or shorter stay the planner still uses that price.
- Flights change daily. The record is a range seen in March and November 2026, not a quote.
- No `peak` season dates: no trusted source gives dates or a surcharge. Weekends and holidays are scaled as the rules
  say.
- Islamic holidays depend on the moon and can move by a day.

## 3. Travel restrictions found during the research

Added as advisories in `backend/scripts/destination_seed_content.py`; the suggestions use them.

| Destination  | Advisory                                                                            | Check again      |
| ------------ | ----------------------------------------------------------------------------------- | ---------------- |
| Sajek Valley | Closed to tourists since 22 October 2026; no official reopening found by 1 December | 14 December 2026 |
| Cox's Bazar  | Parasailing stopped since 2 August 2026; no restart found                           | 7 January 2027   |
| Sundarbans   | Yearly closure, 1 June to 31 August; shown from 1 June 2027                         | 1 May 2027       |

## 4. Keeping it current

1. `GET /admin/planner/coverage` lists every missing, stale and expired price. Non-official prices go stale after 3
   months, official ones after 12.
2. Ask two or three restaurants in Sylhet and in Bandarban for a meal price. That closes the largest gap.
   Sylhet economy meals (added 24 Dec 2026, owner approved): **our estimate**, not a published meal price. Prothom Alo
   (21 Dec 2026) lists Panch Bhai Restaurant lunch and dinner dishes from Tk 155 to Tk 255 with rice and dal free; one
   dish with rice counts as one meal, expected = the median dish price (Tk 205). One restaurant, `reports` = 1, and the
   publisher field says "Our estimate", so the line shows it. Replace it with collected prices when the team has them.
3. Correct prices in the staff API or in the seed file, not both: loading a file again overwrites the records it made.

Loading real prices into a database (destinations first, demo prices out):

```
cd backend
uv run python scripts/seed_planner.py --validate-only
uv run python scripts/seed_destinations.py
uv run python scripts/seed_planner.py --remove-demo
uv run python scripts/seed_planner.py
```

Both seed scripts write to the database in `DATABASE_URL` and need `--force` in production. `seed_destinations.py`
replaces all guide entries, advisories and contacts of the five destinations, including changes staff made.

## 5. Google Maps

Google results are shown live and are never a price source. Its terms forbid storing or caching the results (a
`place_id` may be kept) and creating content from them, so no seed file, estimate or suggestion uses a Google price or
rating. See `Docs/api/API.md` 5.24.7 and `Docs/Decisions.md`, 7 December 2026.
