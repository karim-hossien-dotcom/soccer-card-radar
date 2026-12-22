// R2 UAT fixture (Vault as a squad sheet, card detail, share card). FULLY SYNTHETIC: made-up players, card lines,
// values, pops, clubs, fixtures and refs; links are example.com only; photos are inline SVG placeholders.
// NO ledger rows on purpose: no cost or sale price appears in the fixture or in a screenshot (the repo is public).
// Writes two files: the collection (COLLECTION_FIXTURE) and the matchday file (MATCHDAY_FIXTURE).
//   A Synthetic Nine    PSA 10 autograph with autoGrade 10, 19/49 in the card line: every block (kit 9, club, pop 8/3 of 11, last + next, on eBay)
//   B Synthetic Seven   PROTECTED (share card says personal collection); PSA 10 gold, /50 from printRun only: kit 7, pop 12 of 40 (no PSA 9 count), next match only, out on a Veriswap offer
//   C Synthetic Keeper  raw, estimate value: no kit, no pop, no matchday, not committed -> no number and none of the blocks
//   D Synthetic Eleven  at PSA: kit 11 and a status line only (caption "Source: ...", not "Fixtures from")
//   E Synthetic Sold    sold: listed only under Show: Sold; "On the board" says Sold; no share card
//   F Synthetic Longname-Surname Of Many Letters  BGS 9.5, very long card line (wrap at 390), pop with a PSA 10 count only, stale comp, a last match 8 months old (shows its year)
// Usage: node test/uat/make-r2-fixture.js [collection.json] [matchday.json]
//   R3: POSTS=1 adds synthetic "PostQueue" rows (`posts`) for the card page's "On the board" block. Their times are
//   relative to the day the file is made (the page drops posts more than a day old), so write that file to a scratch
//   path and make it again on the day of the run; the committed r2-collection.json has no posts. See r3.uat.js.
//   defaults: test/uat/fixtures/r2-collection.json and test/uat/fixtures/r2-matchday.json (both committed)
//   also writes r2-empty-deals.json and r2-empty-snipe.json beside the collection file; the full env line is in r2.uat.js
const fs = require('fs');
const path = require('path');
const outC = process.argv[2] || path.join(__dirname, 'fixtures/r2-collection.json');
const outM = process.argv[3] || path.join(__dirname, 'fixtures/r2-matchday.json');
const id = (n) => `00000000-0000-4000-8000-0000000051${String(n).padStart(2, '0')}`;
const photo = (label, fill) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 500"><rect width="300" height="500" fill="#d8d2c4"/><rect x="24" y="90" width="252" height="386" fill="${fill}"/>` +
  `<rect x="24" y="16" width="252" height="58" fill="#fff"/><text x="150" y="52" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#222">SYNTHETIC</text>` +
  `<text x="150" y="300" font-family="sans-serif" font-size="40" font-weight="700" text-anchor="middle" fill="#fff">${label}</text></svg>`);
const card = (n, o) => ({ id: id(n), qty: 1, cert: null, submissionId: null, dateAdded: '2026-10-01', imagePath: null, notes: null, grader: null, grade: null, sport: 'soccer', isAuto: false, autoGrade: null, printRun: null, protected: false, ...o });
const comp = (cid, n, grade, price, asOf, o = {}) => ({ id: cid, cardId: id(n), grade, price, method: 'median', source: 'ebay_sold', asOf, ...o });
const snap = (n, week, status, valueNow) => ({ cardId: id(n), week, status, valueNow, psa10: null, psa9: null, psa8: null, cost: null });

