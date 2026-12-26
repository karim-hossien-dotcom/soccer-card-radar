import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildWatch, toTarget, ebayItemUrl, timeLeft, hasEnded, endsWords, usd, fmtRunDay, bidLine, valueText, popText, maxRuleText, photoText, runLine, isStale,
  RULE_LINE, RUN_EVERY, EMPTY_TEXT, STALE_DAYS,
} from "./watch.ts";

// Synthetic rows only (the repo is public): sample names, made-up item ids, round test numbers.
const RUN = "2026-12-22T15:00:00Z", OLD = "2026-12-19T15:00:00Z";
let seq = 0;
const row = (extra: Record<string, unknown> = {}) => {
  const n = ++seq;
  return {
    id: `id-${n}`, runAt: RUN, tier: "high", rank: n, shown: true, ebayItemId: `90000000${n}`, card: `2099 Sample Set #${n} Sample Player Test Parallel`,
    player: "Sample Player", url: `https://www.ebay.com/itm/90000000${n}`, currentBid: "11.00", shipping: "4.00", endsAt: "2026-12-24T15:00:00Z", kind: "auction",
    raw: "30.00", rawN: 6, psa9: "60.00", psa9N: 4, psa10: "150.00", psa10N: 3, valuesNote: "90-day eBay sold medians", popTotal: 200, pop10: 120, gemRate: "0.6000",
    gradingFee: "20.00", maxAllIn: "33.00", maxBid: "29.00", maxRule: "psa9_floor", why: "Sample reason.", photoNotes: "Sample photo note.", photoVerdict: "pass", ...extra,
  };
};
const cards = (ts: { card: string }[]) => ts.map((t) => t.card);

test("newest run only: rows from an older run are never shown", () => {
  const v = buildWatch([row({ runAt: OLD, card: "OLD top pick" }), row({ card: "NEW top pick" }), row({ runAt: OLD, shown: false, card: "OLD also" }), row({ shown: false, card: "NEW also" })]);
  assert.equal(v.runAt, "2026-12-22T15:00:00.000Z");
  assert.deepEqual(cards(v.tiers[0]!.targets), ["NEW top pick"]);
  assert.deepEqual(cards(v.also), ["NEW also"]);
});

test("newest run is picked by time, not by text or row order (offsets, fractions, order in the file)", () => {
  // 10:30-05:00 is 15:30Z: newer than 15:00Z although its text sorts lower.
  const v = buildWatch([row({ runAt: "2026-12-22T10:30:00-05:00", card: "A" }), row({ runAt: "2026-12-22T15:00:00+00:00", card: "B" }), row({ runAt: "2026-12-22T15:30:00.000Z", card: "C" })]);
  assert.equal(v.runAt, "2026-12-22T15:30:00.000Z");
  assert.deepEqual(cards(v.tiers[0]!.targets), ["A", "C"]);
});

test("tier grouping: High, Mid, Low in that order, each by rank; no rank goes last, then by card name", () => {
  const v = buildWatch([
    row({ tier: "low", rank: 1, card: "L1" }), row({ tier: "high", rank: 2, card: "H2" }), row({ tier: "mid", rank: 1, card: "M1" }),
    row({ tier: "high", rank: 1, card: "H1" }), row({ tier: "high", rank: null, card: "H-b" }), row({ tier: "high", rank: null, card: "H-a" }),
  ]);
  assert.deepEqual(v.tiers.map((t) => [t.tier, t.label]), [["high", "High"], ["mid", "Mid"], ["low", "Low"]]);
  assert.deepEqual(v.tiers.map((t) => cards(t.targets)), [["H1", "H2", "H-a", "H-b"], ["M1"], ["L1"]]);
  assert.deepEqual(v.also, []);
});

test("shown = false goes to Also checked, whatever its tier; a top pick with no usable tier goes there too", () => {
  const v = buildWatch([row({ shown: false, tier: "high", rank: 2, card: "also 2" }), row({ shown: false, tier: null, rank: 1, card: "also 1" }), row({ tier: null, rank: 3, card: "no tier" }), row({ tier: "S", rank: 4, card: "bad tier" }), row({ tier: "mid", card: "pick" })]);
  assert.deepEqual(v.tiers.map((t) => cards(t.targets)), [[], ["pick"], []]);
  assert.deepEqual(cards(v.also), ["also 1", "also 2", "no tier", "bad tier"]);
});

