// Shared helpers for the 23 Dec UI / performance audit. Local QA stack only (http://localhost:4173).
// Every executed check becomes one JSON line in test-results/cases/<suite>.jsonl. Sessions stay in the scratch area.
import { createRequire } from 'module'; import fs from 'fs';
const S = process.env.S, QA = process.env.QA, PWDIR = process.env.PW;
const req = createRequire(PWDIR + '/frontend/');
export const pw = req('@playwright/test'); export const { chromium, firefox, webkit, devices } = pw;
export const AxeBuilder = createRequire(S + '/tools/')('@axe-core/playwright').default;
export const B = process.env.WEB || 'http://localhost:4173';
export { S, QA };
export const people = JSON.parse(fs.readFileSync(S + '/state/personas23.json', 'utf8'));
export const DEST = { cox: 'a3933bfe-c594-5826-ac28-f889ab588737', sajek: 'ea432771-6cdb-542b-88f7-48815c949a43', sylhet: 'e43b9b11-c310-536b-afec-72e9586387eb', sundarbans: '8ab96856-f97c-5110-b814-52bde65ec695', bandarban: '8f055a34-606c-5f51-a471-9695b9a6a285' };
export const VIEWPORTS = { '320x568': [320, 568, 1], '360x800': [360, 800, 1], '390x844': [390, 844, 1], '412x915': [412, 915, 1], '768x1024': [768, 1024, 0], '1024x768': [1024, 768, 0], '1366x768': [1366, 768, 0], '1440x900': [1440, 900, 0], '1920x1080': [1920, 1080, 0], '844x390': [844, 390, 1], '800x360': [800, 360, 1] };
export function ctxOpts(vp, extra = {}) { const [w, h, m] = VIEWPORTS[vp]; return { viewport: { width: w, height: h }, deviceScaleFactor: m ? 2 : 1, isMobile: !!m, hasTouch: !!m, locale: 'bn-BD', timezoneId: 'Asia/Dhaka', ...extra }; }
const redact = (s) => String(s).replace(/[\w.+-]+@example\.com/g, '[synthetic e-mail]').replace(/abr1_[\w-]+/g, '[receipt]').replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]');
export class Rec {
  constructor(suite, defaults = {}) { this.file = `${QA}/test-results/cases/${suite}.jsonl`; fs.mkdirSync(`${QA}/test-results/cases`, { recursive: true }); fs.writeFileSync(this.file, ''); this.suite = suite; this.d = defaults; this.n = {}; this.c = {}; }
  add(id, module, input, expected, actual, ok, k = {}) {
    const status = typeof ok === 'string' ? ok : ok ? 'PASS' : 'FAIL';
    const row = { id, module, input, expected, actual: redact(actual).slice(0, 700), status, suite: this.suite, at: new Date().toISOString().slice(0, 19) + 'Z', ...this.d, ...k };
    fs.appendFileSync(this.file, JSON.stringify(row) + '\n'); this.c[status] = (this.c[status] || 0) + 1;
    if (status !== 'PASS') console.log(`  ${status} ${id} ${input}\n     expected: ${expected}\n     actual:   ${row.actual.slice(0, 300)}`);
    return status === 'PASS';
  }
  done() { console.log(this.suite, JSON.stringify(this.c)); }
}
export const shot = async (page, dir, name, o = {}) => { fs.mkdirSync(`${QA}/screenshots/${dir}`, { recursive: true }); const f = `${QA}/screenshots/${dir}/${name}.png`;
  await page.evaluate(() => { const w = document.createTreeWalker(document.body, 4); let n; while ((n = w.nextNode())) if (/@example\.com|abr1_/.test(n.data)) n.data = n.data.replace(/[\w.+-]+@example\.com/g, 'tester@example.com').replace(/abr1_[\w-]+/g, '••••••'); document.querySelectorAll('input').forEach(i => { if (/@example\.com|abr1_/.test(i.value)) i.value = '••••••'; }); }).catch(() => 0);
  await page.screenshot({ path: f, scale: 'css', ...o }).catch((e) => console.log('shot failed', name, e.message.slice(0, 80))); return `screenshots/${dir}/${name}.png`; };
