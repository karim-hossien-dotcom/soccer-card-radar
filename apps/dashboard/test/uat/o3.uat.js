// O3 UAT: the workers act out their jobs. 1280x800 (mouse, keys) and 390x844 (touch): one act per job state, the bubble
// words, a job that turns complete while the page is open, the wave, the desk view, no sideways scroll, reduced motion.
// SYNTHETIC fixture only; it is changed while the test runs and put back. From apps/dashboard; W = a scratch folder outside the repo:
//   node test/uat/make-o1-fixture.js $W/o1.json
//   COLLECTION_FIXTURE=$W/o1.json AUTH_PASSWORD= npx next dev --port 3100
//   COLLECTION_FIXTURE=$W/o1.json SHOTS=$W node test/uat/o3.uat.js      (ONLY=shots: the pictures alone)
// PLAYWRIGHT=/path/to/playwright uses another install (never `playwright install`). Do not commit the screenshots.
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:3100';
const { SHOTS, COLLECTION_FIXTURE: FIX } = process.env;
let checks = 0;
const ok = (c, m) => { checks++; if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const SLOW = { timeout: 90_000 };
const STAGE = '[data-office-stage]', PANEL = '[data-panel]';
const btn = (p, id) => p.locator(`button[data-station="${id}"]`);
const acts = (p) => p.locator(STAGE).evaluate((e) => Object.fromEntries((e.dataset.acts ?? '').split(' ').map((x) => x.split(':'))));
const words = (p) => p.locator('[data-bubble]').evaluateAll((els) => Object.fromEntries(els.filter((e) => e.textContent).map((e) => [e.dataset.bubble, e.textContent])));
const shown = (p) => p.locator('[data-bubble][data-on]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.bubble, x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }; }));
const acting = (p, id, act, ms = 90_000) => p.waitForFunction(([s, w]) => document.querySelector(s)?.dataset.acts?.split(' ').includes(w), [STAGE, `${id}:${act}`], { timeout: ms, polling: 50 });
const arrive = async (p, id) => { await p.waitForSelector(`${STAGE}[data-mode="walk"][data-desk="${id}"]`, SLOW); await p.waitForSelector(PANEL, SLOW); };
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
const GOOD = fs.readFileSync(FIX, 'utf8');
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
const apart = (list) => list.every((a, i) => list.every((b, j) => i >= j || a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0));

/** The o1 rows, with 32 open items at eBay in the one-line form, and a digest that finished ten minutes ago. */
function rows() {
  const d = JSON.parse(GOOD), of = (job) => d.jobRuns.find((r) => r.job === job);
  Object.assign(of('ebay-agent'), { openCount: 32, summary: 'Incomplete: 32 items open (TEST). 94 made-up listings read.' });
  Object.assign(of('digest'), { ranAt: ago(12), finishedAt: ago(10) });
  return d;
}

async function open(b, viewport, { touch = false, dpr = 1, reduced = false } = {}) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: dpr, reducedMotion: reduced ? 'reduce' : 'no-preference', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(() => localStorage.setItem('office-avatar', '{"look":"blue","name":"Coach"}'));
  const p = await ctx.newPage();
  p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e)));
  await p.goto(`${BASE}/office`, { waitUntil: 'commit', timeout: 90_000 });
  await p.waitForSelector(reduced ? '[data-office-grid]' : `${STAGE}[data-mode="walk"]`, SLOW);
  return p;
}

