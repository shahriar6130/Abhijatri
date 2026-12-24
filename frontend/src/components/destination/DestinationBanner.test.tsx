/** #233: the photo that is the page's largest paint loads first; the rest of the list waits. */
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../context/LanguageContext';
import { DestinationBanner, type BannerDestination } from './DestinationBanner';

const sajek: BannerDestination = {
  id: 'd1', name_bn: 'সাজেক ভ্যালি', name_en: 'Sajek Valley', region_bn: null, region_en: null, summary_bn: null, summary_en: null,
  community_rating: { average: null, count: 0 } as never, guest_feedback: { average: null, count: 0 } as never,
};

function img(props: Partial<React.ComponentProps<typeof DestinationBanner>>): string {
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  const html = renderToString(<LanguageProvider><MemoryRouter><DestinationBanner destination={sajek} {...props} /></MemoryRouter></LanguageProvider>);
  return html.match(/<img[^>]*>/)?.[0] ?? '';
}

describe('destination photo loading (#233)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('the guide page hero loads at once, with high priority', () => {
    const tag = img({});
    expect(tag).toContain('loading="eager"');
    expect(tag).toContain('fetchpriority="high"');
  });

  it('the first card on the list loads at once, with high priority', () => {
    const tag = img({ listed: { advisoryCount: 0 }, priority: true });
    expect(tag).toContain('loading="eager"');
    expect(tag).toContain('fetchpriority="high"');
  });

  it('later cards wait until they near the screen', () => {
    const tag = img({ listed: { advisoryCount: 0 } });
    expect(tag).toContain('loading="lazy"');
    expect(tag).not.toContain('fetchpriority="high"');
  });
});
