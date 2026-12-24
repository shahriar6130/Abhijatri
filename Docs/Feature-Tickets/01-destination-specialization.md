# Ticket 01: Destination Specialization and Local Discovery

| Field | Value |
| --- | --- |
| Issue title | Destinations: break each guide into specific places with stays, food and activities (2 destinations demo-ready) |
| Labels | `feature`, `frontend`, `backend`, `destination` |
| Priority | P1 |
| Milestone | Implementation freeze, 3 Jan 2027 (everything in this ticket) |
| Owner | Muhtasim (`muhtasim-apon`) backend and data model; Abdullah (`abdullahsorwar`) screens; Shahriar (`shahriar6130`) content sign-off |
| QA owner | Irfan (`Ir-Rafi`) |
| GitHub issue | #266 |
| Branch | `feat/destination-specialization` |

## Context

The proposal (Docs/Proposal/Abhijatri_Project_Proposal.tex, "Bangla-first destination guides") promises guides that cover
attractions, accommodation, food, transport, local practices, contacts, seasonality and dated advisories. The guide works
and is well sourced, but it stays at the level of the whole destination.

## What already exists (audit of main 834bb0a and the live app, 24 Dec 2026)

| Part | State | Evidence |
| --- | --- | --- |
| Five destinations (Bandarban, Cox's Bazar, Sajek Valley, Sundarbans, Sylhet) with summary, seasonality, restrictions, map point | Done | `GET /api/v1/destinations` on production |
| Guide items by category (ATTRACTION, ACCOMMODATION, FOOD, TRANSPORT, LOCAL_PRACTICE) with full provenance (source, verified date, licence, researcher) | Done | `backend/app/models.py` `DestinationGuideItem`, `ProvenanceMixin` |
| Named places inside a destination | Partly | Cox's Bazar has 6 places (Laboni, Sugandha, Kolatoli, Marine Drive, Himchari, Inani); Bandarban 5; Sundarbans 4; Sylhet 2; Sajek 2. Each is a title and a paragraph only |
| Accommodation | Missing | 0 ACCOMMODATION guide items on any live destination, although the category exists |
| Restaurants | Missing | 2 FOOD items in total (Cox's Bazar "Seafood", Sylhet "Shatkora curry"), dishes not restaurants |
| Place detail (own page or panel, photo, map point, fee, hours, nearby) | Missing | Guide items have no coordinates, image, fee, hours, price band or contact fields |
| Hierarchy Destination > Place > Stays / Food / Activities | Missing | Guide items link only to the destination; no parent place |
| Search inside the guide | Done | "Search the guide" box on the live guide page |
| Content editing by staff | Missing | No destination content admin API or screen (RTM GAP-04); content comes from seed files |
| Live hotels/restaurants/sights from Google | Built but off and unused | `GET /planner/destinations/{id}/live-places` returns 503 on production (no key, RTM GAP-30); no frontend calls it |

Side finding: the live "Places to see" list prints every place twice on the Cox's Bazar guide (text read from the page,
24 Dec 2026). Check whether this is a slideshow plus list by design or a duplicate render; file a bug if it is a duplicate.

## Problem statement

A traveller who opens Cox's Bazar learns which beaches exist, but not where to stay near Inani, where to eat around
Kolatoli, what Himchari costs to enter or how far Marine Drive points are from each other. The guide is a list of names,
not something a trip can be planned from.

## Scope (only the remaining work)

In scope:

1. Data model: a **place** level under a destination (name bn/en, short summary, coordinates, type, optional entry fee and
   opening information with its own verified date, photo with credit and licence) and **listings** under a place
   (accommodation, restaurant, activity) with price band, facilities, contact, distance to the place, and provenance. Reuse
   `ProvenanceMixin`; every record keeps a source or is labelled "estimate".
2. Public read API for places and listings (part of `GET /destinations/{id}` or a separate `GET /destinations/{id}/places`),
   documented in Docs/api/API.md and the OpenAPI file, cached like the current guide.
3. Seed format and loader for places and listings (extend `backend/scripts/destination_seed_content.py`), with a test that
   rejects any record without source, verified date and licence.
4. Content for **two destinations made comprehensive**: Cox's Bazar plus one of Sylhet or Bandarban (lead decides). Target per
   destination: at least 6 places, at least 3 stays across budget, mid and premium, at least 3 restaurants, and activities
   with fees where they exist.
5. Screens: guide shows places as cards; opening a place shows its summary, photo, map point, fee and hours, and tabs for
   Stay / Eat / Do; breadcrumb Destination > Place; works in Bangla and English, on a 360 px phone and on desktop.
6. Existing guide behaviour stays: advisories first, contacts, ratings, reviews, map, offline pack, search.
7. **Offline pack:** places and listings of a downloaded destination are in the offline pack. If that cannot be finished in
   time, the pack page and the place view say clearly, in Bangla and English, that places and stays are not in the pack yet.
8. **"Report wrong info"** on every place and every listing (stay, restaurant, activity): a short form with a reason (closed,
   wrong price, wrong contact, wrong location, other) and an optional note. Reports go to the moderation dashboard as a new
   report target, with the record id; staff can mark the record "being checked". Guests and members can report; rate-limited
   like existing reports.

Out of scope for this ticket:

- Visitor reviews and photos per place (Ticket 03 (#268) adds them on top of the place ids made here).
- Ratings on hotels or restaurants. Show none until Ticket 03 (#268) gives real ones; never copy ratings from Google or booking
  sites.
- The other three destinations beyond what they already have (keep them working; deepen after 10 Jan).
- Bookings, vendor accounts and payments (proposal "future work"; RTM GAP-05).

## Requirements

- R1. Every place and listing belongs to exactly one destination, and every listing to exactly one place.
- R2. Every shown fact has a source and a verified date, or a visible "estimate" label. Prices are ranges in BDT with the
  date they were checked.
- R3. Records older than their refresh interval show "not recently verified" (same rule as advisories).
- R4. Photos are the team's own or openly licensed, with credit shown. No images copied from Google, Booking or hotel sites.
- R5. Only published records are public; unpublished seed rows never leak.
- R6. The place page has a stable URL (for sharing and for Ticket 03 (#268) links).
- R7. The offline pack includes places and listings for downloaded destinations, or the pack page and place view say clearly
  that they are not included yet (scope 7).
- R9. Hotel, restaurant and activity lists are never filled from Google (Places API, Maps, or copied by hand from it), nor
  from booking sites. Only records the team sourced and dated, with photos the team took or that carry an open licence.
- R10. The seed loader rejects any place or listing without a source, a verified date and a licence, and CI runs that check.
- R11. "Report wrong info" reports never change the record by themselves; staff decide.
- R8. Page weight: the guide's first view must not get slower (see #233); load listings lazily.

## Acceptance criteria

- [ ] Two destinations each have at least 6 places, each place has a summary, map point and photo with credit.
- [ ] Each of the two destinations has stays in at least two price bands and at least 3 restaurants, each tied to a place.
- [ ] Opening a place shows its Stay / Eat / Do lists, fee and hours where they exist, and a breadcrumb back.
- [ ] Every record on screen shows its source and verified date, or an "estimate" label (spot-check 10 records).
- [ ] A seed record without source, date or licence fails the loader test, and the test runs in CI.
- [ ] No record or photo comes from Google or a booking site (QA spot-checks 10 records' sources and photo licences).
- [ ] A downloaded pack opened offline shows the places and stays, or the clear "not in the pack yet" note.
- [ ] "Report wrong info" works on a place and on a listing, as a guest and as a member; the report appears in the
      moderation dashboard with the right record; the record itself is unchanged.
- [ ] Bangla and English both complete; layout checked at 360 px and 1280 px.
- [ ] Existing guide features (advisories, contacts, ratings, reviews, map, search, offline pack) still pass their tests.
- [ ] API documented; backend and frontend tests added; CI green.

## Dependencies

- Blocks Ticket 03 (#268) (reviews per place need place ids) and part of Ticket 02 (#267) (choosing the places visited).
- Related: RTM GAP-04 (no content admin; this ticket keeps seed files), GAP-30 (Google places key; not needed here),
  #233 (first-load speed).

## Design references

- Current guide page: `frontend/src/pages/DestinationDetailPage.tsx`, `components/destination/PlacesCard.tsx`.
- Layout decisions in Docs/Decisions.md (1 Dec 2026 guide layout entries).
- No Figma yet: Abdullah to post a phone and desktop sketch of the place view on the issue before building.

## Technical notes and concerns

1. **Content is the bottleneck, not code.** Sourcing about 40 to 60 checked records per destination with dates and
   licences takes days. Start content collection on day one, in a shared sheet with the same columns as the seed format.
2. **Do not fill listings from the Google Places API.** Its terms forbid storing or building our own content from its
   data (see the header of `backend/app/planner/places.py`). Live Google results may be shown beside our listings only
   once GAP-30 is decided, never saved.
3. Extend the existing guide tables rather than building a second content system, so provenance, publishing and the
   offline pack keep working.
4. Keep the planner catalogue (`planner_items`) separate. A listing may link to a planner item later, but do not change
   frozen planner rules (`planner-rules-1.0.0`) for this ticket.
