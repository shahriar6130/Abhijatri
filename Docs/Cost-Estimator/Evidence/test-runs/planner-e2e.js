// Cost Planner browser end-to-end checks (V2 M3). Runs a real Chromium against a running app and writes
// planner-e2e-results.json plus screenshots next to this file.
//
//   node planner-e2e.js http://127.0.0.1:4175          (built frontend + API behind one origin)
//
// Needs Playwright (`require('playwright')`); it is not a CI job because the repo has no Playwright dependency.
// Each check records pass or fail with what it saw; nothing is skipped silently.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || 'http://127.0.0.1:4175').replace(/\/$/, '');
const OUT = __dirname;
const SHOTS = path.join(OUT, '..', 'screenshots');
const START = '2027-01-15';
const results = [];

function record(id, title, pass, saw) {
  results.push({ id, title, result: pass ? 'Pass' : 'Fail', saw });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${title}: ${saw}`);
}

async function openPlanner(context, destination) {
  const page = await context.newPage();
  await page.goto(`${BASE}/planner`);
  await page.waitForSelector('#planner-destination_id option:nth-child(3)', { state: 'attached' });
  const value = await page.$eval('#planner-destination_id', (s, name) => [...s.options].find((o) => o.text.startsWith(name)).value, destination);
  await page.selectOption('#planner-destination_id', value);
  await page.waitForSelector('fieldset legend:has-text("Getting there")');
  return page;
}

async function fillTrip(page, { party = '4', days = '3', nights = '' } = {}) {
  await page.fill('#planner-start_date', START);
  await page.fill('#planner-party', party);
  await page.fill('#planner-days', days);
  await page.fill('#planner-nights', nights);
}

function group(page, legend) {
  return page.locator('fieldset', { has: page.locator(`legend:has-text("${legend}")`) });
}

async function choose(page, legend, label) {
  await group(page, legend).locator('label', { hasText: label }).first().locator('input').check();
}

async function total(page) {
  const result = page.locator('section', { hasText: /Estimated total|Total/ }).last();
  await result.waitFor({ timeout: 10000 });
  return (await result.innerText()).match(/৳[\d,]+/)?.[0] ?? '';
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => localStorage.setItem('abhijatri_lang', 'en'));

  // E2E-01 (#249): the 3-day, 2-night boat package can't be picked for a 2-day trip, and says why.
  let page = await openPlanner(context, 'Sundarbans');
  await fillTrip(page, { days: '2' });
  const boat = group(page, 'Where to stay').locator('label', { hasText: 'Boat package' });
  const disabled = await boat.locator('input').isDisabled();
  const hint = (await boat.innerText()).includes('Only for a 3-day, 2-night trip; set the days and nights to match');
  await boat.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'E2E-01-sundarbans-package-misfit.png'), fullPage: false });
  record('E2E-01', 'Boat package is disabled for a 2-day trip, with the reason', disabled && hint, `disabled=${disabled}, hint shown=${hint}`);

  // E2E-02 (#249): with 3 days and 2 nights it can be picked and priced; changing to 4 days clears it.
  let boatRequest = null;
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/planner/estimates')) boatRequest = r.postDataJSON();
  });
  await fillTrip(page, { days: '3', nights: '2' });
  const enabled = !(await boat.locator('input').isDisabled());
  await choose(page, 'Getting there', 'Bus from Dhaka');
  await boat.locator('input').check();
  await page.getByRole('button', { name: 'Calculate cost' }).click();
  const boatTotal = await total(page);
  await page.screenshot({ path: path.join(SHOTS, 'E2E-02-sundarbans-package-priced.png'), fullPage: true });
  await fillTrip(page, { days: '4', nights: '3' });
  await page.waitForTimeout(300);
  const cleared = !(await boat.locator('input').isChecked());
  record('E2E-02', 'Boat package fits 3 days / 2 nights, is priced, and is unchosen when the trip changes', enabled && boatTotal !== '' && cleared, `enabled=${enabled}, total=${boatTotal || 'none'}, cleared after 4 days=${cleared}`);
  await page.close();

  // E2E-03 (#258): the arrival transfer is under "Add if you like" with its explanation, not a required group.
  page = await openPlanner(context, "Cox's Bazar");
  await fillTrip(page);
  const optionalBox = group(page, 'Add if you like');
  const transfer = optionalBox.locator('label', { hasText: 'transfer' });
  const inOptional = (await transfer.count()) === 1;
  const explained = inOptional && (await transfer.innerText()).includes('not needed if you come by your own car');
  const requiredHasIt = (await page.locator('fieldset:not(:has(legend:has-text("Add if you like"))) label', { hasText: 'transfer' }).count()) > 0;
  await optionalBox.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'E2E-03-coxs-transfer-optional.png'), fullPage: false });
  record('E2E-03', 'Arrival transfer is optional and explained', inOptional && explained && !requiredHasIt, `in "Add if you like"=${inOptional}, explanation shown=${explained}, in a required group=${requiredHasIt}`);

  // E2E-04 (#246): a required group left untouched blocks the estimate with a message, instead of a low total.
  await page.getByRole('button', { name: 'Calculate cost' }).click();
  await page.waitForTimeout(500);
  const blocked = (await page.getByText('Choose an option, or "Not needed".').count()) >= 3;
  record('E2E-04', 'Untouched required groups block the estimate', blocked, `"Choose an option" messages=${await page.getByText('Choose an option, or "Not needed".').count()}`);

  // E2E-05 (#252): budget check after the estimate; E2E-06 (#254): reload keeps the inputs and the URL.
  await choose(page, 'Getting there', 'Bus from Dhaka');
  await choose(page, 'Where to stay', 'Hotel room');
  await choose(page, 'Getting around', 'Not needed');
  await page.fill('#planner-budget', '5000');
  await page.selectOption('#planner-budget-basis', 'person');
  await page.getByRole('button', { name: 'Calculate cost' }).click();
  const coxTotal = await total(page);
  const body = await page.locator('main').innerText();
  const budgetLine = body.split('\n').find((l) => /budget/i.test(l) && /৳|over|within|short|fits/i.test(l)) || '';
  await page.screenshot({ path: path.join(SHOTS, 'E2E-05-coxs-estimate-budget.png'), fullPage: true });
  record('E2E-05', 'Estimate shows a total and a budget verdict', coxTotal !== '' && budgetLine !== '', `total=${coxTotal || 'none'}, budget line="${budgetLine.slice(0, 120)}"`);

  const url = page.url();
  await page.reload();
  await page.waitForSelector('fieldset legend:has-text("Getting there")');
  const keptDays = await page.inputValue('#planner-days');
  const keptBudget = await page.inputValue('#planner-budget');
  const keptStay = await group(page, 'Where to stay').locator('label', { hasText: 'Hotel room' }).locator('input').isChecked();
  record('E2E-06', 'Reload keeps the inputs (URL state)', keptDays === '3' && keptBudget === '5000' && keptStay, `url=${url.replace(BASE, '')}, days=${keptDays}, budget=${keptBudget}, hotel kept=${keptStay}`);
  await page.close();

  // E2E-07 (#249, server side): the API refuses the package for a trip of another length, whatever the page does.
  // It re-sends the exact request the page made in E2E-02, with the trip shortened to 2 days and 1 night.
  page = await context.newPage();
  await page.goto(`${BASE}/planner`);
  const api = await page.evaluate(async (sent) => {
    const response = await fetch('/api/v1/planner/estimates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...sent, days: 2, nights: 1 }),
    });
    return { status: response.status, detail: JSON.stringify(await response.json()).slice(0, 300) };
  }, boatRequest);
  record('E2E-07', 'API rejects the package for a 2-day trip with PACKAGE_LENGTH', api.status === 422 && api.detail.includes('PACKAGE_LENGTH'), `HTTP ${api.status} ${api.detail}`);
  await page.close();

  // E2E-08: phone width, no sideways scrolling on the planner with a result.
  const phone = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 });
  await phone.addInitScript(() => localStorage.setItem('abhijatri_lang', 'en'));
  page = await phone.newPage();
  await page.goto(url);
  await page.waitForSelector('fieldset legend:has-text("Getting there")');
  await page.getByRole('button', { name: 'Calculate cost' }).click();
  await total(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: path.join(SHOTS, 'E2E-08-phone-360.png'), fullPage: true });
  record('E2E-08', 'No sideways scroll at 360 px with a result', overflow <= 0, `extra width=${overflow}px`);

  await browser.close();
  const passed = results.filter((r) => r.result === 'Pass').length;
  const report = { base: BASE, run_at: new Date().toISOString(), passed, failed: results.length - passed, results };
  fs.writeFileSync(path.join(OUT, 'planner-e2e-results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => {
  console.error(error);
  process.exit(2);
});
