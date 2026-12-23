// Offline pack and PWA audit on the production build: node off23.mjs <A|B|C>
// A: install, save a pack, go offline, real browser restart offline, open the promised content.
// B: interrupted save + retry, duplicate prevention, cancel, delete and storage, two packs, Slow 3G save time.
// C: offline tour chat (queued message, reconnection, no duplicate, right author) and account switching.
import fs from 'fs'; import { chromium, B, DEST, people, Rec, shot, ctxOpts, S, QA } from './lib23.mjs';
import { PROFILES, throttle } from './perf23.mjs';
const part = process.argv[2]; const R = new Rec('offline_' + part, { kind: 'offline', viewport: '390x844' }); let k = { A: 0, B: 40, C: 70, D: 80 }[part];
const id = () => `TC-OFF-${String(++k).padStart(3, '0')}`; const M = 'Offline / PWA';
const dir = `${S}/profiles/off23_${part}`; fs.rmSync(dir, { recursive: true, force: true });
const open = async (lang = 'bn') => { const c = await chromium.launchPersistentContext(dir, { ...ctxOpts('390x844'), serviceWorkers: 'allow' }); await c.addInitScript((l) => { if (!localStorage.getItem('abhijatri_lang')) localStorage.setItem('abhijatri_lang', l); }, lang); return c; };
const est = (p) => p.evaluate(async () => { const e = await navigator.storage.estimate(); return Math.round((e.usage || 0) / 1024); });
const swReady = (p) => p.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise(r => setTimeout(() => r(false), 15000))]); return { ready: r, controlled: !!navigator.serviceWorker.controller, caches: await caches.keys() }; });
const text = (p) => p.locator('main').innerText({ timeout: 8000 }).catch(() => '');
async function guestIn(p, name) { await p.goto(B + '/guest'); await p.locator('main input, form input').first().fill(name); await p.locator('form button[type=submit]').click(); await p.waitForURL(u => !u.pathname.startsWith('/guest'), { timeout: 15000 }); await p.waitForTimeout(500); }
async function savePack(p, destName, beforeClick) { await p.goto(B + '/offline-packs'); await p.waitForTimeout(1200); if (beforeClick) await beforeClick(); const row = p.locator('section[aria-labelledby="save-heading"] li', { hasText: destName }); const t0 = Date.now(); await row.getByRole('button').first().click(); let sawProgress = false; const end = Date.now() + 120000;
  while (Date.now() < end) { if (await row.locator('[role=status]').count().catch(() => 0)) sawProgress = true; if (!(await row.count())) break; const t = await row.innerText().catch(() => ''); if (/আবার চেষ্টা|Try again/.test(t)) return { ms: Date.now() - t0, failed: t, sawProgress }; await p.waitForTimeout(100); }
  return { ms: Date.now() - t0, sawProgress }; }
