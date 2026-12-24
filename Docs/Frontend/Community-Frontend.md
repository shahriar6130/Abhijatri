# Community Frontend Specification

**Feature:** Community (Execution step 11, XFR-02). **Source of truth:** `Features/Community.md` (**CM**). **Backend
contract:** `Docs/Backend/Community-Backend.md` (**CB**); every endpoint, field and error code used here is defined
there, and section 5 of this document maps each one. **Status:** built on 20 December 2026; section 0 lists the differences. Written 20 December 2026
against `main` at commit `ab45ff4`.

This covers the **member app** (`frontend/`). Staff screens for the platform queue, open-community creation and
promotions belong to the separate staff dashboard (`staff/`, its own build; CI checks the public build never contains
`/api/v1/admin`), and are listed in section 1.6 only as a hand-off.

Labels: **Existing** (in the code, file named), **CM** (required by Community.md), **Proposed** (needed to implement CM,
reason given), **Decision** (needs the owner; CB section 13 numbers them CD-5 to D-16). Decisions the owner has taken are recorded in
`Docs/Decisions.md` "2026-12-20 (Community: owner decisions)" as **CD-1 to CD-5** and referenced where they apply.

---

## 0. What the built backend changes for these screens (20 December 2026)

The backend exists. CB section 0 lists every difference from the design; these are the ones a screen has to know:

- **Queue items** carry `decisions` (show exactly these buttons) and `flags` (for example `PHONE_NUMBER`); the queue answer
  carries `reason_codes` with Bangla and English labels, so no list is needed in the app.
- On a published item with an open report, `RESTORE` means "keep it and dismiss the report"; on a hidden one `HIDE` means
  "confirm". Word the buttons that way. After an owner keeps content with a serious report, staff still look at it: say so.
- Photos of a **pending** post can be opened by its author, the community's moderators and staff.
- Invite only from places where both people are in the same community; every refusal is the same `INVITATION_NOT_ALLOWED`.
- `share_token` is shown once. After a lost answer, offer to make a new link.
- The author may appeal `REJECT`, `HIDE` and `DELETE`, and can still open their own deleted post.
- A repeated create with the same `client_id` is `200`, not `201`.
- "Deleted member" comes with `user_id: null`: no block, invite or report-person action.
- Private slugs are lower case. `new`, `invitations`, `join`, `blocked` and `posts` can never be a slug, so the routes of 3.1
  are safe.
- A new settings screen can offer **Delete my account** (`Docs/api/API.md` 5.27).

**Built (20 December 2026)**, with these differences from the sections below:

- **Leaving unsent text:** the app uses `BrowserRouter`, which has no navigation blocker, so `useBlocker` (3.5) is not used.
  Closing or reloading the tab asks through the browser (`beforeunload`). Any in-app link (the composer's back link, the
  sidebar, the navbar, a link in the page) asks first: `useLeaveGuard` holds a plain left click on a link to another page
  of the app and the form asks "Discard this post?"; "Discard" then goes where the link pointed. A new-tab click, a
  download or another site is left to the browser. The browser's own Back button is not caught (added 20 December 2026).
- **Edit route:** editing a pending post is `/communities/posts/:postId/edit` (not listed in 3.1; `posts` is reserved).
- **Post page:** links back through the new `post.community` field.
- **Invite:** offered on every living member's post or reply; the dialog lists the private communities the viewer owns or
  moderates, or says there is none.
- **Scroll restoration (7.6, added 20 December 2026):** `useCursorList` with `keepFor` saves the loaded pages and the
  scroll spot in the in-memory cache when the feed is left, under `savedListKey(key)` (`feed:<slug>:<kind>#saved`), so
  every `cacheDrop('feed:')` or `cacheDrop('feed:<slug>')` clears it too. Posting, replying, accepting an answer,
  withdrawing, reporting and blocking now drop `feed:` as well, so a changed feed is never shown from memory. Coming back
  with the browser's Back within 5 minutes shows the saved pages without a request and puts the first post that was on
  screen back at the same height (the page can lay out a little differently on the way back, so a raw `scrollY` is only
  the fallback). Any other way in loads afresh from the top. Nothing is written to the device.
- **New posts on return (6.4, 7.6, added 20 December 2026):** after more than 2 minutes hidden, the first page is fetched
  quietly. Posts already on screen take the new details in place (reply count, accepted answer) without moving; newer posts
  wait behind a sticky "{n} new posts" button under the navbar (`newAtTop` in `logic.ts`). Tapping it puts them at the top,
  scrolls there, moves focus to the list and announces it. If the fresh page does not reach the posts on screen (more than
  a page arrived), the button says "20+ new posts" and loads the list again. A failed check is silent; Refresh still works.
- **Not built:** the 150 ms chunk prefetch
  (7.2), an automatic "Show more" on good connections (7.2), and the Playwright journeys of 12.2 (the journeys were walked
  by hand in Chrome instead, see `Docs/Frontend/Frontend-Implemented.md`).

## 1. Feature overview

### 1.1 Objectives

1. Let signed-in members read what is happening at a destination **now**, with dated field reports that never look
   current when they are stale (CM 1.1).
2. Let Verified Members post, reply, and run small private groups, with moderation that keeps the space safe.
3. Stay fast on slow 3G and cheap on data: text first, images only on request in low-data mode (CM 1.1 rule 4).
4. Never store community content offline or in shared caches, and forget it on sign-out (CM 7).

### 1.2 User journeys

| #   | Journey                                                                                                                                              | Actor           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| J1  | A guest opens `/communities`, sees a sign-in prompt, signs in, returns to the same page.                                                            | Guest           |
| J2  | A member browses open communities, opens "Bandarban", reads the feed, filters field reports, sees a stale label on an old road report.             | Member          |
| J3  | A member tries to post, is told posting needs Verified Member status, follows the link to `/verify`.                                                | Member          |
| J4  | A Verified Member joins an open community and posts a field report; it is held for review (first posts), then published.                           | Verified Member |
| J5  | A member asks a question; others reply; the author marks one reply as the accepted answer.                                                          | Verified Member |
| J6  | A Verified Member creates a private community, copies the share link, invites a member from a post's author menu.                                   | Owner           |
| J7  | An invitee accepts an invitation from `/communities/invitations`.                                                                                    | Verified Member |
| J8  | Someone opens a share link, writes a short message, requests to join; the owner approves; the requester sees the community in "My communities".    | Verified Member |
| J9  | A member reports a reply for private information; it disappears for everyone; a moderator restores or deletes it from the moderation screen.       | Member, moderator |
| J10 | A member blocks another member; their posts and replies vanish from each other's feeds; the block can be undone from "Blocked people".             | Verified Member |
| J11 | A moderator mutes a member for 3 days; the muted member can still read but sees "You can't post here right now".                                    | Moderator       |
| J12 | An owner appoints moderators, transfers ownership, rotates the share link, archives the community.                                                  | Owner           |
| J13 | An author edits a post while it is pending, or withdraws a published post.                                                                          | Verified Member |
| J14 | On a slow connection, the feed shows skeletons, loads text first, and photos only when tapped.                                                       | Any member      |

### 1.3 Functional requirements (traceable)

IDs `CF-xx` map to CB's `CB-xx` where they meet the same requirement.

| ID    | Requirement                                                                                                    | CB           |
| ----- | -------------------------------------------------------------------------------------------------------------- | ------------ |
| CF-01 | Community list with "All", "My communities" tabs and kind filter; open communities plus my private ones.       | CB-01        |
| CF-02 | Community page: header, join/leave, chronological feed, kind filter, "Show more".                              | CB-01, 03, 06 |
| CF-03 | Composer for question, tip and field report (subject + date), language choice, validation as the server.       | CB-07        |
| CF-04 | Post page with replies, reply form, accepted answer, edit pending, withdraw.                                    | CB-07, 08    |
| CF-05 | Field report age and stale label from the server's `freshness`.                                                | CB-16        |
| CF-06 | "Reviewed this place" marker from `author.reviewed_this_place`.                                                | CB-17        |
| CF-07 | Create private community; share link; invite; invitations inbox; join request via link; my join requests.     | CB-02, 04, 05 |
| CF-08 | Report dialog for posts and replies; block and unblock; blocked people list.                                   | CB-09, 10    |
| CF-09 | Moderation screen: queue, decisions, join requests, members (mute, unmute, remove).                            | CB-11        |
| CF-10 | Management screen (owner): moderators, transfer, share link, invitations, archive.                             | CB-12        |
| CF-11 | Images: up to 3 per post, uploaded through intents; shown on request.                                          | CB-15        |
| CF-12 | My posts in a community, with pending and rejected status and the rejection reason.                            | CB-07        |
| CF-13 | Every screen in Bangla and English with Bangla as default (`useLanguage().t`).                                 | —            |
| CF-14 | No community data in IndexedDB, Cache Storage or `localStorage`; in-memory cache cleared on sign-out.          | CB-20        |

### 1.4 Expected UI behaviour (principles)

- Chronological, no ranking, no like buttons, no follower counts, no profile pages (CM 1).
- A private community the member cannot read looks exactly like a missing page ("This community was not found"),
  because the API answers `404` (CM 2).
- Permission-aware controls come from the server's `permissions` and `actions` arrays, never from client guesses; the
  server is still the authority (CM 9 AC 1).
- Stale field reports are always labelled "may be out of date" and never styled as current (CM 1.1).

### 1.5 Roles in the UI

| Role (from the API)                                  | What the member app shows                                                                       |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Guest (`session.kind === 'guest'`)                   | Sign-in prompt on every community route.                                                        |
| Member (`session.kind === 'member'`, `verifiedMember === false`) | Read open communities; report; banner "Posting needs Verified Member status" with link to `/verify`. |
| Verified Member (`verifiedMember === true`)          | Join, post, reply, create private, block.                                                       |
| Muted (`my_membership.status === 'MUTED'`)           | Read; composer replaced by "You can't post here until {date}".                                  |
| Community moderator / owner (`permissions` includes `community.moderate` / `community.manage`) | "Moderation" and "Manage" entries on the community page.            |
| Staff (`session.role`)                               | Nothing extra in the member app. Staff moderate in the staff dashboard (CB 3.3: staff authority is used only on `/admin` routes). |

