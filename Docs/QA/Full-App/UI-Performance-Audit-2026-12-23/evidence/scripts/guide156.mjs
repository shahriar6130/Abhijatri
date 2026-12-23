// #156 re-check: Slow 3G (400 ms, 400 kbps, CPU x4), cold cache, 390x844 Bangla: when are the guide's name and summary visible? 5 samples.
import fs from 'fs'; import { chromium, B, DEST, ctxOpts, prefs, QA } from './lib23.mjs'; import { PROFILES, throttle, stats } from './perf23.mjs';
const br = await chromium.launch(); const out = [];
for (let i = 0; i < 5; i++) { const c = await br.newContext(ctxOpts('390x844')); await prefs(c, 'bn', 'light'); const p = await c.newPage(); await throttle(p, PROFILES.slow3g);
  await p.goto(B + '/destinations/' + DEST.sajek, { waitUntil: 'commit' });
  await p.waitForFunction(() => { const h = document.querySelector('main h1'); const s = h && h.parentElement?.parentElement?.querySelector('p'); const vis = e => e && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden' && e.innerText.trim().length > 10; return h && /সাজেক/.test(h.innerText) && vis(s); }, null, { timeout: 30000, polling: 50 });
  const t = await p.evaluate(() => Math.round(performance.now())); const fcp = await p.evaluate(() => Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0));
  out.push({ run: i + 1, nameAndSummaryVisibleMs: t, fcp }); await c.close(); }
const s = stats(out.map(o => o.nameAndSummaryVisibleMs)); console.log(JSON.stringify(out), JSON.stringify(s)); fs.writeFileSync(`${QA}/performance/guide_visible_slow3g_156.json`, JSON.stringify({ profile: PROFILES.slow3g, samples: out, stats: s }, null, 1)); await br.close();