export async function prefs(ctx, lang = 'bn', theme = 'light') { await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('abhijatri_lang', l); localStorage.setItem('abhijatri_theme', t); } catch {} }, [lang, theme]); }
/** Sign in through the real form once per persona and keep the cookies in the scratch area. */
export async function session(browser, key) {
  const f = `${S}/state/ss23_${key}.json`; if (fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 40 * 60e3) return f;
  const c = await browser.newContext(ctxOpts('1366x768')); const p = await c.newPage(); await p.goto(B + '/login');
  await p.locator('input[type=email]').fill(people[key].email); await p.locator('input[type=password]').fill(people[key].password);
  await p.locator('form button[type=submit]').click(); await p.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 }); await p.waitForTimeout(800);
  await c.storageState({ path: f }); await c.close(); return f;
}
export async function settle(page, ms = 600) { await page.waitForLoadState('load').catch(() => 0); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"], .animate-pulse, [data-boot]'), null, { timeout: 8000 }).catch(() => 0); await page.waitForTimeout(ms); }
/** Layout and language checks on the current page. */
export const UGC = ['অভিযাত্রী','সাজেক ও খাগড়াছড়ি','খাগড়াছড়ি থেকে সাজেক','রুইলুই পাড়ায়','সাজেকে কি মোবাইল','ঢাকা থেকে পাহাড়','পাহাড়ে যাওয়ার','সাজেক ভ্যালি ভ্রমণকারী','কক্সবাজার ভ্রমণকারী','সিলেট সফর','হোটেল দুই রাত','সিএনজি ভাড়া','তানিয়া','সকাল ১০টা','সবাইকে স্বাগতম','ধন্যবাদ! কী কী','জ্যাকেট, টর্চ','ঢাকা','সায়েদাবাদ','আগে কখনো পাহাড়ে','হ্যাঁ, বান্দরবানে','না, এবারই','অফিসের ছুটিতে','আমি ছবি তুলতে','ডিসেম্বরে রাতে','ডিসেম্বরের শেষ','Road to Sajek','Army escort','Reach Baghaihat','Sajek Valley travellers',"Cox's Bazar travellers",'Dhaka hill travellers','Questions and tips','Nila Rahman','Asha Chowdhury','Rafi Hasan','Imran Kabir','Jannat Ara','Kamal Uddin','Shirin Akter','Karim Mia','Nadia Karim','Rakib'];
export async function inspect(page, lang) {
  return page.evaluate(([lang, UGC]) => {
    const W = innerWidth, de = document.documentElement, vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && !/sr-only/.test(e.className) && !e.closest('.sr-only') && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[aria-hidden="true"],[inert]'); };
    const inScroller = (e) => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (/(auto|scroll|hidden|clip)/.test(s.overflowX) ) return true; } return false; };
    const label = (e) => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    const over = []; document.querySelectorAll('body *').forEach(e => { if (!vis(e)) return; const r = e.getBoundingClientRect(); if (r.right > W + 1 && !inScroller(e) && e.children.length === 0) over.push(`${e.tagName.toLowerCase()} "${label(e)}" right=${Math.round(r.right)}`); });
    const clipped = []; document.querySelectorAll('button, a, label, h1, h2, h3, span, p, th, td, li').forEach(e => { if (!vis(e) || !e.innerText?.trim()) return; const s = getComputedStyle(e); if ((s.overflow === 'hidden' || s.overflowX === 'hidden') && s.textOverflow !== 'ellipsis' && !/line-clamp/.test(e.className) && s.webkitLineClamp === 'none' && e.scrollWidth > e.clientWidth + 2) clipped.push(`${e.tagName.toLowerCase()} "${label(e)}" ${e.scrollWidth}>${e.clientWidth}`); });
    const small = []; document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=link], summary').forEach(e => { if (!vis(e)) return; const r = e.getBoundingClientRect(); const inline = e.tagName === 'A' && getComputedStyle(e).display === 'inline' && e.closest('p,li'); if (!inline && (r.width < 24 || r.height < 24) && !(e.type === 'checkbox' || e.type === 'radio')) small.push(`${e.tagName.toLowerCase()} "${label(e)}" ${Math.round(r.width)}x${Math.round(r.height)}`); });
    const main = document.querySelector('main') || document.body; const chrome = [...document.querySelectorAll('header, nav, aside, footer, main')];
    const nodes = []; for (const root of chrome) { const w = document.createTreeWalker(root, 4); let t; while ((t = w.nextNode())) { const el = t.parentElement; if (!el || !t.data.trim() || !vis(el) || el.closest('[data-lang-toggle],[lang]:not(html)') || /^(English|বাংলা|EN|BN)$/.test(t.data.trim())) continue; nodes.push(t.data.trim()); } }
    const text = nodes.join('\n');
    const rawCodes = [...new Set((text.match(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b/g) || []))].slice(0, 12);
    let leak = [];
    if (lang === 'bn') leak = [...new Set(nodes.filter(s => /[A-Za-z]{2,}/.test(s) && !/[\u0980-\u09FF]/.test(s)).map(s => s.slice(0, 50)))].filter(s => !/^(Abhijatri|OpenStreetMap|Leaflet|©.*|\+?880.*|[\w.-]+@[\w.-]+|https?:.*|T-\d{4}-\w+|\d.*)$/i.test(s)).slice(0, 25);
    else leak = [...new Set(nodes.filter(s => /[\u0980-\u09FF]{2,}/.test(s)).map(s => s.slice(0, 50)))].slice(0, 25);
    const h1 = [...document.querySelectorAll('h1')].filter(vis).map(e => e.innerText.trim().slice(0, 60));
    leak = leak.filter(s => !UGC.some(u => s.includes(u) || u.includes(s)));
    return { overflowPx: de.scrollWidth - de.clientWidth, over: over.slice(0, 8), clipped: clipped.slice(0, 8), small: small.slice(0, 12), smallN: small.length, rawCodes, leak, h1, title: document.title, nodes: document.getElementsByTagName('*').length, path: location.pathname };
  }, [lang, UGC]);
}
export function watch(page) { const log = { console: [], failed: [], pageerr: [] }; page.on('console', m => { if (m.type() === 'error') log.console.push(m.text().slice(0, 200)); }); page.on('pageerror', e => log.pageerr.push(String(e.message).slice(0, 200))); page.on('response', r => { const s = r.status(); if (s >= 400 && !/favicon/.test(r.url())) log.failed.push(`${s} ${r.request().method()} ${new URL(r.url()).pathname}`); }); return log; }
