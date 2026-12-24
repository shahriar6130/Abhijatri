const { chromium } = require('playwright');
const OUT='/mnt/project-files/cost-estimator/phase-1/screenshots/';
async function run(ctx, name, handler, wait=2000, offline=false){
  const page=await ctx.newPage();
  await page.goto('http://localhost:4173/planner',{waitUntil:'networkidle'});
  await page.selectOption('#planner-destination_id','a3933bfe-c594-5826-ac28-f889ab588737');
  await page.waitForSelector('input[name=intercity_transport]');
  await page.fill('#planner-start_date','2027-01-07'); await page.fill('#planner-party','4');
  if(handler) await page.route('**/api/v1/planner/estimates', handler);
  if(offline) await ctx.setOffline(true);
  const btn=page.locator('button[type=submit]').first(); const t0=Date.now(); await btn.click();
  await page.waitForTimeout(wait);
  const alerts=await page.locator('[role=alert], [aria-live]').allInnerTexts();
  const btnText=await btn.innerText();
  await btn.scrollIntoViewIfNeeded(); await page.screenshot({path:OUT+name+'.png'});
  if(offline) await ctx.setOffline(false);
  console.log(name, JSON.stringify({alerts:alerts.filter(a=>a.trim()), btnText, secs:(Date.now()-t0)/1000}));
  await page.close();
}
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1280,height:900}});
  await ctx.addInitScript(()=>{ try{localStorage.setItem('abhijatri_lang','en')}catch(e){} });
  await run(ctx,'L02-local-network-abort', r=>r.abort('connectionfailed'));
  await run(ctx,'L05-local-429', r=>r.fulfill({status:429, headers:{'Retry-After':'40'}, contentType:'application/json', body:JSON.stringify({error:{code:'RATE_LIMITED',message:'অনেকবার চেষ্টা করা হয়েছে।',request_id:'t',field_errors:[]}})}));
  await run(ctx,'L01-local-server-500', r=>r.fulfill({status:500, contentType:'application/json', body:JSON.stringify({error:{code:'INTERNAL_ERROR',message:'সার্ভারে সমস্যা হয়েছে।',request_id:'t',field_errors:[]}})}));
  await run(ctx,'L11-local-502-html', r=>r.fulfill({status:502, contentType:'text/html', body:'<html>Bad gateway</html>'}));
  await run(ctx,'L09-local-offline-calculate', null, 2500, true);
  await run(ctx,'L07-local-timeout-30s', async r=>{ await new Promise(x=>setTimeout(x,40000)); r.abort().catch(()=>{}); }, 32000);
  await b.close();
})();
