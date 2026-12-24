/** Device-local chat cache and idempotent outbox for Tours. */
import { ApiError } from '../api/client';
import { postMessage, type ChatMessage } from '../api/tours';
import { withDb, type ChatOutboxRecord, type OfflineDatabase } from './db';

/**
 * Counts the sign-out clears. A chat read or send that began before a clear must not write its answer afterwards:
 * a poll still on its way when the member signs out would otherwise put their messages back on the device (#147).
 */
let clears = 0;

/** Take this before a request whose answer will be saved, and pass it to `cacheChat`. */
export const chatEpoch = (): number => clears;

/**
 * Runs a write only if no sign-out clear happened since `since`. The check and the start of the write happen in the
 * same step, so a clear either comes first (the write is skipped) or is queued behind the write (and removes it).
 */
function writeSince<T>(since: number, work: (db: OfflineDatabase) => Promise<T>) {
  return withDb((db) => (since === clears ? work(db) : Promise.resolve(undefined)));
}

/** Keeps `userId`'s copy of a tour's messages for offline reading. Skipped when a sign-out came after `since`. */
export async function cacheChat(tourId: string, userId: string, messages: ChatMessage[], since = clears): Promise<void> {
  await writeSince(since, async (db) => {
    const transaction = db.transaction('chat_messages', 'readwrite');
    await Promise.all(messages.map((message) => transaction.store.put({
      tour_id: tourId,
      user_id: userId,
      seq: message.seq,
      message: message as unknown as Record<string, unknown>,
      cached_at: new Date().toISOString(),
    })));
    await transaction.done;
  });
}

/** `userId`'s saved copy of a tour's messages; never another member's (#147). */
export async function cachedChat(tourId: string, userId: string): Promise<ChatMessage[]> {
  const result = await withDb((db) => db.getAllFromIndex('chat_messages', 'by_tour', tourId));
  if (!result.ok) return [];
  return result.value.filter((row) => row.user_id === userId).sort((a, b) => a.seq - b.seq).map((row) => row.message as unknown as ChatMessage);
}

/** Queues a message written by `userId`. It is sent only while that member is signed in (#146). */
export async function queueChat(tourId: string, userId: string, body: string, clientMsgId = crypto.randomUUID()): Promise<ChatOutboxRecord> {
  const row: ChatOutboxRecord = { client_msg_id: clientMsgId, tour_id: tourId, user_id: userId, body, created_at: new Date().toISOString(), state: 'PENDING' };
  await withDb((db) => db.put('chat_outbox', row));
  return row;
}

/** The signed-in member's own waiting messages for a tour; another member's rows are never returned (#146). */
export async function pendingChat(tourId: string, userId: string): Promise<ChatOutboxRecord[]> {
  const result = await withDb((db) => db.getAllFromIndex('chat_outbox', 'by_tour', tourId));
  return result.ok ? result.value.filter((row) => row.user_id === userId).sort((a, b) => a.created_at.localeCompare(b.created_at)) : [];
}

/** How many messages `userId` wrote that are still waiting, in every tour: the sign-out warning counts them (#146). */
export async function waitingChatCount(userId: string): Promise<number> {
  const result = await withDb((db) => db.getAll('chat_outbox'));
  return result.ok ? result.value.filter((row) => row.user_id === userId).length : 0;
}

/**
 * Sends `userId`'s waiting messages, oldest first. Rows written by anyone else stay untouched, so a message is never
 * posted under the next person's name on a shared phone (#146). Reuses each stable client message id, so a lost
 * response cannot create a duplicate.
 */
export async function flushChatOutbox(tourId: string, userId: string): Promise<number> {
  // A sign-out during the send ends it: nothing more is sent, and no row is written back after the clear (#147).
  const since = clears;
  const rows = await pendingChat(tourId, userId);
  let sent = 0;
  for (const row of rows) {
    if (since !== clears) break;
    await writeSince(since, (db) => db.put('chat_outbox', { ...row, state: 'SENDING' }));
    try {
      const result = await postMessage(tourId, row.body, row.client_msg_id);
      await cacheChat(tourId, userId, [result.message], since);
      await withDb((db) => db.delete('chat_outbox', row.client_msg_id));
      sent += 1;
    } catch (error) {
      // The server refused this message for good (read-only, suspended, removed, too long): drop it so it
      // does not block the messages behind it, and tell the caller. Network errors, 408 and 429 stay queued.
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        await withDb((db) => db.delete('chat_outbox', row.client_msg_id));
        throw error;
      }
      await writeSince(since, (db) => db.put('chat_outbox', { ...row, state: 'FAILED', error: error instanceof Error ? error.message : 'Send failed' }));
      break;
    }
  }
  return sent;
}

/** Sign-out: tour conversations are private, so no message and no waiting message stays on the device (#147). */
export async function clearChatStores(): Promise<void> {
  // Counted before the clear starts, so an answer still on its way is not saved after it.
  clears += 1;
  await withDb(async (db) => {
    await db.clear('chat_messages');
    await db.clear('chat_outbox');
  });
}

/** A member signed in: copies and waiting messages of anyone else on this device are removed (#147). */
export async function claimChat(userId: string): Promise<void> {
  await withDb(async (db) => {
    for (const row of await db.getAll('chat_messages')) if (row.user_id !== userId) await db.delete('chat_messages', [row.tour_id, row.seq]);
    for (const row of await db.getAll('chat_outbox')) if (row.user_id !== userId) await db.delete('chat_outbox', row.client_msg_id);
  });
}
