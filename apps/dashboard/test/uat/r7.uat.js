// R7 UAT: polish defaults. (1) no tilt or glare while the loupe is on, (2) the share card's link-preview image stays
// behind the login, (3) "Home" is the first item of the main menu. 1280 and 390 px (touch), plus reduced motion.
// SYNTHETIC fixture only (make-r5-fixture.js: drawn placeholder cards, no real card photo, no ledger rows, so no cost
// on any screenshot; Targets shows bids and is never shot). Two runs against one dev server folder, from
// apps/dashboard; W = a scratch folder outside the repo:  node test/uat/make-r5-fixture.js $W
//   A. lock on:   COLLECTION_FIXTURE=$W/r5-collection.json AUTH_PASSWORD=uat-local-only next dev --port 3100
//                 COLLECTION_FIXTURE=$W/r5-collection.json LOCK=1 node test/uat/r7.uat.js
//                 (uat-local-only is a throwaway for this run, never a real password; the script never logs in: it
//                 only reads what a signed-out client gets)
//   B. lock off:  COLLECTION_FIXTURE=$W/r5-collection.json MATCHDAY_FIXTURE=$W/r5-matchday.json \
//                 WATCH_FIXTURE=$W/w1.json DEALS_FIXTURE=$W/r2-empty-deals.json SNIPE_FIXTURE=$W/r2-empty-snipe.json \
//                 AUTH_PASSWORD= next dev --port 3100       (w1.json: node test/uat/make-w1-fixture.js $W/w1.json)
//                 COLLECTION_FIXTURE=$W/r5-collection.json node test/uat/r7.uat.js
// PLAYWRIGHT=/path/to/playwright uses another playwright install (never `playwright install`).
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/R7';
const BASE = process.env.BASE || 'http://localhost:3100';
let checks = 0;
const ok = (c, m) => { checks++; if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const css = (loc, prop) => loc.evaluate((e, pr) => getComputedStyle(e)[pr], prop);
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const NAV = 'nav[aria-label="Sections"]';
const LABELS = ['Home', 'Squad', 'Targets', 'Scout', 'Grading room', 'Office'];
const HREFS = ['/', '/collection', '/snipe', '/scout', '/grading', '/office'];
const fixture = process.env.COLLECTION_FIXTURE ? JSON.parse(fs.readFileSync(process.env.COLLECTION_FIXTURE, 'utf8')) : null;

// ---- run A: what a signed-out client gets (criterion 2). No cookie is ever sent and nothing logs in.
async function lock(b) {
  const ctx = await b.newContext();
  const id = fixture.cards[0].id;
  const get = (path) => ctx.request.get(BASE + path, { maxRedirects: 0 });
  const isImage = (r) => /^image\//.test(r.headers()['content-type'] ?? '');
  for (const path of [`/collection/${id}/share/opengraph-image`, `/collection/${id}/share`, '/']) {
    const r = await get(path);
    const to = r.headers().location ? new URL(r.headers().location, BASE) : null;
    ok(r.status() === 307 && to?.pathname === '/login' && to.searchParams.get('next') === path && !isImage(r), `signed out: ${path.replace(id, '<id>')} answers the login redirect, not an image or a page (${r.status()} ${r.headers()['content-type'] ?? 'no type'})`);
  }
  const followed = await ctx.request.get(`${BASE}/collection/${id}/share/opengraph-image`);
  ok(!isImage(followed) && /text\/html/.test(followed.headers()['content-type']) && new URL(followed.url()).pathname === '/login', `signed out: following the redirect ends on the login page, still no image (${followed.headers()['content-type']})`);
  const forged = await ctx.request.get(`${BASE}/collection/${id}/share/opengraph-image`, { maxRedirects: 0, headers: { cookie: 'cr_session=someone.9999999999.forged' } });
  ok(forged.status() === 307 && !isImage(forged), `a forged cookie gets the login redirect too (${forged.status()})`);
  // Recorded for ticket P1, not an R7 criterion: a photo file itself (PHOTO=/cards/<file>). Printed, never failed on.
  if (process.env.PHOTO) {
    const direct = await get(process.env.PHOTO), viaNext = await get(`/_next/image?url=${encodeURIComponent(process.env.PHOTO)}&w=640&q=75`);
    console.log(`note P1: signed out, the photo file directly: ${direct.status()} ${direct.headers()['content-type'] ?? ''}; through /_next/image: ${viaNext.status()} ${viaNext.headers()['content-type'] ?? ''}`);
  }
  await ctx.close();
}

// ---- run B: the app with the lock off
async function run(b, name, viewport, { touch = false, reduced = false } = {}) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: reduced ? 'reduce' : 'no-preference', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  const shot = (f) => `${reduced ? require('os').tmpdir() : SHOTS}/${f}-${viewport.width}.png`; // the reduced-motion run is checked, not kept
  const nav = p.locator(NAV);

  // 3. Home in the main menu
  const r = await p.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
  ok(r.status() === 200, `${name}: /collection 200`);
  ok(await p.locator('nav').count() === 1 && await p.locator('[data-masthead]').count() === 1, `${name}: one nav in one masthead (no second menu)`);
  const links = await nav.locator('a').evaluateAll((as) => as.map((a) => [a.textContent.trim(), a.getAttribute('href')]));
  ok(JSON.stringify(links.map((l) => l[0])) === JSON.stringify(LABELS) && JSON.stringify(links.map((l) => l[1])) === JSON.stringify(HREFS), `${name}: menu is ${LABELS.join(', ')} with Home first (${links.map((l) => l.join(' ')).join(' | ')})`);
  ok(await p.locator(`a[href="/"]`).count() === 1, `${name}: exactly one link to the home page on the page (no duplicate control)`);
  const home = nav.locator('a').first(), squad = nav.locator('a').nth(1);
  const same = async (prop) => await css(home, prop) === await css(squad, prop);
  ok(await home.evaluate((a, b2) => a.className === b2.className, await squad.elementHandle()) && await same('fontFamily') && await same('fontSize') && await same('letterSpacing') && await same('textTransform') && await same('minHeight'), `${name}: Home uses the same tab style as the other items`);
  ok(await home.getAttribute('aria-current') === null && await squad.getAttribute('aria-current') === 'page' && await css(home, 'borderBottomColor') !== 'rgb(179, 38, 30)', `${name}: on the Squad, Squad is current and Home is not`);
  const hb = await home.boundingBox();
  ok(hb.width >= 44 && hb.height >= 44, `${name}: Home is a 44px target (${Math.round(hb.width)}x${Math.round(hb.height)})`);
  ok(await nav.locator('a, button').evaluateAll((els) => els.every((e) => { const b2 = e.getBoundingClientRect(); return b2.left >= 0 && b2.right <= window.innerWidth + 0.5 && e.scrollWidth <= e.clientWidth + 1; })) && await noOverflow(p), `${name}: every menu item is on screen, none clipped, no sideways scroll`);
  await p.screenshot({ path: shot('squad'), fullPage: true });

  if (touch) await home.tap(); else await home.click();
  await p.waitForURL(`${BASE}/`);
  await p.locator('main h1').first().waitFor();
  ok(norm(await p.locator('main h1').first().innerText()).toLowerCase() === 'radar' && await p.locator('section[aria-label="Latest runs"]').isVisible(), `${name}: Home opens the Radar home page (latest runs)`);
  const cur = nav.locator('[aria-current="page"]');
  await p.waitForTimeout(300); // the tab's colour transition
  ok(await cur.count() === 1 && norm(await cur.innerText()).toLowerCase() === 'home' && await css(cur, 'borderBottomColor') === 'rgb(179, 38, 30)', `${name}: on the home page Home alone is current, with the red bar`);
  ok(await noOverflow(p), `${name}: home page has no sideways scroll`);
  await p.screenshot({ path: shot('home'), fullPage: true });
  if (!touch) {
    await p.locator('[data-logo-link]').focus(); await p.keyboard.press('Tab');
    ok(await p.evaluate(() => document.activeElement.getAttribute('href') === '/' && document.activeElement.matches(':focus-visible')), `${name}: keyboard: Home is the first stop after the logo, with a visible focus ring`);
  }
  for (const [path, label] of [['/snipe', 'targets'], ['/scout', 'scout'], ['/grading', 'grading room'], ['/collection', 'squad']]) {
    const res = await p.goto(BASE + path, { waitUntil: 'domcontentloaded' });
    const c = await nav.locator('[aria-current="page"]').allInnerTexts();
    ok(res.status() === 200 && c.length === 1 && norm(c[0]).toLowerCase() === label, `${name}: ${path}: one current item, ${label} (Home is not marked)`);
    if (path === '/scout' || path === '/grading') await p.screenshot({ path: shot(path.slice(1)) }); // Targets is not shot (bids)
  }

  // 1. loupe on = no tilt, no glare (drawer photo)
  await p.waitForLoadState('networkidle');
  const card = fixture.cards.find((c) => c.imagePath && c.status !== 'sold');
  await p.locator('section[aria-label="Cards"] > [data-tile]', { hasText: card.player }).first().locator('button').first().click();
  const d = p.locator('div[role=dialog]');
  await d.waitFor(); await p.waitForTimeout(800);
  const photo = d.locator('[data-photo]'), img = photo.locator('img').first(), tiltBox = photo.locator('[class*="tiltBox"]');
  ok(await photo.getAttribute('data-loupe') === '' && await photo.getAttribute('data-tilt') === null && await photo.locator('[data-glare]').count() === 0, `${name}: drawer photo has the loupe, so no tilt and no glare layer`);
  if (!touch) {
    const pb = await photo.boundingBox();
    await p.mouse.move(pb.x + pb.width * 0.3, pb.y + pb.height * 0.25); await p.mouse.move(pb.x + pb.width * 0.3 + 2, pb.y + pb.height * 0.25 + 2);
    await p.waitForTimeout(450);
    const z = await css(img, 'transform'), t = await css(tiltBox, 'transform');
    if (reduced) ok(z === 'none' && t === 'none', `${name}: reduced motion: no zoom and no tilt on hover`);
    else {
      ok(/^matrix\(2\.5, 0, 0, 2\.5, 0, 0\)$/.test(z), `${name}: the loupe is on under the pointer (${z})`);
      ok(t === 'none' && await photo.evaluate((e) => e.style.getPropertyValue('--rx') === '' && e.style.getPropertyValue('--ry') === ''), `${name}: while the loupe is on the photo does not tilt (${t})`);
      await p.screenshot({ path: shot('drawer-loupe-no-tilt') });
    }
    await p.mouse.move(2, 2); await p.waitForTimeout(400);
    ok(await css(img, 'transform') === 'none' && await css(tiltBox, 'transform') === 'none', `${name}: pointer away: the photo is flat and unzoomed again`);
  } else {
    await photo.tap(); await p.waitForTimeout(400);
    ok(await css(tiltBox, 'transform') === 'none' && await p.locator('dialog[data-lightbox][open]').count() === 1, `${name}: touch: no tilt, a tap opens the full-screen photo as before`);
    await p.keyboard.press('Escape');
  }
  await p.screenshot({ path: shot('drawer') });

  // 1. where there is no loupe (share card) the tilt and glare are still there, and go away when the pointer leaves
  await p.goto(`${BASE}/collection/${card.id}/share`, { waitUntil: 'networkidle' });
  const sp = p.locator('[data-share-card] [data-photo]'), sImg = sp.locator('img'), sTilt = sp.locator('[class*="tiltBox"]'), glare = sp.locator('[data-glare]');
  ok(await sp.getAttribute('data-loupe') === null && await sp.getAttribute('data-tilt') === '' && await glare.count() === 1, `${name}: share photo: no loupe, tilt and one glare layer kept`);
  if (!touch) {
    const sb = await sp.boundingBox();
    await p.mouse.move(sb.x + sb.width * 0.7, sb.y + sb.height * 0.3); await p.mouse.move(sb.x + sb.width * 0.7 + 2, sb.y + sb.height * 0.3); await p.waitForTimeout(400);
    const t = await css(sTilt, 'transform'), g = Number(await css(glare, 'opacity'));
    ok(await css(sImg, 'transform') === 'none' && (reduced ? t === 'none' && g === 0 : /matrix3d/.test(t) && g > 0 && g <= 0.3), `${name}: share photo under the pointer: ${reduced ? 'still (reduced motion)' : 'tilts with the glare'}, never zooms (${t.slice(0, 24)}, glare ${g})`);
    if (!reduced) await p.screenshot({ path: shot('share-tilt') });
    await p.mouse.move(2, 2); await p.waitForTimeout(400);
    ok(await css(sTilt, 'transform') === 'none' && await css(glare, 'opacity') === '0', `${name}: share photo: flat with no glare once the pointer leaves`);
  } else {
    await sp.tap(); await p.waitForTimeout(300);
    ok(await css(sTilt, 'transform') === 'none' && await css(glare, 'opacity') === '0', `${name}: touch: the share photo never tilts`);
  }
  ok(await noOverflow(p), `${name}: share card has no sideways scroll`);
  await p.screenshot({ path: shot('share'), fullPage: true });
  ok(errs.length === 0, `${name}: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

(async () => {
  if (!fixture) { console.error('COLLECTION_FIXTURE must name the fixture the dev server runs on'); process.exit(2); }
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  if (process.env.LOCK) await lock(b);
  else {
    await run(b, '1280', { width: 1280, height: 900 });
    await run(b, '390', { width: 390, height: 844 }, { touch: true });
    await run(b, '1280 reduced', { width: 1280, height: 900 }, { reduced: true });
  }
  await b.close();
  console.log(`${checks} checks, ${process.exitCode ? 'FAILED' : 'all pass'}`);
})();
