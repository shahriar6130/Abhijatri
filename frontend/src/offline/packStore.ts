import type { PackDocument, PackManifest } from '../types';
import { withDb, type StoreResult, type StoredPack } from './db';
import { isReadablePack } from './packFormat';

/*
 * Stored destination packs (R13; Offline-Frontend-Guideline 4.2, 5.2). Every function returns an
 * honest result and never throws (guideline 4.2 "Failure handling").
 */

/**
 * A stored pack this app version cannot read (H03): saved under an older format, or damaged. It is kept, never shown
 * as guidance, and downloaded again on the next check. Only what can be read safely is carried here.
 */
export interface OutdatedPack {
  destination_id: string;
  /** From the old pack when it still has them, so the page can say which destination it was. */
  name_bn: string | null;
  name_en: string | null;
  size_bytes: number | null;
  downloaded_at: string | null;
}

export interface StoredPacks {
  readable: StoredPack[];
  outdated: OutdatedPack[];
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);

/** Sorts raw records into packs the readers may use and packs that need an update. Pure; tested. */
export function splitPacks(records: readonly unknown[]): StoredPacks {
  const readable: StoredPack[] = [];
  const outdated: OutdatedPack[] = [];
  for (const record of records) {
    const raw = (record ?? {}) as Partial<StoredPack> & { pack?: unknown };
    const id = text(raw.destination_id);
    if (!id) continue; // not a pack record at all
    if (isReadablePack(raw.pack) && raw.pack.destination_id === id) {
      readable.push(raw as StoredPack);
      continue;
    }
    const destination = (raw.pack as { destination?: { name_bn?: unknown; name_en?: unknown } } | undefined)?.destination;
    outdated.push({
      destination_id: id,
      name_bn: text(destination?.name_bn),
      name_en: text(destination?.name_en),
      size_bytes: typeof raw.size_bytes === 'number' ? raw.size_bytes : null,
      downloaded_at: text(raw.downloaded_at),
    });
  }
  return { readable, outdated };
}

/** One pack, only if this app can read it; an outdated one reads as "not stored", so pages fall back to the network. */
export function readPack(destinationId: string): Promise<StoreResult<StoredPack | undefined>> {
  return withDb(async (db) => splitPacks([await db.get('packs', destinationId)].filter(Boolean)).readable[0]);
}

/** The packs this app can read. */
export function listPacks(): Promise<StoreResult<StoredPack[]>> {
  return withDb(async (db) => splitPacks(await db.getAll('packs')).readable);
}

/** Every stored pack, readable and outdated (the Offline packs page and the reconnect check). */
export function listStoredPacks(): Promise<StoreResult<StoredPacks>> {
  return withDb(async (db) => splitPacks(await db.getAll('packs')));
}

/**
 * Stores a verified pack. A single `put` is one transaction: the previous pack for this destination
 * stays until it commits, and stays untouched if it fails (guideline 5.2).
 */
export function savePack(pack: PackDocument, manifest: PackManifest, now: Date = new Date()): Promise<StoreResult<StoredPack>> {
  const record: StoredPack = {
    destination_id: pack.destination_id,
    pack,
    sha256: manifest.sha256,
    size_bytes: manifest.size_bytes,
    downloaded_at: now.toISOString(),
    last_checked_at: now.toISOString(),
    update_available: false,
  };
  return withDb(async (db) => {
    await db.put('packs', record);
    return record;
  });
}

/** Removes one pack only. */
export function deletePack(destinationId: string): Promise<StoreResult<void>> {
  return withDb((db) => db.delete('packs', destinationId));
}

/** Records a freshness check without touching the pack's content (guideline 5.3). */
export function markChecked(destinationId: string, updateAvailable: boolean, now: Date = new Date()): Promise<StoreResult<boolean>> {
  return withDb(async (db) => {
    const tx = db.transaction('packs', 'readwrite');
    const current = await tx.store.get(destinationId);
    if (!current) {
      await tx.done;
      return false;
    }
    await tx.store.put({ ...current, last_checked_at: now.toISOString(), update_available: updateAvailable });
    await tx.done;
    return true;
  });
}
