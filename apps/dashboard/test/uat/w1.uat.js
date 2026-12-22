// W1 UAT: Snipe tab = watchlist targets (/snipe). Two runs, one dev server at a time (two share .next):
// 1. Flow:  node test/uat/make-w1-fixture.js $F; WATCH_FIXTURE=$F next dev --port 3100; then node test/uat/w1.uat.js
// 2. Empty: node test/uat/make-w1-fixture.js $E --empty; WATCH_FIXTURE=$E next dev --port 3100; then EMPTY=1 node test/uat/w1.uat.js
// 3. Stale: node test/uat/make-w1-fixture.js $T --stale; WATCH_FIXTURE=$T next dev --port 3100; then STALE=1 node test/uat/w1.uat.js
// 4. Login: WATCH_FIXTURE=$F AUTH_PASSWORD=<any throwaway> next dev --port 3100; then LOGIN_ONLY=1 node test/uat/w1.uat.js
// CHROME=/path/to/chrome to use an installed browser. Screenshots: docs/backlog/uat/W1/ (synthetic data only).
const fs = require('fs');
const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS || require('path').join(__dirname, '../../../../docs/backlog/uat/W1');
const BASE = process.env.BASE || 'http://localhost:3100';
const EMPTY = !!process.env.EMPTY, STALE = !!process.env.STALE, LOGIN_ONLY = !!process.env.LOGIN_ONLY;
const etDay = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
let pass = 0, failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.error('FAIL ' + m); process.exitCode = 1; } else { pass++; console.log('ok   ' + m); } };
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (p, name) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const fits = (p, sel) => p.locator(sel).evaluateAll((boxes) => boxes.every((box) => {
  const right = box.getBoundingClientRect().right + 0.5;
  return [...box.querySelectorAll('*')].every((el) => el.getBoundingClientRect().width === 0 || el.getBoundingClientRect().right <= right);
}));

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  if (LOGIN_ONLY) {
    // Locked server (AUTH_PASSWORD set, no session): /snipe answers with a redirect to the login and no row data.
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    const raw = await ctx.request.get(`${BASE}/snipe`, { maxRedirects: 0 });
    const body = await raw.text();
    ok(raw.status() === 307 && /\/login\?next=%2Fsnipe$/.test(raw.headers().location || ''), `login: /snipe answers 307 to /login?next=%2Fsnipe (${raw.status()} ${raw.headers().location})`);
    ok(!/Sample Player|Watchlist targets|Max bid|ebay\.com\/itm/i.test(body), 'login: the redirect response carries no row data');
    const p = await ctx.newPage();
    await p.goto(`${BASE}/snipe`, { waitUntil: 'networkidle' });
    const text = await p.locator('body').innerText();
    ok(new URL(p.url()).pathname === '/login', `login: browser lands on /login (${p.url()})`);
    ok(!/Sample Player|Watchlist targets|Max bid/i.test(text) && (await p.locator('article, section[data-tier], a[href*="ebay.com"]').count()) === 0, 'login: the login page shows no targets, values or eBay links');
    ok((await p.locator('input[type=password]').count()) === 1, 'login: password field shown');
    await shot(p, 'watch-locked-1280');
    await ctx.close(); await b.close();
    console.log(`\n${pass} ok, ${failed} failed`);
    return;
  }
  for (const [name, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport, hasTouch: name === '390' });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    const posts = []; p.on('request', (r) => { if (r.method() !== 'GET') posts.push(`${r.method()} ${r.url()}`); });
    const r = await p.goto(`${BASE}/snipe`, { waitUntil: 'networkidle' });
    ok(r.status() === 200, `${name}: /snipe 200`);
    const main = p.locator('main');
    const text = norm(await main.innerText());

    // Same nav entry, no new tab.
    const tabs = (await p.locator('nav[aria-label="Sections"] a').allInnerTexts()).map(norm);
    ok(tabs.join(',') === 'Snipe,Dips,Vault,Grading,Scout', `${name}: nav unchanged (${tabs.join(', ')})`);
    ok((await p.locator('nav[aria-label="Sections"] a[aria-current="page"]').innerText()) === 'Snipe', `${name}: Snipe is the current tab`);
    ok((await main.locator('h1').innerText()) === 'Watchlist targets', `${name}: heading "Watchlist targets"`);
    ok(/Max bid = the most you can pay and still not lose money at a PSA 9 \(or 80% of raw when no PSA 9 has sold\)\./.test(text), `${name}: rule line`);

    // The old board is gone from this tab; nothing here can bid, approve, skip, add or scan.
    ok((await main.locator('button, input, select, textarea, form').count()) === 0, `${name}: no button, input or form in the page body`);
    ok(!/Budget left|Add target|How scoring|Approve|Gixen|Live listings|Your PSA 10 rate/.test(text), `${name}: old board text gone (budget, add target, approve, Gixen)`);
    ok((await p.locator('table[aria-label="Snipe targets"]').count()) === 0, `${name}: old targets table gone`);
    ok((await p.locator('header button', { hasText: 'Scan eBay' }).count()) === 1, `${name}: shared masthead "Scan eBay" left in place`);

    if (EMPTY) {
      ok(/No watchlist run yet\./.test(text), `${name}: empty state "No watchlist run yet."`);
      ok((await main.locator('section').count()) === 0 && (await main.locator('a').count()) === 0, `${name}: empty state has no sections and no links`);
      ok(!/Checked /.test(text), `${name}: no run date without a run`);
      ok(await noOverflow(p), `${name}: no horizontal scroll`);
      ok(errs.length === 0, `${name}: no console or page errors${errs.length ? ': ' + errs[0] : ''}`);
      await shot(p, `watch-empty-${name}`);
      await ctx.close();
      continue;
    }
    if (!/Sample Player A/.test(text)) { console.error('FAIL the flow run needs the fixture: start the server with WATCH_FIXTURE=<file from make-w1-fixture.js>'); process.exit(1); }

    // Header: run date, how many listings the run holds, and the schedule (or the missed-run line when stale).
    const runText = norm(await main.locator('[data-run]').innerText());
    if (STALE) {
      const days = [etDay(Date.now() - 6 * 86400e3), etDay(Date.now() - 6 * 86400e3 - 60e3)];
      ok(days.some((d) => runText.startsWith(`Last checked ${d}, 10 listings; the every-3-days check has not run since.`)), `${name}: stale header "${runText}"`);
      ok(!/Runs every 3 days/.test(text) && (await main.locator('[data-run][data-stale]').count()) === 1, `${name}: stale header does not say "Runs every 3 days"`);
      ok((await main.locator('article').count()) === 6 && (await main.locator('section[data-also] li').count()) === 4, `${name}: the last run's 10 listings are still shown`);
      ok(await noOverflow(p), `${name}: no horizontal scroll`);
      ok(errs.length === 0, `${name}: no console or page errors${errs.length ? ': ' + errs[0] : ''}`);
      await shot(p, `watch-stale-${name}`);
      await ctx.close();
      continue;
    }
    const days = [etDay(Date.now() - 2 * 3600e3), etDay(Date.now() - 2 * 3600e3 - 60e3)];
    ok(days.some((d) => runText.startsWith(`Checked ${d}, 10 listings. Runs every 3 days.`)), `${name}: header "${runText}"`);
    ok((await main.locator('article').count()) + (await main.locator('section[data-also] li').count()) === 10, `${name}: the header count (10) is the number of listings on the page`);

    // Sections in order, newest run only, by rank.
    const heads = (await main.locator('h2').allInnerTexts()).map(norm);
    ok(heads.join('|') === 'High 3|Mid 2|Low 1|Also checked 4', `${name}: sections High, Mid, Low, Also checked with counts (${heads.join(' | ')})`);
    const names = async (tier) => (await main.locator(`section[data-tier="${tier}"] article h3`).allInnerTexts()).map(norm);
    const high = await names('high');
    ok(high.length === 3 && /Player A/.test(high[0]) && /Player B/.test(high[1]) && /Player C/.test(high[2]), `${name}: High in rank order A, B, C`);
    ok((await names('mid')).map((x) => x.match(/Player (\w)/)[1]).join('') === 'DE' && /Player F/.test((await names('low'))[0]), `${name}: Mid D, E; Low F`);
    ok(!/OLDER RUN/.test(text), `${name}: nothing from the older run`);

    // Target card A: everything the ticket lists.
    const A = main.locator('article', { hasText: 'Sample Player A' });
    const a = norm(await A.innerText());
    const link = A.locator('h3 a');
    ok((await link.getAttribute('href')) === 'https://www.ebay.com/itm/900000000001' && (await link.getAttribute('target')) === '_blank' && /noopener/.test(await link.getAttribute('rel')), `${name}: card name links to the eBay listing in a new tab`);
    ok(/Bid \$11 \+ \$4 shipping/.test(a), `${name}: A current bid + shipping`);
    ok(/26h \dm left/.test(a), `${name}: A time left (${(a.match(/\d+h \d+m left/) || [''])[0]})`);
    ok(/Max bid \$29/i.test(a) && /break-even at a PSA 9/.test(a) && /\$33 all-in with shipping/.test(a), `${name}: A max bid, rule and all-in`);
    ok(/Raw \$30 \(6 sales\)/.test(a) && /PSA 9 \$60 \(4 sales\)/.test(a) && /PSA 10 \$150 \(3 sales\)/.test(a), `${name}: A Raw / PSA 9 / PSA 10 with sale counts`);
    ok(/90-day eBay sold medians/.test(a), `${name}: A values note`);
    ok(/PSA pop: 137 of 206, 67% gem/.test(a), `${name}: A pop "137 of 206, 67% gem"`);
    ok(/Grading fee: \$20/.test(a), `${name}: A grading fee`);
    ok(/Sample reason: bid is well under/.test(a), `${name}: A why text`);
    ok(norm(await A.locator('[data-verdict="pass"]').innerText()) === 'Pass' && /corners look sharp/.test(a), `${name}: A photo chip Pass with notes`);
    // Max bid is the most prominent thing on the card.
    const sizes = await A.evaluate((el) => { const px = (e) => parseFloat(getComputedStyle(e).fontSize); const all = [...el.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.trim()); const max = Math.max(...all.map(px)); return { max, who: all.filter((e) => px(e) === max).map((e) => e.textContent.trim()) }; });
    ok(sizes.who.length === 1 && sizes.who[0] === '$29', `${name}: max bid is the largest text on the card (${sizes.max}px)`);

    // B: no PSA 9 sale, 80% rule, free shipping, ask seller. C: missing counts, estimates note, fail, long name.
    const bT = norm(await main.locator('article', { hasText: 'Sample Player B' }).innerText());
    ok(/PSA 9 no sales/.test(bT) && /80% of raw \(no PSA 9 sold\)/.test(bT) && /free shipping/.test(bT) && /\d+m left/.test(bT), `${name}: B "no sales" for PSA 9, 80% of raw rule, free shipping, minutes left`);
    ok(norm(await main.locator('article', { hasText: 'Sample Player B' }).locator('[data-verdict="ask_seller"]').innerText()) === 'Ask seller for photos', `${name}: B chip "Ask seller for photos"`);
    const C = main.locator('article', { hasText: 'Sample Player C' });
    const cT = norm(await C.innerText());
    ok(/shipping not listed/.test(cT) && /5d \dh left/.test(cT) && /PSA 9\/10 are multiplier estimates/.test(cT) && /pop not found/.test(cT) && /PSA 9 \$200(?! \()/.test(cT), `${name}: C shipping not listed, days left, estimates note, pop not found, value without a count`);
    ok(norm(await C.locator('[data-verdict="fail"]').innerText()) === 'Fails photo check', `${name}: C chip "Fails photo check"`);

    // D ended; E Buy It Now with nothing sold and no max; F link off the allowlist.
    const D = main.locator('article', { hasText: 'Sample Player D' });
    ok(/Ended/.test(await D.innerText()) && (await D.locator('[data-ended]').count()) === 1, `${name}: D shows "Ended"`);
    ok(/1,206/.test(await D.innerText()) && /Max bid \$0/i.test(norm(await D.innerText())), `${name}: D pop with thousands separator; a $0 max is shown as $0`);
    const eT = norm(await main.locator('article', { hasText: 'Sample Player E' }).innerText());
    ok(/Buy It Now \$45 \+ \$5 shipping/.test(eT) && /No end time/.test(eT) && /No max bid/.test(eT) && (eT.match(/no sales/g) || []).length === 3 && /Grading fee: not recorded/.test(eT) && /Photos not checked/.test(eT), `${name}: E Buy It Now, no end time, no max bid, three "no sales", no fee, photos not checked`);
    const F = main.locator('article', { hasText: 'Sample Player F' });
    ok((await F.locator('a').count()) === 0 && /No eBay link/.test(await F.innerText()) && /0 of 12, 0% gem/.test(await F.innerText()), `${name}: F (link not on www.ebay.com/itm) has no link; 0% gem shown`);

    // Also checked: card, bid, max bid, why; shown=false rows only (plus nothing from the old run).
    const also = main.locator('section[data-also] li');
    ok((await also.count()) === 4, `${name}: Also checked lists the 4 shown=false rows`);
    const g = norm(await also.nth(0).innerText());
    ok(/Sample Player G/.test(g) && /Bid \$90 \+ \$5 shipping/.test(g) && /Max bid \$12/.test(g) && /over the test max/.test(g), `${name}: also row has card, bid, max bid, why`);
    ok(/Max bid none/.test(norm(await also.nth(1).innerText())) && /Bid not recorded/.test(norm(await also.nth(3).innerText())), `${name}: also rows with no max / no bid say so`);
    ok((await also.nth(3).locator('a').count()) === 0 && (await also.nth(0).locator('a').getAttribute('href')) === 'https://www.ebay.com/itm/900000000007', `${name}: also row link only when it is an eBay item link`);

    // Every link in the page body is an eBay item page opened in a new tab.
    const links = await main.locator('a').evaluateAll((as) => as.map((x) => [x.getAttribute('href'), x.target, x.rel]));
    ok(links.length === 8 && links.every(([h, t, rel]) => h.startsWith('https://www.ebay.com/itm/') && t === '_blank' && /noopener/.test(rel)), `${name}: all ${links.length} links are https://www.ebay.com/itm/ in a new tab`);
    ok(posts.length === 0, `${name}: the page sent nothing but GETs`);

    // Layout.
    ok(await noOverflow(p), `${name}: no horizontal scroll`);
    ok(await fits(p, 'main article'), `${name}: nothing pokes out of a target card`);
    ok(await fits(p, 'main section[data-also] li'), `${name}: nothing pokes out of an "also checked" row`);
    if (name === '390') {
      const cols = await main.locator('section[data-tier="high"] article').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().left))).size);
      ok(cols === 1, '390: target cards stack in one column');
      for (const w of [375, 360]) { await p.setViewportSize({ width: w, height: 844 }); ok((await noOverflow(p)) && (await fits(p, 'main article')), `${w}: no horizontal scroll, cards fit`); }
      await p.setViewportSize(viewport);
    }
    ok(errs.length === 0, `${name}: no console or page errors${errs.length ? ': ' + errs[0] : ''}`);
    await shot(p, `watch-${name}`);

    // The other tabs that read the old snipe data still load.
    for (const path of ['/dips', '/grading', '/collection', '/']) {
      const rr = await p.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
      ok(rr.status() === 200, `${name}: ${path} still 200`);
    }
    await ctx.close();
  }
  await b.close();
  console.log(`\n${pass} ok, ${failed} failed`);
})();