### 1.6 Frontend responsibilities and hand-off

| Member app (this document)                                                       | Not the member app                                                         |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| All `/api/v1/communities*`, `/community-*` routes                                 | `/api/v1/admin/community/*` (staff dashboard `staff/src/screens/`)         |
| Presentation of server decisions (status, freshness, permissions)                | Deciding permissions, staleness, trusted publishing (server)              |
| Client-side validation that mirrors server limits for fast feedback              | Final validation (server)                                                  |

---

## 2. Existing frontend architecture analysis

### 2.1 Framework and rendering (Existing)

| Item          | What exists                                                                                                                           | File                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Framework     | React 18 SPA, TypeScript, Vite 8, client-side rendering only (no SSR)                                                                  | `frontend/package.json`, `vite.config.ts`               |
| Routing       | `react-router-dom` 7 `BrowserRouter`; pages lazy-loaded through a `page()` helper; app shell `AppLayout` with `RouteErrorBoundary`    | `src/App.tsx`, `src/components/layout/AppLayout.tsx`    |
| Styling       | Tailwind CSS 4 with shadcn/ui components and CSS variables (white and near-black with one green accent; red and amber for alerts only) | `src/global.css`, `src/components/ui/*`, `Docs/Frontend/Design.md` |
| Icons         | `lucide-react` (no emoji icons, Design.md 1)                                                                                            |                                                         |
| PWA           | `vite-plugin-pwa` with a custom service worker; only specific public destination GETs are cached; `no-store`/`private` responses never | `src/sw.ts`, `src/offline/cacheNames.ts`                |
| Tests         | Vitest in the default Node environment; logic tests in `*.test.ts`, no DOM testing library                                            | `package.json` `test` script                            |

### 2.2 Code organisation (Existing)

| Folder                    | Pattern                                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `src/api/*.ts`            | Typed clients per area (`tours.ts`, `ledgers.ts`, `reviews.ts`); response interfaces declared next to calls |
| `src/features/ledgers/`   | Newest feature: pages, views, a `useLedger` hook, `text.ts` for bilingual strings and error texts           |
| `src/pages/`              | Older pages (`ToursPage.tsx` exports many pages)                                                            |
| `src/components/common/`  | `StatusViews` (`LoadingState`, `ErrorState`, `EmptyState`, `SlowNetworkHint`, `failureKind`, `describeError`), `SignInLink`, `FeatureUnavailable`, `RouteErrorBoundary` |
| `src/components/ui/`      | shadcn primitives: `button`, `card`, `dialog`, `input`, `label`, `select`, `textarea`, `badge`, `separator`, `sonner` |
| `src/components/auth/AccountUi.tsx` | `Field`, `Notice` (info/error/success), `inputClass`, `primaryButtonClass`                         |
| `src/hooks/`              | `useApiResource` (abortable load + reload), `useIdempotencyKeys`, `useOnlineStatus`, `useSlowFlag`, `useImagePolicy`, `useMedia` |
| `src/context/`            | `LanguageContext` (`t(bn, en)`, `language`), `SessionContext` (`session`, `status`, `isVerifiedMember`, `signOut`), `ThemeContext` |
| `src/utils/format.ts`     | `pick(language, bn, en)`, `formatNumber`, `formatCalendarDate`, `formatTimestamp`, `DISPLAY_TIME_ZONE` (Asia/Dhaka) |

### 2.3 API integration (Existing)

- `apiRequest` (`src/api/client.ts`): base URL, `Accept-Language` from `<html lang>`, 20 s read deadline, abort
  signal, `ApiError { status, code, fieldErrors, retryAfterSeconds, details }`, `NETWORK_ERROR` and `TIMEOUT` codes,
  401 `AUTH_REQUIRED` dispatches `abhijatri:auth-required` (SessionContext switches to guest with a notice).
- `call` (`src/api/auth.ts`): credentials included, adds `X-CSRF-Token` for `session: true`, refreshes the token and
  retries once on `CSRF_INVALID`, passes `Idempotency-Key`.
- Idempotency: `createIdempotencyKeys().keyFor(request)` keeps one key per unchanged request (`src/api/idempotency.ts`,
  hook `useIdempotencyKeys`).

### 2.4 State management (Existing)

No global store and no data-fetching library. Server state lives in components or feature hooks (`useApiResource`,
`useLedger`); cross-cutting state is React context (language, session, theme). This document keeps that: **no new
state library** (Redux, Zustand, TanStack Query) is added.

### 2.5 Loading, error and feedback patterns (Existing)

- `LoadingState` with `SlowNetworkHint` after 8 s (`useSlowFlag`).
- `ErrorState` with retry, `failureKind` mapping `NETWORK_ERROR`/`TIMEOUT`/401/403.
- `EmptyState` (`variant="no-results"` for filtered lists).
- Inline `Notice` for success and errors. `sonner` is a dependency and `components/ui/sonner.tsx` exists, but no
  `<Toaster />` is mounted anywhere today, so the app has no toasts. This spec uses inline `Notice` and an
  `aria-live` region (section 10.4) and does not depend on toasts.
- Review feed uses a "Show more" button with `next_cursor` (`components/reviews/ReviewFeedSection.tsx`).

### 2.6 Fitting the Community in

| Need                         | Reuse                                                                                                    | New                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| HTTP, CSRF, errors           | `call`, `apiRequest`, `ApiError`                                                                         | `src/api/community.ts`                                      |
| Loading/empty/error          | `StatusViews`                                                                                            | —                                                           |
| Dialogs                      | `components/ui/dialog.tsx` (Radix)                                                                       | —                                                           |
| Forms                        | `Field`, `inputClass`, `textarea`, `select`                                                              | composer form logic in a pure `composer.ts`                 |
| Session gate                 | `useSession`, `SignInLink`                                                                               | `CommunityGate` (like `MemberOnly` in `LedgerPages.tsx`)    |
| Image policy                 | `useImagePolicy`, `useOnlineStatus`                                                                      | `PostImages`                                                |
| Cursor lists                 | pattern of `ReviewFeedSection`                                                                           | `useCursorList` hook                                        |
| Bilingual text               | `t(bn, en)`, `pick`                                                                                      | `features/community/text.ts` (labels and error texts)       |
| Navigation                   | `Sidebar.tsx` `navItems`                                                                                  | one entry "Community" for members                           |

---

## 3. UI/UX specification

Common to every screen: rendered inside `AppLayout`; Bangla default; 44 px minimum targets (Design.md); mobile-first
single column, desktop max width `max-w-3xl` for reading columns; guest -> `CommunityGate` sign-in panel with
`SignInLink` (returns to the same route through `utils/returnTo.ts`); `404` -> "not found" panel with a link to
`/communities`; `NETWORK_ERROR`/`TIMEOUT` -> `ErrorState` with retry.

### 3.1 Routes (Proposed)

| Path                                   | Screen                     | Lazy chunk                |
| -------------------------------------- | -------------------------- | ------------------------- |
| `/communities`                         | Community list             | `CommunityPages`          |
| `/communities/new`                     | Create private community   | `CommunityPages`          |
| `/communities/invitations`             | My invitations and join requests | `CommunityPages`    |
| `/communities/join`                    | Share-link preview and join request (token in the URL fragment) | `CommunityPages` |
| `/communities/blocked`                 | Blocked people             | `CommunityPages`          |
| `/communities/posts/:postId`           | Post page                  | `CommunityPost`           |
| `/communities/:slug`                   | Community page (feed)      | `CommunityPages`          |
| `/communities/:slug/new`               | Composer                   | `CommunityComposer`       |
| `/communities/:slug/my-posts`          | My posts here              | `CommunityPages`          |
| `/communities/:slug/members`           | Members                    | `CommunityManage`         |
| `/communities/:slug/moderation`        | Moderation                 | `CommunityModeration`     |
| `/communities/:slug/manage`            | Manage (owner)             | `CommunityManage`         |

`/communities/posts/...`, `/communities/new`, `/communities/invitations`, `/communities/join` and
`/communities/blocked` are declared **before** `/communities/:slug` (React Router ranks static segments first anyway;
the order documents it). Slugs `new`, `invitations`, `join`, `blocked`, `posts` must be reserved by the backend slug
check for open communities (private slugs start with `p-`, CB 4.2.1). This is recorded in section 13.

The notification routes proposed in CB 7.9 (`/communities/invitations`, `/communities/posts/{post_id}`,
`/communities/{slug}`, `/communities`) are these paths.

### 3.2 Community list `/communities` (CF-01)

| Aspect       | Specification |
| ------------ | ------------- |
| Purpose      | Find a community; see mine. |
| Layout       | Page title "Community"; tabs **All** and **My communities** (`mine=true`); kind chips (All, Destinations, Topics, Private) on "All"; optional search box (only if `q` is kept, D-12); list of `CommunityCard`; "Show more". Header actions: "Invitations" (badge with pending count), "Create private community" (Verified only). |
| Card         | Name (`pick(language, name_bn, name_en)`), kind badge, destination name if any, one-line description, member count (`formatNumber`), membership chip ("Member", "Moderator", "Owner", "Muted", or none), "Archived" badge in My communities. Whole card is a link. |
| Interactions | Tab/chip changes reset the list and the cursor; search is debounced 300 ms and needs 2+ characters. |
| Navigation   | Tab, kind and `q` are in the URL query (`?tab=mine&kind=TOPIC`) so back/forward and sharing restore them. |
| Responsive   | One column under `md`; two columns of cards from `lg`. |
| Loading      | 6 skeleton cards with fixed height (no layout shift). |
| Empty        | All: "No communities yet." My: "You haven't joined a community." with links "Browse communities" and, for Verified Members, "Create private community". Filter with no match: `EmptyState variant="no-results"` and "Clear filters". |
| Error        | `ErrorState` with retry; existing cards stay if "Show more" fails, with an inline retry under the list. |
| Permissions  | Create button only if `session.verifiedMember`; non-verified members see an info `Notice` once with a link to `/verify`. |

