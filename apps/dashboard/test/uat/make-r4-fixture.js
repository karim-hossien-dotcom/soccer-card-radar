// R4 UAT fixture. FULLY SYNTHETIC: made-up players, sets, CollX values, eBay refs and photos (inline SVG placeholders).
// Safe to screenshot (public repo). 3 Vault cards (raw 40, PSA 9 210, at PSA 100; costs 20 / 150 / 130) and 961 BulkCard
// rows / 1,021 cards (qty 2 on every 16th row after the first), every eBay status, some autos, serials, notes and rows without a value.
// Usage: node test/uat/make-r4-fixture.js /path/r4.json   then   COLLECTION_FIXTURE=/path/r4.json next dev --port 3100
const fs = require('fs');
const out = process.argv[2];
if (!out) { console.error('usage: make-r4-fixture.js <out.json>'); process.exit(2); }
const ago = (d) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10);
const id = (n) => `00000000-0000-4000-8000-0000000044${String(n).padStart(2, '0')}`;
const bid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const card = (n, o) => ({ id: id(n), qty: 1, cert: null, submissionId: null, dateAdded: '2026-10-01', imagePath: null, notes: null, grader: null, grade: null, sport: 'soccer', ...o });
const comp = (n, grade, price) => ({ cardId: id(n), grade, price, method: 'median', source: 'ebay_sold', asOf: ago(3) });
const buy = (n, amount) => ({ cardId: id(n), kind: 'purchase', amount, occurredOn: '2026-10-01', source: 'synthetic' });
const COLORS = ['#c9d6ea', '#e9d5c9', '#d3e8d0', '#e6d3ea', '#f0e6c4'];
const thumb = (i) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="112"><rect width="80" height="112" rx="6" fill="${COLORS[i % 5]}"/>` +
  `<rect x="6" y="6" width="68" height="76" rx="3" fill="#fff" opacity=".6"/><text x="40" y="100" font-size="12" text-anchor="middle" font-family="sans-serif" fill="#334">S${i}</text></svg>`);
const STATUS = ['in_lot_draft', 'in_lot_draft', 'single_draft', 'live', 'held', 'not_listed', 'not_listed', 'sold', 'unknown'];
const SETS = ['Test Prizm', 'Test Chrome', 'Test Select', 'Test Merlin', 'Test Finest'];
const PAR = [null, null, null, 'Silver', 'Gold', 'Blue Wave', 'Orange'];
const bulkCards = Array.from({ length: 961 }, (_, i) => {
  const status = STATUS[i % STATUS.length];
  const par = PAR[i % PAR.length];
  return {
    id: bid(i + 1), collxId: `SYN${String(i + 1).padStart(4, '0')}`, player: `Synthetic Player ${String.fromCharCode(65 + (i % 26))}${Math.floor(i / 26)}`,
    team: null, year: String(2014 + (i % 12)), setName: SETS[i % SETS.length], parallel: par, cardNumber: String((i % 300) + 1), flags: null,
    printRun: par === 'Gold' ? 50 : par === 'Orange' ? 25 : null, isAuto: i % 41 === 0, sport: i % 97 === 0 ? 'basketball' : 'soccer',
    qty: i > 0 && i % 16 === 0 ? 2 : 1, collxValue: i % 13 === 0 ? null : Math.round(((i * 37) % 900) / 10 + 25) / 100,
    photoFront: i % 10 === 9 ? null : thumb(i), photoBack: null, ebayStatus: status,
    ebayRef: status === 'live' ? String(900000000000 + i) : status === 'in_lot_draft' ? `LOT-${1 + (i % 7)}` : status === 'single_draft' ? `DRAFT-${i}` : null,
    ebayTitle: null, notes: i % 23 === 0 ? 'synthetic note: corner ding' : null, promotedCardId: null, addedOn: '2026-11-18',
  };
});
const data = {
  cards: [
    card(1, { status: 'raw', player: 'Test Alpha', item: 'SYNTHETIC 2014 TEST CUP #1 TEST ALPHA' }),
    card(2, { status: 'graded', grader: 'PSA', grade: '9', cert: '00004402', player: 'Test Bravo', item: 'SYNTHETIC 2018 TEST CHROME #2 TEST BRAVO' }),
    card(3, { status: 'at_grader', player: 'Test Charlie', item: 'SYNTHETIC 2017 TEST SET #3 TEST CHARLIE', submissionId: 'SYN-0004' }),
  ],
  comps: [comp(1, 'raw', 40), comp(2, 'PSA 9', 210), comp(3, 'raw', 100)],
  ledger: [buy(1, 20), buy(2, 150), buy(3, 130)],
  assumptions: [{ key: 'fee_to_grade_a_raw_in_hand_card', value: 25 }],
  snapshots: [],
  pops: [],
  bulkCards,
};
fs.writeFileSync(out, JSON.stringify(data));
const cards = bulkCards.reduce((s, r) => s + r.qty, 0);
const value = bulkCards.reduce((s, r) => s + r.qty * (r.collxValue ?? 0), 0);
console.log('wrote', out, `${bulkCards.length} rows, ${cards} cards, CollX ${value.toFixed(2)}`);
