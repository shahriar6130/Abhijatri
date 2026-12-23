# UI / UX audit

Commit `112caeb`. Roles: guest, unverified member, verified member, tour organizer, tour member, verified member with a pending tour request, community owner, community moderator, staff moderator.

## Findings
### F0: [UX] Tour page crashes for verified members who have not joined; the fix for #218/#219 (06b5a47) never reached main
**P1 / severity high / Always (4/4)**. Issue: [#230](https://github.com/shahriar6130/Abhijatri/issues/230).

Both see the crash screen "কিছু একটা ভুল হয়েছে" ("Something went wrong") in Bangla and English. The console shows `TypeError: Cannot read properties of undefined (reading 'includes')` from the Tours page chunk. The tour summary API answers 200. Unaffected: anonymous visitors, unverified members, the organizer and members.

*Cause (confirmed):* Commit `06b5a47` ("Tours: a non-member's tour page no longer crashes…", closes #218, #219, #223) is on `origin/abd` only. PR #195 was merged from `3a20141`, before that commit, so `main` never got the fix. #218, #219 and #223 were closed anyway.

*Evidence:* [TOUR-crash-VER-bn.png](screenshots/journeys/TOUR-crash-VER-bn.png), [TOUR-crash-VER-en.png](screenshots/journeys/TOUR-crash-VER-en.png), [TOUR-crash-PEND-bn.png](screenshots/journeys/TOUR-crash-PEND-bn.png), [TOUR-crash-PEND-en.png](screenshots/journeys/TOUR-crash-PEND-en.png)

### F1: [UX] First-visit "ready for offline use" notice covers the Calculate and Reply buttons for about 6 seconds on phones
**P2 / severity medium / Always on first visit (2/2 phones; 4/5 timed samples on Slow 4G)**. Issue: [#231](https://github.com/shahriar6130/Abhijatri/issues/231).

The notice "অফলাইনের জন্য প্রস্তুত: যে গন্তব্য পাতা খুলবেন, সংযোগ ছাড়াও ৭ দিন পর্যন্ত দেখা যাবে।" covers the button for about 6.1 s (6127 ms planner, 6128 ms reply). On Slow 4G it appears later, while the person is already acting: in 4 of 5 timed reply attempts the tap was blocked, giving a median of 6175 ms against 71 ms once the notice is dismissed. Its OK button is also the first Tab stop on every page of a first visit.

*Cause (suspected):* The toast is positioned at the bottom of the viewport on phones, where primary form buttons end up after scrolling, and it stays about 6 s.

*Evidence:* [toast-over-planner-390x844.png](screenshots/look/toast-over-planner-390x844.png), [toast-over-reply-390x844.png](screenshots/look/toast-over-reply-390x844.png), [diag_toast.log](performance/diag_toast.log), [ops_slow4g.json](performance/ops_slow4g.json), [ops_slow4g_reply-calc.json](performance/ops_slow4g_reply-calc.json)

### F5: [Localization] Tour chat automatic messages are in English while the app is in Bangla
**P2 / severity medium / Always**. Issue: [#235](https://github.com/shahriar6130/Abhijatri/issues/235).

"The tour is confirmed. Discussion, budget and safety are open." and "Kamal joined the tour." appear in English in Bangla mode, on every member's screen (6 flagged pages in the UI sweep).

*Cause (suspected):* System messages are stored as English text instead of a code plus parameters that the client translates. B-06 in the Tourmate backend backlog describes this as left over from #153.

*Evidence:* [TOUR-B06-system-english.png](screenshots/journeys/TOUR-B06-system-english.png), [OFF-D-before-signout.png](screenshots/offline/OFF-D-before-signout.png)

### F6: [UX] Find tours: searching the English place name ("Sajek") finds nothing, although the tour card says "Sajek Valley"
**P2 / severity medium / Always**. Issue: [#236](https://github.com/shahriar6130/Abhijatri/issues/236).

"Sajek" and "sajek valley" show "0 tours found". "সাজেক" and "খাগড়াছড়ি" find it. The tour card itself reads "Sajek Valley".

*Cause (suspected):* The search matches Bangla destination and title fields only, not the English destination name.

*Evidence:* [TOUR-search-Sajek-en.png](screenshots/journeys/TOUR-search-Sajek-en.png), [tours-find-en.png](screenshots/look/tours-find-en.png), [tours-find-bn.png](screenshots/look/tours-find-bn.png)

### F7: [UX] Find tours on a phone: the results start below seven filters and are not brought into view after Search
**P3 / severity low / Always**. Issue: [#237](https://github.com/shahriar6130/Abhijatri/issues/237).

The page does not move; the result line is below the fold under seven filters, so nothing seems to happen.

*Cause (confirmed (observed)):* No scroll or focus move after the search completes.

*Evidence:* [TOUR-search-after-tap.png](screenshots/journeys/TOUR-search-after-tap.png), [tours-find-bn.png](screenshots/look/tours-find-bn.png)

### F9: [UI] Loading text stays visible over the finished page for about 0.36 s on first load
**P3 / severity low / 5/5**. Issue: [#238](https://github.com/shahriar6130/Abhijatri/issues/238).

Boot text and the drawn page overlap for 363, 362, 410, 363 and 361 ms (5/5 runs).

*Cause (suspected):* The boot element fades out on a timer after React mounts instead of being removed when the first route renders.

*Evidence:* [front-ghost-text.png](screenshots/look/front-ghost-text.png)

### F13: [UX] Tour discussion opens at the oldest message and does not show a message you just sent
**P2 / severity medium / 3/3**. Issue: [#242](https://github.com/shahriar6130/Abhijatri/issues/242).

The chat box opens scrolled to the top (scrollTop 0 of 1296-1480 px) in 3 of 3 runs. After Send, the message is added at the bottom but stays out of view (3 of 3). Send shows no pending state and stays enabled, while the community reply button shows "পাঠানো হচ্ছে…" and is disabled.

*Cause (confirmed (measured)):* No scroll-to-bottom on first render or after appending one's own message.

*Evidence:* [TOUR-chat-after-send.png](screenshots/journeys/TOUR-chat-after-send.png), [UX-chat-sending-0.5s.png](screenshots/states/UX-chat-sending-0.5s.png), [OFF-D-before-signout.png](screenshots/offline/OFF-D-before-signout.png)


## Older UX issues confirmed again
| Issue | What was checked | Test case | Result on 112caeb | Evidence |
|---|---|---|---|---|
| [#208](https://github.com/shahriar6130/Abhijatri/issues/208) | Rejected post never says which post or why | TC-REG-204 | Notice reads "আপনার পোস্ট প্রকাশ হয়নি… একজন মডারেটর… প্রত্যাখ্যান করেছেন": no title, no reason. | [screenshot](screenshots/regression/REG-208-bell.png) |
| [#209](https://github.com/shahriar6130/Abhijatri/issues/209) | Reject pre-selects Spam and uses a green Confirm | TC-REG-203 | Pre-selected স্প্যাম; Confirm "নিশ্চিত করুন", rgb(63,122,43), enabled. | [screenshot](screenshots/regression/REG-209-reject-dialog.png) |
| [#210](https://github.com/shahriar6130/Abhijatri/issues/210) | Share-link page does not name the community | TC-REG-201 | Only "একটি প্রাইভেট কমিউনিটিতে যোগ দেওয়ার অনুরোধ" and a message box. | [screenshot](screenshots/regression/REG-210-share-link.png) |
| [#211](https://github.com/shahriar6130/Abhijatri/issues/211) | Author with only a held post sees "No posts yet" | TC-COM-004 | "এখনো কোনো পোস্ট নেই" shown; nothing about the waiting post. | [screenshot](screenshots/regression/REG-211-empty-community-author.png) |
| [#212](https://github.com/shahriar6130/Abhijatri/issues/212) | Accepted answer shown twice | TC-COM-002 | 2 copies of the accepted answer on the post page. | [screenshot](screenshots/journeys/COM-212-accepted-twice.png) |
| [#213](https://github.com/shahriar6130/Abhijatri/issues/213) | New replies only after reload | TC-REG-205 | Reply not shown within 45 s; shown after a manual reload (TC-REG-205b). | [screenshot](screenshots/regression/REG-213-after-reload.png) |
| [#214](https://github.com/shahriar6130/Abhijatri/issues/214) | Verified non-member gets no reply box or join prompt | TC-COM-005 | reply box 0, join prompt none. | [screenshot](screenshots/journeys/COM-214-nonmember-post.png) |
| [#215](https://github.com/shahriar6130/Abhijatri/issues/215) | Queue card says "waiting" twice, no reason | TC-COM-006 | "waiting" x9 across cards; no reason shown. | [screenshot](screenshots/journeys/COM-215-queue.png) |
| [#216](https://github.com/shahriar6130/Abhijatri/issues/216) | Moderation opens on empty Queue while a join request waits | TC-REG-202 | Tabs: পর্যালোচনা [selected], যোগ দেওয়ার অনুরোধ (no count); API confirms 1 pending request. | [screenshot](screenshots/regression/REG-216-moderation-open.png) |
| [#217](https://github.com/shahriar6130/Abhijatri/issues/217) | Field report date starts blank | TC-COM-003 | value="" (today 2026-12-23). | [screenshot](screenshots/journeys/COM-217-field-report-date.png) |
| [#224](https://github.com/shahriar6130/Abhijatri/issues/224) | 999 listed several times on the Safety tab | TC-TOUR-106 | 999 appears 4 times. | [screenshot](screenshots/journeys/TOUR-224-safety.png) |
| [#225](https://github.com/shahriar6130/Abhijatri/issues/225) | Empty "Drafts" heading on Tours home | TC-TOUR-103 | "Drafts" heading with nothing under it. | [screenshot](screenshots/journeys/TOUR-225-home.png) |

## Responsiveness
- **Viewport matrix:** 11 viewports x 5 routes (front page, Sajek guide, planner, Tours, Community) in Bangla: **55/55 pass**, with no horizontal scroll and nothing clipped (`TC-VP-001..055`, sample screenshots in `screenshots/viewports/`).
- **UI sweep:** 1909 checks over 8 roles x 5 configurations (360 and 1366 px, Bangla/English, light/dark). The layout checks (overflow, clipping, raw codes) all pass.
- **Exception:** at 130 % text every page overflows by 46 px (F11).

### Sweep triage (76 flagged)
| Category | Count |
|---|---|
| Touch target under 24 px (inline/small links; WCAG 2.5.8 inline or spacing exception likely met) | 53 |
| Not a defect: proper nouns (news sources), tour code, path on the 404 page, member-written text | 17 |
| Real: English tour-chat system text in Bangla (F5) | 6 |

Small inline links (photo credits, sources, breadcrumbs, "See all", notification actions at 16-20 px) were not raised individually. They are listed here as polish: below the 44-48 px platform guidance, but very likely within WCAG 2.5.8's exceptions.

## Localization
- **Bangla is the default and is complete** on every page swept, except the tour chat system messages (F5).
- **Minor notes, not raised:**
  - The Tours page heading mixes scripts in Bangla ("Tours ও TourMates").
  - The planner shows Latin digits in inputs next to Bangla placeholders ("4" next to "২").
  - A notification time-zone label shows the raw "Asia/Dhaka".
  - The offline message on Community and Tours uses the developer word "কোড" ("এই পাতার কোড…").
  - The planner's server-error message ("সার্ভার একটি অপ্রত্যাশিত উত্তর দিয়েছে।") does not say to try again.
- **Search:** tours do not match English place names (F6).

## Loading, empty and error states
- **Pass:**
  - Slow feed shows a loading state; a 503 feed shows an error with Try again.
  - A failed reply keeps the text and shows a Bangla message; a failed estimate keeps every choice.
  - Slow estimate: the button reads "হিসাব করা হচ্ছে…" and is disabled.
  - A double-tapped reply or expense sends one request.
  - Tours offline: the member gets a clear message.
- **Fail:** boot text overlap (F9); empty "Drafts" heading (#225); "No posts yet" for an author with a held post (#211).
