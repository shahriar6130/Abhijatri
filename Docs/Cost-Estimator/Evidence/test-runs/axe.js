const { chromium } = require('playwright'); const fs=require('fs');
const axe=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1280,height:900}});
  const page=await ctx.newPage();
  for (const lang of ['en','bn']) {
  await ctx.addInitScript(l=>{ try{localStorage.setItem('abhijatri_lang',l)}catch(e){} }, lang);
  await page.goto('http://localhost:4173/planner',{waitUntil:'networkidle'});
  await page.selectOption('#planner-destination_id','a3933bfe-c594-5826-ac28-f889ab588737');
  await page.waitForSelector('input[name=intercity_transport]');
  await page.fill('#planner-start_date','2027-01-07'); await page.fill('#planner-party','4');
  await page.check('input[name=intercity_transport][value="bus-dhaka"]'); await page.check('input[name=accommodation][value="hotel-room"]');
  await page.locator('button[type=submit]').first().click(); await page.waitForTimeout(3000);
  await page.addScriptTag({content:axe});
  const r=await page.evaluate(async()=> await axe.run(document.querySelector('main'),{runOnly:['wcag2a','wcag2aa','wcag21aa','best-practice']}));
  console.log('LANG',lang,'violations', r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length, help:v.help, ex:v.nodes.slice(0,2).map(n=>n.target.join(' ')+' :: '+(n.failureSummary||'').slice(0,160))})));
  }
  // keyboard: tab through first 25 stops
  const stops=[]; await page.goto('http://localhost:4173/planner',{waitUntil:'networkidle'}); await page.focus('#planner-destination_id');
  for(let i=0;i<20;i++){ await page.keyboard.press('Tab'); stops.push(await page.evaluate(()=>{const e=document.activeElement; const cs=getComputedStyle(e); return (e.id||e.name||e.tagName)+'|'+(e.innerText||e.value||'').slice(0,20)+'|outline:'+cs.outlineStyle+'/'+cs.boxShadow.slice(0,20)})); }
  console.log(stops.join('\n'));
  await b.close();
})();
