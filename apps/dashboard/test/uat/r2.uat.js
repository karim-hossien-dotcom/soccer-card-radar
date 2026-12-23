// R2 UAT: "Matchday programme" shell, Vault as a squad sheet, card detail, share card. 1280 and 390 px. SYNTHETIC data only.
// Needs (from apps/dashboard; fixtures are committed, test/uat/make-r2-fixture.js rebuilds them; W = a scratch path):
//   node test/uat/make-w1-fixture.js $W
//   F=$PWD/test/uat/fixtures; COLLECTION_FIXTURE=$F/r2-collection.json MATCHDAY_FIXTURE=$F/r2-matchday.json \
//   SCOUT_FIXTURE=$F/sc2-classes.json WATCH_FIXTURE=$W DEALS_FIXTURE=$F/r2-empty-deals.json \
//   SNIPE_FIXTURE=$F/r2-empty-snipe.json AUTH_PASSWORD= next dev --port 3100
// then: node test/uat/r2.uat.js
// The other tabs are shot in the new shell with synthetic data: Targets (/snipe) from the W1 fixture, Grading room
// and home from the R2 collection fixture. /dips (retired from the nav) is only checked to still open, on empty fixtures.
// PLAYWRIGHT=/path/to/playwright uses another playwright install (never `playwright install`).
// The fixture has no ledger rows, so no cost or sale price is on any screenshot.
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/R2';
const BASE = process.env.BASE || 'http://localhost:3100';
const TABS = [['/snipe', 'targets', 'Targets · Futball Kollection', /targets/i], ['/grading', 'grading-room', 'Grading room · Futball Kollection', /^grading room$/i], ['/dips', null, 'Form · Futball Kollection', /^form$/i], ['/', 'home', 'Futball Kollection', null]];
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const ID = (n) => `00000000-0000-4000-8000-0000000051${String(n).padStart(2, '0')}`;
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const rowOf = (p, player) => p.locator('section[aria-label="Cards"] > [data-tile]', { hasText: player });
const dlg = (p) => p.locator('[role=dialog]');
const PRICE = /[$€£]\s?\d|\bprice|\bvalue\b|\bbid\b|\bcost\b|\bprofit\b|\bcomp\b/i;
const NAV = ['Home', 'Squad', 'Targets', 'Scout', 'Grading room', 'Log out']; // Form (/dips) retired from the nav, Dec 22 2026
const HREFS = ['/', '/collection', '/snipe', '/scout', '/grading'];

// Text contrast: every visible text node against the nearest solid background (alpha composited). Skips decoration
// (aria-hidden), the outlined wordmark (its fill is the paper by design; the ink stroke carries it), disabled
// controls and text over a photo. Returns the pairs under 4.5:1.
const contrastFails = (p, rootSel = 'body') => p.evaluate((sel) => {
  const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] === undefined ? 1 : v[3] }; };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const lum = ({ r, g, b }) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== 'none') return null;
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (const l of layers.reverse()) base = over(l, base);
    return base;
  };
  const out = [];
  const root = document.querySelector(sel);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || seen.has(el) || !n.textContent.trim()) continue;
    seen.add(el);
    if (el.closest('[aria-hidden="true"], script, style, noscript, svg, option, :disabled, [data-nextjs-toast], nextjs-portal')) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.visibility === 'hidden' || cs.display === 'none' || r.width === 0 || r.height === 0) continue;
    if (parseFloat(cs.webkitTextStrokeWidth) > 0) continue;
    let hidden = false;
    for (let e = el; e; e = e.parentElement) if (parseFloat(getComputedStyle(e).opacity) < 1) { hidden = true; break; }
    if (hidden) continue;
    const bg = bgOf(el), fg0 = parse(cs.color);
    if (!bg || !fg0) continue;
    const fg = over(fg0, bg);
    const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < 4.5) out.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 40)}" ${cs.color} on rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`);
  }
  return out;
}, rootSel);

// Tap targets: every visible control inside `sel` is at least 44 px in both directions (or sits in a label that is).
const smallTargets = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(`${s} a, ${s} button, ${s} select, ${s} input, ${s} summary`)].flatMap((el) => {
  if (el.closest('nextjs-portal')) return [];
  const box = (el.type === 'checkbox' ? el.closest('label') : el).getBoundingClientRect();
  if (box.width === 0 || box.height === 0 || getComputedStyle(el).visibility === 'hidden') return [];
  return box.width >= 43.5 && box.height >= 43.5 ? [] : [`${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || el.placeholder || '').trim().slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`];
}), sel);

