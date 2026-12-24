const { chromium } = require('playwright');
const BASE='http://localhost:4173';
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1366,height:900}}); const p=await ctx.newPage();
  const log=(...a)=>console.log(...a);
  await p.goto(BASE+'/planner',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500);
  if((await p.evaluate(()=>document.documentElement.lang))!=='en'){ await p.getByRole('button',{name:'English'}).first().click(); await p.waitForTimeout(800);}  
  const combo = p.getByRole('combobox').first(); log('combos', await p.getByRole('combobox').count());
  await combo.click(); await p.waitForTimeout(500);
  await p.getByRole('option',{name:/Cox/}).click(); await p.waitForTimeout(1500);
  const d=new Date(Date.now()+20*864e5).toISOString().slice(0,10);
  await p.getByLabel('Start date').fill(d);
  await p.getByLabel('Number of travellers').fill('4');
  await p.waitForTimeout(800);
  log('choices', await p.evaluate(()=>[...document.querySelectorAll('main fieldset legend, main h2, main h3')].map(e=>e.textContent.trim()).join(' | ')));
  await p.getByRole('button',{name:'Calculate cost'}).click(); await p.waitForTimeout(4000);
  const res=(await p.locator('main').innerText()).replace(/\n+/g,' | ');
  const i=Math.max(0,res.indexOf('Total'));
  log('PLANNER result', res.slice(i, i+1500) + ' ||| URL ' + p.url());
  await p.screenshot({path:'/tmp/audit/shots/J5-planner-result.png', fullPage:true});
  await b.close();
})();
