import React, { useEffect, useRef, useState } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import { useLanguage } from '../../context/LanguageContext';
import { useOnlineStatus } from '../../hooks/useNetworkState';
import { MAP_ATTRIBUTION, MAP_TILE_URL } from '../../lib/mapTiles';

export interface MapPoint {
  latitude: number;
  longitude: number;
  label: string;
  kind: 'destination' | 'contact';
}

/** Close enough to see the area and its roads; the reader can zoom out or in. */
const START_ZOOM = 12;
/** The standard OSM tiles go to zoom 19; 18 is still sharp on phones. */
const MAX_ZOOM = 18;

/**
 * An interactive OpenStreetMap map (Leaflet) with the destination and its emergency contacts.
 *
 * Leaflet and its stylesheet load only when this card nears the screen (#233), so the rest of the app stays light; the
 * build precaches that chunk, so the map also opens offline. Markers are drawn as vector circles, so
 * there are no marker images to fetch.
 *
 * Offline it shows the tiles this device has already viewed (service worker, `abj-map-tiles-*`); other
 * areas stay grey. Tiles are never pre-downloaded: OpenStreetMap's tile policy forbids that (lib/mapTiles.ts).
 * The wheel zooms the map only after the reader clicks into it, so scrolling the page never gets stuck.
 */
/** The map's zoom buttons in the reader's language (#169). */
export const zoomTitles = (t: (bn: string, en: string) => string) => ({
  in: t('মানচিত্র বড় করুন', 'Zoom in'),
  out: t('মানচিত্র ছোট করুন', 'Zoom out'),
});

export const DestinationMap: React.FC<{ points: MapPoint[]; label: string }> = ({ points, label }) => {
  const { t } = useLanguage();
  const online = useOnlineStatus();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const [failed, setFailed] = useState(false);
  // #233: Leaflet and its tiles wait until the map nears the screen, so they don't compete with the guide's photo.
  const [near, setNear] = useState(false);
  const key = JSON.stringify(points);

  useEffect(() => {
    const element = container.current;
    if (near || !element) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const watcher = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) setNear(true); }, { rootMargin: '300px 0px' });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [near, points.length]);

  useEffect(() => {
    if (!near) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
        if (cancelled || !container.current) return;
        const styles = getComputedStyle(container.current);
        const primary = styles.getPropertyValue('--primary').trim() || '#3f7a2b';
        // A fixed orange for contacts: it reads on both map styles and is distinct from the destination green.
        const contact = '#c2410c';

        const instance = L.map(container.current, {
          // Added below with titles in the reader's language (#169); Leaflet's own say "Zoom in" in English.
          zoomControl: false,
          scrollWheelZoom: false,
          attributionControl: true,
          maxZoom: MAX_ZOOM,
        });
        const zoom = zoomTitles(t);
        L.control.zoom({ zoomInTitle: zoom.in, zoomOutTitle: zoom.out }).addTo(instance);
        instance.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>');
        // crossOrigin makes tile answers CORS, so the service worker can store real (not opaque) copies.
        L.tileLayer(MAP_TILE_URL, { attribution: MAP_ATTRIBUTION, maxZoom: MAX_ZOOM, crossOrigin: true }).addTo(instance);

        const markers = points.map((point) =>
          L.circleMarker([point.latitude, point.longitude], {
            radius: point.kind === 'destination' ? 10 : 7,
            color: '#ffffff',
            weight: 2,
            fillColor: point.kind === 'destination' ? primary : contact,
            fillOpacity: 0.95,
          })
            .bindTooltip(point.label, { direction: 'top', offset: [0, -8] })
            .addTo(instance),
        );
        const main = points.find((p) => p.kind === 'destination') ?? points[0];
        instance.setView([main.latitude, main.longitude], START_ZOOM);
        // Contacts far from the centre (e.g. a district hospital) stay reachable: fit them, but never closer than the start.
        if (markers.length > 1) {
          const bounds = L.featureGroup(markers).getBounds();
          if (!instance.getBounds().contains(bounds)) instance.fitBounds(bounds.pad(0.2), { maxZoom: START_ZOOM });
        }
        instance.on('click focus', () => instance.scrollWheelZoom.enable());
        instance.on('mouseout blur', () => instance.scrollWheelZoom.disable());
        map.current = instance;
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // Rebuild only when the points change; `key` is their serialised form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, near]);

  // The language can change while the map is open: rename the zoom buttons in place (#169).
  useEffect(() => {
    const zoom = zoomTitles(t);
    for (const [selector, title] of [['.leaflet-control-zoom-in', zoom.in], ['.leaflet-control-zoom-out', zoom.out]] as const) {
      const button = container.current?.querySelector(selector);
      button?.setAttribute('title', title);
      button?.setAttribute('aria-label', title);
    }
  }, [t, failed, key]);

  if (points.length === 0) {
    return (
      <div className="aspect-[4/3] rounded-md border border-dashed border-surface-muted bg-muted flex items-center justify-center p-4 text-center text-sm text-muted-foreground">
        {t('এই গন্তব্যের জন্য মানচিত্রের অবস্থান এখনো যোগ করা হয়নি।', 'No map point has been added for this destination yet.')}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={container}
        role="region"
        aria-label={label}
        // `isolate` keeps Leaflet's own z-indexes (up to 1000) inside the card, under the app's menus.
        className="abj-map isolate aspect-[4/3] rounded-md border border-border bg-muted overflow-hidden"
      />
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          {t('মানচিত্র লোড করা যায়নি। পাতাটি আবার খুলে দেখুন।', 'The map could not load. Try opening the page again.')}
        </p>
      )}
      {!online && (
        <p role="status" className="text-xs text-muted-foreground">
          {t(
            'অফলাইন: এই ডিভাইসে আগে দেখা মানচিত্রের অংশগুলো দেখা যাচ্ছে; অন্য জায়গা ধূসর থাকবে।',
            'Offline: the parts of the map you viewed before are shown; other areas stay grey.',
          )}
        </p>
      )}
    </div>
  );
};
