import { chromium, B, people, ctxOpts, prefs, session, shot } from './lib23.mjs';
const br = await chromium.launch(); const T = people.TOUR;
for (const [who, lang] of [['VER', 'en'], ['VER', 'bn']]) { const c = await br.newContext({ ...ctxOpts('390x844'), storageState: await session(br, who) }); await prefs(c, lang, 'light'); const p = await c.newPage();
  for (const q of ['Sajek', 'সাজেক', 'sajek valley', 'খাগড়াছড়ি']) { await p.goto(B + '/tours/find'); await p.waitForTimeout(1200); const reqs = []; p.on('request', r => { if (r.url().includes('/tours/search')) reqs.push(decodeURIComponent(new URL(r.url()).search)); });
    await p.locator('main input').first().fill(q); await p.getByRole('button', { name: lang === 'en' ? 'Search' : 'খুঁজুন', exact: true }).click(); await p.waitForTimeout(1800);
    const found = await p.locator(`main a[href="/tours/${T}"]`).count(); const txt = (await p.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 220); console.log(lang, JSON.stringify(q), 'found tour:', found, '| req:', reqs.slice(-1)[0], '|', txt); p.removeAllListeners('request'); }
  await shot(p, 'look', `tours-find-${lang}`, { fullPage: true }); await c.close(); }
const c = await br.newContext({ ...ctxOpts('390x844'), storageState: await session(br, 'ORG') }); await prefs(c, 'en', 'light'); const p = await c.newPage(); await p.goto(B + `/tours/${T}/discussion`); await p.waitForTimeout(2500);
console.log('chat inputs:', await p.evaluate(() => [...document.querySelectorAll('main input, main textarea')].map(e => `${e.tagName} type=${e.type} ph=${e.placeholder} disabled=${e.disabled}`).join(' ; ')), '| h2:', await p.evaluate(() => [...document.querySelectorAll('main h2')].map(h => h.innerText).join(' / ')));
await shot(p, 'look', 'chat-en-org', { fullPage: true }); await br.close();
