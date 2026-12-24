/** #207: the document step's one "Save and continue" says exactly what it still needs. */
import { describe, expect, it } from 'vitest';
import { documentFormNeeds } from './VerificationPage';

const en = (pairs: [string, string][]) => pairs.map((pair) => pair[1]);
const form = (doc_type: string, doc_number = '', doc_expiry = '') => ({ doc_type, doc_number, doc_expiry });
const sentAt = { created_at: '2026-12-22T00:00:00Z', id: 'x' };

describe('documentFormNeeds', () => {
  it('a new NID needs the number and both photos', () => {
    expect(en(documentFormNeeds(form('NID'), null, {}, {}))).toEqual(['the full document number', 'the front photo', 'the back photo']);
  });
  it('photos picked in this visit count, before they are sent', () => {
    expect(documentFormNeeds(form('NID', '1234567890'), null, {}, { DOC_FRONT: 1, DOC_BACK: 1 })).toEqual([]);
  });
  it('a saved document does not ask for the number again', () => {
    const saved = { doc_type: 'NID' as const, last4: '7890', expiry: null };
    expect(en(documentFormNeeds(form('NID'), saved, { DOC_FRONT: sentAt }, {}))).toEqual(['the back photo']);
    expect(documentFormNeeds(form('NID'), saved, { DOC_FRONT: sentAt, DOC_BACK: sentAt }, {})).toEqual([]);
  });
  it('a new type needs the number and new photos, because the server drops the old ones', () => {
    const saved = { doc_type: 'NID' as const, last4: '7890', expiry: null };
    expect(en(documentFormNeeds(form('PASSPORT'), saved, { DOC_FRONT: sentAt, DOC_BACK: sentAt }, {}))).toEqual(['the full document number', 'the expiry date', 'the front photo']);
  });
  it('a passport has no back photo; a changed expiry needs the number again', () => {
    const saved = { doc_type: 'PASSPORT' as const, last4: '4567', expiry: '2030-01-01' };
    expect(documentFormNeeds(form('PASSPORT', '', '2030-01-01'), saved, { DOC_FRONT: sentAt }, {})).toEqual([]);
    expect(en(documentFormNeeds(form('PASSPORT', '', '2031-01-01'), saved, { DOC_FRONT: sentAt }, {}))).toEqual(['the full document number']);
  });
});
