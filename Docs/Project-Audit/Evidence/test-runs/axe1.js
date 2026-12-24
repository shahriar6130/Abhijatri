const { chromium } = require('playwright'); const fs=require('fs'); const axeSrc=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
(async()=>{ const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1366,height:800}}); const p=await ctx.newPage();
 for (const lang of ['bn','en']) for (const r of ['/guest','/verify']) { await p.goto('http://localhost:4173'+r,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000);
  if((await p.evaluate(()=>document.documentElement.lang))!==lang){ await p.getByRole('button',{name:lang==='en'?'English':'বাংলা'}).first().click(); await p.waitForTimeout(600);}  
  await p.addScriptTag({content:axeSrc}); const v=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:['wcag2aa']}); return r.violations.map(v=>v.nodes.map(n=>({id:v.id,html:n.html.slice(0,160),msg:n.failureSummary.slice(0,260)})));});
  console.log(lang, r, JSON.stringify(v));
  const el = await p.$('code'); if (el && r==='/guest') await el.screenshot({path:`/tmp/audit/shots/contrast-guest-${lang}.png`}).catch(()=>{});
  await p.screenshot({path:`/tmp/audit/shots/contrast${r.replace('/','-')}-${lang}.png`});
 } await b.close(); })();
