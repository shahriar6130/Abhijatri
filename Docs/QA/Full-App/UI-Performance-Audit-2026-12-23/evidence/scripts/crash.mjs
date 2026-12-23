// Who gets the crash screen on a tour page? Reproduce per viewer, capture the console error.
import { chromium, B, people, ctxOpts, prefs, session, shot, settle } from './lib23.mjs';
const br = await chromium.launch(); const T = people.TOUR;
for (const who of ['PEND', 'VER', 'MEMBER', null, 'PART', 'ORG']) { for (const lang of ['bn', 'en']) { const c = await br.newContext({ ...ctxOpts('390x844'), ...(who ? { storageState: await session(br, who) } : {}) }); await prefs(c, lang, 'light'); const p = await c.newPage(); const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 260)); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message.slice(0, 200)));
  const api = []; p.on('response', r => { if (r.url().includes(`/tours/${T}`) || r.url().includes('/tours/access')) api.push(`${r.status()} ${new URL(r.url()).pathname.replace(T, ':t')}`); });
  await p.goto(B + `/tours/${T}`); await settle(p, 1800); const crashed = /কিছু একটা ভুল হয়েছে|Something went wrong/.test(await p.locator('main').innerText().catch(() => ''));
  console.log(`${who || 'anonymous'} ${lang}: crash=${crashed} api=[${[...new Set(api)].join(', ')}]`); if (crashed) { console.log('   console:', errs.filter(e => !/favicon/.test(e)).slice(0, 3).join(' || ')); await shot(p, 'journeys', `TOUR-crash-${who || 'anon'}-${lang}`); }
  await c.close(); } }
await br.close();
