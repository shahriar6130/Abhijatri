import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../api/tours';
import { chatLines } from './chatLines';

const line = (patch: Partial<ChatMessage>): ChatMessage => ({
  seq: 1, id: 'm1', client_msg_id: null, kind: 'SYSTEM', sender: null, is_you: false, body: null, status: 'ok', edited: false,
  pinned: false, collapsed: false, seen_by: 0, created_at: '2026-12-23T04:00:00Z', ...patch,
});
const bn = (bangla: string) => bangla;
const en = (_: string, english: string) => english;

describe('chatLines (#235)', () => {
  const joined = line({ body: 'Kamal joined the tour.', body_bn: 'Kamal ট্যুরে যোগ দিয়েছেন।' });

  it("shows an automatic line in the reader's language and leaves the original alone", () => {
    expect(chatLines([joined], bn)[0].body).toBe('Kamal ট্যুরে যোগ দিয়েছেন।');
    expect(chatLines([joined], en)[0].body).toBe('Kamal joined the tour.');
    expect(joined.body).toBe('Kamal joined the tour.');
  });

  it("never changes a member's words, a removed line, or a copy saved before the server sent Bangla", () => {
    const rest = [line({ kind: 'TEXT', body: 'Rafi joined the tour.', body_bn: null }), line({ body: null, body_bn: null }), line({ body: 'The tour was cancelled.' })];
    expect(chatLines(rest, bn).map((item) => item.body)).toEqual(['Rafi joined the tour.', null, 'The tour was cancelled.']);
  });
});