const fontOf = (loc) => loc.evaluate((e) => getComputedStyle(e).fontFamily);
const focusRing = (p) => p.evaluate(() => { const e = document.activeElement, cs = getComputedStyle(e); return { tag: e.tagName, style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) }; });
// The drawer scrolls inside itself: grow the viewport to its full height for one screenshot, then put it back.
async function shotDrawer(p, viewport, file) {
  const h = await dlg(p).evaluate((d) => { d.scrollTop = 0; return d.scrollHeight; });
  await p.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, h) });
  await p.waitForTimeout(150);
  await p.screenshot({ path: file });
  await p.setViewportSize(viewport);
}
const fullShot = async (p, file) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: file, fullPage: true }); };

async function shell(p, name, path) {
  const labels = (await p.locator('nav[aria-label="Sections"] a, nav[aria-label="Sections"] button').allInnerTexts()).map(norm);
  ok(JSON.stringify(labels.map((l) => l.toLowerCase())) === JSON.stringify(NAV.map((l) => l.toLowerCase())), `${name} ${path}: nav is ${NAV.join(', ')} (${labels.join(', ')})`);
  const hrefs = await p.locator('nav[aria-label="Sections"] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  ok(JSON.stringify(hrefs) === JSON.stringify(HREFS), `${name} ${path}: routes unchanged (${hrefs.join(' ')})`);
  ok(/^futball kollection$/i.test(norm(await p.locator('[data-masthead] a').first().innerText())), `${name} ${path}: wordmark FUTBALL KOLLECTION`);
  ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(243, 230, 196)', `${name} ${path}: paper ground #F3E6C4`);
  ok(/Barlow/.test(await fontOf(p.locator('body'))) && /Barlow Condensed/.test(await fontOf(p.locator('nav[aria-label="Sections"] a').first())), `${name} ${path}: Barlow body, Barlow Condensed labels`);
  ok(await p.evaluate(() => [...document.querySelectorAll('link[rel=stylesheet], link[rel=preload]')].every((l) => new URL(l.href).origin === location.origin)), `${name} ${path}: no external stylesheet or font link`);
  ok(await noOverflow(p), `${name} ${path}: no horizontal overflow`);
  ok(await p.locator('nav[aria-label="Sections"] a, nav[aria-label="Sections"] button').evaluateAll((els) => { const b = els.map((e) => e.getBoundingClientRect()); return els.every((e) => e.scrollWidth <= e.clientWidth + 1) && b.every((x, i) => b.every((y, j) => i === j || x.right <= y.left + 0.5 || y.right <= x.left + 0.5 || x.bottom <= y.top + 0.5 || y.bottom <= x.top + 0.5) && x.left >= 0 && x.right <= window.innerWidth + 0.5); }), `${name} ${path}: nav labels are whole, in view and do not overlap`);
  const small = await smallTargets(p, '[data-masthead]');
  ok(small.length === 0, `${name} ${path}: masthead targets >= 44px ${small.join('; ')}`);
  const fails = await contrastFails(p);
  ok(fails.length === 0, `${name} ${path}: text contrast >= 4.5:1 ${fails.slice(0, 6).join(' | ')}${fails.length > 6 ? ` (+${fails.length - 6})` : ''}`);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  for (const [name, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    const ext = []; p.on('request', (r) => { if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) ext.push(r.url()); });

    // ---- Vault list (squad sheet)
    let r = await p.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
    ok(r.status() === 200, `${name}: /collection 200`);
    const cards = p.locator('section[aria-label="Cards"]');
    ok(/SYNTHETIC/.test(await cards.innerText()), `${name}: synthetic fixture loaded`);
    await p.waitForTimeout(500);
    await shell(p, name, '/collection');
    ok(/Anton/.test(await fontOf(p.locator('h1'))) && norm(await p.locator('h1').innerText()).toLowerCase() === 'the squad', `${name}: h1 "The squad" in Anton`);
    ok(/Values from 90-day sales of the exact card; otherwise an older sale adjusted by the player's index, or an estimate from the raw price\./.test(norm(await p.locator('[aria-label="Collection totals"]').innerText())) && /^5 cards\./.test(norm(await p.locator('[aria-label="Collection totals"] p').nth(1).innerText())), `${name}: intro line follows the Dec 9 rules, count kept`);
    ok(await cards.locator('[data-tile]').count() === 5, `${name}: 5 owned cards listed (sold card not in the default view)`);
    const kpi = p.locator('[aria-label="Collection totals"] [class*="heroKpis"] > div');
    ok(norm(await kpi.nth(0).locator('b').innerText()) === '$2,490', `${name}: total value $2,490 (1200 + 800 + 40 + 150 + 300)`);
    ok(norm(await kpi.nth(1).locator('b').innerText()) === '$0', `${name}: fixture has no cost rows (Cost $0)`);
    // row content
    const nine = rowOf(p, 'Synthetic Nine');
    ok(norm(await nine.locator('[data-kit]').innerText()) === '9', `${name}: Nine shows shirt number 9`);
    ok(await nine.locator('[data-kit]').evaluate((e) => getComputedStyle(e).color === 'rgb(201, 162, 39)' && parseFloat(getComputedStyle(e).webkitTextStrokeWidth) > 0 && e.getAttribute('aria-hidden') === 'true'), `${name}: number is gold, outlined, aria-hidden`);
    ok(norm(await nine.locator('[data-serial]').innerText()) === '19/49', `${name}: Nine serial chip 19/49`);
    ok(norm(await nine.locator('[data-status]').innerText()).toUpperCase() === 'PSA 10 · AUTO 10', `${name}: Nine grade chip (card grade and Card.autoGrade)`);
    ok(/\$1,200/.test(await nine.innerText()), `${name}: Nine value $1,200`);
    ok(/Anton/.test(await fontOf(nine.locator('button > span >> nth=2').locator('span').first())), `${name}: player name in Anton`);
    ok(norm(await rowOf(p, 'Synthetic Seven').locator('[data-serial]').innerText()) === '/50', `${name}: Seven print-run chip /50 (from Card.printRun)`);
    const keeper = rowOf(p, 'Synthetic Keeper');
    ok(await keeper.locator('[data-kit]').count() === 0 && await keeper.locator('[data-serial]').count() === 0, `${name}: Keeper has no number and no serial chip (none in the data)`);
    ok(!/\b\d{1,2}\b/.test(await keeper.locator('button > span').first().innerText()), `${name}: Keeper number cell is empty`);
    ok(norm(await rowOf(p, 'Synthetic Longname').locator('[data-serial]').innerText()) === '3/5', `${name}: long card line still yields its serial 3/5`);
    ok(/stale/i.test(await rowOf(p, 'Synthetic Longname').innerText()), `${name}: stale tag kept`);
    const small = await smallTargets(p, 'main');
    ok(small.length === 0, `${name}: Vault targets >= 44px ${small.join('; ')}`);
    await fullShot(p, `${SHOTS}/vault-list-${name}.png`);

    // ---- existing controls still work
    const seg = (group, label) => p.locator(`[role=group][aria-label="${group}"] button`, { hasText: new RegExp(`^${label}`) });
    await seg('Show', 'Raw').click();
    ok(await cards.locator('[data-tile]').count() === 1 && /Keeper/i.test(await cards.innerText()), `${name}: Show Raw -> Keeper only`);
    await seg('Show', 'Graded').click();
    ok(await cards.locator('[data-tile]').count() === 3, `${name}: Show Graded -> 3`);
    await seg('Show', 'At PSA').click();
    ok(await cards.locator('[data-tile]').count() === 1 && /Eleven/i.test(await cards.innerText()), `${name}: Show At PSA -> Eleven`);
    await seg('Show', 'Stale').click();
    ok(await cards.locator('[data-tile]').count() === 1 && /Longname/i.test(await cards.innerText()), `${name}: Show Stale -> Longname`);
    await seg('Show', 'Sold').click();
    ok(await cards.locator('[data-tile]').count() === 1 && /Synthetic Sold/i.test(await cards.innerText()), `${name}: Show Sold -> the sold card, only there`);
    ok(/Sold for/i.test(await p.locator('[aria-label="Collection totals"]').innerText()), `${name}: Sold view keeps its totals`);
    await seg('Show', 'All').click();
    await p.selectOption('select[aria-label="Sort"]', 'name');
    const names = await cards.locator('[data-tile] button').evaluateAll((bs) => bs.map((x) => x.getAttribute('aria-label').split(',')[0]));
    ok(JSON.stringify(names) === JSON.stringify([...names].sort((a, c) => a.localeCompare(c))), `${name}: Sort Player A-Z (${names.map((n) => n.replace('Synthetic ', '')).join(', ')})`);
    await p.selectOption('select[aria-label="Sort"]', 'value');
    ok(/Nine/i.test(await cards.locator('[data-tile]').first().innerText()), `${name}: Sort Value -> Nine first`);
    await p.selectOption('select[aria-label="Player"]', 'Synthetic Seven');
    ok(await cards.locator('[data-tile]').count() === 1, `${name}: Player filter`);
    await p.selectOption('select[aria-label="Player"]', '');
    await p.fill('input[aria-label="Search"]', '00005102');
    ok(await cards.locator('[data-tile]').count() === 1 && /Seven/i.test(await cards.innerText()), `${name}: Search by cert`);
    await p.fill('input[aria-label="Search"]', 'zzzz');
    ok(/No cards match/.test(await cards.innerText()), `${name}: empty state`);
    await p.fill('input[aria-label="Search"]', '');
    await seg('Price as', 'PSA 9').click();
    ok(/no PSA 9/i.test(await cards.innerText()) || /—/.test(await cards.innerText()), `${name}: Price as PSA 9 marks cards with no PSA 9 value`);
    await seg('Price as', 'Now').click();
    await nine.locator('input[type=checkbox]').check();
    await rowOf(p, 'Synthetic Seven').locator('input[type=checkbox]').check();
    await p.waitForTimeout(400);
    ok(norm(await kpi.nth(0).locator('b').innerText()) === '$2,000' && /2 selected/i.test(await kpi.nth(0).innerText()), `${name}: ticking two rows totals them ($2,000)`);
    await kpi.nth(0).locator('button', { hasText: 'clear' }).click();
    await p.waitForTimeout(400);
    ok(norm(await kpi.nth(0).locator('b').innerText()) === '$2,490', `${name}: clear restores the total`);
    ok(await p.locator('[aria-label="Value tracker"]').count() === 1 && await p.locator('[aria-label="Comps"] button').count() === 1, `${name}: tracker and Update comps kept`);
    await p.locator('[aria-label="Comps"] button').click();
    ok(await dlg(p).count() === 1 && await noOverflow(p), `${name}: Update comps panel opens`);
    await p.keyboard.press('Escape');
    if (await dlg(p).count()) await dlg(p).locator('button[aria-label=Close]').click();

    // ---- focus rings
    await p.locator('nav[aria-label="Sections"] a').first().focus();
    await p.keyboard.press('Tab'); let f = await focusRing(p);
    ok(f.style !== 'none' && f.width >= 2, `${name}: nav tab shows a focus ring (${f.tag} ${f.style} ${f.width}px)`);
    await nine.locator('input[type=checkbox]').focus(); await p.keyboard.press('Tab'); f = await focusRing(p);
    ok(f.tag === 'BUTTON' && f.style !== 'none' && f.width >= 2, `${name}: row button shows a focus ring (${f.style} ${f.width}px)`);

    await p.locator('[data-masthead] button', { hasText: /scan ebay/i }).focus();
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
    ok(await p.evaluate(() => { const e = document.activeElement, cs = getComputedStyle(e); return /scan ebay/i.test(e.textContent) && cs.outlineStyle === 'solid' && parseFloat(cs.outlineWidth) >= 3 && cs.outlineColor === 'rgb(243, 230, 196)' && cs.backgroundColor === 'rgb(22, 19, 15)'; }), `${name}: Scan eBay focus ring is paper on the ink button (far above 3:1); focused, never pressed`);
    ok(await p.title() === 'Squad · Futball Kollection', `${name}: document title "${await p.title()}"`);

    // ---- card detail: every block
    await nine.locator('button').click();
    await dlg(p).waitFor();
    await p.waitForFunction(() => !/loading sales…/.test(document.querySelector('[role=dialog]')?.textContent ?? ''), null, { timeout: 10000 });
    const d = dlg(p);
    ok(await d.evaluate((e) => parseFloat(getComputedStyle(e).animationDuration) <= 0.001 || getComputedStyle(e).animationName === 'none'), `${name}: reduced motion: drawer animation off`);
    ok(/Anton/.test(await fontOf(d.locator('h2'))) && norm(await d.locator('h2').innerText()).toLowerCase() === 'synthetic nine', `${name}: detail name in Anton`);
    ok(await d.locator('[class*="dimg"]').evaluate((e) => getComputedStyle(e).backgroundColor === 'rgb(22, 19, 15)' && /rgb\(201, 162, 39\) 10px 10px 0px 0px/.test(getComputedStyle(e).boxShadow)), `${name}: photo on ink with a 10px gold hard shadow`);
    const strip = (await d.locator('[data-strip] > div').allInnerTexts()).map(norm).map((t) => t.toUpperCase());
    ok(JSON.stringify(strip) === JSON.stringify(['SERIAL 19/49', 'CARD GRADE PSA 10', 'AUTOGRAPH 10', 'CERT 00005101']), `${name}: strip = ${strip.join(' | ')}`);
    ok(norm(await d.locator('[data-kit]').innerText()) === '9' && await d.locator('[data-kit]').getAttribute('aria-hidden') === 'true', `${name}: big number 9 behind the name (aria-hidden)`);
    ok(norm(await d.locator('[data-club]').innerText()).toLowerCase() === 'now: synthetic town · no. 9', `${name}: chip says the club and number in words, as today's ("Now: Synthetic Town · No. 9")`);
    ok(await d.locator('[data-kit]').evaluate((e) => { const cs = getComputedStyle(e); return cs.color === 'rgb(201, 162, 39)' && parseFloat(cs.webkitTextStrokeWidth) >= 1.5 && parseFloat(cs.opacity) === 1; }), `${name}: drawer number is solid gold with an ink outline`);
    ok(await d.evaluate((e) => { const n = e.querySelector('[data-kit]').getBoundingClientRect(); return [...e.querySelectorAll('h2, [data-club], [class*="full"]')].every((t) => { const r = document.createRange(); r.selectNodeContents(t); return [...r.getClientRects()].every((b) => b.right <= n.left + 1 || b.top >= n.bottom || b.bottom <= n.top); }); }), `${name}: no text sits on the big number`);
    const val = norm(await d.locator('[data-value]').innerText());
    ok(/\$1,200\.00/.test(val) && /median · PSA 10 comp, Dec 20, 2026/.test(val), `${name}: value with source and date (${val})`);
    const rare = norm(await d.locator('[data-block=rare]').innerText());
    ok(/PSA has graded 11\. 8 are PSA 10 and 3 are PSA 9\./.test(rare), `${name}: How rare sentence from the newest pop row`);
    ok(/73% gem\. Pop report, Dec 20, 2026\. Source: SYNTHETIC pop source, card grade\./.test(rare), `${name}: pop caption with the stored source (autograph card)`);
    ok(!/must not show|dual|both/i.test(rare), `${name}: older pop row not used; nothing about dual grades`);
    const segs = await d.locator('[data-block=rare] [role=img] > div').evaluateAll((els) => els.map((e) => [e.dataset.seg, Math.round(e.getBoundingClientRect().width)]));
    ok(segs.length === 2 && segs[0][0] === 'gem10' && Math.abs(segs[0][1] / segs[1][1] - 8 / 3) < 0.35, `${name}: bar 8 : 3 (${JSON.stringify(segs)})`);
    const md = norm(await d.locator('[data-block=matchday]').innerText());
    ok(/Last out · Dec 20 · Test League/i.test(md) && /v Example Rovers/.test(md) && /79'/.test(md) && /1 G, 0 A/.test(md), `${name}: Matchday last line`);
    ok(/Next · Sun Dec 27 · Test League/i.test(md) && /Synthetic Town v Sample United/.test(md) && /11:30 AM/.test(md), `${name}: Matchday next line`);
    ok(/Status Fit/i.test(md) && /Fixtures from example\.com, read Dec 21, 2026\./.test(md), `${name}: Matchday status and source caption`);
    const board = d.locator('[data-block=board]');
    ok(/Listed on eBay/.test(await board.innerText()) && await board.locator('a').getAttribute('href') === 'https://www.example.com/itm/synthetic-5101', `${name}: On the board: Listed on eBay + ref`);
    ok(!/instagram|reel|story/i.test(await board.innerText()), `${name}: no Instagram line (not in the DB)`);
    const tbl = norm(await d.locator('table').first().innerText());
    ok(/Cost basis —/.test(tbl) && /Gain or loss now —/.test(tbl) && /Status Graded/.test(tbl), `${name}: cost and gain rows kept (no cost in the fixture)`);
    ok(/Price records/i.test(await d.innerText()), `${name}: Price records kept`);
    ok(await d.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${name}: drawer does not scroll sideways`);
    const dsmall = await smallTargets(p, '[role=dialog]');
    ok(dsmall.length === 0, `${name}: detail targets >= 44px ${dsmall.join('; ')}`);
    const dfail = await contrastFails(p, '[role=dialog]');
    ok(dfail.length === 0, `${name}: detail contrast ${dfail.join(' | ')}`);
    await d.locator('button', { hasText: 'See the sales' }).click();
    ok(await d.evaluate((e) => e.scrollTop > 0), `${name}: "See the sales" scrolls to Price records`);
    await shotDrawer(p, viewport, `${SHOTS}/card-detail-${name}.png`);
    await d.locator('button[aria-label=Close]').click();

    // Seven: pop without a PSA 9 count, next match only, Veriswap
    await rowOf(p, 'Synthetic Seven').locator('button').click(); await dlg(p).waitFor();
    const seven = norm(await dlg(p).innerText());
    ok(/PSA has graded 40\. 12 are PSA 10\./.test(seven) && !/PSA 9\./.test(await dlg(p).locator('[data-block=rare] p').first().innerText()), `${name}: Seven pop sentence leaves out the missing PSA 9 count`);
    ok(/30% gem\. Pop report, Dec 20, 2026\.(?! Source)/.test(seven), `${name}: non-autograph card: no source label`);
    ok(await dlg(p).locator('[data-match=last]').count() === 0 && /Synthetic Town v Sample United/.test(seven), `${name}: Seven: next line only, away fixture`);
    ok(/Out on a Veriswap offer · SYNTHETIC offer 12/.test(seven) && await dlg(p).locator('[data-block=board] a').count() === 0, `${name}: Out on a Veriswap offer (plain ref)`);
    ok((await dlg(p).locator('[data-strip] > div').allInnerTexts()).length === 3, `${name}: Seven strip has no autograph cell`);
    await dlg(p).locator('button[aria-label=Close]').click();

    // Eleven: status only; Longname: PSA 10 count only, no bar
    await rowOf(p, 'Synthetic Eleven').locator('button').click(); await dlg(p).waitFor();
    ok(await dlg(p).locator('[data-block=matchday] [data-match]').count() === 0 && /Status Muscle injury, back early January \(synthetic\)/i.test(norm(await dlg(p).locator('[data-block=matchday]').innerText())), `${name}: Eleven: status line only`);
    ok(await dlg(p).locator('[data-block=rare]').count() === 0 && norm(await dlg(p).locator('[data-club]').innerText()).toLowerCase() === 'now: no. 11', `${name}: Eleven: no pop block; chip "Now: No. 11" (no club in the file)`);
    ok(/Source: example\.com, read Dec 21, 2026\./.test(norm(await dlg(p).locator('[data-block=matchday]').innerText())) && !/Fixtures/i.test(await dlg(p).locator('[data-block=matchday]').innerText()), `${name}: Eleven: status-only entry says "Source:", not "Fixtures from"`);
    await dlg(p).locator('button[aria-label=Close]').click();
    await rowOf(p, 'Synthetic Longname').locator('button').click(); await dlg(p).waitFor();
    ok(/^How rare 2 are PSA 10\. Pop report, Dec 18, 2026\.$/i.test(norm(await dlg(p).locator('[data-block=rare]').innerText())) && await dlg(p).locator('[data-block=rare] [role=img]').count() === 0, `${name}: Longname: grade-level count only, no bar`);
    ok(await dlg(p).evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${name}: long names wrap inside the drawer`);
    ok(/Last out · Apr 14, 2026 · Test Cup/i.test(norm(await dlg(p).locator('[data-match=last]').innerText())) && await dlg(p).locator('[data-club]').count() === 0, `${name}: Longname: a last match over 60 days old shows its year; no chip without club or number`);
    await dlg(p).locator('button[aria-label=Close]').click();

    // Keeper: nothing extra
    await keeper.locator('button').click(); await dlg(p).waitFor();
    ok(await dlg(p).locator('[data-block]').count() === 0 && await dlg(p).locator('[data-kit]').count() === 0 && await dlg(p).locator('[data-club]').count() === 0, `${name}: Keeper: no How rare, Matchday, On the board, number or club`);
    ok(!/How rare|Matchday|On the board/i.test(await dlg(p).innerText()), `${name}: Keeper: no placeholder text for the missing blocks`);
    const kv = norm(await dlg(p).locator('[data-value]').innerText());
    ok(/\$40\.00 · \$30–\$55 · thin_blend · 2\/5/.test(kv) && /raw comp, Dec 20, 2026/.test(kv), `${name}: estimate value keeps its range, method and confidence (${kv})`);
    ok((await dlg(p).locator('[data-strip] > div').allInnerTexts()).map(norm).join('|').toUpperCase() === 'CARD GRADE RAW', `${name}: Keeper strip: card grade only`);
    await shotDrawer(p, viewport, `${SHOTS}/card-detail-no-data-${name}.png`);
    await dlg(p).locator('button[aria-label=Close]').click();

    // Sold card
    await seg('Show', 'Sold').click();
    await rowOf(p, 'Synthetic Sold').locator('button').click(); await dlg(p).waitFor();
    ok(/^On the board Sold$/i.test(norm(await dlg(p).locator('[data-block=board]').innerText())), `${name}: sold card: On the board says Sold`);
    ok(await dlg(p).locator('a', { hasText: 'Share this card' }).count() === 0, `${name}: sold card has no share button`);
    await dlg(p).locator('button[aria-label=Close]').click();
    await seg('Show', 'All').click();

    // ---- share card
    await nine.locator('button').click(); await dlg(p).waitFor();
    await Promise.all([p.waitForURL(`**/collection/${ID(1)}/share`), dlg(p).locator('a', { hasText: 'Share this card' }).click()]);
    await p.waitForLoadState('networkidle');
    const sc = p.locator('[data-share-card]');
    const box = await sc.boundingBox();
    ok(name === '1280' ? Math.round(box.width) === 390 && Math.round(box.height) === 844 : box.x === 0 && box.y === 0 && Math.round(box.width) === 390 && Math.round(box.height) === 844, `${name}: share card is 390 x 844${name === '390' ? ' and fills the screen' : ''} (${Math.round(box.width)}x${Math.round(box.height)})`);
    const st = norm(await sc.innerText());
    ok(!PRICE.test(st), `${name}: share card has no price, value or cost (${st.slice(0, 60)}…)`);
    ok(!PRICE.test(norm(await p.locator('main').innerText())) && !/1,200|1200/.test(await p.content()), `${name}: nothing price-like anywhere on the share page or in its HTML`);
    ok(/FUTBALL KOLLECTION/i.test(st) && /FROM THE SQUAD/i.test(st) && /SYNTHETIC NINE/i.test(st) && /DM @futball_kollection to buy or trade/i.test(st), `${name}: share card wordmark, flag, name, call to action`);
    ok(JSON.stringify((await sc.locator('[data-strip] > div').allInnerTexts()).map(norm).map((t) => t.toUpperCase())) === JSON.stringify(['SERIAL 19/49', 'CARD PSA 10', 'AUTO 10']), `${name}: share strip serial, card, auto`);
    ok(norm(await sc.locator('[data-kit]').innerText()) === '9' && /Shirt number now: 9/.test(await sc.evaluate((e) => e.textContent)), `${name}: share card big number 9, with a text equivalent`);
    ok(/^dm @futball_kollection to buy or trade$/i.test(norm(await sc.locator('[data-cta]').innerText())), `${name}: unprotected card keeps the DM line`);
    ok(/8 × PSA 10/.test(st) && /11 graded by PSA\. Pop report, Dec 20, 2026\. Source: SYNTHETIC pop source, card grade\./.test(st), `${name}: share pop bar and caption`);
    ok(!/00005101/.test(st), `${name}: no cert on the share card`);
    ok(await sc.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1) && await sc.evaluate((e) => [...e.children].every((c) => c.getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom + 0.5)), `${name}: everything fits inside the card`);
    ok(await noOverflow(p), `${name}: share page no horizontal overflow`);
    const sfail = await contrastFails(p, '[data-share-card]');
    ok(sfail.length === 0, `${name}: share contrast ${sfail.join(' | ')}`);
    const ssmall = await smallTargets(p, name === '390' ? '[data-share-card]' : 'main');
    ok(ssmall.length === 0, `${name}: share targets >= 44px ${ssmall.join('; ')}`);
    ok(await p.locator('button', { hasText: /save image/i }).count() === 0, `${name}: no "Save image" button (needs a dependency: left out)`);
    await p.screenshot({ path: `${SHOTS}/share-card-${name}.png`, fullPage: name === '1280' });
    await sc.screenshot({ path: `${SHOTS}/share-card-only-${name}.png` });
    await Promise.all([p.waitForURL(`**/collection?card=${ID(1)}`), sc.locator('a').first().click()]);
    await dlg(p).waitFor();
    ok(/synthetic nine/i.test(await dlg(p).locator('h2').innerText()), `${name}: wordmark leads back to the card`);

    // share card with nothing extra, sold card, unknown id
    await p.goto(`${BASE}/collection/${ID(3)}/share`, { waitUntil: 'networkidle' });
    ok(await sc.locator('[data-kit]').count() === 0 && await sc.locator('[data-block=rare]').count() === 0 && JSON.stringify((await sc.locator('[data-strip] > div').allInnerTexts()).map(norm).map((t) => t.toUpperCase())) === JSON.stringify(['CARD RAW']), `${name}: Keeper share card: no number, no pop, grade only`);
    ok(!PRICE.test(norm(await sc.innerText())), `${name}: Keeper share card has no price`);
    await sc.screenshot({ path: `${SHOTS}/share-card-no-data-${name}.png` });
    await p.goto(`${BASE}/collection/${ID(2)}/share`, { waitUntil: 'networkidle' });
    ok(/^personal collection · not for sale$/i.test(norm(await sc.locator('[data-cta]').innerText())) && !/DM |buy|trade/i.test(await sc.innerText()), `${name}: protected card: "Personal collection · not for sale", no buy or trade line`);
    await sc.screenshot({ path: `${SHOTS}/share-card-protected-${name}.png` });
    ok(/One of 12 PSA 10s/.test(await sc.innerText()) && /40 graded by PSA\. Pop report, Dec 20, 2026\.$/.test(norm(await sc.locator('[data-block=rare]').innerText())), `${name}: Seven share card: "One of 12 PSA 10s"`);
    for (const [what, path] of [['sold card', `/collection/${ID(5)}/share`], ['unknown id', `/collection/${ID(99)}/share`], ['bad id', '/collection/nope/share']]) {
      r = await p.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
      ok(r.status() === 404, `${name}: share ${what} -> 404`);
    }

    // ---- another tab on the shell: Scout
    r = await p.goto(`${BASE}/scout`, { waitUntil: 'domcontentloaded' });
    ok(r.status() === 200, `${name}: /scout 200`);
    await p.waitForTimeout(600);
    await shell(p, name, '/scout');
    ok(/Anton/.test(await fontOf(p.locator('h1'))) && await p.title() === 'Scout · Futball Kollection', `${name}: Scout heading in Anton, title "${await p.title()}"`);
    await fullShot(p, `${SHOTS}/scout-${name}.png`);
    for (const [path, file, title, h1] of TABS) {
      r = await p.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
      ok(r.status() === 200, `${name}: ${path} 200`);
      if (r.status() !== 200) continue;
      await p.waitForTimeout(400);
      await shell(p, name, path);
      ok(await p.title() === title && (!h1 || h1.test(norm(await p.locator('h1').first().innerText()))), `${name}: ${path} title "${await p.title()}", heading "${norm(await p.locator('h1').first().innerText())}"`);
      ok(!/Couldn.t load|Supabase env/i.test(await p.locator('main').innerText()), `${name}: ${path} rendered its content (no load error)`);
      if (file) await fullShot(p, `${SHOTS}/${file}-${name}.png`);
      else ok(await p.locator('nav[aria-label="Sections"] [aria-current=page]').count() === 0, `${name}: ${path} still opens (retired from the nav, no tab marked current, no screenshot)`);
    }
    await p.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    ok(await p.locator('a[href="/dips"], a[href^="/dips?"]').count() === 0, `${name}: no link to /dips in the masthead or on the home page`);
    ok(ext.length === 0, `${name}: no request to Google Fonts at runtime (${ext.length})`);
    ok(errs.length === 0, `${name}: no page errors ${errs.join('; ')}`);
    await ctx.close();
  }
  await b.close();
  console.log(process.exitCode ? 'R2 UAT: FAIL' : 'R2 UAT: PASS');
})();
