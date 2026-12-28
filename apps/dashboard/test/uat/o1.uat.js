// O1 UAT: the Office. 1280x800 (mouse, keys) and 390x844 (touch): five job states, walking by key, by desk button and
// by tapping the scene, the panel, the refresh, and the card grid (reduced motion, and no WebGL).
// SYNTHETIC fixture only. From apps/dashboard; W = a scratch folder outside the repo:
//   node test/uat/make-o1-fixture.js $W/o1.json
//   COLLECTION_FIXTURE=$W/o1.json AUTH_PASSWORD= npx next dev --port 3100
//   COLLECTION_FIXTURE=$W/o1.json SHOTS=$W node test/uat/o1.uat.js
// Lock check (second server, AUTH_PASSWORD=uat-local-only, a throwaway): LOCK=http://localhost:<port> node test/uat/o1.uat.js
// O2: the character is already chosen here, so the page opens on the floor; the picker, third person and doors are in o2.uat.js.
// PLAYWRIGHT=/path/to/playwright uses another install (never `playwright install`). WebGL runs in software here, so the
// waits are long and always for a selector, never for network idle. SHOTS gets the screenshots; do not commit them.
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:3100';
const SHOTS = process.env.SHOTS;
const FIX = process.env.COLLECTION_FIXTURE;
let checks = 0;
const ok = (c, m) => { checks++; if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const SLOW = { timeout: 90_000 };
const DESKS = { prices: 'Running', players: '2 open', photos: 'Stalled', watchlist: 'Complete', ebay: '3 open', veriswap: 'Complete', social: 'No run yet', front: 'Complete' };
const STAGE = '[data-office-stage]', PANEL = '[data-panel]';
const btn = (p, id) => p.locator(`button[data-station="${id}"]`);
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
const spot = (p) => p.locator(STAGE).evaluate((e) => ({ mode: e.dataset.mode, desk: e.dataset.desk, x: +e.dataset.x, z: +e.dataset.z, yaw: +e.dataset.yaw }));
const arrive = (p, id) => p.waitForSelector(`${STAGE}[data-mode="walk"][data-desk="${id}"]`, SLOW);
const inside = (s) => s.x > -9 && s.x < 9 && s.z > -8 && s.z < 6.5;

async function open(b, viewport, { touch = false, dpr = 1, reduced = false, noGl = false } = {}) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: dpr, reducedMotion: reduced ? 'reduce' : 'no-preference', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  if (noGl) await ctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  await ctx.addInitScript(() => localStorage.setItem('office-avatar', '{"look":"blue","name":"Coach"}'));
  const p = await ctx.newPage();
  p.errs = []; p.js = [];
  p.on('pageerror', (e) => p.errs.push(String(e)));
  p.on('request', (r) => p.js.push(r.url()));
  await p.goto(`${BASE}/office`, { waitUntil: 'commit', timeout: 90_000 });
  await p.waitForSelector(reduced || noGl ? '[data-office-grid]' : `${STAGE}[data-mode="walk"]`, SLOW);
  return p;
}

