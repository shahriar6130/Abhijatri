/** #134: the post and edit pages at an address that is not a post id show Not found and ask the server nothing. */
import { renderToString } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../context/LanguageContext';
import { EditPostPage } from './CommunityComposer';
import { CommunityPostPage } from './CommunityPost';

function render(path: string): string {
  return renderToString(
    <LanguageProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/communities/posts/:postId" element={<CommunityPostPage />} />
          <Route path="/communities/posts/:postId/edit" element={<EditPostPage />} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

describe('post pages at a malformed address (#134)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(['/communities/posts/not-a-real-id', '/communities/posts/not-a-real-id/edit', '/communities/posts/3f2b8c1e-9d4a-4b7e-8f21'])('%s is Not found with a way back, and sends no request', (path) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    // The language provider sets <html lang>; this test runs in Node, without a page.
    vi.stubGlobal('document', { documentElement: { lang: '' } });
    const html = render(path);
    expect(html).toContain('খুঁজে পাওয়া যায়নি');
    expect(html).toContain('href="/communities"');
    expect(html).not.toContain('আবার চেষ্টা করুন');
    expect(fetch).not.toHaveBeenCalled();
  });
});
