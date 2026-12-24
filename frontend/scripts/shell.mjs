// What the service worker stores as the app shell (precache), shared by vite.config.ts and
// scripts/check-performance.mjs so the budget is measured on exactly what is stored (#156, PF 19.3: 1 MiB).

/**
 * Pages that do nothing without the server (sign-in, verification, community, tours, review edits, account
 * requests) and the map library are left out of the precache. The service worker stores each one the first
 * time it is loaded (src/sw.ts, "Code loaded later"), so a page opened once online opens offline too. The map
 * is in this list because a map works offline only for areas viewed online, and viewing one loads the library.
 * scripts/check-performance.mjs fails the build if a stored file needs one of these to start.
 */
export const ONLINE_ONLY_CHUNKS = [
  'assets/leaflet-*',
  'assets/VerificationPage-*',
  'assets/Community*',
  // The community item menu is shared only by the community pages above (#181 left the shell at 1,034 KiB).
  'assets/useItemMenu-*',
  'assets/ToursPage-*',
  'assets/ReviewEditPage-*',
  'assets/NotificationsPage-*',
  'assets/ReviewDetailPage-*',
  'assets/MyReviewsPage-*',
  'assets/AppealsPage-*',
  'assets/TakedownPage-*',
  'assets/AccountDeletionPage-*',
  'assets/MyReportsPage-*',
  'assets/RegisterPage-*',
  'assets/SignInPage-*',
  'assets/ResetPasswordPage-*',
  'assets/ForgotPasswordPage-*',
  'assets/VerifyEmailPage-*',
];

export const SHELL_GLOB = {
  globPatterns: ['**/*.{js,css,html,woff2}', 'icons/apple-touch-icon-180.png'],
  globIgnores: ['images/**', 'fonts/**', 'destinations/**', ...ONLINE_ONLY_CHUNKS],
};

/** The manifest icons vite-plugin-pwa adds to the precache itself (includeManifestIcons). */
export const MANIFEST_ICONS = ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
