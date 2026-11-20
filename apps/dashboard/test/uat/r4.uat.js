// R4 UAT: "Bulk (N)" in the Vault's Show filter swaps the grid for the Bulk list (961 synthetic rows), eBay status chips,
// search, column sort, "N cards · X CollX value" top bar, Vault totals unchanged, Move to Vault, at 1280 and 390px.
// Needs: node test/uat/make-r4-fixture.js $F; COLLECTION_FIXTURE=$F AUTH_PASSWORD= next dev --port 3100;
// then COLLECTION_FIXTURE=$F node test/uat/r4.uat.js (same path: the Move to Vault step restores the file afterwards).
// SYNTHETIC fixture only: never run this against real data (screenshots include values).
const fs = require('fs');
const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/R4';
const BASE = 'http://localhost:3100';
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const usd = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const seg = (p, group, re) => p.locator(`[role=group][aria-label="${group}"] button`, { hasText: re });
const rows = (p) => p.locator('[aria-label="Bulk cards"] [data-bulk-row]');
const heroBig = async (p) => norm(await p.locator('[aria-label="Collection totals"] [class*="heroKpis"] > div').first().innerText());
const settle = async (p) => { let a = await heroBig(p); for (let i = 0; i < 20; i++) { await p.waitForTimeout(100); const b = await heroBig(p); if (a === b) return a; a = b; } return a; };

