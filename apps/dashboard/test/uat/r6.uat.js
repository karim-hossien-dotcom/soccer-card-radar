// R6 UAT: Scout "fly to the stadium" (MapLibre street map on OpenFreeMap tiles, SVG globe as the fallback).
// REAL scout.json and stadiums.json (no SCOUT_FIXTURE); only /scout and /login are opened, so no other fixture is read.
// Needs (from apps/dashboard):  AUTH_PASSWORD= next dev --port 3100
// then, from a folder outside the repo:  PLAYWRIGHT=/path/to/playwright SHOTS=<repo>/docs/backlog/uat/R6 node <repo>/apps/dashboard/test/uat/r6.uat.js
// (never `playwright install`). The map needs the network: tiles.openfreemap.org. If that host cannot be reached the
// script says "TILES NOT SEEN", fails the map checks and still runs the fallback checks; it never passes a stadium
// view it did not see. No price is on the map; the panel's gold /50 line is never in a stage screenshot's checks.
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/R6';
const BASE = process.env.BASE || 'http://localhost:3100';
const DATA = path.join(__dirname, '../../src/data');
const scout = JSON.parse(fs.readFileSync(path.join(DATA, 'scout.json'), 'utf8'));
const stadiums = JSON.parse(fs.readFileSync(path.join(DATA, 'stadiums.json'), 'utf8'));
const TILE_HOST = 'tiles.openfreemap.org';
const CREDIT = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap';
const PRICE = /[$€£]\s?\d|\bprice|\bvalue\b|\bbid\b|\bcost\b/i;
let checks = 0;
const tilesSeen = [];
const ok = (c, m) => { checks++; if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const km = (a, b, c, d) => { const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); };
const players = scout.leagues.flatMap((l) => l.players.map((x) => ({ ...x, league: l.league })));
const firstAt = (club) => players.find((x) => x.club === club);
const noRow = players.find((x) => !stadiums[x.club]);

