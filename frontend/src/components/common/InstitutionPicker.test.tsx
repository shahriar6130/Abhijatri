/** #201: the institution is one combobox, and "not listed" is always its last option. */
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../context/LanguageContext';
import { InstitutionPicker } from './InstitutionPicker';
import { studentStillNeeds } from '../../pages/VerificationPage';

const items = [{ id: '1', name_en: 'University of Dhaka', name_bn: 'ঢাকা বিশ্ববিদ্যালয়' }, { id: '2', name_en: 'BRAC University', name_bn: null }];
const render = (value: string, notListed = false) => renderToString(
  <LanguageProvider><InstitutionPicker id="ver-institution" items={items} value={value} notListed={notListed} onChange={() => undefined} /></LanguageProvider>,
);

describe('InstitutionPicker', () => {
  beforeEach(() => { vi.stubGlobal('document', { documentElement: { lang: '' } }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is a single combobox whose list ends with "my institution is not listed"', () => {
    const html = render('');
    expect(html.match(/<input/g)).toHaveLength(1);
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
    const options = [...html.matchAll(/role="option"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(options).toEqual(['ঢাকা বিশ্ববিদ্যালয়', 'BRAC University', 'আমার প্রতিষ্ঠান তালিকায় নেই']);
  });

  it('shows the chosen institution, or the not-listed choice, in the box', () => {
    expect(render('1')).toContain('value="ঢাকা বিশ্ববিদ্যালয়"');
    expect(render('', true)).toContain('value="আমার প্রতিষ্ঠান তালিকায় নেই"');
  });
});

describe('studentStillNeeds', () => {
  const empty = { institution_id: '', institution_other: '', study_end: '' };
  it('names every missing part, in form order', () => {
    expect(studentStillNeeds(empty, false, false).map((pair) => pair[1])).toEqual(['choose your institution', 'the month and year your studies end', 'a photo of your student ID card']);
  });
  it('asks for the typed name only after "not listed"', () => {
    expect(studentStillNeeds({ ...empty, study_end: '2027-06' }, true, true).map((pair) => pair[1])).toEqual(['type your institution name']);
    expect(studentStillNeeds({ ...empty, institution_other: 'Some College', study_end: '2027-06' }, true, true)).toEqual([]);
  });
  it('wants a whole month and year', () => {
    expect(studentStillNeeds({ ...empty, institution_id: '1', study_end: '2027-' }, false, true)).toHaveLength(1);
    expect(studentStillNeeds({ ...empty, institution_id: '1', study_end: '2027-06' }, false, true)).toEqual([]);
  });
});
