// O2 UAT: the Office as a game. 1280x800 (keys) and 390x844 (touch): character picker, what is remembered (with and
// without storage), third-person walking, a desk's page by key and by button, coming back to the desk, reduced motion;
// with LOCK=1 where the login lands. SYNTHETIC fixture only. From apps/dashboard; W = a scratch folder outside the repo:
//   node test/uat/make-o1-fixture.js $W/o1.json
//   COLLECTION_FIXTURE=$W/o1.json SCOUT_FIXTURE=$PWD/test/uat/fixtures/sc2-classes.json AUTH_PASSWORD= npx next dev --port 3100
//   SHOTS=$W node test/uat/o2.uat.js
// Then the same server with AUTH_PASSWORD=uat-local-only (a throwaway, never a real password): LOCK=1 node test/uat/o2.uat.js
// PLAYWRIGHT=/path/to/playwright uses another install (never `playwright install`). Do not commit the screenshots.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:3100';
const SHOTS = process.env.SHOTS;
let checks = 0;
const ok = (c, m) => { checks++; if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const SLOW = { timeout: 90_000 };
const STAGE = '[data-office-stage]', PANEL = '[data-panel]', PICKER = 'dialog[open]', CENTER = 'https://claude.ai/artifact/XFtBXucN6SsNdsLF7TLc3r';
const btn = (p, id) => p.locator(`button[data-station="${id}"]`);
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
const spot = (p) => p.locator(STAGE).evaluate((e) => ({ mode: e.dataset.mode, desk: e.dataset.desk, x: +e.dataset.x, z: +e.dataset.z, gait: +e.dataset.gait }));
const floor = (p) => p.waitForSelector(`${STAGE}[data-mode="walk"]`, SLOW);
const arrive = async (p, id) => { await p.waitForSelector(`${STAGE}[data-mode="walk"][data-desk="${id}"]`, SLOW); await p.waitForSelector(PANEL, SLOW); };
const saved = (p) => p.evaluate(() => localStorage.getItem('office-avatar'));
const until = async (p, f, ms = 60_000) => { const end = Date.now() + ms; let s; do { await p.waitForTimeout(80); s = await spot(p); } while (!f(s) && Date.now() < end); return s; };

async function page(b, viewport, { touch = false, reduced = false, blocked = false, dpr = 1 } = {}) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: dpr, reducedMotion: reduced ? 'reduce' : 'no-preference', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  if (blocked) await ctx.addInitScript(() => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('blocked', 'SecurityError'); } }); });
  await ctx.route('https://claude.ai/**', (r) => r.fulfill({ body: 'stub' })); // never leaves this machine
  const p = await ctx.newPage();
  p.errs = []; p.js = [];
  p.on('pageerror', (e) => p.errs.push(String(e)));
  p.on('request', (r) => p.js.push(r.url()));
  return p;
}
const office = (p) => p.goto(`${BASE}/office`, { waitUntil: 'commit', timeout: 90_000 });