test("empty and malformed input: no run, three empty tiers, never throws", () => {
  for (const bad of [[], null, undefined, "x", {}, [null, 1, "x", [], {}]]) {
    const v = buildWatch(bad);
    assert.equal(v.runAt, null);
    assert.deepEqual(v.tiers.map((t) => t.targets.length), [0, 0, 0]);
    assert.deepEqual(v.also, []);
  }
  assert.equal(EMPTY_TEXT, "No watchlist run yet.");
});

test("a row without a run time, item id or card name is dropped; the same item twice in a run shows once", () => {
  const v = buildWatch([row({ runAt: null }), row({ runAt: "not a date" }), row({ ebayItemId: "" }), row({ card: "  " }), row({ ebayItemId: "777", card: "first" }), row({ ebayItemId: "777", card: "second" })]);
  assert.deepEqual(cards(v.tiers[0]!.targets), ["first"]);
});

test("nulls: every optional column may be null and the row still shows", () => {
  const bare = { runAt: RUN, ebayItemId: "900", card: "Bare card", url: "https://www.ebay.com/itm/900" };
  const t = toTarget(bare)!;
  assert.equal(t.shown, true); // column default
  for (const k of ["tier", "rank", "player", "currentBid", "shipping", "endsAt", "kind", "raw", "rawN", "psa9", "psa9N", "psa10", "psa10N", "valuesNote", "popTotal", "pop10", "gemRate", "gradingFee", "maxAllIn", "maxBid", "maxRule", "why", "photoNotes", "photoVerdict"] as const) assert.equal(t[k], null, k);
  assert.equal(t.id, "2026-12-22T15:00:00.000Z:900");
  assert.equal(bidLine(t), "Bid not recorded");
  assert.equal(valueText(t.raw, t.rawN), "no sales");
  assert.equal(popText(t), "pop not found");
  assert.equal(usd(t.maxBid, "No max bid"), "No max bid");
  assert.equal(maxRuleText(t.maxRule), null);
  assert.equal(photoText(t.photoVerdict), "Photos not checked");
  assert.equal(timeLeft(t.endsAt, Date.parse(RUN)), null);
});

test("numbers: Postgres numeric strings are read; junk, negatives and booleans become null, never a made-up number", () => {
  const t = toTarget(row({ currentBid: "12.50", shipping: 0, raw: "abc", psa9: -5, psa10: "", maxBid: true, rawN: 2.5, psa9N: "3", gemRate: 67, popTotal: "206", pop10: 137 }))!;
  assert.equal(t.currentBid, 12.5);
  assert.equal(t.shipping, 0);
  assert.deepEqual([t.raw, t.psa9, t.psa10, t.maxBid, t.rawN], [null, null, null, null, null]);
  assert.equal(t.psa9N, 3);
  assert.equal(t.gemRate, null); // a percent where a fraction belongs is not shown rather than read as 6700%
  assert.equal(popText(t), "137 of 206");
  assert.equal(toTarget(row({ ebayItemId: 123456 }))!.ebayItemId, "123456");
  assert.equal(toTarget(row({ kind: "best_offer", maxRule: "gut", photoVerdict: "great" }))!.kind, null);
});

test("ended auctions: 'Ended' once the end time has passed, time left before it", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  assert.equal(timeLeft("2026-12-22T11:59:59Z", now), "Ended");
  assert.equal(timeLeft("2026-12-22T12:00:00Z", now), "Ended");
  assert.equal(timeLeft("2026-12-19T12:00:00Z", now), "Ended");
  assert.equal(hasEnded("2026-12-22T11:00:00Z", now), true);
  assert.equal(hasEnded("2026-12-22T13:00:00Z", now), false);
  assert.equal(hasEnded(null, now), false);
  assert.equal(timeLeft("2026-12-22T12:00:30Z", now), "under 1m left");
  assert.equal(timeLeft("2026-12-22T12:45:00Z", now), "45m left");
  assert.equal(timeLeft("2026-12-22T14:05:00Z", now), "2h 5m left");
  assert.equal(timeLeft("2026-12-24T11:59:00Z", now), "47h 59m left");
  assert.equal(timeLeft("2026-12-25T15:00:00Z", now), "3d 3h left");
  assert.equal(timeLeft(null, now), null);
  assert.equal(timeLeft("soon", now), null);
  // An ended row is still listed (the run checked it); only its time text changes.
  assert.equal(buildWatch([row({ endsAt: "2026-12-22T11:00:00Z" })]).tiers[0]!.targets.length, 1);
});

