const { chromium } = require('playwright');
const OUT='/mnt/project-files/cost-estimator/phase-1/screenshots/';
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1280,height:900}});
  await ctx.addInitScript(()=>{ try{localStorage.setItem('abhijatri_lang','en')}catch(e){} });
  const page=await ctx.newPage();
  await page.goto('http://localhost:4173/planner',{waitUntil:'networkidle'});
  await page.selectOption('#planner-destination_id','a3933bfe-c594-5826-ac28-f889ab588737');
  await page.waitForSelector('input[name=intercity_transport]');
  await page.fill('#planner-start_date','2027-01-07'); await page.fill('#planner-party','4');
  let n=0; const times=[];
  await page.route('**/api/v1/planner/estimates', async r=>{ n++; times.push(Date.now()); await new Promise(x=>setTimeout(x,6000)); await r.continue(); });
  const btn=page.locator('button[type=submit]').first();
  await btn.click();
  await page.waitForTimeout(400);
  const s1={text: await btn.innerText(), disabled: await btn.isDisabled(), aria: await btn.getAttribute('aria-busy'), result: await page.locator('text=Estimated cost').count()};
  await btn.scrollIntoViewIfNeeded(); await page.screenshot({path:OUT+'L06-local-slow-loading-state.png'});
  await btn.click({force:true}).catch(e=>s1.c2=e.message.slice(0,80));
  await btn.click({force:true}).catch(e=>s1.c3=e.message.slice(0,80));
  await page.waitForTimeout(7000);
  console.log(JSON.stringify({s1,n,gaps:times.map(t=>t-times[0])}));
  // rapid: keyboard Enter x5 without delay
  n=0; await page.unroute('**/api/v1/planner/estimates');
  await page.route('**/api/v1/planner/estimates', async r=>{ n++; await new Promise(x=>setTimeout(x,1500)); await r.continue(); });
  await page.focus('#planner-party'); for(let i=0;i<5;i++) await page.keyboard.press('Enter');
  await page.waitForTimeout(4000); console.log('enter x5 ->', n,'requests');
  await b.close();
})();
