/** FE-07: the itinerary editor keeps the server's rules and order. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dayDate, draftFrom, ITEM_KINDS, listBody, moveWithinDay, NOTES_MAX, proposalItem, readDraft, TITLE_MAX, type ItineraryItem } from './itinerary';

const workspace = readFileSync(fileURLToPath(new URL('../../../../backend/app/tours/workspace.py', import.meta.url)), 'utf8');
const item = (id: string, day: number, position: number): ItineraryItem => ({ id, day, position, kind: 'STOP', title: `Item ${id}`, destination_id: null, starts_at: '09:30:00', notes: null });

describe('itinerary editor (FE-07)', () => {
  it('uses the server item kinds and limits', () => {
    expect([...ITEM_KINDS]).toEqual([...(workspace.match(/ITEM_KINDS = \(([^)]*)\)/)?.[1] ?? '').matchAll(/"([A-Z]+)"/g)].map((m) => m[1]));
    expect(workspace).toContain(`.strip()[:${TITLE_MAX}]`);
    expect(workspace).toContain(`[:${NOTES_MAX}]`);
  });

  it('moves an item within its day only', () => {
    const items = [item('a', 1, 0), item('b', 1, 1), item('c', 2, 2)];
    expect(moveWithinDay(items, 'b', -1).map((i) => i.id)).toEqual(['b', 'a', 'c']);
    expect(moveWithinDay(items, 'b', 1).map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(moveWithinDay(items, 'a', -1).map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('sends the list in day order with times as HH:MM and no ids', () => {
    const body = listBody([item('c', 2, 0), item('a', 1, 1), { day: 1, kind: 'NOTE', title: 'New', destination_id: null, starts_at: null, notes: null }]);
    expect(body.map((i) => i.title)).toEqual(['Item a', 'New', 'Item c']);
    expect(body[0]).toEqual({ day: 1, kind: 'STOP', title: 'Item a', destination_id: null, starts_at: '09:30', notes: null });
  });

  it('checks a draft the way the server does', () => {
    expect(readDraft({ ...draftFrom(), title: 'x' }, 3)).toEqual({ field: 'title' });
    expect(readDraft({ ...draftFrom(), title: 'Lake', day: '4' }, 3)).toEqual({ field: 'day' });
    expect(readDraft({ ...draftFrom(), title: 'Lake', day: '0' }, 3)).toEqual({ field: 'day' });
    expect(readDraft({ ...draftFrom(), title: 'Lake', starts_at: '25:00' }, 3)).toEqual({ field: 'starts_at' });
    expect(readDraft({ ...draftFrom(), title: ' Lake ', day: '2', starts_at: '06:15' }, 3)).toEqual({ item: { day: 2, kind: 'STOP', title: 'Lake', destination_id: null, starts_at: '06:15', notes: null } });
  });

  it('reads a stored proposal and dates each day', () => {
    expect(proposalItem({ day: '2', kind: 'STAY', title: 'Cottage', destination_id: null, starts_at: '18:00:00', notes: null })).toMatchObject({ day: 2, kind: 'STAY', starts_at: '18:00' });
    expect(dayDate('2026-12-31', 2)).toBe('2027-01-01');
  });
});