const map = (p) => p.locator('[data-map]');
const attr = (p, a) => map(p).getAttribute(a);
const waitPhase = (p, phase, timeout = 12000) => p.waitForFunction((ph) => document.querySelector('[data-map]')?.dataset.phase === ph, phase, { timeout }).then(() => true, () => false);
const row = (p, player) => p.locator('[data-leagues] ol > li button', { hasText: player }).first();
const center = async (p) => (await attr(p, 'data-center')).split(',').map(Number);
// Every phase the stage goes through, with the time it started: read back after a flight.
const record = (p) => p.evaluate(() => { const el = document.querySelector('[data-map]'); window.__ph = [[el.dataset.phase, performance.now()]]; window.__obs?.disconnect(); window.__obs = new MutationObserver(() => { const l = window.__ph[window.__ph.length - 1]; if (l[0] !== el.dataset.phase) window.__ph.push([el.dataset.phase, performance.now()]); }); window.__obs.observe(el, { attributes: true, attributeFilter: ['data-phase'] }); });
const phases = (p) => p.evaluate(() => window.__ph);
// A flight does not wait for a 2x screenshot of a WebGL canvas (it can take a second or more here), so the page's
// clock is stopped while a mid-flight frame is shot and started again after: the flight's own timing is untouched.
const frozenShot = async (p, file, settle = 0) => {
  for (const ahead of [150, 600, 2000]) { // the page clock runs on while we ask it the time: step a little ahead of it
    try { await p.clock.pauseAt((await p.evaluate(() => Date.now())) + ahead); break; } catch (e) { if (ahead === 2000) throw e; }
  }
  if (settle) await p.waitForTimeout(settle);
  await p.screenshot({ path: `${SHOTS}/${file}.png` });
  await p.clock.resume();
};
const stageShot = async (p, file) => { await p.locator('[data-stage]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/${file}.png` }); };

async function open(b, viewport, { reduced = false, touch = false, block = false } = {}) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: reduced ? 'reduce' : 'no-preference', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  const p = await ctx.newPage();
  const net = { errs: [], hosts: {}, tiles: 0 };
  p.on('pageerror', (e) => net.errs.push(String(e)));
  p.on('response', (r) => { const u = new URL(r.url()); if (u.host === new URL(BASE).host) return; net.hosts[u.host] = (net.hosts[u.host] || 0) + 1; if (u.host === TILE_HOST && r.status() === 200 && /\.pbf$/.test(u.pathname) && u.pathname.startsWith('/planet/')) net.tiles++; });
  await p.clock.install();
  if (block) await ctx.route(`https://${TILE_HOST}/**`, (r) => r.abort());
  await p.goto(`${BASE}/scout`, { waitUntil: 'domcontentloaded' });
  await p.locator('[data-stage]').waitFor();
  await p.waitForFunction(() => document.querySelector('[data-stage]').dataset.mapState !== 'wait', null, { timeout: 20000 }).catch(() => {});
  return { ctx, p, net, state: await p.locator('[data-stage]').getAttribute('data-map-state') };
}

/** Flies to `player` from the list and checks the landing at his club's stadium. */
async function land(p, name, player, shot) {
  const st = stadiums[player.club];
  await row(p, player.player).click();
  const landed = await waitPhase(p, 'landed-stadium', 15000);
  ok(landed, `${name}: ${player.player} (${player.club}) lands at the stadium`);
  if (!landed) return;
  const [lat, lng] = await center(p), zoom = Number(await attr(p, 'data-zoom')), pitch = Number(await attr(p, 'data-pitch'));
  ok(km(lat, lng, st.lat, st.lng) < 0.05 && zoom >= 15.5 && zoom <= 16.5 && pitch > 0 && pitch <= 50, `${name}: ${player.club}: camera on ${st.stadium} (zoom ${zoom}, pitch ${pitch})`);
  ok((await p.locator('[data-stadium-label]').innerText()).trim().toLowerCase() === st.stadium.toLowerCase(), `${name}: ${player.club}: the stadium name label reads "${st.stadium}"`);
  const chip = p.locator('[data-club-label]');
  ok(await chip.isVisible() && (await chip.innerText()).toLowerCase().includes(player.club.toLowerCase()) && (await chip.innerText()).toLowerCase().includes(st.stadium.toLowerCase()), `${name}: ${player.club}: the corner text keeps the club name and the stadium name`);
  ok((await p.locator('[data-ground]').innerText()) === `Home ground: ${st.stadium}` && (await p.locator('[data-announce]').textContent()).endsWith(st.stadium), `${name}: ${player.club}: the panel and the screen-reader line name the stadium`);
  const outlined = await p.waitForFunction(() => Number(document.querySelector('[data-map]').dataset.outline) > 0, null, { timeout: 10000 }).then(() => true, () => false);
  await p.waitForTimeout(900); // tiles and labels settle
  console.log(`info ${name}: ${player.club}: stadium outline pieces from the tiles: ${await attr(p, 'data-outline')}`);
  if (shot) await stageShot(p, shot);
  return outlined;
}

async function mapRun(b, name, viewport, opts = {}) {
  const wide = viewport.width >= 901;
  const { ctx, p, net, state } = await open(b, viewport, opts);
  tilesSeen.push(state === 'map');
  ok(state === 'map', `${name}: the street map loaded and took over from the globe (state ${state})`);
  if (state !== 'map') { console.error(`TILES NOT SEEN (${name}): ${TILE_HOST} did not serve the map here; stadium view NOT verified. Hosts: ${JSON.stringify(net.hosts)}`); await ctx.close(); return false; }
  await p.waitForTimeout(1200);
  ok(net.tiles > 0, `${name}: real vector tiles arrived from ${TILE_HOST} (${net.tiles} so far)`);
  ok(Object.keys(net.hosts).every((h) => h === TILE_HOST), `${name}: the page talks to no other outside host (${Object.keys(net.hosts).join(', ')})`);
  ok(await p.locator('[data-globe]').count() === 0 && await map(p).getAttribute('data-shown') === '1' && await attr(p, 'data-phase') === 'rest', `${name}: one stage on screen: the map, at rest`);
  const credit = p.locator('[data-credit]');
  ok((await credit.innerText()).replace(/\s+/g, ' ').trim() === CREDIT && await credit.isVisible() && await credit.locator('a').count() === 3, `${name}: attribution on the map: "${CREDIT}", three links`);
  ok(await credit.evaluate((e) => { const r = e.getBoundingClientRect(), m = e.closest('[data-map]').getBoundingClientRect(); return r.left >= m.left && r.right <= m.right && r.bottom <= m.bottom + 1; }), `${name}: the attribution fits inside the map`);
  // everything the page did before
  ok(await p.locator('[role=group][aria-label="Card class"] button').allInnerTexts().then((t) => t.join('|')) === 'All|Rookies|2nd year|3rd year', `${name}: class filter All / Rookies / 2nd year / 3rd year`);
  ok(await p.locator('[data-leagues] [data-league]').count() === scout.leagues.length, `${name}: all ${scout.leagues.length} leagues listed`);
  const pins = p.locator('[data-map] button[data-marker]');
  const nPins = await pins.count();
  ok(nPins > 20 && await pins.evaluateAll((els) => els.every((e) => e.tagName === 'BUTTON' && /: .+, \d+ players?$/.test(e.getAttribute('aria-label')) && e.getAttribute('aria-pressed') === 'false')), `${name}: ${nPins} club-city markers, each a labelled button`);
  ok(await p.locator('[data-map] canvas').evaluate((c) => c.tabIndex === 0 && /arrow keys/i.test(c.getAttribute('aria-label'))), `${name}: the map canvas is focusable and says how to move it`);
  ok(!PRICE.test(await p.locator('[data-stage]').innerText()), `${name}: no price on the map`);
  ok(await noOverflow(p), `${name}: no sideways scroll`);
  const homeZoom = Number(await attr(p, 'data-zoom'));
  if (opts.shots) await stageShot(p, `globe-rest-${name}`);

  // ---- the flight: Senny Mayulu, Paris Saint-Germain, Parc des Princes
  const mayulu = firstAt('Paris Saint-Germain'), psg = stadiums['Paris Saint-Germain'];
  ok(!!mayulu && !!psg && /mayulu/i.test(mayulu.player) && psg.stadium === 'Parc des Princes', `${name}: scout.json has Mayulu at Paris Saint-Germain and stadiums.json has the Parc des Princes`);
  const rest = await center(p);
  await record(p);
  await row(p, mayulu.player).click();
  if (opts.reduced) {
    const landed = await waitPhase(p, 'landed-stadium', 3000);
    const ph = (await phases(p)).map((x) => x[0]);
    ok(landed && ph.join('>') === 'rest>landed-stadium' || ph.join('>') === 'rest>stadium>landed-stadium', `${name}: reduced motion jumps straight to the stadium, no flight (${ph.join('>')})`);
    const t = await phases(p);
    ok(t[t.length - 1][1] - t[0][1] < 400, `${name}: reduced motion: there within ${Math.round(t[t.length - 1][1] - t[0][1])} ms`);
    const [lat, lng] = await center(p);
    ok(km(lat, lng, psg.lat, psg.lng) < 0.05 && Number(await attr(p, 'data-zoom')) >= 15.5, `${name}: reduced motion end state is the Parc des Princes at street level`);
    ok(await p.locator('[data-badge], [data-club-badge]').count() === 0 && await p.locator('[data-club-label]').isVisible() && (await p.locator('[data-stadium-label]').innerText()).trim().toLowerCase() === 'parc des princes', `${name}: reduced motion shows the corner text and the stadium label, no badge`);
    await p.waitForFunction(() => Number(document.querySelector('[data-map]').dataset.outline) > 0, null, { timeout: 10000 }).catch(() => {});
    await p.waitForTimeout(900);
    await stageShot(p, `reduced-motion-end-${name}`);
    await p.locator('[data-map] button', { hasText: 'Whole globe' }).click();
    ok(await waitPhase(p, 'rest', 2000) && Math.abs(Number(await attr(p, 'data-zoom')) - homeZoom) < 0.05, `${name}: reduced motion: Whole globe jumps back out`);
    ok(net.errs.length === 0, `${name}: no page errors ${net.errs.join('; ')}`);
    await ctx.close();
    return true;
  }
  ok(await waitPhase(p, 'stadium', 1000) && await attr(p, 'data-flying') === '1', `${name}: the press starts the one flight to the stadium`);
  ok(await p.locator('[data-badge], [data-club-badge]').count() === 0 && await p.locator('[data-map] svg, [data-map] img').count() === 0, `${name}: no club badge: no shield, no image on the map`);
  const corner = p.locator('[data-club-label]');
  ok(await corner.isVisible() && /paris saint-germain/i.test(await corner.innerText()) && /parc des princes/i.test(await corner.innerText()) && await corner.evaluate((e) => e.querySelectorAll('*').length === 2 && e.querySelectorAll('svg, img, canvas').length === 0) && !PRICE.test(await corner.innerText()), `${name}: club and stadium are in the corner as text only, no price`);
  // One continuous move: sample the camera every 100 ms; it must never stand still on the way (no hold).
  await p.evaluate(() => { const el = document.querySelector('[data-map]'); window.__cam = []; window.__camT = setInterval(() => window.__cam.push([performance.now(), el.dataset.phase, Number(el.dataset.zoom), el.dataset.center]), 100); });
  await p.waitForTimeout(wide ? 650 : 1100); // the phone first scrolls the stage into view
  const mid = await p.evaluate(() => { const d = document.querySelector('[data-map]').dataset; return [d.phase, Number(d.zoom), ...d.center.split(',').map(Number)]; });
  ok(mid[0] === 'stadium' && mid[1] < 10.4 && km(mid[2], mid[3], rest[0], rest[1]) > 50, `${name}: mid-flight the camera has left its rest position and is not yet at city zoom (zoom ${mid[1]}, ${Math.round(km(mid[2], mid[3], mayulu.lat, mayulu.lng))} km from Paris)`);
  if (opts.shots) await frozenShot(p, `mid-flight-${name}`);
  ok(await waitPhase(p, 'landed-stadium', 9000), `${name}: it lands on the stadium`);
  const cam = await p.evaluate(() => { clearInterval(window.__camT); return window.__cam.filter((c) => c[1] === 'stadium'); });
  let still = 0, worst = 0, back = 0;
  for (let i = 1; i < cam.length; i++) { if (cam[i][2] === cam[i - 1][2] && cam[i][3] === cam[i - 1][3]) { still++; worst = Math.max(worst, still); } else still = 0; if (cam[i][2] < cam[i - 1][2] - 0.01) back++; }
  // a frozenShot stops the page clock for a moment, so a short still run is allowed when shots are on
  ok(cam.length > 20 && worst <= (opts.shots ? 12 : 3) && back === 0, `${name}: one continuous move: ${cam.length} samples, longest still run ${worst} x 100 ms, zoom never goes back`);
  const t = await phases(p), seq = t.map((x) => x[0]).join('>'), dur = (i) => Math.round(t[i + 1][1] - t[i][1]);
  ok(seq === 'rest>stadium>landed-stadium', `${name}: phases in order, no badge phase (${seq})`);
  if (t.length === 3) ok(dur(1) >= 5000 && dur(1) <= 8000, `${name}: the flight takes ${dur(1)} ms (about 6 s)`);
  await p.evaluate(() => window.scrollTo(0, 0));
  await row(p, mayulu.player).evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
  // already landed: the helper's click would be a second press, so check the landing in place
  {
    const [lat, lng] = await center(p), zoom = Number(await attr(p, 'data-zoom')), pitch = Number(await attr(p, 'data-pitch'));
    ok(km(lat, lng, psg.lat, psg.lng) < 0.05 && zoom >= 15.5 && zoom <= 16.5 && pitch > 0 && pitch <= 50, `${name}: camera on the Parc des Princes (zoom ${zoom}, pitch ${pitch})`);
    ok((await p.locator('[data-stadium-label]').innerText()).trim().toLowerCase() === 'parc des princes', `${name}: the stadium name label reads Parc des Princes`);
    const chip = p.locator('[data-club-label]');
    ok(await chip.isVisible() && /paris saint-germain/i.test(await chip.innerText()) && /parc des princes/i.test(await chip.innerText()), `${name}: the corner text keeps the club and stadium names`);
    ok((await p.locator('[data-ground]').innerText()) === 'Home ground: Parc des Princes' && (await p.locator('[data-announce]').textContent()) === `${mayulu.player}, Paris Saint-Germain, Parc des Princes`, `${name}: the panel and the screen-reader line name the stadium`);
    const outlined = await p.waitForFunction(() => Number(document.querySelector('[data-map]').dataset.outline) > 0, null, { timeout: 10000 }).then(() => true, () => false);
    ok(outlined, `${name}: the Parc des Princes outline is in the tiles and is highlighted (${await attr(p, 'data-outline')} piece(s))`);
    ok(await p.locator('[data-map] button', { hasText: 'Whole globe' }).isVisible() && await p.locator('[data-map] button', { hasText: 'Whole globe' }).evaluate((b) => { const c = document.querySelector('[data-club-label]').getBoundingClientRect(), r = b.getBoundingClientRect(); return c.right <= r.left; }), `${name}: Whole globe is offered and clear of the corner text`);
    ok(!PRICE.test(await p.locator('[data-stage]').innerText()) && await noOverflow(p), `${name}: no price on the stadium view, no sideways scroll`);
    await p.waitForTimeout(900);
    await stageShot(p, `stadium-psg-${name}`);
    if (!wide) { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/layout-full-${name}.png`, fullPage: true }); }
  }

  // ---- a second press flies back out; a third flies in; Whole globe flies out
  await record(p);
  await row(p, mayulu.player).click();
  ok(await waitPhase(p, 'home', 1000) && await waitPhase(p, 'rest', 5000), `${name}: a second press on the same player flies back out`);
  ok(Math.abs(Number(await attr(p, 'data-zoom')) - homeZoom) < 0.05 && Number(await attr(p, 'data-pitch')) === 0 && await p.locator('[data-stadium-label], [data-club-label]').count() === 0, `${name}: back at the whole globe, flat, no label left`);
  ok(await row(p, mayulu.player).getAttribute('aria-pressed') === 'true' && await p.locator('[data-player] h2').innerText() === mayulu.player, `${name}: his panel stays open`);
  await row(p, mayulu.player).click();
  ok(await waitPhase(p, 'landed-stadium', 12000), `${name}: a third press flies in again`);
  await p.locator('[data-map] button', { hasText: 'Whole globe' }).click();
  ok(await waitPhase(p, 'rest', 5000) && Math.abs(Number(await attr(p, 'data-zoom')) - homeZoom) < 0.05, `${name}: Whole globe flies back out`);

  if (wide) {
    // ---- two more clubs
    for (const [club, file] of [['Liverpool', 'stadium-liverpool'], ['FC Bayern München', 'stadium-bayern']]) {
      const pl = firstAt(club);
      ok(!!pl && !!stadiums[club], `${name}: ${club} has a player and a stadium row`);
      if (pl && stadiums[club]) await land(p, name, pl, opts.shots ? `${file}-${name}` : null);
    }
    // ---- a newer pick cancels the flight in progress
    const a = firstAt('Real Madrid') || firstAt('Ajax'), bq = firstAt('Feyenoord') || firstAt('Benfica');
    if (a && bq && stadiums[bq.club]) {
      await row(p, a.player).click();
      await p.waitForTimeout(900);
      await row(p, bq.player).click();
      ok(await waitPhase(p, 'landed-stadium', 15000) && km(...(await center(p)), stadiums[bq.club].lat, stadiums[bq.club].lng) < 0.05, `${name}: a new pick mid-flight wins: lands at ${stadiums[bq.club].stadium}, not ${a.club}`);
    }
    // ---- a club with no stadium row: the city only
    if (noRow) {
      await record(p);
      await row(p, noRow.player).click();
      ok(await waitPhase(p, 'landed-city', 12000) && await p.locator('[data-stadium-label]').count() === 0 && await p.locator('[data-ground]').count() === 0, `${name}: ${noRow.club} has no stadium row: the flight ends over ${noRow.city}, no stadium label`);
      ok((await p.locator('[data-club-label]').innerText()).trim().toLowerCase() === noRow.club.toLowerCase(), `${name}: the corner text shows the club name alone`);
      if (opts.shots) await stageShot(p, `no-stadium-row-city-${name}`);
    } else console.log(`info ${name}: every club in scout.json has a stadium row, so the city-only path is covered by the unit tests`);
    // ---- markers: mouse and keyboard
    await p.locator('[data-map] button', { hasText: 'Whole globe' }).click();
    await waitPhase(p, 'rest', 6000);
    const liv = firstAt('Liverpool');
    const pin = p.locator('[data-map] button[data-marker][aria-label^="Liverpool:"]');
    await pin.focus();
    await p.keyboard.press('Enter');
    ok(await waitPhase(p, 'stadium', 1500) && await pin.getAttribute('aria-pressed') === 'true' && await p.locator('[data-player]').count() === 1, `${name}: keyboard: Enter on a marker opens the city's top player and starts the flight`);
    ok(await waitPhase(p, 'landed-stadium', 12000), `${name}: keyboard: the marker flight lands at a stadium`);
    void liv;
    // ---- keyboard on the canvas; the user's own move frees the camera
    const before = await center(p);
    await p.locator('[data-map] canvas').focus();
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(700);
    const after = await center(p);
    ok(Math.abs(after[1] - before[1]) > 0.00005, `${name}: keyboard: the arrow keys move the map`);
    ok(await p.locator('[data-map] button', { hasText: 'Whole globe' }).isVisible(), `${name}: Whole globe is still offered after moving by hand`);
    // ---- class filter: markers follow the list; a hidden player's flight is undone
    const third = players.find((x) => x.class === 'third');
    await p.locator('[data-map] button', { hasText: 'Whole globe' }).click();
    await waitPhase(p, 'rest', 6000);
    await p.locator('button[data-filter="third"]').click();
    await row(p, third.player).click();
    await waitPhase(p, stadiums[third.club] ? 'landed-stadium' : 'landed-city', 12000);
    await p.locator('button[data-filter="rookie"]').click();
    ok(await waitPhase(p, 'rest', 6000) && await p.locator('[data-player]').count() === 0 && await p.locator('[data-club-label], [data-stadium-label]').count() === 0, `${name}: a filter that hides the open player closes him and flies back out`);
    const rookiePins = await pins.count();
    ok(rookiePins > 0 && rookiePins < nPins, `${name}: Rookies shows fewer markers (${rookiePins} of ${nPins})`);
    await p.locator('button[data-filter="all"]').click();
    ok(await pins.count() === nPins, `${name}: All brings every marker back`);
  } else {
    // ---- phone: a tap on a marker works; one finger still scrolls the page
    await p.evaluate(() => window.scrollTo(0, 0));
    const pin = p.locator('[data-map] button[data-marker]').first();
    ok(await pin.evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e, '::before'); return r.width + 28 >= 44 && s.position === 'absolute'; }), `${name}: marker tap target is at least 44 px`);
    ok(await p.locator('[data-map] .maplibregl-cooperative-gesture-screen').count() === 1, `${name}: touch: two fingers move the map, so one finger scrolls the page`);
    ok(await p.locator('[data-stage]').evaluate((e) => { const r = e.getBoundingClientRect(); return Math.abs(r.width - r.height) < 2 && r.width <= window.innerWidth; }), `${name}: the map is a square that fits the phone`);
  }
  ok(await noOverflow(p), `${name}: no sideways scroll at the end`);
  ok(net.errs.length === 0, `${name}: no page errors ${net.errs.join('; ')}`);
  ok(Object.keys(net.hosts).every((h) => h === TILE_HOST), `${name}: still only ${TILE_HOST} contacted`);
  console.log(`info ${name}: ${net.tiles} tiles loaded`);
  await ctx.close();
  return true;
}

