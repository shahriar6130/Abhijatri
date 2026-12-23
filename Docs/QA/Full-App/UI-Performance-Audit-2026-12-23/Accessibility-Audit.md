# Accessibility audit

Standard: WCAG 2.2 AA. Tools: axe-core via Playwright (tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa), Lighthouse, plus manual keyboard, focus and text-size checks. Pages were tested in Bangla, light and dark.

## Summary
- **axe on pages:**
  - Guest pages 30/30 and verified-member pages 24/24 pass; owner pages 4/4 pass.
  - Tour pages: 20/22 pass. The tour discussion fails `scrollable-region-focusable` (serious) in both themes.
  - Community moderation: 2/4 pass. It fails `aria-required-children` (critical) in both themes.
  - Staff dashboard: 8/9 sections clean. Tour Operations fails `select-name` (critical) x2.
- **Keyboard:**
  - The skip link works on 6 of 6 page/viewport combinations (#166 still fixed). On a first visit it is the second stop, because the offline notice takes the first (F1).
  - Every focused control shows a focus ring (25 Tab presses).
  - The More actions menu opens by keyboard.
  - Focus is **not** returned after the Report dialog (F10).
- **Text size:** at 130 %, 46 px horizontal overflow on every page (F11). Pages at 200 % on desktop width pass. With reduced motion on, nothing animates and the hero photos do not rotate.
- **Lighthouse accessibility:** 100 on the front page and overview, 98 on the guide (`heading-order`).

## Findings
### F10: [Accessibility] Closing the Report dialog sends keyboard focus to the top of the page instead of back to "More actions"
**P2 / severity medium / 4/4**. Issue: [#239](https://github.com/shahriar6130/Abhijatri/issues/239).

Focus goes to the skip link "মূল বিষয়বস্তুতে যান" at the top of the page in 4 of 4 runs (phone and desktop, post and reply menus, Escape and Cancel).

*Cause (suspected):* The menu item that opened the dialog unmounts when the menu closes, so the dialog has no trigger to return focus to.

*Evidence:* [hand_more_menu.png](screenshots/a11y/hand_more_menu.png), [hand_report_dialog.png](screenshots/a11y/hand_report_dialog.png)

### F11: [Accessibility] At 130 % text size every page scrolls sideways on a 390 px phone (header overflows by 46 px)
**P2 / severity medium / Always**. Issue: [#240](https://github.com/shahriar6130/Abhijatri/issues/240).

The page is 46 px wider than the screen on every page tested. The header's account button ends at x = 412-415.

*Cause (confirmed (measured)):* The header row has fixed-size items with no wrap or collapse, so at larger text it exceeds 390 px.

*Evidence:* [hand_zoom130_header.png](screenshots/a11y/hand_zoom130_header.png), [hand_zoom_130__communities_sajek-travellers.png](screenshots/a11y/hand_zoom_130__communities_sajek-travellers.png), [hand_zoom_130__tours_tour.png](screenshots/a11y/hand_zoom_130__tours_tour.png)

### F12: [Accessibility] axe WCAG 2.2 AA failures: tour chat area not keyboard-scrollable, moderation tabs contain a link, staff tour filters unnamed
**P2 / severity medium / Always**. Issue: [#241](https://github.com/shahriar6130/Abhijatri/issues/241).

Tour Discussion: `scrollable-region-focusable` (serious) in light and dark; the message list scrolls but cannot be reached by keyboard. Community Moderation: `aria-required-children` (critical); the `tablist` contains an `<a>` element. Staff Tour Operations: `select-name` (critical) x2; the lifecycle and flag filters have no label, and their options show raw codes such as `RECRUITING` and `SUSPENDED`.

*Cause (confirmed (axe)):* Missing `tabIndex=0`/label on the scroll region; a link placed inside the tablist; selects without `<label>` or `aria-label`.

*Evidence:* [axe_tours.json](evidence/axe_tours.json), [axe_mod.json](evidence/axe_mod.json), [axe_staff.json](evidence/axe_staff.json), [STF-Tour-Operations.png](screenshots/staff/STF-Tour-Operations.png)


## All accessibility cases
| TC ID | Check | Status | Actual |
|---|---|---|---|
| TC-A11Y-001 | axe WCAG 2.2 AA on / (phone, Bangla, light) | PASS | none |
| TC-A11Y-002 | axe WCAG 2.2 AA on /overview (phone, Bangla, light) | PASS | none |
| TC-A11Y-003 | axe WCAG 2.2 AA on /destinations (phone, Bangla, light) | PASS | none |
| TC-A11Y-004 | axe WCAG 2.2 AA on /destinations/:sajek (phone, Bangla, light) | PASS | none |
| TC-A11Y-005 | axe WCAG 2.2 AA on /planner (phone, Bangla, light) | PASS | none |
| TC-A11Y-006 | axe WCAG 2.2 AA on /offline-packs (phone, Bangla, light) | PASS | none |
| TC-A11Y-007 | axe WCAG 2.2 AA on /reviews (phone, Bangla, light) | PASS | none |
| TC-A11Y-008 | axe WCAG 2.2 AA on /reviews/write (phone, Bangla, light) | PASS | none |
| TC-A11Y-009 | axe WCAG 2.2 AA on /login (phone, Bangla, light) | PASS | none |
| TC-A11Y-010 | axe WCAG 2.2 AA on /register (phone, Bangla, light) | PASS | none |
| TC-A11Y-011 | axe WCAG 2.2 AA on /forgot-password (phone, Bangla, light) | PASS | none |
| TC-A11Y-012 | axe WCAG 2.2 AA on /guest (phone, Bangla, light) | PASS | none |
| TC-A11Y-013 | axe WCAG 2.2 AA on /privacy (phone, Bangla, light) | PASS | none |
| TC-A11Y-014 | axe WCAG 2.2 AA on /takedown (phone, Bangla, light) | PASS | none |
| TC-A11Y-015 | axe WCAG 2.2 AA on /this-page-does-not-exist (phone, Bangla, light) | PASS | none |
| TC-A11Y-016 | axe WCAG 2.2 AA on / (phone, Bangla, dark) | PASS | none |
| TC-A11Y-017 | axe WCAG 2.2 AA on /overview (phone, Bangla, dark) | PASS | none |
| TC-A11Y-018 | axe WCAG 2.2 AA on /destinations (phone, Bangla, dark) | PASS | none |
| TC-A11Y-019 | axe WCAG 2.2 AA on /destinations/:sajek (phone, Bangla, dark) | PASS | none |
| TC-A11Y-020 | axe WCAG 2.2 AA on /planner (phone, Bangla, dark) | PASS | none |
| TC-A11Y-021 | axe WCAG 2.2 AA on /offline-packs (phone, Bangla, dark) | PASS | none |
| TC-A11Y-022 | axe WCAG 2.2 AA on /reviews (phone, Bangla, dark) | PASS | none |
| TC-A11Y-023 | axe WCAG 2.2 AA on /reviews/write (phone, Bangla, dark) | PASS | none |
| TC-A11Y-024 | axe WCAG 2.2 AA on /login (phone, Bangla, dark) | PASS | none |
| TC-A11Y-025 | axe WCAG 2.2 AA on /register (phone, Bangla, dark) | PASS | none |
| TC-A11Y-026 | axe WCAG 2.2 AA on /forgot-password (phone, Bangla, dark) | PASS | none |
| TC-A11Y-027 | axe WCAG 2.2 AA on /guest (phone, Bangla, dark) | PASS | none |
| TC-A11Y-028 | axe WCAG 2.2 AA on /privacy (phone, Bangla, dark) | PASS | none |
| TC-A11Y-029 | axe WCAG 2.2 AA on /takedown (phone, Bangla, dark) | PASS | none |
| TC-A11Y-030 | axe WCAG 2.2 AA on /this-page-does-not-exist (phone, Bangla, dark) | PASS | none |
| TC-A11Y-101 | axe WCAG 2.2 AA on /communities (phone, Bangla, light) | PASS | none |
| TC-A11Y-102 | axe WCAG 2.2 AA on /communities/sajek-travellers (phone, Bangla, light) | PASS | none |
| TC-A11Y-103 | axe WCAG 2.2 AA on /communities/posts/:post (phone, Bangla, light) | PASS | none |
| TC-A11Y-104 | axe WCAG 2.2 AA on /communities/sajek-travellers/new (phone, Bangla, light) | PASS | none |
| TC-A11Y-105 | axe WCAG 2.2 AA on /account (phone, Bangla, light) | PASS | none |
| TC-A11Y-106 | axe WCAG 2.2 AA on /account/notifications (phone, Bangla, light) | PASS | none |
| TC-A11Y-107 | axe WCAG 2.2 AA on /account/verification (phone, Bangla, light) | PASS | none |
| TC-A11Y-108 | axe WCAG 2.2 AA on /ledgers (phone, Bangla, light) | PASS | none |
| TC-A11Y-109 | axe WCAG 2.2 AA on /ledgers/:ledger (phone, Bangla, light) | PASS | none |
| TC-A11Y-110 | axe WCAG 2.2 AA on /ledgers/new (phone, Bangla, light) | PASS | none |
| TC-A11Y-111 | axe WCAG 2.2 AA on /trips (phone, Bangla, light) | PASS | none |
| TC-A11Y-112 | axe WCAG 2.2 AA on /account/delete (phone, Bangla, light) | PASS | none |
| TC-A11Y-113 | axe WCAG 2.2 AA on /communities (phone, Bangla, dark) | PASS | none |
| TC-A11Y-114 | axe WCAG 2.2 AA on /communities/sajek-travellers (phone, Bangla, dark) | PASS | none |
| TC-A11Y-115 | axe WCAG 2.2 AA on /communities/posts/:post (phone, Bangla, dark) | PASS | none |
| TC-A11Y-116 | axe WCAG 2.2 AA on /communities/sajek-travellers/new (phone, Bangla, dark) | PASS | none |
| TC-A11Y-117 | axe WCAG 2.2 AA on /account (phone, Bangla, dark) | PASS | none |
| TC-A11Y-118 | axe WCAG 2.2 AA on /account/notifications (phone, Bangla, dark) | PASS | none |
| TC-A11Y-119 | axe WCAG 2.2 AA on /account/verification (phone, Bangla, dark) | PASS | none |
| TC-A11Y-120 | axe WCAG 2.2 AA on /ledgers (phone, Bangla, dark) | PASS | none |
| TC-A11Y-121 | axe WCAG 2.2 AA on /ledgers/:ledger (phone, Bangla, dark) | PASS | none |
| TC-A11Y-122 | axe WCAG 2.2 AA on /ledgers/new (phone, Bangla, dark) | PASS | none |
| TC-A11Y-123 | axe WCAG 2.2 AA on /trips (phone, Bangla, dark) | PASS | none |
| TC-A11Y-124 | axe WCAG 2.2 AA on /account/delete (phone, Bangla, dark) | PASS | none |
| TC-A11Y-201 | axe WCAG 2.2 AA on /tours (phone, Bangla, light) | PASS | none |
| TC-A11Y-202 | axe WCAG 2.2 AA on /tours/find (phone, Bangla, light) | PASS | none |
| TC-A11Y-203 | axe WCAG 2.2 AA on /tours/find/people (phone, Bangla, light) | PASS | none |
| TC-A11Y-204 | axe WCAG 2.2 AA on /tours/new (phone, Bangla, light) | PASS | none |
| TC-A11Y-205 | axe WCAG 2.2 AA on /tours/:tour (phone, Bangla, light) | PASS | none |
| TC-A11Y-206 | axe WCAG 2.2 AA on /tours/:tour/tourmates (phone, Bangla, light) | PASS | none |
| TC-A11Y-207 | axe WCAG 2.2 AA on /tours/:tour/itinerary (phone, Bangla, light) | PASS | none |
| TC-A11Y-208 | axe WCAG 2.2 AA on /tours/:tour/discussion (phone, Bangla, light) | FAIL | scrollable-region-focusable ×1 (serious): Element should have focusable content |
| TC-A11Y-209 | axe WCAG 2.2 AA on /tours/:tour/budget (phone, Bangla, light) | PASS | none |
| TC-A11Y-210 | axe WCAG 2.2 AA on /tours/:tour/safety (phone, Bangla, light) | PASS | none |
| TC-A11Y-211 | axe WCAG 2.2 AA on /tours/preferences (phone, Bangla, light) | PASS | none |
| TC-A11Y-212 | axe WCAG 2.2 AA on /tours (phone, Bangla, dark) | PASS | none |
| TC-A11Y-213 | axe WCAG 2.2 AA on /tours/find (phone, Bangla, dark) | PASS | none |
| TC-A11Y-214 | axe WCAG 2.2 AA on /tours/find/people (phone, Bangla, dark) | PASS | none |
| TC-A11Y-215 | axe WCAG 2.2 AA on /tours/new (phone, Bangla, dark) | PASS | none |
| TC-A11Y-216 | axe WCAG 2.2 AA on /tours/:tour (phone, Bangla, dark) | PASS | none |
| TC-A11Y-217 | axe WCAG 2.2 AA on /tours/:tour/tourmates (phone, Bangla, dark) | PASS | none |
| TC-A11Y-218 | axe WCAG 2.2 AA on /tours/:tour/itinerary (phone, Bangla, dark) | PASS | none |
| TC-A11Y-219 | axe WCAG 2.2 AA on /tours/:tour/discussion (phone, Bangla, dark) | FAIL | scrollable-region-focusable ×1 (serious): Element should have focusable content |
| TC-A11Y-220 | axe WCAG 2.2 AA on /tours/:tour/budget (phone, Bangla, dark) | PASS | none |
| TC-A11Y-221 | axe WCAG 2.2 AA on /tours/:tour/safety (phone, Bangla, dark) | PASS | none |
| TC-A11Y-222 | axe WCAG 2.2 AA on /tours/preferences (phone, Bangla, dark) | PASS | none |
| TC-A11Y-301 | axe WCAG 2.2 AA on /communities/sajek-travellers/moderation (phone, Bangla, light) | FAIL | aria-required-children ×1 (critical): Element has children which are not allowed: a |
| TC-A11Y-302 | axe WCAG 2.2 AA on /communities/sajek-travellers/members (phone, Bangla, light) | PASS | none |
| TC-A11Y-303 | axe WCAG 2.2 AA on /communities/sajek-travellers/moderation (phone, Bangla, dark) | FAIL | aria-required-children ×1 (critical): Element has children which are not allowed: a |
| TC-A11Y-304 | axe WCAG 2.2 AA on /communities/sajek-travellers/members (phone, Bangla, dark) | PASS | none |
| TC-A11Y-351 | axe WCAG 2.2 AA on /communities/:private/manage (phone, Bangla, light) | PASS | none |
| TC-A11Y-352 | axe WCAG 2.2 AA on /communities/:private (phone, Bangla, light) | PASS | none |
| TC-A11Y-353 | axe WCAG 2.2 AA on /communities/:private/manage (phone, Bangla, dark) | PASS | none |
| TC-A11Y-354 | axe WCAG 2.2 AA on /communities/:private (phone, Bangla, dark) | PASS | none |
| TC-A11Y-401 | First Tab on /overview | FAIL | {"t":"ঠিক আছে","href":null,"vis":true} |
| TC-A11Y-402 | Use the skip link, then Tab (6 page/viewport combinations) | PASS | 1366x768 /overview: skip link at Tab 2, focus in main after Enter+Tab=true; 1366x768 /destinations/sajek: skip link at Tab 2, focus in main  |
| TC-A11Y-403 | 25 Tab presses on /overview | PASS | 0 of 25 without a visible ring |
| TC-A11Y-404 | Reply "More actions" menu with the keyboard (Enter, then Tab) | PASS | {"expanded":true,"items":["রিপোর্ট","লেখককে ব্লক করুন","আমার কমিউনিটিতে আমন্ত্রণ"],"focus":"BUTTON:"}; next Tab focus: রিপোর্ট |
| TC-A11Y-405 | Report dialog from the More actions menu | FAIL | {"dialog":true,"name":"রিপোর্ট করুন","focusInside":true}; after Escape focus on: মূল বিষয়বস্তুতে যান |
| TC-A11Y-406 | Text at 200 % on /planner (1366x768) | PASS | overflow 0px |
| TC-A11Y-407 | Text at 130 % on /communities/sajek-travellers (390x844) | FAIL | overflow 46px |
| TC-A11Y-408 | Text at 130 % on /tours/:tour (390x844) | FAIL | overflow 46px |
| TC-A11Y-409 | Reduced motion is on: front page | PASS | 0 running:  |
| TC-A11Y-410 | Reduced motion is on: hero photos | PASS | changed within 7 s: false |
| TC-STF-008 | Open section: Tour Operations | FAIL | 337 ms; 435 chars; raw code=none; page errors=0; axe serious/critical=select-name×2 |
