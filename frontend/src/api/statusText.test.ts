/** #161: an answer without the API's error body never shows the HTTP status text. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, httpFailureMessage } from './client';
import { sendFailureText } from '../components/reviews/draftText';

afterEach(() => vi.unstubAllGlobals());

const htmlError = () => new Response('<html>Internal Server Error</html>', { status: 500, statusText: 'Internal Server Error', headers: { 'Content-Type': 'text/html' } });

describe('no HTTP status text (#161)', () => {
  it.each(['bn', 'en'] as const)('a 500 page reads as a sentence in %s', async (lang) => {
    vi.stubGlobal('document', { documentElement: { lang } });
    vi.stubGlobal('fetch', vi.fn(async () => htmlError()));
    const failure: Error = await apiRequest('/api/v1/reviews/guest', { method: 'POST', body: {} }).then(() => new Error('no failure'), (e: Error) => e);
    expect(failure.message).not.toContain('Internal Server Error');
    expect(failure.message).toBe(httpFailureMessage(500, lang));
  });

  it('the review form says the server had a problem and the draft is kept', () => {
    const t = (bn: string) => bn;
    const text = sendFailureText({ code: 'HTTP_500', message: httpFailureMessage(500, 'bn') } as never, t, 'bn', null);
    expect(text).not.toMatch(/Internal Server Error|HTTP/);
    expect(text).toContain('সার্ভারে একটি সমস্যা হয়েছে');
    expect(text).toContain('খসড়া');
  });
});