async function room(b, name, viewport, touch) {
  fs.writeFileSync(FIX, JSON.stringify(rows()));
  const p = await open(b, viewport, { touch });
  const press = (l) => (touch ? l.tap() : l.click());
  await acting(p, 'front', 'cheer', 8000);
  ok((await words(p)).front === 'Done', `${name}: a job that finished ten minutes ago: a cheer and "Done"`);
  await acting(p, 'front', 'rest');
  const a = await acts(p);
  for (const [id, act] of Object.entries({ prices: 'type', players: 'ask', photos: 'stuck', watchlist: 'rest', ebay: 'ask', veriswap: 'rest', social: 'wait', front: 'rest' })) ok(a[id] === act, `${name}: ${id} acts "${act}" (${a[id]})`);
  const still = await p.locator(STAGE).screenshot({ timeout: 90_000 }); await p.waitForTimeout(700);
  ok(!still.equals(await p.locator(STAGE).screenshot({ timeout: 90_000 })), `${name}: with nobody walking the workers keep moving`);
  const w = await words(p);
  ok(JSON.stringify(w) === JSON.stringify({ players: '2 open', photos: 'Stalled', ebay: '32 open', front: 'Done' }), `${name}: bubbles ${JSON.stringify(w)}`);
  ok(await p.locator('[data-bubble] *').count() === 0 && await p.locator('[data-bubble]').first().evaluate((e) => !!e.closest('[aria-hidden="true"]')), `${name}: bubbles are plain text, hidden from screen readers`);
  for (const id of ['players', 'photos', 'ebay']) ok((await btn(p, id).innerText()).includes(w[id]), `${name}: the ${id} button says the same in text`);
  await press(btn(p, 'watchlist')); await arrive(p, 'watchlist'); await press(p.getByRole('button', { name: 'Whole office' }));
  await p.waitForSelector(`${STAGE}[data-mode="overview"]`, SLOW); await p.waitForTimeout(500);
  const up = await shown(p), box = await p.locator(STAGE).boundingBox();
  ok((touch || up.length > 0) && apart(up), `${name}: whole office: ${up.map((x) => x.id)} shown, none over another`);
  ok(up.every((x) => x.x0 >= box.x && x.x1 <= box.x + box.width && x.y0 >= box.y - 1 && x.y1 <= box.y + box.height), `${name}: every bubble is whole, inside the picture`);

  // the desk: one wave, the one-line summary, the bubble
  await press(btn(p, 'ebay')); await arrive(p, 'ebay'); await acting(p, 'ebay', 'wave', 10_000);
  ok(Object.values(await acts(p)).filter((x) => x === 'wave').length === 1, `${name}: the worker at the desk waves, nobody else`);
  await acting(p, 'ebay', 'ask');
  const again = await p.evaluate(async (s) => { const end = Date.now() + 5000; while (Date.now() < end) { if (/:wave/.test(document.querySelector(s).dataset.acts)) return true; await new Promise((r) => setTimeout(r, 50)); } return false; }, STAGE);
  ok(!again, `${name}: once, then back to the raised hand`);
  ok((await shown(p)).some((x) => x.id === 'ebay'), `${name}: "32 open" stands over the worker at the desk`);
  ok(/(?<!\(TEST\)\. )94 made-up listings read\./.test(await p.locator(PANEL).innerText()) && !/No summary logged/.test(await p.locator(PANEL).innerText()), `${name}: a one-line summary is shown`);
  await press(btn(p, 'veriswap')); await arrive(p, 'veriswap'); await acting(p, 'veriswap', 'wave', 10_000);
  ok(true, `${name}: the next desk waves too`);
  if (!touch) {
    await p.keyboard.down('KeyS'); await p.waitForFunction((s) => document.querySelector(s).dataset.desk === '', STAGE, SLOW); await p.keyboard.up('KeyS');
    await p.waitForFunction((s) => document.querySelector(s).dataset.gait === '0.00', STAGE, SLOW); await acting(p, 'veriswap', 'rest');
    await p.keyboard.down('KeyW'); await p.waitForFunction((s) => document.querySelector(s).dataset.desk === 'veriswap', STAGE, SLOW); await p.keyboard.up('KeyW');
    await acting(p, 'veriswap', 'wave', 10_000); ok(true, `${name}: walking off and coming back by key: another wave`);
  }

  // turns complete while the page is open
  const d = rows(), run = d.jobRuns.find((r) => r.job === 'prices' && r.status === 'running');
  Object.assign(run, { status: 'complete', finishedAt: ago(0), summary: 'Complete. TEST DATA, one line.' });
  fs.writeFileSync(FIX, JSON.stringify(d));
  await acting(p, 'prices', 'cheer', 100_000);
  ok((await words(p)).prices === 'Prices done', `${name}: Prices turns complete: a cheer, "${(await words(p)).prices}"`);
  await acting(p, 'prices', 'rest'); ok((await acts(p)).front === 'rest', `${name}: then rest; the digest is not cheered twice`);
  ok(!await sideways(p) && p.errs.length === 0, `${name}: no sideways scroll, no page errors ${p.errs.join(' | ')}`);
  await p.context().close();
}

