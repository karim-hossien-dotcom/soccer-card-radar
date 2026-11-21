// R3 UAT: Rare chip, "Your value" / "No market" labels, outlier and auto-grade rejects in the drawer, and the Set value
// flow, at 1280 and 390px.
// Needs: node test/uat/make-r3-fixture.js $F; COLLECTION_FIXTURE=$F AUTH_PASSWORD= next dev --port 3100;
// then COLLECTION_FIXTURE=$F node test/uat/r3.uat.js (same path: the Set value step restores the file afterwards).
// SYNTHETIC fixture only: never run this against test/fixtures/collection.json (screenshots include values).
const fs = require('fs');
const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/R3';
const BASE = 'http://localhost:3100';
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const tile = (p, player) => p.locator('section[aria-label="Cards"] > [data-tile]', { hasText: player });
const drawer = (p) => p.locator('[role=dialog]');
const openCard = async (p, player) => {
  await tile(p, player).locator('button').first().click();
  await drawer(p).waitFor();
  await drawer(p).locator('[data-evidence], [class*="muted"]').first().waitFor();
  await p.waitForFunction(() => !/loading sales/.test(document.querySelector('[role=dialog]')?.textContent ?? ''));
};
const closeDrawer = (p) => drawer(p).locator('button[aria-label=Close]').click();

(async () => {
  const FIXTURE = process.env.COLLECTION_FIXTURE;
  const before = FIXTURE && fs.existsSync(FIXTURE) ? fs.readFileSync(FIXTURE, 'utf8') : null;
  ok(before !== null, 'COLLECTION_FIXTURE set to the fixture the server reads');
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    for (const [name, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
      const p = await b.newPage({ viewport });
      const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
      const r = await p.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
      ok(r.status() === 200, `${name}: /collection 200`);
      ok(/SYNTHETIC/.test(await p.locator('section[aria-label="Cards"]').innerText()), `${name}: synthetic fixture loaded`);

      for (const pl of ['Test Rare Five', 'Test Dual', 'Test Pop']) ok(await tile(p, pl).locator('[class*="rareTag"]').count() === 1, `${name}: ${pl} has the Rare chip`);
      for (const pl of ['Test Plain', 'Test No Market', 'Test Setter']) ok(await tile(p, pl).locator('[class*="rareTag"]').count() === 0, `${name}: ${pl} has no Rare chip`);
      ok(norm(await tile(p, 'Test No Market').locator('[class*="val"]').first().innerText()) === 'No market', `${name}: no_market tile says "No market"`);
      ok(/Your value/.test(await tile(p, 'Test Dual').locator('[class*="val"]').first().innerText()), `${name}: owner_set tile says "Your value"`);
      ok(/^\$400/.test(norm(await tile(p, 'Test Dual').locator('[class*="val"]').first().innerText())), `${name}: owner value $400 stands over a newer estimate and an older CL value`);
      ok(await noOverflow(p), `${name}: no horizontal scroll`);
      await p.screenshot({ path: `${SHOTS}/r3-tiles-${name}.png`, fullPage: true });

      await openCard(p, 'Test Dual');
      const dual = norm(await drawer(p).innerText());
      ok(/Value now \$400\.00 Your value · market \$260\.00/.test(dual), `${name}: drawer "Your value · market $260.00"`);
      ok(/Rare Rare dual 10/.test(dual), `${name}: drawer Rare row "dual 10"`);
      ok(/your value — set by Karim/.test(dual), `${name}: owner value evidence text`);
      await drawer(p).locator('[class*="drawer"]').first().screenshot({ path: `${SHOTS}/r3-drawer-dual-${name}.png` }).catch(() => drawer(p).screenshot({ path: `${SHOTS}/r3-drawer-dual-${name}.png` }));
      await closeDrawer(p);

      await openCard(p, 'Test No Market');
      const nm = norm(await drawer(p).innerText());
      ok(/Value now No market/.test(nm), `${name}: drawer "Value now No market"`);
      ok(/no market — no 90-day sale and no Card Ladder value/.test(nm), `${name}: no_market evidence text`);
      await drawer(p).screenshot({ path: `${SHOTS}/r3-drawer-no-market-${name}.png` });
      await closeDrawer(p);

      await openCard(p, 'Test Setter');
      ok(/1 rejected: 1 outlier price/.test(norm(await drawer(p).innerText())), `${name}: outlier reject shown`);
      await drawer(p).screenshot({ path: `${SHOTS}/r3-drawer-outlier-${name}.png` });

      // Set value flow (writes the fixture file; restored at the end).
      await drawer(p).getByRole('button', { name: 'Set value' }).click();
      const form = drawer(p).locator('form[aria-label="Set value"]');
      await form.getByLabel('Your value').fill(name === '1280' ? '55' : '57.5');
      await form.getByLabel('Note').fill('synthetic UAT note');
      await form.screenshot({ path: `${SHOTS}/r3-set-value-form-${name}.png` });
      await Promise.all([p.waitForURL(/card=/), form.getByRole('button', { name: 'Save' }).click()]);
      await p.waitForLoadState('networkidle');
      await drawer(p).waitFor();
      const saved = norm(await drawer(p).innerText());
      const want = name === '1280' ? '\\$55\\.00' : '\\$57\\.50';
      ok(new RegExp(`Value now ${want} Your value · market \\$25\\.00`).test(saved), `${name}: after Save the drawer shows the new value as "Your value" with market $25.00`);
      ok(/owner value/.test(saved), `${name}: price record labelled owner value`);
      await drawer(p).screenshot({ path: `${SHOTS}/r3-set-value-saved-${name}.png` });
      const fx = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
      const row = fx.comps.filter((c) => c.source === 'owner_set' && c.cardId.endsWith('3305'));
      ok(row.length === 1 && row[0].sampleSize === 0 && /^Karim set \d{4}-\d{2}-\d{2}: synthetic UAT note$/.test(row[0].method), `${name}: one owner_set CardComp, sampleSize 0, method "Karim set <date>: <note>"`);
      ok(errs.length === 0, `${name}: no page errors ${errs.join(' | ')}`);
      await p.close();
      fs.writeFileSync(FIXTURE, before); // restore for the next viewport
    }
    // Owner auth: a cross-site POST is refused.
    const res = await fetch(`${BASE}/api/comps/owner`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ cardId: '00000000-0000-4000-8000-000000003305', grade: 'raw', price: 1 }) });
    ok(res.status === 403, `cross-site Set value refused (${res.status})`);
  } finally {
    if (before !== null) fs.writeFileSync(FIXTURE, before);
    await b.close();
  }
})();
