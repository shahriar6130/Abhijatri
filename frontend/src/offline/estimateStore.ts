/**
 * The last cost estimate per destination, kept on this device for offline reading (#181, option b; FR10, US3).
 * Guests have no saved trip briefs, so without this an estimate is lost as soon as the connection goes. The copy
 * is the server's answer exactly as shown, with the request that produced it; nothing is recalculated offline.
 *
 * Copies belong to whoever made them: a guest tag ("guest:<tag>") or a member ("member:<user id>"). Each owner
 * sees only their own. A member's copies leave at sign-out, like trip briefs; a guest's stay on the device.
 * Estimates hold trip dates, group size and choices, never names, contacts or the guest secret.
 */
import type { Estimate, EstimateRequest } from '../types/planner';
import { withDb } from './db';

const KEY = 'planner_estimates';
/** One per destination; the oldest go first beyond this. */
export const KEEP_ESTIMATES = 10;

export interface KeptEstimate { owner: string; destination_id: string; estimate: Estimate; request: EstimateRequest; saved_at: string }

export const estimateOwner = (session: { kind: string; userId?: string; guestTag?: string | null }): string | null => {
  if (session.kind === 'member' && session.userId) return `member:${session.userId}`;
  if (session.kind === 'guest' && session.guestTag) return `guest:${session.guestTag}`;
  return null;
};

async function all(): Promise<KeptEstimate[]> {
  const result = await withDb((db) => db.get('meta', KEY));
  return result.ok && Array.isArray(result.value) ? (result.value as KeptEstimate[]) : [];
}

async function write(rows: KeptEstimate[]): Promise<boolean> {
  return (await withDb((db) => db.put('meta', rows, KEY))).ok;
}

/** Keeps this estimate as the owner's copy for its destination, replacing an older one. */
export async function keepEstimate(owner: string, estimate: Estimate, request: EstimateRequest, now = new Date()): Promise<boolean> {
  const destination = estimate.destination.id;
  const rows = (await all()).filter((row) => !(row.owner === owner && row.destination_id === destination));
  const mine = [{ owner, destination_id: destination, estimate, request, saved_at: now.toISOString() }, ...rows.filter((row) => row.owner === owner)].slice(0, KEEP_ESTIMATES);
  return write([...mine, ...rows.filter((row) => row.owner !== owner)]);
}

/** The owner's kept estimates, newest first. */
export async function readEstimates(owner: string): Promise<KeptEstimate[]> {
  return (await all()).filter((row) => row.owner === owner).sort((a, b) => b.saved_at.localeCompare(a.saved_at));
}

export async function readEstimate(owner: string, destinationId: string): Promise<KeptEstimate | null> {
  return (await readEstimates(owner)).find((row) => row.destination_id === destinationId) ?? null;
}

export async function forgetEstimate(owner: string, destinationId: string): Promise<void> {
  await write((await all()).filter((row) => !(row.owner === owner && row.destination_id === destinationId)));
}

/** Sign-out: members' copies leave with them; guests' copies stay. */
export async function clearMemberEstimates(): Promise<void> {
  const rows = await all();
  if (rows.some((row) => row.owner.startsWith('member:'))) await write(rows.filter((row) => !row.owner.startsWith('member:')));
}