test("url allowlist: only https://www.ebay.com/itm/ links are kept", () => {
  for (const good of ["https://www.ebay.com/itm/900000001", "https://www.ebay.com/itm/900000001?hash=item1", "https://www.ebay.com/itm/sample-title/900000001"]) assert.equal(ebayItemUrl(good), good);
  for (const bad of [
    "http://www.ebay.com/itm/1", "https://ebay.com/itm/1", "https://m.ebay.com/itm/1", "https://www.ebay.co.uk/itm/1", "https://www.ebay.com.evil.test/itm/1",
    "https://www.ebay.com@evil.test/itm/1", "https://user:pw@www.ebay.com/itm/1", "https://www.ebay.com:8443/itm/1", "https://www.ebay.com/sch/i.html?_nkw=x",
    "https://www.ebay.com/itm/", "https://www.ebay.com/itm//evil", "https://www.ebay.com/itmx/1", "https://rover.ebay.com/itm/1", "HTTPS://WWW.EBAY.COM/itm/1",
    "javascript:alert(1)", "//www.ebay.com/itm/1", "/itm/1", " ", "", null, undefined, 5, {},
  ]) assert.equal(ebayItemUrl(bad), null, String(bad));
  // A row with a link off the list is still shown, without a link.
  const t = toTarget(row({ url: "https://example.com/itm/1" }))!;
  assert.equal(t.url, null);
  assert.equal(buildWatch([row({ url: "javascript:alert(1)" })]).tiers[0]!.targets[0]!.url, null);
});

test("formatting: money, bid line, sale counts, pop, rule and photo text", () => {
  assert.equal(usd(12.5), "$12.50");
  assert.equal(usd(40), "$40");
  assert.equal(usd(1250), "$1,250");
  assert.equal(usd(1250.4), "$1,250.40");
  assert.equal(usd(0), "$0");
  assert.equal(usd(null), "—");
  assert.equal(bidLine({ currentBid: 11, shipping: 4.5, kind: "auction" }), "Bid $11 + $4.50 shipping");
  assert.equal(bidLine({ currentBid: 11, shipping: 0, kind: "auction" }), "Bid $11 + free shipping");
  assert.equal(bidLine({ currentBid: 11, shipping: null, kind: null }), "Bid $11 + shipping not listed");
  assert.equal(bidLine({ currentBid: 25, shipping: 4, kind: "buy_it_now" }), "Buy It Now $25 + $4 shipping");
  assert.equal(valueText(30, 6), "$30 (6 sales)");
  assert.equal(valueText(30, 1), "$30 (1 sale)");
  assert.equal(valueText(30, 0), "$30 (0 sales)");
  assert.equal(valueText(30, null), "$30");
  assert.equal(valueText(null, 4), "no sales");
  assert.equal(popText({ popTotal: 206, pop10: 137, gemRate: 0.665 }), "137 of 206, 67% gem");
  assert.equal(popText({ popTotal: 1206, pop10: 0, gemRate: 0 }), "0 of 1,206, 0% gem");
  assert.equal(popText({ popTotal: 206, pop10: null, gemRate: 0.5 }), "pop not found");
  assert.equal(popText({ popTotal: null, pop10: 5, gemRate: null }), "pop not found");
  assert.equal(maxRuleText("psa9_floor"), "break-even at a PSA 9");
  assert.equal(maxRuleText("raw_80"), "80% of raw (no PSA 9 sold)");
  assert.deepEqual([photoText("pass"), photoText("ask_seller"), photoText("fail")], ["Pass", "Ask seller for photos", "Fails photo check"]);
  assert.match(RULE_LINE, /PSA 9/);
  assert.match(RULE_LINE, /80% of raw/);
  assert.equal(RUN_EVERY, "every 3 days");
});

test("run day is the day in Eastern time (the job runs on Karim's computer)", () => {
  assert.equal(fmtRunDay("2026-12-22T15:00:00Z"), "Dec 22");
  assert.equal(fmtRunDay("2026-12-23T01:30:00Z"), "Dec 22"); // 8:30pm ET on the 22nd
  assert.equal(fmtRunDay(null), null);
  assert.equal(fmtRunDay("nope"), null);
});