async function game(b, name, viewport, touch) {
  const p = await page(b, viewport, { touch });
  const press = (l) => (touch ? l.tap() : l.click());
  await office(p); await p.waitForSelector(PICKER, SLOW);
  const looks = p.locator(`${PICKER} input[type=radio]`);
  ok(await looks.count() === 6 && (await p.locator(`${PICKER} img`).evaluateAll((els) => new Set(els.map((e) => e.src)).size)) === 6, `${name}: first visit: six different looks`);
  ok(await p.locator(`${PICKER} img`).evaluateAll((els) => els.every((e) => e.alt && e.naturalWidth > 0 && e.src.startsWith('data:'))), `${name}: every look is drawn and named`);
  ok(!await sideways(p) && await p.locator(PICKER).evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth; }), `${name}: the picker fits the screen`);
  await press(p.locator(`${PICKER} label`).nth(1));
  await p.fill(`${PICKER} input[name=name]`, '<b>Sam</b>');
  const s0 = await spot(p);
  ok(s0.mode === 'overview' && s0.z === 5, `${name}: typing the name (with W, A, S, D) moves nobody`);
  await press(p.getByRole('button', { name: 'Walk in' })); await floor(p);
  ok(await p.locator('[data-me]').innerText() === '<b>Sam</b>' && await p.locator('[data-me] b').count() === 0, `${name}: the name is shown as text, not HTML`);
  ok(await saved(p) === '{"look":"red","name":"<b>Sam</b>"}', `${name}: saved in this browser`);
  ok((await spot(p)).desk === '' && await p.locator(PANEL).count() === 0, `${name}: you start at the entrance`);
  await p.reload({ waitUntil: 'commit' }); await floor(p);
  ok(await p.locator(PICKER).count() === 0 && await p.locator('[data-me]').innerText() === '<b>Sam</b>', `${name}: a second visit does not ask again`);
  // change
  await press(p.getByRole('button', { name: 'Change character' })); await p.waitForSelector(PICKER);
  ok(await looks.nth(1).isChecked(), `${name}: Change character opens on the current look`);
  await press(p.locator(`${PICKER} label`).nth(3)); await p.fill(`${PICKER} input[name=name]`, '  '); await press(p.getByRole('button', { name: 'Walk in' }));
  await p.waitForSelector(PICKER, { state: 'detached' });
  ok(await saved(p) === '{"look":"blue","name":"Coach"}' && await p.locator('[data-me]').innerText() === 'Coach', `${name}: changed; an empty name is Coach`);
  await press(p.getByRole('button', { name: 'Change character' })); await p.waitForSelector(PICKER); await p.keyboard.press('Escape'); await p.waitForSelector(PICKER, { state: 'detached' });
  ok((await spot(p)).mode === 'walk' && await saved(p) === '{"look":"blue","name":"Coach"}', `${name}: Escape keeps the character and the place`);
  await press(p.getByRole('button', { name: 'Change character' })); await p.waitForSelector(PICKER); await press(p.locator(`${PICKER} button[type=submit]`)); await p.waitForSelector(PICKER, { state: 'detached' });
  ok(await p.evaluate(() => document.activeElement?.textContent) === 'Change character' && await saved(p) === '{"look":"blue","name":"Coach"}', `${name}: Walk in gives the focus back`);

  // walking
  const pad = p.locator('[data-pad]');
  ok(await pad.isVisible() === touch, `${name}: the thumb pad is ${touch ? 'there' : 'not there'}`);
  ok(await p.locator('[data-for]:visible').count() === 1, `${name}: one hint line`);
  if (touch) {
    await p.locator(STAGE).scrollIntoViewIfNeeded(); await p.waitForTimeout(800);
    const r = await pad.boundingBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2, y0 = await p.evaluate(() => scrollY);
    const cdp = await p.context().newCDPSession(p);
    const touchAt = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touchAt('touchStart', cx, cy); await touchAt('touchMove', cx, cy - 45);
    let s = await until(p, (x) => x.z < 3.4);
    ok(s.z < 3.4 && s.gait > 0 && await p.evaluate(() => scrollY) === y0, `${name}: the pad walks ahead with moving legs; the page does not scroll (z ${s.z})`);
    await touchAt('touchMove', cx + 45, cy); s = await until(p, (x) => x.x > 2.4);
    await touchAt('touchMove', cx, cy - 45); s = await until(p, (x) => x.desk !== '');
    await touchAt('touchEnd');
    ok(s.desk === 'social', `${name}: walked by pad to the Social desk (${s.desk})`);
    await p.waitForSelector(PANEL, SLOW);
    const s1 = await until(p, (x) => x.gait === 0), s2 = (await p.waitForTimeout(800), await spot(p));
    ok(s1.x === s2.x && s1.z === s2.z, `${name}: letting go stops`);
  } else {
    await p.keyboard.down('KeyW'); let s = await until(p, (x) => x.z < 3.4);
    ok(s.gait > 0, `${name}: W walks with moving legs (z ${s.z})`); await p.keyboard.up('KeyW');
    s = await until(p, (x) => x.gait === 0); ok(s.gait === 0, `${name}: standing still when let go`);
    await p.keyboard.down('KeyD'); await until(p, (x) => x.x > 2.4); await p.keyboard.up('KeyD');
    await p.keyboard.down('KeyW'); s = await until(p, (x) => x.desk !== ''); await p.waitForTimeout(6000); await p.keyboard.up('KeyW'); s = await spot(p);
    ok(s.desk === 'social' && s.z > -1.6 + 0.95, `${name}: walked to the Social desk and stopped at it (${s.desk}, z ${s.z})`);
    await p.waitForSelector(PANEL, SLOW);
    // taking over on the way
    await btn(p, 'prices').click(); await p.keyboard.down('KeyD'); await p.waitForTimeout(1500); await p.keyboard.up('KeyD');
    await p.waitForTimeout(4000); ok((await spot(p)).desk !== 'prices', `${name}: a key takes over from an automatic walk`);
  }

  // doors
  for (const [id, label, href] of [['prices', 'Open Squad', '/collection'], ['players', 'Open Scout', '/scout'], ['watchlist', 'Open Targets', '/snipe'], ['photos', 'Open Grading room', '/grading'], ['ebay', 'Open Command Center', CENTER], ['veriswap', 'Open Command Center', CENTER], ['social', 'Open Command Center', CENTER], ['front', 'Open Command Center', CENTER]]) {
    await press(btn(p, id)); await arrive(p, id);
    const a = p.locator(`${PANEL} a`), outside = href === CENTER;
    ok(await a.count() === 1 && (await a.innerText()).toLowerCase().startsWith(label.toLowerCase()) && await a.getAttribute('href') === href && (await a.getAttribute('target') === '_blank') === outside, `${name}: ${id}: one link, "${label}"${outside ? ', new tab' : ''}`);
  }
  ok(!await sideways(p), `${name}: no sideways scroll at a desk`);
  const [tab] = await Promise.all([p.context().waitForEvent('page', SLOW), touch ? p.locator(`${PANEL} a`).tap() : p.keyboard.press('e')]);
  await tab.waitForURL(CENTER, SLOW); await tab.close();
  ok(new URL(p.url()).pathname === '/office' && (await spot(p)).desk === 'front', `${name}: the Command Center opens in a new tab, you stay at the desk`);

  // out by button, back by the browser; out by key, back by the menu
  await press(btn(p, 'watchlist')); await arrive(p, 'watchlist');
  const left = await spot(p);
  await press(p.locator(`${PANEL} a`)); await p.waitForURL(`${BASE}/snipe`, SLOW);
  ok(await p.locator('canvas').count() === 0, `${name}: the button opens Targets and the room is gone`);
  await p.goBack(); await arrive(p, 'watchlist');
  const back = await spot(p);
  ok(Math.abs(back.x - left.x) < 0.02 && Math.abs(back.z - left.z) < 0.02 && await p.locator(PICKER).count() === 0, `${name}: back at the desk you left`);
  await press(btn(p, 'photos')); await arrive(p, 'photos');
  if (!touch) await p.keyboard.press('Enter'); else await press(p.locator(`${PANEL} a`)); // focus is on that desk's own button
  await p.waitForURL(`${BASE}/grading`, SLOW); ok(true, `${name}: ${touch ? 'button' : 'Enter'} opens the Grading room`);
  await press(p.locator('nav[aria-label="Sections"] a[href="/office"]')); await arrive(p, 'photos');
  ok(true, `${name}: back by the menu: the same desk`);
  if (!touch) {
    await btn(p, 'ebay').focus(); await p.keyboard.press('Enter'); await arrive(p, 'ebay');
    ok(new URL(p.url()).pathname === '/office', `${name}: Enter on another desk's button walks there`);
  }
  // leaving the desk forgets it
  await press(p.getByRole('button', { name: 'Whole office' })); await p.waitForSelector(`${STAGE}[data-mode="overview"]`, SLOW);
  if (!touch) { await p.keyboard.press('e'); await p.waitForTimeout(500); ok(new URL(p.url()).pathname === '/office', `${name}: E away from a desk does nothing`); }
  await p.reload({ waitUntil: 'commit' }); await floor(p);
  ok((await spot(p)).desk === '', `${name}: left from the open floor: back at the entrance`);
  ok(!await sideways(p) && p.errs.length === 0, `${name}: no sideways scroll, no page errors ${p.errs.join(' | ')}`);
  await p.context().close();
}

