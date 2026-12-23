// Skip link re-check: Tab until the skip link has focus, press Enter, Tab once more: does focus land inside <main>? (desktop + phone, 3 pages)
import { chromium, B, DEST, ctxOpts, prefs, Rec } from './lib23.mjs';
const R = new Rec('a11y_fix', { kind: 'a11y-manual' }); const br = await chromium.launch(); const res = [];
for (const vp of ['1366x768', '390x844']) for (const u of ['/overview', '/destinations/' + DEST.sajek, '/planner']) { const c = await br.newContext(ctxOpts(vp)); await prefs(c, 'bn', 'light'); const p = await c.newPage(); await p.goto(B + u); await p.waitForTimeout(2000);
  let found = -1; for (let i = 0; i < 6; i++) { await p.keyboard.press('Tab'); const t = await p.evaluate(() => (document.activeElement.innerText || '').trim()); if (/মূল বিষয়বস্তুতে যান/.test(t)) { found = i + 1; break; } }
  let inMain = false; if (found > 0) { await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Tab'); inMain = await p.evaluate(() => !!document.activeElement.closest('main')); }
  res.push(`${vp} ${u.replace(DEST.sajek, 'sajek')}: skip link at Tab ${found}, focus in main after Enter+Tab=${inMain}`); await c.close(); }
const ok = res.every(r => /in main after Enter\+Tab=true/.test(r));
R.add('TC-A11Y-402', 'Accessibility', 'Use the skip link, then Tab (6 page/viewport combinations)', 'Focus moves into the main content', res.join('; '), ok, { note: 'replaces the first run, which pressed Enter on the first-visit notice button instead of the skip link' });
R.done(); await br.close();