### 3.3 Community page `/communities/:slug` (CF-02, CF-05, CF-06)

| Aspect       | Specification |
| ------------ | ------------- |
| Purpose      | Read the feed and act in one community. |
| Layout       | `CommunityHeader` (name, description, kind badge, destination link to `/destinations/:id`, member count, membership chip, action buttons), `FeedFilter` (All, Questions, Tips, Field reports), "New post" button, `PostList`, "Show more". Private communities show a small lock icon and "Private: only members can see this". Archived: banner "This community is archived. You can read but not post." |
| Header actions | From `permissions`: `community.join` -> "Join"; `community.leave` -> "Leave" (in an overflow menu, with confirmation); `community.post` -> "New post"; `community.moderate` -> "Moderation" (badge `pending_counts.queue + pending_counts.join_requests`); `community.manage` -> "Manage". Always: "My posts here" when a member. |
| Non-verified | Instead of "New post": `Notice` "Posting needs Verified Member status" + link `/verify`. |
| Not joined (open) | Verified: "Join to post" replaces "New post". |
| Muted        | `Notice` "You can't post here until {formatTimestamp(muted_until)}". |
| Post card    | See 3.4. |
| Interactions | Filter is a URL query (`?kind=FIELD_REPORT`) and resets the cursor. "Join" updates the header in place from the response; no full reload. Pull-to-refresh is not built (no gesture library); a "Refresh" icon button reloads the first page. |
| Loading      | Header skeleton + 4 post skeletons. Header and feed load in parallel (two requests); header first paint does not wait for the feed. |
| Empty        | "No posts yet. Ask the first question." (with "New post" if allowed). Filter empty: "No field reports yet." |
| Errors       | `404` -> not-found panel (also for private communities the member cannot see). Feed failure keeps the header and shows `ErrorState` in the feed area. |
| Success      | After joining: inline `Notice` "You joined {name}". |

### 3.4 Post card (in feed) and post page `/communities/posts/:postId` (CF-04)

**Post card**

| Element            | Rule |
| ------------------ | ---- |
| Kind label         | Question / Tip / Field report (+ subject: Road, Weather, Crowd, Price, Closure, Safety) |
| Field report line  | "Seen on {formatCalendarDate(observed_on)} · {age}" where age is "today", "1 day ago", "{n} days ago" from `freshness.age_days`. If `freshness.stale`: amber badge "May be out of date" with text, not colour alone, and the card's date line uses muted text. A stale report is never shown with a "current" style. |
| Title              | Plain text, `font-title`, max 2 lines in the feed (CSS line clamp), full on the post page. |
| Body               | Plain text, first 280 characters in the feed with "Read more" linking to the post page; full text with preserved line breaks (`whitespace-pre-line`) on the post page. |
| Author             | Display name, Verified badge if `verified_member`, "Reviewed this place" badge if `reviewed_this_place` (tooltip "Has a published review of this destination"), "You" if `is_you`. No link to a profile (CM 1). |
| Meta               | `formatTimestamp(published_at)`, reply count, "Answered" chip when `accepted_reply_id` is set. |
| Images             | `PostImages` (section 7.3). |
| Overflow menu      | From `actions`: Edit (`edit`, author while pending), Withdraw (`withdraw`), Report (`report`), Block author (`block_author`), Invite to my community (CD-2; shown when the viewer owns or moderates a private community and the author is not `is_you`; CD-2). |

**Post page** adds: full body, all images, `ReplyList` (oldest first) with "Show more replies", accepted reply pinned
at the top under the post with an "Accepted answer" label (and still in its place in the list with the same label),
`ReplyForm` at the bottom (Verified members with `community.post`; others see the same notices as 3.3), "Accept as
answer" button on each reply when the viewer is the question's author (`actions` contains `accept_answer`), "Unaccept"
on the accepted one. Author's own pending/rejected post shows a status banner: Pending ("Waiting for a moderator. You
can still edit it."), Rejected ("Not published: {reason label}. You can appeal until {date}." with link to
`/account/appeals` once CD-3 is built), Hidden ("Hidden while moderators review a report"), Withdrawn.

| Aspect      | Specification |
| ----------- | ------------- |
| Loading     | Post skeleton; replies load after the post (they need the post to exist). |
| Errors      | `404` -> "This post was not found or is no longer available" (covers deleted, hidden, blocked, private). |
| Empty       | "No replies yet." |
| Responsive  | Reply form sticks to the bottom on mobile only when focused (no permanent fixed bar that hides content). |

### 3.5 Composer `/communities/:slug/new` and edit (CF-03)

