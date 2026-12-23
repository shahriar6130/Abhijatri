# Regression report

Older issues re-checked on `112caeb` against their own steps.

## New regression
- **#218, #219 (closed):** the fix commit `06b5a47` is only on `origin/abd`, so `main` still crashes for verified non-members. Raised as F0 ([#230](https://github.com/shahriar6130/Abhijatri/issues/230)), P1.

## Still present (open issues, confirmed again)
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

## Blocked
| Issue | Topic | Test case | Why blocked |
|---|---|---|---|
| [#221](https://github.com/shahriar6130/Abhijatri/issues/221) | Joining info for people deciding | TC-TOUR-108 | Tour page crashes for this role (F0, [#230](https://github.com/shahriar6130/Abhijatri/issues/230)) |
| [#155](https://github.com/shahriar6130/Abhijatri/issues/155) | Tour rules visible before joining | TC-TOUR-109 | Tour page crashes for this role (F0, [#230](https://github.com/shahriar6130/Abhijatri/issues/230)) |

## Fixed and holding
| Issue(s) | Result on 112caeb | Test case(s) |
|---|---|---|
| #146 | Offline chat message never sent under the next person's name; sign-out warns about the unsent message | TC-OFF-081, TC-OFF-083, TC-OFF-071..073 |
| #147 | Saved chat and outbox removed at sign-out (50 -> 0, 1 -> 0) | TC-OFF-082 |
| #148 | Leave tour asks first | TC-TOUR-107 |
| #149 | Review form stays with the typed text when the connection drops | TC-REG-206 |
| #150 | Guide warnings and emergency numbers easy to find on phones | TC-DST-204 |
| #157 | Destinations list explains when the server cannot be reached | TC-DST-206 |
| #158 | Signed-out visitor on Tours gets a sign-in path | TC-TOUR-110 |
| #161 | Review submit 500 shows a Bangla message | TC-REV-203 |
| #162 | Signed-in member can open Write a review | TC-REV-202 |
| #166 | Skip link works (2nd Tab stop on first visit, after the notice in F1) | TC-A11Y-402 |
| #169 | Map zoom buttons named in Bangla | TC-DST-205 |
| #170 | Sign-out options say what they do | TC-ACC-207 |
| #181 | Planner shows the kept estimate offline after a restart | TC-OFF-011 |
| #119 #137 #151 #152 #163 #164 #184 #185 | API validation and paging fixes hold | TC-REG-119..185 (12 API cases) |
| #156 | Improved 7.5 s -> 5.5 s but still over the 5 s target (now part of F3) | TC-PERF-074 |
