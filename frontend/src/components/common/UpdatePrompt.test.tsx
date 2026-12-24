/** #231: the first-visit "ready for offline use" note only informs; the new-version prompt keeps its buttons. */
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../context/LanguageContext';

const state = { needRefresh: false, offlineReady: false };
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({ needRefresh: [state.needRefresh, () => undefined], offlineReady: [state.offlineReady, () => undefined], updateServiceWorker: () => undefined }),
}));
const { UpdatePrompt } = await import('./UpdatePrompt');
const render = () => renderToString(<LanguageProvider><UpdatePrompt /></LanguageProvider>);

describe('UpdatePrompt', () => {
  beforeEach(() => { vi.stubGlobal('document', { documentElement: { lang: '' } }); });
  afterEach(() => { vi.unstubAllGlobals(); state.needRefresh = false; state.offlineReady = false; });

  it('the offline-ready note lets taps through and has no button, so it is never a Tab stop (#231)', () => {
    state.offlineReady = true;
    const html = render();
    expect(html).toContain('role="status"');
    expect(html).toMatch(/^<div role="status"[^>]*class="pointer-events-none /);
    expect(html).not.toContain('<button');
  });

  it('a new version still offers Reload and Later', () => {
    state.needRefresh = true;
    const html = render();
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).not.toMatch(/^<div role="status"[^>]*class="pointer-events-none /);
  });

  it('shows nothing when there is nothing to say', () => {
    expect(render()).toBe('');
  });
});
