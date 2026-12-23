// How often does WebKit report "Unable to preload CSS" for the fonts chunk on a fresh visit? (8 fresh contexts; / then overview)
import fs from 'fs'; import { webkit, B, ctxOpts, prefs, QA } from './lib23.mjs';
const br = await webkit.launch(); const out = [];
for (let i = 0; i < 8; i++) { const c = await br.newContext(ctxOpts('390x844')); await prefs(c, 'bn', 'light'); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 140))); const failed = []; p.on('requestfailed', r => failed.push(new URL(r.url()).pathname + ' ' + r.failure()?.errorText));
  await p.goto(B + '/'); await p.waitForTimeout(800); await p.goto(B + '/overview'); await p.waitForTimeout(1500); const fontsOk = await p.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family)); out.push({ run: i + 1, errors: errs, failed, fontsLoaded: [...new Set(fontsOk)] }); await c.close(); }
console.log(out.map(o => JSON.stringify(o)).join('\n')); fs.writeFileSync(`${QA}/evidence/webkit_font_preload.json`, JSON.stringify(out, null, 1)); await br.close();
