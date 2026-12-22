// R5 UAT fixture (site polish). FULLY SYNTHETIC, like the R2 fixture it is built from (make-r2-fixture.js): made-up
// players, card lines, values and sales; links are example.com only; photos are inline SVG placeholders. No ledger
// rows, so no cost is in the file or on a screenshot. Adds the sales behind two values for the drawer's sparkline:
//   Synthetic Nine   five kept sales and one rejected -> a five-point sparkline
//   Synthetic Seven  one kept sale -> no sparkline (fewer than two points)
// Usage: node test/uat/make-r5-fixture.js <folder>   (writes r5-collection.json, r5-matchday.json and the R2 empties)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const dir = process.argv[2];
if (!dir) { console.error('usage: node make-r5-fixture.js <folder>'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const outC = path.join(dir, 'r5-collection.json'), outM = path.join(dir, 'r5-matchday.json');
execFileSync(process.execPath, [path.join(__dirname, 'make-r2-fixture.js'), outC, outM], { env: { ...process.env, POSTS: '' }, stdio: 'ignore' });
const data = JSON.parse(fs.readFileSync(outC, 'utf8'));
const sale = (compId, date, price, o = {}) => ({ compId, date, price, title: `SYNTHETIC sale ${date}`, source: 'ebay', url: `https://www.example.com/itm/synthetic-${compId}-${date}`, kept: true, rejectReason: null, ...o });
data.compSales = [
  sale(5101, '2026-10-04', 1050), sale(5101, '2026-10-29', 1120), sale(5101, '2026-11-18', 1090), sale(5101, '2026-12-06', 1240), sale(5101, '2026-12-19', 1200),
  sale(5101, '2026-11-02', 310, { kept: false, rejectReason: 'parallel_word', title: 'SYNTHETIC other parallel (rejected)' }),
  sale(5102, '2026-12-12', 800),
];
// The R2 placeholder photos have a viewBox but no size; real photos have one. Give them 300 x 500 like a Vault photo.
for (const c of data.cards) if (c.imagePath) c.imagePath = c.imagePath.replace(encodeURIComponent('viewBox="0 0 300 500"'), encodeURIComponent('width="300" height="500" viewBox="0 0 300 500"'));
fs.writeFileSync(outC, JSON.stringify(data, null, 1) + '\n');
console.log('wrote', outC, outM);
