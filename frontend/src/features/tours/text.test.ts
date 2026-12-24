/** #148: members never see a request code such as REQUEST_NOT_ALLOWED; every code the server sends has a sentence. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { blockerText, REQUEST_BLOCKER } from './text';

const service = readFileSync(fileURLToPath(new URL('../../../../backend/app/tours/service.py', import.meta.url)), 'utf8');
const body = service.slice(service.indexOf('def request_blockers'), service.indexOf('\ndef ', service.indexOf('def request_blockers') + 10));
const serverCodes = [...new Set([...body.matchAll(/"([A-Z_]{4,})"/g)].map((m) => m[1]).filter((code) => !['OPEN', 'FULL', 'INVITE_ONLY', 'ACTIVE', 'INACTIVE', 'DECLINED'].includes(code)))];

const bn = (b: string) => b;
const en = (_: string, e: string) => e;

describe('request blockers (#148)', () => {
  it('found the codes in the server', () => expect(serverCodes.length).toBeGreaterThanOrEqual(7));

  it.each(serverCodes)('%s has a Bangla and an English sentence', (code) => {
    expect(REQUEST_BLOCKER[code]).toBeDefined();
    expect(blockerText(code, bn)).not.toContain(code);
    expect(blockerText(code, en)).not.toContain(code);
  });

  it('an unknown future code still shows a sentence, not the code', () => {
    expect(blockerText('SOMETHING_NEW', en)).not.toContain('SOMETHING_NEW');
  });
});
