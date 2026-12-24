// Prerendered guide pages (#156, Platform-Foundation 19.2): each guide's name and summary are written into its
// own HTML at build time, so they show from the first bytes on a slow connection, before JavaScript,
// fonts or an API call have arrived. The app then starts as usual and replaces the boot screen.

/** Text made safe for HTML. */
export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The built index.html with one guide's name and summary in the boot screen, in both languages (boot.js
 * shows the reader's one), and the name in the title.
 */
export function guidePageHtml(indexHtml, guide) {
  const nameBn = guide.name_bn || guide.name_en;
  const nameEn = guide.name_en || guide.name_bn;
  const summaryBn = guide.summary_bn || guide.summary_en || '';
  const summaryEn = guide.summary_en || guide.summary_bn || '';
  const block =
    `<div id="boot-curtain" role="status">` +
    `<article id="boot-guide">` +
    `<h1><span lang="bn">${escapeHtml(nameBn)}</span><span lang="en">${escapeHtml(nameEn)}</span></h1>` +
    (summaryBn || summaryEn
      ? `<p><span lang="bn">${escapeHtml(summaryBn)}</span><span lang="en">${escapeHtml(summaryEn)}</span></p>`
      : '') +
    `<small><span lang="bn">লোড হচ্ছে… একটু অপেক্ষা করুন</span><span lang="en">Loading… Hang tight</span></small>` +
    `</article>`;
  // The whole curtain is replaced: its own "Loading…" line would otherwise stand next to the guide as a
  // second column (the guide block has its own loading line).
  const curtain = /<div id="boot-curtain" role="status">[\s\S]*?<\/div>/;
  if (!curtain.test(indexHtml)) throw new Error('index.html has no boot curtain to prerender into');
  return indexHtml
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(nameEn)} | ${escapeHtml(nameBn)} · Abhijatri</title>`)
    .replace(curtain, () => `${block}</div>`);
}

/** Every published guide from the API, page by page. */
export async function fetchGuides(apiBase, fetchImpl = fetch) {
  const items = [];
  let after = null;
  do {
    const url = new URL('/api/v1/destinations', apiBase);
    url.searchParams.set('limit', '50');
    if (after) url.searchParams.set('after', after);
    const response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`GET ${url.pathname} answered ${response.status}`);
    const page = await response.json();
    items.push(...page.items);
    after = page.next_cursor;
  } while (after);
  return items;
}

/** Ids are written as folder names: only plain ids, never a path. */
export const safeId = (id) => /^[A-Za-z0-9-]{1,64}$/.test(String(id));