if (part === 'A') {
  let c = await open(); let p = c.pages()[0] || await c.newPage();
  const t0 = Date.now(); await p.goto(B + '/'); const sw = await swReady(p); await p.reload(); await p.waitForTimeout(800); const sw2 = await swReady(p);
  R.add(id(), M, 'First visit to / on the production build', 'Service worker installs and controls the page after a reload; app shell is cached', `ready=${sw.ready} controlled after reload=${sw2.controlled}; caches=${sw2.caches.join(', ')}; ${Date.now() - t0} ms`, sw.ready && sw2.controlled && sw2.caches.length > 0, { module: M });
  await guestIn(p, 'রাহেলা খাতুন'); const before = await est(p);
  const s1 = await savePack(p, 'সাজেক'); const after = await est(p);
  R.add(id(), M, 'Save the Sajek pack from Offline packs (broadband)', 'Saved with visible progress; listed as Ready', `took ${s1.ms} ms; progress shown=${s1.sawProgress}; storage ${before}→${after} KiB (+${after - before} KiB)${s1.failed ? '; FAILED: ' + s1.failed : ''}`, !s1.failed && s1.sawProgress, { evidence: await shot(p, 'offline', 'OFF-A-pack-saved', { fullPage: true }), ms: s1.ms, kib: after - before });
  const lst = await text(p); R.add(id(), M, 'Saved pack appears in the list', 'Shows Ready, snapshot date and valid-until', lst.slice(0, 300).replace(/\n/g, ' | '), /প্রস্তুত|Ready/.test(lst));
  // planner estimate kept on the device (#181)
  await p.goto(B + '/planner'); await p.waitForFunction(() => document.querySelectorAll('#planner-destination_id option').length > 1, null, { timeout: 20000 }); await p.selectOption('#planner-destination_id', DEST.sajek); await p.waitForTimeout(700);
  await p.fill('#planner-start_date', new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10)).catch(() => 0); await p.locator('form button[type=submit]').click(); await p.waitForTimeout(2500); const onlineEst = (await text(p)).match(/৳\s?[০-৯,]+/g)?.slice(0, 3) || [];
  R.add(id(), 'Cost Planner', 'Guest calculates a Sajek estimate online', 'An estimate total is shown', onlineEst.join(' '), onlineEst.length > 0, { evidence: await shot(p, 'offline', 'OFF-A-estimate-online', { fullPage: true }) });
  // offline in the same session
  await c.setOffline(true); await p.goto(B + '/destinations/' + DEST.sajek).catch(() => 0); await p.waitForTimeout(1500); let g = await text(p);
  R.add(id(), M, 'Offline (same session): open the saved Sajek guide', 'Guide name, summary, advisories and emergency numbers appear', `h1 present=${/সাজেক/.test(g)}; advisories=${/সতর্ক|নোটিশ|advisor/i.test(g)}; 999=${/৯৯৯|999/.test(g)}; ${g.length} chars`, /সাজেক/.test(g) && /৯৯৯|999/.test(g), { evidence: await shot(p, 'offline', 'OFF-A-guide-offline', { fullPage: true }) });
  await c.close();
  // real browser restart, offline from the start
  c = await open(); await c.setOffline(true); p = c.pages()[0] || await c.newPage(); const t1 = Date.now();
  let okNav = true; await p.goto(B + '/destinations/' + DEST.sajek).catch(() => { okNav = false; }); await p.waitForSelector('main h1', { timeout: 15000 }).catch(() => 0); const openMs = Date.now() - t1; g = await text(p);
  const imgs = await p.evaluate(() => [...document.querySelectorAll('main img')].map(i => ({ ok: i.complete && i.naturalWidth > 0, src: i.currentSrc.slice(-40) })));
  R.add(id(), M, 'Browser restarted offline: open the Sajek guide directly by its address', 'Guide opens from the pack within a few seconds', `navigated=${okNav}; ${openMs} ms; h1=${/সাজেক/.test(g)}; text ${g.length} chars`, okNav && /সাজেক/.test(g), { evidence: await shot(p, 'offline', 'OFF-A-restart-guide', { fullPage: true }), ms: openMs });
  R.add(id(), M, 'Offline guide sections after restart', 'Safety advisories, emergency numbers, how to get there, costs', `advisories=${/সতর্ক|নোটিশ|পরামর্শ/.test(g)}; 999=${/৯৯৯|999/.test(g)}; getting there=${/যাওয়া|যাতায়াত|পৌঁছা/.test(g)}; costs=${/খরচ|৳/.test(g)}`, /৯৯৯|999/.test(g) && /খরচ|৳/.test(g));
  R.add(id(), M, 'Offline guide images after restart', 'Pack images show (or a clear placeholder)', `${imgs.filter(i => i.ok).length}/${imgs.length} images loaded`, imgs.length === 0 || imgs.filter(i => i.ok).length === imgs.length, { evidence: await shot(p, 'offline', 'OFF-A-restart-guide-top') });
  const map = await p.evaluate(() => { const m = document.querySelector('.leaflet-container'); if (!m) return 'no map'; const tiles = [...m.querySelectorAll('img.leaflet-tile')]; return `${tiles.filter(t => t.complete && t.naturalWidth > 0).length}/${tiles.length} tiles; note: ${(m.closest('section')?.innerText || '').match(/অফলাইন[^।]*|offline[^.]*/i)?.[0] || 'none'}`; });
  R.add(id(), M, 'Offline map after restart', 'Either the map works or the page says the map needs internet', map, /tiles|note: (?!none)/.test(map) ? (/note: none/.test(map) && !/[1-9]\d*\/\d+ tiles/.test(map) ? false : true) : true);
  await p.goto(B + '/offline-packs').catch(() => 0); await p.waitForTimeout(1500); g = await text(p);
  R.add(id(), M, 'Offline packs page after an offline restart', 'Pack listed and openable; offline state explained; no "Save" list that cannot work', g.slice(0, 260).replace(/\n/g, ' | '), /সাজেক/.test(g), { evidence: await shot(p, 'offline', 'OFF-A-restart-packs', { fullPage: true }) });
  await p.goto(B + '/planner').catch(() => 0); await p.waitForTimeout(2000); g = await text(p); const offEst = g.match(/৳\s?[০-৯,]+/g)?.slice(0, 3) || [];
  R.add(id(), 'Cost Planner', 'Guest opens the planner offline after a restart (#181)', 'The kept Sajek estimate is shown, marked as saved on this device', `${offEst.join(' ') || 'no amounts'}; ${g.slice(0, 200).replace(/\n/g, ' | ')}`, offEst.length > 0, { evidence: await shot(p, 'offline', 'OFF-A-restart-planner', { fullPage: true }) });
  await p.goto(B + '/destinations/' + DEST.cox).catch(() => 0); await p.waitForTimeout(1500); g = await text(p);
  R.add(id(), M, 'Offline: open a guide that was NOT saved (Cox\'s Bazar)', 'Clear message that it is not saved, with a way to the saved packs', g.slice(0, 240).replace(/\n/g, ' | '), /অফলাইন|সংরক্ষ|offline|saved/i.test(g) && !/Failed to fetch|TypeError/.test(g), { evidence: await shot(p, 'offline', 'OFF-A-restart-unsaved', { fullPage: true }) });
  for (const [u, nm] of [['/', 'front page'], ['/overview', 'overview'], ['/communities', 'Community'], ['/tours', 'Tours'], ['/reviews/write', 'write a review']]) { await p.goto(B + u).catch(() => 0); await p.waitForTimeout(1200); g = await text(p); const bad = /Failed to fetch|TypeError|NetworkError|undefined|ERR_/.test(g) || g.trim().length < 20;
    R.add(id(), M, `Offline after restart: open ${nm}`, 'Page opens from the app shell and explains what needs internet; no raw error', g.slice(0, 200).replace(/\n/g, ' | ') || '(empty)', !bad, { evidence: await shot(p, 'offline', `OFF-A-restart-${nm.replace(/\W+/g, '-')}`) }); }
  await c.setOffline(false); await p.goto(B + '/offline-packs'); await p.waitForTimeout(2500); g = await text(p);
  R.add(id(), M, 'Back online: Offline packs page', 'Pack still Ready (or offers an update); the save list returns', g.slice(0, 200).replace(/\n/g, ' | '), /প্রস্তুত|Ready|হালনাগাদ/.test(g));
  await c.close();
}
if (part === 'B') {
  let c = await open(); let p = c.pages()[0] || await c.newPage(); await p.goto(B + '/'); await swReady(p); await guestIn(p, 'Rahim Uddin');
  // interrupted: the pack download request fails once
  let fail = 2; const SUND = /\/api\/v1\/destinations\/8ab96856-f97c-5110-b814-52bde65ec695\/pack(\/|\?|$)/; const arm = async () => { await c.route(SUND, async (r) => { if (fail > 0 && r.request().method() === 'GET') { fail -= 1; console.log('aborted', new URL(r.request().url()).pathname.replace(/[0-9a-f-]{36}/, '{id}')); return r.abort('internetdisconnected'); } return r.continue(); }); };
  const s = await savePack(p, 'সুন্দরবন', arm); R.add(id(), M, 'Connection drops while saving the Sundarbans pack (both the first try and the app\'s automatic retry fail)', 'Clear failure message and a Try again button; nothing half-saved shown as Ready', s.failed ? s.failed.replace(/\n/g, ' | ') : `no failure shown (${s.ms} ms)`, !!s.failed && /আবার চেষ্টা/.test(s.failed), { evidence: await shot(p, 'offline', 'OFF-B-interrupted', { fullPage: true }) });
  const row = p.locator('section[aria-labelledby="save-heading"] li', { hasText: 'সুন্দরবন' }); if (await row.count()) { await row.getByRole('button').first().click(); await p.waitForTimeout(4000); }
  let g = await text(p); R.add(id(), M, 'Try again after the interrupted save', 'Pack saves and shows Ready', g.slice(0, 220).replace(/\n/g, ' | '), /সুন্দরবন[\s\S]{0,200}(প্রস্তুত|Ready)/.test(g) || !(await row.count()));
  await c.unroute(SUND);
  // duplicate prevention: double-click Save quickly on a second pack
  await p.goto(B + '/offline-packs'); await p.waitForTimeout(1200); const rows0 = await p.locator('main li').count(); const r2 = p.locator('section[aria-labelledby="save-heading"] li', { hasText: 'সিলেট' }); await r2.getByRole('button').first().dblclick().catch(() => 0); await p.waitForTimeout(5000);
  const dup = await p.evaluate(() => [...document.querySelectorAll('main li')].filter(l => /সিলেট/.test(l.innerText)).length); R.add(id(), M, 'Double-tap Save on the Sylhet pack', 'Saved once; one entry', `${dup} Sylhet entries`, dup === 1, { evidence: await shot(p, 'offline', 'OFF-B-two-packs', { fullPage: true }) });
  // cancel during a slow save (Slow 3G)
  const cdp = await throttle(p, PROFILES.slow3g); await p.goto(B + '/offline-packs'); await p.waitForTimeout(2500); const r3 = p.locator('section[aria-labelledby="save-heading"] li', { hasText: 'বান্দরবান' });
  if (await r3.count()) { await r3.getByRole('button').first().click(); await p.waitForTimeout(700); const cancel = r3.getByRole('button', { name: 'বাতিল' }); const hasCancel = await cancel.count(); if (hasCancel) await cancel.click(); await p.waitForTimeout(1500); g = await r3.innerText().catch(() => '(row gone)');
    R.add(id(), M, 'Cancel a pack save on Slow 3G', 'Cancel is offered; after it the row offers Save again and nothing is stored', `cancel shown=${!!hasCancel}; row now: ${g.replace(/\n/g, ' | ').slice(0, 120)}`, !!hasCancel && /সংরক্ষণ করুন/.test(g)); }
  // full save time on Slow 3G
  const s3 = await savePack(p, 'বান্দরবান'); R.add(id(), 'Performance', 'Save the Bandarban pack on Slow 3G (400 ms, 400 kbps, CPU ×4)', 'Finishes with progress shown; under 30 s', `${s3.ms} ms; progress=${s3.sawProgress}${s3.failed ? '; failed: ' + s3.failed : ''}`, !s3.failed && s3.ms < 30000, { ms: s3.ms }); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  // delete a pack
  await p.goto(B + '/offline-packs'); await p.waitForTimeout(1200); const u0 = await est(p); const del = p.locator('main li', { hasText: 'সিলেট' }).getByRole('button', { name: 'মুছুন' }).first();
  if (await del.count()) { await del.click(); await p.waitForTimeout(400); const confirm = p.getByRole('button', { name: 'মুছুন' }).last(); await confirm.click(); await p.waitForTimeout(1500); }
  const u1 = await est(p); g = await text(p); R.add(id(), M, 'Delete the Sylhet pack', 'Asks first, then removes it and frees space', `storage ${u0}→${u1} KiB; Sylhet listed as saved: ${/সিলেট[\s\S]{0,80}প্রস্তুত/.test(g)}`, u1 <= u0 && !/সিলেট[\s\S]{0,80}প্রস্তুত/.test(g), { evidence: await shot(p, 'offline', 'OFF-B-after-delete', { fullPage: true }) });
  await c.close();
}
if (part === 'C') {
  // offline tour chat: participant writes while offline, then reconnects
  const ss = JSON.parse(fs.readFileSync(`${S}/state/ss23_PART.json`, 'utf8')); let c = await open(); await c.addCookies(ss.cookies); let p = c.pages()[0] || await c.newPage();
  await p.goto(B + `/tours/${people.TOUR}/discussion`); await p.waitForTimeout(2500); await c.setOffline(true); await p.waitForTimeout(800);
  const msg = 'অফলাইনে লেখা বার্তা ' + Date.now() % 1e5; const box = p.getByPlaceholder(/ট্যুরের সবাইকে/); await box.fill(msg); await p.getByRole('button', { name: 'পাঠান', exact: true }).click().catch(() => 0); await p.waitForTimeout(1500);
  let g = await text(p); R.add(id(), 'Tours', 'Tour chat: send a message while offline', 'Message shown as waiting/queued with a clear state; not silently lost', (g.match(new RegExp(msg + '[\\s\\S]{0,120}')) || ['not shown'])[0].replace(/\n/g, ' | '), g.includes(msg), { evidence: await shot(p, 'offline', 'OFF-C-chat-offline', { fullPage: true }) });
  await c.setOffline(false); await p.waitForTimeout(6000); await p.reload(); await p.waitForTimeout(2500); g = await text(p); const count = g.split(msg).length - 1;
  R.add(id(), 'Tours', 'Tour chat: reconnect after the offline message', 'Sent exactly once, under the participant\'s name', `${count} copies after reconnect + reload`, count === 1, { evidence: await shot(p, 'offline', 'OFF-C-chat-reconnected', { fullPage: true }) });
  const api = await p.evaluate(async (t) => { const r = await fetch(`/api/v1/tours/${t}/messages?limit=50`, { credentials: 'include' }); return r.ok ? (await r.json()) : null; }, people.TOUR); const mine = (api?.items || api?.messages || []).filter(m => (m.body || '').includes(msg));
  R.add(id(), 'Tours', 'Server copy of the offline message', 'One message, author = the participant', JSON.stringify(mine.map(m => m.sender?.display_name || m.author?.display_name || m.sender_name || m.author_name || '?')), mine.length === 1);
  await c.close();
}
if (part === 'D') {
  // #146 / #147 on a shared phone: a participant's unsent message and saved chat after they sign out and someone else signs in
  const ss = JSON.parse(fs.readFileSync(`${S}/state/ss23_PART.json`, 'utf8')); const c = await open(); await c.addCookies(ss.cookies); const p = c.pages()[0] || await c.newPage();
  await p.goto(B + `/tours/${people.TOUR}/discussion`); await p.waitForTimeout(3000);
  const POST = new RegExp(`/api/v1/tours/${people.TOUR}/messages$`); await c.route(POST, r => r.request().method() === 'POST' ? r.abort('internetdisconnected') : r.continue());
  const msg = 'ভাগের ফোনে না-পাঠানো বার্তা ' + Date.now() % 1e5; await p.getByPlaceholder(/ট্যুরের সবাইকে/).fill(msg); await p.getByRole('button', { name: 'পাঠান', exact: true }).click().catch(() => 0); await p.waitForTimeout(2000);
  const dump = () => p.evaluate(async () => { const dbs = (await indexedDB.databases()).map(d => d.name); const out = {}; for (const name of dbs) { const db = await new Promise((res, rej) => { const q = indexedDB.open(name); q.onsuccess = () => res(q.result); q.onerror = rej; }); for (const st of ['chat_messages', 'chat_outbox']) { if (!db.objectStoreNames.contains(st)) continue; out[st] = await new Promise(res => { const q = db.transaction(st).objectStore(st).count(); q.onsuccess = () => res(q.result); }); } db.close(); } return out; });
  const before = await dump(); const queued = (await p.evaluate(() => document.body.innerText)).includes(msg); await shot(p, 'offline', 'OFF-D-before-signout', { fullPage: true });
  await p.getByRole('button', { name: 'মেনু খুলুন' }).click(); await p.waitForTimeout(600); await shot(p, 'offline', 'OFF-D-menu-open'); const so = p.getByRole('button', { name: 'সাইন আউট', exact: true }); const soN = await so.count(); console.log('sign-out buttons', soN); if (soN) await so.first().click(); await p.waitForTimeout(1200); const dlg = p.getByRole('dialog').or(p.getByRole('alertdialog')); const warn = (await dlg.count()) ? (await dlg.first().innerText()).replace(/\n+/g, ' | ') : 'no warning'; await shot(p, 'offline', 'OFF-D-signout-warning');
  R.add(id(), 'Tours', 'Shared phone: sign out while a chat message is unsent (#146)', 'The member is warned that the unsent message will be deleted, not sent later', warn.slice(0, 220), /পাঠানো হয়নি|unsent|not been sent/i.test(warn), { evidence: 'screenshots/offline/OFF-D-signout-warning.png' });
  if (await dlg.count()) await dlg.first().getByRole('button', { name: /সাইন আউট/ }).click(); await p.waitForTimeout(3000); await shot(p, 'offline', 'OFF-D-after-signout');
  const sess = await p.evaluate(async () => (await fetch('/api/v1/auth/session', { credentials: 'include' })).json().catch(() => null)); console.log('session after sign-out', JSON.stringify(sess).slice(0, 80)); const after = await dump();
  R.add(id(), 'Tours', 'Shared phone: participant signs out with an unsent chat message and saved chat (#147)', 'Saved chat and the unsent message are removed from the device at sign-out', `queued before sign-out=${queued}; stores before=${JSON.stringify(before)}; after sign-out=${JSON.stringify(after)}`, queued && (after.chat_messages || 0) === 0 && (after.chat_outbox || 0) === 0);
  await c.unroute(POST); await p.goto(B + '/login'); await p.locator('input[type=email]').fill(people.REQ.email); await p.locator('input[type=password]').fill(people.REQ.password); await p.locator('form button[type=submit]').click(); await p.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await p.goto(B + `/tours/${people.TOUR}/discussion`); await p.waitForTimeout(8000); await p.reload(); await p.waitForTimeout(2500);
  const api = await p.evaluate(async (t) => { const r = await fetch(`/api/v1/tours/${t}/messages?limit=50`, { credentials: 'include' }); return r.ok ? (await r.json()) : null; }, people.TOUR); const copies = (api?.items || []).filter(m => (m.body || '').includes(msg));
  R.add(id(), 'Tours', 'Shared phone: the next person (another tour member) signs in and opens the discussion (#146)', "The first person's unsent message is never sent under the next person's name", `${copies.length} copies on the server; senders=${JSON.stringify(copies.map(m => m.sender))}`, copies.length === 0, { evidence: await shot(p, 'offline', 'OFF-D-shared-phone-next-person', { fullPage: true }) });
  await c.close();
}
R.done();
