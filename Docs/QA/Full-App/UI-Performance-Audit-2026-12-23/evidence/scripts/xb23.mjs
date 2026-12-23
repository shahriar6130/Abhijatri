// Cross-browser smoke (Firefox, WebKit) and viewport matrix (Chromium) on key routes. Usage: node xb23.mjs <firefox|webkit|matrix>
import { chromium, firefox, webkit, B, DEST, people, VIEWPORTS, ctxOpts, prefs, session, settle, inspect, watch, Rec, shot } from './lib23.mjs';
const which = process.argv[2];
const CRASH = /কিছু একটা ভুল হয়েছে|Something went wrong/;
const anonRoutes = [['/', 'front page'], ['/overview', 'overview'], ['/destinations', 'destinations'], ['/destinations/' + DEST.sajek, 'Sajek guide'], ['/planner', 'planner'], ['/offline-packs', 'offline packs'], ['/communities', 'Community'], ['/tours', 'Tours'], ['/login', 'sign in']];
const verRoutes = [['/communities/sajek-travellers', 'destination community feed'], ['/communities/posts/' + people.POST_Q, 'question post'], ['/tours/' + people.TOUR, 'tour (member)'], ['/ledgers/' + people.LEDGER, 'cost splitter ledger'], ['/trips', 'my trips']];
async function check(R, br, bname, vp, lang, routes, who, idp) {
  const opts = { ...ctxOpts(vp) }; if (bname === 'firefox') delete opts.isMobile; 
  const c = await br.newContext(opts); await prefs(c, lang, 'light'); const p = await c.newPage(); const log = watch(p);
  for (const [u, nm] of routes) {
    const t0 = Date.now(); let nav = true; await p.goto(B + u, { waitUntil: 'load', timeout: 30000 }).catch(() => { nav = false; }); await settle(p, 500); const ms = Date.now() - t0;
    const i = await inspect(p, lang); const body = await p.evaluate(() => document.body.innerText); const crashed = CRASH.test(body);
    const errs = [...log.pageerr]; log.pageerr.length = 0;
    const ok = nav && !crashed && i.overflowPx <= 0 && body.trim().length > 40 && errs.length === 0;
    R.add(`${idp}-${String(R.k = (R.k || 0) + 1).padStart(3, '0')}`, 'Cross-browser / responsive', `${bname} ${vp} ${lang}${who ? ' signed in' : ''}: open ${nm}`, 'Page renders, no crash screen, no page error, no horizontal scroll',
      `loaded in ${ms} ms; h1=${JSON.stringify(i.h1.slice(0, 1))}; overflow=${i.overflowPx}px; crash=${crashed}; page errors=${errs.length ? errs[0] : 0}; text ${body.length} chars`, ok,
      { browser: bname, viewport: vp, language: lang, evidence: ok ? undefined : await shot(p, 'crossbrowser', `${bname}-${vp}-${nm.replace(/\W+/g, '-')}`) });
  }
  await c.close();
}
if (which === 'firefox' || which === 'webkit') {
  const br = await (which === 'firefox' ? firefox : webkit).launch(); const R = new Rec(`xb_${which}`, { kind: 'crossbrowser' }); const idp = which === 'firefox' ? 'TC-XB-FF' : 'TC-XB-WK';
  const chr = await chromium.launch(); const ss = await session(chr, 'PART'); await chr.close();
  for (const [vp, lang] of [['390x844', 'bn'], ['1366x768', 'en']]) {
    await check(R, br, which, vp, lang, anonRoutes, null, idp);
    const opts = { ...ctxOpts(vp), storageState: ss }; if (which === 'firefox') delete opts.isMobile;
    const c = await br.newContext(opts); await prefs(c, lang, 'light'); const p = await c.newPage(); const log = watch(p);
    for (const [u, nm] of verRoutes) { const t0 = Date.now(); let nav = true; await p.goto(B + u, { waitUntil: 'load', timeout: 30000 }).catch(() => { nav = false; }); await settle(p, 500); const ms = Date.now() - t0; const i = await inspect(p, lang); const body = await p.evaluate(() => document.body.innerText); const crashed = CRASH.test(body); const errs = [...log.pageerr]; log.pageerr.length = 0; const signedOut = /^\/login/.test(new URL(p.url()).pathname);
      const nf = /পাতাটি পাওয়া যায়নি|Page not found/.test(body); const ok = nav && !crashed && !signedOut && !nf && i.overflowPx <= 0 && errs.length === 0;
      R.add(`${idp}-${String(R.k = (R.k || 0) + 1).padStart(3, '0')}`, 'Cross-browser / responsive', `${which} ${vp} ${lang} signed in (tour participant): open ${nm}`, 'Page renders signed in, no crash, no page error, no horizontal scroll', `loaded in ${ms} ms; h1=${JSON.stringify(i.h1.slice(0, 1))}; overflow=${i.overflowPx}px; crash=${crashed}; redirected to sign-in=${signedOut}; page errors=${errs.length ? errs[0] : 0}`, ok, { browser: which, viewport: vp, language: lang, evidence: ok ? undefined : await shot(p, 'crossbrowser', `${which}-${vp}-${nm.replace(/\W+/g, '-')}`) }); }
    await c.close();
  }
  R.done(); await br.close();
}
if (which === 'matrix') {
  const br = await chromium.launch(); const R = new Rec('viewport_matrix', { kind: 'responsive' }); const routes = [['/', 'front page'], ['/destinations/' + DEST.sajek, 'Sajek guide'], ['/planner', 'planner'], ['/tours', 'Tours'], ['/communities', 'Community']];
  for (const vp of Object.keys(VIEWPORTS)) { const c = await br.newContext(ctxOpts(vp)); await prefs(c, 'bn', 'light'); const p = await c.newPage();
    for (const [u, nm] of routes) { await p.goto(B + u, { waitUntil: 'load' }); await settle(p, 400); const i = await inspect(p, 'bn');
      const ok = i.overflowPx <= 0 && i.over.length === 0 && i.clipped.length === 0;
      R.add(`TC-VP-${String(R.k = (R.k || 0) + 1).padStart(3, '0')}`, 'Responsive layout', `${vp} Bangla: open ${nm}`, 'No horizontal scroll, nothing cut off or running off screen', `overflow=${i.overflowPx}px; off-screen=${JSON.stringify(i.over.slice(0, 2))}; clipped=${JSON.stringify(i.clipped.slice(0, 2))}; targets under 24px=${i.smallN}`, ok, { viewport: vp, evidence: await shot(p, 'viewports', `${vp}-${nm.replace(/\W+/g, '-')}`) }); }
    await c.close(); }
  R.done(); await br.close();
}