| Aspect       | Specification |
| ------------ | ------------- |
| Fields       | Kind (segmented: Question, Tip, Field report); for field report: Subject (select of 6), "Date you saw it" (`<input type="date">` with `max` = today in Dhaka and `min` = today − 30 from `currentDisplayDate()`; choosing Field report fills in today when no date is set, and Today and Yesterday chips set the date, #217); Title; Body; Language (Bangla, English, Mixed; default from interface language); Photos (up to 3). Adding photos sends `with_images: true`, so the post is always checked before it shows (CD-1); the result banner says so. |
| Counters     | Live code-point counters "{n}/120" and "{n}/4000" using `[...text.normalize('NFC')].length` (matches the server's count). |
| Validation   | On blur and on submit, same rules as CB 5.3.9; server `field_errors` are mapped onto fields by `field` name; `FIELD_REPORT_DATE_INVALID` goes to the date field. |
| Submit       | One button; disabled while sending; keeps the same `Idempotency-Key` and `client_id` across retries of the same content (section 10.6). |
| Result       | `status === 'PUBLISHED'` -> navigate to the post page with `Notice` "Posted". `PENDING` -> post page with banner "Your post is waiting for a moderator (first posts and safety or closure reports are checked first)". |
| Leaving      | If fields are dirty, the router blocker asks "Discard this post?" (React Router `useBlocker`). |
| Draft        | **No offline draft storage** (CM 7 forbids storing community content offline); text survives in-app navigation only while the composer stays mounted. The discard prompt prevents accidental loss. |
| Edit mode    | Same form, prefilled, kind locked, sends `PATCH /community-posts/{id}/pending` with `expected_version`. |
| Permissions  | Route renders the not-allowed notices from 3.3 when `community.post` is absent. |

### 3.6 Create private community `/communities/new` (CF-07)

Fields: Bangla name, English name (at least one), Bangla description, English description, optional destination
(select from the existing destination catalogue `useDestinationCatalog`). Counters for 80/300. Errors:
`PRIVATE_COMMUNITY_LIMIT` -> form-level `Notice` "You already own 3 private communities. Archive one to create
another." (number from the message, never hard-coded), `RATE_LIMITED` -> "You can create one private community a day.
Try again {retry time}." Success -> `/communities/:slug/manage` with `Notice` "Community created. Create a share link
or invite members."

### 3.7 Invitations and join requests `/communities/invitations` (CF-07)

Two sections. **Invitations** (`GET /community-invitations`): card with community name and description only, "Invited
by {name}", expiry "Expires {date}", buttons Accept / Decline. Accept -> `/communities/:slug`. `INVITATION_NOT_PENDING`
-> card turns into "This invitation is no longer open" and is removed on next load. `COMMUNITY_FULL` -> inline error on
the card. **My join requests** (`GET /community-join-requests/mine`): status chips; "Withdraw" on pending ones;
approved ones link to the community. Empty: "No invitations right now."

### 3.8 Share-link join `/communities/join#<slug>.<token>` (CF-07)

The owner's copied link is `https://<app>/communities/join#<slug>.<token>`. The token is in the **fragment**, so it is
never sent to any server in a request line or logged (the ledger invitation pattern, `LedgerPages.tsx`). The page:

1. Parses `location.hash`, then removes it with `history.replaceState` so the token does not stay in history.
2. Keeps slug and token in component state only.
3. Shows "Request to join a private community" (no name: CM gives no preview, D-11), an optional message box (500),
   and "Send request".
4. `404` -> "This link is not valid or has been replaced. Ask the person who shared it for a new link."
   `ALREADY_MEMBER` -> link to the community. Success -> "Request sent. You'll see the community once a moderator
   approves it." with link to `/communities/invitations`.
5. Guests: sign-in panel; after sign-in the user returns here. Because the fragment is removed in step 1, the page
   stores `slug.token` in `sessionStorage` under one key **only** across the sign-in redirect and deletes it on read
   (Proposed; it is a credential for one request, not community content).

Non-verified members see the Verified Member notice instead of the form.

### 3.9 Blocked people `/communities/blocked` (CF-08)

List from `GET /community-blocks`: display name, "Blocked on {date}", "Unblock" (confirmation). Empty: "You haven't
blocked anyone." Linked from the user menu and from the block confirmation.

### 3.10 My posts `/communities/:slug/my-posts` (CF-12)

List of own posts with status chips (Pending, Published, Hidden, Rejected, Withdrawn) and for rejected ones the reason
label and appeal deadline. Pending ones show "Edit". Empty: "You haven't posted here yet."

### 3.11 Moderation `/communities/:slug/moderation` (CF-09)

Visible only with `community.moderate`; others get the not-found panel (the server would answer 403/404 anyway).

| Tab            | Content |
| -------------- | ------- |
| Queue          | `QueueItem` list filtered by reason (Waiting for review, Reported, Hidden by report). Each item shows the full post or reply (including hidden text), report reasons and details (no reporter names, CB 5.4.1), and decision buttons valid for its state (table CB 7.5): Publish, Reject (pending); Hide, Delete (published); Restore, Delete (hidden). Each opens `DecisionDialog` with a reason select from the response's `reason_codes` and an optional note (500). A decision that takes something away (Reject, Hide, Delete, Mute, Remove member, Reject join request; `PUNITIVE_DECISIONS`) starts on "Choose a reason", and its confirm button is red, names the action ("Reject post", `confirmLabel`) and stays disabled until a reason is chosen (#209). |
| Join requests  | Pending requests: name, message, time; Approve / Reject (reason). `COMMUNITY_FULL` inline. |
| Members        | Link to `/communities/:slug/members`. |

After a decision the item is removed from the list immediately with an "Undone? Restore" link only where a reverse
decision exists (Hide -> Restore). `EDIT_CONFLICT` -> "Someone else already decided this" and the item reloads.

### 3.12 Members `/communities/:slug/members` (CF-09)

Private: all active members can see the list (CM 7). Open: moderators only (CB 5.3.26, D-12). Rows: name, role chip,
"Muted until" for moderators. Moderator row actions: Mute (dialog: 1 day, 3 days, 7 days, 30 days, custom up to 90;
reason), Unmute, Remove (confirmation + reason). The actions are hidden on the viewer's own row and, for moderators who
are not the owner, on the owner and other moderators (CB 5.4.2). Owner extra: "Make moderator", "Transfer ownership".

### 3.13 Manage `/communities/:slug/manage` (CF-10)

Owner only (`community.manage`). Sections:

1. **Share link:** "Create link" / "Replace link". The token is shown once in a read-only field with "Copy" (Clipboard
   API, fallback select-all). Text: "Anyone with this link can ask to join. You or a moderator must approve. Replacing
   the link stops the old one." The token is not stored anywhere after the page closes.
2. **Invitations:** pending invitations (`GET /communities/{slug}/invitations`) with Revoke.
3. **Moderators:** checklist of active members (`PUT /communities/{slug}/moderators` with the full list).
4. **Transfer ownership:** select a member, confirm by typing the community name (destructive-action friction for an
   irreversible change of control), `POST /owner-transfer`.
5. **Archive:** danger zone, confirmation dialog with consequences ("Members can read but nobody can post. Pending
   invitations and requests are cancelled.").

Open communities have no owner; their management is in the staff dashboard.

### 3.14 Dialogs

| Dialog            | Content and behaviour |
| ----------------- | --------------------- |
| `ReportDialog`    | Reason radio list from `report_reasons.LABELS` text (copied into `text.ts` in the same order as `app/report_reasons.py REASONS`), details (1000), Send. `DUPLICATE_OPEN_REPORT` -> "You already reported this." Success: dialog closes, `Notice` "Thanks. Moderators will look at it." If the reason hides content automatically (privacy, harassment, safety misinformation) the item is removed from the visible list right away. |
| `BlockDialog`     | "Block {name}? You won't see each other's posts or replies, and they can't reply to your posts. They won't be told." Confirm -> `POST /community-blocks`; the author's items are removed from loaded lists immediately. |
| `LeaveDialog`     | "Leave {name}?" Private: "You'll need a new invitation to come back." |
| `WithdrawDialog`  | "Withdraw this post? It will be removed. To change a published post, withdraw it and post again." |
| `DecisionDialog`  | Reason select (required), note, confirm. |
| `MuteDialog`      | Duration, reason. |

All dialogs use `components/ui/dialog.tsx` (Radix: focus trap, Escape closes, focus returns to the trigger).

---

## 4. Component architecture

### 4.1 Directory structure (Proposed, following `src/features/ledgers/`)

```text
frontend/src/
  api/
    community.ts                 # typed client + response interfaces (section 5)
  features/community/
    CommunityPages.tsx           # list, create, invitations, join, blocked, community page, my posts (lazy exports)
    CommunityPost.tsx            # post page
    CommunityComposer.tsx        # create and edit post
    CommunityModeration.tsx      # queue, join requests
    CommunityManage.tsx          # members, manage
    CommunityGate.tsx            # guest / not-verified / not-found wrappers
    components.tsx               # CommunityCard, CommunityHeader, PostCard, ReplyItem, FreshnessBadge, AuthorLine, StatusBanner
    PostImages.tsx               # lazy images with policy
    dialogs.tsx                  # Report, Block, Leave, Withdraw, Decision, Mute dialogs
    useCursorList.ts             # paginated list hook
    useCommunity.ts              # community detail + header mutations
    cache.ts                     # in-memory per-session cache, cleared on sign-out
    composer.ts                  # pure form rules (lengths, dates, request building)  + composer.test.ts
    freshness.ts                 # age wording from server freshness                     + freshness.test.ts
    errors.ts                    # code -> bilingual message mapping                     + errors.test.ts
    text.ts                      # labels: kinds, subjects, statuses, reasons
    shareLink.ts                 # build/parse share links                               + shareLink.test.ts
    listOps.ts                   # pure list updates (remove author, replace item, merge pages) + listOps.test.ts
```

Five page files, not one per screen, to keep chunks meaningful and avoid fragmentation (the Tours and Ledgers modules do
the same). Pure logic sits in `.ts` files so it can be tested in the existing Node Vitest setup.

### 4.2 Wiring changes outside the folder

| File                                   | Change |
| -------------------------------------- | ------ |
| `src/App.tsx`                          | `page(() => import('./features/community/CommunityPages'), 'CommunityListPage')` etc. and the routes in 3.1. |
| `src/components/layout/Sidebar.tsx`    | Add `{ to: '/communities', labelBn: 'কমিউনিটি', labelEn: 'Community' }` for `session.kind === 'member'` (Ledgers pattern). Guests do not see it (they can read nothing, CM 3). |
| `src/context/SessionContext.tsx`       | On sign-out and on `AUTH_REQUIRED`, call `clearCommunityCache()` next to `clearLedgerStores()` (CM 7: sign-out clears community content from memory). |

### 4.3 Components and contracts

| Component            | Props                                                                                      | Responsibility |
| -------------------- | ------------------------------------------------------------------------------------------ | -------------- |
| `CommunityGate`      | `children`, `requireVerified?: boolean`                                                    | Guest -> sign-in panel; loading session -> `LoadingState`; optional Verified notice. |
| `CommunityCard`      | `community: CommunitySummary`                                                              | Card in lists; memoised. |
| `CommunityHeader`    | `community: CommunityDetail`, `onJoined(c)`, `onLeft()`                                    | Header and membership actions. |
| `FeedFilter`         | `value: PostKind | null`, `onChange`                                                       | Kind chips, URL-synced by parent. |
| `PostCard`           | `post: Post`, `communitySlug`, `onRemoved(id)`, `onAuthorBlocked(userId)`                  | Presentation + overflow menu; no fetching except through action callbacks. Memoised by `post.id` + `post.version`. |
| `FreshnessBadge`     | `freshness: Freshness`, `observedOn: string`                                               | Age text, stale badge. |
| `AuthorLine`         | `author: Author`                                                                           | Name and badges. |
| `ReplyItem`          | `reply: Reply`, `canAccept: boolean`, `onAccept(id|null)`, `onRemoved(id)`                 | One reply. |
| `ReplyForm`          | `postId`, `onCreated(reply)`                                                               | Text area, counter, idempotent submit. |
| `PostImages`         | `postId`, `media: PostMedia[]`, `mode: 'card' | 'page'`                                    | Policy-aware loading (7.3). |
| `StatusBanner`       | `post: Post`                                                                               | Pending/rejected/hidden/withdrawn explanation. |
| `QueueList`          | `slug`                                                                                     | Moderation queue with decisions. |
| `DecisionDialog`     | `item: QueueItem`, `decision`, `reasonCodes`, `onDone(updated)`                            | Sends decision with `expected_version`. |
| `MemberList`         | `slug`, `community: CommunityDetail`                                                       | Members with moderator actions. |

Business rules live in pure modules (`composer.ts`, `freshness.ts`, `listOps.ts`, `errors.ts`); components only render
and call them.

---

## 5. Frontend–backend integration contract

All calls go through `call` from `src/api/auth.ts` with `credentials: 'include'`; writes use `session: true` (adds
`X-CSRF-Token`) and an `Idempotency-Key` from `useIdempotencyKeys().keyFor(body)`. Paths are under `/api/v1`.

### 5.1 Types (`src/api/community.ts`), identical to CB 5.2

```ts
export type CommunityKind = 'DESTINATION' | 'TOPIC' | 'PRIVATE';
export type MemberRole = 'OWNER' | 'MODERATOR' | 'MEMBER';
export type MemberStatus = 'ACTIVE' | 'MUTED' | 'LEFT' | 'REMOVED';
export type PostKind = 'QUESTION' | 'TIP' | 'FIELD_REPORT';
export type ReportSubject = 'ROAD' | 'WEATHER' | 'CROWD' | 'PRICE' | 'CLOSURE' | 'SAFETY';
export type ContentLanguage = 'BN' | 'EN' | 'MIXED';
export type ContentStatus = 'PENDING' | 'PUBLISHED' | 'HIDDEN' | 'REJECTED' | 'WITHDRAWN' | 'DELETED';
export type CommunityPermission = 'community.read' | 'community.post' | 'community.join' | 'community.leave' | 'community.moderate' | 'community.manage';
export type PostAction = 'edit' | 'withdraw' | 'accept_answer' | 'reply' | 'report' | 'block_author' | 'moderate';

export interface Page<T> { items: T[]; next_cursor: string | null }

export interface CommunitySummary {
  id: string; slug: string; kind: CommunityKind;
  destination: { id: string; name_bn: string; name_en: string } | null;
  name_bn: string | null; name_en: string | null; description_bn: string | null; description_en: string | null;
  status: 'ACTIVE' | 'ARCHIVED'; member_count: number;
  my_membership: { role: MemberRole; status: MemberStatus; muted_until: string | null } | null;
  permissions: CommunityPermission[];
}
export interface CommunityDetail extends CommunitySummary {
  version: number; created_at: string;
  moderators: { user_id: string; display_name: string; role: 'OWNER' | 'MODERATOR' }[];
  pending_counts: { queue: number; join_requests: number } | null;
}
export interface Author { user_id: string | null; /* null for a deleted account (CD-5) */ display_name: string; verified_member: boolean; reviewed_this_place: boolean; is_you: boolean }
export interface Freshness { age_days: number; stale: boolean; stale_after_days: number }
export interface PostMedia { id: string; width: number; height: number; alt_text: string }
export interface Decision { decision: string; reason_code: string; decided_at: string; appeal_until: string | null }
export interface Post {
  id: string; community_id: string; kind: PostKind; report_subject: ReportSubject | null; observed_on: string | null;
  freshness: Freshness | null; title: string; body: string | null; language: ContentLanguage; status: ContentStatus;
  author: Author; accepted_reply_id: string | null; reply_count: number; media: PostMedia[];
  created_at: string; published_at: string | null; version: number; actions: PostAction[];
  decision?: Decision | null;
}
export interface Reply {
  id: string; post_id: string; body: string | null; status: ContentStatus; author: Author; is_accepted: boolean;
  created_at: string; published_at: string | null; version: number; actions: PostAction[];
}
export interface InvitationCommunity { slug: string; name_bn: string | null; name_en: string | null; description_bn: string | null; description_en: string | null }
export interface Invitation {
  id: string; community: InvitationCommunity; invited_by: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED'; created_at: string; expires_at: string;
  invitee?: { user_id: string; display_name: string };
}
export interface JoinRequest { id: string; user: { user_id: string; display_name: string }; message: string | null; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN'; created_at: string }
export interface MyJoinRequest { id: string; status: JoinRequest['status']; created_at: string; community: { slug: string; name_bn: string | null; name_en: string | null } | null }
export interface Member { user_id: string; display_name: string; role: MemberRole; status: MemberStatus | null; muted_until: string | null; joined_at: string; version: number | null }
export interface QueueItem {
  target_kind: 'POST' | 'REPLY'; id: string;
  community: { slug: string; name_bn: string | null; name_en: string | null };
  reason: 'PRE_MODERATION' | 'REPORTED' | 'AUTO_HIDDEN';
  reports: { id: string; reason: string; details: string | null; created_at: string }[];
  content: Post | Reply; version: number;
}
export interface ReasonCode { code: string; bn: string; en: string }
export interface QueuePage extends Page<QueueItem> { reason_codes: Record<string, ReasonCode[]> }
export interface MediaIntent { media_id: string; kind: 'image'; upload_url: string; max_bytes: number }
```

`QueueItem.task` (CB 5.2) exists only on staff routes and is not typed here.

### 5.2 Endpoint map

| # | User action | Method and path (CB section) | Request | Response used | Loading UI | Errors handled specially | Cache update |
|---|-------------|------------------------------|---------|---------------|------------|--------------------------|--------------|
| 1 | Open list, change tab/filter, "Show more" | `GET /communities?kind&mine&q&destination_id&after&limit` (5.3.1) | query | `Page<CommunitySummary>` | skeleton cards / button spinner | — | list cache keyed by query |
| 2 | Open community | `GET /communities/{slug}` (5.3.2) | — | `CommunityDetail` | header skeleton | `404` -> not found | detail cache by slug |
| 3 | Create private | `POST /communities` (5.3.3) | `{name_bn,name_en,description_bn,description_en,destination_id}` | `CommunityDetail` | button busy | `PRIVATE_COMMUNITY_LIMIT`, `RATE_LIMITED`, `VERIFICATION_REQUIRED`, `ACCOUNT_RESTRICTED`, field errors | invalidate list caches |
| 4 | Join | `POST /communities/{slug}/membership` (5.3.4) | `{}` | `CommunityDetail` | button busy | `ALREADY_MEMBER` (treat as success, reload), `FORBIDDEN` ("You were removed from this community"), `INVALID_TRANSITION` (archived) | replace detail; invalidate `mine` list |
| 5 | Leave | `POST /communities/{slug}/membership/leave` (5.3.5) | `{}` | `{left:true}` | dialog busy | `OWNER_MUST_TRANSFER` | refetch detail; private: navigate to `/communities`; invalidate lists |
| 6 | Read feed / filter / more | `GET /communities/{slug}/posts?kind&after&limit` (5.3.6) | query | `Page<Post>` | post skeletons / button | `404` | feed cache by slug+kind |
| 7 | My posts | `GET /communities/{slug}/my-posts` (5.3.7) | query | `Page<Post>` | skeleton | — | none |
| 8 | Open post | `GET /community-posts/{id}` (5.3.8) | — | `Post` | skeleton | `404` | seeded from feed item, then refreshed |
| 9 | Publish post | `POST /communities/{slug}/posts` (5.3.9) | `{kind,title,body,language,report_subject,observed_on,with_images,client_id}` | `Post` | submit busy | `FIELD_REPORT_DATE_INVALID`, `COMMUNITY_MEMBERSHIP_REQUIRED`, `COMMUNITY_MUTED`, `VERIFICATION_REQUIRED`, `ACCOUNT_RESTRICTED`, `INVALID_TRANSITION`, `RATE_LIMITED`, `DUPLICATE_CLIENT_ID` | if `PUBLISHED`, prepend to feed cache of All and its kind |
| 10 | Edit pending | `PATCH /community-posts/{id}/pending` (5.3.10) | `{expected_version, ...fields}` | `Post` | submit busy | `EDIT_CONFLICT` (reload and show "changed meanwhile"), `INVALID_TRANSITION` ("already decided") | replace post |
| 11 | Withdraw | `POST /community-posts/{id}/withdraw` (5.3.11) | `{expected_version}` | `Post` | dialog busy | `EDIT_CONFLICT`, `INVALID_TRANSITION` | remove from feed cache; replace on post page |
| 12 | Accept / unaccept answer | `PUT /community-posts/{id}/accepted-reply` (5.3.12) | `{reply_id \| null, expected_version}` | `Post` | optimistic | `EDIT_CONFLICT` -> roll back + reload | replace post, recompute `is_accepted` locally |
| 13 | Load replies / more | `GET /community-posts/{id}/replies?after&limit` (5.3.13) | query | `Page<Reply>` | skeleton / button | `404` | per post |
| 14 | Reply | `POST /community-posts/{id}/replies` (5.3.14) | `{body, client_id}` | `Reply` | submit busy | `BLOCKED_BY_AUTHOR`, `COMMUNITY_MUTED`, `COMMUNITY_MEMBERSHIP_REQUIRED`, `VERIFICATION_REQUIRED`, `RATE_LIMITED` | append; `reply_count + 1` on cached post |
| 15 | Add photo | `POST /community-posts/{id}/media-intents` then `PUT upload_url` then `POST /community-posts/{id}/media/{media_id}/complete` (5.3.15) | `{content_type,size_bytes,alt_text,caption,ownership_declared:true}` | `MediaIntent`, then status | per-photo progress | field errors `TOO_MANY`, `TOO_LARGE`; `SERVICE_UNAVAILABLE` -> retry complete | replace post media on reload |
| 16 | Remove photo | `POST /community-posts/{id}/media/{media_id}/remove` (5.3.15) | `{}` | 204 | inline | — | drop from list |
| 17 | View photo | `GET /community-posts/{id}/media/{media_id}` (5.3.15) | — | `{url, expires_at}` | placeholder box | `404` -> "Photo unavailable" | in-memory URL until `expires_at` |
| 18 | Report | `POST /community-reports` (5.3.16) | `{target_kind,target_id,reason,details}` | `{id,status}` | dialog busy | `DUPLICATE_OPEN_REPORT`, `RATE_LIMITED` | auto-hide reasons: remove item from loaded lists |
| 19 | Block | `POST /community-blocks` (5.3.17) | `{user_id}` | `{blocked:true}` | dialog busy | — | remove that author's posts/replies from every loaded list (`listOps.removeAuthor`) |
| 20 | Unblock | `POST /community-blocks/{user_id}/remove` (5.3.18) | `{}` | `{blocked:false}` | row busy | — | invalidate feed caches (their content may return) |
| 21 | Blocked list | `GET /community-blocks` (5.3.19) | — | `{items}` | skeleton | — | none |
| 22 | Invitations | `GET /community-invitations?status` (5.3.20) | query | `Page<Invitation>` | skeleton | — | none |
| 23 | Accept invitation | `POST /community-invitations/{id}/accept` (5.3.21) | `{}` | `CommunityDetail` | card busy | `INVITATION_NOT_PENDING`, `COMMUNITY_FULL`, `INVALID_TRANSITION` | invalidate `mine` list |
| 24 | Decline invitation | `POST /community-invitations/{id}/decline` (5.3.22) | `{}` | `Invitation` | card busy | `INVITATION_NOT_PENDING` | replace card |
| 25 | Request to join | `POST /communities/{slug}/join-requests` (5.3.23) | `{share_token, message}` | `{id,status}` | submit busy | `404`, `ALREADY_MEMBER`, `RATE_LIMITED` | none |
| 26 | Withdraw request | `POST /community-join-requests/{id}/withdraw` (5.3.24) | `{}` | `{id,status}` | row busy | `INVALID_TRANSITION` | replace row |
| 27 | My requests | `GET /community-join-requests/mine` (5.3.25) | — | `{items: MyJoinRequest[]}` | skeleton | — | none |
| 28 | Members | `GET /communities/{slug}/members?status&after&limit` (5.3.26) | query | `Page<Member>` | skeleton | `403`/`404` -> not available | per slug |
| 29 | Moderation queue | `GET /communities/{slug}/moderation/queue?reason&after&limit` (5.4.1) | query | `QueuePage` | skeleton | `403`/`404` | per slug+reason |
| 30 | Decide content or member | `POST /communities/{slug}/moderation/{target_kind}/{id}/decisions` (5.4.2) | `{decision,reason_code,note,expected_version,muted_until,report_id}` | `QueueItem` (updated) | dialog busy | `EDIT_CONFLICT`, `INVALID_TRANSITION`, `SELF_MODERATION_FORBIDDEN`, `FORBIDDEN` | remove from queue; invalidate feed cache of that community; `pending_counts` −1 |
| 31 | Invite | `POST /communities/{slug}/invitations` (5.4.3) | `{invitee_user_id}` | `Invitation` | menu busy | `INVITATION_NOT_ALLOWED`, `ALREADY_MEMBER`, `COMMUNITY_FULL`, `RATE_LIMITED` | add to manage invitations if loaded |
| 32 | Revoke invitation | `POST /community-invitations/{id}/revoke` (5.4.4) | `{}` | `Invitation` | row busy | `INVITATION_NOT_PENDING` | remove row |
| 33 | Pending invitations (manage) | `GET /communities/{slug}/invitations` (5.4.5) | query | `Page<Invitation>` | skeleton | — | per slug |
| 34 | Join requests (moderation) | `GET /communities/{slug}/join-requests?status` (5.4.6) | query | `Page<JoinRequest>` | skeleton | — | per slug |
| 35 | Decide join request | `POST /community-join-requests/{id}/decisions` (5.4.7) | `{decision,reason_code,note}` | `JoinRequest` | row busy | `COMMUNITY_FULL`, `INVITATION_NOT_ALLOWED`, `INVALID_TRANSITION` | remove row; approved: `member_count + 1` |
| 36 | Set moderators | `PUT /communities/{slug}/moderators` (5.4.8) | `{moderator_user_ids, expected_version}` | `CommunityDetail` | save busy | `EDIT_CONFLICT`, field error | replace detail |
| 37 | Transfer ownership | `POST /communities/{slug}/owner-transfer` (5.4.9) | `{new_owner_user_id, expected_version}` | `CommunityDetail` | dialog busy | `EDIT_CONFLICT`, `INVITATION_NOT_ALLOWED` | replace detail; leave manage page (no longer owner) |
| 38 | Archive | `POST /communities/{slug}/archive` (5.4.10) | `{expected_version, reason_code}` | `CommunityDetail` | dialog busy | `EDIT_CONFLICT` | replace detail; invalidate lists |
| 39 | Create/replace share link | `POST /communities/{slug}/share-link` (5.4.11) | `{}` | `{share_token, rotated_at}` | button busy | — | token kept in component state only |

Every endpoint in CB 5.3 and 5.4 appears above; the CB 5.5 staff routes are not used by the member app.

### 5.3 Data transformation

- Names and descriptions: `pick(language, name_bn, name_en)`, falling back to the other language when one is null
  (existing `pick` behaviour).
- Dates: `formatCalendarDate` for `observed_on`, `formatTimestamp` for timestamps, `formatNumber` for counts (Bangla
  digits in Bangla).
- Freshness wording from `freshness.age_days` only; the client never recomputes staleness from the clock (the server's
  Asia/Dhaka rule is the authority, CM 5).
- Errors: `features/community/errors.ts` maps codes to bilingual messages (Ledgers' `text.ts ledgerError` pattern);
  unknown codes fall back to the server `message` (already in the interface language through `Accept-Language`).
- Generic codes every call can return: `VALIDATION_FAILED` (show `field_errors` on fields), `INVALID_CURSOR` (drop the
  cursor and reload the first page), `IDEMPOTENCY_REQUEST_IN_PROGRESS` (wait `retryAfterSeconds`, then retry with the same
  key), `IDEMPOTENCY_KEY_REUSED` (a bug: start a new key and ask the user to try again), `NOT_FOUND` (not-found panel),
  `RATE_LIMITED` (show the wait). `LEASE_LOST` is staff-only and never reaches the member app.
- `VERIFICATION_REQUIRED` and `VERIFIED_MEMBER_REQUIRED` are both mapped to the Verified Member notice, so decision
  D-02 does not affect the frontend.

---

## 6. State management and data synchronisation

### 6.1 Where state lives

| State                          | Location                                                    | Why |
| ------------------------------ | ----------------------------------------------------------- | --- |
| Session, verified flag, role   | `SessionContext` (Existing)                                 | Global already. |
| Language                       | `LanguageContext` (Existing)                                | Global already. |
| Community detail               | `useCommunity(slug)` in the page, seeded from `cache.ts`    | Shared by header, composer guard and moderation badge inside one page. |
| Lists (communities, feed, replies, queue, members, invitations) | `useCursorList(key, loader)` per list | Each list is independent; no global store needed. |
| Filters, tab, search text      | URL query (`useSearchParams`)                               | Back/forward and reload restore them; shareable. |
| Pagination cursor              | inside `useCursorList`                                      | Belongs to the list instance. |
| Form state (composer, dialogs) | local `useState` in the form component                      | Not shared. |
| Modal open/close               | local state in the component that owns the trigger          | Radix needs only `open`/`onOpenChange`. |
| Share token, join token        | local component state (and the one sign-in hand-off in 3.8) | Credentials; never cached. |
| Optimistic flags (accepting)   | local state with rollback                                   | Short-lived. |

### 6.2 `useCursorList` (Proposed)

```ts
interface CursorList<T> {
  items: T[]; nextCursor: string | null;
  loading: boolean;      // first page
  loadingMore: boolean;  // "Show more"
  error: unknown; moreError: unknown;
  loadMore(): void;      // no-op while loadingMore or when nextCursor is null
  reload(): void;        // first page again, keeps items visible until it answers
  update(fn: (items: T[]) => T[]): void;  // local edits after mutations (listOps)
}
function useCursorList<T>(cacheKey: string, load: (after: string | null, signal: AbortSignal) => Promise<Page<T>>): CursorList<T>;
```

Rules:

- One `AbortController` per request; changing `cacheKey` (filter, slug) aborts the in-flight request so an older
  response can never overwrite newer state (same rule as `useApiResource`).
- `loadMore` is guarded by a ref, so double taps or an observer firing twice cannot send two requests for the same
  cursor; pages are merged by `id` (`listOps.mergeById`) so a duplicate item from a page boundary shift is dropped.
- On mount, if `cache.ts` has a snapshot for `cacheKey` younger than 60 seconds, it is shown immediately and refreshed
  in the background (stale-while-revalidate); older snapshots are shown with a background refresh only for back
  navigation (section 7.6).

### 6.3 `cache.ts` (Proposed)

A module-level `Map<string, { at: number; value: unknown }>` scoped to the signed-in user id (key prefix), holding:
community details, first feed pages with their cursor and loaded pages, post objects. No `localStorage`, IndexedDB or
Cache Storage (CM 7, CF-14). `clearCommunityCache()` empties it; `SessionContext` calls it on sign-out and on the
`AUTH_REQUIRED` event, and `cache.ts` also clears itself when it sees a different user id. Size cap 50 entries (oldest
evicted).

### 6.4 Synchronisation with the backend

| Event                         | Action |
| ----------------------------- | ------ |
| A mutation answers            | Replace or remove the affected item in loaded lists (`update`); update the detail if the response is a `CommunityDetail`. |
| Moderation decision           | Remove from queue; invalidate that community's feed snapshot (so the next visit refetches). |
| Block / unblock               | Block: remove locally everywhere. Unblock: invalidate all feed snapshots. |
| Window regains focus          | If the community page has been hidden more than 2 minutes, refetch the first feed page and merge new posts at the top (no polling while hidden, no timers while visible). |
| Post page open (#213)         | Every 25 s while the tab is visible, and on coming back to it, refetch the first replies page and add new replies at the end, announced politely. Only while the whole thread fits in one page (up to 50); beyond that "Show more" brings them. |
| `EDIT_CONFLICT`               | Show "This changed meanwhile", refetch the item, keep the user's typed text in the form (edit) or reopen the dialog (decision). |
| Version tracking              | Every write that needs `expected_version` reads it from the latest object in state, never from a stale closure (pass the object, not the number captured at render). |

### 6.5 Duplicate requests and races

- Submit buttons are disabled while their request runs; the request itself also carries the same `Idempotency-Key`
  (and `client_id` for posts and replies) for retries, so even a second click that slips through cannot create two
  posts.
- Navigation away aborts reads (signals); writes are never aborted (they may complete server-side; `apiRequest` gives
  writes no deadline for this reason).
- A list's response is applied only if its `cacheKey` and request generation still match.

---

## 7. Performance optimisation

### 7.1 Rendering

| Do | Why |
| -- | --- |
| `React.memo` on `PostCard`, `ReplyItem`, `CommunityCard` with the default shallow compare; parents pass stable callbacks (`useCallback`) and the item object itself | Appending a page or changing one item re-renders only the changed cards. Measured need: feeds grow to hundreds of cards. |
| Keys are server ids (`post.id`, `reply.id`), never array indexes | Stable identity when pages merge or items are removed. |
| Derive display strings (age wording, formatted dates) inside the card from props; they are cheap | No `useMemo` for trivial work; memoisation only where a profile shows cost. |
| Keep feed state inside the page, not in a context | A context update would re-render every consumer. |
| Text truncation by CSS (`line-clamp-2`, `line-clamp-6`) instead of measuring in JS | No layout reads during render. |
| `content-visibility: auto; contain-intrinsic-size: auto 220px` on post cards | The browser skips layout and paint of off-screen cards in long feeds without a virtualisation library. |

| Avoid | Why |
| ----- | --- |
| A virtualisation dependency | Pages of 20 plus `content-visibility` keep the DOM manageable; a library adds bundle weight and focus/scroll complexity. Revisit only if profiling a 500-post session shows jank. |
| Storing derived lists (filtered feeds) in state | Filters are server-side queries. |
| Inline object/array props created each render for memoised children | Breaks memoisation. |

### 7.2 Data loading

- Client-side rendering (the app has no SSR). Each page requests only its data; the community page fires detail and
  first feed page **in parallel**.
- Feed pages of 20 (`limit=20`), replies 50, lists 20. Never fetch whole datasets; there is no "load all".
- **"Show more" button** at the end of the feed, consistent with the review feed, accessible, and cheap on data. An
  `IntersectionObserver` sentinel 600 px before the button triggers `loadMore` automatically only when
  `useImagePolicy() === 'full'` (good connection); on slow or saver connections the reader decides.
- Post page: the post renders from the cached feed item instantly, then refetches; replies load after.
- Abort on navigation and on filter change; deduplicate by cache key (6.2).
- Prefetch: hovering or focusing a community card for 150 ms on desktop warms `import()` of the page chunk only, never
  data (data would be wasted on slow links).

### 7.3 Media

| Rule | Implementation |
| ---- | -------------- |
| Text first | Feed responses contain media metadata only; no image request happens while rendering text. |
| Low-data on request | `useImagePolicy()`: `none` (offline) -> no images, "Photos unavailable offline"; `small` (saver or 2G/3G) -> a "Show {n} photos" button per post; `full` -> thumbnails load when the card is within one viewport (`loading="lazy"`, plus fetching the signed URL only when the observer fires). |
| No layout shift | Each image box has `aspect-ratio: width / height` from metadata before loading, a neutral placeholder background, and fixed column layout (1 image full width, 2–3 in a grid). |
| Proper size | Thumbnails render at the slot size with `sizes` set; the backend serves the processed (re-encoded) image. Full size opens only in a viewer dialog on tap. If a thumbnail rendition is added later, the `PostMedia` contract gains a `variant` parameter; today one processed size exists (`app/media.py`). |
| Signed URL lifetime | URLs are kept in memory until `expires_at`; an `onError` after expiry fetches a new URL once, then shows "Photo unavailable". |
| `decoding="async"`, `fetchpriority="low"` | Images never compete with text or the main bundle. |
| Never cached offline | The service worker caches only listed public paths (`src/sw.ts`); signed storage URLs are cross-origin and `no-store`. Do not add them to any cache. |

### 7.4 Bundle

- Five lazy chunks (3.1) through the existing `page()` helper; nothing community-related enters the first download
  (landing, overview, destinations stay as they are, `App.tsx` comment "Code splitting").
- Moderation and manage screens are separate chunks: most members never download them.
- Dialogs used only on interaction (report, block, decision) are imported inside their chunk; they are small, so no
  further splitting.
- No new dependencies. Everything needed exists: Radix dialog, lucide icons, Tailwind, router blocker, Clipboard API.
- Import lucide icons by name (tree-shaken) as elsewhere.

### 7.5 Network

| Rule | Value |
| ---- | ----- |
| Debounce search | 300 ms, minimum 2 characters, abort the previous request. |
| No polling | No intervals on feeds and lists; refresh on focus after 2 minutes hidden, or by the user. One exception (#213, owner 23 Dec 2026): an open post checks for new replies every 25 s while visible. |
| Optimistic updates | Only for accept-answer (cheap to roll back). Posts, replies, reports, blocks and moderation wait for the server, because the server decides `PENDING` vs `PUBLISHED`, auto-hide and permissions. |
| Throttle | "Show more" and refresh ignore calls while one is running. |
| Retry | Reads: user-driven "Try again". Writes: same idempotency key on retry. `429`: show the wait from `retryAfterSeconds`. |
| Preflight | Writes are credentialed JSON (preflighted); reads use `call(... { method: 'GET' })` with credentials, as Tours does. |

### 7.6 UI stability

- Skeletons with the same height as real cards; header skeleton reserves the button row.
- **Scroll restoration:** React Router's `<ScrollRestoration>` is not used by the app today (`BrowserRouter`, not a data
  router). The community page saves `{ scrollY, loaded pages }` in `cache.ts` on unmount and restores them when the user
  comes back within 5 minutes (post page -> back), so returning from a post lands on the same card.
- New posts found by a focus refresh are not inserted above the reader's position silently: a "{n} new posts" pill
  appears at the top; tapping it scrolls up and merges them.
- Removing items (block, withdraw, decision) animates height to zero only when `prefers-reduced-motion` is not set.
- Slow network: `SlowNetworkHint` after 8 s on first loads; "Show more" button shows a spinner and stays in place.

### 7.7 Anti-patterns to avoid

1. Fetching the full feed and filtering client-side.
2. Putting feed items into a React context or a global store.
3. Using array index keys.
4. Rendering post bodies with `dangerouslySetInnerHTML` or a Markdown renderer.
5. Loading images eagerly or without dimensions.
6. Timers that poll for new posts.
7. Caching community responses in the service worker, IndexedDB or `localStorage`.
8. Recomputing staleness on the client from `observed_on` and the device clock.

### 7.8 Measuring

- Lighthouse (Chromium is available in CI images) on the community page with a 50-post fixture: LCP under 2.5 s on
  "Slow 4G" emulation, CLS under 0.05, total community chunk under 40 kB gzip.
- React Profiler during "Show more" on 200 loaded posts: only new cards render.

---

## 8. Responsive design and accessibility

### 8.1 Layout

| Breakpoint   | Layout |
| ------------ | ------ |
| < 640 px     | One column; header actions collapse to a primary button + overflow menu; filters scroll horizontally; dialogs become bottom sheets (full width, `max-h-[90vh]`). |
| 640–1023 px  | One column with wider cards; dialogs centred. |
| ≥ 1024 px    | App sidebar visible (existing); reading column `max-w-3xl`; community list in two columns. |

Touch: 44 px minimum targets, overflow menus instead of tiny icon rows, no hover-only actions.

### 8.2 Semantics and ARIA

- Feed is a `<section aria-labelledby>` with an `<ol>` of `<li><article>` (chronological order matters).
- Post title is an `<h2>` in the feed, `<h1>` on the post page; replies are an `<ol>` with `<article>`.
- Timestamps in `<time dateTime>`.
- Badges have text ("May be out of date", "Reviewed this place", "Verified Member"), never colour alone.
- Kind filters are a `role="radiogroup"` of buttons with `aria-checked`; tabs use `role="tablist"`.
- "Show more" is a button with `aria-describedby` pointing at "Showing {n} posts".
- Counters on text areas are linked with `aria-describedby`; errors with `aria-invalid` and the existing `Field`.
- An `aria-live="polite"` region per page announces "Posted", "Reported", "{n} more posts loaded".

### 8.3 Focus management

- After "Show more", focus stays on the button (or moves to the first new item when the button disappears).
- After withdrawing or deciding an item, focus moves to the next item (or the list heading when empty).
- Dialogs: Radix focus trap, return to trigger.
- Composer submit failure moves focus to the first invalid field.
- Route changes move focus to the page `<h1>` (existing app behaviour should be followed if present; otherwise the
  community pages do it themselves).

### 8.4 Language and contrast

- `lang` on user content: posts declare `language`; render the body with `lang="bn"` for `BN`, `lang="en"` for `EN`,
  and no attribute for `MIXED`, so screen readers pick the right voice and Bangla fonts apply (Hind Siliguri).
- Colours from the theme tokens; amber "stale" badge uses text and border that meet 4.5:1 in both themes (check with
  the tokens in `src/global.css`).

---

## 9. Loading, empty and error states

| Situation                      | Behaviour |
| ------------------------------ | --------- |
| Initial load                   | Skeletons shaped like the content; `SlowNetworkHint` after 8 s. |
| Background refetch             | Keep content; small spinner in the header refresh button; no skeleton flash. |
| Infinite-scroll / "Show more"  | Spinner inside the button; on failure an inline "Couldn't load more. Try again" under the list. |
| Empty community                | "No posts yet." + "New post" if allowed. |
| Empty filter                   | `EmptyState variant="no-results"` + "Show all posts". |
| Empty lists (mine, invitations, blocked, queue) | Specific sentences from section 3. Queue: "Nothing to review." |
| Failed request                 | `ErrorState` with `describeError` text and "Try again". |
| Offline                        | `useOnlineStatus() === false`: banner "You're offline. Community needs a connection." Lists already on screen stay readable; write buttons disabled with that reason; no offline copy is shown when reopening (CM 7). |
| Unstable connection            | Reads time out at 20 s with `TIMEOUT` -> "The connection is too slow" + retry. Writes never time out client-side; the button shows "Still sending…" after 8 s. |
| Validation                     | Field-level messages from client rules, replaced by server `field_errors` on submit. |
| Permission errors              | `VERIFICATION_REQUIRED` -> Verified notice with link; `COMMUNITY_MEMBERSHIP_REQUIRED` -> "Join to post" with Join button; `COMMUNITY_MUTED` -> mute notice; `ACCOUNT_RESTRICTED` -> "Your account can't post right now" + link to `/account/appeals`; `FORBIDDEN` on moderation -> not-available panel. |
| Missing or deleted content     | `404` -> "Not found or no longer available" with a link back to the community or list. |
| Session expired                | `AUTH_REQUIRED` -> SessionContext's existing "session expired" switch; community cache cleared; the page shows the sign-in panel. |

---

## 10. Interaction design

### 10.1 Forms

- Validate on blur, re-validate on change after the first error, full validation on submit.
- Submit disabled only while sending (not while invalid: pressing it shows all errors, which is more discoverable).
- Server errors keep the user's input.

### 10.2 Dialogs and confirmations

Confirmation for: leave, withdraw, block, remove member, archive, transfer, replace share link. Not for: join, accept
invitation, report send, mute (the dialog itself is the confirmation). Destructive buttons use the existing
`destructive` button variant.

### 10.3 Feedback

Inline `Notice` near the action plus the live region. No toasts (none are mounted, 2.5). If the team later mounts
`<Toaster />` (already a dependency), success notices can move there without API changes.

### 10.4 Optimistic feedback

Accept answer: label moves immediately, rolls back with a message on error. Everything else waits for the server (7.5).

### 10.5 Retry

Every error state has "Try again". Writes retried by the user reuse the idempotency key while the input is unchanged
(`keyFor(body)`); a changed body gets a new key automatically.

### 10.6 Duplicate submissions

Disabled buttons during requests, idempotency keys, `client_id` on posts and replies generated once per composer
instance and kept until success.

### 10.7 Concurrent updates

Optimistic concurrency through `expected_version` (6.4). Two moderators deciding the same item: the second sees "Someone
else already decided this" and the item disappears after reload.

### 10.8 Navigation

Route transitions follow the app's existing behaviour (no new animation library). Unsaved composer changes are guarded
by `useBlocker`.

---

## 11. Security and frontend reliability

- **Safe rendering:** all user text (titles, bodies, replies, names, descriptions, report details, join messages) is
  rendered as React text nodes. No `dangerouslySetInnerHTML`, no Markdown, no auto-linking in v1 (a URL in a post stays
  plain text; auto-linking would need an allowlist and `rel="noopener noreferrer nofollow ugc"`, a later decision).
- **XSS:** the above, plus the existing CSP of the app (`src/security/cspAndFonts.test.ts` guards it).
- **Authentication:** cookies are HttpOnly; the app never handles tokens. CSRF through `call`. No community request
  without `credentials: 'include'`.
- **Permission-aware UI:** controls from `permissions`/`actions`; the server re-checks everything (CM 9 AC 1). Hidden
  controls are a convenience, not security.
- **Uploads:** client checks type (`image/jpeg`, `image/png`, `image/webp`) and size against `max_bytes` before asking
  for an intent, requires alt text, and requires the ownership checkbox; the server re-checks and re-encodes.
- **Sensitive data:** share tokens only in component state and the one-time sign-in hand-off (3.8); never logged to the
  console, analytics or error reporting. Join-link fragment removed from history immediately. Private community slugs
  are random, so URLs reveal nothing.
- **Errors:** never show raw server bodies; use mapped messages or `message`. Show `request_id` in `ErrorState` for
  support, as the existing component does.
- **Expired sessions:** handled by the existing `AUTH_REQUIRED` event; community cache cleared (6.3).
- **Offline/caching:** no community data stored on the device (CF-14); a test asserts `src/sw.ts` route patterns do not
  match `/api/v1/communit` or `/api/v1/community-`.

---

## 12. Testing strategy

The repository tests logic in Node with Vitest (`*.test.ts`, no DOM library). This plan keeps that style for most tests
and adds browser tests through Playwright, which is already available in the development environment, for end-to-end
journeys. Adding `@testing-library/react` + `jsdom` is optional and would be a separate decision (new dev
dependencies).

### 12.1 Unit tests (Vitest, Node)

| File                      | Covers |
| ------------------------- | ------ |
| `composer.test.ts`        | code-point counting with Bangla, NFC, limits, field-report date window from `currentDisplayDate`, request building, server field-error mapping |
| `freshness.test.ts`       | wording for 0, 1, n days; stale label only when `stale` is true |
| `errors.test.ts`          | every CB 5.6 code has a bilingual message; `VERIFIED_MEMBER_REQUIRED` and `VERIFICATION_REQUIRED` map the same |
| `listOps.test.ts`         | merge by id, remove author across posts and replies, replace by id keeps order |
| `shareLink.test.ts`       | build and parse `#slug.token`, reject malformed, token never in path or query |
| `cache.test.ts`           | user scoping, eviction, `clearCommunityCache` |
| `api/community.test.ts`   | each client function hits the CB path and method, sends CSRF for writes, sends `Idempotency-Key`, never puts the share token in the URL (mock `fetch`, as `api/*.test.ts` do) |
| `sw` guard test           | service-worker route patterns exclude community paths |

### 12.2 Integration and end-to-end (Playwright, against the local stack)

| Journey | Acceptance criteria |
| ------- | ------------------- |
| J1 guest | Every `/communities*` route shows the sign-in panel; after sign-in returns to the same route. |
| J2 read | Feed shows newest first; filter persists in the URL; a fixture field report older than its window shows "May be out of date". |
| J3 not verified | No composer; notice links to `/verify`; a forced POST through the API client gets `VERIFICATION_REQUIRED` and the notice. |
| J4 post | First post shows the pending banner; after a moderator publishes, it appears in the feed. |
| J5 answer | Question author accepts a reply; label appears in place and at the top; unaccept removes both. |
| J6–J8 private | Create, share link copied, second user requests via link, owner approves, second user sees it in My communities; before approval the second user gets "not found" on the community URL. |
| J9 report | Report with privacy reason removes the reply for the reporter and for another member after reload; moderator restores it. |
| J10 block | After blocking, neither user sees the other's posts; reply form on the blocker's post shows "You can't reply to this post" for the blocked user. |
| J11 mute | Muted member sees the mute notice and can still read. |
| J12 manage | Owner appoints a moderator; moderator sees Moderation; transfer moves Manage to the new owner. |
| J13 edit/withdraw | Pending post editable; published post has no Edit; withdraw removes it from the feed. |
| J14 slow network | With throttling, skeletons then text; with saver mode no image request until "Show photos" is tapped (assert network log). |

### 12.3 Responsive and accessibility

Playwright at 360×800, 768×1024, 1280×800: no horizontal scroll, dialogs as sheets on mobile. `axe-core` run in the
Playwright tests on each screen (zero serious violations). Keyboard-only run of J4 and J9.

### 12.4 Loading and error states

Mock routes to return `404`, `409 EDIT_CONFLICT`, `429` with `Retry-After`, network failure and a 25 s delay; assert the
specified UI for each (section 9).

### 12.5 Performance

Lighthouse thresholds (7.8) in a manual or nightly job; bundle size check on the community chunks from `vite build`
output.

### 12.6 Acceptance for CM 9 from the frontend side

- Bypassing the UI does not help: the API client tests assert errors are surfaced, and the e2e J3 forced call shows the
  server refusal.
- Private community 404 renders as "not found", never as "forbidden".
- Hidden/deleted content never appears after reload.
- Stale label on the Dhaka date (server value) is shown.
- Nothing community-related exists in IndexedDB, Cache Storage or `localStorage` after a session (e2e inspects storage),
  except the one join-link hand-off key, which is removed on use.

---

## 13. Frontend implementation roadmap

| Phase | Work | Depends on | Acceptance |
| ----- | ---- | ---------- | ---------- |
| F1 | `api/community.ts` types and calls; `errors.ts`, `text.ts`, `cache.ts`, `useCursorList`, `CommunityGate`; routes and sidebar entry; list and community page (read only) | CB phase 1–2 read routes | J1, J2; unit tests; chunk split visible in build |
| F2 | Join/leave, composer (text), post page, replies, accept answer, edit pending, withdraw, my posts | CB phase 2 | J3, J4 (with staff publish), J5, J13 |
| F3 | Report and block dialogs, blocked people | CB phase 2 | J9 (reporter side), J10 |
| F4 | Private communities: create, share link, join page, invitations, my requests, manage, members | CB phase 1, 3 | J6–J8, J12 |
| F5 | Moderation screen (queue, decisions, join requests, mute/remove) | CB phase 3 | J9 (moderator side), J11 |
| F6 | Images (CD-1) | CB phase 5 | J14 image part |
| F7 | Accessibility pass, Lighthouse and axe checks, `Docs/Frontend/Frontend-Implemented.md` entry | F1–F6 | 12.3, 12.5 thresholds |

Reserved slugs (`new`, `invitations`, `join`, `blocked`, `posts`) must be refused by the backend's open-community slug
validation before F1 ships (CB 4.2.1 pattern check plus a reserved list; listed for the backend team in CB D-12).

---

## 14. Frontend maintenance guidelines

1. **Components:** presentation components take objects from the API types and callbacks; fetching happens in pages or
   hooks. Pure rules go in `.ts` files with tests.
2. **Naming:** files `PascalCase.tsx` for components, `camelCase.ts` for logic; API types use the server's
   `snake_case` field names unchanged (no mapping layer), as `api/tours.ts` does.
3. **API integration:** add a client function per CB endpoint in `api/community.ts`; never call `fetch` directly; never
   invent fields; when CB changes, update section 5 here in the same change.
4. **State:** URL for filters, local state for forms, `useCursorList` for lists, `cache.ts` for back navigation. No new
   global stores or data libraries without a decision.
5. **Performance:** keep the rules in section 7; check the community chunk sizes after adding dependencies; keep
   `React.memo` on list items and stable keys.
6. **Accessibility:** every new control has a visible label or `aria-label`, works with the keyboard, and keeps focus
   rules in 8.3; run axe in the e2e tests.
7. **Styling:** Tailwind with theme tokens and shadcn components; no hard-coded colours; amber/red only for warnings.
8. **Text:** every string through `t(bn, en)`; Bangla first; numbers through `formatNumber`.
9. **Errors:** add new codes to `errors.ts` with both languages and a test; branch on `code`, never on `message`.
10. **Privacy:** never write community content to persistent storage, logs or analytics; never put tokens in URLs.
11. **Testing:** a new screen needs at least one e2e journey and unit tests for its pure logic.

---

## 15. Open questions for the frontend

| Question | Default in this spec | Owner decision |
| -------- | -------------------- | -------------- |
| Share-link preview (name before requesting) | none | CB D-11 |
| How to invite (no people search) | author menu + member lists | Decided: CD-2 |
| Images on immediately published posts | posts with photos start pending | Decided: CD-1 |
| Member list visibility in open communities | moderators only | CB D-12 |
| Reply withdrawal | not shown until the backend adds it | CB D-06 |
| Notifications | four in-app notifications, links to routes in 3.1 | Decided: CD-4 |
| Appeals for rejected posts | link to `/account/appeals` | Decided: CD-3 |
| Deleted authors | show "Deleted member" when `author.user_id` is null; hide block and invite for them | Decided: CD-5 |
| Component tests with a DOM library | not added; Playwright for UI | new dev dependency decision |
