# Tour Discussion UI/UX Review (25 Dec 2026)

Live review of `https://abhijatri.vercel.app/tours/<id>/discussion` and the other tour tabs, signed in as a tourmate,
on desktop (1211 px), phone (375 px) and in Bangla. Code checked on `main` at 24614c4. Personal details (email
addresses, teammates' full names) are blurred in every screenshot.

Only one labelled test message was posted on the live tour. Nothing was reported, left or paid.

## Findings

| ID     | Finding                                                                                                        | Priority |
| ------ | -------------------------------------------------------------------------------------------------------------- | -------- |
| DUX-01 (#312) | A member's email address is shown as their name; "first name" turns "Md. Abdullah …" into "Md."                | P1       |
| DUX-02 (#313) | Discussion layout: full-width blocks, system notices look like messages, no day separators, flat hierarchy     | P2       |
| DUX-03 (#314) | Loading: blank "Discussion is read only" state, serial request chain, full history re-downloaded every 5 s     | P2       |
| DUX-04 (#315) | Reply, edit, delete, pin, report, mute, polls and photos exist in the API but the Discussion has none of them  | P2       |
| DUX-05 (#316) | The planned optional WhatsApp / Telegram / Messenger group link (VUI 14.4, TM-D7) is not built                 | P2       |
| DUX-06 (#317) | Typography: one weight and one colour for name, text and time; Bangla has only 400/700                         | P3       |
| DUX-07 (#318) | Budget tab: "Settle up" is the main button when "You are all square"                                           | P3       |
| DUX-08 (#319) | Content: advisory that ends before the trip shown without context; itinerary example names a Sajek place        | P3       |

## Measurements

- Message name, text and time: all `#111111`; name 16 px/700, text 16 px/400, time 12.8 px/400. System notices and
  members' messages share the same background `rgb(231,229,223)`.
- Loaded font files: Inter variable, Hind Siliguri 400 and 700 only.
- Desktop first load: first paint after 11.5 s on this connection; after the session call the page waits on
  `tours/access` → `summary` (twice) → `tours/{id}` (twice) → `messages`, about 2.3 s in a chain.
- Every 5 s: `GET messages?after_seq=0` (whole history) plus `POST messages/read`, even with no new messages.
- Sending: the text box clears at once, the message appears about 1.1 s later.

## Screenshots

| File                         | Shows                                                         |
| ---------------------------- | ------------------------------------------------------------- |
| D0-first-load-fade.jpg       | Whole page faded with a spinner on first load                  |
| D1-discussion-desktop.png    | Discussion on desktop; composer below the fold                 |
| D2-loading-read-only.jpg     | While loading: empty panel says "Discussion is read only"      |
| D3-discussion-phone.png      | Discussion on a 375 px phone                                   |
| D5-discussion-bangla.png     | Discussion in Bangla                                           |
| T1-tourmates.png             | Tourmates tab (email used as name, blurred)                    |
| B1-budget.png                | Budget tab: "Md." and "Settle up" when all square              |
| O1-overview.png              | Overview advisories                                            |
| I1-itinerary.png             | Itinerary example text                                         |
