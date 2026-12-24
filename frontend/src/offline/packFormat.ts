import type { PackDocument } from '../types';

/*
 * Whether this app can read a pack (H03; PF 18.4; Offline-Frontend-Guideline 5.2). Used twice: before a downloaded
 * pack is stored, and on every read of a stored one. A pack stored by an older app version, under an older format,
 * or damaged on the device is never shown as guidance: it is listed as "needs an update" and the reconnect check
 * downloads it again (freshness.ts). Nothing here deletes it; only a clear server answer does (guideline 2, rule 10).
 */

/** The pack format this app understands (API.md 5.23 `schema_version`; backend `PACK_SCHEMA_VERSION`). */
export const SCHEMA_VERSION = 1;

const isText = (value: unknown): value is string => typeof value === 'string';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every field the pack readers rely on (packAdapter, PackBanner, the review feed, the Offline packs page). */
export function isReadablePack(pack: unknown): pack is PackDocument {
  if (!isRecord(pack) || pack.schema_version !== SCHEMA_VERSION) return false;
  const { destination, reviews } = pack;
  return (
    isText(pack.destination_id) &&
    typeof pack.pack_version === 'number' &&
    isText(pack.content_version) &&
    isText(pack.generated_at) &&
    isText(pack.expires_at) &&
    !Number.isNaN(Date.parse(pack.expires_at)) &&
    typeof pack.stale_after_days === 'number' &&
    isRecord(destination) &&
    isText(destination.name_bn) &&
    isText(destination.name_en) &&
    Array.isArray(pack.guide_items) &&
    Array.isArray(pack.advisories) &&
    Array.isArray(pack.contacts) &&
    isRecord(reviews) &&
    Array.isArray(reviews.items) &&
    typeof reviews.count === 'number'
  );
}