test("the page never works out money: values, max bid and all-in pass through exactly as the row has them", () => {
  const t = buildWatch([row({ currentBid: "11.00", shipping: "4.00", maxBid: "29.00", maxAllIn: "33.00", raw: "30.00", psa9: "60.00", psa10: "150.00", gradingFee: "20.00" })]).tiers[0]!.targets[0]!;
  assert.deepEqual([t.currentBid, t.shipping, t.maxBid, t.maxAllIn, t.raw, t.psa9, t.psa10, t.gradingFee], [11, 4, 29, 33, 30, 60, 150, 20]);
  // No max in the row = no max on the page, even when the values a rule would need are all there.
  assert.equal(toTarget(row({ maxBid: null, maxAllIn: null }))!.maxBid, null);
});

test("exact newest run: a row stamped even a second later is its own run, and the header count shows it", () => {
  // The job stamps one runAt per run. If it ever splits a run, the page shows the newest stamp only: the count gives it away.
  const whole = buildWatch([row(), row(), row({ shown: false })]);
  assert.equal(whole.count, 3);
  assert.equal(runLine(whole, Date.parse(RUN)), "Checked Dec 22, 3 listings. Runs every 3 days.");
  const split = buildWatch([row(), row(), row({ shown: false }), row({ runAt: "2026-12-22T15:00:01Z", card: "late row" })]);
  assert.equal(split.count, 1);
  assert.deepEqual(cards(split.tiers[0]!.targets), ["late row"]);
  assert.equal(runLine(split, Date.parse(RUN)), "Checked Dec 22, 1 listing. Runs every 3 days.");
  // The count is what the page lists: unreadable rows and a repeated item are not counted.
  assert.equal(buildWatch([row({ ebayItemId: "5" }), row({ ebayItemId: "5" }), row({ card: "" })]).count, 1);
  assert.equal(buildWatch([]).count, 0);
  assert.equal(runLine(buildWatch([]), Date.parse(RUN)), null);
});

test("staleness: a newest run older than 4 days says the every-3-days check has not run since", () => {
  const v = buildWatch([row(), row()]), t0 = Date.parse(RUN), day = 86_400_000;
  assert.equal(STALE_DAYS, 4);
  assert.equal(isStale(v.runAt, t0 + 3 * day), false);
  assert.equal(isStale(v.runAt, t0 + 4 * day), false); // exactly 4 days is not yet "older than"
  assert.equal(isStale(v.runAt, t0 + 4 * day + 1), true);
  assert.equal(isStale(null, t0), false);
  assert.equal(runLine(v, t0 + 3 * day), "Checked Dec 22, 2 listings. Runs every 3 days.");
  assert.equal(runLine(v, t0 + 5 * day), "Last checked Dec 22, 2 listings; the every-3-days check has not run since.");
  assert.doesNotMatch(runLine(v, t0 + 5 * day)!, /Runs every 3 days/);
});

test("P17 urgency in words: a listing ending today or tomorrow (Eastern) says so; later, ended or unknown says nothing", () => {
  const now = Date.parse("2026-12-22T15:00:00Z"); // 10:00 AM ET, Tuesday
  assert.equal(endsWords("2026-12-22T19:04:00Z", now), "Ends today 2:04 PM ET");
  assert.equal(endsWords("2026-12-23T04:59:00Z", now), "Ends today 11:59 PM ET"); // still Tuesday in New York
  assert.equal(endsWords("2026-12-23T05:00:00Z", now), "Ends tomorrow 12:00 AM ET");
  assert.equal(endsWords("2026-12-23T14:15:00Z", now), "Ends tomorrow 9:15 AM ET");
  assert.equal(endsWords("2026-12-24T05:00:00Z", now), null); // the day after tomorrow
  assert.equal(endsWords("2026-12-22T15:00:00Z", now), null); // ended
  assert.equal(endsWords("2026-12-21T15:00:00Z", now), null);
  assert.equal(endsWords(null, now), null);
  assert.equal(endsWords("soon", now), null);
  // Summer time: the clock is Eastern daylight time, the label stays "ET".
  assert.equal(endsWords("2026-07-01T18:30:00Z", Date.parse("2026-07-01T12:00:00Z")), "Ends today 2:30 PM ET");
});
