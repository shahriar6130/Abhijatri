# Full-App Fault Report

**Tested version:** `main` at `8fea266` · **Date:** 22 December 2026 · Printable version: [Full-App-Fault-Report.pdf](Full-App-Fault-Report.pdf)

The app is stable: all main journeys work on a phone, saved guides open without a network, and the new cost splitter passed every check. The faults that remain are mostly in Tours, which is less finished than the rest.

Start with QA-01: on a shared phone, a tour message can be sent under another member's name. Then fix QA-02 to QA-05, which affect privacy, a final action without a question, writing on weak networks, and safety information that is hard to reach.

## 1. Faults at a glance

| ID | Severity | Priority | Fault | Issue |
| --- | --- | --- | --- | --- |
| QA-01 | High | P1 | Tour chat: a message written offline is sent under the next person's name on a shared phone | [#146](https://github.com/shahriar6130/Abhijatri/issues/146) |
| QA-02 | Medium | P2 | Tour chat: private messages stay on the phone after sign-out | [#147](https://github.com/shahriar6130/Abhijatri/issues/147) |
| QA-03 | Medium | P2 | Tours: "Leave tour" acts at once without asking, and the member can't come back | [#148](https://github.com/shahriar6130/Abhijatri/issues/148) |
| QA-04 | Medium | P2 | Write a review: the form disappears when the connection drops while writing | [#149](https://github.com/shahriar6130/Abhijatri/issues/149) |
| QA-05 | Medium | P2 | Guide page on a phone: safety warnings and emergency numbers come last, 5 to 8 screens down | [#150](https://github.com/shahriar6130/Abhijatri/issues/150) |
| QA-06 | Low | P3 | Reviews API accepts a blank title and note, a visit in 1900 and any consent version | [#151](https://github.com/shahriar6130/Abhijatri/issues/151) |
| QA-07 | Medium | P2 | Staff queue shows at most 100 tasks, with no next page and no hint that more are waiting | [#152](https://github.com/shahriar6130/Abhijatri/issues/152) |
| QA-08 | Medium | P2 | Tours screens are mostly English with raw codes while the app is set to Bangla, including the Safety tab | [#153](https://github.com/shahriar6130/Abhijatri/issues/153) |
| QA-09 | Medium | P2 | Tours forms: 9 fields have no name for screen readers (Find tours, Create, Preferences) | [#154](https://github.com/shahriar6130/Abhijatri/issues/154) |
| QA-10 | Medium | P2 | Tours: members never see a tour's rules, but the app reports that they accepted them | [#155](https://github.com/shahriar6130/Abhijatri/issues/155) |
| QA-11 | Medium | P2 | First visit to a guide on Slow 3G takes 7.5 s; the project's own target is 5 s | [#156](https://github.com/shahriar6130/Abhijatri/issues/156) |
| QA-12 | Low | P3 | Destinations: when the server can't be reached, the page says "no destinations saved on this device" and has no retry | [#157](https://github.com/shahriar6130/Abhijatri/issues/157) |
| QA-13 | Low | P3 | Tours: signed-out visitors get no sign-in button, and offline members see "Failed to fetch" | [#158](https://github.com/shahriar6130/Abhijatri/issues/158) |
| QA-14 | Low | P3 | Tour page: a reload or the back button loses the open tab | [#159](https://github.com/shahriar6130/Abhijatri/issues/159) |
| QA-15 | Low | P3 | My reviews: the moderator's reason is shown as a code such as "add-detail" | [#160](https://github.com/shahriar6130/Abhijatri/issues/160) |
| QA-16 | Low | P3 | Errors: a server fault shows "Internal Server Error" inside the Bangla review form | [#161](https://github.com/shahriar6130/Abhijatri/issues/161) |
| QA-17 | Low | P3 | Write a review: signed-in members get the text and the receipt step meant for guests | [#162](https://github.com/shahriar6130/Abhijatri/issues/162) |
| QA-18 | Low | P3 | Itinerary API: day 0 is silently saved as day 1 | [#163](https://github.com/shahriar6130/Abhijatri/issues/163) |
| QA-19 | Low | P3 | Reviews feed of a destination that doesn't exist answers 200 with an empty list | [#164](https://github.com/shahriar6130/Abhijatri/issues/164) |
| QA-20 | Low | P3 | Staff queue: rows show only a title and a type, so similar tasks can't be told apart | [#165](https://github.com/shahriar6130/Abhijatri/issues/165) |
| QA-21 | Low | P3 | Keyboard: there is no "skip to content" link; about 12 stops come before the page | [#166](https://github.com/shahriar6130/Abhijatri/issues/166) |
| QA-22 | Low | P3 | Every page has the same browser title | [#167](https://github.com/shahriar6130/Abhijatri/issues/167) |
| QA-23 | Low | P3 | Star ratings and unread dots are silent for screen readers; old warnings have low contrast | [#168](https://github.com/shahriar6130/Abhijatri/issues/168) |
| QA-24 | Low | P3 | Map: the zoom buttons are named in English in Bangla mode | [#169](https://github.com/shahriar6130/Abhijatri/issues/169) |
| QA-25 | Low | P3 | Signing out on one device signs the member out everywhere, without saying so | [#170](https://github.com/shahriar6130/Abhijatri/issues/170) |
| QA-26 | Low | P3 | A mistyped or old address opens the home page without a word | [#171](https://github.com/shahriar6130/Abhijatri/issues/171) |

## 2. Failed test cases

| TC ID | Fault | Input or action | Expected behaviour | Actual output | Status |
| --- | --- | --- | --- | --- | --- |
| TC-OFF-041 | QA-01 | Person A writes a chat message offline and signs out; person B signs in on the same phone | A's message is never sent as B | The message was stored with Person B as its sender | FAIL |
| TC-OFF-029 | QA-02 | Private chat messages of the first person after sign-out | Private messages are removed from the phone; public guides stay | 53 private messages still on the phone; the public guide was kept | FAIL |
| TC-UX-067 | QA-03 | Touch "Leave tour" by mistake | A question before leaving | No question; the member was removed at once | FAIL |
| TC-UX-068 | QA-03 | Ask to come back after leaving by mistake | Possible, or the reason in plain words | "Request unavailable: REQUEST_NOT_ALLOWED" | FAIL |
| TC-UX-076 | QA-04 | The connection drops while writing (with no saved guide) | The text stays on the screen | The form was replaced by "save a destination first" | FAIL |
| TC-UX-008 | QA-05 | Find an emergency number | Reachable within one screen or one tap (jump link or fixed button) | First number 5.6 screens down (Sajek); no jump links | FAIL |
| TC-UX-009 | QA-05 | Notice the safety warning | Visible before scrolling | First warning 4.6 screens down (Sajek) | FAIL |
| TC-REV-016 | QA-06 | Title of three spaces | 422: a title must contain text | 201 Created | FAIL |
| TC-REV-017 | QA-06 | Note of one space | 422: a note must contain text | 201 Created | FAIL |
| TC-REV-036 | QA-06 | Visit in the year 1900 | 422: not a believable visit date | 201 Created | FAIL |
| TC-REV-040 | QA-06 | Consent version that never existed | 422: consent must refer to a real text version | 201 Created | FAIL |
| TC-REV-071 | QA-07 | Staff queue holding more than 100 tasks | Every task can be reached (paging), or the screen says that more are waiting | 100 of 108 tasks returned; the newest can't be reached | FAIL |
| TC-UX-054 | QA-07 | Find the review just sent | Listed, or a way to go to the next page | Not among the 100 rows; no next page | FAIL |
| TC-UX-061 | QA-08 | Open tours in Bangla | Screen in Bangla | 43% of the words are English, for example "Find tours" | FAIL |
| TC-UX-062 | QA-08 | Read a tour as someone who may join | Dates, places and state in plain Bangla | CONFIRMED, OPEN, "Sajek Valley", "Request to join", dates as 2027-01-21 | FAIL |
| TC-UI-045 | QA-09 | Automatic WCAG 2.2 AA check of /tours/new | No serious or critical problem in light and dark theme | 1 drop-down without a name (critical) | FAIL |
| TC-UI-049 | QA-09 | Automatic WCAG 2.2 AA check of /tours/find | No serious or critical problem in light and dark theme | 2 date fields and 3 drop-downs without a name (critical) | FAIL |
| TC-UI-050 | QA-09 | Automatic WCAG 2.2 AA check of /tours/preferences | No serious or critical problem in light and dark theme | 3 drop-downs without a name (critical) | FAIL |
| TC-UX-063 | QA-10 | See the tour rules before asking to join | Rules are shown and accepted by the traveller | No rules on the screen; the request says they were accepted | FAIL |
| TC-PERF-031 | QA-11 | First visit to a guide on Slow 3G (400 kbps, 400 ms), slow phone processor | Name and summary visible within 5 seconds | 7.5 s (first paint 1.7 s) | FAIL |
| TC-PERF-035 | QA-11 | Web fonts for the first guide page | One Bangla file of at most 40 KiB before the content | 3 files, 191 KiB in all | FAIL |
| TC-PERF-042 | QA-11 | First useful content in the HTML file itself (prerendering, section 19.2) | Guide text is in the HTML | The HTML is empty until JavaScript and one API call finish | FAIL |
| TC-PERF-043 | QA-11 | Size of the stored app shell | At most 1 MiB | 1.33 MiB in 53 files | FAIL |
| TC-UX-029 | QA-12 | The server cannot be reached | Plain message with a retry button | "No destination is saved on this device"; no button | FAIL |
| TC-AUTH-092 | QA-13 | Open /tours without signing in | Asked to sign in, with a button that leads there | "Please sign in" without a button | FAIL |
| TC-OFF-043 | QA-13 | Open Tours offline | Explains in Bangla that tours need internet | "Failed to fetch" | FAIL |
| TC-UX-066 | QA-14 | Reload the page | Stays on the budget tab | Back on Overview | FAIL |
| TC-REV-130 | QA-15 | Read why a moderator asked for changes | The reason in Bangla | "add-detail" | FAIL |
| TC-INT-043 | QA-16 | Server fails while a review is sent | Plain Bangla message; text kept; can be sent again | "Internal Server Error" in English; the text is kept | FAIL |
| TC-UX-045 | QA-17 | Read the guest wording as a signed-in member | Text fits a member; no receipt to keep | "Review without an account"; must confirm a guest receipt | FAIL |
| TC-TOUR-074 | QA-18 | Itinerary item on day 0 of a 3-day tour | 422 | 200, saved as day 1 | FAIL |
| TC-REV-068 | QA-19 | Feed for an unknown destination | 404 | 200 with an empty list | FAIL |
| TC-MOD-123 | QA-20 | Tell two reviews apart in the queue list | Row shows place, time waiting and author kind | Only the title and "Review" | FAIL |
| TC-UI-062 | QA-21 | Skip the menu with one key press | A "skip to content" link comes first | No such link; about 12 stops before the content | FAIL |
| TC-UI-065 | QA-22 | Each page has its own title | Different, meaningful titles | The same title on every page | FAIL |
| TC-UI-036 | QA-23 | Automatic WCAG 2.2 AA check of /destinations/:id | No serious or critical problem in light and dark theme | 2 ratings not announced; 2 texts with contrast 4.0 | FAIL |
| TC-UI-044 | QA-23 | Automatic WCAG 2.2 AA check of /tours/:id | No serious or critical problem in light and dark theme | 1 text with contrast 4.13 | FAIL |
| TC-UI-048 | QA-23 | Automatic WCAG 2.2 AA check of /account/notifications | No serious or critical problem in light and dark theme | 6 unread dots not announced | FAIL |
| TC-UX-010 | QA-24 | Use the map in Bangla | Controls named in Bangla | "Zoom in" and "Zoom out" | FAIL |
| TC-AUTH-054 | QA-25 | Sign out on the phone while the laptop is signed in | Only the phone is signed out, or the user is told that all devices are signed out | The laptop's session ends too; nothing says so | FAIL |
| TC-UX-027 | QA-26 | Open a mistyped address | Says that the page was not found | The home page opens without a message | FAIL |

## 3. What was tested

The app, API, database and staff dashboard ran on one computer with made-up accounts, documents and photos. Checks used a real browser at phone size (390x844, Bangla) unless stated otherwise, and direct API calls for limits and access rights. Boundary values, wrong inputs, two people at once, lost connections and a stopped server were included.

| Area | Checks | Pass | Fail | Not a fault |
| --- | --- | --- | --- | --- |
| Traveller journeys (phone, Bangla) | 60 | 44 | 14 | 2 |
| Offline guides, drafts and chat | 44 | 40 | 4 | 0 |
| Accounts and sign-in | 62 | 59 | 3 | 0 |
| Reviews | 101 | 93 | 8 | 0 |
| Guides, search and errors | 32 | 31 | 1 | 0 |
| Trip planner | 70 | 70 | 0 | 0 |
| Tours and tour chat | 93 | 92 | 1 | 0 |
| Cost splitter (Ledger) | 59 | 59 | 0 | 0 |
| Staff and moderation | 118 | 117 | 1 | 0 |
| Security and access rights | 121 | 121 | 0 | 0 |
| Database and integration | 54 | 54 | 0 | 0 |
| Accessibility | 32 | 24 | 8 | 0 |
| Layout: 9 sizes, 3 browsers | 27 | 27 | 0 | 0 |
| Speed and size | 24 | 20 | 4 | 0 |
| **Total** | 897 | 851 | 44 | 2 |

The project's own tests also ran on this version: backend 1,512 passed and 1 skipped; member app 442, staff app 49 and operations app 19 passed. So none of the faults here is caught by an existing test.

## 4. The faults in detail

### QA-01: Tour chat: a message written offline is sent under the next person's name on a shared phone

**Severity:** High · **Priority:** P1 · **Type:** Functional, privacy · **Issue:** [#146](https://github.com/shahriar6130/Abhijatri/issues/146) · **Test cases:** TC-OFF-041

A chat message that waits for a connection belongs to nobody in the app's storage. If its writer signs out and another member of the same tour signs in on that phone, the app sends the waiting message as the second person. The group then reads words that person never wrote.

**Steps**

1. Two verified members, Imran and Jannat, are in the same confirmed tour.
2. Imran signs in, opens the tour's discussion, goes offline and sends a message. The app says it is waiting.
3. Imran goes back online on another page and signs out.
4. Jannat signs in on the same phone and opens the same discussion.

**Expected:** Imran's message is never sent by another account. It is removed at sign-out after a warning, or kept until Imran signs in again.

**Actual:** The message is posted as Jannat within seconds. The server stored Jannat as the sender. This happened in both runs on this version.

![QA-01 evidence](Evidence/QA-01-chat-sent-as-other-person.png)

**Cause:** Rows in `chat_outbox` hold the tour and the text but no user id. `flushChatOutbox(tourId)` sends every waiting row for the tour with whoever is signed in. `signOut` clears saved trips and ledgers but not the chat stores.

**Recommended fix:** Store the writer's user id on every outbox row and send only rows of the signed-in member. Include waiting chat messages in the sign-out warning that already covers drafts and ledger entries.

**Code:** `frontend/src/offline/tourChat.ts:24-60`, `frontend/src/offline/db.ts:108-109`, `frontend/src/context/SessionContext.tsx:198-218`

### QA-02: Tour chat: private messages stay on the phone after sign-out

**Severity:** Medium · **Priority:** P2 · **Type:** Privacy · **Issue:** [#147](https://github.com/shahriar6130/Abhijatri/issues/147) · **Test cases:** TC-OFF-029

Tour messages are kept on the phone so they can be read offline. They are not removed when the member signs out, so the next person using the phone still has the group's private conversation on it, including meeting places and times.

**Steps**

1. Sign in, open a tour's discussion and let the messages load.
2. Sign out.
3. Look at the `chat_messages` store in the browser's IndexedDB.

**Expected:** No private tour message remains on the device after sign-out. Public guides may stay.

**Actual:** 53 messages of the signed-out member were still stored. The public guide was correctly kept.

**Cause:** `signOut` calls `clearBriefs()`, `clearLedgerStores()` and `clearCommunityCache()`, but nothing clears `chat_messages`. The planned step is already written in `Docs/Frontend/Tourmate-Frontend.md` line 348 ("Clear the tour stores and snapshots on sign-out").

**Recommended fix:** Clear both chat stores in `signOut`, and remove another member's copies at sign-in as `claimLedgers` does for ledgers.

**Code:** `frontend/src/context/SessionContext.tsx:198-218`, `frontend/src/offline/tourChat.ts:6-22`

### QA-03: Tours: "Leave tour" acts at once without asking, and the member can't come back

**Severity:** Medium · **Priority:** P2 · **Type:** UX · **Issue:** [#148](https://github.com/shahriar6130/Abhijatri/issues/148) · **Test cases:** TC-UX-067, TC-UX-068

"Leave tour" is a small text link beside "Report". One touch ends the membership, with no question. By rule a member who left can't ask to join again, so a slip of the finger is final. When they try, the app shows a code instead of an explanation.

**Steps**

1. Sign in as an ordinary member of a confirmed tour and open the tour.
2. Touch "Leave tour".
3. Open the tour again and touch "Request to join".

**Expected:** The app asks first and says that leaving can't be undone. A refused request is explained in the reader's language.

**Actual:** The member is removed at once. The second request answers `Request unavailable: REQUEST_NOT_ALLOWED`.

![QA-03 evidence](Evidence/QA-03-leave-tour.png)

**Cause:** The button calls `leaveTour(...)` directly. The rule that a member who left may not return is intended (`backend/app/tours/service.py:524`), which makes the missing question more serious. The refusal text prints `request_blocker` as it is.

**Recommended fix:** Show a confirmation that names the consequence, move the action away from "Report", and map each blocker code to a Bangla and English sentence.

**Code:** `frontend/src/pages/ToursPage.tsx:132`, `frontend/src/pages/ToursPage.tsx:128`

### QA-04: Write a review: the form disappears when the connection drops while writing

**Severity:** Medium · **Priority:** P2 · **Type:** UX, offline · **Issue:** [#149](https://github.com/shahriar6130/Abhijatri/issues/149) · **Test cases:** TC-UX-076

A traveller who loses the network while writing sees the whole form replaced by "save a destination first". The text is still kept as a draft, but nothing on the screen says so, and the traveller can't go on writing. Weak networks are the main use case of this app.

**Steps**

1. As a guest with no saved guide, open "Write a review" and type a note.
2. Turn off the connection.

**Expected:** The form stays open with the typed text, and a line says the draft is saved on this device.

**Actual:** The form is removed from the page at once and replaced by an empty-state message.

![QA-04 evidence](Evidence/QA-04-review-form-lost.png)

**Cause:** Going offline reloads the destination list from saved guides. With none saved, `savedOnly && destinations.length === 0` becomes true and `GuestReviewForm` is taken off the page although it is being used.

**Recommended fix:** Never remove a form that has text in it. Keep the last loaded destination list while the page is open and show the offline notice above the form.

**Code:** `frontend/src/pages/ReviewsPage.tsx:70`, `frontend/src/pages/ReviewsPage.tsx:120-143`, `frontend/src/hooks/useDestinationCatalog.ts:101`

### QA-05: Guide page on a phone: safety warnings and emergency numbers come last, 5 to 8 screens down

**Severity:** Medium · **Priority:** P2 · **Type:** UX, safety · **Issue:** [#150](https://github.com/shahriar6130/Abhijatri/issues/150) · **Test cases:** TC-UX-008, TC-UX-009

On a phone the warnings and the emergency numbers are the last two blocks of the guide, below ratings, photos, all reviews, costs and the map. Someone in trouble must scroll through the whole page. There are no links to jump to a section.

**Steps**

1. Open a destination guide on a 390x844 phone.
2. Scroll to the first safety warning, then to the first phone number.

**Expected:** Warnings and a way to the emergency numbers are visible on the first or second screen.

**Actual:** Bandarban: warnings 7.8 screens down, first number 8.5 screens down. Sajek: 4.6 and 5.6 screens. The distance grows with every published review (our local copy had a few test reviews).

![QA-05 evidence](Evidence/QA-05-guide-safety-last.png)

**Cause:** The warnings sit in the second column of the page grid. On a wide screen they appear beside the text. On a phone the second column is placed after everything in the first. The comment at line 225 states the intention: "safety before attractions".

**Recommended fix:** Move warnings and emergency contacts above the reviews on small screens, or add a fixed row of links at the top: Warnings, Emergency, Reviews, Map.

**Code:** `frontend/src/pages/DestinationDetailPage.tsx:173-262`

### QA-06: Reviews API accepts a blank title and note, a visit in 1900 and any consent version

**Severity:** Low · **Priority:** P3 · **Type:** Validation · **Issue:** [#151](https://github.com/shahriar6130/Abhijatri/issues/151) · **Test cases:** TC-REV-016, TC-REV-017, TC-REV-036, TC-REV-040

The review form checks these values, but the server doesn't. A review sent by an old app version, a restored draft or another client can be stored without readable content or with an impossible visit month.

**Steps**

1. Send a complete review to `POST /api/v1/reviews/guest` with a title of three spaces.
2. Repeat with a note of one space, the visit month `1900-01-01`, and the consent version `never-existed`.

**Expected:** 422 with the field that is wrong, for each of the four values.

**Actual:** 201 Created for all four. The review waits for moderation with an empty title and "1 January 1900".

![QA-06 evidence](Evidence/QA-06-review-1900-no-title.png)

**Cause:** Length limits count spaces, `check_visit_month` refuses only future months, and `consent_version` is any text of 1 to 40 characters.

**Recommended fix:** Trim before the length check, set an earliest visit month (for example ten years back), and accept only consent versions the server knows.

**Code:** `backend/app/schemas.py:29-36`, `backend/app/schemas.py:51-61`

### QA-07: Staff queue shows at most 100 tasks, with no next page and no hint that more are waiting

**Severity:** Medium · **Priority:** P2 · **Type:** Functional · **Issue:** [#152](https://github.com/shahriar6130/Abhijatri/issues/152) · **Test cases:** TC-REV-071, TC-UX-054

When more than 100 tasks are open, the ones after the first 100 can't be found in the staff dashboard. Staff see a full list and nothing says it is cut. A new report can stay invisible during a busy period.

**Steps**

1. Create 108 open moderation tasks.
2. Open the staff queue and look for the newest one.

**Expected:** Every open task can be reached, and the total is shown.

**Actual:** 100 of 108 tasks are returned. The answer holds only `items` and `generated_at`. There is no page control, total or search.

**Cause:** `limit` stops at 100 and the endpoint has no cursor. The dashboard always asks for 100.

**Recommended fix:** Return a cursor and the number of open tasks, and add "Load more" with the total in the staff queue.

**Code:** `backend/app/admin/routes.py:192-216`, `staff/src/api.ts:155`

### QA-08: Tours screens are mostly English with raw codes while the app is set to Bangla, including the Safety tab

**Severity:** Medium · **Priority:** P2 · **Type:** Localization, UX · **Issue:** [#153](https://github.com/shahriar6130/Abhijatri/issues/153) · **Test cases:** TC-UX-061, TC-UX-062

Abhijatri is Bangla first, but the Tours pages mix both languages. Headings, buttons, tabs, form fields and system messages are English, and codes such as CONFIRMED, OPEN and `2027-01-21 → 2027-01-23` are printed as they are. The Safety tab, with the emergency instruction and the SOS button, is also in English.

**Steps**

1. Keep the app in Bangla and sign in as a verified member.
2. Open Tours, Find tours, Create, and a tour's overview, discussion and safety tabs.

**Expected:** Everything except names and tour codes is in Bangla, with Bangla dates and numbers.

**Actual:** On the Tours start page 43% of the words are English. The Safety tab says "Call Bangladesh emergency service at 999" and "SOS — alert tour and safety staff".

![QA-08 evidence](Evidence/QA-08-tours-english.png)

**Cause:** Most texts are written directly in English instead of `t(bn, en)`. The team has noted this as FE-03 in `Docs/Frontend/Tourmate-Frontend.md`, but no issue exists for it.

**Recommended fix:** Move all Tours texts to `t(...)` with labels for every status, and use the app's own date and number formatting. Start with the Safety tab.

**Code:** `frontend/src/pages/ToursPage.tsx:37-240`

### QA-09: Tours forms: 9 fields have no name for screen readers (Find tours, Create, Preferences)

**Severity:** Medium · **Priority:** P2 · **Type:** Accessibility · **Issue:** [#154](https://github.com/shahriar6130/Abhijatri/issues/154) · **Test cases:** TC-UI-045, TC-UI-049, TC-UI-050

Date fields and drop-downs on three Tours pages have no label. A screen reader says only "date" or "combo box", and a sighted user sees two empty date fields without knowing which is the start and which the end.

**Steps**

1. Open `/tours/find`, `/tours/new` and `/tours/preferences`.
2. Run axe-core 4 with the WCAG 2.2 AA rules, or listen with a screen reader.

**Expected:** Every field has a visible label that is linked to it.

**Actual:** axe reports critical `label` (2 fields) and `select-name` (7 fields): Find tours 5, Create 1, Preferences 3.

**Cause:** The `<input type="date">` and `<select>` elements have no `<label>`, `aria-label` or `id`.

**Recommended fix:** Use the `LabeledField` component that the verification form already uses.

**Code:** `frontend/src/pages/ToursPage.tsx:82`, `frontend/src/pages/ToursPage.tsx:95`, `frontend/src/pages/ToursPage.tsx:244-248`

### QA-10: Tours: members never see a tour's rules, but the app reports that they accepted them

**Severity:** Medium · **Priority:** P2 · **Type:** UX, consent · **Issue:** [#155](https://github.com/shahriar6130/Abhijatri/issues/155) · **Test cases:** TC-UX-063

A request to join sends `accept_rules: true` although no rules were shown and no box was ticked. Every new tour also gets the rules "no smoking" and "no alcohol" without telling its creator. In a dispute, neither side has agreed to anything they could read.

**Steps**

1. Create a tour. Note that the form doesn't mention rules.
2. As another verified member, open the tour and touch "Request to join".
3. Look at the page and at the request that is sent.

**Expected:** The rules are listed before the join and publish buttons, and acceptance is the member's own action.

**Actual:** No rule is shown on the tour page. The request carries `accept_rules: true`. New tours are stored with NO_SMOKING and NO_ALCOHOL.

**Cause:** `accept_rules: true` is a fixed value in `requestToJoin` and `publishTour`. `CreateTourPage` always sends the same two rules. The second part is noted as FE-01 in `Docs/Frontend/Tourmate-Frontend.md`; no issue exists for it.

**Recommended fix:** Show `rules` and `custom_rules` on the tour page with a tick box, send its real value, and let the creator choose the rules.

**Code:** `frontend/src/pages/ToursPage.tsx:95`, `frontend/src/pages/ToursPage.tsx:128`, `frontend/src/api/tours.ts:57`

### QA-11: First visit to a guide on Slow 3G takes 7.5 s; the project's own target is 5 s

**Severity:** Medium · **Priority:** P2 · **Type:** Performance · **Issue:** [#156](https://github.com/shahriar6130/Abhijatri/issues/156) · **Test cases:** TC-PERF-031, TC-PERF-035, TC-PERF-042, TC-PERF-043

The first visit is slower than the target in `Docs/Features/Platform-Foundation.md` 19.4 on the network this app is made for. The name and summary of a guide appear only after JavaScript, fonts and one API call have arrived.

**Steps**

1. Build the app and serve it compressed with an empty cache.
2. Use the project's Slow 3G profile (400 kbps, 400 ms) with a slowed processor.
3. Open a guide and time when its name and summary are visible.

**Expected:** Name and summary visible within 5 seconds.

**Actual:** 7.5 seconds (first paint 1.7 s). The older version `2a95fb0` took 6.3 s. On 4G it takes 1.1 s. Web fonts are 191 KiB in 3 files. JavaScript (165 of 200 KiB) and CSS (22 of 50 KiB) are within budget.

**Cause:** Two likely causes: the HTML holds no guide text (section 19.2 asks for prerendered content), and the three font files share the slow connection with the content. The font size above 40 KiB is a recorded decision. The stored app shell has also grown to 1,330 KiB by Workbox's count, over the 1 MiB cap the team measures it against (983.61 KiB when recorded).

**Recommended fix:** Prerender the guide's name and summary into the HTML, start the fonts after the first content, and add the Slow 3G measurement and the shell size to CI.

**Code:** `frontend/index.html`, `frontend/public/fonts/`, `frontend/vite.config.ts:18-29`

### QA-12: Destinations: when the server can't be reached, the page says "no destinations saved on this device" and has no retry

**Severity:** Low · **Priority:** P3 · **Type:** UX, error message · **Issue:** [#157](https://github.com/shahriar6130/Abhijatri/issues/157) · **Test cases:** TC-UX-029

A visitor with a working connection sees a message about saved guides when only the server is unreachable. It explains the wrong problem and offers nothing to do.

**Steps**

1. Open the app online with no saved guide.
2. Make the API unreachable (stop the server).
3. Open Destinations.

**Expected:** "The server can't be reached", with a "Try again" button.

**Actual:** The page says no destination is saved on this device. There is no button.

![QA-12 evidence](Evidence/QA-12-server-unreachable.png)

**Cause:** A failed request is treated like being offline and answered with the list of saved guides, which is empty here.

**Recommended fix:** When the browser is online and no guide is saved, show the normal error view with a retry button.

**Code:** `frontend/src/hooks/useDestinationCatalog.ts:102-107`, `frontend/src/components/common/StatusViews.tsx:188`

### QA-13: Tours: signed-out visitors get no sign-in button, and offline members see "Failed to fetch"

**Severity:** Low · **Priority:** P3 · **Type:** UX, error message · **Issue:** [#158](https://github.com/shahriar6130/Abhijatri/issues/158) · **Test cases:** TC-AUTH-092, TC-OFF-043

The Tours page ends in two dead ends. A signed-out visitor reads "please sign in" with nowhere to go, while the notifications, verification and saved-trips pages offer a button. An offline member reads the browser's own English error.

**Steps**

1. Signed out, open `/tours`.
2. Signed in, go offline and open `/tours`.

**Expected:** A sign-in button that returns to Tours, and a Bangla offline message.

**Actual:** Only a red box: "অনুগ্রহ করে সাইন ইন করুন।" in the first case and "Failed to fetch" in the second.

![QA-13 evidence](Evidence/QA-13-tours-dead-ends.png)

**Cause:** `useAccess` shows `reason.message` directly. The shared `accountErrorMessage` helper and `ErrorState` view, which handle both cases, are not used.

**Recommended fix:** Use the shared error view in `AccessBoundary`.

**Code:** `frontend/src/pages/ToursPage.tsx:28-39`

### QA-14: Tour page: a reload or the back button loses the open tab

**Severity:** Low · **Priority:** P3 · **Type:** UX · **Issue:** [#159](https://github.com/shahriar6130/Abhijatri/issues/159) · **Test cases:** TC-UX-066

Tabs such as Budget and Safety don't change the address. After a reload the member is back on Overview, and a tab can't be shared or reached with the back button.

**Steps**

1. Open a tour and choose Budget.
2. Reload the page.

**Expected:** Budget is still open.

**Actual:** Overview is open. The address was `/tours/:id` the whole time.

![QA-14 evidence](Evidence/QA-14-reload-tab.png)

**Cause:** The tab is read from the address once (`useState(routeTab)`), but choosing a tab only calls `setTab`.

**Recommended fix:** Navigate to `/tours/:id/:tab`; the route already exists.

**Code:** `frontend/src/pages/ToursPage.tsx:107`, `frontend/src/pages/ToursPage.tsx:120`

### QA-15: My reviews: the moderator's reason is shown as a code such as "add-detail"

**Severity:** Low · **Priority:** P3 · **Type:** Localization, UX · **Issue:** [#160](https://github.com/shahriar6130/Abhijatri/issues/160) · **Test cases:** TC-REV-130

When a moderator sends a review back or rejects it, the author needs to know what to change. The page prints the internal code instead of the sentence staff chose.

**Steps**

1. As a member, send a review.
2. As a moderator, choose "Ask for changes" with the reason "আরও বিস্তারিত লিখুন" (Add more detail).
3. As the member, open the review in My reviews.

**Expected:** "কারণ: আরও বিস্তারিত লিখুন".

**Actual:** "কারণ: add-detail".

![QA-15 evidence](Evidence/QA-15-reason-code.png)

**Cause:** The API returns only the code in `decision_reason`. The bilingual labels already exist in `backend/app/reasons.py`.

**Recommended fix:** Return `{code, bn, en}` as the account pages already do, and show the label in the chosen language.

**Code:** `frontend/src/pages/ReviewDetailPage.tsx:143`, `frontend/src/pages/ReviewDetailPage.tsx:149`, `frontend/src/pages/ReviewEditPage.tsx:224`, `frontend/src/components/reviews/ReceiptStatusPanel.tsx:212`

### QA-16: Errors: a server fault shows "Internal Server Error" inside the Bangla review form

**Severity:** Low · **Priority:** P3 · **Type:** Localization, error message · **Issue:** [#161](https://github.com/shahriar6130/Abhijatri/issues/161) · **Test cases:** TC-INT-043

If the server fails while a review is sent, the visitor reads the English words "Internal Server Error" followed by a Bangla sentence. The text itself is safely kept.

**Steps**

1. Fill in a review.
2. Let the server answer 500 without a JSON body.
3. Send the review.

**Expected:** A Bangla sentence that the server had a problem and the draft is saved, with a way to try again.

**Actual:** "Internal Server Error খসড়াটি রাখা আছে।"

![QA-16 evidence](Evidence/QA-16-english-server-error.png)

**Cause:** For answers that aren't JSON, the client uses `response.statusText` as the message.

**Recommended fix:** Use one bilingual sentence for every answer without the app's own error body.

**Code:** `frontend/src/api/client.ts:203-211`

### QA-17: Write a review: signed-in members get the text and the receipt step meant for guests

**Severity:** Low · **Priority:** P3 · **Type:** UX · **Issue:** [#162](https://github.com/shahriar6130/Abhijatri/issues/162) · **Test cases:** TC-UX-045

A signed-in member reads "review without an account; you get a receipt" above a form that already shows their name. After sending, they must confirm that they saved a receipt they don't need, because members find reviews in My reviews.

**Steps**

1. Sign in as a member.
2. Open "Write a review" and send one.

**Expected:** Text for members, and a link to My reviews after sending.

**Actual:** The guest text is shown, and the receipt must be confirmed.

![QA-17 evidence](Evidence/QA-17-member-sees-guest-text.png)

**Cause:** The page summary is fixed text and `ReceiptPanel` is shown to everyone.

**Recommended fix:** Choose the summary by session and give members a short confirmation with a link to My reviews.

**Code:** `frontend/src/pages/ReviewsPage.tsx:87-90`, `frontend/src/pages/ReviewsPage.tsx:107-108`

### QA-18: Itinerary API: day 0 is silently saved as day 1

**Severity:** Low · **Priority:** P3 · **Type:** Validation · **Issue:** [#163](https://github.com/shahriar6130/Abhijatri/issues/163) · **Test cases:** TC-TOUR-074

A wrong day isn't refused but changed. The organiser gets a success answer and the item appears on another day.

**Steps**

1. Create a 3-day tour.
2. Save an itinerary item with `"day": 0`.

**Expected:** 422 with `day: OUT_OF_RANGE`, as for day 4.

**Actual:** 200, and the item is stored on day 1.

**Cause:** `int(raw.get("day") or 1)` treats 0 like a missing value.

**Recommended fix:** Use the default only when `day` is absent.

**Code:** `backend/app/tours/workspace.py:45-52`

### QA-19: Reviews feed of a destination that doesn't exist answers 200 with an empty list

**Severity:** Low · **Priority:** P3 · **Type:** API · **Issue:** [#164](https://github.com/shahriar6130/Abhijatri/issues/164) · **Test cases:** TC-REV-068

`GET /destinations/{id}` answers 404 for an unknown destination, but its reviews answer 200. The app can't tell "no reviews yet" from "no such place".

**Steps**

1. Request `GET /api/v1/destinations/{a random valid UUID}/reviews`.

**Expected:** 404 `NOT_FOUND`.

**Actual:** 200 with an empty list.

**Cause:** The endpoint reads reviews by destination id without checking that the destination exists and is published.

**Recommended fix:** Check the destination first and answer 404.

**Code:** `backend/app/api.py:413-430`

### QA-20: Staff queue: rows show only a title and a type, so similar tasks can't be told apart

**Severity:** Low · **Priority:** P3 · **Type:** UX, staff · **Issue:** [#165](https://github.com/shahriar6130/Abhijatri/issues/165) · **Test cases:** TC-MOD-123

A row reads, for example, "সৈকতে সুন্দর দুটি দিন | Review". There is no place, waiting time or author type. With several similar titles, staff must open tasks one by one to find the right or oldest one.

**Steps**

1. Send two reviews with similar titles for two destinations.
2. Open the staff queue.

**Expected:** Each row shows destination, time waiting and whether the author is a guest or a member.

**Actual:** Only the title and the task type are shown.

**Cause:** The row renders `itemTitle(item)` and the type label. `created_at` is already in the answer but isn't shown.

**Recommended fix:** Add the waiting time and the destination to the row.

**Code:** `staff/src/screens/Queue.tsx:178-184`

### QA-21: Keyboard: there is no "skip to content" link; about 12 stops come before the page

**Severity:** Low · **Priority:** P3 · **Type:** Accessibility · **Issue:** [#166](https://github.com/shahriar6130/Abhijatri/issues/166) · **Test cases:** TC-UI-062

Keyboard and switch users must pass the whole menu on every page before they reach the content (WCAG 2.4.1).

**Steps**

1. Open any page on a wide screen.
2. Press Tab.

**Expected:** The first stop is "মূল বিষয়বস্তুতে যান" (skip to content).

**Actual:** There is no such link. The content starts after about 12 stops.

**Cause:** The layout has no skip link and `<main>` has no id to jump to.

**Recommended fix:** Add a link that becomes visible on focus and points to `<main id="content" tabindex="-1">`.

**Code:** `frontend/src/components/layout/AppLayout.tsx:67`

### QA-22: Every page has the same browser title

**Severity:** Low · **Priority:** P3 · **Type:** Accessibility · **Issue:** [#167](https://github.com/shahriar6130/Abhijatri/issues/167) · **Test cases:** TC-UI-065

Tabs, bookmarks, history and shared links all read "Abhijatri | অভিযাত্রী - Bangla-First Offline Travel Companion". A screen-reader user doesn't hear which page opened (WCAG 2.4.2).

**Steps**

1. Open two guides and the reviews page in three tabs.
2. Compare the tab titles.

**Expected:** For example "সাজেক ভ্যালি | অভিযাত্রী".

**Actual:** All pages have the same title.

**Cause:** The title is set once in `index.html`. Nothing in the app changes `document.title`.

**Recommended fix:** Set the title in the shared page header, in the chosen language.

**Code:** `frontend/index.html:7`

### QA-23: Star ratings and unread dots are silent for screen readers; old warnings have low contrast

**Severity:** Low · **Priority:** P3 · **Type:** Accessibility · **Issue:** [#168](https://github.com/shahriar6130/Abhijatri/issues/168) · **Test cases:** TC-UI-036, TC-UI-044, TC-UI-048

The rating of each review and the unread mark in notifications carry their meaning only in an `aria-label` on a plain `<span>`, which screen readers may ignore. In older warnings, the source link and the check date are too pale to read easily.

**Steps**

1. Open a guide with reviews, then the notifications page.
2. Run axe-core 4 with the WCAG 2.2 AA rules.

**Expected:** No serious finding.

**Actual:** `aria-prohibited-attr` on 2 ratings and 6 unread dots. `color-contrast` 4.0 instead of 4.5 on two 11 px texts in the old-warning card, and 4.13 on "Regenerate code" in a tour.

**Cause:** `aria-label` isn't allowed on an element without a role. `opacity-80` on the card makes all its text paler.

**Recommended fix:** Add `role="img"` to the rating and the dot, or visually hidden text. Replace the opacity with colours that keep 4.5:1.

**Code:** `frontend/src/components/reviews/ReviewFeedSection.tsx:215-222`, `frontend/src/pages/NotificationsPage.tsx:234`, `frontend/src/components/destination/AdvisoryCard.tsx:59`

### QA-24: Map: the zoom buttons are named in English in Bangla mode

**Severity:** Low · **Priority:** P3 · **Type:** Localization, accessibility · **Issue:** [#169](https://github.com/shahriar6130/Abhijatri/issues/169) · **Test cases:** TC-UX-010

The + and − buttons of the map are announced as "Zoom in" and "Zoom out" and show English tooltips.

**Steps**

1. Keep the app in Bangla and open a guide.
2. Listen to or hover over the map's + and − buttons.

**Expected:** "বড় করুন" and "ছোট করুন".

**Actual:** "Zoom in" and "Zoom out".

**Cause:** The map uses Leaflet's built-in control with its default texts.

**Recommended fix:** Pass `zoomInTitle` and `zoomOutTitle` through `t(...)` with `L.control.zoom`.

**Code:** `frontend/src/components/destination/DestinationMap.tsx:49-54`

### QA-25: Signing out on one device signs the member out everywhere, without saying so

**Severity:** Low · **Priority:** P3 · **Type:** UX, account · **Issue:** [#170](https://github.com/shahriar6130/Abhijatri/issues/170) · **Test cases:** TC-AUTH-054

A member who signs out on a phone is later signed out on the laptop too. Nothing on the screen announces this, and the choice "only this device" doesn't exist. Work on the other device can be interrupted.

**Steps**

1. Sign in with one account on a phone and on a laptop.
2. Sign out on the phone.
3. Keep using the laptop.

**Expected:** Only the phone is signed out, or the button says "sign out on all devices".

**Actual:** The laptop's session can't be renewed and ends.

**Cause:** Sign-out calls the identity service with `scope: "global"`.

**Recommended fix:** Use the scope `local` for the normal button and offer "sign out on all devices" separately.

**Code:** `backend/app/auth/routes.py:285-291`, `backend/app/auth/gotrue.py:121`

### QA-26: A mistyped or old address opens the home page without a word

**Severity:** Low · **Priority:** P3 · **Type:** UX · **Issue:** [#171](https://github.com/shahriar6130/Abhijatri/issues/171) · **Test cases:** TC-UX-027

Someone who opens a broken shared link lands on the home page and doesn't learn that the link was wrong. The project notes describe this as the current behaviour, so this is a request for improvement.

**Steps**

1. Open `/destinatons/sajek` or any other unknown address.

**Expected:** A short Bangla "page not found" with links to Destinations and Home.

**Actual:** The visitor is sent to `/` without a message.

**Cause:** The catch-all route is `<Navigate to="/" replace />`.

**Recommended fix:** Add a small not-found page.

**Code:** `frontend/src/App.tsx:170`

## 5. Already fixed on the newest version

The same checks first ran on the older version `2a95fb0`. These faults were gone or could no longer be reproduced on the newest version, so no issue was opened for them.

| Fault found on `2a95fb0` | On `8fea266` |
| --- | --- |
| The camera was blocked by a security header, so the live selfie couldn't be taken in production | Fixed |
| No Content-Security-Policy header | Fixed |
| Malformed tour numbers and chat ids caused a server error | Fixed |
| Chat messages sent at the same moment could deadlock | Not reproduced: 48 of 48 stored |
| Planner and Saved trips said "not open yet" | Fixed: both work |
| The closed side menu could still be reached with the keyboard | Fixed |
| Verification form: English placeholders and fields without labels | Fixed |
| Cost splitter: only equal split, no edit or delete, silent errors | Replaced by the new Ledger: 59 of 59 checks pass |
| The photo of a review couldn't be changed while editing | Fixed |
| An offline map was blank without an explanation | Fixed: a note is shown |

## 6. Checked and not raised

| Observation | Why there is no issue |
| --- | --- |
| Phone numbers are accepted without an SMS code | Known and temporary: `Docs/Decisions.md` line 502 |
| No "save for offline" button on the guide page | Owner's decision: `Docs/Decisions.md` line 656 |
| Web fonts larger than 40 KiB | Recorded decision: `Docs/Decisions.md` line 720 |
| An expense can't be dated more than 7 days before the trip | Design rule CS-B2 of the cost splitter |
| After the browser's file cache is wiped, part of the app shell isn't stored again until the next update (TC-OFF-035) | Rare; the app works online and saved guides stay |

## 7. Limits of this test

- One security finding, with 2 failed checks, isn't described here because this repository is public. It is with the tester.
- Sign-in, file storage, e-mail and Redis were local stand-ins. The real services and the live site weren't tested.
- No real phone or slow network was used. Phones and Slow 3G were simulated in the browser, so times can differ on a device.
- The Community module was checked only for access rights and the staff queue, because it has its own report in `Docs/QA/Community`.
- Load was tested only on the older version: 40 users at once, 95% of answers within 195 ms, no errors.
- After the run, `main` moved to `82832b0`, which changes only verification and the university list. The code behind these faults is unchanged there.
- Finding no further faults doesn't prove that the app is free of them or fully secure.
