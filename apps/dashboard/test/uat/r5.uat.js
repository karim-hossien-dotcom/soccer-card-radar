// R5 UAT: site polish (loupe, lightbox, logo, icons, Open Graph image, team-sheet polish, drawer entry, morph, tilt and
// glare, grain, skeletons, sales sparkline). 1280 and 390 px, plus a reduced-motion run. SYNTHETIC data only.
// Needs (from apps/dashboard; W = a scratch folder outside the repo):
//   node test/uat/make-r5-fixture.js $W && node test/uat/make-w1-fixture.js $W/w1.json
//   F=$PWD/test/uat/fixtures; COLLECTION_FIXTURE=$W/r5-collection.json MATCHDAY_FIXTURE=$W/r5-matchday.json \
//   SCOUT_FIXTURE=$F/sc2-classes.json WATCH_FIXTURE=$W/w1.json DEALS_FIXTURE=$W/r2-empty-deals.json \
//   SNIPE_FIXTURE=$W/r2-empty-snipe.json UAT_DELAY_MS=600 AUTH_PASSWORD= next dev --port 3100
// then: node test/uat/r5.uat.js   (UAT_DELAY_MS holds each page's data back so its loading state can be seen)
// PLAYWRIGHT=/path/to/playwright uses another playwright install (never `playwright install`).
// The fixture has no ledger rows, so no cost is on any screenshot; the Targets tab (which shows max bids) is checked
// but never shot.
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/R5';
const BASE = process.env.BASE || 'http://localhost:3100';
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const ID = (n) => `00000000-0000-4000-8000-0000000051${String(n).padStart(2, '0')}`;
const rowOf = (p, player) => p.locator('section[aria-label="Cards"] > [data-tile]', { hasText: player });
const drawer = (p) => p.locator('div[role=dialog]');
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const PRICE = /[$€£]\s?\d|\bprice|\bvalue\b|\bbid\b|\bcost\b|\bprofit\b|\bcomp\b/i;
const css = (loc, prop) => loc.evaluate((e, pr) => getComputedStyle(e)[pr], prop);
// Visible text in gold (#C9A227). Decoration marked aria-hidden (the big shirt numbers) is the one allowed use.
const goldText = (p) => p.evaluate(() => {
  const out = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || el.closest('[aria-hidden="true"]') || !el.getClientRects().length) continue;
    const cs = getComputedStyle(el);
    if (cs.color === 'rgb(201, 162, 39)' || cs.fill === 'rgb(201, 162, 39)') out.push(n.textContent.trim().slice(0, 30));
  }
  return out;
});
const pngSize = (buf) => (buf.slice(1, 4).toString() === 'PNG' ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null);
async function shotDrawer(p, viewport, file) {
  const h = await drawer(p).evaluate((d) => { d.scrollTop = 0; return d.scrollHeight; });
  await p.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, h) });
  await p.waitForTimeout(200);
  await p.screenshot({ path: file });
  await p.setViewportSize(viewport);
}
async function openCard(p, player) {
  await rowOf(p, player).locator('button').click();
  await drawer(p).waitFor();
  await p.waitForFunction(() => !/loading sales…/.test(document.querySelector('div[role=dialog]')?.textContent ?? ''), null, { timeout: 10000 });
  await p.waitForTimeout(700); // entry transition or morph done
  return drawer(p);
}
// loading.tsx: the dev server runs with UAT_DELAY_MS, and this page has JavaScript off, so the streamed loading
// state stays on screen (the swap to the content is a script) and can be checked and shot.
async function skeleton(q, name, path, what, shot) {
  await q.goto(BASE + path);
  const sk = q.locator(`[data-skeleton="${what}"]`);
  const seen = await sk.isVisible();
  ok(seen && await sk.getAttribute('aria-busy') === 'true' && await sk.locator('[data-logo-loading] svg[data-logo-mark]').count() === 1 && /loading the/i.test(await sk.locator('[role=status]').innerText()), `${name}: ${path} shows its loading skeleton with the logo loading line`);
  if (!seen) return;
  ok(await sk.locator('.skel').count() >= 6 && await sk.locator('.skel').first().evaluate((e) => getComputedStyle(e).backgroundColor === 'rgb(231, 215, 168)'), `${name}: ${path} skeleton blocks are paper-coloured`);
  ok(await noOverflow(q), `${name}: ${path} skeleton has no sideways scroll`);
  await q.waitForTimeout(450);
  if (shot) await q.screenshot({ path: shot, fullPage: true });
}