/** Tiles blocked (as offline or behind a filter): the SVG globe stays and everything still works. */
async function fallbackRun(b, name, viewport, opts = {}) {
  const { ctx, p, net, state } = await open(b, viewport, { ...opts, block: true });
  ok(state === 'globe', `${name}: with ${TILE_HOST} blocked the page keeps the SVG globe (state ${state})`);
  ok(await p.locator('[data-globe] svg').isVisible() && await p.locator('[data-map]').count() === 0 && await p.locator('[data-stage]').getAttribute('data-engine') === 'globe', `${name}: the globe is on screen and the map is gone`);
  ok(await p.locator('[data-globe] [data-marker]').count() > 5, `${name}: the globe has its markers`);
  const mayulu = firstAt('Paris Saint-Germain');
  await row(p, mayulu.player).click();
  await p.waitForFunction(() => document.querySelector('[data-globe]').dataset.flying === '0' && Number(document.querySelector('[data-globe]').dataset.zoom) > 2, null, { timeout: 5000 }).catch(() => {});
  const [lat, lng] = (await p.locator('[data-globe]').getAttribute('data-center')).split(',').map(Number);
  ok(km(lat, lng, mayulu.lat, mayulu.lng) < 5, `${name}: a pick still flies the globe to the city (${lat}, ${lng})`);
  ok(await p.locator('[data-player] h2').innerText() === mayulu.player && (await p.locator('[data-ground]').innerText()) === 'Home ground: Parc des Princes', `${name}: the panel opens and still names the home ground`);
  await p.waitForTimeout(300);
  await stageShot(p, `fallback-globe-${name}`);
  await row(p, mayulu.player).click();
  ok(await p.waitForFunction(() => document.querySelector('[data-globe]').dataset.zoom === '1.00', null, { timeout: 5000 }).then(() => true, () => false), `${name}: a second press flies the globe back out`);
  ok(await noOverflow(p) && net.errs.length === 0, `${name}: no sideways scroll, no page errors ${net.errs.join('; ')}`);
  await ctx.close();
}

