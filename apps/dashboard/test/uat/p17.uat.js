// P17 UAT: the 17-point design polish (docs/backlog/P17-design-polish.md). Measures what a browser shows; styles only.
// SYNTHETIC fixtures (make-r5-fixture.js, make-w1-fixture.js, make-deals-fixture.js) and the shipped scout.json: no real
// card, cost or bid. From apps/dashboard, W = a scratch folder outside the repo:
//   node test/uat/make-r5-fixture.js $W && node test/uat/make-w1-fixture.js $W/w1.json && node test/uat/make-deals-fixture.js $W/deals.json
//   COLLECTION_FIXTURE=$W/r5-collection.json MATCHDAY_FIXTURE=$W/r5-matchday.json WATCH_FIXTURE=$W/w1.json \
//     DEALS_FIXTURE=$W/deals.json SNIPE_FIXTURE=$W/r2-empty-snipe.json AUTH_PASSWORD= next dev --port 3100
//   SHOTS=$W/shots PLAYWRIGHT=/path/to/playwright node test/uat/p17.uat.js
// SHOTS must be outside the repo: P17 screenshots are not committed. Never `playwright install`.
// Pages are waited on by selector, never by network idle (the Scout map keeps the network busy).
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const SHOTS = process.env.SHOTS;
const BASE = process.env.BASE || 'http://localhost:3100';
const APP = path.join(__dirname, '../../src/app');
let checks = 0;
const ok = (c, m) => { checks++; if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const PAGES = [['home', '/'], ['vault', '/collection'], ['grading', '/grading'], ['targets', '/snipe'], ['scout', '/scout'], ['form', '/dips'], ['login', '/login']];
const WIDTHS = [[360, 800], [390, 844], [768, 1024], [1280, 800]];

// ---- stylesheets (points 4, 10, 13, 15, 16): read from the source, not guessed from a screenshot
function sources() {
  const all = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.css$/.test(f.name)) all.push([path.relative(APP, p), fs.readFileSync(p, 'utf8')]); } };
  walk(APP);
  const hits = (re, skip = () => false) => all.flatMap(([f, s]) => s.split('\n').map((l, i) => [f, i + 1, l]).filter(([ff, , l]) => re.test(l) && !skip(ff, l)).map(([ff, n]) => `${ff}:${n}`));
  // The scanner's camera overlay and the border-confirm lines are drawn on a photo and keep their own colours (ticket).
  const camera = (f) => /scanner\.module\.css$|border-confirm\.module\.css$/.test(f);
  const cold = hits(/#(f6f8fb|e8edf3|eef1f5|e3e8ef|e7ebf1|f1f4f8|b3bdcc|c3ccd9|3b4d6b|5b83ff|8fb0ff|1a2436)\b|rgba?\(15, ?22, ?34|rgba?\(174, ?191, ?215/i);
  ok(cold.length === 0, `4/16: no cold blue-grey fill, line or shadow left in the stylesheets ${cold.join(' ')}`);
  const pastel = hits(/#(e3f4ec|fde8e4|fdf0dc|fdf0df|e3f7ee)\b/i);
  ok(pastel.length === 0, `10: status tints come from the tokens (--gain-soft, --loss-soft, --amber-soft) ${pastel.join(' ')}`);
  const radii = all.flatMap(([f, s]) => camera(f) ? [] : s.split('\n').flatMap((l, i) => [...l.matchAll(/border-radius:\s*([^;}]+)/g)].filter((m) => !/^(0|0px|50%|var\(--radius\)|0 0 var\(--radius\) var\(--radius\))$/.test(m[1].trim())).map(() => `${f}:${i + 1}`)));
  ok(radii.length === 0, `10: every corner outside the camera overlay is the --radius token or a circle ${radii.join(' ')}`);
  const tiny = hits(/font-size: *(\d|10|11)(\.\d+)?px/);
  ok(tiny.length === 0, `13: no font size under 12px in the stylesheets ${tiny.join(' ')}`);
  const vh = all.flatMap(([f, s]) => s.split('\n').map((l, i) => [f, i + 1, l]).filter(([, n, l]) => /\d(vh)\b/.test(l) && !/\d(svh|dvh)\b/.test(l + (s.split('\n')[n] || ''))).map(([f2, n]) => `${f2}:${n}`));
  ok(vh.length === 0, `15: every vh height has an svh/dvh declaration after it ${vh.join(' ')}`);
  const two = hits(/gradient\((?:to [a-z ]+, *|circle[^,]*, *)?(?:rgba?\([^)]*\)|transparent|#[0-9a-f]+)[^,]*, *(?:rgba?\([^)]*\)|transparent|var\([^)]*\))[^,]*\)/i, (f, l) => /--halftone|--m:/.test(l));
  ok(two.length === 0, `6: no two-stop fade left (the halftone dots and crop marks are patterns, not fades) ${two.join(' ')}`);
}

// ---- what the browser shows
const measure = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const name = (e) => `${e.tagName.toLowerCase()} "${(e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
  const small = new Set(), thin = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { if (!n.textContent.trim()) continue; const e = n.parentElement; if (!vis(e) || e.closest('.maplibregl-map')) continue; const cs = getComputedStyle(e); if (parseFloat(cs.fontSize) < 12) small.add(name(e)); if (parseFloat(cs.fontSize) < 14 && +cs.fontWeight < 400) thin.add(name(e)); }
  // A label wraps when the button is a plain label (no block children) and its text sits on more than one line.
  const wrapped = [...document.querySelectorAll('button, a.btn')].filter((e) => vis(e) && e.innerText.trim() && !e.querySelector('b, span, div, p, img, small') ).filter((e) => { const tops = new Set(); for (const n of e.childNodes) { if (n.nodeType !== 3 || !n.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); for (const x of r.getClientRects()) if (x.width > 1) tops.add(Math.round(x.top / 8)); } return tops.size > 1; }).map(name);
  const round = [...document.querySelectorAll('main *')].filter((e) => vis(e) && !e.closest('.maplibregl-map, svg')).filter((e) => { const r = getComputedStyle(e).borderTopLeftRadius; return r !== '0px' && r !== '50%'; }).map(name);
  return { over: document.documentElement.scrollWidth - window.innerWidth, small: [...small], thin: [...thin], wrapped, round: round.slice(0, 6) };
};

async function pages(b) {
  for (const [w, h] of WIDTHS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, ...(w < 700 ? { hasTouch: true, isMobile: true } : {}) });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    for (const [name, url] of PAGES) {
      const res = await p.goto(BASE + url, { waitUntil: 'domcontentloaded' });
      await p.locator(name === 'login' ? 'form' : 'main h1').first().waitFor({ timeout: 60000 });
      await p.waitForTimeout(name === 'scout' ? 3000 : 800);
      const m = await p.evaluate(measure);
      ok(res.status() === 200 && m.over <= 0, `12: ${name} ${w}: no sideways page scroll (${m.over})`);
      ok(m.small.length === 0 && m.thin.length === 0, `13: ${name} ${w}: no text under 12px, none thin ${[...m.small, ...m.thin].join(' | ')}`);
      ok(m.wrapped.length === 0, `5: ${name} ${w}: every button label is on one line ${m.wrapped.join(' | ')}`);
      ok(m.round.length === 0, `10: ${name} ${w}: square corners ${m.round.join(' | ')}`);
      if (SHOTS && (w === 390 || w === 1280) && name !== 'targets') await p.screenshot({ path: `${SHOTS}/${name}-${w}.png`, fullPage: true }); // Targets shows bids: not shot here
    }
    ok(errs.length === 0, `${w}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

async function details(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const go = async (url, sel = 'main h1') => { await p.goto(BASE + url, { waitUntil: 'domcontentloaded' }); await p.locator(sel).first().waitFor({ timeout: 60000 }); await p.waitForTimeout(600); };
  const css = (loc, prop) => loc.evaluate((e, pr) => getComputedStyle(e)[pr], prop);
  const INK = 'rgb(22, 19, 15)';

  // 2. meta tags on the public page: brand words only, and no image (the open list is closed)
  const html = await (await ctx.request.get(`${BASE}/login`)).text();
  const meta = (k) => (html.match(new RegExp(`<meta (?:name|property)="${k}" content="([^"]*)"`)) || [])[1];
  ok(meta('description') && meta('og:title') === 'Futball Kollection' && meta('og:description') === meta('description') && meta('og:site_name') && meta('twitter:card') === 'summary' && meta('twitter:title'), `2: /login has description, Open Graph and Twitter text tags ("${meta('description')}")`);
  const head = html.slice(0, html.indexOf('</head>'));
  ok(!/[$€£]\s?\d/.test(head) && !/\b(cost|value|bid|vault|psa)\b/i.test([meta('description'), meta('og:title'), meta('og:description'), meta('twitter:description')].join(' ')), '2: no price and no Vault word in any tag');
  ok(meta('og:image') === undefined && meta('twitter:image') === undefined, '2: no image tag is printed (no image path is open to a signed-out client: decision left to Karim)');

  // 1 + 10. panels share the system border, so their contents share a left edge
  for (const [url, sel, label] of [['/', 'section[aria-label="Latest runs"] > article', 'Radar panels'], ['/snipe', '[data-tier] [class*="card"]', 'Targets cards'], ['/grading', '[class*="grade-picker_bar"], [class*="grade-picker_tile"], details[class*="grading_sub"], [class*="grading_kpis"]', 'Grading panels'], ['/scout', '[class*="scout_leagues"], [class*="scout_panel"], [class*="scout_seg"]', 'Scout panels'], ['/login', 'form', 'Login card']]) {
    await go(url, url === '/login' ? 'form' : 'main h1');
    const bad = await p.locator(sel).evaluateAll((els, ink) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => getComputedStyle(e)).filter((cs) => cs.borderTopWidth !== '3px' || cs.borderTopColor !== ink || cs.borderTopLeftRadius !== '0px').length, INK);
    ok(await p.locator(sel).count() > 0 && bad === 0, `1/10: ${label}: 3px ink border, square, like the Squad (${await p.locator(sel).count()} checked)`);
  }

  // 9. one filled action per view
  await go('/grading');
  const launch = p.locator('button', { hasText: "Scan a card that isn't in the Vault" }), goBtn = p.locator('[class*="grade-picker_go"]');
  ok(await css(launch, 'backgroundColor') === 'rgba(0, 0, 0, 0)' && await css(launch, 'borderTopWidth') === '3px' && await css(goBtn, 'backgroundColor') === INK, '9: Grading room: Grade is the one filled (ink) action; the scan launcher is an outline button');
  await go('/login', 'form');
  const login = p.locator('form button[type=submit]');
  ok(await css(login, 'backgroundColor') === INK && await css(login, 'borderTopLeftRadius') === '0px' && await css(login, 'whiteSpace') === 'nowrap', '9: login: the button is the ink primary');

  // 11. focus ring: Tab through each page; every stop shows an outline (or, on the Scout globe markers, a thick stroke)
  for (const [name, url] of PAGES) {
    await go(url, name === 'login' ? 'form' : 'main h1');
    const bare = []; let stops = 0;
    for (let i = 0; i < 60; i++) {
      await p.keyboard.press('Tab');
      const r = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const dot = e.querySelector?.('circle[class*="dot"]');
        return { ring: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) || (dot && parseFloat(getComputedStyle(dot).strokeWidth) >= 5), what: `${e.tagName.toLowerCase()} "${(e.innerText || e.getAttribute('aria-label') || e.getAttribute('name') || '').trim().slice(0, 24)}"` }; });
      if (!r) break; stops++; if (!r.ring) bare.push(r.what);
    }
    ok(stops > 0 && bare.length === 0, `11: ${name}: ${stops} Tab stops, each with a visible focus ring ${bare.join(' | ')}`);
  }

  // 7. slashed zero where the face has one (the serial chip is label type)
  await go('/collection');
  const serial = p.locator('.chip[data-serial]').first();
  ok(/slashed-zero/.test(await css(serial, 'fontVariantNumeric')) && /tabular-nums/.test(await css(serial, 'fontVariantNumeric')), `7: serial chips ask for slashed-zero tabular-nums (${await css(serial, 'fontVariantNumeric')})`);
  await go('/dips');
  if (await p.locator('table.sheet').count()) ok(/slashed-zero/.test(await css(p.locator('table.sheet').first(), 'fontVariantNumeric')), '7: tables ask for slashed-zero tabular-nums (Barlow has no slashed 0, so body figures look the same)');

  // 14. urgency in words
  await go('/snipe');
  const soon = await p.locator('[data-soon]').allInnerTexts();
  ok(soon.length >= 1 && soon.every((t) => /^Ends (today|tomorrow) \d{1,2}:\d{2} [AP]M ET, (under 1m|\d+m|\d+h \d+m) left$/.test(t.trim())), `14: a target ending today or tomorrow says so in words (${soon.join(' | ')})`);
  const later = await p.locator('[class*="watch_time"]:not([data-soon]):not([data-ended])').allInnerTexts();
  ok(later.every((t) => !/^Ends/.test(t)), `14: later, ended and undated targets are unchanged (${later.join(' | ')})`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), '14: the longer line does not widen the page');
  await ctx.close();

  // Checker, Dec 26: the season line's labels stay inside their tiles on a phone ("Avg rating" poked out at 360)
  for (const w of [360, 390]) {
    const sctx = await b.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const sp = await sctx.newPage();
    await sp.goto(`${BASE}/scout`, { waitUntil: 'domcontentloaded' }); await sp.locator('main h1').waitFor();
    await sp.waitForTimeout(3000); // hydration and the map's first frame; never network idle here
    await sp.locator('button[class*="scout_rookie"]').first().click();
    await sp.locator('[data-player]').first().waitFor({ timeout: 20000 });
    const line = sp.locator('dl[class*="scout_line"]').first(); await line.waitFor({ timeout: 20000 });
    const r = await line.evaluate((dl) => { const tiles = [...dl.children]; const out = []; const bottoms = new Set();
      for (const t of tiles) { const tb = t.getBoundingClientRect(); for (const e of t.children) { const rg = document.createRange(); rg.selectNodeContents(e); const b2 = rg.getBoundingClientRect(); if (b2.left < tb.left - 0.5 || b2.right > tb.right + 0.5) out.push(`${e.textContent} ${Math.round(Math.max(tb.left - b2.left, b2.right - tb.right))}px`); if (e.tagName === 'DD') bottoms.add(Math.round(e.getBoundingClientRect().bottom)); } }
      return { n: tiles.length, labels: tiles.map((t) => t.firstElementChild.textContent).join(' '), out, bottoms: bottoms.size }; });
    ok(r.n === 5 && /Avg rating/.test(r.labels) && r.out.length === 0, `13: scout ${w}: every season-line label and figure is inside its tile (${r.labels}) ${r.out.join(' | ')}`);
    ok(r.bottoms === 1 && await sp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `13: scout ${w}: the five figures sit on one line, no sideways scroll`);
    if (SHOTS) await line.screenshot({ path: `${SHOTS}/scout-season-line-${w}.png` });
    await sctx.close();
  }

  // 3. reduced motion: nothing keeps looping
  const rctx = await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const rp = await rctx.newPage();
  await rp.goto(`${BASE}/scout`, { waitUntil: 'domcontentloaded' }); await rp.locator('main h1').waitFor(); await rp.waitForTimeout(2500);
  const loops = await rp.evaluate(() => document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && a.playState === 'running').length);
  ok(loops === 0, `3: reduced motion: no animation left looping on Scout (${loops})`);
  await rctx.close();
}

(async () => {
  if (SHOTS) { if (path.resolve(SHOTS).startsWith(path.resolve(__dirname, '../../../..') + path.sep)) { console.error('SHOTS must be outside the repo'); process.exit(2); } fs.mkdirSync(SHOTS, { recursive: true }); }
  sources();
  const b = await chromium.launch();
  await pages(b);
  await details(b);
  await b.close();
  console.log(`${checks} checks, ${process.exitCode ? 'FAILED' : 'all pass'}`);
})();
