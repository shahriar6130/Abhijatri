import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DestinationSummary } from '../types';

const listAllDestinations = vi.fn<() => Promise<DestinationSummary[]>>();
vi.mock('../api/destinations', () => ({ listAllDestinations: () => listAllDestinations() }));

const { DESTINATION_LIST_FRESH_MS, forgetDestinationListForTests, peekDestinationList, sharedDestinationList, showSavedInstead } = await import(
  './useDestinationCatalog'
);

const list = (name: string) => [{ id: name, name_en: name } as DestinationSummary];

describe('sharedDestinationList (loaded once per tab)', () => {
  beforeEach(() => {
    forgetDestinationListForTests();
    listAllDestinations.mockReset();
  });

  it('asks the server once and reuses the list', async () => {
    listAllDestinations.mockResolvedValue(list('A'));
    expect(await sharedDestinationList()).toEqual(list('A'));
    expect(await sharedDestinationList()).toEqual(list('A'));
    expect(listAllDestinations).toHaveBeenCalledTimes(1);
    expect(peekDestinationList()).toEqual(list('A'));
  });

  it('shares one request between pages asking at the same moment', async () => {
    listAllDestinations.mockResolvedValue(list('A'));
    const [first, second] = await Promise.all([sharedDestinationList(), sharedDestinationList()]);
    expect(first).toBe(second);
    expect(listAllDestinations).toHaveBeenCalledTimes(1);
  });

  it('asks again when the copy is older than five minutes', async () => {
    let now = 1_000_000;
    const clock = () => now;
    listAllDestinations.mockResolvedValueOnce(list('A')).mockResolvedValueOnce(list('B'));
    await sharedDestinationList(false, clock);
    now += DESTINATION_LIST_FRESH_MS - 1;
    expect(await sharedDestinationList(false, clock)).toEqual(list('A'));
    now += 2;
    expect(await sharedDestinationList(false, clock)).toEqual(list('B'));
    expect(listAllDestinations).toHaveBeenCalledTimes(2);
  });

  it('asks again when forced ("Try again", a connection change)', async () => {
    listAllDestinations.mockResolvedValueOnce(list('A')).mockResolvedValueOnce(list('B'));
    await sharedDestinationList();
    expect(await sharedDestinationList(true)).toEqual(list('B'));
  });

  it('does not keep a failure: the next call asks again', async () => {
    listAllDestinations.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(list('A'));
    await expect(sharedDestinationList()).rejects.toThrow('down');
    expect(peekDestinationList()).toBeNull();
    expect(await sharedDestinationList()).toEqual(list('A'));
  });
});

describe('server unreachable while online (#157)', () => {
  it('shows the error view with Try again when nothing is saved and the device is online', () => {
    expect(showSavedInstead(0, true)).toBe(false);
  });
  it('shows saved guides when there are some, online or not', () => {
    expect(showSavedInstead(2, true)).toBe(true);
    expect(showSavedInstead(2, false)).toBe(true);
  });
  it('tells an offline device how to save guides', () => {
    expect(showSavedInstead(0, false)).toBe(true);
  });
});
