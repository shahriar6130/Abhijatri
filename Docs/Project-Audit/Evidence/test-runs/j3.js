const { chromium } = require('playwright');
const BASE='http://localhost:4173';
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1366,height:900}}); const p=await ctx.newPage();
  const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});
  const log=(...a)=>console.log(...a);
  await p.goto(BASE+'/guest',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000);
  if((await p.evaluate(()=>document.documentElement.lang))!=='en'){ await p.getByRole('button',{name:'English'}).first().click(); await p.waitForTimeout(800);}  
  await p.getByRole('button',{name:'Continue as guest'}).click().catch(()=>{}); await p.waitForTimeout(800);
  await p.locator('input').first().fill('Audit Guest UI'); await p.getByRole('button',{name:'Continue'}).last().click(); await p.waitForTimeout(2000);
  log('after guest entry', p.url());
  await p.goto(BASE+'/reviews/write',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500);
  const form=p.locator('main');
  await p.getByRole('combobox').first().click().catch(()=>{}); await p.waitForTimeout(300);
  const opt=p.getByRole('option',{name:/Cox/}); if(await opt.count()) await opt.click(); else await form.locator('select').first().selectOption({label:"Cox's Bazar"}).catch(e=>log('sel',e.message.slice(0,80)));
  await p.waitForTimeout(500);
  log('labels', await p.evaluate(()=>[...document.querySelectorAll('main label')].map(l=>l.textContent.trim().slice(0,40)).join(' | ')));
  // stars: radio groups
  const radios = await p.locator('main input[type=radio]').count(); log('radios', radios);
  log('star buttons', await p.locator('main [role=radio]').count());
  const groups=p.locator('main [role=radiogroup]'); const gc=await groups.count(); log('groups',gc);
  for(let i=0;i<gc;i++){ await groups.nth(i).locator('[role=radio]').nth(3).click(); }
  const mv=p.getByLabel('Month of visit'); log('month type', await mv.getAttribute('type'));
  const now=new Date(); const ym=now.toISOString().slice(0,7);
  if((await mv.getAttribute('type'))==='month') await mv.fill(ym); else { await mv.click(); }
  for (const lab of ['Traveller type','Comfort tier','Review language']) { const el=p.getByLabel(lab); const tag=await el.evaluate(e=>e.tagName); if(tag==='SELECT'){ const o=await el.locator('option').nth(1).getAttribute('value'); await el.selectOption(o);} else { await el.click(); await p.getByRole('option').nth(0).click(); } }
  await p.getByLabel('Title').fill('UI audit review title');
  await p.getByLabel('Your note (required)').fill('Written through the browser during the audit, with enough detail to pass the minimum length rule.');
  await p.getByLabel('I have read the notice and agree.').check();
  await p.screenshot({path:'/tmp/audit/shots/J3-write-review-form.png', fullPage:true});
  await p.getByRole('button',{name:/Submit|Send/}).last().click(); await p.waitForTimeout(4000);
  log('after submit', p.url(), (await p.locator('main').innerText()).slice(0,600).replace(/\n+/g,' | '));
  await p.screenshot({path:'/tmp/audit/shots/J3-review-submitted.png', fullPage:false});
  log('errors', errs.slice(0,5));
  await b.close();
})();
