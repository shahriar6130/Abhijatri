# Verification Reminder on the Dashboard: UX Review

**Date:** 25 Dec 2026 · **Code checked:** `main` at `0eda205` · **File:** `frontend/src/components/common/VerifyInvite.tsx` (shown on `OverviewPage.tsx`) · **Earlier work:** #197 (closed)

**How it was checked:** the app ran locally from `main` with a test account and mocked verification states, in Bangla and English, on desktop (1366 × 850) and phone (390 × 844).

## What the Owner Wants (25 Dec 2026)

1. After sign-in, a clear banner says the member must complete verification to join the Abhijatri community.
2. A "Complete Verification" button opens the verification form.
3. A close (×) button dismisses it without forcing anything.
4. If the member is still not verified, the banner shows again whenever they come back to the dashboard, even after closing it.
5. Once verified, it never shows again.

Lightweight, matching the dashboard style, and responsive on phone and desktop.

## What Is Live Today

#197 added a banner to Overview. It already covers points 1, 2, 3 and 5, and its look fits the dashboard:

| | Bangla | English |
|---|---|---|
| Desktop | ![](screenshots/VR-01-desktop-invite-bn.png) | ![](screenshots/VR-01-desktop-invite-en.png) |
| Phone | ![](screenshots/VR-02-mobile-invite-bn.png) | ![](screenshots/VR-02-mobile-invite-en.png) |

## Gaps

| # | Gap | Evidence |
|---|---|---|
| VR-1 | **Closing hides it for 7 days, and after the third close it never comes back** (`SNOOZE_DAYS = 7`, `MAX_DISMISSALS = 3`, saved in localStorage). This was the 23 Dec 2026 decision; the owner's new rule (point 4) replaces it. | ![](screenshots/VR-06-desktop-after-close-reload-en.png) closed, then reloaded: gone |
| VR-2 | **Rejected with a cooldown: nothing at all.** The member is not told the application was turned down, why, or when they can apply again. The reason and appeal path are only inside `/verify`. | ![](screenshots/VR-04-desktop-rejected-cooldown-en.png) |
| VR-3 | **Rejected without a cooldown: the generic "Become a Verified Member" invite**, as if they had never applied. | ![](screenshots/VR-05-desktop-rejected-no-cooldown-en.png) |
| VR-4 | Revoked, lapsed or banned members get nothing; renewal due gets nothing. | `inviteCard()` returns `null` |
| VR-5 | The wording talks about tours, Community posting and ratings but never says "you need this to join the Abhijatri community", which is the owner's main message. Button says "Get verified", not "Complete Verification". | screenshots above |
| VR-6 | It only appears on Overview. Sign-in returns people to the page they came from (`returnTarget`), so someone who signs in from Tours or Community may never see it. | `SignInPage.tsx` |
| VR-7 | Under review and "needs your answer" cards work well and can't be closed. Keep them. | ![](screenshots/VR-03-desktop-under-review-en.png) |

## Fix Plan

**Rule:** "return to the dashboard" = every time Overview opens (new visit, reload, or coming back from another page). Closing hides it only until the member leaves Overview. No localStorage, no counter. If the owner prefers "once per browser session", swap the in-memory flag for `sessionStorage`; nothing else changes.

1. `VerifyInvite.tsx`: drop `SNOOZE_DAYS`, `MAX_DISMISSALS`, `readInvite`, `dismissInvite`, `inviteSnoozed` and the storage key; keep a `useState` `closed` flag. Clear the old `abhijatri_verify_invite:*` keys once.
2. `inviteCard()` gets new kinds, each with its own text:
   - `invite` (never applied, or withdrawn/expired draft): "Verify your profile to join the Abhijatri community", button "Complete Verification", closable.
   - `rejected` (latest case rejected): "Your application was not approved", reason in one line, "You can apply again on {date}" or "Apply again", plus "Appeal" when an appeal window is open. Closable; returns like the invite.
   - `renewal` (renewal due or lapsed): "Renew your verification", closable.
   - `continue`, `review`, `answer`: unchanged, not closable.
   - Verified, revoked, banned: none (revoked and banned are explained in their own notices).
3. Text in Bangla and English, for example: "অভিযাত্রী কমিউনিটিতে যোগ দিতে প্রোফাইল যাচাই করুন" / "Verify your profile to join the Abhijatri community", button "যাচাই সম্পন্ন করুন" / "Complete Verification".
4. Post-sign-in: after sign-in, if the member is not verified and returns somewhere other than Overview, show the same card once at the top of that page (one time per sign-in), or land them on Overview first. Recommended: once at the top of the landing page.
5. Backend: confirm `/api/v1/verifications/mine` returns the latest rejected case with its reason and appeal deadline. Add fields if not.
6. Keep: banner look, × top-right on phone and inline on desktop, 44 px targets, focus moves to the page on close.
7. Tests: update `VerifyInvite.test.ts` (no snooze; each state picks the right card); Playwright: close → open another page → back to Overview → banner is back; verified → no banner; rejected with cooldown shows the date. Both languages, 390 px and 1366 px.

Acceptance: points 1 to 5 above hold; rejected and renewal members are told where they stand; no banner for Verified Members.
