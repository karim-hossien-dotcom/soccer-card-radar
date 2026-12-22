// SC2 UAT: Scout classes (rookie, 2nd year, 3rd year) and the gold /50 market read. SYNTHETIC fixture only.
// Needs: SCOUT_FIXTURE=$PWD/test/uat/fixtures/sc2-classes.json next dev --port 3100 (no AUTH_PASSWORD); then node test/uat/sc2.uat.js
// (fixture is committed; test/uat/make-sc2-fixture.js rebuilds it). SC1's flow, volume and real-data runs: test/uat/sc1.uat.js.
const fs = require('fs');
const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/SC2';
const BASE = process.env.BASE || 'http://localhost:3100';
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (p, name) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const PRICE = /[$€£]\s?\d|\bprice|\bvalue\b|\bbid\b|\bcost\b/i;
const textOutsideMarket = (p, sel) => p.locator(sel).evaluate((root) => { const c = root.cloneNode(true); c.querySelectorAll('[data-market], [data-read], script, style').forEach((e) => e.remove()); return c.textContent.replace(/\s+/g, ' '); });
const inView = (p, sel) => p.locator(sel).evaluateAll((els) => els.length > 0 && els.every((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth + 0.5; }));
const fitsWidth = (p, sel) => p.locator(sel).evaluateAll((boxes) => boxes.length > 0 && boxes.every((box) => {
  const right = box.getBoundingClientRect().right + 0.5;
  return [...box.querySelectorAll('*')].every((el) => { const strip = el.closest('ol[aria-label^="Games"]'); return (strip && strip !== el) || el.getBoundingClientRect().width === 0 || el.getBoundingClientRect().right <= right; });
}));
const FILTER = '[role=group][aria-label="Card class"]';
const setFilter = async (p, label) => { await p.locator(`${FILTER} button`, { hasText: new RegExp(`^${label}$`) }).click(); await p.waitForTimeout(80); };
// What the league list shows: per league, its groups (heading or '' when a class is picked) with [rank, name, chip] rows, or 'none yet'.
const listing = (p) => p.locator('[data-leagues] [data-league]').evaluateAll((ls) => Object.fromEntries(ls.map((l) => [l.dataset.league.replace('Synthetic League ', ''),
  l.querySelector('[data-none]') ? l.querySelector('[data-none]').textContent.trim()
    : [...l.querySelectorAll('[data-class]')].map((g) => ({ cls: g.dataset.class, head: g.querySelector('h3')?.textContent.trim() ?? '',
      rows: [...g.querySelectorAll('ol > li button')].map((b) => [b.querySelector('span').textContent.trim(), b.querySelector('b').textContent.replace('Synthetic ', ''), b.querySelector('[data-read] [aria-hidden]')?.textContent.trim() ?? '']) }))])));
