# Verified Member Application: UX Review (22 Dec 2026)

Review of `/verify` (the Verified Member application) based on Shahriar's notes and screenshots, checked against `frontend/src/pages/VerificationPage.tsx` and `backend/app/verification/service.py`. Personal details, phone and document numbers are blurred in the screenshots. Orange boxes mark the problem areas.

## Issues

| Issue | Problem | Source | Priority |
|---|---|---|---|
| #197 | Members are never told that Community and Tours need verification (dashboard prompt) | Shahriar | P2 |
| #198 | Emergency contact shows ✓ before the member reaches it | Shahriar | P2 |
| #199 | Later steps can be opened before earlier ones are finished; lock them | Shahriar + review | P2 |
| #200 | Phone number can't be changed, no country code, no length check | Shahriar | P2 |
| #201 | Student status step has too many buttons and duplicate fields | Shahriar + review | P2 |
| #202 | Review & submit layout; disabled Submit gives no reason | Shahriar + review | P2 |
| #203 | Make the emergency contact required (spec decision needed) | Shahriar | P2 |
| #204 | Success message from the previous step stays on the next step | Review | P3 |
| #205 | Step bar overflows and cuts off names; no "Step X of Y" | Review | P3 |
| #206 | Withdraw application acts in one click, no confirmation | Review | P2 |
| #207 | Identity document step: extra Save button, no photo preview or tips | Review | P2 |

## Overall Assessment

The flow collects the right data and the privacy wording is good, but it feels like a set of separate forms rather than one guided wizard: each step has its own save buttons, the step bar lets members skip ahead and shows ticks that are not earned, and messages from one step leak into the next. The biggest wins are a single primary action per step (#199, #201, #207), honest step status (#198, #204, #205), and a Review page that says exactly what is missing (#202). Separately, members need to discover verification at all (#197).

## Screenshots

`landing`, `eligibility-emergency-ticked`, `phone-entry`, `phone-verified`, `identity-document`, `student-status`, `student-status-bottom`, `emergency-contact`, `review-submit`, `stepper-overflow`, `withdraw` (PNG, this folder).
