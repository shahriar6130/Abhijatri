/** #146: on a shared phone, a chat message written offline is only ever sent by the member who wrote it. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB_NAME, resetDbForTests } from './db';

const posted: { tour: string; body: string; as: string }[] = [];
let signedIn = 'imran';
vi.mock('../api/tours', () => ({
  postMessage: vi.fn(async (tour: string, body: string, clientMsgId: string) => {
    posted.push({ tour, body, as: signedIn });
    return { message: { seq: posted.length, body, client_msg_id: clientMsgId, created_at: '2027-01-21T08:00:00Z' } };
  }),
}));

const { flushChatOutbox, pendingChat, queueChat, waitingChatCount } = await import('./tourChat');

beforeEach(() => { posted.length = 0; signedIn = 'imran'; });
afterEach(async () => {
  await resetDbForTests();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
});

describe('tour chat outbox with two accounts on one device (#146)', () => {
  it("never sends Imran's waiting message while Jannat is signed in", async () => {
    await queueChat('T-1', 'imran', 'Meet at the jetty at 6');
    signedIn = 'jannat';
    expect(await flushChatOutbox('T-1', 'jannat')).toBe(0);
    expect(posted).toEqual([]);
    expect(await pendingChat('T-1', 'jannat')).toEqual([]);
    expect(await waitingChatCount('jannat')).toBe(0);
  });

  it('sends it as Imran when Imran signs in again', async () => {
    await queueChat('T-1', 'imran', 'Meet at the jetty at 6');
    expect(await waitingChatCount('imran')).toBe(1);
    signedIn = 'imran';
    expect(await flushChatOutbox('T-1', 'imran')).toBe(1);
    expect(posted).toEqual([{ tour: 'T-1', body: 'Meet at the jetty at 6', as: 'imran' }]);
    expect(await waitingChatCount('imran')).toBe(0);
  });

  it("sends only the signed-in member's rows when both have messages waiting", async () => {
    await queueChat('T-1', 'imran', 'from imran');
    await queueChat('T-1', 'jannat', 'from jannat');
    signedIn = 'jannat';
    await flushChatOutbox('T-1', 'jannat');
    expect(posted.map((p) => p.body)).toEqual(['from jannat']);
    expect((await pendingChat('T-1', 'imran')).map((row) => row.body)).toEqual(['from imran']);
  });
});
