// #211: author with a held post opens a community with no published posts.
import { chromium, B, ctxOpts, prefs, session, Rec, shot } from './lib23.mjs';
const R = new Rec('regression_ui_211', { kind: 'regression' }); const br = await chromium.launch(); const c = await br.newContext({ ...ctxOpts('390x844'), storageState: await session(br, 'PEND') }); await prefs(c, 'bn', 'light'); const p = await c.newPage();
await p.goto(`${B}/communities/cox-travellers`); await p.waitForTimeout(3000); const g = await p.evaluate(() => document.body.innerText);
const empty = /এখনো কোনো পোস্ট নেই|No posts yet/.test(g), waiting = /অপেক্ষা|পর্যালোচনা|waiting|review/i.test(g);
R.add('TC-COM-004', 'Community', '#211 Author whose only post is waiting for review opens a community with no published posts', 'Feed says their post is waiting, not "No posts yet. Ask the first question."', `"no posts yet" shown=${empty}; waiting/review mentioned=${waiting}; ${(g.match(/[^\n]*(এখনো কোনো পোস্ট নেই|অপেক্ষা)[^\n]*/) || [''])[0].slice(0, 160)}`, !empty || waiting, { issue: '#211', evidence: await shot(p, 'regression', 'REG-211-empty-community-author', { fullPage: true }), note: 'replaces the earlier TC-COM-004 row, which used a community that already had published posts' });
R.done(); await br.close();
