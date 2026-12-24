/** #221: someone deciding to join sees money, departure, size, deadline, style and advisories. */
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TourWorkspace } from '../../api/tours';
import { LanguageProvider } from '../../context/LanguageContext';
import { TourAtAGlance } from './AtAGlance';

const text = (tour: Partial<TourWorkspace>) => renderToString(<LanguageProvider><MemoryRouter><TourAtAGlance tour={{ ...base, ...tour } as TourWorkspace} /></MemoryRouter></LanguageProvider>)
  .replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

const base = {
  public_id: 'TR-0001', lifecycle: 'RECRUITING', start_date: '2027-01-21', end_date: '2027-01-23', recruit_deadline: '2027-01-16T18:00:00Z',
  destinations: [{ id: 'd1', name_bn: 'সিলেট', name_en: 'Sylhet' }], members: { approved: 1, minimum: 2, maximum: 4 },
  budget: { min: 1500, max: 2500, basis: 'PER_PERSON_PER_DAY' }, budget_includes: ['TRANSPORT', 'STAY'], departure_city: 'Dhaka',
  style: 'BUDGET', pace: 'RELAXED', transport: 'BUS', activities: ['HIKING'],
  advisories: [{ destination_id: 'd1', severity: 'CAUTION', title_bn: 'পাহাড়ি ঢল', title_en: 'Flash floods', valid_until: '2027-01-31' }],
} as Partial<TourWorkspace>;

describe('TourAtAGlance (#221)', () => {
  beforeEach(() => { vi.stubGlobal('document', { documentElement: { lang: '' } }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows departure, budget and its basis, size with the minimum, deadline, style and the advisory', () => {
    const shown = text({});
    for (const part of ['যাত্রা শুরু Dhaka', '৳১,৫০০ – ৳২,৫০০', 'জনপ্রতি দৈনিক', 'এতে আছে: যাতায়াত, থাকা', '২ থেকে ৪ জন, ১ জন যোগ দিয়েছেন',
      'ন্যূনতম ২ জন না হলে ট্যুর বাতিল হয়', 'অনুরোধের শেষ সময়', 'কম খরচে · ধীরে-সুস্থে · বাস', 'সতর্কতা', 'সিলেট', 'পাহাড়ি ঢল', 'গাইডে দেখুন']) {
      expect(shown, part).toContain(part);
    }
  });

  it('leaves out what the organiser did not set, and the deadline once requests are over', () => {
    const shown = text({ budget: { min: null, max: null }, departure_city: null, style: null, pace: null, transport: null, activities: [], advisories: [], lifecycle: 'CONFIRMED' });
    for (const part of ['যাত্রা শুরু', 'বাজেট', 'অনুরোধের শেষ সময়', 'ধরন', 'যা করা হবে', 'সতর্কতা']) expect(shown, part).not.toContain(part);
    expect(shown).toContain('দলের আকার');
  });
});
