// W1 UAT fixture: "WatchTarget" rows for the Snipe tab (/snipe). Everything is synthetic: sample players, made-up eBay
// item ids, round test numbers. Not prices, not real max bids (the repo is public).
// One newest run of 10 listings (3 High, 2 Mid, 1 Low top picks, 4 "also checked") and an older run that must not show.
// End times are written relative to now so the time-left text is predictable.
// Usage: node test/uat/make-w1-fixture.js /path/w1.json   then   WATCH_FIXTURE=/path/w1.json next dev --port 3100
//        node test/uat/make-w1-fixture.js /path/w1-empty.json --empty   (no rows: the empty state)
//        node test/uat/make-w1-fixture.js /path/w1-stale.json --stale   (newest run 6 days old: the missed-run header)
const fs = require('fs');
const out = process.argv[2];
if (!out) { console.error('usage: make-w1-fixture.js <out.json> [--empty | --stale]'); process.exit(2); }
const H = 3600_000, now = Date.now();
const at = (ms) => new Date(now + ms).toISOString();
// The run is 2 hours old (6 days with --stale: older than the 4-day staleness limit); the older run is 3 days before it.
const STALE = process.argv.includes('--stale');
const RUN = at(-(STALE ? 6 * 24 : 2) * H), OLD = at(-(STALE ? 9 * 24 : 3 * 24 + 2) * H);
let n = 0;
const row = (x) => {
  const id = String(900000000001 + n++);
  return {
    id: `00000000-0000-4000-8000-${id}`, runAt: RUN, tier: null, rank: null, shown: true, ebayItemId: id, player: 'Sample Player', url: `https://www.ebay.com/itm/${id}`,
    currentBid: null, shipping: null, endsAt: null, kind: 'auction', raw: null, rawN: null, psa9: null, psa9N: null, psa10: null, psa10N: null, valuesNote: null,
    popTotal: null, pop10: null, gemRate: null, gradingFee: null, maxAllIn: null, maxBid: null, maxRule: null, why: null, photoNotes: null, photoVerdict: null, ...x,
  };
};
const rows = process.argv.includes('--empty') ? [] : [
  // High
  row({ tier: 'high', rank: 1, card: '2099 Sample Chrome #101 Sample Player A Test Refractor', player: 'Sample Player A', currentBid: '11.00', shipping: '4.00', endsAt: at(26 * H + 5 * 60_000),
    raw: '30.00', rawN: 6, psa9: '60.00', psa9N: 4, psa10: '150.00', psa10N: 3, valuesNote: '90-day eBay sold medians', popTotal: 206, pop10: 137, gemRate: '0.6650', gradingFee: '20.00',
    maxAllIn: '33.00', maxBid: '29.00', maxRule: 'psa9_floor', why: 'Sample reason: bid is well under the test max and the sample pop is gem-heavy.', photoNotes: 'Sample note: front and back shown, corners look sharp.', photoVerdict: 'pass' }),
  row({ tier: 'high', rank: 2, card: '2099 Sample Prizm World Cup #202 Sample Player B Test Silver', player: 'Sample Player B', currentBid: '22.00', shipping: '0.00', endsAt: at(40 * 60_000),
    raw: '50.00', rawN: 3, psa9: null, psa9N: 0, psa10: '200.00', psa10N: 1, valuesNote: '90-day eBay sold medians; no PSA 9 has sold', popTotal: 80, pop10: 20, gemRate: '0.2500', gradingFee: '20.00',
    maxAllIn: '40.00', maxBid: '40.00', maxRule: 'raw_80', why: 'Sample reason: no PSA 9 sale, so the test max is the 80% of raw rule.', photoNotes: 'Sample note: back photo missing.', photoVerdict: 'ask_seller' }),
  row({ tier: 'high', rank: 3, card: '2099 Sample Select #303 Sample Player C With A Very Long Double-Barrelled Sample Surname Test Tie-Dye Prizm Parallel Numbered /25', player: 'Sample Player C', currentBid: '75.50', shipping: null, endsAt: at(5 * 24 * H + 3 * H),
    raw: '100.00', rawN: 2, psa9: '200.00', psa9N: null, psa10: '500.00', psa10N: null, valuesNote: 'PSA 9/10 are multiplier estimates', gradingFee: '20.00',
    maxAllIn: '150.00', maxBid: '150.00', maxRule: 'psa9_floor', why: 'Sample reason with a long explanation so the card has to wrap its text on a phone: low sample pop, sample scarcity, and a test bid far under the test max.', photoNotes: 'Sample note: print line across the front.', photoVerdict: 'fail' }),
  // Mid
  row({ tier: 'mid', rank: 1, card: '2099 Sample Chrome #404 Sample Player D Test Base', player: 'Sample Player D', currentBid: '5.00', shipping: '4.50', endsAt: at(-2 * H),
    raw: '10.00', rawN: 12, psa9: '25.00', psa9N: 5, psa10: '70.00', psa10N: 8, valuesNote: '90-day eBay sold medians', popTotal: 1206, pop10: 603, gemRate: '0.5000', gradingFee: '20.00',
    maxAllIn: '4.00', maxBid: '0.00', maxRule: 'psa9_floor', why: 'Sample reason: ended since the check.', photoNotes: null, photoVerdict: 'pass' }),
  row({ tier: 'mid', rank: 2, card: '2099 Sample Optic #505 Sample Player E Test Holo', player: 'Sample Player E', kind: 'buy_it_now', currentBid: '45.00', shipping: '5.00', endsAt: null,
    raw: null, rawN: 0, psa9: null, psa9N: 0, psa10: null, psa10N: 0, valuesNote: null, why: 'Sample reason: nothing sold in the window, so the run set no max.', photoVerdict: null }),
  // Low: a link that is not an eBay item page must render without a link
  row({ tier: 'low', rank: 1, card: '2099 Sample Mosaic #606 Sample Player F Test Mosaic', player: 'Sample Player F', url: 'https://example.com/itm/not-ebay', currentBid: '3.00', shipping: '1.00', endsAt: at(30 * H),
    raw: '8.00', rawN: 1, psa9: '18.00', psa9N: 1, psa10: '40.00', psa10N: 1, valuesNote: '90-day eBay sold medians', popTotal: 12, pop10: 0, gemRate: '0.0000', gradingFee: '20.00',
    maxAllIn: '6.00', maxBid: '5.00', maxRule: 'psa9_floor', why: 'Sample reason: thin sample.', photoNotes: 'Sample note.', photoVerdict: 'pass' }),
  // Also checked
  row({ shown: false, rank: 1, card: '2099 Sample Chrome #707 Sample Player G Test Base', currentBid: '90.00', shipping: '5.00', maxBid: '12.00', maxRule: 'psa9_floor', why: 'Sample: bid already over the test max.' }),
  row({ shown: false, rank: 2, card: '2099 Sample Prizm #808 Sample Player H Test Base', currentBid: '9.00', shipping: '0.00', maxBid: null, why: 'Sample: card could not be matched to a checklist entry, with a long tail of words that has to be cut to one line on a wide screen and still not push the page sideways on a phone.' }),
  row({ shown: false, rank: 3, tier: 'high', card: '2099 Sample Select #909 Sample Player I Test Base', kind: 'buy_it_now', currentBid: '14.00', shipping: null, maxBid: '10.00', maxRule: 'raw_80', why: null }),
  row({ shown: false, rank: 4, card: '2099 Sample Optic #111 Sample Player J Test Base', url: 'javascript:alert(1)', currentBid: null, maxBid: null, why: 'Sample: listing had no price.' }),
  // Older run: must not show anywhere
  row({ runAt: OLD, tier: 'high', rank: 1, card: 'OLDER RUN top pick: must not show', currentBid: '1.00', maxBid: '2.00', maxRule: 'psa9_floor' }),
  row({ runAt: OLD, shown: false, card: 'OLDER RUN also checked: must not show' }),
];
fs.writeFileSync(out, JSON.stringify({ rows }, null, 1));
console.log(`wrote ${rows.length} rows to ${out}`);
