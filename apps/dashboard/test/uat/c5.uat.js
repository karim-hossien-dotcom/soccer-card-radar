// C5 UAT: fee-aware max bid in the Vault drawer, desktop + 390px. (The Snipe board half of this script went with the
// board in W1, Dec 22 2026: /snipe is now the watchlist targets page, covered by w1.uat.js.)
// Needs: COLLECTION_FIXTURE=$C (a copy of test/fixtures/collection.json) next dev --port 3100;
// then COLLECTION_FIXTURE=$C node test/uat/c5.uat.js
// Expected values are computed by hand from the fixtures with the C5 rule (defaults: 13% sell fee, ÷ 2, 80% raw cap, $32.99 grading).
const fs = require('fs');
const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS || '/tmp/uat/shots/c5';
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const drawer = async (p, label) => {
  await p.goto('http://localhost:3100/collection', { waitUntil: 'networkidle' });
  const tile = p.locator(`section[aria-label="Cards"] > [data-tile] > button[aria-label*="${label}"]`);
  ok((await tile.count()) === 1, `tile "${label}" is unique`);
  await tile.click();
  return p.locator('[role=dialog]');
};
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  for (const [name, viewport] of [['desktop', { width: 1280, height: 1000 }], ['390', { width: 390, height: 844 }]]) {
    const p = await b.newPage({ viewport });
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    // Vault: Mainoo 19/49 (at PSA): PSA 10 618, PSA 9 206, raw = Vault value 529 (the Card Ladder median beats the same-date
    // workbook value 338.95: workbook values are old prices, not owner overrides)
    // -> EV 0.2 x 618 + 0.5 x 206 + 0.3 x 529 = 385.30 -> (335.21 - 32.99) / 2 = 151.11 (cap 423.20).
    let d = await drawer(p, 'Kobbie Mainoo 19/49');
    let text = await d.innerText();
    ok(/Snipe max bid for another copy: \$151\.11 \(expected value if graded, after selling and grading fees/.test(text), `${name}: Vault Mainoo 19/49 max bid $151.11 (follows Vault value) with explanation`);
    ok(!/same rule and settings as the Snipe board/.test(text) && /Vault's own number/.test(text), `${name}: Vault max bid no longer claims to match the Snipe board`);
    ok(!/Snipe another copy/.test(text) && (await d.locator('a[href^="/snipe"]').count()) === 0, `${name}: no "Snipe another copy" link in the drawer`);
    ok(/workbook value/.test(text) && !/current value/.test(text), `${name}: Vault Mainoo price records label the workbook row "workbook value"`);
    await p.locator('[role=dialog] p', { hasText: 'Snipe max bid' }).scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${SHOTS}/vault-${name}.png` });
    // No raw sale: raw = Vault value (value now) 209, the workbook value (no other raw row); PSA 9 178, PSA 10 550 -> EV 261.70 -> 97.34 (cap 167.20).
    d = await drawer(p, 'Black Lazer Auto Green /99');
    ok((await d.innerText()).includes('Snipe max bid for another copy: $97.34'), `${name}: Vault Bellingham Black Lazer Green /99 max bid $97.34 (raw = Vault value now)`);
    // No PSA 9 sale -> no max bid (never a guess from band multiples).
    d = await drawer(p, 'MANGA #8 RAPHINHA');
    text = await d.innerText();
    ok(!/Snipe max bid for another copy/.test(text) && !/Snipe another copy/.test(text) && (await d.locator('a[href^="/snipe"]').count()) === 0, `${name}: Vault Raphinha Manga #8 (no PSA 9 sale) shows no max bid, no link and no empty note`);
    await p.locator('[role=dialog] h3', { hasText: 'Price records' }).scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${SHOTS}/vault-no-max-${name}.png` });
    ok(await noOverflow(p), `${name}: Vault has no horizontal overflow`);
    ok(!errs.length, `${name}: no page errors ${errs.join('; ')}`);
    await p.close();
  }

  // Assumption keys override defaults (the fixture is re-read per request).
  const CF = process.env.COLLECTION_FIXTURE;
  if (CF) {
    const extra = [{ key: 'snipe_sell_fee', value: 0.1 }, { key: 'snipe_target_multiple', value: 3 }, { key: 'snipe_raw_cap', value: 0.5 }];
    const c0 = fs.readFileSync(CF, 'utf8');
    try {
      const c = JSON.parse(c0); c.assumptions.push(...extra); fs.writeFileSync(CF, JSON.stringify(c));
      const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
      // Mainoo: (385.30 x 0.9 - 32.99) / 3 = 104.59; cap 264.50
      const d = await drawer(p, 'Kobbie Mainoo 19/49');
      ok((await d.innerText()).includes('Snipe max bid for another copy: $104.59'), 'override: Vault Mainoo 19/49 $104.59');
      await p.close();
    } finally { fs.writeFileSync(CF, c0); }
  }
  await b.close();
})();
