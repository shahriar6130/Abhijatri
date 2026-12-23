// Route sweep: node sweep.mjs <group> [configs]
// For every route of the group: horizontal overflow, clipped text, touch targets (phones), raw codes and wrong-language
// text in the page chrome, console/page errors and failed requests. A full-page screenshot per route and configuration.
import { chromium, B, DEST, people, Rec, shot, prefs, session, settle, inspect, watch, ctxOpts } from './lib23.mjs';
const P = people, sj = P.DC_sajek, pv = P.PRIV, T = P.TOUR, L = P.LEDGER;
const G = {
  anon: [null, ['/', '/overview', '/destinations', '/destinations/' + DEST.sajek, '/destinations/' + DEST.cox, '/planner', '/offline-packs', '/reviews', '/reviews/write', '/login', '/register', '/forgot-password', '/guest', '/privacy', '/terms', '/takedown', '/health', '/tours', '/communities', '/ledgers', '/trips', '/this-page-does-not-exist', '/reset-password', '/verify-email']],
  ver: ['VER', ['/overview', '/communities', '/communities/' + sj, '/communities/posts/' + P.POST_Q, '/communities/' + sj + '/new', '/communities/' + sj + '/my-posts', '/communities/blocked', '/communities/invitations', '/communities/new', '/account', '/account/notifications', '/account/reviews', '/account/verification', '/account/appeals', '/account/reports', '/account/delete', '/ledgers', '/ledgers/' + L, '/ledgers/new', '/trips', '/planner']],
  tours: ['ORG', ['/tours', '/tours/find', '/tours/find/people', '/tours/preferences', '/tours/new', '/tours/requests', '/tours/invitations', '/tours/' + T, '/tours/' + T + '/tourmates', '/tours/' + T + '/itinerary', '/tours/' + T + '/discussion', '/tours/' + T + '/budget', '/tours/' + T + '/safety']],
  part: ['PART', ['/tours', '/tours/' + T, '/tours/' + T + '/discussion', '/tours/' + T + '/budget', '/tours/' + T + '/safety']],
  pend: ['PEND', ['/tours', '/tours/' + T, '/tours/find']],
  cmod: ['CMOD', ['/communities/' + sj, '/communities/' + sj + '/moderation', '/communities/' + sj + '/members', '/communities/posts/' + P.POST_Q]],
  owner: ['OWNER', ['/communities', '/communities/' + pv, '/communities/' + pv + '/manage', '/communities/' + pv + '/moderation', '/communities/' + pv + '/members']],
  member: ['MEMBER', ['/overview', '/communities', '/communities/' + sj, '/tours', '/tours/new', '/verify', '/account/verification', '/ledgers']],
};
const CONF = (process.argv[3] || '360x800:bn:light,360x800:en:light,1366x768:bn:light,1366x768:en:light,390x844:bn:dark').split(',').map(s => s.split(':'));
const g = process.argv[2]; const [who, routes] = G[g]; const R = new Rec('sweep_' + g, { kind: 'sweep', role: who || 'Anonymous visitor' });
const br = await chromium.launch(); const ss = who ? await session(br, who) : undefined; let n = 0; const pre = { anon: 1, ver: 2, tours: 3, part: 4, pend: 5, cmod: 6, owner: 7, member: 8 }[g] * 1000;
const short = (u) => u.replace(DEST.sajek, ':sajek').replace(DEST.cox, ':cox').replace(T, ':tour').replace(L, ':ledger').replace(P.POST_Q, ':post').replace(pv, ':private');
for (const [vp, lang, theme] of CONF) {
  const c = await br.newContext({ ...ctxOpts(vp), ...(ss ? { storageState: ss } : {}) }); await prefs(c, lang, theme); const page = await c.newPage();
  for (const u of routes) {
    const log = watch(page); const t0 = Date.now(); let err = '';
    try { await page.goto(B + u, { waitUntil: 'domcontentloaded', timeout: 20000 }); await settle(page, 700); } catch (e) { err = e.message.slice(0, 120); }
    const ms = Date.now() - t0; const x = await inspect(page, lang).catch(e => ({ error: e.message })); const tag = `${g}_${short(u).replace(/[/:]+/g, '_').replace(/^_|_$/g, '') || 'root'}_${vp}_${lang}_${theme}`;
    const file = await shot(page, 'sweep', tag, { fullPage: true });
    const cols = { route: short(u), viewport: vp, lang, theme, evidence: file, ms };
    const id = (k) => `TC-UI-${String(pre + (++n)).padStart(4, '0')}`;
    R.add(id(), 'Layout', `Open ${short(u)} (${vp}, ${lang}, ${theme})`, 'No horizontal scrolling of the page; nothing sticks out of the screen', `overflow ${x.overflowPx}px; ${x.over?.join('; ') || 'none'}${err ? '; load error ' + err : ''}`, !err && x.overflowPx <= 1 && !x.over?.length, cols);
    R.add(id(), 'Layout', `Text fits its box on ${short(u)} (${vp}, ${lang})`, 'No label is cut off', x.clipped?.length ? x.clipped.join('; ') : 'none clipped', !x.clipped?.length, cols);
    if (VIEW_IS_PHONE(vp)) R.add(id(), 'Accessibility', `Touch targets on ${short(u)} (${vp}, ${lang})`, 'Every control is at least 24×24 px (WCAG 2.2 2.5.8)', x.smallN ? `${x.smallN} small: ${x.small.join('; ')}` : 'all ≥ 24 px', !x.smallN, cols);
    R.add(id(), 'Localization', `Language of the page chrome on ${short(u)} (${lang})`, lang === 'bn' ? 'Bangla UI text only; no raw codes' : 'English UI text only; no raw codes', `raw codes: ${x.rawCodes?.join(', ') || 'none'}; other-language text: ${x.leak?.join(' | ') || 'none'}`, !x.rawCodes?.length && !x.leak?.length, cols);
    const bad = [...log.pageerr.map(s => 'pageerror ' + s), ...log.failed.filter(s => /^5/.test(s)).map(s => 'HTTP ' + s)];
    R.add(id(), 'Error handling', `No crash or server error on ${short(u)} (${vp}, ${lang})`, 'No uncaught error, no 5xx', bad.length ? bad.join('; ') : `ok (h1: ${x.h1?.join(' / ') || 'none'}; 4xx: ${log.failed.join(', ') || 'none'}; console: ${log.console.length})`, !bad.length, { ...cols, title: x.title, nodes: x.nodes });
    page.removeAllListeners('console'); page.removeAllListeners('pageerror'); page.removeAllListeners('response');
  }
  await c.close();
}
function VIEW_IS_PHONE(vp) { return parseInt(vp) < 700; }
R.done(); await br.close();
