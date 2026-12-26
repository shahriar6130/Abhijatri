# Side Panel and Account Menu: UI/UX Review

**Date:** 25 Dec 2026 · **Code checked:** `main` at `0eda205` · **Files:** `frontend/src/components/layout/Sidebar.tsx`, `frontend/src/components/layout/UserMenu.tsx`

**How it was checked:** the app ran locally from `main` with a test account ("Test Member", no real data), in Bangla and English, at desktop size (1366 × 850) and phone size (390 × 844). The owner's two screenshots (Bangla, desktop) show the same thing on the live site.

## Screenshots

| | Bangla | English |
|---|---|---|
| Desktop side panel | ![](screenshots/SP-01-desktop-sidebar-bn.png) | ![](screenshots/SP-01-desktop-sidebar-en.png) |
| Desktop account menu | ![](screenshots/SP-02-desktop-account-menu-bn.png) | ![](screenshots/SP-02-desktop-account-menu-en.png) |
| Phone drawer (not verified) | ![](screenshots/SP-03-mobile-drawer-bn.png) | ![](screenshots/SP-03-mobile-drawer-en.png) |
| Phone account menu | ![](screenshots/SP-04-mobile-account-menu-bn.png) | ![](screenshots/SP-04-mobile-account-menu-en.png) |

## Findings

| # | Finding | Where | Severity |
|---|---|---|---|
| SP-1 | "Sign out on all devices" looks as strong as "Sign out": both use the button's `font-semibold`, black text, full width, stacked right under each other. The ghost style only removes the border, so in Bangla especially (সব ডিভাইস থেকে সাইন আউট) it reads bolder than the outlined button above it. It is the heavier action and should look lighter. | `Sidebar.tsx` session buttons | Medium |
| SP-2 | "Sign out on all devices" runs at once with no confirmation (the guard only asks when there are unsent drafts). One mis-tap ends every session on every device. | `useGuardedSignOut.tsx` | Medium |
| SP-3 | Large empty gap between the menu and the sign-out area. The panel uses `justify-between`, so the gap is about 150 px at 1366 × 850 and grows on taller screens. Nothing marks where the account area starts, so the buttons look detached. | `Sidebar.tsx` `<aside>` | Low |
| SP-4 | Menu items have no icons. Only Tours and Community show a lock (and only for members who are not verified), which makes those two rows look different for the wrong reason. Note: icons were removed on purpose after the owner's UI check of 30 Nov 2026 (code comment "Text-only menu"), so bringing them back reverses that decision. | `Sidebar.tsx` `navItems` | Low (owner decision) |
| SP-5 | In the account menu, "Delete my account" (অ্যাকাউন্ট মুছুন) looks exactly like "My reviews" or "Appeals": same colour, same weight, no divider. A destructive item should be set apart. | `UserMenu.tsx` `links` | Medium |
| SP-6 | "Verification status" / "Become a Verified Member" lives only in the account menu. The side panel gives a member who is not verified just a small lock whose explanation is a `title` tooltip, which never shows on a phone or tablet. This is the root of the "people don't know they must verify" problem (see the verification reminder review). | `UserMenu.tsx`, `Sidebar.tsx` | Medium |
| SP-7 | Under the name the menu says "Member" with a 14 px tick; "Verified Member" is only in screen-reader text. Sighted members can't read their status, and a member who is not verified sees no hint at all. | `UserMenu.tsx` role line | Low |
| SP-8 | "Sign out" is not in the account menu, where most people look for it first. On desktop it is only at the bottom of the side panel. | `UserMenu.tsx` | Low |

Things that work well and should stay: one active style, 44 px rows, the Reviews group's open/close, drawer focus handling and Escape, language and theme in the phone drawer, the legal links.

## Fix Plan

1. **Account area at the bottom of the side panel (SP-1, SP-3, SP-6, SP-7).** Add a top border (`border-t`) and a compact account card: initials or user icon, name, and a status chip that reads "Verified Member" (green), "Not verified" with a "Get verified" link, "Under review", or "Needs your answer". The chip links to `/verify`. Keep "Sign out" as the outlined button under it.
2. **"Sign out on all devices" (SP-1, SP-2).** Make it a small secondary link (`text-xs font-normal text-muted-foreground`, underline on hover), or move it to a Security section of the account pages. Either way, ask first: a small dialog "Sign out on every device? You will need to sign in again everywhere." with Cancel and a destructive "Sign out everywhere".
3. **Account menu (SP-5, SP-7, SP-8).** Order: status row, My reviews, My reports, Appeals, Notifications and email, divider, Sign out, divider, "Delete my account" in `text-destructive`. Role line shows "Verified Member" in words when verified.
4. **Icons (SP-4), owner decision.** Recommended: 18 px lucide icons in the muted colour for every top-level item (Overview `LayoutDashboard`, Destinations `MapPinned`, Cost Planner `Calculator`, Offline Packs `Download`, Saved Trips `Bookmark`, Tours `Users`, Ledgers `ReceiptText`, Community `MessagesSquare`, Reviews `Star`), so the lock is no longer the only icon. If the owner keeps text-only, move the lock into the status chip from step 1 and drop it from the rows.
5. **Tests.** Unit test for the chip per verification state; Playwright check of the side panel and account menu in Bangla and English at 390 px and 1366 px; axe check stays clean.

Acceptance: both sign-out actions are visually distinct and the all-devices one asks first; the gap reads as an intentional account area; Delete is set apart in red; verification status is visible in the side panel without opening any menu, on phone and desktop, in both languages.