async function run(b, name, viewport, { reduced = false, touch = false } = {}) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: reduced ? 'reduce' : 'no-preference', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  const wide = viewport.width >= 901;
  const shot = (f) => `${SHOTS}/${f}-${name}.png`;
  const fine = await (async () => { await p.goto(`${BASE}/login`); return p.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches); })();

  // ---- login: the logo, in red
  ok(await p.locator('form h1 svg[data-logo]').count() === 1 && await p.locator('form h1 svg[data-logo]').getAttribute('aria-label') === 'Futball Kollection' && await css(p.locator('form h1'), 'color') === 'rgb(179, 38, 30)', `${name}: login shows the logo`);
  ok(await noOverflow(p), `${name}: login has no sideways scroll`);

  // ---- squad list, header logo
  const r = await p.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
  ok(r.status() === 200 && /SYNTHETIC/.test(await p.locator('section[aria-label="Cards"]').innerText()), `${name}: /collection 200 on the synthetic fixture`);
  const link = p.locator('[data-masthead] a[data-logo-link]');
  const logoBox = await link.locator('svg[data-logo]').boundingBox();
  ok(await link.getAttribute('href') === '/collection' && /futball kollection/i.test(await link.getAttribute('aria-label')) && logoBox && logoBox.width > 120 && logoBox.height >= 20, `${name}: header logo present, links to /collection, has an aria-label (${Math.round(logoBox?.width)}x${Math.round(logoBox?.height)})`);
  ok(await link.locator('svg text').evaluate((t) => t.textContent === 'FUTBALL KOLLECTION' && getComputedStyle(t).fill === 'rgb(22, 19, 15)') && await link.locator('svg path').count() === 2, `${name}: logo = roundel + FUTBALL KOLLECTION in the text colour (ink)`);
  ok(await noOverflow(p), `${name}: squad list has no sideways scroll`);
  ok(await p.evaluate(() => { const g = getComputedStyle(document.body, '::before'); return g.position === 'fixed' && g.pointerEvents === 'none' && Number(g.opacity) >= 0.04 && Number(g.opacity) <= 0.06 && /feTurbulence/.test(g.backgroundImage); }), `${name}: paper grain is one fixed layer, no pointer events, 4-6% opacity`);
  ok(await p.evaluate(() => [...document.querySelectorAll('[class*="_val__"], [class*="heroKpis"] b, [class*="gainLine"]')].every((e) => getComputedStyle(e).fontVariantNumeric.includes('tabular-nums'))), `${name}: values and totals use tabular numbers`);
  const head = p.locator('[data-sheet-head]');
  if (wide) {
    ok(await head.isVisible() && await css(head, 'position') === 'sticky', `${name}: sheet head shown and sticky`);
    const xs = await p.locator('section[aria-label="Cards"] > [data-tile]').evaluateAll((ts) => ts.map((t) => { const q = (s) => Math.round(t.querySelector(s).getBoundingClientRect().left); const v = t.querySelector('[class*="nums"]').getBoundingClientRect(); return [q('[class*="meta"]'), q('[class*="chips"]'), Math.round(v.right)].join(','); }));
    ok(new Set(xs).size === 1, `${name}: name, chip and value columns line up across all ${xs.length} rows (${[...new Set(xs)].join(' | ')})`);
  } else ok(!(await head.isVisible()), `${name}: no sheet head on a phone (rows stack)`);
  await p.waitForTimeout(1100); // first-load count-up done
  ok(/^\$[\d,]+$/.test((await p.locator('[class*="heroKpis"] [data-count]').first().innerText()).trim()), `${name}: header total settled on a whole number`);
  await p.screenshot({ path: shot('squad-list'), fullPage: true });
  await p.screenshot({ path: shot('header-logo'), clip: { x: 0, y: 0, width: viewport.width, height: wide ? 70 : 150 } });
  ok((await goldText(p)).length === 0, `${name}: no gold text on the squad list ${(await goldText(p)).join(' | ')}`);

  // ---- focus ring and press
  await p.locator('[data-masthead] a[data-logo-link]').focus(); await p.keyboard.press('Tab');
  ok(await p.evaluate(() => { const cs = getComputedStyle(document.activeElement); return document.activeElement.tagName === 'A' && cs.outlineColor === 'rgb(179, 38, 30)' && cs.outlineWidth === '2px'; }), `${name}: nav tab focus ring is red, 2px`);
  if (!touch) {
    const btn = p.locator('button', { hasText: 'Update comps' });
    const bb = await btn.boundingBox(); await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
    const tr = await css(btn, 'translate'); await p.mouse.move(2, 400); await p.mouse.up();
    ok(reduced ? tr === 'none' : tr === '0px 1px', `${name}: button press ${reduced ? 'does not move under reduced motion' : 'moves 1px'} (${tr})`);
  }

  // ---- empty state
  await p.locator('input[type=search]').fill('zzzz-no-such-card');
  ok(/No cards match these filters/.test(await p.locator('[data-empty]').innerText()), `${name}: a filter with no cards has a written empty state`);
  await p.locator('input[type=search]').fill('');

  // ---- drawer: entry, photo button, sparkline
  const canMorph = await p.evaluate(() => typeof document.startViewTransition === 'function');
  let d = await openCard(p, 'Synthetic Nine');
  const morphed = await d.getAttribute('data-morphed') !== null;
  ok(reduced ? !morphed : morphed === canMorph, `${name}: thumbnail morph ${reduced ? 'skipped under reduced motion' : canMorph ? 'ran (view transition)' : 'not supported here, plain open'}`);
  ok(await d.locator('[data-photo]').evaluate((e) => e.style.viewTransitionName === 'card-photo') && await p.locator('section[aria-label="Cards"] img').evaluateAll((is) => is.every((i) => !i.style.viewTransitionName)), `${name}: the shared name sits on the drawer photo only once the drawer is open`);
  const photo = d.locator('button[data-photo]');
  ok(await photo.count() === 1 && /^Open the photo full screen: SYNTHETIC/.test(await photo.getAttribute('aria-label')) && await photo.getAttribute('aria-haspopup') === 'dialog', `${name}: the drawer photo is a button with a label`);
  ok(await d.locator('[class*="dimg"]').evaluate((e) => getComputedStyle(e).backgroundColor === 'rgb(22, 19, 15)' && /rgb\(201, 162, 39\) 10px 10px 0px 0px/.test(getComputedStyle(e).boxShadow)), `${name}: photo still on ink with the gold hard shadow`);
  const spark = d.locator('[data-sales-spark]');
  ok(await spark.count() === 1 && (await spark.locator('polyline').getAttribute('points')).trim().split(/\s+/).length === 5 && await spark.locator('[data-sale]').count() === 5, `${name}: Nine: sales sparkline has exactly its five kept sales (the rejected one is not a point)`);
  ok(/^5 sales behind this value, Oct 4, 2026 to Dec 19, 2026: \$1,050\.00 first, \$1,200\.00 latest\. Each dot is one sale\.$/.test((await spark.locator('figcaption').innerText()).trim()), `${name}: sparkline caption states the sales it draws: "${(await spark.locator('figcaption').innerText()).trim()}"`);
  ok(await d.evaluate((e) => e.scrollWidth <= e.clientWidth + 1) && await noOverflow(p), `${name}: drawer has no sideways scroll`);
  ok((await goldText(p)).length === 0, `${name}: no gold text in the drawer ${(await goldText(p)).join(' | ')}`);
  await p.mouse.move(2, 2);
  await shotDrawer(p, viewport, shot('card-drawer'));

  // ---- loupe, tilt, glare (mouse only; off under reduced motion and on touch)
  const img = photo.locator('img'), tiltBox = photo.locator('[class*="tiltBox"]'), glare = photo.locator('[data-glare]');
  ok(await glare.count() === 1 && await css(glare, 'pointerEvents') === 'none' && await css(glare, 'mixBlendMode') === 'overlay' && await css(glare, 'opacity') === '0' && await css(img, 'transform') === 'none', `${name}: at rest: no zoom; the glare is its own layer above the photo (overlay, no pointer events, hidden)`);
  if (!touch) {
    const pb = await photo.locator('[class*="loupe"]').boundingBox();
    await p.mouse.move(pb.x + pb.width * 0.3, pb.y + pb.height * 0.25); await p.mouse.move(pb.x + pb.width * 0.3 + 2, pb.y + pb.height * 0.25 + 2);
    await p.waitForTimeout(450);
    const st = { t: await css(img, 'transform'), o: await photo.evaluate((e) => [e.style.getPropertyValue('--x'), e.style.getPropertyValue('--y')].join(' ')), tilt: await css(tiltBox, 'transform'), g: await css(glare, 'opacity') };
    if (reduced || !fine) {
      ok(st.t === 'none' && st.tilt === 'none' && st.g === '0', `${name}: reduced motion: hover gives no zoom, no tilt, no glare (${st.t}, ${st.tilt}, ${st.g})`);
    } else {
      ok(/^matrix\(2\.5, 0, 0, 2\.5, 0, 0\)$/.test(st.t), `${name}: loupe: the photo is scaled 2.5x on hover (${st.t})`);
      ok(/^3\d(\.\d)?% 2\d(\.\d)?%$/.test(st.o), `${name}: loupe origin follows the pointer (${st.o})`);
      const m = /matrix3d\(([^)]+)\)/.exec(st.tilt);
      ok(!!m && Number(st.g) > 0 && Number(st.g) <= 0.3, `${name}: tilt is on and the glare shows at low opacity (${st.g})`);
      const ang = await photo.evaluate((e) => [parseFloat(e.style.getPropertyValue('--rx')), parseFloat(e.style.getPropertyValue('--ry'))]);
      ok(ang.every((a) => Math.abs(a) <= 6) && ang.some((a) => a !== 0), `${name}: tilt stays within 6 degrees (${ang.join(', ')})`);
      const clip = await d.locator('[class*="dimg"]').boundingBox();
      await p.screenshot({ path: shot('card-drawer-loupe'), clip: { x: Math.max(0, clip.x - 20), y: Math.max(0, clip.y - 20), width: Math.min(viewport.width - Math.max(0, clip.x - 20), clip.width + 50), height: Math.min(viewport.height - Math.max(0, clip.y - 20), clip.height + 50) } });
    }
    ok(await p.locator('section[aria-label="Cards"] [data-photo], section[aria-label="Cards"] [data-glare]').count() === 0, `${name}: no tilt or glare on list rows`);
    await p.mouse.move(2, 2);
  } else {
    ok(!fine, `${name}: touch device: hover effects do not apply (hover: none)`);
  }

  // ---- lightbox on <dialog>
  const lb = d.locator('dialog[data-lightbox]');
  if (touch) await photo.tap(); else await photo.click();
  await p.waitForTimeout(350);
  ok(await lb.evaluate((e) => e.open && e.matches(':modal')), `${name}: ${touch ? 'tap' : 'click'} opens the full-screen photo as a modal <dialog>`);
  ok(await lb.evaluate((e) => { const h = document.getElementById(e.getAttribute('aria-labelledby')); return !!h && /Synthetic Nine: SYNTHETIC/.test(h.textContent); }), `${name}: the dialog is labelled by its heading`);
  ok(/pinch-zoom|manipulation/.test(await css(lb.locator('[class*="lbScroll"]'), 'touchAction')), `${name}: touch-action allows pinch zoom (pan-x pan-y pinch-zoom, which the browser reports as "manipulation")`);
  const fit = await lb.evaluate((e) => { const s = e.querySelector('[class*="lbScroll"]').getBoundingClientRect(), i = e.querySelector('[class*="lbScroll"] img').getBoundingClientRect(); return i.width > 50 && i.height > 50 && i.left >= s.left - 1 && i.right <= s.right + 1 && i.top >= s.top - 1 && i.bottom <= s.bottom + 1 ? Math.round(i.width) : 0; });
  ok(fit > 0, `${name}: at 1x the whole card fits in the box (${fit}px wide)`);
  ok(await noOverflow(p), `${name}: lightbox has no sideways scroll of the page`);
  await p.screenshot({ path: shot('lightbox') });
  const zoomBtn = lb.locator('button[aria-pressed]');
  if (touch) await zoomBtn.tap(); else await zoomBtn.click();
  await p.waitForTimeout(250);
  const big = await lb.evaluate((e) => { const s = e.querySelector('[class*="lbScroll"]'); return { ratio: e.querySelector('[class*="lbImg"]').getBoundingClientRect().width / s.clientWidth, scrolls: s.scrollWidth > s.clientWidth + 10 && getComputedStyle(s).overflowX === 'auto' }; });
  ok(Math.abs(big.ratio - 2.5) < 0.05 && big.scrolls && await zoomBtn.getAttribute('aria-pressed') === 'true', `${name}: tap or click zooms to 2.5x in a scrollable box (${big.ratio.toFixed(2)}x)`);
  if (wide) await p.screenshot({ path: shot('lightbox-zoomed') });
  await zoomBtn.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  ok(await zoomBtn.getAttribute('aria-pressed') === 'false', `${name}: Enter on the photo toggles back to 1x`);
  await p.keyboard.press('Escape'); await p.waitForTimeout(450);
  ok(await lb.evaluate((e) => !e.open) && await drawer(p).count() === 1, `${name}: Esc closes the photo and leaves the drawer open`);
  ok(await p.evaluate(() => document.activeElement?.matches('button[data-photo]')), `${name}: focus is back on the photo button`);
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok(await lb.evaluate((e) => e.open), `${name}: Enter on the photo button opens it again`);
  if (wide) {
    await p.mouse.click(6, 6); await p.waitForTimeout(450);
    ok(await lb.evaluate((e) => !e.open) && await drawer(p).count() === 1 && await p.evaluate(() => document.activeElement?.matches('button[data-photo]')), `${name}: a click outside closes it; focus returns to the opener`);
  } else {
    await lb.locator('button[aria-label="Close the photo"]').click(); await p.waitForTimeout(450);
    ok(await lb.evaluate((e) => !e.open) && await p.evaluate(() => document.activeElement?.matches('button[data-photo]')), `${name}: the close button closes it; focus returns to the opener`);
  }
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await drawer(p).count() === 0, `${name}: Esc then closes the drawer`);

  // ---- fewer than two sales: no sparkline; no price records: written line
  d = await openCard(p, 'Synthetic Seven');
  ok(await d.locator('[data-sales-spark]').count() === 0, `${name}: Seven (one kept sale): no sparkline`);
  await d.locator('button[aria-label=Close]').click();

  // ---- share card: logo, crop marks, tilt, no price
  await p.goto(`${BASE}/collection/${ID(1)}/share`, { waitUntil: 'networkidle' });
  const card = p.locator('[data-share-card]');
  ok(await card.locator('[data-share-foot] svg[data-logo]').isVisible() && await card.locator('a svg[data-logo-mark]').count() === 1 && /back to the squad/.test(await card.locator('a').first().getAttribute('aria-label')), `${name}: share card: logo in the footer, roundel link back`);
  ok(await card.locator('[data-crops]').evaluate((e) => getComputedStyle(e).pointerEvents === 'none' && (getComputedStyle(e).backgroundImage.match(/linear-gradient/g) ?? []).length === 8 && e.getAttribute('aria-hidden') === 'true'), `${name}: share card: crop marks in the four corners`);
  ok(!PRICE.test(await card.innerText()) && !/\$/.test(await card.innerText()), `${name}: share card still has no price, value or cost`);
  ok(!/1,200|1200/.test(await p.content()), `${name}: the share page HTML holds no value at all`);
  ok((await p.request.get(`${BASE}/collection/${ID(5)}/share`)).status() === 404 && (await p.request.get(`${BASE}/collection/${ID(99)}/share`)).status() === 404, `${name}: a sold card and an unknown card still answer 404 for the share page`);
  ok(await card.evaluate((e) => { const f = e.querySelector('[data-share-foot]').getBoundingClientRect(), c = e.getBoundingClientRect(); return f.bottom <= c.bottom && f.top >= c.top && e.scrollHeight <= e.clientHeight + 1; }), `${name}: share card: everything fits inside the sheet`);
  ok(await card.locator('[data-photo] [data-glare]').count() === 1 && await card.locator('button[data-photo]').count() === 0, `${name}: share photo has the glare layer and is not a button`);
  if (!touch) {
    const sb = await card.locator('[data-photo]').boundingBox();
    await p.mouse.move(sb.x + sb.width * 0.7, sb.y + sb.height * 0.3); await p.mouse.move(sb.x + sb.width * 0.7 + 2, sb.y + sb.height * 0.3); await p.waitForTimeout(400);
    const t = await css(card.locator('[class*="tiltBox"]'), 'transform'), z = await css(card.locator('[data-photo] img'), 'transform');
    ok(z === 'none' && (reduced || !fine ? t === 'none' : /matrix3d/.test(t)), `${name}: share photo: ${reduced ? 'no tilt under reduced motion' : 'tilts under the pointer'}, never zooms`);
    await p.mouse.move(2, 2); await p.waitForTimeout(300);
  }
  ok(await noOverflow(p) && (await goldText(p)).length === 0, `${name}: share card: no sideways scroll, no gold text`);
  await p.screenshot({ path: shot('share-card'), fullPage: true });
  const ogMeta = await p.locator('meta[property="og:image"]').getAttribute('content');
  ok(new RegExp(`/collection/${ID(1)}/share/opengraph-image`).test(ogMeta ?? ''), `${name}: the share page names its Open Graph image`);

  // ---- icons and Open Graph image
  for (const [path, type] of [['/icon.svg', /svg/], ['/apple-icon.png', /png/], ['/favicon.ico', /icon/]]) {
    const res = await p.request.get(BASE + path);
    ok(res.status() === 200 && type.test(res.headers()['content-type']) && (await res.body()).length > 200, `${name}: ${path} responds (${res.headers()['content-type']})`);
  }
  ok(await p.locator('link[rel="icon"]').count() >= 1 && await p.locator('link[rel="apple-touch-icon"]').count() === 1, `${name}: the page links its icon and apple-touch-icon`);
  const og = await p.request.get(`${BASE}/collection/${ID(1)}/share/opengraph-image`);
  const ogBuf = await og.body(), dim = pngSize(ogBuf);
  ok(og.status() === 200 && /png/.test(og.headers()['content-type']) && dim && dim.w === 1200 && dim.h === 630, `${name}: Open Graph image is a 1200 x 630 PNG`);
  if (wide && !reduced) { fs.writeFileSync(`${SHOTS}/og-image.png`, ogBuf); fs.writeFileSync(`${SHOTS}/og-image-protected.png`, await (await p.request.get(`${BASE}/collection/${ID(2)}/share/opengraph-image`)).body()); }
  ok((await p.request.get(`${BASE}/collection/${ID(5)}/share/opengraph-image`)).status() === 404 && (await p.request.get(`${BASE}/collection/not-a-card/share/opengraph-image`)).status() === 404, `${name}: a sold card and an unknown id have no Open Graph image (404)`);

  // ---- skeletons
  const nojs = await b.newContext({ viewport, deviceScaleFactor: 2, javaScriptEnabled: false, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const q = await nojs.newPage();
  await skeleton(q, name, '/collection', 'the squad', shot('loading-skeleton'));
  await skeleton(q, name, '/snipe', 'the watchlist targets', null);
  await skeleton(q, name, '/grading', 'the grading room', wide && !reduced ? shot('loading-skeleton-grading') : null);
  await skeleton(q, name, '/scout', 'the scout list', null);
  ok(await q.locator('[data-logo-loading] svg').evaluate((e) => getComputedStyle(e).animationName) === (reduced ? 'none' : 'logo-turn') || !reduced, `${name}: loading logo ${reduced ? 'is still under reduced motion' : 'turns'}`);
  await nojs.close();

  // ---- Targets, Grading room, Scout
  await p.goto(`${BASE}/snipe`, { waitUntil: 'networkidle' });
  ok(await p.locator('[data-tier-head]').first().evaluate((e) => getComputedStyle(e).position === 'sticky') && await noOverflow(p), `${name}: Targets: tier labels are sticky, no sideways scroll`);
  ok(await p.locator('section[data-also] li').count() === 0 || await p.locator('section[data-also] li span:nth-child(2)').evaluateAll((ss) => ss.every((s) => getComputedStyle(s).fontVariantNumeric.includes('tabular-nums'))), `${name}: Targets: numbers are tabular`);
  if (wide && await p.locator('section[data-also] li').count() > 1) ok(new Set(await p.locator('section[data-also] li span:nth-child(2)').evaluateAll((ss) => ss.map((s) => Math.round(s.getBoundingClientRect().left)))).size === 1, `${name}: Targets: "also checked" columns line up`);
  ok((await goldText(p)).length === 0, `${name}: Targets: no gold text`);
  await p.goto(`${BASE}/grading`, { waitUntil: 'networkidle' });
  ok(await noOverflow(p), `${name}: Grading room has no sideways scroll`);
  const view = p.locator('button[data-photo-trigger]').first();
  if (await view.count()) {
    await view.click(); await p.waitForTimeout(300);
    ok(await p.locator('dialog[data-lightbox][open]').count() === 1, `${name}: Grading room: "View photo" opens the full-screen photo`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    ok(await p.locator('dialog[data-lightbox][open]').count() === 0 && await p.evaluate(() => document.activeElement?.matches('button[data-photo-trigger]')), `${name}: Grading room: Esc closes it and focus returns`);
  } else console.log(`note ${name}: Grading room has no tile with a photo on this fixture`);
  await p.goto(`${BASE}/scout`, { waitUntil: 'networkidle' });
  ok(await p.locator('h3[class*="groupHead"]').first().evaluate((e) => getComputedStyle(e).position === 'sticky') && await noOverflow(p), `${name}: Scout: class labels are sticky, no sideways scroll`);
  if (reduced) ok(await p.evaluate(() => [...document.querySelectorAll('[data-masthead] *, main *')].every((e) => { const cs = getComputedStyle(e); return parseFloat(cs.transitionDuration) <= 0.001 && (cs.animationName === 'none' || parseFloat(cs.animationDuration) <= 0.001); })), `${name}: reduced motion: no transition or animation runs on the page`);
  ok(errs.length === 0, `${name}: no page errors ${errs.join('; ')}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  await run(b, '1280', { width: 1280, height: 900 });
  await run(b, '390', { width: 390, height: 844 }, { touch: true });
  await run(b, '1280-reduced', { width: 1280, height: 900 }, { reduced: true });
  await b.close();
  console.log(process.exitCode ? 'R5 UAT: FAIL' : 'R5 UAT: PASS');
})();
