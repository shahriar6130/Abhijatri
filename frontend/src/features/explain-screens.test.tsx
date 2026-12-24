/** What people read on the screens of #200, #208, #210 and #222, drawn from data shaped like the API's. */
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import type { JoinRequestView } from '../api/tours';
import type { Post, SharePreview } from '../api/community';
import { DecisionDetails } from '../components/common/DecisionDetails';
import { PhoneField } from '../components/common/PhoneField';
import { LanguageProvider } from '../context/LanguageContext';
import type { DecisionAbout } from '../types';
import { formatRelative } from '../utils/format';
import { SharePreviewCard } from './community/CommunityPages';
import { StatusBanner } from './community/components';
import { RequestCard } from './tours/RequestCard';

const read = (node: ReactElement) =>
  renderToString(<LanguageProvider><MemoryRouter>{node}</MemoryRouter></LanguageProvider>)
    .replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const SPAM = { code: 'spam', bn: 'স্প্যাম', en: 'Spam' };

beforeEach(() => { vi.stubGlobal('document', { documentElement: { lang: '' } }); });

describe('why a post was decided on (#208)', () => {
  const about = (extra: Partial<DecisionAbout> = {}): DecisionAbout => ({
    subject: { kind: 'POST', post_id: 'p', post_title: 'Carry cash', community: null }, decision: 'REJECT', reason: SPAM, note: 'Try the food group.', ...extra,
  });
  it('shows the title, the reason and the note, and never the reason twice', () => {
    expect(read(<DecisionDetails about={about()} />)).toBe('পোস্ট: “Carry cash” কারণ: স্প্যাম মডারেটরের নোট: Try the food group.');
    expect(read(<DecisionDetails about={about()} said="প্রকাশ করেননি। কারণ: স্প্যাম।" />)).not.toContain('কারণ');
  });
  it('a reply names the post it was under, an erased title is left out, and publishing needs no reason', () => {
    const subject = { ...about().subject, kind: 'REPLY' as const };
    expect(read(<DecisionDetails about={about({ subject })} />)).toContain('যে পোস্টে উত্তর দিয়েছিলেন: “Carry cash”');
    expect(read(<DecisionDetails about={about({ subject: { ...subject, post_title: null }, note: null })} />)).toBe('কারণ: স্প্যাম');
    expect(read(<DecisionDetails about={about({ decision: 'PUBLISH', note: null })} />)).toBe('পোস্ট: “Carry cash”');
    expect(read(<DecisionDetails about={about({ decision: 'PUBLISH', note: null, subject: { ...subject, post_title: null } })} />)).toBe('');
  });
  it('the author reads it on the post itself', () => {
    const post = { author: { is_you: true }, status: 'REJECTED', decision: { decision: 'REJECT', reason_code: 'spam', reason: SPAM, note: null, decided_at: '', appeal_until: null } } as unknown as Post;
    expect(read(<StatusBanner post={post} />)).toBe('প্রকাশ করা হয়নি। কারণ: স্প্যাম');
  });
});

describe('what a share link opens (#210)', () => {
  it('names the community, its owner and its size', () => {
    const preview: SharePreview = {
      name_bn: 'পাহাড়ি দল', name_en: 'Weekend hikers', description_bn: null, description_en: 'Slow walks.', destination: { name_bn: 'সাজেক', name_en: 'Sajek' },
      member_count: 12, owner: { display_name: 'Asha', verified_member: true }, my_status: null,
    };
    expect(read(<SharePreviewCard preview={preview} />)).toBe('পাহাড়ি দল Weekend hikers Slow walks. গন্তব্য সাজেক সদস্য ১২ মালিক Asha ভেরিফায়েড মেম্বার');
    expect(read(<SharePreviewCard preview={{ ...preview, owner: { display_name: 'Asha', verified_member: false } }} />)).not.toContain('ভেরিফায়েড');
  });
});

describe('who is asking to join a tour (#222)', () => {
  const request = (extra: Partial<JoinRequestView> = {}): JoinRequestView => ({
    id: 'r', first_name: 'Nadia', verified: true, age_band: '25-34', gender: null, home_division: null, shared_communities: [], answer: 'I hike often', message: null, seats: 2,
    companions: [{ first_name: 'Rafi', age_band: '6-12', relationship: 'Son' }], completed_tours: 3, created_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    match: { score: null, factors_used: 0, factors_total: 0, reasons: [] }, can_be_approved: true, problem: null, ...extra,
  });
  it('shows what the organiser needs and nothing that was withheld', () => {
    const seen = read(<RequestCard request={request()} question="Have you hiked?">buttons</RequestCard>);
    for (const words of ['Nadia', 'যাচাইকৃত সদস্য', 'আপনার উত্তরের অপেক্ষায়', 'বয়স ২৫-৩৪', '২টি আসন', 'সম্পন্ন ট্যুর: ৩', 'Rafi (Son, ৬–১২ বছর)', 'Have you hiked? I hike often', 'buttons']) expect(seen).toContain(words);
    expect(seen).toMatch(/২ ঘ[ণন]্টা আগে/); // the spelling comes from the runtime's language data and differs between Node versions
    for (const words of ['null', 'বিভাগ', 'আপনারা দুজনেই']) expect(seen).not.toContain(words);
  });
  it('adds the division, gender and shared communities when they are given, and says why it is blocked', () => {
    const seen = read(<RequestCard request={request({ verified: false, gender: 'FEMALE', home_division: 'Sylhet', shared_communities: [{ slug: 's', name_bn: null, name_en: 'Slow walkers' }], can_be_approved: false, problem: 'LOST_VERIFICATION' })}>x</RequestCard>);
    for (const words of ['নারী', 'সিলেট বিভাগ', 'Slow walkers', 'তিনি এখন আর যাচাইকৃত সদস্য নন।']) expect(seen).toContain(words);
    expect(seen).not.toContain(' যাচাইকৃত সদস্য আপনার উত্তরের');
  });
});

describe('small helpers', () => {
  it('the phone box says a wrong prefix at once and lists other countries as not ready', () => {
    const seen = read(<PhoneField id="p" label="মোবাইল" value={{ country: 'BD', local: '012' }} onChange={() => undefined} bangladeshOnly />);
    expect(seen).toContain('013 থেকে 019');
    expect(seen).toContain('+91 ভারত (শিগগিরই)');
  });
  it('relative time', () => {
    const now = new Date('2026-12-23T12:00:00Z');
    const ago = (minutes: number) => formatRelative(new Date(now.getTime() - minutes * 60_000).toISOString(), 'en', now);
    expect([ago(-3), ago(0), ago(1), ago(125), ago(3 * 1440), ago(20 * 1440)]).toEqual(['just now', 'just now', '1 minute ago', '2 hours ago', '3 days ago', '3 Dec 2026']);
    expect(formatRelative('nonsense', 'en', now)).toBe('');
  });
});
