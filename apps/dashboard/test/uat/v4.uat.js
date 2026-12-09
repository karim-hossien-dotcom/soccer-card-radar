// V4 UAT (Karim 2026-12-09): "Price as" PSA N no longer falls back to value now for ungraded cards with no comp for the
// grade; the hero sums the cards that have one and notes "N card(s) with no PSA N value"; those tiles say so.
// Needs: node test/uat/make-v1-fixture.js $F; COLLECTION_FIXTURE=$F next dev --port 3100; then node test/uat/v4.uat.js
// SYNTHETIC V1 fixture only (screenshots include tiles and totals). Hand totals:
//   All @ Now:    value 40+60+30+25+100+210 = 465, no note
//   All @ PSA 10: 300+500+200+900+210 (Foxtrot graded keeps $210) = 2110, Delta missing -> "1 card with no PSA 10 value"
//   Alpha + Echo + Delta ticked @ PSA 10: 300+900 = 1200, cost 20+130+10 = 160, gain 280+770 = +1050, 1 missing
const fs = require('fs');
const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS || 'docs/backlog/uat/V4';
const BASE = 'http://localhost:3100';
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const tile = (p, player) => p.locator('section[aria-label="Cards"] > [data-tile]', { hasText: player });
const val = async (p, player) => norm(await tile(p, player).locator('[class*="val"]').first().innerText());
const setSeg = (p, group, t) => p.locator(`[role=group][aria-label="${group}"] button`, { hasText: new RegExp(`^${t}`) }).click();
const kpis = (p) => p.locator('[aria-label="Collection totals"] [class*="heroKpis"] > div');
const heroOnce = async (p) => {
  const k = kpis(p), m = k.nth(0).locator('[data-missing]');
  return {
    label: norm(await k.nth(0).locator('span').first().innerText()),
    value: norm(await k.nth(0).locator('b').innerText()), cost: norm(await k.nth(1).locator('b').innerText()),
    gain: norm(await k.nth(2).locator('b').innerText()), missing: (await m.count()) ? norm(await m.innerText()) : '',
  };
};
// CountUp settles after render: read until two reads 100 ms apart agree.
const hero = async (p) => {
  let prev = JSON.stringify(await heroOnce(p));
  for (let i = 0; i < 20; i++) { await p.waitForTimeout(100); const cur = JSON.stringify(await heroOnce(p)); if (cur === prev) return JSON.parse(cur); prev = cur; }
  return JSON.parse(prev);
};

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  for (const [name, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    const r = await p.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
    ok(r.status() === 200, `${name}: /collection 200`);
    ok(/SYNTHETIC/.test(await p.locator('section[aria-label="Cards"]').innerText()), `${name}: synthetic fixture loaded`);

    // AC4: Now unchanged, no note.
    let h = await hero(p);
    ok(h.value === '$465' && h.missing === '', `${name}: Now: $465, no missing note (${JSON.stringify(h)})`);
    ok((await val(p, 'Test Delta')) === '$25', `${name}: Now: Delta tile $25`);

    // AC2/AC3: PSA 10, filter totals.
    await setSeg(p, 'Price as', 'PSA 10');
    h = await hero(p);
    ok(h.label === 'Value if PSA 10' && h.value === '$2,110' && h.missing === '1 card with no PSA 10 value', `${name}: All @ PSA 10: $2,110 + 1 missing (${JSON.stringify(h)})`);
    ok((await val(p, 'Test Delta')) === 'no PSA 10 value', `${name}: Delta tile says no PSA 10 value`);
    ok((await val(p, 'Test Foxtrot')) === '$210', `${name}: graded Foxtrot keeps $210 at PSA 10`);
    ok((await val(p, 'Test Echo')) === '$900', `${name}: at PSA Echo $900 at PSA 10`);
    ok(await noOverflow(p), `${name}: no horizontal scroll`);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${SHOTS}/vault-all-psa10-${name}.png`, fullPage: true });

    // AC2: ticked Alpha, Echo, Delta @ PSA 10 -> the two + 1 missing.
    for (const pl of ['Test Alpha', 'Test Echo', 'Test Delta']) await tile(p, pl).locator('input[type=checkbox]').check();
    h = await hero(p);
    ok(h.label === '3 selected · Value if PSA 10 · clear' && h.value === '$1,200' && h.cost === '$160' && h.gain === '+$1,050' && h.missing === '1 card with no PSA 10 value',
      `${name}: 3 ticked @ PSA 10: $1,200 / $160 / +$1,050, 1 missing (${JSON.stringify(h)})`);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${SHOTS}/vault-selected-psa10-${name}.png`, fullPage: true });

    // PSA 9: Delta still missing (no comp), label follows the grade.
    await setSeg(p, 'Price as', 'PSA 9');
    h = await hero(p);
    ok(h.value === '$370' && h.missing === '1 card with no PSA 9 value', `${name}: 3 ticked @ PSA 9: $370, 1 missing (${JSON.stringify(h)})`);
    ok((await val(p, 'Test Delta')) === 'no PSA 9 value', `${name}: Delta tile says no PSA 9 value`);

    // Back to Now: note gone, Delta valued again.
    await setSeg(p, 'Price as', 'Now');
    h = await hero(p);
    ok(h.value === '$165' && h.missing === '', `${name}: back to Now: $165, no note (${JSON.stringify(h)})`);
    ok((await val(p, 'Test Delta')) === '$25', `${name}: Now: Delta tile $25 again`);
    ok(!errs.length, `${name}: no page errors ${errs.join('; ')}`);
    await p.evaluate(() => sessionStorage.clear());
    await ctx.close();
  }
  await b.close();
})();
