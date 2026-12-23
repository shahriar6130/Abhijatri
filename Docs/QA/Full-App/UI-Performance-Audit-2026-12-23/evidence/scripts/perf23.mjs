// Browser-measured load metrics (lab, local production build). node perf23.mjs launch <profile> [samples]
// Cold = fresh browser context (empty HTTP cache, no service worker). Warm = same context, second and later visits.
// Network and CPU throttling by Chrome DevTools Protocol. Writes performance/launch_<profile>.json and test cases.
import fs from 'fs'; import { chromium, B, DEST, people, Rec, prefs, ctxOpts, QA, S } from './lib23.mjs';
export const PROFILES = {
  broadband: { lat: 0, down: 0, up: 0, cpu: 1, label: 'No throttling (local broadband)' },
  fast4g: { lat: 40, down: 9e6, up: 1.5e6, cpu: 1, label: 'Fast 4G: 40 ms, 9 Mbps down' },
  slow4g: { lat: 150, down: 1.6e6, up: 750e3, cpu: 4, label: 'Slow 4G: 150 ms, 1.6 Mbps, CPU ×4' },
  slow3g: { lat: 400, down: 400e3, up: 400e3, cpu: 4, label: 'Slow 3G: 400 ms, 400 kbps, CPU ×4' },
  highlat: { lat: 800, down: 10e6, up: 5e6, cpu: 1, label: 'High latency: 800 ms, 10 Mbps' },
};
export const METRICS = () => { window.__m = { lcp: 0, cls: 0, lt: [], ev: [], content: 0 };
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__m.lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.interactionId) window.__m.ev.push([e.name, e.duration]); }).observe({ type: 'event', buffered: true, durationThreshold: 16 }); } catch {}
  const look = () => { const h = document.querySelector('main h1, main h2'); if (h && h.textContent.trim() && !window.__m.content) window.__m.content = performance.now(); else if (!window.__m.content) requestAnimationFrame(look); }; requestAnimationFrame(look); };
export async function throttle(page, p) { const c = await page.context().newCDPSession(page); await c.send('Network.enable'); if (p.lat || p.down) await c.send('Network.emulateNetworkConditions', { offline: false, latency: p.lat, downloadThroughput: p.down ? p.down / 8 : -1, uploadThroughput: p.up ? p.up / 8 : -1 }); if (p.cpu > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: p.cpu }); return c; }
export async function collect(page) { return page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0] || {}; const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0; const m = window.__m || { lt: [] };
  const tbt = m.lt.filter(([s]) => s >= fcp).reduce((a, [, d]) => a + Math.max(0, d - 50), 0); const res = performance.getEntriesByType('resource'); const js = res.filter(r => /\.m?js(\?|$)/.test(r.name)).reduce((a, r) => a + (r.transferSize || 0), 0);
  return { ttfb: n.responseStart || 0, fcp, lcp: m.lcp, cls: +m.cls.toFixed(4), dcl: n.domContentLoadedEventEnd || 0, load: n.loadEventEnd || 0, content: m.content, tbt, longTasks: m.lt.length, longest: Math.max(0, ...m.lt.map(x => x[1])), requests: res.length, transferKB: Math.round(res.reduce((a, r) => a + (r.transferSize || 0), 0) / 1024 + (n.transferSize || 0) / 1024), jsKB: Math.round(js / 1024), dom: document.getElementsByTagName('*').length }; }); }
export const stats = (a) => { const v = a.filter(x => typeof x === 'number').sort((x, y) => x - y); if (!v.length) return null; const q = (p) => v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)]; return { n: v.length, median: v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2, min: v[0], max: v[v.length - 1], p95: v.length >= 20 ? q(0.95) : null }; };
const mode = process.argv[2]; const prof = process.argv[3] || 'broadband'; const N = +(process.argv[4] || 5); const P = PROFILES[prof];
if (mode === 'launch') {
  const pages = [['/', 'Front page'], ['/overview', 'Overview'], ['/destinations', 'Destinations list'], ['/destinations/' + DEST.sajek, 'Destination guide (Sajek)'], ['/planner', 'Cost planner'], ['/offline-packs', 'Offline packs']];
  if (process.env.PAGES) { const keep = process.env.PAGES.split(','); for (let i = pages.length - 1; i >= 0; i--) if (!keep.includes(pages[i][0].includes('ea432771') ? 'guide' : pages[i][0])) pages.splice(i, 1); }
  const br = await chromium.launch(); const out = { profile: prof, label: P.label, viewport: '390x844 phone', build: 'vite preview of production build, local', results: {} };
  for (const [u, name] of pages) { const cold = [], warm = [];
    for (let i = 0; i < N; i++) { const c = await br.newContext(ctxOpts('390x844')); await prefs(c, 'bn', 'light'); await c.addInitScript(METRICS); const p = await c.newPage(); await throttle(p, P);
      const t0 = Date.now(); await p.goto(B + u, { waitUntil: 'load', timeout: 90000 }); await p.waitForTimeout(prof === 'broadband' ? 1500 : 3000); cold.push({ ...(await collect(p)), wall: Date.now() - t0 });
      if (i < Math.min(N, 5)) { await p.waitForTimeout(800); const t1 = Date.now(); await p.reload({ waitUntil: 'load', timeout: 90000 }); await p.waitForTimeout(prof === 'broadband' ? 1200 : 2500); warm.push({ ...(await collect(p)), wall: Date.now() - t1 }); }
      await c.close(); }
    const agg = (arr) => Object.fromEntries(Object.keys(arr[0]).map(k => [k, stats(arr.map(r => r[k]))])); out.results[u] = { name, cold: agg(cold), warm: warm.length ? agg(warm) : null, rawCold: cold, rawWarm: warm }; console.log(prof, u, 'cold LCP', out.results[u].cold.lcp.median, 'FCP', out.results[u].cold.fcp.median, 'TBT', out.results[u].cold.tbt.median, 'warm LCP', out.results[u].warm?.lcp.median); }
  fs.mkdirSync(`${QA}/performance`, { recursive: true }); fs.writeFileSync(`${QA}/performance/launch_${prof}${process.env.PAGES ? '_subset' : ''}.json`, JSON.stringify(out, null, 1)); await br.close();
}
