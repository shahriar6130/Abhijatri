/**
 * Itinerary editing (FE-07, TM-F11). Organisers save the whole list with PUT (backend app/tours/workspace.py
 * `replace_itinerary`): the server keeps the list order as each item's position, so these helpers only reorder,
 * add, replace and remove items, then turn the list back into the body the server reads.
 */
export interface ItineraryItem { id: string; day: number; position: number; kind: string; title: string; destination_id: string | null; starts_at: string | null; notes: string | null }
export interface ItineraryItemInput { day: number; kind: string; title: string; destination_id: string | null; starts_at: string | null; notes: string | null }
export interface ItineraryDraft { day: string; kind: string; title: string; destination_id: string; starts_at: string; notes: string }

export const ITEM_KINDS = ['STOP', 'TRANSPORT', 'STAY', 'NOTE'] as const;
export const TITLE_MIN = 2;
export const TITLE_MAX = 120;
export const NOTES_MAX = 500;

/** Items in the order the server shows them: by day, then by position. */
export const ordered = <T extends { day: number; position: number }>(items: T[]): T[] => [...items].sort((a, b) => a.day - b.day || a.position - b.position);

export const toInput = (item: ItineraryItem | ItineraryItemInput): ItineraryItemInput => ({
  day: item.day, kind: item.kind, title: item.title, destination_id: item.destination_id || null, starts_at: item.starts_at ? item.starts_at.slice(0, 5) : null, notes: item.notes || null,
});

/** The PUT body: the list in day order, so positions follow what people saw. */
export const listBody = (items: (ItineraryItem | ItineraryItemInput)[]): ItineraryItemInput[] =>
  ordered(items.map((item, index) => ({ ...toInput(item), position: 'position' in item ? item.position : 10_000 + index })))
    .map(({ position: _position, ...rest }) => rest);

/** Moves an item up or down within its day; across a day boundary it does nothing (change the day instead). */
export function moveWithinDay(items: ItineraryItem[], id: string, direction: -1 | 1): ItineraryItem[] {
  const list = ordered(items);
  const index = list.findIndex((item) => item.id === id);
  const other = list[index + direction];
  if (index < 0 || !other || other.day !== list[index].day) return list;
  const swapped = [...list];
  swapped[index] = { ...other, position: list[index].position };
  swapped[index + direction] = { ...list[index], position: other.position };
  return swapped;
}

export const draftFrom = (item?: Partial<ItineraryItemInput>): ItineraryDraft => ({
  day: String(item?.day ?? 1), kind: item?.kind ?? 'STOP', title: item?.title ?? '', destination_id: item?.destination_id ?? '', starts_at: item?.starts_at?.slice(0, 5) ?? '', notes: item?.notes ?? '',
});

/** The draft as a server item, or the field that is wrong ("title", "day", "starts_at", "notes"). */
export function readDraft(draft: ItineraryDraft, days: number): { item: ItineraryItemInput } | { field: 'title' | 'day' | 'starts_at' | 'notes' } {
  const title = draft.title.trim();
  if (title.length < TITLE_MIN || title.length > TITLE_MAX) return { field: 'title' };
  const day = Number(draft.day);
  if (!Number.isInteger(day) || day < 1 || day > days) return { field: 'day' };
  if (draft.starts_at && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.starts_at)) return { field: 'starts_at' };
  if (draft.notes.trim().length > NOTES_MAX) return { field: 'notes' };
  return { item: { day, kind: (ITEM_KINDS as readonly string[]).includes(draft.kind) ? draft.kind : 'STOP', title, destination_id: draft.destination_id || null, starts_at: draft.starts_at || null, notes: draft.notes.trim() || null } };
}

/** A suggestion's proposal as the server stores it: every value is a string or null. */
export function proposalItem(proposal: Record<string, string | null>): ItineraryItemInput {
  return { day: Number(proposal.day) || 1, kind: proposal.kind || 'STOP', title: proposal.title || '', destination_id: proposal.destination_id || null, starts_at: proposal.starts_at ? proposal.starts_at.slice(0, 5) : null, notes: proposal.notes || null };
}

/** The calendar date of day n of the tour, as yyyy-mm-dd. */
export function dayDate(startDate: string, day: number): string {
  const [year, month, date] = startDate.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, date + day - 1));
  return value.toISOString().slice(0, 10);
}