async function still(b) {
  for (const [w, h, touch] of [[1280, 800, false], [390, 844, true]]) {
    const p = await open(b, { width: w, height: h }, { touch, reduced: true });
    ok(await p.locator('canvas, [data-bubble]').count() === 0 && !await sideways(p) && p.errs.length === 0, `${w} reduced motion: cards only, no workers, no bubbles`);
    await p.context().close();
  }
}

async function shots(b) {
  fs.writeFileSync(FIX, JSON.stringify(rows()));
  for (const [w, h, touch] of [[1280, 800, false], [390, 844, true]]) {
    const p = await open(b, { width: w, height: h }, { touch, dpr: 2 });
    const shot = (n, o = {}) => p.screenshot({ path: `${SHOTS}/${n}-${w}.png`, timeout: 90_000, ...o });
    const close = async (n) => { const r = await p.locator(STAGE).boundingBox(); await shot(n, { clip: touch ? { ...r, width: r.width * 0.6 } : { x: r.x + r.width * 0.06, y: r.y + r.height * 0.3, width: r.width * 0.3, height: r.height * 0.65 } }); };
    if (touch) await p.locator(STAGE).scrollIntoViewIfNeeded(); else await p.mouse.move(2, 2);
    await acting(p, 'front', 'cheer'); await p.waitForTimeout(1500); await shot('entrance');
    for (const [id, n] of [['prices', 'running'], ['ebay', 'open'], ['photos', 'stalled'], ['veriswap', 'complete'], ['social', 'none']]) {
      await btn(p, id).click(); if (!touch) await p.mouse.move(2, 2);
      await acting(p, id, 'wave'); await p.waitForTimeout(1500); if (n === 'open') await close('wave');
      await p.waitForFunction(([s, i]) => !document.querySelector(s).dataset.acts.includes(`${i}:wave`), [STAGE, id], SLOW); await p.waitForTimeout(2500);
      await close(n); if (['running', 'open', 'complete'].includes(n)) await shot(`desk-${n}`);
    }
    await p.getByRole('button', { name: 'Whole office' }).click(); await p.waitForSelector(`${STAGE}[data-mode="overview"]`, SLOW); await p.waitForTimeout(2500);
    await shot('room');
    await p.context().close();
    // the cheer up close: the page opens at the front desk
    const q = await open(b, { width: w, height: h }, { touch, dpr: 2 });
    await btn(q, 'front').click(); await arrive(q, 'front'); await q.reload({ waitUntil: 'commit' });
    await acting(q, 'front', 'wave'); await q.waitForTimeout(800); await q.locator(STAGE).screenshot({ path: `${SHOTS}/front-${w}.png` });
    await q.context().close();
  }
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    if (process.env.ONLY !== 'shots') { await still(b); await room(b, '1280', { width: 1280, height: 800 }, false); await room(b, '390', { width: 390, height: 844 }, true); }
    if (SHOTS) await shots(b);
  } catch (e) { console.error('FAIL ' + e.stack); process.exitCode = 1; } finally { fs.writeFileSync(FIX, GOOD); await b.close(); }
  console.log(`${checks} checks, ${process.exitCode ? 'WITH FAILURES' : 'all pass'}`);
})();
