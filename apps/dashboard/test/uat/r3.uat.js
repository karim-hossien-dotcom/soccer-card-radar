// R3 UAT: the Instagram posting schedule in the card page's "On the board" block. 1280 and 390 px. SYNTHETIC data only.
// Needs (from apps/dashboard; W = a scratch folder). The post times are relative to today, so make the fixture today:
//   POSTS=1 node test/uat/make-r2-fixture.js $W/r3-collection.json $W/r3-matchday.json
//   COLLECTION_FIXTURE=$W/r3-collection.json MATCHDAY_FIXTURE=$W/r3-matchday.json AUTH_PASSWORD= next dev --port 3100
// then: node test/uat/r3.uat.js
// PLAYWRIGHT=/path/to/playwright uses another playwright install (never `playwright install`).
// The fixture has no ledger rows, so no cost or sale price is on any screenshot. The R2 script (r2.uat.js) still runs
// on the committed fixture, which has no posts.
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/R3';
const BASE = process.env.BASE || 'http://localhost:3100';
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const ID = (n) => `00000000-0000-4000-8000-0000000051${String(n).padStart(2, '0')}`;
const rowOf = (p, player) => p.locator('section[aria-label="Cards"] > [data-tile]', { hasText: player });
const dlg = (p) => p.locator('[role=dialog]');
const WHEN = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) [A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} (AM|PM) ET$/;
// Contrast of each text node in the block against its nearest solid background; returns the ones under 4.5:1.
const contrastFails = (p, sel) => p.evaluate((s) => {
  const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] === undefined ? 1 : v[3] }; };
  const lum = ({ r, g, b }) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a === 1) return c; } return { r: 255, g: 255, b: 255 }; };
  const out = [];
  const w = document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement, [hi, lo] = [lum(parse(getComputedStyle(el).color)), lum(bgOf(el))].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < 4.5) out.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 30)}"`);
  }
  return out;
}, sel);
async function shotDrawer(p, viewport, file) {
  const h = await dlg(p).evaluate((d) => { d.scrollTop = 0; return d.scrollHeight; });
  await p.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, h) });
  await p.waitForTimeout(150);
  await p.screenshot({ path: file });
  await p.setViewportSize(viewport);
}
async function open(p, player) {
  await rowOf(p, player).locator('button').click();
  await dlg(p).waitFor();
  await p.waitForFunction(() => !/loading sales…/.test(document.querySelector('[role=dialog]')?.textContent ?? ''), null, { timeout: 10000 });
  return dlg(p);
}
const posts = (d) => d.locator('[data-block=board] li[data-post]').evaluateAll((ls) => ls.map((l) => ({ status: l.dataset.post, text: l.querySelector('span').textContent.trim(), chip: l.querySelector('[data-chip]').textContent.trim(), all: l.textContent.replace(/\s+/g, ' ').trim(), links: l.querySelectorAll('a, button, img, video').length })));

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  for (const [name, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    const r = await p.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
    ok(r.status() === 200 && /SYNTHETIC/.test(await p.locator('section[aria-label="Cards"]').innerText()), `${name}: /collection 200 on the synthetic fixture`);
    const html = await p.content();
    ok(!/must not show/.test(html) && [...new Set(html.match(/syn-post-\d+/g) ?? [])].sort().join(' ') === 'syn-post-01 syn-post-02 syn-post-03 syn-post-04 syn-post-11', `${name}: the page HTML holds only the five shown rows (their ids as list keys): no title, card text or hidden row`);

    // ---- Nine: eBay line + four post lines
    let d = await open(p, 'Synthetic Nine');
    const board = d.locator('[data-block=board]');
    ok(/^On the board/i.test(norm(await board.innerText())) && /Listed on eBay/.test(await board.innerText()), `${name}: Nine: block keeps its "Listed on eBay" line`);
    const lines = await posts(d);
    ok(lines.length === 4, `${name}: Nine: four post lines (a fifth is cut) (${lines.length})`);
    ok(JSON.stringify(lines.map((l) => l.status)) === JSON.stringify(['approved', 'pending', 'scheduled', 'pending']), `${name}: ordered by time, the line with no parsed time last (${lines.map((l) => l.status).join(', ')})`);
    ok(JSON.stringify(lines.map((l) => l.chip)) === JSON.stringify(['Approved', 'Waiting for your OK', 'Scheduled', 'Waiting for your OK']), `${name}: chips Approved / Waiting for your OK / Scheduled`);
    const [w0, k0] = lines[0].text.split(' · ');
    ok(WHEN.test(w0) && k0 === 'Story', `${name}: line 1 = whenText as written + "Story" (kind after the dot): "${lines[0].text}"`);
    ok(/ · Reel$/.test(lines[1].text) && WHEN.test(lines[1].text.split(' · ')[0]), `${name}: line 2 found by cert, kind "Reel": "${lines[1].text}"`);
    ok(/ · Carousel$/.test(lines[2].text), `${name}: line 3 kind with no dot shown whole: "${lines[2].text}"`);
    ok(lines[3].text === 'After the next match (no time set) · Story', `${name}: line 4 free-text time shown as written: "${lines[3].text}"`);
    ok(lines.every((l) => l.links === 0) && await board.locator('a').count() === 1, `${name}: post lines have no link, button or media (the only link is the eBay ref)`);
    ok(!/idea|posted|declined|instagram|must not show|title|caption/i.test(lines.map((l) => l.all).join(' ')), `${name}: no idea, posted, declined or old row; no caption or title`);
    ok(await d.evaluate((e) => e.scrollWidth <= e.clientWidth + 1) && await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name}: no sideways scroll`);
    ok(await board.locator('[data-chip]').evaluateAll((cs, box) => cs.every((c) => { const r = c.getBoundingClientRect(); return r.left >= box.left && r.right <= box.right + 0.5 && c.scrollWidth <= c.clientWidth + 1; }), await board.evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right }; })), `${name}: chips are whole and inside the block`);
    const cf = await contrastFails(p, '[data-block=board]');
    ok(cf.length === 0, `${name}: board text contrast >= 4.5:1 ${cf.join(' | ')}`);
    ok(await board.locator('li[data-post=pending] [data-chip]').first().evaluate((e) => getComputedStyle(e).backgroundColor) === 'rgb(227, 190, 74)' && await board.locator('li[data-post=approved] [data-chip]').evaluate((e) => getComputedStyle(e).backgroundColor) === 'rgb(243, 230, 196)', `${name}: waiting chip gold, the others paper`);
    await board.scrollIntoViewIfNeeded();
    await shotDrawer(p, viewport, `${SHOTS}/card-detail-posts-${name}.png`);
    await d.locator('button[aria-label=Close]').click();

    // ---- Eleven: a post and nothing else on the board
    d = await open(p, 'Synthetic Eleven');
    const only = await posts(d);
    ok(only.length === 1 && only[0].chip === 'Scheduled' && / · Story$/.test(only[0].text) && await d.locator('[data-block=board] li').count() === 1, `${name}: Eleven: block shows with only a post line (from yesterday, inside the one-day window): "${only[0]?.all}"`);
    await shotDrawer(p, viewport, `${SHOTS}/card-detail-posts-only-${name}.png`);
    await d.locator('button[aria-label=Close]').click();

    // ---- Seven: Veriswap only; Keeper: an idea only = no block; sold card unchanged
    d = await open(p, 'Synthetic Seven');
    ok(/^On the board Out on a Veriswap offer · SYNTHETIC offer 12$/i.test(norm(await d.locator('[data-block=board]').innerText())) && (await posts(d)).length === 0, `${name}: Seven: Veriswap line only, no post line`);
    await d.locator('button[aria-label=Close]').click();
    d = await open(p, 'Synthetic Keeper');
    ok(await d.locator('[data-block=board]').count() === 0 && !/On the board/i.test(await d.innerText()), `${name}: Keeper: an idea row gives no block`);
    await d.locator('button[aria-label=Close]').click();
    await p.locator('[role=group][aria-label="Show"] button', { hasText: /^Sold/ }).click();
    d = await open(p, 'Synthetic Sold');
    ok(/^On the board Sold$/i.test(norm(await d.locator('[data-block=board]').innerText())), `${name}: sold card: On the board says Sold`);
    await d.locator('button[aria-label=Close]').click();

    // ---- share card: no posts
    await p.goto(`${BASE}/collection/${ID(1)}/share`, { waitUntil: 'networkidle' });
    ok(await p.locator('[data-share-card]').count() === 1 && !/Approved|Scheduled|Waiting for your OK|Story|Reel|Carousel|On the board| ET\b/i.test(await p.content()), `${name}: share card has no post line anywhere in its HTML`);
    ok(errs.length === 0, `${name}: no page errors ${errs.join('; ')}`);
    await ctx.close();
  }
  await b.close();
  console.log(process.exitCode ? 'R3 UAT: FAIL' : 'R3 UAT: PASS');
})();
