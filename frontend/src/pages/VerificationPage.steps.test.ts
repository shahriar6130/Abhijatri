/** #199: the identity document step moves on only when it is complete, as the server counts it. */
import { describe, expect, it } from 'vitest';
import type { VerificationCaseView } from '../types';
import { documentStillNeeds } from './VerificationPage';

const view = (document: VerificationCaseView['document'], evidence: VerificationCaseView['evidence'] = {}) => ({ document, evidence }) as VerificationCaseView;
const en = (pairs: [string, string][]) => pairs.map((pair) => pair[1]);

describe('documentStillNeeds (#199)', () => {
  it('a back photo without the front one keeps the member on the step and names the front photo', () => {
    expect(en(documentStillNeeds(view({ doc_type: 'NID', last4: '1234', expiry: null }), 'DOC_BACK'))).toEqual(['the front photo']);
  });
  it('an NID with both photos is complete', () => {
    expect(documentStillNeeds(view({ doc_type: 'NID', last4: '1234', expiry: null }, { DOC_FRONT: { id: 'f', created_at: '' } }), 'DOC_BACK')).toEqual([]);
  });
  it('a driving licence also needs its expiry date; details not saved yet are named first', () => {
    expect(en(documentStillNeeds(view({ doc_type: 'DRIVING_LICENCE', last4: '1234', expiry: null }, { DOC_FRONT: { id: 'f', created_at: '' } }), 'DOC_BACK'))).toEqual(['the expiry date']);
    expect(en(documentStillNeeds(view(null), 'DOC_BACK'))).toEqual(['saving the document details', 'the front photo']);
  });
});
