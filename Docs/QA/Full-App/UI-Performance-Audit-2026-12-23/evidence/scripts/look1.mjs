import { chromium, B, ctxOpts, prefs, shot } from './lib23.mjs';
const br = await chromium.launch(); const c = await br.newContext(ctxOpts('360x800')); await prefs(c, 'bn', 'light'); const p = await c.newPage();
await p.goto(B + '/'); for (const t of [300, 1500, 4000]) { await p.waitForTimeout(t === 300 ? 300 : t - 300);
  const r = await p.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && /লোড হচ্ছে|Loading/.test(e.textContent)).map(e => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return { tag: e.tagName, cls: String(e.className).slice(0, 80), text: e.textContent.trim().slice(0, 40), op: s.opacity, vis: s.visibility, color: s.color, y: Math.round(r.top), h: Math.round(r.height), parent: String(e.parentElement.className).slice(0, 80) }; }));
  console.log(t, JSON.stringify(r)); }
await shot(p, 'look', 'front-ghost-text', { clip: { x: 0, y: 360, width: 360, height: 80 } }); await br.close();