(async () => {
  const FIXTURE = process.env.COLLECTION_FIXTURE;
  const before = FIXTURE && fs.existsSync(FIXTURE) ? fs.readFileSync(FIXTURE, 'utf8') : null;
  ok(before !== null, 'COLLECTION_FIXTURE set to the fixture the server reads');
  const fx = JSON.parse(before);
  const bulk = fx.bulkCards;
  const total = (list) => ({ cards: list.reduce((s, r) => s + r.qty, 0), value: Math.round(list.reduce((s, r) => s + r.qty * (r.collxValue ?? 0), 0) * 100) / 100 });
  const all = total(bulk);
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    for (const [name, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
      const p = await b.newPage({ viewport });
      const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
      const r = await p.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
      ok(r.status() === 200, `${name}: /collection 200`);
      const vaultHero = await settle(p);
      ok(/\$350/.test(vaultHero), `${name}: Vault total = $350 (40 + 210 + 100), Bulk not in it (${vaultHero})`);
      ok(await seg(p, 'Show', /^Bulk \(1,021\)$/).count() === 1, `${name}: Show has "Bulk (1,021)"`);

      await seg(p, 'Show', /^Bulk/).click();
      await rows(p).first().waitFor();
      ok(await p.locator('section[aria-label="Cards"]').count() === 0, `${name}: the grid is swapped for the list`);
      ok(await rows(p).count() === 961, `${name}: 961 rows (all fixture rows, paged)`);
      ok(await seg(p, 'Price as', /Now/).count() === 0, `${name}: Price as hidden in Bulk`);
      const big = await settle(p);
      ok(big === `${all.cards.toLocaleString('en-US')} cards · CollX value ${usd(all.value)}`, `${name}: top bar "${big}"`);
      ok(await noOverflow(p), `${name}: no horizontal scroll`);
      await p.screenshot({ path: `${SHOTS}/r4-bulk-${name}.png` });
      // The list's first lines (page at the top, so the sticky filter bar is in normal flow above it).
      const listShot = async (file) => {
        await p.evaluate(() => window.scrollTo(0, 0));
        const box = await p.locator('[aria-label="Bulk cards"]').boundingBox();
        await p.screenshot({ path: file, fullPage: true, clip: { x: 0, y: Math.max(0, box.y - 12), width: viewport.width, height: Math.min(box.height + 12, 760) } });
      };
      await listShot(`${SHOTS}/r4-bulk-list-${name}.png`);

      // Status chip
      await seg(p, 'eBay', /^Live$/).click();
      const live = bulk.filter((x) => x.ebayStatus === 'live');
      ok(await rows(p).count() === live.length, `${name}: Live chip -> ${live.length} rows`);
      ok(await settle(p) === `${total(live).cards} cards · CollX value ${usd(total(live).value)}`, `${name}: totals follow the chip`);
      const link = rows(p).first().locator('a');
      ok(/^https:\/\/www\.ebay\.com\/itm\/\d+$/.test(await link.getAttribute('href')), `${name}: live ref links to the item page`);
      await listShot(`${SHOTS}/r4-bulk-live-${name}.png`);
      await seg(p, 'eBay', /^In lot draft$/).click();
      ok(await rows(p).first().locator('a').getAttribute('href') === 'https://www.ebay.com/sh/lst/drafts', `${name}: draft ref links to Seller Hub drafts`);
      await seg(p, 'eBay', /^All$/).click();

      // Search + sort
      await p.getByLabel('Search').fill('corner ding');
      const noted = bulk.filter((x) => x.notes);
      ok(await rows(p).count() === noted.length, `${name}: search on notes -> ${noted.length} rows`);
      await p.getByLabel('Search').fill('');
      await p.locator('[class*="bulkHead"] button', { hasText: /^Qty/ }).click();
      const firstQty = norm(await rows(p).first().locator('[class*="bQty"]').innerText());
      ok(firstQty === '×2', `${name}: sort by Qty (desc) puts qty 2 first (${firstQty})`);
      await p.locator('[class*="bulkHead"] button', { hasText: /^Card/ }).click();
      const names = await rows(p).locator('[class*="bCard"] b').allInnerTexts();
      ok(names.slice(0, 50).every((n, i, a) => i === 0 || a[i - 1].toLowerCase() <= n.toLowerCase()), `${name}: sort by Card A-Z`);
      await p.locator('[class*="bulkHead"] button', { hasText: /^CollX/ }).click();
      await listShot(`${SHOTS}/r4-bulk-sorted-${name}.png`);

      if (name === '1280') {
        // Move to Vault (writes the fixture file; restored below).
        const target = rows(p).first();
        const player = norm(await target.locator('[class*="bCard"] b').innerText());
        const row = bulk.find((x) => x.player === player);
        await Promise.all([
          p.waitForResponse((res) => res.url().endsWith('/api/bulk/promote') && res.status() === 200),
          target.getByRole('button', { name: 'Move to Vault' }).click(),
        ]);
        await p.waitForLoadState('networkidle');
        await p.waitForFunction(() => document.querySelectorAll('[aria-label="Bulk cards"] [data-bulk-row]').length === 960, null, { timeout: 5000 }).catch(() => {});
        ok(await rows(p).count() === 960, `${name}: moved row hidden (960 rows)`);
        ok(await seg(p, 'Show', new RegExp(`^Bulk \\(${(all.cards - row.qty).toLocaleString('en-US')}\\)$`)).count() === 1, `${name}: Bulk count drops by the row's qty`);
        const after = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
        const promoted = after.bulkCards.find((x) => x.id === row.id).promotedCardId;
        const made = after.cards.filter((c) => c.notes === `from CollX ${row.collxId}`);
        ok(made.length === 1 && promoted === made[0].id && made[0].status === 'raw' && made[0].photoSourceFront === row.photoFront, `${name}: one raw Card from the bulk fields, promotedCardId set`);
        const again = await p.evaluate(async (id) => (await fetch('/api/bulk/promote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })).json(), row.id);
        ok(again.created === false && again.cardId === promoted, `${name}: second Move to Vault is a no-op`);
        ok(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')).cards.length === fx.cards.length + 1, `${name}: still one new Card`);
        await seg(p, 'Show', /^All$/).click();
        ok(await p.locator('section[aria-label="Cards"] > [data-tile]').count() === 4, `${name}: the moved card is in the Vault grid`);
        await p.screenshot({ path: `${SHOTS}/r4-moved-vault-${name}.png` });
        fs.writeFileSync(FIXTURE, before);
      }
      ok(errs.length === 0, `${name}: no page errors ${errs.join(' | ')}`);
      await p.close();
    }
    const res = await fetch(`${BASE}/api/bulk/promote`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ id: bulk[0].id }) });
    ok(res.status === 403, `cross-site Move to Vault refused (${res.status})`);
  } finally {
    if (before !== null) fs.writeFileSync(FIXTURE, before);
    await b.close();
  }
})();
