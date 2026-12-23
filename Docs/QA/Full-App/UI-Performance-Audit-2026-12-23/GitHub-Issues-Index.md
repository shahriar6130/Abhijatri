# GitHub issues index

Raised in shahriar6130/Abhijatri using existing labels only. Every issue has the full template: environment, steps, expected/actual, measurements, cause (confirmed or suspected), recommendation and acceptance criteria.

## New issues from this audit
| ID | Title | Priority | Severity | Reproducibility | Issue |
|---|---|---|---|---|---|
| F0 | [UX] Tour page crashes for verified members who have not joined; the fix for #218/#219 (06b5a47) never reached main | P1 | high | Always (4/4) | [#230](https://github.com/shahriar6130/Abhijatri/issues/230) |
| F1 | [UX] First-visit "ready for offline use" notice covers the Calculate and Reply buttons for about 6 seconds on phones | P2 | medium | Always on first visit (2/2 phones; 4/5 timed samples on Slow 4G) | [#231](https://github.com/shahriar6130/Abhijatri/issues/231) |
| F2 | [Performance] Offline packs page jumps while it loads (layout shift 0.14-0.19 on Slow 4G) | P3 | low | 5/5 | [#232](https://github.com/shahriar6130/Abhijatri/issues/232) |
| F3 | [Performance] Slow first load on slow networks: guide and destination list show their main image late (LCP 3.2-3.5 s on Slow 4G, 6-7 s on Slow 3G) | P2 | medium | 5/5 per page | [#233](https://github.com/shahriar6130/Abhijatri/issues/233) |
| F4 | [Latency] Every page change sends two back-to-back server health checks | P3 | low | Always (10/10) | [#234](https://github.com/shahriar6130/Abhijatri/issues/234) |
| F5 | [Localization] Tour chat automatic messages are in English while the app is in Bangla | P2 | medium | Always | [#235](https://github.com/shahriar6130/Abhijatri/issues/235) |
| F6 | [UX] Find tours: searching the English place name ("Sajek") finds nothing, although the tour card says "Sajek Valley" | P2 | medium | Always | [#236](https://github.com/shahriar6130/Abhijatri/issues/236) |
| F7 | [UX] Find tours on a phone: the results start below seven filters and are not brought into view after Search | P3 | low | Always | [#237](https://github.com/shahriar6130/Abhijatri/issues/237) |
| F9 | [UI] Loading text stays visible over the finished page for about 0.36 s on first load | P3 | low | 5/5 | [#238](https://github.com/shahriar6130/Abhijatri/issues/238) |
| F10 | [Accessibility] Closing the Report dialog sends keyboard focus to the top of the page instead of back to "More actions" | P2 | medium | 4/4 | [#239](https://github.com/shahriar6130/Abhijatri/issues/239) |
| F11 | [Accessibility] At 130 % text size every page scrolls sideways on a 390 px phone (header overflows by 46 px) | P2 | medium | Always | [#240](https://github.com/shahriar6130/Abhijatri/issues/240) |
| F12 | [Accessibility] axe WCAG 2.2 AA failures: tour chat area not keyboard-scrollable, moderation tabs contain a link, staff tour filters unnamed | P2 | medium | Always | [#241](https://github.com/shahriar6130/Abhijatri/issues/241) |
| F13 | [UX] Tour discussion opens at the oldest message and does not show a message you just sent | P2 | medium | 3/3 | [#242](https://github.com/shahriar6130/Abhijatri/issues/242) |
| F14 | [Latency] Saving an expense waits for three back-to-back ledger reloads after the server has already saved it | P3 | low | 5/5 timed, 3/3 traced | [#243](https://github.com/shahriar6130/Abhijatri/issues/243) |

## Existing issues re-checked
- **Still present:** [#208](https://github.com/shahriar6130/Abhijatri/issues/208), [#209](https://github.com/shahriar6130/Abhijatri/issues/209), [#210](https://github.com/shahriar6130/Abhijatri/issues/210), [#211](https://github.com/shahriar6130/Abhijatri/issues/211), [#212](https://github.com/shahriar6130/Abhijatri/issues/212), [#213](https://github.com/shahriar6130/Abhijatri/issues/213), [#214](https://github.com/shahriar6130/Abhijatri/issues/214), [#215](https://github.com/shahriar6130/Abhijatri/issues/215), [#216](https://github.com/shahriar6130/Abhijatri/issues/216), [#217](https://github.com/shahriar6130/Abhijatri/issues/217), [#224](https://github.com/shahriar6130/Abhijatri/issues/224), [#225](https://github.com/shahriar6130/Abhijatri/issues/225).
- **Blocked by F0:** [#221](https://github.com/shahriar6130/Abhijatri/issues/221), [#155](https://github.com/shahriar6130/Abhijatri/issues/155).
- **Regressed:** [#218](https://github.com/shahriar6130/Abhijatri/issues/218), [#219](https://github.com/shahriar6130/Abhijatri/issues/219) (see F0).

## Priority breakdown (new issues)
| Priority | Count | Findings |
|---|---|---|
| P1 | 1 | F0 |
| P2 | 8 | F1, F3, F5, F6, F10, F11, F12, F13 |
| P3 | 5 | F2, F4, F7, F9, F14 |

The repository has no P0 label and no finding met a P0 bar (data loss or a security breach for real users). Security-sensitive matters are not tracked here.
