/** #132: a failed photo upload after the post is saved names the photo, and Retry sends only what is missing. */
import { describe, expect, it, vi } from 'vitest';
import { uploadPhotos, type PhotoCalls, type UploadPhoto } from './composer';

const photo = (key: string): UploadPhoto => ({ key, file: { type: 'image/jpeg', size: 10 }, alt: `photo ${key}` });
const PHOTOS = [photo('a'), photo('b'), photo('c')];

function calls(failing: Set<string>): PhotoCalls & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    intent: vi.fn(async (p: UploadPhoto) => { log.push(`intent:${p.key}`); return { media_id: `m-${p.key}`, upload_url: `https://upload/${p.key}` }; }),
    put: vi.fn(async (_url: string, p: UploadPhoto) => { log.push(`put:${p.key}`); return failing.has(p.key) ? { ok: false, status: 503 } : { ok: true, status: 200 }; }),
    complete: vi.fn(async (mediaId: string) => { log.push(`complete:${mediaId}`); }),
  };
}

describe('uploadPhotos (#132)', () => {
  it('sends every photo in order when nothing fails', async () => {
    const api = calls(new Set());
    expect(await uploadPhotos(PHOTOS, [], api)).toEqual({ sent: ['a', 'b', 'c'], failed: null });
    expect(api.log).toEqual(['intent:a', 'put:a', 'complete:m-a', 'intent:b', 'put:b', 'complete:m-b', 'intent:c', 'put:c', 'complete:m-c']);
  });

  it('stops at the failed photo and names it by its number', async () => {
    const api = calls(new Set(['b']));
    expect(await uploadPhotos(PHOTOS, [], api)).toEqual({ sent: ['a'], failed: 2 });
    expect(api.log).not.toContain('intent:c');
    expect(api.complete).toHaveBeenCalledTimes(1);
  });

  it('a retry sends only the photos not yet attached, to the same post', async () => {
    const first = await uploadPhotos(PHOTOS, [], calls(new Set(['b'])));
    const retry = calls(new Set());
    expect(await uploadPhotos(PHOTOS, first.sent, retry)).toEqual({ sent: ['a', 'b', 'c'], failed: null });
    expect(retry.log.filter((entry) => entry.startsWith('intent'))).toEqual(['intent:b', 'intent:c']);
  });

  it('takes off a photo whose upload failed, so it does not use up the limit of three', async () => {
    const api = { ...calls(new Set(['b'])), remove: vi.fn(async () => undefined) };
    await uploadPhotos(PHOTOS, [], api);
    expect(api.remove).toHaveBeenCalledWith('m-b');
    expect(api.remove).toHaveBeenCalledTimes(1);
  });

  it('a failed clean-up still reports the photo, not a new error', async () => {
    const api = { ...calls(new Set(['a'])), remove: vi.fn(async () => { throw new TypeError('Failed to fetch'); }) };
    expect(await uploadPhotos(PHOTOS, [], api)).toEqual({ sent: [], failed: 1 });
  });

  it('tells the intent call when it is a retry, so a new upload address is asked for', async () => {
    const api = calls(new Set());
    await uploadPhotos(PHOTOS.slice(0, 1), [], api);
    await uploadPhotos(PHOTOS.slice(0, 2), ['a'], api, undefined, true);
    expect(vi.mocked(api.intent).mock.calls.map(([p, retry]) => `${p.key}:${retry}`)).toEqual(['a:false', 'b:true']);
  });

  it('a thrown network error counts as a failure of that photo, not of the post', async () => {
    const api = calls(new Set());
    api.intent = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    expect(await uploadPhotos(PHOTOS, [], api)).toEqual({ sent: [], failed: 1 });
  });
});
