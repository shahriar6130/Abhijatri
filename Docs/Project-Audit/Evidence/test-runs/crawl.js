const { chromium } = require('playwright');
const fs = require('fs');
const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.BASE || 'http://localhost:4173';
(async () => {
  const dests = (await (await fetch('http://localhost:8000/api/v1/destinations?limit=50')).json()).items;
  const cox = dests.find(d => JSON.stringify(d).includes('Cox')).id;
  const routes = ['/', '/overview', '/destinations', `/destinations/${cox}`, '/planner', '/offline-packs', '/trips', '/guest', '/login', '/register', '/forgot-password', '/reviews/write', '/tours', '/communities', '/ledgers', '/verify', '/account/reviews', '/privacy', '/no-such-page'];
  const browser = await chromium.launch();
  const out = [];
  for (const vp of [{ name: 'desktop', width: 1366, height: 800 }, { name: 'mobile', width: 360, height: 740 }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    let errs = [];
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    page.on('pageerror', e => errs.push('PAGEERROR ' + String(e).slice(0, 200)));
    for (const r of routes) {
      errs = [];
      const t0 = Date.now();
      await page.goto(BASE + r, { waitUntil: 'networkidle' }).catch(e => errs.push('GOTO ' + e.message));
      await page.waitForTimeout(600);
      const ms = Date.now() - t0;
      const info = await page.evaluate(() => ({ lang: document.documentElement.lang, title: document.title, overflow: document.documentElement.scrollWidth > window.innerWidth + 1, sw: document.documentElement.scrollWidth, h1: [...document.querySelectorAll('h1')].map(h => h.textContent.trim()).slice(0, 2), text: document.body.innerText.slice(0, 160).replace(/\s+/g, ' ') }));
      let axe = null;
      if (vp.name === 'desktop') {
        await page.addScriptTag({ content: axeSrc });
        axe = await page.evaluate(async () => { const r = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }); return r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes[0] && v.nodes[0].target.join(' ') })); });
      }
      const file = `/tmp/audit/shots/${vp.name}${r.replace(/[^a-z0-9]+/gi, '-').replace(/-$/, '') || '-home'}.png`;
      await page.screenshot({ path: file, fullPage: false });
      out.push({ vp: vp.name, route: r, ms, ...info, errors: errs, axe, file });
      console.log(vp.name, r, ms + 'ms', info.lang, info.overflow ? 'OVERFLOW ' + info.sw : '', errs.length ? 'ERR ' + errs.join(' | ').slice(0, 200) : '', axe ? 'axe:' + axe.map(a => a.id + '(' + a.impact + ')x' + a.n).join(',') : '');
    }
    await ctx.close();
  }
  fs.writeFileSync('/tmp/audit/crawl.json', JSON.stringify(out, null, 1));
  await browser.close();
})();
