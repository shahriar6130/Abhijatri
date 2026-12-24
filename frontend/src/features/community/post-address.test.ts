/** #134: a post address that is not a UUID is Not found at once, with no request to the server. */
import { describe, expect, it } from 'vitest';
import { isUuid } from './logic';

describe('isUuid (#134)', () => {
  it('accepts the ids the server hands out', () => {
    expect(isUuid('3f2b8c1e-9d4a-4b7e-8f21-0c5d6e7a8b90')).toBe(true);
    expect(isUuid('3F2B8C1E-9D4A-4B7E-8F21-0C5D6E7A8B90')).toBe(true);
  });

  it.each(['not-a-real-id', '', '3f2b8c1e-9d4a-4b7e-8f21', '3f2b8c1e-9d4a-4b7e-8f21-0c5d6e7a8b90x', '3f2b8c1e9d4a4b7e8f210c5d6e7a8b90', '../edit'])('refuses %j', (value) => {
    expect(isUuid(value)).toBe(false);
  });
});
