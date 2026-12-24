import { useEffect, useRef } from 'react';
import { leavingTo } from './logic';

/**
 * While `active`, a click on any in-app link (the sidebar, the navbar, a link in the page) is held and `onHold`
 * gets the destination, so the form can ask before unsent text is lost (CF 3.5). It listens in the capture phase
 * on the document, so it runs before React Router's own link handler.
 */
export function useLeaveGuard(active: boolean, onHold: (to: string) => void): void {
  const hold = useRef(onHold);
  hold.current = onHold;
  useEffect(() => {
    if (!active) return undefined;
    const listener = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      const to = leavingTo(
        {
          button: event.button,
          modified: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
          defaultPrevented: event.defaultPrevented,
          link: anchor ? { href: anchor.getAttribute('href') ?? '', target: anchor.getAttribute('target') ?? '', download: anchor.hasAttribute('download') } : null,
        },
        { origin: window.location.origin, path: window.location.pathname + window.location.search },
      );
      if (to === null) return;
      // preventDefault alone is enough: React Router's links do not navigate a click that is already prevented,
      // and the sidebar's own handler still runs, so its drawer closes on a phone and the question is visible.
      event.preventDefault();
      hold.current(to);
    };
    document.addEventListener('click', listener, true);
    return () => document.removeEventListener('click', listener, true);
  }, [active]);
}
