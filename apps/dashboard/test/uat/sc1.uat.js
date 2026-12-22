// SC1 UAT: Scout rookie travel map (/scout). Sample data only (src/data/scout.json: "Sample Player A/B").
// Needs: next dev --port 3100 (no AUTH_PASSWORD); then node test/uat/sc1.uat.js
// Volume check (about 10 leagues x 5 rookies, long names; synthetic): node test/uat/make-sc1-fixture.js $F;
//   SCOUT_FIXTURE=$F next dev --port 3100; then VOLUME=1 node test/uat/sc1.uat.js
// Login check (run on its own: two next dev servers share .next and break each other): stop the server above, then
// AUTH_PASSWORD=<any throwaway> next dev --port 3100, then LOGIN_ONLY=1 LOCKED_BASE=http://localhost:3100 node test/uat/sc1.uat.js
const fs = require('fs');
const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/SC1';
const BASE = process.env.BASE || 'http://localhost:3100';
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const globe = (p) => p.locator('[data-globe]');
const center = async (p) => (await globe(p).getAttribute('data-center')).split(',').map(Number);
// Arrived = the flight is over and the globe is centred on the city (waits out the start of the flight too).
const landed = (p, lat, lng) => p.waitForFunction(([la, ln]) => {
  const g = document.querySelector('[data-globe]'), c = g.dataset.center.split(',').map(Number);
  return g.dataset.flying === '0' && Math.abs(c[0] - la) < 0.02 && Math.abs(c[1] - ln) < 0.02;
}, [lat, lng], { timeout: 5000 }).catch(() => {});
const near = (c, lat, lng) => Math.abs(c[0] - lat) < 0.02 && Math.abs(c[1] - lng) < 0.02;
const shot = async (p, name) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const inView = (p, sel) => p.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth + 0.5 && r.top >= 0 && r.bottom <= window.innerHeight; });
// Nothing pokes out sideways: every element inside each `sel` box ends inside that box (contents of the games strip,
// which scrolls on purpose, are skipped; the strip itself is checked).
const fitsWidth = (p, sel) => p.locator(sel).evaluateAll((boxes) => boxes.length > 0 && boxes.every((box) => {
  const right = box.getBoundingClientRect().right + 0.5;
  return [...box.querySelectorAll('*')].every((el) => {
    const strip = el.closest('ol[aria-label^="Games"]');
    return (strip && strip !== el) || el.getBoundingClientRect().width === 0 || el.getBoundingClientRect().right <= right;
  });
}));
const LOGOUT = 'nav[aria-label="Sections"] button[type=submit]';
const PRICE = /[$€£]\s?\d|\bprice|\bvalue\b|\bbid\b|\bcost\b/i;

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const FLOW = !process.env.LOGIN_ONLY && !process.env.VOLUME;
  for (const [name, viewport] of FLOW ? [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]] : []) {
    const ctx = await b.newContext({ viewport, hasTouch: name === '390' });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    const r = await p.goto(`${BASE}/scout`, { waitUntil: 'networkidle' });
    ok(r.status() === 200, `${name}: /scout 200`);

    // AC2 nav: one Scout entry, current.
    const tabs = (await p.locator('nav[aria-label="Sections"] a').allInnerTexts()).map(norm);
    ok(tabs.filter((t) => t === 'Scout').length === 1 && tabs.length === 5, `${name}: nav has one Scout entry (${tabs.join(', ')})`);
    ok((await p.locator('nav[aria-label="Sections"] a[aria-current="page"]').innerText()) === 'Scout', `${name}: Scout is the current tab`);

    // Checker 2: Log out stays in view with the fifth tab (every tab shares this masthead).
    ok(await inView(p, LOGOUT), `${name}: Log out is in view`);
    const fitsRow = (pg) => pg.evaluate(() => { const n = document.querySelector('nav[aria-label="Sections"]'), els = [...n.querySelectorAll('a, button')].map((e) => e.getBoundingClientRect()); return n.scrollWidth <= n.clientWidth && els.every((r, i) => i === 0 || r.left >= els[i - 1].right - 0.5); });
    ok(await fitsRow(p), `${name}: all five tabs and Log out fit the row, none covered`);
    if (name === '390') for (const w of [375, 360]) { await p.setViewportSize({ width: w, height: 844 }); ok((await fitsRow(p)) && (await inView(p, LOGOUT)) && (await noOverflow(p)), `${w}: tabs and Log out fit, no horizontal scroll`); await p.setViewportSize(viewport); }
    if (name === '390') for (const tab of ['/snipe', '/collection']) {
      await p.goto(`${BASE}${tab}`, { waitUntil: 'domcontentloaded' });
      ok(await inView(p, LOGOUT), `${name}: Log out is in view on ${tab}`);
      if (tab === '/collection') await p.goto(`${BASE}/scout`, { waitUntil: 'networkidle' });
    }
    // Checker 3: a vertical swipe on the globe scrolls the page.
    ok((await p.locator('[data-globe] svg').evaluate((el) => getComputedStyle(el).touchAction)) === 'pan-y', `${name}: globe touch-action is pan-y`);
    // Checker 8: the list is not a second nav landmark; only the name is a live region.
    ok((await p.locator('nav').count()) === 1, `${name}: one nav landmark (the tabs)`);
    ok((await p.locator('aside[aria-label="Player"]').getAttribute('aria-live')) === null && (await p.locator('main [aria-live]').count()) === 1 && (await p.locator('main [data-announce][aria-live=polite]').count()) === 1, `${name}: one live region, not the whole panel`);

    // AC3 league list: every league, ranked rookies.
    const leagues = p.locator('[data-leagues] [data-league]');
    ok((await leagues.count()) === 2, `${name}: both sample leagues listed`);
    ok(/Sample League One.*Germany.*1.*Sample Player A.*Sample Club A.*7\.31/.test(norm(await leagues.nth(0).innerText())), `${name}: league one shows rank, rookie, club, rating`);
    ok(/Sample Player B.*—/.test(norm(await leagues.nth(1).innerText())), `${name}: null rating shows a dash`);

    // AC4 globe: one marker per club city, nothing selected yet, whole globe.
    ok((await p.locator('[data-marker]').count()) === 2, `${name}: 2 markers (one per club city)`);
    ok((await globe(p).getAttribute('data-zoom')) === '1.00', `${name}: starts as the whole globe`);
    ok(/Pick a league/.test(await p.locator('aside[aria-label="Player"]').innerText()), `${name}: panel empty state before a pick`);
    ok(await noOverflow(p), `${name}: no horizontal scroll (before)`);
    await shot(p, `scout-before-${name}`);

    // AC4 spin: drag turns the globe.
    const box = await p.locator('[data-globe] svg').boundingBox();
    const c0 = await center(p);
    await p.mouse.move(box.x + box.width / 2, box.y + box.height * 0.3);
    await p.mouse.down(); await p.mouse.move(box.x + box.width / 2 - 80, box.y + box.height * 0.3 + 20, { steps: 6 }); await p.mouse.up();
    const c1 = await center(p);
    ok(c1[1] > c0[1] + 5 && c1[0] > c0[0], `${name}: drag spins the globe (${c0} -> ${c1})`);

    // AC5 fly-to from the list (animated).
    await p.locator('[data-leagues] button', { hasText: 'Sample Player A' }).click();
    const sawFlight = await p.waitForFunction(() => document.querySelector('[data-globe]').dataset.flying === '1', null, { timeout: 2000 }).then(() => true, () => false);
    ok(sawFlight, `${name}: fly-to animates`);
    await p.waitForTimeout(450);
    await p.screenshot({ path: `${SHOTS}/scout-midflight-${name}.png` });
    await landed(p, 51.51, 7.47);
    ok(near(await center(p), 51.51, 7.47), `${name}: globe lands on Dortmund (${await center(p)})`);
    ok((await globe(p).getAttribute('data-zoom')) === '2.60', `${name}: zoomed to the city`);
    ok((await p.locator('[data-marker][data-on]').count()) === 1, `${name}: the city's marker is selected`);

    // AC6 panel.
    const panel = p.locator('aside[aria-label="Player"]');
    ok(norm(await p.locator('[data-announce]').textContent()) === 'Sample Player A, Sample Club A', `${name}: the pick announces the player name`);
    if (name === '390') { await p.waitForTimeout(700); ok(await p.locator('[data-globe]').evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < 200; }), `${name}: a pick from the list brings the globe into view`); }
    const t = norm(await panel.innerText());
    ok(/Sample Player A/.test(t) && /Age 19 · Sample Club A · Dortmund/.test(t), `${name}: panel name, age, club, city`);
    ok(/2025-26 Sample Chrome Set #101/.test(t) && /2025-26 Sample Base Set #27/.test(t), `${name}: rookie cards (season, set, number)`);
    ok(/Apps 14 Starts 11 Goals 5 Assists 3 Avg rating 7\.31/i.test(t), `${name}: season line`);
    const games = panel.locator('ol[aria-label^="Games"] > li');
    ok((await games.count()) === 3, `${name}: 3 games`);
    ok(/Dec 13, 2026 Sample Club C 2-1 Rating 7\.9 Min 90 G \/ A 1 G, 0 A Watch/i.test(norm(await games.nth(0).innerText())), `${name}: newest game first with date, opponent, score, rating, minutes, G/A (${norm(await games.nth(0).innerText())})`);
    ok(/Rating — Min 21/i.test(norm(await games.nth(2).innerText())), `${name}: game with null rating shows a dash`);
    const watch = panel.locator('a', { hasText: 'Watch' });
    ok((await watch.count()) === 1, `${name}: only the game with highlight_url has Watch`);
    ok((await watch.getAttribute('target')) === '_blank' && /noopener/.test(await watch.getAttribute('rel')) && (await watch.getAttribute('href')) === 'https://example.com/sample-highlight', `${name}: Watch opens in a new tab`);
    const ebay = panel.locator('a[href*="ebay.com"]');
    ok((await ebay.count()) === 2 && (await ebay.evaluateAll((as) => as.every((a) => a.target === '_blank' && /noopener/.test(a.rel)))), `${name}: 2 eBay buttons, new tab`);
    ok(norm(await ebay.first().innerText()) === 'Numbered parallels', `${name}: eBay button uses the label`);
    ok(await noOverflow(p), `${name}: no horizontal scroll (after)`);
    await shot(p, `scout-after-flyto-${name}`);

    // Whole globe, then AC5 fly-to from a marker; AC8 empty states for Player B.
    await p.locator('button', { hasText: 'Whole globe' }).click();
    await p.waitForFunction(() => document.querySelector('[data-globe]').dataset.zoom === '1.00', null, { timeout: 5000 });
    await p.locator('[data-globe]').scrollIntoViewIfNeeded();
    await p.locator('[data-marker][aria-label^="Lisbon"] circle').last().click({ force: true });
    await p.waitForFunction(() => !!document.querySelector('[data-player="sample-league-two-sample-player-b-sample-club-b"]'), null, { timeout: 3000 });
    await landed(p, 38.72, -9.14);
    ok(near(await center(p), 38.72, -9.14), `${name}: marker click lands on Lisbon (${await center(p)})`);
    const t2 = norm(await panel.innerText());
    ok(/Sample Player B/.test(t2) && /Age 18 · Sample Club B · Lisbon/.test(t2), `${name}: marker opens that club's rookie`);
    ok(/Avg rating —/i.test(t2) && /No games logged yet\./.test(t2), `${name}: null rating and empty games handled`);
    ok((await panel.locator('a', { hasText: 'Watch' }).count()) === 0, `${name}: no Watch link without games`);
    await shot(p, `scout-marker-empty-${name}`);

    // AC5 league name picks its top rookie.
    await p.locator('[data-leagues] button', { hasText: 'Sample League One' }).first().click();
    await p.waitForFunction(() => !!document.querySelector('[data-player="sample-league-one-sample-player-a-sample-club-a"]'), null, { timeout: 3000 });
    await landed(p, 51.51, 7.47);
    ok(near(await center(p), 51.51, 7.47), `${name}: league pick flies to its top rookie's city`);

    // AC7 no prices anywhere on the page.
    const body = await p.locator('body').innerText();
    ok(!PRICE.test(body), `${name}: no price, value, bid or cost text on the page`);
    ok(errs.length === 0, `${name}: no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }

  // Reduced motion: no animation, lands at once.
  if (FLOW) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/scout`, { waitUntil: 'networkidle' });
    await p.locator('[data-leagues] button', { hasText: 'Sample Player B' }).click();
    await p.waitForTimeout(150);
    ok(near(await center(p), 38.72, -9.14) && (await globe(p).getAttribute('data-flying')) === '0', 'reduced motion: jumps straight to the city');
    await ctx.close();
  }

  // Volume: the real file's size (10 leagues, up to 5 rookies each, long names). Needs the SCOUT_FIXTURE server.
  if (process.env.VOLUME) for (const [name, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport, hasTouch: name === '390', reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(`${BASE}/scout`, { waitUntil: 'networkidle' });
    const leagues = p.locator('[data-leagues] [data-league]');
    ok((await leagues.count()) === 10, `volume ${name}: 10 leagues listed`);
    const perLeague = await leagues.evaluateAll((ls) => ls.map((l) => l.querySelectorAll('ol > li').length));
    ok(perLeague.join(',') === '5,5,5,5,5,5,5,5,5,2', `volume ${name}: top 5 per league, 7-rookie league cut to 5 (${perLeague})`);
    const ratings = await leagues.nth(0).locator('ol > li button > span:last-child').allInnerTexts();
    ok(ratings.every((r, i) => i === 0 || r === '—' || Number(r) <= Number(ratings[i - 1])), `volume ${name}: ranked by rating, high to low (${ratings})`);
    ok(/Synthetic Bundesliga/.test(await leagues.nth(0).innerText()), `volume ${name}: synthetic fixture loaded`);
    ok(await noOverflow(p), `volume ${name}: no horizontal page scroll with 10 leagues`);
    ok(await inView(p, LOGOUT), `volume ${name}: Log out is in view`);
    ok(await fitsWidth(p, '[data-leagues] [data-league]'), `volume ${name}: long league, player and club names stay inside the list`);
    const names = await leagues.nth(0).locator('ol > li button b').evaluateAll((bs) => bs.map((b) => [b.scrollWidth > b.clientWidth, b.getBoundingClientRect().height]));
    ok(names.some(([cut]) => cut) && names.every(([, h]) => h < 24), `volume ${name}: long names are cut to one line in the list`);
    // Every league can be reached: the list scrolls (sideways on a phone, down on desktop) to the last one.
    const list = p.locator('[data-leagues]');
    const scrolls = await list.evaluate((el) => ({ x: el.scrollWidth > el.clientWidth + 1, y: el.scrollHeight > el.clientHeight + 1 }));
    ok(name === '390' ? scrolls.x && !scrolls.y : scrolls.y && !scrolls.x, `volume ${name}: league list scrolls ${name === '390' ? 'sideways' : 'down'} only (${JSON.stringify(scrolls)})`);
    await shot(p, `scout-volume-before-${name}`);
    await leagues.nth(9).scrollIntoViewIfNeeded();
    ok(await leagues.nth(9).locator('button').first().evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight; }), `volume ${name}: last league reachable`);
    ok((await p.locator('[data-marker]').count()) >= 1, `volume ${name}: markers drawn`);

    // Long-named rookie with 12 games, 3 eBay buttons (one long label), a shared city.
    await list.evaluate((el) => el.scrollTo(0, 0));
    await p.locator('[data-leagues] button', { hasText: 'Testplayer 1' }).first().click();
    const panel = p.locator('aside[aria-label="Player"]');
    await p.waitForFunction(() => /Testplayer 1$/.test(document.querySelector('aside[aria-label="Player"] h2')?.textContent || ''), null, { timeout: 3000 });
    await p.waitForTimeout(300);
    ok(near(await center(p), 51.51, 7.47), `volume ${name}: flies to the rookie's city`);
    ok((await panel.locator('ol[aria-label^="Games"] > li').count()) === 12, `volume ${name}: 12 games in the strip`);
    ok(await panel.locator('ol[aria-label^="Games"]').evaluate((el) => el.scrollWidth > el.clientWidth), `volume ${name}: the games strip scrolls sideways inside the panel`);
    ok((await panel.locator('[role=group][aria-label="Rookies in this city"] button').count()) > 1, `volume ${name}: shared city has the rookie switcher`);
    ok((await panel.locator('a[href*="ebay."]').count()) === 3, `volume ${name}: 3 eBay buttons`);
    ok(await fitsWidth(p, 'aside[aria-label="Player"]'), `volume ${name}: long name, club, set and eBay label stay inside the panel`);
    ok(await noOverflow(p), `volume ${name}: no horizontal page scroll with the long-name panel open`);
    await shot(p, `scout-volume-panel-${name}`);

    // Bad game date: shown as written, after the dated games.
    await p.locator('[data-leagues] button', { hasText: /Synthetic Player 2$|Synthetic Player 2Synthetic/ }).first().click();
    await p.waitForFunction(() => /Synthetic Player 2$/.test(document.querySelector('aside[aria-label="Player"] h2')?.textContent || ''), null, { timeout: 3000 });
    const dates = await panel.locator('ol[aria-label^="Games"] > li > span:first-child').allInnerTexts();
    ok(dates.length === 3 && dates[2] === '13/12/2026' && /^[A-Z][a-z]{2} \d/.test(dates[0]), `volume ${name}: bad date shown as given, last (${dates})`);

    // Rookie with no coordinates: listed, panel opens, globe stays put.
    const before = await center(p);
    await leagues.nth(1).scrollIntoViewIfNeeded();
    await p.locator('[data-leagues] button', { hasText: 'Synthetic Player 9' }).first().click();
    await p.waitForFunction(() => /Synthetic Player 9$/.test(document.querySelector('aside[aria-label="Player"] h2')?.textContent || ''), null, { timeout: 3000 });
    await p.waitForTimeout(200);
    ok(/No map location for this club yet\./.test(await panel.innerText()) && String(await center(p)) === String(before), `volume ${name}: no coordinates -> panel opens, globe does not move`);
    ok(!PRICE.test(await p.locator('body').innerText()), `volume ${name}: no price text`);
    ok(errs.length === 0, `volume ${name}: no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }

  // AC1 login: only when a locked server is given.
  if (process.env.LOCKED_BASE) {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    await p.goto(`${process.env.LOCKED_BASE}/scout`, { waitUntil: 'domcontentloaded' });
    const u = new URL(p.url());
    ok(u.pathname === '/login' && u.searchParams.get('next') === '/scout', `login: /scout redirects to /login?next=/scout when locked (${u.pathname}${u.search})`);
    ok(!/Sample Player/.test(await p.locator('body').innerText()), 'login: no scout data on the login page');
    await ctx.close();
  } else console.log('skip login check (set LOCKED_BASE)');
  await b.close();
})();