async function escapeFirst(b) {
  const p = await page(b, { width: 1280, height: 800 });
  await office(p); await p.waitForSelector(PICKER, SLOW); await p.keyboard.press('Escape'); await floor(p);
  await btn(p, 'photos').click(); await arrive(p, 'photos');
  await p.locator(`${PANEL} a`).click(); await p.waitForURL(`${BASE}/grading`, SLOW); await p.goBack(); await arrive(p, 'photos');
  ok(await p.locator(PICKER).count() === 0, 'Escape on the first visit counts as Coach: back at the desk, not asked again');
  await p.context().close();
}

async function noStorage(b) {
  const p = await page(b, { width: 1280, height: 800 }, { blocked: true });
  await office(p); await p.waitForSelector(PICKER, SLOW);
  await p.locator(`${PICKER} label`).nth(2).click(); await p.fill(`${PICKER} input[name=name]`, 'Kay'); await p.keyboard.press('Enter'); await floor(p);
  await btn(p, 'ebay').click(); await arrive(p, 'ebay');
  await p.getByRole('button', { name: 'Whole office' }).click(); await p.waitForSelector('[data-me]');
  ok(await p.locator('[data-me]').innerText() === 'Kay' && p.errs.length === 0, `storage blocked: the character works for this visit ${p.errs.join(' | ')}`);
  await p.reload({ waitUntil: 'commit' }); await p.waitForSelector(PICKER, SLOW); await p.keyboard.press('Escape'); await floor(p);
  ok(await p.locator('[data-me]').innerText() === 'Coach', 'storage blocked: the next visit asks again; Escape walks in as Coach');
  await p.context().close();
}

