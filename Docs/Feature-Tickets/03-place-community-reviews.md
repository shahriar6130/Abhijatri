# Ticket 03: Place-Based Community Reviews and Media

| Field | Value |
| --- | --- |
| Issue title | Places to see: show visitor reviews, photos and videos for each place |
| Labels | `feature`, `frontend`, `backend`, `community` |
| Priority | P2 |
| Milestone | Implementation freeze, 3 Jan 2027 (after Ticket 01 (#266) merges) |
| Owner | Abdullah (`abdullahsorwar`) screens; Muhtasim (`muhtasim-apon`) API |
| QA owner | Irfan (`Ir-Rafi`) |
| GitHub issue | #268 |
| Branch | `feat/place-community-reviews` |

## Context

Visitors trust what other travellers saw. The proposal already gives members structured reviews with photos and a video,
checked by moderators before publication. Today those reviews are about a whole destination, so a photo of Inani beach and
a complaint about Kolatoli land in the same feed.

## What already exists (audit of main 834bb0a and the live app, 24 Dec 2026)

| Part | State | Evidence |
| --- | --- | --- |
| Member and guest reviews with ratings by category | Done | `reviews` table, review feed on every guide page |
| Photos and video on a review, quarantined, metadata stripped, moderator approval | Done | `review_media` table (Review.md 8, amendment A4); `components/reviews/ReviewMediaGallery.tsx` in the feed |
| Moderation of reviews and media, appeals | Done | Moderation dashboard, appeals |
| Review tied to a specific place | Missing | Reviews link only to `destination_id` |
| Place page with its own reviews and photos | Missing | No place page yet (Ticket 01 (#266) adds it) |
| Photo wall / "see all photos of this place" | Missing | Media only shown inside each review |
| Google Maps reviews | Not available | Live Google places endpoint exists but returns 503 on production (no key, RTM GAP-30), returns ratings only (no review text or photos), and no screen uses it |

## Problem statement

When a traveller opens a specific place, they cannot see what other visitors said about that place or the photos and videos
they took there.

## Scope (only the remaining work)

In scope:

1. Optional **place** on a review: add a nullable place id (from Ticket 01 (#266)) to reviews; the review form offers "Which place is
   this about?" (optional, defaults to the whole destination).
2. API: list published reviews and approved media for a place, newest first and "most helpful" if available, paged; counts
   per place.
3. Place view (from Ticket 01 (#266)) gets a **Visitor reviews** section and a **Photos and videos** strip with a full-screen viewer
   (swipe, keyboard, alt text, video with controls, no autoplay sound).
4. The destination feed can filter by place.
5. Report button on each photo and video uses the existing report flow.

Out of scope:

- Google Maps reviews or photos. See the notes below; needs an owner decision (GAP-30) and a budget.
- New moderation rules: place reviews use the same moderation, media checks and rating rules as today.
- Ratings for hotels and restaurants (could follow once listings have ids).

## Requirements

- R1. Only published reviews and approved media appear; pending media never shows publicly.
- R2. Ratings stay separate as today: Community Rating (verified members) and Guest Feedback are never merged (Review.md 6).
- R3. A place with fewer than 5 eligible verified reviews shows counts and reviews but no place score, matching the destination
     rule.
- R4. Images load lazily and in small sizes first; the place page's first view must not get slower (see #233).
- R5. Older reviews without a place still show on the destination and are not lost.
- R6. Account deletion keeps the existing rule: reviews show "Deleted member" (decision CD-5).

## Acceptance criteria

- [ ] A member can tag a new review with a place; editing can change or clear it.
- [ ] The place view lists only that place's published reviews and approved media.
- [ ] A rejected or pending photo never appears on the place view (test with a seeded pending item).
- [ ] The full-screen viewer works with touch, mouse and keyboard; every image has alt text.
- [ ] The destination feed filter by place returns the right reviews.
- [ ] Ratings rules R2 and R3 hold (backend tests).
- [ ] Bangla and English; 360 px and desktop; backend and frontend tests; CI green.

## Dependencies

- Ticket 01 (#266) (place ids and the place view). Start the backend column and API in parallel; screens after 01's model is merged.
- Existing reviews, review media pipeline and moderation dashboard.

## Design references

- `frontend/src/components/reviews/ReviewFeedSection.tsx`, `ReviewMediaGallery.tsx`.
- Review rules: Docs/Features/Reviews.

## Technical notes and concerns

1. **"API integration" should mean our own reviews API.** Google's Places API returns at most 5 reviews per place, must be
   shown with Google attribution, must not be stored or cached, and is paid per call. The existing integration
   (`backend/app/planner/places.py`) fetches no review text or photos. Showing Google reviews would need new fields, a key, a
   budget and the owner's decision on GAP-30. Recommend leaving it for after 10 Jan and, if wanted, only as a "See on Google
   Maps" link.
2. Our own content is what makes the place view trustworthy and is under our moderation; few reviews exist today, so seed
   real ones from the team's own visits (clearly labelled) for the demo rather than inventing any.