async function walkable(b, name, viewport, touch) {
  const p = await open(b, viewport, { touch });
  const press = (l) => (touch ? l.tap() : l.click());
  const nav = p.locator('nav[aria-label="Sections"] a');
  ok((await nav.allInnerTexts()).filter((t) => /^office$/i.test(t.trim())).length === 1 && await p.locator('nav a[aria-current="page"]').getAttribute('href') === '/office', `${name}: one Office item in the menu, current`);
  await p.waitForSelector(`button[data-station="prices"]:enabled`, SLOW);
  ok(await p.locator('button[data-station]').count() === 8, `${name}: eight desk buttons`);
  for (const [id, words] of Object.entries(DESKS)) ok(norm(await btn(p, id).locator('small').innerText()) === words, `${name}: ${id} says "${words}"`);
  ok(await p.locator('button[data-station]').evaluateAll((els) => els.every((e) => { const r = e.getBoundingClientRect(); return r.height >= 44 && r.width >= 44 && r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth; })), `${name}: buttons are 44px targets, on screen, not clipped`);
  ok(!await sideways(p), `${name}: no sideways scroll`);
  ok(await p.locator(PANEL).count() === 0, `${name}: no panel before a desk is visited`);
  if (viewport.width === 1280) { const r = await p.locator(STAGE).boundingBox(); ok(r.y + r.height <= viewport.height, `${name}: the whole stage is on the first screen`); }

  // running, over an earlier result
  await press(btn(p, 'prices')); await arrive(p, 'prices'); await p.waitForSelector(PANEL);
  const text = async () => norm(await p.locator(PANEL).innerText());
  let t = await text();
  ok(/Running since \w{3}, \w{3} \d+, \d+:\d\d [AP]M ET/.test(t) && /Last finished run: Complete/.test(t), `${name}: Prices: running since its start, earlier result labelled`);
  ok(/The last line of the full summary\./.test(t) && /audits\/test-prices\.md/.test(t) && /Open items 0/.test(t) && /Next run \w{3}, .* ET/.test(t), `${name}: Prices: full summary, report path, open count, next run`);
  ok(/Price audit/i.test(t) && /no difference found/.test(t), `${name}: Prices: the second job of the desk is there too`);
  const link = p.locator(`${PANEL} a`);
  ok(await link.getAttribute('href') === '/collection' && await link.count() === 1, `${name}: one link, to the desk's page`);
  ok(await btn(p, 'prices').getAttribute('aria-pressed') === 'true', `${name}: the desk button is marked`);
  const c = await btn(p, 'prices').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
  ok(c[0] === 'rgb(22, 19, 15)' && c[1] === 'rgb(243, 230, 196)', `${name}: the marked button stays readable under the pointer (${c})`);

  // desk to desk, the other states
  for (const [id, re] of [['photos', /Stalled: started .* ET, never finished.*None finished/], ['ebay', /3 open.*Two titles miss the set year.*Open items 3/], ['social', /No run logged yet.*None finished.*Next run/], ['veriswap', /Complete.*Ladder checked/]]) {
    await press(btn(p, id)); await arrive(p, id); await p.waitForSelector(PANEL); t = await text();
    ok(re.test(t), `${name}: walked to ${id}: ${t.slice(0, 90)}`);
  }
  ok(inside(await spot(p)) && !await sideways(p), `${name}: in the room, no sideways scroll with a panel open`);

  // back to the overview, then a click or tap on a desk in the scene itself
  await press(p.getByRole('button', { name: 'Whole office' }));
  await p.waitForSelector(`${STAGE}[data-mode="overview"]`, SLOW);
  ok(await p.evaluate(() => document.activeElement.dataset.station) === 'veriswap', `${name}: focus goes back to the desk button`);
  ok(await p.locator(PANEL).count() === 0, `${name}: Whole office closes the panel`);
  await p.locator(STAGE).scrollIntoViewIfNeeded();
  await p.waitForTimeout(1500); // a smooth scroll may still be running on the phone
  const box = await p.locator(STAGE).boundingBox(), at = [box.x + box.width * 0.38, box.y + box.height * (touch ? 0.5 : 0.55)];
  if (touch) await p.touchscreen.tap(...at); else await p.mouse.click(...at);
  await p.waitForSelector(`${STAGE}[data-mode="walk"]:not([data-desk=""])`, SLOW);
  ok((await spot(p)).desk === 'veriswap', `${name}: ${touch ? 'tap' : 'click'} on the Veriswap desk walks there (${(await spot(p)).desk})`);

  if (!touch) {
    // keys: Escape leaves, an arrow comes back down to the figure, then walk into a wall and to a desk
    await p.keyboard.press('Escape'); await p.waitForSelector(`${STAGE}[data-mode="overview"]`, SLOW);
    await p.keyboard.press('ArrowUp'); await p.waitForSelector(`${STAGE}[data-mode="walk"]`, SLOW);
    const s0 = await spot(p);
    ok(s0.desk === 'veriswap' && s0.z < 1.6 && await p.evaluate(() => scrollY) === 0, `${name}: the first key comes down to where the figure stands; the page does not scroll`);
    const hold = async (k, until, ms = 60_000) => { await p.keyboard.down(k); const end = Date.now() + ms; let s; do { await p.waitForTimeout(100); s = await spot(p); } while (!until(s) && Date.now() < end); await p.keyboard.up(k); return s; };
    let s = await hold('KeyS', (x) => x.z >= 6.05); const wall = s.z;
    await p.keyboard.down('KeyS'); await p.waitForTimeout(3000); await p.keyboard.up('KeyS'); s = await spot(p);
    ok(wall > 5.9 && s.z <= 6.2 && inside(s), `${name}: S walks back to the wall and stops (z ${s.z})`);
    await p.keyboard.press('Escape'); await p.waitForSelector(`${STAGE}[data-mode="overview"]`, SLOW);
    ok((await spot(p)).desk === '', `${name}: Escape on the open floor goes back up`);
    await p.keyboard.press('ArrowUp'); await p.waitForSelector(`${STAGE}[data-mode="walk"]`, SLOW);
    s = await hold('KeyD', (x) => x.x >= -2.5); ok(s.x >= -2.5, `${name}: D steps right (x ${s.x})`);
    s = await hold('ArrowUp', (x) => x.desk === 'veriswap');
    await p.waitForSelector(PANEL, SLOW);
    ok(s.desk === 'veriswap', `${name}: walking up to the desk with the arrow key opens its panel`);
    await p.keyboard.down('KeyW'); await p.waitForTimeout(4000); await p.keyboard.up('KeyW'); s = await spot(p);
    ok(s.z > -1.6 + 0.95, `${name}: the desk is solid (z ${s.z})`);
    const y0 = s.yaw; await hold('ArrowLeft', (x) => x.yaw > y0 + 0.4); ok((await spot(p)).yaw > y0 + 0.4, `${name}: left arrow turns`);
    const y1 = (await spot(p)).yaw; await p.mouse.move(300, 600); await p.mouse.down(); await p.mouse.move(200, 600, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(1500);
    ok((await spot(p)).yaw < y1 - 0.2, `${name}: a drag looks around`);
    // keyboard only: a desk button by Enter, visible focus, the panel reachable and scrolled without walking
    await btn(p, 'watchlist').focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
    ok(await btn(p, 'watchlist').evaluate((e) => e.matches(':focus-visible') && getComputedStyle(e).outlineStyle === 'solid'), `${name}: desk button shows its focus`);
    await p.keyboard.press('Enter'); await arrive(p, 'watchlist');
    await p.locator(PANEL).focus(); const s1 = await spot(p); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(800); const s2 = await spot(p);
    ok(s1.x === s2.x && s1.z === s2.z, `${name}: arrow keys inside the panel do not walk`);

    // the minute refresh: a finished run, then an unreadable source, then good again. The scene stays.
    const good = fs.readFileSync(FIX, 'utf8'), data = JSON.parse(good);
    data.jobRuns.find((r) => r.job === 'watchlist').summary = 'Complete\nTEST DATA. Changed while you watched.';
    try {
      fs.writeFileSync(FIX, JSON.stringify(data));
      await p.waitForFunction(() => /Changed while you watched/.test(document.querySelector('[data-panel]')?.innerText ?? ''), null, { timeout: 100_000 });
      ok((await spot(p)).desk === 'watchlist', `${name}: new data within the minute, the visitor stays at the desk`);
      fs.writeFileSync(FIX, '{');
      await p.waitForSelector('text=Showing the screens from', { timeout: 100_000 });
      ok((await spot(p)).desk === 'watchlist' && /Changed while/.test(await text()), `${name}: a failed refresh says so and keeps the last good screens`);
      fs.writeFileSync(FIX, good);
      await p.waitForSelector('text=Showing the screens from', { state: 'detached', timeout: 100_000 });
      ok(true, `${name}: it recovers by itself`);
    } finally { fs.writeFileSync(FIX, good); }
    // leaving disposes the scene
    await nav.first().click(); await p.waitForURL(`${BASE}/`, SLOW); await p.waitForSelector('section[aria-label="Latest runs"]', SLOW);
    ok(await p.locator('canvas').count() === 0, `${name}: leaving the page removes the 3D view`);
  }
  ok(p.errs.length === 0, `${name}: no page errors ${p.errs.join(' | ')}`);
  await p.context().close();
}

async function grid(b, name, viewport, how) {
  const p = await open(b, viewport, how);
  const cards = p.locator('[data-office-grid] > li');
  ok(await cards.count() === 8 && await p.locator(STAGE).count() === 0 && await p.locator('canvas').count() === 0, `${name}: eight cards, no 3D view`);
  ok(!p.js.some((u) => /scene_ts|office_scene/.test(u)), `${name}: the 3D code is not downloaded`);
  const words = await p.locator('[data-office-grid] [data-state]').allInnerTexts();
  ok(words.length === 10 && words.some((w) => /^Running since/.test(w)) && words.includes('3 open') && words.some((w) => /^Stalled/.test(w)) && words.includes('No run logged yet') && words.includes('Complete'), `${name}: all ten jobs with their state in words`);
  const more = p.getByRole('button', { name: 'More about Prices' });
  await more.focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
  ok(await more.evaluate((e) => e.matches(':focus-visible') && getComputedStyle(e).outlineStyle === 'solid'), `${name}: visible focus`);
  await p.keyboard.press('Enter');
  const t = norm(await cards.first().innerText());
  ok(/The last line of the full summary/.test(t) && /audits\/test-prices\.md/.test(t) && await cards.first().locator('a').count() === 1, `${name}: Enter opens the full summary, report path and one link`);
  ok(!await sideways(p) && p.errs.length === 0, `${name}: no sideways scroll, no errors`);
  await p.context().close();
}

async function shots(b) {
  for (const [w, h, touch] of [[1280, 800, false], [390, 844, true]]) {
    const p = await open(b, { width: w, height: h }, { touch, dpr: 2 });
    await p.waitForSelector('button[data-station="prices"]:enabled', SLOW); await p.waitForTimeout(3000);
    await p.screenshot({ path: `${SHOTS}/office-${w}.png`, timeout: 90_000 });
    await (touch ? btn(p, 'prices').tap() : btn(p, 'prices').click()); await arrive(p, 'prices'); await p.waitForTimeout(4000);
    await p.mouse.move(5, 5);
    await p.screenshot({ path: `${SHOTS}/desk-${w}.png`, timeout: 90_000 });
    await p.context().close();
  }
  const p = await open(b, { width: 390, height: 844 }, { touch: true, dpr: 2, reduced: true });
  await p.screenshot({ path: `${SHOTS}/fallback-390.png`, fullPage: true });
  await p.context().close();
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    if (process.env.LOCK) {
      const r = await (await b.newContext()).request.get(`${process.env.LOCK}/office`, { maxRedirects: 0 });
      ok(r.status() === 307 && new URL(r.headers().location, BASE).pathname === '/login', `signed out: /office answers the login redirect (${r.status()})`);
    } else {
      if (process.env.ONLY !== 'shots') {
        await grid(b, '390 reduced motion', { width: 390, height: 844 }, { touch: true, reduced: true });
        await grid(b, '1280 no WebGL', { width: 1280, height: 800 }, { noGl: true });
        await walkable(b, '1280', { width: 1280, height: 800 }, false);
        await walkable(b, '390', { width: 390, height: 844 }, true);
      }
      if (SHOTS) await shots(b);
    }
  } catch (e) { console.error('FAIL ' + e.stack); process.exitCode = 1; } finally { await b.close(); }
  console.log(`${checks} checks, ${process.exitCode ? 'WITH FAILURES' : 'all pass'}`);
})();