async function reduced(b) {
  for (const [w, h, touch] of [[1280, 800, false], [390, 844, true]]) {
    const p = await page(b, { width: w, height: h }, { touch, reduced: true });
    await office(p); await p.waitForSelector('[data-office-grid]', SLOW);
    ok(await p.locator(`${PICKER}, canvas, [data-pad]`).count() === 0 && !p.js.some((u) => /scene_ts|office_scene/.test(u)), `${w} reduced motion: cards only, no picker, no 3D code`);
    ok(await p.locator('[data-office-grid] a[data-open]').count() === 8 && !await sideways(p) && p.errs.length === 0, `${w} reduced motion: every card has its page link; no sideways scroll`);
    await p.context().close();
  }
}

async function login(b) {
  const { USER } = await import('../../src/lib/session.ts');
  const go = async (path, want) => {
    const p = await page(b, { width: 1280, height: 800 }, { reduced: true });
    await p.goto(BASE + path, SLOW); await p.waitForLoadState('networkidle');
    await p.fill('input[name=username]', USER); await p.fill('input[name=password]', 'uat-local-only');
    await p.click('button[type=submit]'); await p.waitForURL((u) => u.pathname !== '/login', SLOW);
    const u = new URL(p.url());
    ok(u.origin === BASE && u.pathname + u.search === want, `login at ${path} lands on ${u.href.replace(BASE, '')}`);
    return p;
  };
  const p = await go('/login', '/office');
  await p.goto(`${BASE}/`, SLOW); ok(new URL(p.url()).pathname === '/', 'signed in: / is still Home');
  await p.context().close();
  for (const [path, want] of [['/login?next=%2Fgrading%3Fx%3D1', '/grading?x=1'], ['/grading', '/grading'], ['/', '/office'], ['/login?next=https%3A%2F%2Fexample.com%2F', '/office'], ['/login?next=%2F%2Fexample.com', '/office'], ['/login?next=%2F%5Cexample.com', '/office'], ['/login?next=%2F%09%2Fexample.com', '/office']]) await (await go(path, want)).context().close();
}

async function shots(b) {
  for (const [w, h, touch] of [[1280, 800, false], [390, 844, true]]) {
    const p = await page(b, { width: w, height: h }, { touch, dpr: 2 });
    const shot = (n) => p.screenshot({ path: `${SHOTS}/${n}-${w}.png`, timeout: 90_000 });
    await office(p); await p.waitForSelector(PICKER, SLOW); await p.waitForTimeout(3000); await shot('picker');
    await p.getByRole('button', { name: 'Walk in' }).click(); await floor(p); await p.mouse.move(2, 2); await p.waitForTimeout(4000);
    if (touch) await p.locator(STAGE).scrollIntoViewIfNeeded();
    await shot('room');
    await btn(p, 'prices').click(); await arrive(p, 'prices'); await p.mouse.move(2, 2); await p.waitForTimeout(6000); await shot('desk');
    await p.context().close();
  }
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    if (process.env.LOCK) await login(b);
    else {
      if (process.env.ONLY !== 'shots') { await reduced(b); await noStorage(b); await escapeFirst(b); await game(b, '1280', { width: 1280, height: 800 }, false); await game(b, '390', { width: 390, height: 844 }, true); }
      if (SHOTS) await shots(b);
    }
  } catch (e) { console.error('FAIL ' + e.stack); process.exitCode = 1; } finally { await b.close(); }
  console.log(`${checks} checks, ${process.exitCode ? 'WITH FAILURES' : 'all pass'}`);
})();
