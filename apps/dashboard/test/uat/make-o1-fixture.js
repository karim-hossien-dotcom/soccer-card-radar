// O1 UAT fixture: JobRun rows for the Office, timed from now. Synthetic text: no card value, cost or bid.
// running (over an earlier result), complete, incomplete, stalled and no row at all. Usage: node test/uat/make-o1-fixture.js <out.json>
const fs = require('fs');
const out = process.argv[2];
if (!out) { console.error('usage: make-o1-fixture.js <out.json>'); process.exit(2); }
const ago = (h) => new Date(Date.now() - h * 3600_000).toISOString();
const run = (job, h, status, openCount, summary, reportPath) => ({ job, ranAt: ago(h), finishedAt: status === 'running' ? null : ago(h - 0.4), status, openCount, summary, reportPath: reportPath ?? null, changes: [], photoList: [] });
const jobRuns = [
  run('prices', 17, 'complete', 0, 'Complete\nTEST DATA. Ownership matched against the grading collection, all cards re-checked against 90-day sales, two older sales index-adjusted.\nNo card was left without a source.\nThe last line of the full summary.', 'audits/test-prices.md'),
  run('prices', 0.3, 'running', 0, ''),
  run('price-audit', 5, 'complete', 0, 'Complete\nTEST DATA. Independent sample re-priced from scratch; no difference found.', 'audits/test-price-audit.md'),
  run('players', 166, 'complete', 0, 'Complete\nTEST DATA. Form rows written for every tracked player.', 'research/test-players.md'),
  run('scout', 151, 'incomplete', 2, 'Incomplete: 2 items open\nTEST DATA. Rankings refreshed for every league.\n- One club has no stadium row yet\n- One set checklist is not published', 'research/test-scout.md'),
  run('photos', 9, 'running', 0, ''),
  run('watchlist', 22, 'complete', 0, 'Complete\nTEST DATA. Targets re-read; ended auctions cleared from the board.', 'research/test-watchlist.md'),
  run('ebay-agent', 90, 'incomplete', 3, 'Incomplete: 3 items open\nTEST DATA. Listings reviewed from the seller endpoint.\n- Two titles miss the set year\n- One listing has no back photo', 'ebay/test-review.md'),
  run('veriswap', 20, 'complete', 0, 'Complete\nTEST DATA. Ladder checked; drafts are waiting for a yes.', 'veriswap/test-ladder.md'),
  run('digest', 4, 'complete', 0, 'Complete\nTEST DATA. One digest posted to the card chat.', 'digest/test.md'),
]; // social: no row
fs.writeFileSync(out, JSON.stringify({ cards: [], comps: [], ledger: [], assumptions: [], jobRuns }));
console.log('wrote', out);
