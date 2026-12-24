const { chromium } = require('playwright');
const BASE='http://localhost:4173';
(async()=>{
  const dests=(await (await fetch('http://localhost:8000/api/v1/destinations?limit=50')).json()).items;
  const cox=dests.find(d=>JSON.stringify(d).includes('Cox')).id;
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1366,height:800}}); const p=await ctx.newPage();
  const log=(...a)=>console.log(...a);
  await p.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await p.evaluate(()=>localStorage.setItem('abhijatri.lang','en')).catch(()=>{});
  await p.goto(BASE+'/offline-packs',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500);
  if((await p.evaluate(()=>document.documentElement.lang))!=='en'){ await p.getByRole('button',{name:'English'}).first().click(); await p.waitForTimeout(800);}  
  const sw = await p.evaluate(async()=>{ const r=await navigator.serviceWorker.getRegistration(); return !!(r&&r.active); });
  log('SW active', sw);
  const row = p.locator('li,article,div').filter({hasText:"Cox's Bazar"}).filter({has:p.getByRole('button',{name:/Save/})}).last();
  await row.getByRole('button',{name:/Save/}).click(); await p.waitForTimeout(4000);
  log('PACKS after save', (await p.locator('main').innerText()).slice(0,400).replace(/\n+/g,' | '));
  await p.screenshot({path:'/tmp/audit/shots/J2-pack-saved.png'});
  await p.goto(BASE+'/destinations/'+cox,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500);
  await ctx.setOffline(true);
  await p.reload({waitUntil:'domcontentloaded'}).catch(e=>log('reload err',e.message)); await p.waitForTimeout(3000);
  const txt=(await p.locator('body').innerText()).replace(/\n+/g,' | ');
  log('OFFLINE destination page', txt.slice(0,700));
  await p.screenshot({path:'/tmp/audit/shots/J2-offline-destination.png', fullPage:false});
  await p.goto(BASE+'/offline-packs',{waitUntil:'domcontentloaded'}).catch(e=>log('nav err',e.message)); await p.waitForTimeout(2000);
  log('OFFLINE packs page', (await p.locator('body').innerText()).slice(0,300).replace(/\n+/g,' | '));
  // offline review draft
  await p.goto(BASE+'/reviews/write?destination='+cox,{waitUntil:'domcontentloaded'}).catch(e=>log('nav err',e.message)); await p.waitForTimeout(2500);
  const title = p.getByLabel(/Title/i).first();
  const hasTitle = await title.count();
  log('write form offline, title field', hasTitle, (await p.locator('main').innerText()).slice(0,200).replace(/\n+/g,' | '));
  if(hasTitle){ await title.fill('Offline audit draft title'); await p.waitForTimeout(1500); await p.reload({waitUntil:'domcontentloaded'}).catch(()=>{}); await p.waitForTimeout(2500);
    const v = await p.getByLabel(/Title/i).first().inputValue().catch(()=>null); log('draft after offline reload:', v);
    await p.screenshot({path:'/tmp/audit/shots/J4-offline-draft-restored.png'}); }
  await ctx.setOffline(false);
  // planner
  await p.goto(BASE+'/planner',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500);
  await p.getByLabel('Destination').selectOption({label:"Cox's Bazar"}).catch(async e=>{ log('select err', e.message.slice(0,100)); });
  const d=new Date(Date.now()+20*864e5).toISOString().slice(0,10);
  await p.getByLabel('Start date').fill(d).catch(e=>log('date err',e.message.slice(0,80)));
  await p.getByLabel('Number of travellers').fill('4');
  await p.getByRole('button',{name:'Calculate cost'}).click(); await p.waitForTimeout(3500);
  const res=(await p.locator('main').innerText()).replace(/\n+/g,' | ');
  const i=res.indexOf('Calculate cost');
  log('PLANNER result', res.slice(i, i+900));
  await p.screenshot({path:'/tmp/audit/shots/J5-planner-result.png', fullPage:true});
  await b.close();
})();