/** The map code is the Scout page's alone. */
async function otherPages(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const urls = [];
  p.on('request', (r) => urls.push(r.url()));
  await p.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  ok(urls.length > 0 && !urls.some((u) => u.includes(TILE_HOST) || /maplibre/i.test(u) || /stadium-map/.test(u)), 'login page: no map code, worker or tile is requested');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
  const go = async (what, f) => { try { return await f(); } catch (e) { ok(false, `${what}: the run stopped: ${String(e).split('\n')[0]}`); return false; } };
  await go('1280', () => mapRun(b, '1280', { width: 1280, height: 900 }, { shots: true }));
  await go('390', () => mapRun(b, '390', { width: 390, height: 844 }, { touch: true, shots: true }));
  await go('1280-reduced', () => mapRun(b, '1280-reduced', { width: 1280, height: 900 }, { reduced: true }));
  await go('fallback 1280', () => fallbackRun(b, '1280', { width: 1280, height: 900 }));
  await go('fallback 390', () => fallbackRun(b, '390', { width: 390, height: 844 }, { touch: true }));
  await go('other pages', () => otherPages(b));
  await b.close();
  const missing = [...new Set(players.map((x) => x.club))].filter((c) => !stadiums[c]);
  console.log(`info stadium rows ${Object.keys(stadiums).length}; clubs without a row: ${missing.join(', ') || 'none'}`);
  console.log(tilesSeen.length === 3 && tilesSeen.every(Boolean) ? 'tiles: SEEN in every map run' : 'tiles: NOT SEEN in at least one run (open item)');
  console.log(`${checks} checks. ` + (process.exitCode ? 'R6 UAT: FAIL' : 'R6 UAT: PASS'));
})();
