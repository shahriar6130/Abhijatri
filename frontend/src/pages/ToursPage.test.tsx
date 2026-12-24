/**
 * FE-15: tour screens. Server rendering shows what a screen draws from given data (effects do not run), so these
 * check the presentational pieces with real-looking data and that every tour page renders without a crash.
 */
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { LanguageProvider } from '../context/LanguageContext';
import { SessionProvider } from '../context/SessionContext';
import type { TourWorkspace } from '../api/tours';
import {
  CreateTourPage, FindPeoplePage, FindToursPage, ItineraryItemForm, KeyChanges, TourDetailPage, TourInvitationsPage, TourLabels,
  TourPreferencesPage, TourRequestsPage, ToursPage, otherEmergencyNumbers,
} from './ToursPage';
import { draftFrom } from '../features/tours/itinerary';

const render = (node: ReactElement, path = '/tours') => renderToString(<LanguageProvider><MemoryRouter initialEntries={[path]}>{node}</MemoryRouter></LanguageProvider>);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

const tour = (extra: Partial<TourWorkspace>) => ({
  public_id: 'TR-0001', title: 'Sajek weekend', is_member: true, your_role: 'TOURMATE', destinations: [{ id: 'd1', name_bn: 'সাজেক', name_en: 'Sajek' }],
  changes: [], change_window_until: null, ...extra,
}) as unknown as TourWorkspace;

const change = { kind: 'key_details', key_change: true, before: { start_date: '2027-01-21', policy: 'OPEN' }, after: { start_date: '2027-01-24', policy: 'WOMEN' }, at: '2026-12-22T06:00:00Z' };

describe('tour screens (FE-15)', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { documentElement: { lang: '' } });
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('labels read as words and the at-risk code is not shown as a chip', () => {
    expect(text(render(<TourLabels labels={['STARTS_IN_3', 'AT_RISK']} />))).toContain('৩ দিন পর শুরু');
    expect(text(render(<TourLabels labels={['AT_RISK']} />)).trim()).toBe('');
  });

  it('a member sees the key changes and until when they may leave without a mark', () => {
    const html = text(render(<KeyChanges tour={tour({ changes: [change], change_window_until: '2026-12-25T06:00:00Z' })} />));
    expect(html).toContain('ট্যুরের মূল তথ্য বদলেছে');
    expect(html).toContain('শুরুর তারিখ: ২১ জানু, ২০২৭ → ২৪ জানু, ২০২৭');
    expect(html).toContain('কারা যেতে পারবেন: সবার জন্য খোলা → শুধু নারী');
    expect(html).toContain('কোনো দাগ ছাড়াই ট্যুর ছেড়ে যেতে পারবেন');
    expect(html).not.toMatch(/WOMEN|start_date/);
  });

  it('the creator is not told to leave, and nothing shows without changes', () => {
    expect(text(render(<KeyChanges tour={tour({ your_role: 'CREATOR', changes: [change], change_window_until: '2026-12-25T06:00:00Z' })} />))).not.toContain('ছেড়ে যেতে');
    expect(render(<KeyChanges tour={tour({})} />)).toBe('');
  });

  it('the itinerary form offers every tour day with its date, the four kinds and the tour destinations', () => {
    const html = text(render(<ItineraryItemForm days={3} dayName={(day) => `দিন ${day}`} destinations={tour({}).destinations} initial={draftFrom()} submit="যোগ করুন" busy={false} onSubmit={() => undefined} onCancel={() => undefined} />));
    for (const word of ['দিন 1', 'দিন 3', 'গন্তব্য', 'যাতায়াত', 'থাকা', 'নোট', 'সাজেক', 'যোগ করুন', 'বাতিল']) expect(html).toContain(word);
    expect(html).not.toContain('দিন 4');
  });

  it.each<[string, () => ReactElement, string]>([
    ['dashboard', () => <ToursPage />, '/tours'],
    ['find tours', () => <FindToursPage />, '/tours/find'],
    ['create', () => <CreateTourPage />, '/tours/new'],
    ['tour', () => <TourDetailPage />, '/tours/TR-0001'],
    ['preferences', () => <TourPreferencesPage />, '/tours/preferences'],
    ['find people', () => <FindPeoplePage />, '/tours/find/people'],
    ['requests', () => <TourRequestsPage />, '/tours/requests'],
    ['invitations', () => <TourInvitationsPage />, '/tours/invitations'],
  ])('the %s page renders while it waits for the server', (_name, page, path) => {
    const html = render(<SessionProvider>{page()}</SessionProvider>, path);
    expect(html.length).toBeGreaterThan(0);
    expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
  });
});

describe('Safety tab numbers (#224)', () => {
  it('999 is left to its own button, and a number given twice shows once', () => {
    const contacts = [
      { name_bn: 'জাতীয় জরুরি সেবা', name_en: 'National emergency service', phone: '999', kind: 'EMERGENCY' },
      { name_bn: 'জাতীয় জরুরি সেবা ৯৯৯', name_en: 'National Emergency Service 999 (police, fire, ambulance)', phone: '999', kind: 'EMERGENCY' },
      { name_bn: 'ট্যুরিস্ট পুলিশ', name_en: 'Tourist Police', phone: '01320-222222', kind: 'POLICE' },
      { name_bn: 'ট্যুরিস্ট পুলিশ (সাজেক)', name_en: 'Tourist Police (Sajek)', phone: '01320222222', kind: 'POLICE' },
      { name_bn: 'স্বাস্থ্য বাতায়ন', name_en: 'Health line', phone: '16263', kind: 'HEALTH' },
    ];
    expect(otherEmergencyNumbers(contacts).map((item) => item.name_en)).toEqual(['Tourist Police', 'Health line']);
  });
});