const collection = {
  cards: [
    card(1, { status: 'graded', grader: 'PSA', grade: '10', autoGrade: 10, printRun: 49, cert: '00005101', isAuto: true, player: 'Synthetic Nine', imagePath: photo('A', '#2c4a7c'),
      item: 'SYNTHETIC 2022-23 TEST INCEPTION #ES-9 EMERGING AUTOGRAPH BLUE 19/49', committedTo: 'ebay', committedRef: 'https://www.example.com/itm/synthetic-5101' }),
    card(2, { status: 'graded', grader: 'PSA', grade: '10', cert: '00005102', player: 'Synthetic Seven', imagePath: photo('B', '#8a6d1a'),
      item: 'SYNTHETIC 2025-26 TEST CHROME #7 GOLD REFRACTOR', printRun: 50, protected: true, committedTo: 'veriswap', committedRef: 'SYNTHETIC offer 12' }),
    card(3, { status: 'raw', player: 'Synthetic Keeper', imagePath: photo('C', '#3d6b4a'), item: 'SYNTHETIC 2024-25 TEST CHROME #1 BASE', dateAdded: '2026-12-01' }),
    card(4, { status: 'at_grader', submissionId: 'SYN-0001', player: 'Synthetic Eleven', imagePath: photo('D', '#7a2f2f'), item: 'SYNTHETIC 2023-24 TEST MERLIN #11 REFRACTOR' }),
    card(5, { status: 'sold', grader: 'PSA', grade: '9', cert: '00005105', player: 'Synthetic Sold', imagePath: photo('E', '#555'), item: 'SYNTHETIC 2018 TEST CUP #5 SILVER' }),
    card(6, { status: 'graded', grader: 'BGS', grade: '9.5', cert: '00005106', player: 'Synthetic Longname-Surname Of Many Letters', imagePath: null,
      item: 'SYNTHETIC 2019-20 TEST COLLECTION OF VERY LONG SET NAMES AND SUBSET NAMES #LONG-106 SUPERCALIFRAGILISTIC PARALLEL WITH A LONG NAME 3/5' }),
  ],
  comps: [
    comp(5101, 1, 'PSA 10', 1200, '2026-12-20'),
    comp(5102, 2, 'PSA 10', 800, '2026-12-20'),
    comp(5103, 3, 'raw', 40, '2026-12-20', { method: 'thin_blend', source: 'estimate', low: 30, high: 55, confidence: 2 }),
    comp(5104, 4, 'raw', 150, '2026-12-19'),
    comp(5105, 5, 'PSA 9', 95, '2026-12-01'),
    comp(5106, 6, 'BGS 9.5', 300, '2026-11-01'),
  ],
  compSales: [],
  ledger: [],
  assumptions: [],
  pops: [
    { cardId: id(1), asOf: '2026-12-01', total: 9, gem10: 6, pop9: 3, gemRate: 0.6667, source: 'SYNTHETIC older row (must not show)' },
    { cardId: id(1), asOf: '2026-12-20', total: 11, gem10: 8, pop9: 3, gemRate: 0.7273, source: 'SYNTHETIC pop source, card grade' },
    { cardId: id(2), asOf: '2026-12-20', total: 40, gem10: 12, pop9: null, gemRate: 0.3, source: 'psa_api' },
    { cardId: id(6), asOf: '2026-12-18', total: null, gem10: 2, pop9: null, gemRate: null, source: 'psa_api' },
  ],
  // Other tabs on the same fixture: one open PSA order (Grading room) and the home page's job results and open items.
  // No fee on the order (a fee is a cost). Titles, summaries and reasons are made up.
  submissions: [{ id: 'SYN-0001', subNumber: 'SYN-0001', grader: 'PSA', serviceLevel: 'Synthetic level', feePerCard: null, status: 'Grading', arrivedOn: '2026-12-10', estComplete: '2027-01-15' }],
  centeringChecks: [],
  jobRuns: [
    { job: 'prices', ranAt: '2026-12-21T00:43:00Z', finishedAt: '2026-12-21T01:20:00Z', status: 'complete', openCount: 0,
      summary: 'Complete\nSYNTHETIC run: 6 Vault cards checked; 1 card added.', reportPath: 'audits/synthetic-prices.md',
      changes: [{ kind: 'card_added', cardId: id(3), card: 'SYNTHETIC 2024-25 TEST CHROME #1 BASE', source: 'synthetic' }], photoList: [] },
    { job: 'players', ranAt: '2026-12-21T18:23:00Z', finishedAt: '2026-12-21T19:02:00Z', status: 'incomplete', openCount: 1,
      summary: 'Incomplete: 1 item open\n- SYNTHETIC: a made-up source was unreachable', reportPath: 'research/synthetic-players.md', changes: [], photoList: [] },
    { job: 'photos', ranAt: '2026-12-01T01:19:00Z', finishedAt: '2026-12-01T01:40:00Z', status: 'complete', openCount: 0,
      summary: 'Complete\nSYNTHETIC run: all photos present.', reportPath: 'audits/synthetic-photos.md', changes: [], photoList: [] },
  ],
  openItems: [
    { id: 'oi-r2-1', job: 'players', cardId: null, title: 'SYNTHETIC open item', reason: 'made-up reason A', firstSeen: '2026-12-08T12:00:00Z', lastSeen: '2026-12-21T19:00:00Z', closedAt: null, closedHow: null },
    { id: 'oi-r2-2', job: 'prices', cardId: id(6), title: 'SYNTHETIC card item', reason: 'made-up reason B', firstSeen: '2026-12-19T12:00:00Z', lastSeen: '2026-12-21T01:00:00Z', closedAt: null, closedHow: null },
  ],
  snapshots: [
    snap(1, '2026-12-14', 'graded', 1150), snap(2, '2026-12-14', 'graded', 820), snap(3, '2026-12-14', 'raw', 40),
    snap(4, '2026-12-14', 'at_grader', 150), snap(6, '2026-12-14', 'graded', 300),
  ],
};
// R3 posts (POSTS=1). Made-up queue ids, kinds and times; title and card text are there only to prove the page never
// shows them. Nine: 3 dated lines + 1 with no parsed time shown (a 5th is cut by the limit of four), found by cardId
// and by cert; hidden: an idea kind, use = idea, posted, declined, a post three days old. Eleven: one post from
// yesterday evening and nothing else on the board. Keeper: an idea only, so still no block.
if (process.env.POSTS) {
  const at = (days, h, m = 0) => { const d = new Date(Date.now() + days * 86400_000); d.setUTCHours(h, m, 0, 0); return d; };
  const et = (d) => { const f = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(d).map((x) => [x.type, x.value])); return `${f.weekday} ${f.month} ${f.day}, ${f.hour}:${f.minute} ${f.dayPeriod} ET`; };
  const post = (n, o) => { const d = o.when ?? null; const { when, ...rest } = o; return { id: `syn-post-${String(n).padStart(2, '0')}`, kind: 'Instagram · Story', whenText: d ? et(d) : null, whenAt: d ? d.toISOString() : null, title: 'SYNTHETIC title (must not show)', card: 'SYNTHETIC card text (must not show)', cert: null, cardId: null, status: 'approved', use: 'post', syncedAt: new Date().toISOString(), ...rest }; };
  collection.posts = [
    post(3, { cardId: id(1), kind: 'Carousel', status: 'scheduled', when: at(5, 17) }),
    post(1, { cardId: id(1), when: at(1, 23) }),
    post(4, { cardId: id(1), status: 'pending', whenText: 'After the next match (no time set)' }),
    post(2, { cert: '00005101', kind: 'Instagram · Reel', status: 'pending', when: at(3, 17, 30) }),
    post(5, { cardId: id(1), whenText: 'SYNTHETIC fifth line (must not show)' }),
    post(6, { cardId: id(1), kind: 'Idea · Reel', when: at(2, 17) }),
    post(7, { cardId: id(1), use: 'idea', when: at(2, 18) }),
    post(8, { cardId: id(1), status: 'posted', when: at(2, 19) }),
    post(9, { cardId: id(1), status: 'declined', when: at(2, 20) }),
    post(10, { cardId: id(1), whenText: 'SYNTHETIC old post (must not show)', whenAt: new Date(Date.now() - 3 * 86400_000).toISOString() }),
    post(11, { cardId: id(4), status: 'scheduled', when: new Date(Date.now() - 10 * 3600_000) }),
    post(12, { cardId: id(3), kind: 'Idea', whenText: 'SYNTHETIC idea (must not show)' }),
    post(13, { cardId: id(99), cert: '00009999', whenText: 'SYNTHETIC other card (must not show)' }),
  ];
}
const matchday = {
  updated: '2026-12-21',
  players: {
    'Synthetic Nine': { club: 'Synthetic Town', kitNumber: 9, status: 'Fit',
      last: { date: '2026-12-20', opponent: 'Example Rovers', competition: 'Test League', minutes: 79, goals: 1, assists: 0 },
      next: { date: '2026-12-27', kickoffET: '11:30 AM', opponent: 'Sample United', competition: 'Test League', home: true },
      source: 'https://www.example.com/players/synthetic-nine' },
    'Synthetic Seven': { club: 'Sample United', kitNumber: 7, status: null, last: null,
      next: { date: '2026-12-27', kickoffET: null, opponent: 'Synthetic Town', competition: null, home: false }, source: 'https://www.example.com/players/synthetic-seven' },
    'Synthetic Eleven': { club: null, kitNumber: 11, status: 'Muscle injury, back early January (synthetic)', last: null, next: null, source: 'https://www.example.com/players/synthetic-eleven' },
    'Synthetic Longname-Surname Of Many Letters': { club: null, kitNumber: null, status: null,
      last: { date: '2026-04-14', opponent: 'Example Rovers', competition: 'Test Cup', minutes: 90, goals: null, assists: null }, next: null, source: null },
    'Synthetic Sold': { club: 'Example Rovers', kitNumber: 5, status: null, last: null, next: null, source: null },
  },
};
// Form tab (/dips): its existing fixtures (deals.test.json, make-snipe-fixture.js) hold real listings and targets, so
// the R2 screenshots use these empty ones instead: the tab's empty state inside the new shell.
const emptyDeals = { listings: [], stats: [] };
const emptySnipe = { targets: [], forms: [], listings: [], assumptions: [], ownSubs: [] };
for (const [f, d] of [[outC, collection], [outM, matchday], [path.join(path.dirname(outC), 'r2-empty-deals.json'), emptyDeals], [path.join(path.dirname(outC), 'r2-empty-snipe.json'), emptySnipe]]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d, null, 1) + '\n'); console.log('wrote', f); }