// The cities on the globe, read from the markers the page draws: whole globe, then one full turn by arrow key
// (a marker on the far side is not drawn until it comes round).
const markerLabels = async (p) => {
  const home = p.locator('button', { hasText: 'Whole globe' });
  if (await home.count()) { await home.click(); await p.waitForFunction(() => document.querySelector('[data-globe]').dataset.zoom === '1.00', null, { timeout: 5000 }); }
  await p.locator('[data-globe] svg').focus();
  const seen = new Set();
  for (let i = 0; i < 30; i++) { (await p.locator('[data-marker]').evaluateAll((ms) => ms.map((m) => m.getAttribute('aria-label')))).forEach((l) => seen.add(l)); await p.keyboard.press('ArrowRight'); }
  return [...seen].sort();
};
const cities = async (p) => (await markerLabels(p)).map((l) => l.split(':')[0]).join(', ');
const pick = async (p, name, prefix = 'Synthetic ') => {
  name = name.startsWith(prefix) ? name.slice(prefix.length) : name;
  const SYN = prefix;
  const row = p.locator('[data-leagues] ol > li button', { hasText: `${SYN}${name}` }).first();
  await row.scrollIntoViewIfNeeded(); await row.click();
  await p.waitForFunction((w) => document.querySelector('aside[aria-label="Player"] h2')?.textContent.trim() === w, `${SYN}${name}`, { timeout: 3000 });
  await p.waitForTimeout(150);
  const panel = p.locator('aside[aria-label="Player"]');
  return { tag: norm(await panel.locator('[data-class-tag]').innerText()), market: norm(await panel.locator('[data-market] > span').first().innerText()),
    chip: (await panel.locator('[data-market] [data-read]').count()) ? norm(await panel.locator('[data-market] [data-read]').innerText()) : '',
    note: (await panel.locator('[data-market-note]').count()) ? norm(await panel.locator('[data-market-note]').innerText()) : '', text: norm(await panel.innerText()) };
};
const rows = (g) => g.rows.map((r) => r.join('/')).join(' ; ');

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  // Real-data screenshots (shipped file, plain next dev): REAL_SHOTS="All:Player Name|2nd year:Other Player|..."
  const REAL = (process.env.REAL_SHOTS || '').split('|').filter(Boolean).map((x) => x.split(':'));
  for (const [name, viewport] of REAL.length ? [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]] : []) {
    const ctx = await b.newContext({ viewport, hasTouch: name === '390', reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/scout`, { waitUntil: 'networkidle' });
    for (const [label, who] of REAL) {
      await setFilter(p, label);
      const v = await pick(p, who, '');
      const want = { All: null, Rookies: 'Rookie card', '2nd year': '2nd-year card', '3rd year': '3rd-year card' }[label];
      ok(want === null || v.tag === want, `real ${name}: ${label}: ${who} opens as "${v.tag}"`);
      ok((await p.locator('[data-marker][data-on]').count()) === 1 && (await p.locator('[data-globe]').getAttribute('data-zoom')) === '2.60', `real ${name}: ${label}: globe is on his city`);
      ok((await noOverflow(p)) && (await fitsWidth(p, 'aside[aria-label="Player"]')) && (await fitsWidth(p, '[data-leagues] [data-league]')), `real ${name}: ${label}: no horizontal scroll, list and panel fit`);
      console.log(`     ${who}: ${v.tag} | ${v.market}${v.chip ? ' | ' + v.chip : ''}`);
      const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      await shot(p, `scout-real-${slug(label)}-${slug(who)}-${name}`);
    }
    await ctx.close();
  }
  for (const [name, viewport] of REAL.length ? [] : [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport, hasTouch: name === '390', reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    const r = await p.goto(`${BASE}/scout`, { waitUntil: 'networkidle' });
    ok(r.status() === 200, `${name}: /scout 200`);
    if (!/Synthetic League North/.test(await p.locator('main').innerText())) { console.error('FAIL this run needs SCOUT_FIXTURE=test/uat/fixtures/sc2-classes.json (absolute path)'); process.exit(1); }

    // AC2 filter: one control, four buttons, All by default.
    const labels = (await p.locator(`${FILTER} button`).allInnerTexts()).map(norm);
    ok(labels.join(',') === 'All,Rookies,2nd year,3rd year', `${name}: class filter All, Rookies, 2nd year, 3rd year (${labels})`);
    ok((await p.locator(FILTER).count()) === 1 && (await p.locator(`${FILTER} button[aria-pressed="true"]`).innerText()) === 'All', `${name}: one filter, All by default`);
    ok(await p.evaluate(() => { const f = document.querySelector('[role=group][aria-label="Card class"]').getBoundingClientRect(), l = document.querySelector('[data-leagues]').getBoundingClientRect(); return f.bottom <= l.top + 1; }), `${name}: the filter sits above the league list`);
    ok(await inView(p, `${FILTER} button`), `${name}: all four filter buttons are on screen`);

    // AC4 All: classes as short groups with a heading; only the classes a league has; top 5 per class.
    let L = await listing(p);
    const north = L.North;
    ok(north.map((g) => `${g.head}:${g.rows.length}`).join(',') === 'Rookies:5,2nd year:3,3rd year:2', `${name}: All: League North shows Rookies 5 (sixth cut), 2nd year 3, 3rd year 2`);
    ok(rows(north[0]) === '1/Rookie Cheap/Cheap ; 2/Rookie In Line/Priced in ; 3/Rookie Expensive/Expensive ; 4/Rookie No Sales/ ; 5/Rookie No Market Key/', `${name}: All: rookies ranked in class, chip only where there is a price and a read (${rows(north[0])})`);
    ok(rows(north[1]) === '1/Second Cheap/Cheap ; 2/Second Expensive/Expensive ; 3/Second Read Missing/', `${name}: All: 2nd year ranked 1 to 3 in its own class (${rows(north[1])})`);
    ok(rows(north[2]) === '1/Third In Line/Priced in ; 2/Third Bad Market/', `${name}: All: 3rd year ranked in class; a bad market shows no chip (${rows(north[2])})`);
    ok(L['Rookies Only'].map((g) => `${g.head}:${g.rows.length}`).join(',') === 'Rookies:2' && L['Rookies Only'][0].rows[0][1] === 'Lisbon Rookie No Class Key', `${name}: All: a player with no class key is a rookie; a league with one class shows one group`);
    ok(L['Far Away'].map((g) => `${g.head}:${g.rows.length}`).join(',') === '2nd year:3,3rd year:3', `${name}: All: League Far Away shows only the classes it has`);
    ok([...L['Far Away'][0].rows, ...L['Far Away'][1].rows].filter((x) => /Stale|Future|No Date/.test(x[1])).every((x) => x[2] === '') && L['Far Away'][0].rows[0].join('/') === '1/Tokyo Second/Cheap', `${name}: All: a stale, future or undated market shows no chip in the list`);
    ok(L.Empty === 'none yet', `${name}: All: a league with no players says "none yet"`);
    ok((await cities(p)) === 'Berlin, Bremen, Busan, Cologne, Dortmund, Frankfurt, Hamburg, Leipzig, Lisbon, Munich, Osaka, Porto, Sao Paulo, Seoul, Stuttgart, Sydney, Tokyo', `${name}: All: globe has every listed player's city, one marker for the shared city, none for the unlisted sixth rookie (${await cities(p)})`);
    // Checker 2: the globe speaks of players, not rookies (second- and third-year players are on it).
    const mk = await markerLabels(p);
    ok(mk.includes('Dortmund: Synthetic Dortmund FC, 2 players') && mk.includes('Tokyo: Synthetic Tokyo FC, 1 player') && mk.every((l) => !/rookie/i.test(l)) && !/rookie/i.test(await p.locator('[data-globe] svg').getAttribute('aria-label')), `${name}: marker and globe labels say player / players`);
    ok((await p.locator('[data-marker] title').evaluateAll((ts) => ts.every((t) => !/rookie/i.test(t.textContent)))), `${name}: marker tooltips say player / players`);
    ok((await p.locator('[data-marker-cities]').count()) === 0, `${name}: no test-only marker list on the page`);
    // Checker 5: the list chip shows the short word (hidden from screen readers) and carries the full phrase as hidden text.
    const chipNames = await p.locator('[data-leagues] [data-read]').evaluateAll((cs) => [...new Set(cs.map((c) => { const vis = c.querySelector('[aria-hidden="true"]'), sr = [...c.children].find((x) => x !== vis); const r = sr.getBoundingClientRect(); return `${vis.textContent.trim()}=${sr.textContent.trim()}${c.hasAttribute('aria-label') || c.hasAttribute('title') ? ' (has aria-label/title)' : ''}${r.width > 2 || r.height > 2 ? ' (hidden text is visible)' : ''}`; }))].sort());
    ok(chipNames.join(' | ') === 'Cheap=Cheap for his output | Expensive=Expensive for his output | Priced in=Priced in', `${name}: list chips: short word aria-hidden, full phrase as visually hidden text (${chipNames.join(' | ')})`);
    const rowName = await p.locator('[data-leagues] ol > li button', { hasText: 'Synthetic Rookie Cheap' }).first().evaluate((b2) => { const c = b2.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); });
    ok(/Synthetic Rookie Cheap.*Cheap for his output/.test(rowName) && !/Cheap for his outputCheap|CheapCheap/.test(rowName), `${name}: a screen reader hears the row with the full phrase once (${rowName})`);
    ok(await p.locator('[data-leagues] [data-read]').evaluateAll((cs) => cs.every((c) => c.getBoundingClientRect().height <= 22)), `${name}: list chips are small`);
    ok(await noOverflow(p), `${name}: All: no horizontal page scroll`);
    ok(await fitsWidth(p, '[data-leagues] [data-league]'), `${name}: All: rows with chips stay inside the league card`);
    if (name === '390') {
      const card = await p.locator('[data-league="Synthetic League North"]').evaluate((el) => ({ h: el.getBoundingClientRect().height, scrolls: el.scrollHeight > el.clientHeight + 1 }));
      ok(card.h <= 844 * 0.6 + 1 && card.scrolls, `${name}: All: the 10-row league card is capped at 60% of the screen and scrolls inside (${Math.round(card.h)}px)`);
      // Checker 6: a visible "more below" cue while rows are out of sight; gone at the end; never on a card that fits.
      const northCard = p.locator('[data-league="Synthetic League North"]');
      const cue = async () => ((await northCard.locator('[data-more]').count()) ? norm(await northCard.locator('[data-more]').innerText()) : '');
      const hidden = await northCard.evaluate((el) => { const edge = el.getBoundingClientRect().bottom; return [...el.querySelectorAll('ol > li')].filter((li) => { const r = li.getBoundingClientRect(); return r.top + r.height / 2 > edge; }).length; });
      ok(hidden > 0 && (await cue()) === `${hidden} more below`, `${name}: All: capped card shows "${hidden} more below" (${await cue()})`);
      ok(await northCard.locator('[data-more] span').evaluate((el) => { const r = el.getBoundingClientRect(), c = el.closest('[data-league]').getBoundingClientRect(); return r.height > 20 && Math.abs(r.bottom - c.bottom) < 3 && getComputedStyle(el).pointerEvents === 'none' && el.closest('[data-more]').getAttribute('aria-hidden') === 'true'; }), `${name}: All: the cue is pinned to the card's bottom edge, lets taps through and is hidden from screen readers`);
      await northCard.evaluate((el) => el.scrollTo(0, 90)); await p.waitForTimeout(120);
      const mid = await cue(), midN = mid ? Number(mid.split(' ')[0]) : 0;
      ok((mid === '' || /^\d+ more below$/.test(mid)) && midN < hidden, `${name}: All: the count drops as the card scrolls (${hidden} -> ${midN})`);
      await northCard.evaluate((el) => el.scrollTo(0, el.scrollHeight)); await p.waitForTimeout(120);
      ok((await cue()) === '', `${name}: All: the cue goes away at the end of the card`);
      ok((await p.locator('[data-league="Synthetic League Rookies Only"] [data-more]').count()) === 0, `${name}: All: a card that fits has no cue`);
      // a card left scrolled down goes back to the top when the filter changes, so the cue is right again
      await setFilter(p, 'Rookies'); await setFilter(p, 'All'); await p.waitForTimeout(120);
      ok((await northCard.evaluate((el) => el.scrollTop)) === 0 && (await cue()) === `${hidden} more below`, `${name}: All: changing the filter puts the card back at the top with its cue`);
    } else {
      ok((await p.locator('[data-more]').count()) === 0, `${name}: desktop: no "more below" cue (cards are not capped)`);
    }
    if (name === '390') {
      ok(await p.locator('[data-globe]').evaluate((el) => el.getBoundingClientRect().top < 1100), `${name}: All: the globe stays within about one swipe of the top`);
    }

    // AC5 + AC6: panel shows the class and the market line; chip "Cheap for his output".
    let v = await pick(p, 'Rookie Cheap');
    ok(v.tag === 'Rookie card', `${name}: panel shows "Rookie card"`);
    ok(v.market === 'Gold /50 sold median, all sets: $18 (6 sales, 90 days to Dec 22, 2026)' && v.chip === 'Cheap for his output', `${name}: market line says all sets, prints the year, and "Cheap for his output" (${v.market} | ${v.chip})`);
    ok(v.note === 'A rough market read across his gold /50 cards, not a value for one card.', `${name}: the note under the price says it is a rough read, not a card value`);
    ok(await p.locator('aside').evaluate((a) => { const l = a.querySelector('[data-market] > span').getBoundingClientRect(), n = a.querySelector('[data-market-note]').getBoundingClientRect(); return n.top >= l.bottom - 1 && parseFloat(getComputedStyle(a.querySelector('[data-market-note]')).fontSize) <= 12; }), `${name}: the note is small and sits under the line`);
    ok((await p.locator('[role=group][aria-label="Players in this city"] button').count()) === 2, `${name}: All: the shared city lists its rookie and its 2nd-year player`);
    ok(await fitsWidth(p, 'aside[aria-label="Player"]'), `${name}: panel with market fits`);
    ok(await noOverflow(p), `${name}: no horizontal page scroll with the panel open`);
    await shot(p, `sc2-all-cheap-${name}`);
    v = await pick(p, 'Rookie In Line');
    ok(v.market === 'Gold /50 sold median, all sets: $42.50 (3 sales, 90 days to Dec 22, 2026)' && v.chip === 'Priced in', `${name}: "Priced in" chip, cents kept (${v.market} | ${v.chip})`);
    v = await pick(p, 'Rookie No Sales');
    ok(v.market === 'No gold /50 sales found' && v.chip === '' && v.note === '', `${name}: market with no sales: "No gold /50 sales found", no chip, no note`);
    v = await pick(p, 'Rookie No Market Key');
    ok(v.market === 'No gold /50 sales found' && v.chip === '', `${name}: missing market: "No gold /50 sales found", no chip`);
    v = await pick(p, 'Lisbon Rookie No Class Key');
    ok(v.tag === 'Rookie card' && /\$64 \(7 sales/.test(v.market) && v.chip === 'Priced in', `${name}: no class key: treated as a rookie, market still shown`);

    // Checker 1: a market dated too long ago, in the future, or not at all shows no price and no chip.
    for (const who of ['Osaka Second Stale Date', 'Seoul Second Future Date', 'Busan Third No Date']) {
      v = await pick(p, who);
      ok(v.market === 'No gold /50 sales found' && v.chip === '' && !/\$/.test(v.text), `${name}: ${who}: no price, no chip`);
    }

    // AC3 Rookies: that class's top 5, "none yet" elsewhere, only those cities; the filter clears a player it hides.
    await pick(p, 'Second Cheap');
    await setFilter(p, 'Rookies');
    ok(/Pick a league/.test(await p.locator('aside[aria-label="Player"]').innerText()), `${name}: picking a class closes a player who is not in it`);
    L = await listing(p);
    ok(L.North.length === 1 && L.North[0].head === '' && L.North[0].rows.length === 5 && L.North[0].rows.every((r, i) => r[0] === String(i + 1) && /^Rookie/.test(r[1])), `${name}: Rookies: League North top 5 rookies, no group heading`);
    ok(L['Rookies Only'][0].rows.length === 2 && L['Far Away'] === 'none yet' && L.Empty === 'none yet', `${name}: Rookies: a league with no rookies says "none yet"`);
    ok((await cities(p)) === 'Bremen, Dortmund, Hamburg, Leipzig, Lisbon, Munich, Porto', `${name}: Rookies: globe shows only the rookies' cities (${await cities(p)})`);
    v = await pick(p, 'Rookie Expensive');
    ok(v.market === 'Gold /50 sold median, all sets: $1,250 (1 sale, 90 days to Dec 22, 2026)' && v.chip === 'Expensive for his output', `${name}: "Expensive for his output", one sale, thousands separator (${v.market} | ${v.chip})`);
    ok((await p.locator('[data-globe]').getAttribute('data-center')) === '48.14,11.58', `${name}: Rookies: the pick flies to his city`);
    ok(await noOverflow(p), `${name}: Rookies: no horizontal page scroll`);
    await shot(p, `sc2-rookies-expensive-${name}`);

    // 2nd year.
    await setFilter(p, '2nd year');
    L = await listing(p);
    ok(rows(L.North[0]) === '1/Second Cheap/Cheap ; 2/Second Expensive/Expensive ; 3/Second Read Missing/' && L['Rookies Only'] === 'none yet' && L['Far Away'][0].rows.length === 3, `${name}: 2nd year: that class per league, "none yet" for the rookies-only league`);
    ok((await cities(p)) === 'Cologne, Dortmund, Osaka, Seoul, Stuttgart, Tokyo', `${name}: 2nd year: globe shows only those cities (${await cities(p)})`);
    v = await pick(p, 'Second Read Missing');
    ok(v.tag === '2nd-year card' && v.market === 'Gold /50 sold median, all sets: $55 (5 sales, 90 days to Dec 22, 2026)' && v.chip === '', `${name}: panel shows "2nd-year card"; a price with no read shows no chip`);
    await p.locator('[data-leagues] button', { hasText: 'Synthetic League Far Away' }).first().click();
    await p.waitForFunction(() => document.querySelector('aside[aria-label="Player"] h2')?.textContent.trim() === 'Synthetic Tokyo Second', null, { timeout: 3000 });
    await p.waitForTimeout(150);
    ok((await p.locator('[data-globe]').getAttribute('data-center')) === '35.68,139.65', `${name}: 2nd year: the league name flies to its top 2nd-year player (Tokyo)`);
    await shot(p, `sc2-second-${name}`);

    // 3rd year, by keyboard.
    await p.locator(`${FILTER} button`, { hasText: /^3rd year$/ }).focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(80);
    ok((await p.locator(`${FILTER} button[aria-pressed="true"]`).innerText()) === '3rd year', `${name}: the filter works from the keyboard`);
    L = await listing(p);
    ok(rows(L.North[0]) === '1/Third In Line/Priced in ; 2/Third Bad Market/' && L['Far Away'][0].rows.map((x) => x[1]).join(',') === 'Sydney Third,Sao Paulo Third,Busan Third No Date' && L['Rookies Only'] === 'none yet', `${name}: 3rd year: that class per league`);
    ok((await cities(p)) === 'Berlin, Busan, Frankfurt, Sao Paulo, Sydney', `${name}: 3rd year: globe shows only those cities (${await cities(p)})`);
    v = await pick(p, 'Third Bad Market');
    ok(v.tag === '3rd-year card' && v.market === 'No gold /50 sales found' && v.chip === '', `${name}: an out-of-range gold50 is not shown: "No gold /50 sales found"`);
    ok(!/999|888/.test(await p.locator('body').innerText()), `${name}: other price fields inside market never reach the page`);
    v = await pick(p, 'Sydney Third');
    ok(/\$2,400 \(3 sales/.test(v.market) && v.chip === 'Expensive for his output' && (await p.locator('[data-globe]').getAttribute('data-center')) === '-33.87,151.21', `${name}: 3rd year: pick flies across the globe to Sydney`);
    v = await pick(p, 'Third In Line');
    ok(v.tag === '3rd-year card' && v.market === 'Gold /50 sold median, all sets: $96 (12 sales, 90 days to Dec 22, 2026)' && v.chip === 'Priced in', `${name}: 3rd-year panel with "Priced in"`);
    ok(await noOverflow(p), `${name}: 3rd year: no horizontal page scroll`);
    await shot(p, `sc2-third-in-line-${name}`);

    // Back to All keeps the open player (he is listed there); price text lives only in the market line.
    await setFilter(p, 'All');
    ok(norm(await p.locator('aside[aria-label="Player"] h2').innerText()) === 'Synthetic Third In Line', `${name}: back to All keeps the open player`);
    ok(!PRICE.test(await textOutsideMarket(p, 'body')), `${name}: no price text outside the market line and chips`);
    ok(/\$96/.test(await p.locator('[data-market]').innerText()) && (await p.locator('main').evaluate((m) => (m.textContent.match(/\$/g) || []).length)) === 1, `${name}: exactly one price on the page, in the market line`);
    ok(errs.length === 0, `${name}: no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
  await b.close();
})();
