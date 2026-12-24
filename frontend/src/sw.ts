/// <reference lib="webworker" />
/*
 * Abhijatri service worker (Gantt R12; Platform Foundation 18; Security.md 7.4; Frontend-Implemented 5i).
 *
 * Caches, by allowlist only:
 *   1. the application shell and versioned build assets (precache, injected at build time);
 *   2. public destination data: GET /api/v1/destinations, /destinations/{id}, /destinations/{id}/reviews;
 *   3. self-hosted WOFF2 fonts under /fonts/ (Decisions 2026-12-05);
 *   4. the self-hosted, licensed destination and place photos under /images/ (Decisions 2026-12-01),
 *      when they are shown or when their destination is saved as an offline pack;
 *   5. OpenStreetMap tiles the reader has viewed, so the parts of a map seen online open offline.
 *      Tiles are never pre-downloaded (OSM tile usage policy; lib/mapTiles.ts).
 * Never caches: user media (review photos), sessions, accounts, receipts, reports, staff routes, any
 * non-GET request, any request carrying an Authorization header, or any response marked
 * `no-store` / `private`. Public API responses older than 7 days are not served (PF 18.4 default).
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import type { WorkboxPlugin } from 'workbox-core/types';
import {
  CACHE_VERSION,
  MAP_TILE_CACHE,
  MAP_TILE_MAX_AGE_SECONDS,
  MAP_TILE_PATH,
  PUBLIC_API_CACHE,
  SAVED_COPY_HEADER,
  STATIC_IMAGE_CACHE,
} from './offline/cacheNames';

declare const self: ServiceWorkerGlobalScope;

// Bump CACHE_VERSION (offline/cacheNames.ts) when the caching rules change; old caches are removed on activation.
const VERSION = CACHE_VERSION;
const SEVEN_DAYS = 7 * 24 * 60 * 60;

// 1. App shell. The precache list is generated per build, so each deploy gets a fresh, versioned cache.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Every in-app address opens the cached shell offline; API and static files are not navigations.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//, /^\/images\//, /^\/icons\//, /^\/fonts\//] }));

/** Refuses anything the server did not mark cacheable (Security.md 7.4: honour no-store). */
const honourCacheControl: WorkboxPlugin = {
  cacheWillUpdate: async ({ response }) => {
    const cc = (response.headers.get('Cache-Control') ?? '').toLowerCase();
    if (cc.includes('no-store') || cc.includes('private')) return null;
    return response;
  },
};

// 2. Public destination data. Network first so online readers always get current content; after 4 s
// on a stalled connection the saved copy is shown instead of a spinner.
// Destination pages and their review feeds only. The list (`/destinations`) is deliberately not
// cached: offline, lists are built from the saved pages, so they never offer what cannot be opened.
const PUBLIC_API = /^\/api\/v1\/destinations\/[0-9a-f-]{36}(?:\/reviews)?$/;
const LIST_PATH = /^\/api\/v1\/destinations$/;

/** A 5xx is the server failing, not an answer: fall back to the saved copy as if the network failed. */
const serverErrorIsFailure: WorkboxPlugin = {
  fetchDidSucceed: async ({ response }) => {
    if (response.status >= 500) throw new Error(`server error ${response.status}`);
    return response;
  },
};
/**
 * NetworkFirst reads the cache only when the network failed or stalled, so every cached answer it
 * returns is marked; the app then knows a downloaded pack may be newer (Handoff F2). The stored copy
 * itself is unchanged.
 */
const markSavedCopy: WorkboxPlugin = {
  cachedResponseWillBeUsed: async ({ cachedResponse }) => {
    if (!cachedResponse) return null;
    const headers = new Headers(cachedResponse.headers);
    headers.set(SAVED_COPY_HEADER, '1');
    return new Response(cachedResponse.body, { status: cachedResponse.status, statusText: cachedResponse.statusText, headers });
  },
};
registerRoute(
  ({ url, request, sameOrigin }) =>
    sameOrigin && request.method === 'GET' && !request.headers.has('Authorization') && PUBLIC_API.test(url.pathname),
  new NetworkFirst({
    cacheName: PUBLIC_API_CACHE,
    networkTimeoutSeconds: 4,
    plugins: [
      serverErrorIsFailure,
      new CacheableResponsePlugin({ statuses: [200] }),
      honourCacheControl,
      new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: SEVEN_DAYS, purgeOnQuotaError: true }),
      markSavedCopy,
    ],
  }),
);

// 3. Self-hosted WOFF2 fonts (Inter & Hind Siliguri). Filenames are immutable, so CacheFirst works offline.
registerRoute(
  ({ url, request, sameOrigin }) => sameOrigin && request.method === 'GET' && url.pathname.startsWith('/fonts/'),
  new CacheFirst({
    cacheName: `abj-fonts-${VERSION}`,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 365 * 24 * 60 * 60, purgeOnQuotaError: true }),
    ],
  }),
);

// 4. Licensed photos. Their file names never change content, so the saved copy is served first.
// Only /images/ (self-hosted, credited in Docs/Image-Credits.md); review media lives elsewhere and is never cached.
registerRoute(
  ({ url, request, sameOrigin }) => sameOrigin && request.method === 'GET' && url.pathname.startsWith('/images/'),
  new CacheFirst({
    cacheName: STATIC_IMAGE_CACHE,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 150, maxAgeSeconds: 60 * 24 * 60 * 60, purgeOnQuotaError: true }),
    ],
  }),
);

// 5. Code loaded later: the online-only pages and the map library left out of the precache
// (scripts/shell.mjs, #156). Built file names carry a content hash, so a stored copy never goes stale.
registerRoute(
  ({ url, request, sameOrigin }) => sameOrigin && request.method === 'GET' && url.pathname.startsWith('/assets/'),
  new CacheFirst({
    cacheName: `abj-assets-${VERSION}`,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 90 * 24 * 60 * 60, purgeOnQuotaError: true }),
    ],
  }),
);

// 6. Map tiles the reader has viewed. Leaflet requests them with crossorigin="anonymous" and the tile
// server answers with CORS, so only real 200 answers are stored, never opaque ones. Cache first: a tile
// is fetched once and then served from the device for 30 days, online and offline.
registerRoute(
  ({ url, request, sameOrigin }) => !sameOrigin && request.method === 'GET' && url.protocol === 'https:' && MAP_TILE_PATH.test(url.pathname),
  new CacheFirst({
    cacheName: MAP_TILE_CACHE,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 2500, maxAgeSeconds: MAP_TILE_MAX_AGE_SECONDS, purgeOnQuotaError: true }),
    ],
  }),
);

// A new version waits until the reader accepts the "update available" prompt (UpdatePrompt.tsx).
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

// First install: control the open page right away, so it works offline without a reload.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Remove our runtime caches from older rule versions and legacy Google Fonts CSS caches.
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith('abj-fonts-css-') || (n.startsWith('abj-') && !n.endsWith(`-${VERSION}`)))
          .map((n) => caches.delete(n)),
      );
      // Earlier builds cached the list; drop it so offline lists come only from saved pages.
      const api = await caches.open(PUBLIC_API_CACHE);
      for (const request of await api.keys()) {
        if (LIST_PATH.test(new URL(request.url).pathname)) await api.delete(request);
      }
      await self.clients.claim();
    })(),
  );
});
