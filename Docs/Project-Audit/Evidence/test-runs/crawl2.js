const { chromium } = require('playwright');
const fs=require('fs'); const axeSrc=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
const BASE='http://localhost:4173';
const run=JSON.parse(fs.readFileSync('/tmp/audit/e2e_results.json')).run;
(async()=>{
  const b=await chromium.launch(); const out=[];
  for (const vp of [{name:'desktop',width:1366,height:800},{name:'mobile',width:360,height:740}]) {
  const ctx=await b.newContext({viewport:{width:vp.width,height:vp.height}}); const p=await ctx.newPage();
  let errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))}); p.on('pageerror',e=>errs.push('PAGEERROR '+String(e).slice(0,160)));
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500);
  if((await p.evaluate(()=>document.documentElement.lang))!=='en'){ await p.getByRole('button',{name:'English'}).first().click(); await p.waitForTimeout(500);}  
  await p.getByLabel(/Email/i).first().fill(`member-${run}@example.com`); await p.getByLabel(/^Password/i).first().fill('Passw0rdE2eTest');
  await p.getByRole('button',{name:/^Sign in$/}).last().click(); await p.waitForTimeout(3000);
  console.log(vp.name,'after login', p.url());
  const routes=['/overview','/account/reviews','/account/appeals','/account/notifications','/account/reports','/trips','/tours','/tours/new','/tours/find','/tours/preferences','/communities','/communities/new','/ledgers','/ledgers/new','/verify','/account/delete'];
  for(const r of routes){ errs=[]; await p.goto(BASE+r,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500);
    const info=await p.evaluate(()=>({overflow:document.documentElement.scrollWidth>window.innerWidth+1, sw:document.documentElement.scrollWidth, h1:[...document.querySelectorAll('h1')].map(h=>h.textContent.trim()).slice(0,1).join(''), title:document.title}));
    let axe=null; if(vp.name==='desktop'){ await p.addScriptTag({content:axeSrc}); axe=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}); return r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:v.nodes[0]&&v.nodes[0].target.join(' '), html:v.nodes[0]&&v.nodes[0].html.slice(0,140), msg:v.nodes[0]&&v.nodes[0].failureSummary.slice(0,200)}));}); }
    const file=`/tmp/audit/shots/member-${vp.name}${r.replace(/[^a-z0-9]+/gi,'-')}.png`; await p.screenshot({path:file});
    out.push({vp:vp.name,route:r,...info,errors:errs,axe,file});
    console.log(vp.name,r,info.h1,info.overflow?'OVERFLOW '+info.sw:'',errs.length?'ERR '+errs.join(' | ').slice(0,250):'',axe&&axe.length?'axe:'+JSON.stringify(axe).slice(0,400):'');
  }
  await ctx.close(); }
  fs.writeFileSync('/tmp/audit/crawl2.json',JSON.stringify(out,null,1)); await b.close();
})();
