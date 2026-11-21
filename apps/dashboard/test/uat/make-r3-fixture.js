// R3 UAT fixture. FULLY SYNTHETIC: made-up players, items, costs, values and sale titles; links are example.com only.
// Safe to screenshot (public repo). Cards:
//   (1) Test Rare Five   PSA 9, print run 5 -> Rare (/5)
//   (2) Test Dual        PSA 10 auto, autoGrade 10 -> Rare (dual 10); owner_set value (newest) beats an older
//                        cardladder_value and a newer estimate; older sale median shown as "market"
//   (3) Test No Market   raw, newest comp no_market (price null) over an old sale median -> "No market"
//   (4) Test Pop         PSA 10 with PSA pop 2 at 10 -> Rare (pop 2)
//   (5) Test Setter      raw, sale median with 4 kept sales and a $5 sale rejected as outlier; used for the Set value flow
//   (6) Test Plain       raw, ordinary sale median: no chip
// Usage: node test/uat/make-r3-fixture.js /path/r3.json   then   COLLECTION_FIXTURE=/path/r3.json next dev --port 3100
const fs = require('fs');
const out = process.argv[2];
if (!out) { console.error('usage: make-r3-fixture.js <out.json>'); process.exit(2); }
const ago = (d) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10);
const id = (n) => `00000000-0000-4000-8000-0000000033${String(n).padStart(2, '0')}`;
const card = (n, o) => ({ id: id(n), qty: 1, cert: null, submissionId: null, dateAdded: '2026-10-01', imagePath: null, notes: null, grader: null, grade: null, sport: 'soccer', printRun: null, isAuto: false, ...o });
const comp = (cid, n, grade, price, asOf, o = {}) => ({ id: cid, cardId: id(n), grade, price, method: 'median', source: 'ebay_sold', asOf, ...o });
const kept = (compId, d, price, title) => ({ compId, date: ago(d), price, title, source: 'ebay', url: 'https://example.com/sale', kept: true, rejectReason: null });
const rej = (compId, d, price, title, rejectReason) => ({ compId, date: ago(d), price, title, source: 'ebay', url: null, kept: false, rejectReason });
const buy = (n, amount) => ({ cardId: id(n), kind: 'purchase', amount, occurredOn: '2026-10-01', source: 'synthetic' });
const S5 = 'SYNTHETIC 2019 TEST SET #5 TEST SETTER';
const data = {
  cards: [
    card(1, { status: 'graded', grader: 'PSA', grade: '9', cert: '00003301', printRun: 5, player: 'Test Rare Five', item: 'SYNTHETIC 2018 TEST CHROME #1 TEST RARE FIVE GOLD 3/5' }),
    card(2, { status: 'graded', grader: 'PSA', grade: '10', cert: '00003302', isAuto: true, autoGrade: 10, player: 'Test Dual', item: 'SYNTHETIC 2017 TEST CHROME AUTO #2 TEST DUAL' }),
    card(3, { status: 'raw', player: 'Test No Market', item: 'SYNTHETIC 2014 TEST CUP #3 TEST NO MARKET' }),
    card(4, { status: 'graded', grader: 'PSA', grade: '10', cert: '00003304', player: 'Test Pop', item: 'SYNTHETIC 2018 TEST CUP #4 TEST POP' }),
    card(5, { status: 'raw', player: 'Test Setter', item: S5 }),
    card(6, { status: 'raw', player: 'Test Plain', item: 'SYNTHETIC 2020 TEST SET #6 TEST PLAIN' }),
  ],
  comps: [
    comp(3301, 1, 'PSA 9', 120, ago(6)),
    comp(3320, 2, 'PSA 10', 260, ago(40)),
    comp(3321, 2, 'PSA 10', 400, ago(5), { method: `Karim set ${ago(5)}: synthetic dual 10, no 90-day sale with auto 10`, source: 'owner_set', sampleSize: 0 }),
    comp(3322, 2, 'PSA 10', 180, ago(20), { method: 'cl_value', source: 'cardladder_value' }),
    comp(3323, 2, 'PSA 10', 150, ago(2), { method: 'proxy', source: 'estimate' }),
    comp(3330, 3, 'raw', 30, ago(120)),
    comp(3331, 3, 'raw', null, ago(3), { method: 'no 90-day sale and no CL value', source: 'no_market', sampleSize: 0 }),
    comp(3340, 4, 'PSA 10', 90, ago(4)),
    comp(3350, 5, 'raw', 25, ago(5)),
    comp(3360, 6, 'raw', 15, ago(7)),
  ],
  compSales: [
    kept(3320, 40, 255, 'SYNTHETIC 2017 TEST CHROME AUTO #2 TEST DUAL PSA 10 AUTO 10'),
    kept(3320, 50, 265, 'SYNTHETIC 2017 TEST CHROME AUTO #2 TEST DUAL PSA 10/10'),
    rej(3320, 45, 150, 'SYNTHETIC 2017 TEST CHROME AUTO #2 TEST DUAL PSA 10', 'auto_grade_mismatch'),
    kept(3350, 6, 24, `${S5}`), kept(3350, 12, 25, `${S5} RC`), kept(3350, 20, 26, `${S5} Rookie`), kept(3350, 30, 25, `${S5}`),
    rej(3350, 8, 5, `${S5}`, 'outlier'),
  ],
  ledger: [buy(1, 70), buy(2, 150), buy(3, 20), buy(4, 60), buy(5, 10), buy(6, 8)],
  assumptions: [{ key: 'fee_to_grade_a_raw_in_hand_card', value: 25 }],
  snapshots: [],
  pops: [{ cardId: id(4), asOf: ago(3), total: 40, gem10: 2, pop9: 20, gemRate: 0.05 }],
};
fs.writeFileSync(out, JSON.stringify(data));
console.log('wrote', out);
