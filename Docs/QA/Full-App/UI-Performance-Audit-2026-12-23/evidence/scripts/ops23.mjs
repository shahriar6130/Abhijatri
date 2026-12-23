// Operation latency: node ops23.mjs <profile> [samples]
// feedback = first DOM change after the click (measured inside the page, performance.now()).
// done     = click until the result is visible (wall clock incl. ~10-30 ms of automation overhead).
// inp      = longest Event Timing entry for the interaction (Chromium), when reported.
import fs from 'fs'; import { chromium, B, DEST, people, prefs, ctxOpts, session, QA } from './lib23.mjs';
import { PROFILES, throttle, stats } from './perf23.mjs';
const prof = process.argv[2] || 'broadband', N = +(process.argv[3] || 5), PF = PROFILES[prof]; const T = people.TOUR, sj = people.DC_sajek, L = people.LEDGER;
const ARM = () => { window.__op = { click: 0, mut: 0 }; window.__ev = []; document.addEventListener('pointerdown', () => { window.__op.click = performance.now(); window.__op.mut = 0; }, { capture: true, once: false });
  new MutationObserver(() => { if (window.__op.click && !window.__op.mut) window.__op.mut = performance.now(); }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.interactionId) window.__ev.push(e.duration); }).observe({ type: 'event', buffered: true, durationThreshold: 16 }); } catch {} };
