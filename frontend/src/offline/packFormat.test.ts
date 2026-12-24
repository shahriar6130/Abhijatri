/** H03: only packs this app can read reach the readers; the rest are kept and listed as needing an update. */
import { describe, expect, it } from 'vitest';
import type { StoredPack } from './db';
import { isReadablePack, SCHEMA_VERSION } from './packFormat';
import { splitPacks } from './packStore';

const ID = '8f055a34-606c-5f51-a471-9695b9a6a285';

const pack = (over: Record<string, unknown> = {}) => ({
  schema_version: SCHEMA_VERSION,
  destination_id: ID,
  pack_version: 3,
  content_version: 'c1',
  generated_at: '2026-11-07T04:00:00Z',
  expires_at: '2026-11-14T04:00:00Z',
  stale_after_days: 30,
  destination: { id: ID, name_bn: 'বান্দরবান', name_en: 'Bandarban' },
  guide_items: [],
  advisories: [],
  contacts: [],
  reviews: { limit: 20, count: 0, items: [] },
  ...over,
});

const record = (p: unknown, over: Partial<StoredPack> = {}) => ({
  destination_id: ID,
  pack: p,
  sha256: 's',
  size_bytes: 2048,
  downloaded_at: '2026-11-07T04:00:00Z',
  last_checked_at: null,
  update_available: false,
  ...over,
});

describe('isReadablePack', () => {
  it('accepts a pack in this format', () => {
    expect(isReadablePack(pack())).toBe(true);
  });
  it('refuses another format version, a missing part, a bad date or no pack at all', () => {
    expect(isReadablePack(pack({ schema_version: SCHEMA_VERSION + 1 }))).toBe(false);
    expect(isReadablePack(pack({ schema_version: SCHEMA_VERSION - 1 }))).toBe(false);
    expect(isReadablePack(pack({ contacts: undefined }))).toBe(false);
    expect(isReadablePack(pack({ reviews: { items: [] } }))).toBe(false);
    expect(isReadablePack(pack({ destination: { id: ID } }))).toBe(false);
    expect(isReadablePack(pack({ expires_at: 'soon' }))).toBe(false);
    expect(isReadablePack(null)).toBe(false);
    expect(isReadablePack('{}')).toBe(false);
  });
});

describe('splitPacks', () => {
  it('keeps readable packs for the readers and lists the rest with what can still be said about them', () => {
    const { readable, outdated } = splitPacks([
      record(pack()),
      record(pack({ schema_version: 0 }), { destination_id: 'old' }),
      record({ broken: true }, { destination_id: 'damaged', size_bytes: undefined as never }),
      { not: 'a pack' },
    ]);
    expect(readable.map((p) => p.destination_id)).toEqual([ID]);
    expect(outdated).toEqual([
      { destination_id: 'old', name_bn: 'বান্দরবান', name_en: 'Bandarban', size_bytes: 2048, downloaded_at: '2026-11-07T04:00:00Z' },
      { destination_id: 'damaged', name_bn: null, name_en: null, size_bytes: null, downloaded_at: '2026-11-07T04:00:00Z' },
    ]);
  });
  it('treats a pack stored under the wrong destination as needing an update', () => {
    expect(splitPacks([record(pack(), { destination_id: 'elsewhere' })]).outdated.map((p) => p.destination_id)).toEqual(['elsewhere']);
  });
});
