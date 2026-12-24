/** #187: the open-ledger counter says what it counts, as the server counts it. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openLimitText } from './text';

const service = readFileSync(fileURLToPath(new URL('../../../../backend/app/ledgers/service.py', import.meta.url)), 'utf8');
const bn = (b: string) => b;
const en = (_b: string, e: string) => e;

describe('open-ledger counter (#187)', () => {
  it('the server counts only open standalone ledgers', () => {
    const body = service.slice(service.indexOf('def _open_count'), service.indexOf('def _new_participant'));
    expect(body).toContain('Ledger.kind == "STANDALONE"');
  });

  it('names standalone ledgers and says tour ledgers are not counted', () => {
    expect(openLimitText(bn, 0, 20, 'bn')).toBe('নিজস্ব খাতা খোলা: ০ / ২০ (ট্যুরের খাতা এই সীমায় গোনা হয় না)');
    expect(openLimitText(en, 3, 20, 'en')).toBe("Standalone ledgers open: 3 of 20 (tour ledgers don't count towards this limit)");
  });
});
