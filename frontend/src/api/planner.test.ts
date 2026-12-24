/** #259: a malformed estimate response is a server error, never a crashed page. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, httpFailureMessage } from './client';
import { createEstimate, isEstimate } from './planner';

afterEach(() => vi.unstubAllGlobals());

const range = { low: 1, expected: 2, high: 3 };
const good = {
  destination: { id: 'd1', name: { bn: '', en: '' } },
  trip: { days: 2 },
  lines: [],
  display_total: range,
  display_per_person: range,
  confidence: { label: 'High', score: '0.9', text: { bn: '', en: '' } },
  assumptions: [],
  warnings: [],
  no_data: [],
};
const answer = (body: string, type = 'application/json') => vi.fn(async () => new Response(body, { status: 200, headers: { 'Content-Type': type } }));
const request = { destination_id: 'd1', start_date: '2027-01-14' } as never;

describe('createEstimate response check (#259)', () => {
  it('accepts a complete estimate', async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'en' } });
    vi.stubGlobal('fetch', answer(JSON.stringify(good)));
    expect((await createEstimate(request)).destination.id).toBe('d1');
  });

  it.each([
    ['lines null', { ...good, lines: null }],
    ['total missing', { ...good, display_total: {} }],
    ['no destination', { ...good, destination: undefined }],
    ['not an object', []],
  ])('turns %s into a server error with the usual sentence', async (_name, body) => {
    vi.stubGlobal('document', { documentElement: { lang: 'en' } });
    vi.stubGlobal('fetch', answer(JSON.stringify(body)));
    const failure = await createEstimate(request).then(() => null, (e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).code).toBe('INVALID_RESPONSE');
    expect((failure as ApiError).message).toBe(httpFailureMessage(500, 'en'));
  });

  it('treats a 200 that is not JSON the same way', async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'bn' } });
    vi.stubGlobal('fetch', answer('<html>hello</html>', 'text/html'));
    const failure = await createEstimate(request).then(() => null, (e: unknown) => e);
    expect((failure as ApiError).code).toBe('INVALID_RESPONSE');
  });

  it('isEstimate rejects partial objects', () => {
    expect(isEstimate(good)).toBe(true);
    expect(isEstimate({ ...good, confidence: null })).toBe(false);
  });
});