const br = await chromium.launch(); const out = { profile: prof, label: PF.label, viewport: '390x844 phone, English UI', ops: {} };
async function ctxFor(who) { const ss = who ? await session(br, who) : undefined; const c = await br.newContext({ ...ctxOpts('390x844'), ...(ss ? { storageState: ss } : {}) }); await prefs(c, 'en', 'light'); await c.addInitScript(ARM); const p = await c.newPage(); await throttle(p, PF); return [c, p]; }
async function measure(name, who, setup, act, done, n = N) {
  const rows = [];
  for (let i = 0; i < n; i++) { const [c, p] = await ctxFor(who);
    try { await setup(p, i); await p.evaluate(() => { window.__ev = []; window.__op = { click: 0, mut: 0 }; });
      const t0 = Date.now(); await act(p, i); await done(p, i); const wall = Date.now() - t0;
      const r = await p.evaluate(() => ({ fb: window.__op.click && window.__op.mut ? window.__op.mut - window.__op.click : null, inp: window.__ev.length ? Math.max(...window.__ev) : null }));
      rows.push({ done: wall, feedback: r.fb != null ? Math.round(r.fb) : null, inp: r.inp }); }
    catch (e) { rows.push({ error: e.message.split('\n')[0].slice(0, 140) }); }
    await c.close(); }
  const ok = rows.filter(r => !r.error); out.ops[name] = { who: who || 'anonymous', samples: rows.length, errors: rows.filter(r => r.error).map(r => r.error), done: stats(ok.map(r => r.done)), feedback: stats(ok.map(r => r.feedback)), inp: stats(ok.map(r => r.inp)) };
  console.log(prof, name.padEnd(28), 'done', JSON.stringify(out.ops[name].done), 'fb', out.ops[name].feedback?.median, 'inp', out.ops[name].inp?.median, out.ops[name].errors.length ? 'ERR ' + out.ops[name].errors[0] : '');
}
const vis = (p, loc, t = 60000) => p.locator(loc).first().waitFor({ state: 'visible', timeout: t });
// The first-visit "Ready for offline use" notice covers bottom buttons for ~6 s (reported separately); it is closed first
// so these numbers measure the action itself.
const dismiss = async (p) => { const n = p.locator('div,section,li', { hasText: /Ready for offline use|অফলাইনের জন্য প্রস্তুত/ }).last(); if (await n.count().catch(() => 0)) await n.getByRole('button').last().click({ timeout: 2000 }).catch(() => 0); };
const go = (u) => async (p) => { await p.goto(B + u, { waitUntil: 'load', timeout: 90000 }); await p.waitForTimeout(600); if (process.env.WAIT_NOTICE) { await p.locator('div,section,li', { hasText: /Ready for offline use|অফলাইনের জন্য প্রস্তুত/ }).last().waitFor({ timeout: +process.env.WAIT_NOTICE }).catch(() => 0); } await dismiss(p); await p.waitForTimeout(150); };
const navClick = (href) => async (p) => { await p.evaluate((h) => { const a = [...document.querySelectorAll(`a[href="${h}"]`)][0]; a.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); a.click(); }, href); };
const tap = (loc) => async (p) => { await p.locator(loc).first().click(); };
const ONLY = process.argv[4] ? process.argv[4].split(',') : null; const want = (k) => !ONLY || ONLY.includes(k);
if (want('guest')) await measure('Guest entry', null, go('/guest'), async (p, i) => { await p.locator('main input, form input').first().fill('Rahela ' + i); await p.locator('form button[type=submit]').click(); }, (p) => p.waitForURL(u => !u.pathname.startsWith('/guest'), { timeout: 60000 }).then(() => vis(p, 'main h1')));
if (want('signin')) await measure('Sign-in', null, go('/login'), async (p) => { await p.locator('input[type=email]').fill(people.VER.email); await p.locator('input[type=password]').fill(people.VER.password); await p.locator('form button[type=submit]').click(); }, (p) => p.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 60000 }).then(() => vis(p, 'main h1')));
if (want('dest')) await measure('Open destinations list', 'VER', go('/overview'), navClick('/destinations'), (p) => vis(p, `main a[href="/destinations/${DEST.sajek}"]`));
if (want('detail')) await measure('Open destination guide', 'VER', go('/destinations'), navClick('/destinations/' + DEST.sajek), (p) => vis(p, 'main h1:has-text("Sajek")'));
if (want('search')) await measure('Search destinations', 'VER', go('/destinations'), async (p) => { await p.locator('main input[type=search], main input').first().pressSequentially('sundar', { delay: 30 }); }, (p) => p.waitForFunction(() => !document.querySelector(`main a[href*="ea432771"]`) && !!document.querySelector(`main a[href*="8ab96856"]`), null, { timeout: 30000 }));
if (want('comm')) await measure('Open Community', 'VER', go('/overview'), navClick('/communities'), (p) => vis(p, `main a[href="/communities/${sj}"]`));
if (want('feed')) await measure('Load community feed', 'VER', go('/communities'), navClick('/communities/' + sj), (p) => vis(p, 'main article h2, main article h3'));
if (want('post')) await measure('Open a post', 'VER', go('/communities/' + sj), async (p) => { await p.locator(`main a[href="/communities/posts/${people.POST_Q}"]`).first().click(); }, (p) => vis(p, 'main h1:has-text("সাজেকের")'));
if (want('reply')) await measure('Publish a reply', 'CMOD', go('/communities/posts/' + people.POST_Q), async (p, i) => { await p.locator('main textarea').last().fill(`Latency test reply ${prof} ${i} ${Date.now() % 1e5}`); await p.getByRole('button', { name: 'Reply', exact: true }).click(); }, (p, i) => vis(p, `main :text("Latency test reply ${prof} ${i}")`));
if (want('notif')) await measure('Open notifications (bell)', 'VER', go('/overview'), tap('header button[aria-haspopup], header button[aria-label*="otification"], header button[aria-label*="বিজ্ঞপ্তি"]'), (p) => vis(p, 'a[href="/account/notifications"]'));
if (want('tours')) await measure('Open Tourmate', 'VER', go('/overview'), navClick('/tours'), (p) => vis(p, 'main h1'));
if (want('tsearch')) await measure('Search tours', 'VER', go('/tours/find'), async (p) => { await p.locator('main input').first().fill('সাজেক'); await p.getByRole('button', { name: 'Search', exact: true }).click(); }, (p) => vis(p, `main a[href="/tours/${T}"]`));
if (want('topen')) await measure('Open a tour', 'PART', go('/tours'), async (p) => { await p.locator(`main a[href="/tours/${T}"]`).first().click(); }, (p) => vis(p, 'main h1:has-text("সাজেক")'));
if (want('chat')) await measure('Send a chat message', 'ORG', go(`/tours/${T}/discussion`), async (p, i) => { await p.getByPlaceholder('Message the tour').fill(`Chat latency ${prof} ${i}`); await p.getByRole('button', { name: 'Send', exact: true }).click(); }, (p, i) => vis(p, `main :text("Chat latency ${prof} ${i}")`));
if (want('planner')) await measure('Open Cost Planner', 'VER', go('/overview'), navClick('/planner'), (p) => p.waitForFunction(() => document.querySelectorAll('#planner-destination_id option').length > 1, null, { timeout: 60000 }));
if (want('calc')) await measure('Calculate an estimate', 'VER', async (p) => { await go('/planner')(p); await p.waitForFunction(() => document.querySelectorAll('#planner-destination_id option').length > 1, null, { timeout: 60000 }); await p.selectOption('#planner-destination_id', DEST.sajek); await p.waitForTimeout(800); const d = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10); await p.fill('#planner-start_date', d).catch(() => 0); }, tap('form button[type=submit]'), (p) => vis(p, 'main :text-matches("Total|total|৳")', 60000).then(() => p.waitForFunction(() => /Estimated|total/i.test(document.querySelector('main').innerText) && !/Calculating…/.test(document.querySelector('main').innerText), null, { timeout: 60000 })));
if (want('ledger')) await measure('Open Cost Splitter ledger', 'VER', go('/ledgers'), async (p) => { await p.locator(`main a[href^="/ledgers/${L}"]`).first().click(); }, (p) => vis(p, 'main :text("Total spent"), main :text("Total spending"), main h2:has-text("Total")'));
if (want('expense')) await measure('Save an expense', 'VER', async (p) => { await go(`/ledgers/${L}/expenses/new`)(p); await p.locator('main form input[inputmode=decimal]').first().waitFor({ timeout: 30000 }); }, async (p, i) => { const f = p.locator('main form').last(); await f.locator('input[inputmode=decimal]').first().fill('120'); await f.getByPlaceholder('Bus, hotel, dinner…').fill(`Tea ${prof} ${i}`); await f.locator('button[type=submit]').last().click(); }, (p, i) => vis(p, `main :text("Tea ${prof} ${i}")`));
if (want('modq')) await measure('Open moderation queue', 'CMOD', go(`/communities/${sj}`), navClick(`/communities/${sj}/moderation`), (p) => vis(p, 'main h1'));
if (want('lang')) await measure('Switch language', 'VER', go('/overview'), async (p) => { await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /^(বাংলা|English)$/.test(x.innerText.trim())); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); }); }, (p) => p.waitForFunction(() => document.documentElement.lang === 'bn', null, { timeout: 30000 }));
if (want('theme')) await measure('Switch theme', 'VER', go('/overview'), async (p) => { await p.locator('button[aria-label="Switch to night theme"]').first().click(); }, (p) => p.waitForFunction(() => document.documentElement.classList.contains('dark'), null, { timeout: 30000 }));
fs.mkdirSync(`${QA}/performance`, { recursive: true }); const f = `${QA}/performance/ops_${prof}${ONLY ? '_' + ONLY.join('-') : ''}.json`; fs.writeFileSync(f, JSON.stringify(out, null, 1)); await br.close();
