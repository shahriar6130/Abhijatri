/** A tour's tabs have their own address, /tours/:id/:tab, so reload, Back and a shared link keep the tab (#159). */

/** The address of one tab; Overview is the tour's own address. A private code (`?code=`) is kept. */
export function tourTabPath(publicId: string, tab: string, search = ''): string {
  const base = `/tours/${encodeURIComponent(publicId)}`;
  return `${tab === 'overview' ? base : `${base}/${encodeURIComponent(tab)}`}${search}`;
}

/** The tab an address asks for, or Overview when this tour does not have it (a module switched off, a typo). */
export function openTab(routeTab: string | undefined, available: readonly string[]): string {
  return routeTab && available.includes(routeTab) ? routeTab : 'overview';
}

/** Tour pages that are not a tour (`/tours/find`, `/tours/new`, ...): their second segment is a page, not a tab. */
const NOT_A_TOUR = new Set(['find', 'new', 'preferences', 'requests', 'invitations']);

/**
 * The page an address shows, for the layout's page fade: all tabs of one tour are one page (#159), so a tab
 * change neither fades the page nor mounts it again (which reloaded the tour and lost the discussion's place).
 */
export function pageKey(pathname: string): string {
  // #243: one ledger's screens are one page too: saving an expense moved to its page and, 150 ms later, mounted
  // the whole ledger again and loaded it a second time.
  const ledger = /^\/ledgers\/(?!new\/?$|join\/?$)[^/]+/.exec(pathname);
  if (ledger) return ledger[0];
  const match = /^\/tours\/([^/]+)\/[^/]+\/?$/.exec(pathname);
  return match && !NOT_A_TOUR.has(match[1]) ? `/tours/${match[1]}` : pathname.replace(/\/$/, '') || '/';
}
