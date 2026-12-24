/** #169: the map's zoom buttons speak the reader's language. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { zoomTitles } from './DestinationMap';

describe('map zoom titles (#169)', () => {
  it('are in Bangla for a Bangla reader and English otherwise', () => {
    expect(zoomTitles((bn) => bn)).toEqual({ in: 'মানচিত্র বড় করুন', out: 'মানচিত্র ছোট করুন' });
    expect(zoomTitles((_, en) => en)).toEqual({ in: 'Zoom in', out: 'Zoom out' });
  });
  it("replace Leaflet's English control", () => {
    const source = readFileSync(fileURLToPath(new URL('./DestinationMap.tsx', import.meta.url)), 'utf8');
    expect(source).toContain('zoomControl: false');
    expect(source).toContain('L.control.zoom({ zoomInTitle: zoom.in, zoomOutTitle: zoom.out })');
  });
});
