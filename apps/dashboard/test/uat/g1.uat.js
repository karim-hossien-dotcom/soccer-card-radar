// G1 UAT: Grading tab. (The Vault "Snipe another copy" link and the Snipe board's add-target form were retired in W1,
// Dec 22 2026; that half of this script went with them.) Run against fixtures:
// COLLECTION_FIXTURE=/tmp/uat/collection.json SNIPE_FIXTURE=/tmp/uat/snipe.json next dev --port 3100
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const out = { errors: [], checks: {} };
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
  p.on('pageerror', (e) => out.errors.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts|favicon|404/.test(m.text())) out.errors.push('console ' + m.text().slice(0, 150)); });
  await p.goto('http://localhost:3100/grading', { waitUntil: 'networkidle' });
  out.checks.navTabs = await p.$$eval('nav[aria-label=Sections] a', (e) => e.map((x) => x.textContent + (x.getAttribute('aria-current') ? '*' : '')));
  out.checks.subs = await p.$$eval('details summary', (e) => e.map((x) => x.innerText.replace(/\s+/g, ' ').slice(0, 140)));
  out.checks.backKpis = (await p.textContent('#back-h + div')).replace(/\s+/g, ' ');
  out.checks.backRows = await p.$$eval('table[aria-label="Graded and back"] tbody tr', (e) => e.length);
  out.checks.candidates = await p.$$eval('table[aria-label="Worth grading"] tbody tr', (e) => e.slice(0, 3).map((x) => x.innerText.replace(/\s+/g, ' ').slice(0, 120)));
  await p.screenshot({ path: '/tmp/uat/shots/grading.png', fullPage: false });
  await p.click('details summary'); await p.waitForTimeout(300);
  out.checks.firstSubRows = await p.$$eval('details[open] tbody tr', (e) => e.length);
  await p.screenshot({ path: '/tmp/uat/shots/grading-open.png' });
  await p.screenshot({ path: '/tmp/uat/shots/grading-full.png', fullPage: true });
  // mobile
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  m.on('pageerror', (e) => out.errors.push('m ' + e.message));
  await m.goto('http://localhost:3100/grading', { waitUntil: 'networkidle' });
  out.checks.mobileOverflowX = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await m.screenshot({ path: '/tmp/uat/shots/grading-mobile.png' });
  console.log(JSON.stringify(out, null, 1)); await b.close();
})();
