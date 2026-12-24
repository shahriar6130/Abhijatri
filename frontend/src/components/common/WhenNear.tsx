import React, { Suspense, useEffect, useRef, useState } from 'react';

/**
 * Renders `children` only once this spot comes within `margin` of the screen (#233). Until then it holds
 * `className` (give it a min-height, so nothing jumps). For below-the-fold sections whose code loads on
 * demand: their downloads then don't compete with the page's first photo and text.
 */
export const WhenNear: React.FC<{ className?: string; margin?: string; children: React.ReactNode }> = ({ className, margin = '300px 0px', children }) => {
  const spot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = spot.current;
    if (near || !element) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const watcher = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) setNear(true); }, { rootMargin: margin });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [near, margin]);
  const holder = <div ref={spot} className={className} />;
  return near ? <Suspense fallback={holder}>{children}</Suspense> : holder;
};
