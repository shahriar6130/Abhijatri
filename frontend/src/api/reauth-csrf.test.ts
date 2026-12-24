/** #136: the CSRF token rotated by /auth/reauth replaces the cached one, so deleting sends exactly one request. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetCsrfToken } from './auth';
import { confirmPassword, deleteMyAccount } from './community';

type Call = [string, RequestInit];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const csrfHeader = (call: Call) => (call[1].headers as Record<string, string>)['X-CSRF-Token'];

let fetchMock: ReturnType<typeof vi.fn>;
const calls = () => fetchMock.mock.calls as unknown as Call[];

beforeEach(() => {
  forgetCsrfToken();
  vi.stubGlobal('document', { documentElement: { lang: 'en' } });
  fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/csrf')) return json({ csrf_token: 'old.token' });
    if (url.endsWith('/auth/reauth')) return json({ status: 'ok', csrf_token: 'rotated.token' });
    if (url.endsWith('/me/deletion')) {
      const token = (init.headers as Record<string, string>)['X-CSRF-Token'];
      return token === 'rotated.token' ? json({ status: 'deleted' }) : json({ error: { code: 'CSRF_INVALID', message: 'x', request_id: 'r', field_errors: [] } }, 403);
    }
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('reauth then delete (#136)', () => {
  it('uses the rotated token: one deletion request, answered 200', async () => {
    await confirmPassword('Passw0rdTest99');
    await expect(deleteMyAccount()).resolves.toEqual({ status: 'deleted' });
    const deletions = calls().filter(([url]) => url.endsWith('/me/deletion'));
    expect(deletions).toHaveLength(1);
    expect(csrfHeader(deletions[0])).toBe('rotated.token');
    expect(calls().filter(([url]) => url.endsWith('/auth/csrf'))).toHaveLength(1); // only before reauth
  });
});
