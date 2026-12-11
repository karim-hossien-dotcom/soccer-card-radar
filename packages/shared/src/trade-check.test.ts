import { test } from "node:test";
import assert from "node:assert/strict";
import { RAW_SALE_SOURCES } from "./comp-guard.ts";
import {
  tradeValue, tradeValueKind, tradeCheck, addBusinessDays, gradeLabel,
  TRADE_SALE_SOURCES, type TradeComp, type TradeInput, type TradeOurCard, type TradeTheirCard,
} from "./trade-check.ts";

// Fixture data only (public repo): made-up cards and prices.
const NOW = "2026-12-11";
const comp = (o: Partial<TradeComp>): TradeComp => ({ grade: "PSA 10", price: 500, method: "median", source: "ebay_sold", asOf: "2026-12-01", sampleSize: 5, ...o });

test("accepted kinds: sale medians/singles, index_adjusted, grade_multiplier, owner_set", () => {
  assert.equal(tradeValueKind("cardladder_sales", "median"), "median");
  assert.equal(tradeValueKind("cardladder_sales", "median: unchanged vs prev."), "median");
  assert.equal(tradeValueKind("ebay_sold", "single"), "single");
  assert.equal(tradeValueKind("estimate", "index_adjusted"), "index_adjusted");
  assert.equal(tradeValueKind("estimate", "grade_multiplier: raw x5"), "grade_multiplier");
  assert.equal(tradeValueKind("owner_set", "Karim set Nov 23 2026 (owner value)"), "owner_set");
});

test("refused kinds: Card Ladder value, no_market, workbook import, other estimates", () => {
  assert.equal(tradeValueKind("cardladder_value", "cl_value"), null);
  assert.equal(tradeValueKind("cardladder_value", "median"), null);
  assert.equal(tradeValueKind("no_market", "no_market"), null);
  assert.equal(tradeValueKind("workbook_import", "median"), null);
  assert.equal(tradeValueKind("estimate", "thin_blend: exact Aug"), null);
  assert.equal(tradeValueKind("estimate", "index_adjustedish"), null);
  assert.equal(tradeValueKind("ebay_sold", "mean"), null);
  assert.equal(tradeValueKind("cardladder_manual", "median"), null); // a typed Card Ladder value
  assert.equal(tradeValueKind("market_90d", "median"), null);
});

test("sale sources are comp-guard's; ebay accepted; ratio_to_base is an owner value", () => {
  assert.deepEqual(TRADE_SALE_SOURCES, RAW_SALE_SOURCES);
  assert.equal(tradeValueKind("ebay", "median"), "median");
  assert.equal(tradeValueKind("ratio_to_base", "ratio_to_base"), "owner_set");
});

test("a grade_multiplier is dropped once any graded grade has a newer sale comp", () => {
  const mult = comp({ id: 5, price: 500, source: "estimate", method: "grade_multiplier", asOf: "2026-12-01" });
  assert.ok(tradeValue([mult], "PSA 10", NOW).ok);
  const v = tradeValue([mult, comp({ id: 6, grade: "PSA 9", price: 150, asOf: "2026-12-05" })], "PSA 10", NOW);
  assert.equal(v.ok, false);
  assert.ok(tradeValue([mult, comp({ id: 7, grade: "raw", price: 90, asOf: "2026-12-05" })], "PSA 10", NOW).ok);
});

test("same date: owner value, then sale comp, then index_adjusted, then grade_multiplier", () => {
  const d = "2026-12-01";
  const v = tradeValue([
    comp({ id: 9, price: 300, source: "estimate", method: "grade_multiplier", asOf: d }),
    comp({ id: 8, price: 200, source: "estimate", method: "index_adjusted", asOf: d }),
    comp({ id: 1, price: 100, asOf: d }),
  ], "PSA 10", NOW);
  assert.ok(v.ok && v.price === 100);
  const o = tradeValue([comp({ id: 1, price: 100, asOf: d }), comp({ id: 2, price: 120, source: "owner_set", method: "Karim", asOf: d })], "PSA 10", NOW);
  assert.ok(o.ok && o.price === 120);
});

test("a future-dated comp is refused", () => {
  assert.equal(tradeValue([comp({ asOf: "2026-12-20" })], "PSA 10", NOW).ok, false);
});

test("a newer cl_value never wins; the newest accepted comp within 90 days does", () => {
  const v = tradeValue([
    comp({ id: 1, price: 400, asOf: "2026-11-01" }),
    comp({ id: 2, price: 900, source: "cardladder_value", method: "cl_value", asOf: "2026-12-08" }),
  ], "PSA 10", NOW);
  assert.ok(v.ok);
  assert.equal(v.ok && v.price, 400);
});

test("only cl_value or no_market -> refused with the reason", () => {
  const v = tradeValue([comp({ source: "cardladder_value", method: "cl_value" }), comp({ source: "no_market", method: "no_market", asOf: "2026-11-01" })], "PSA 10", NOW);
  assert.equal(v.ok, false);
  assert.match((v as { reason: string }).reason, /refuses/);
});

test("sale comps older than 90 days are refused; owner_set stands at any age", () => {
  assert.equal(tradeValue([comp({ asOf: "2026-09-11" })], "PSA 10", NOW).ok, false);
  assert.equal(tradeValue([comp({ asOf: "2026-09-12" })], "PSA 10", NOW).ok, true);
  const o = tradeValue([comp({ source: "owner_set", method: "Karim set", asOf: "2026-01-01", price: 250 })], "PSA 10", NOW);
  assert.ok(o.ok && o.price === 250);
});

test("another grade's comp is never used", () => {
  const v = tradeValue([comp({ grade: "PSA 9", price: 300 })], "PSA 10", NOW);
  assert.equal(v.ok, false);
  assert.equal(gradeLabel("PSA", "10"), "PSA 10");
  assert.equal(gradeLabel(null, null), "raw");
  assert.equal(gradeLabel("VGC", "10"), "raw"); // CLAUDE.md: other graders are valued as raw
});

test("ship-by skips the weekend", () => {
  assert.equal(addBusinessDays("2026-12-11", 2), "2026-12-15"); // Fri -> Tue
  assert.equal(addBusinessDays("2026-12-08", 2), "2026-12-10"); // Tue -> Thu
});

const ours = (o: Partial<TradeOurCard> = {}): TradeOurCard => ({
  id: "c1", name: "Fixture Prizm Silver PSA 10", grader: "PSA", grade: "10", status: "graded", protected: false, committedTo: null,
  value: tradeValue([comp({ price: 1000 })], "PSA 10", NOW), ...o,
});
const theirs = (o: Partial<TradeTheirCard> = {}): TradeTheirCard => ({
  listingId: "l1", title: "2017 TOPPS CHROME UCL REFRACTOR FIXTURE PSA 10", grader: "PSA", grade: "10", ask: 1050,
  target: { id: "t1", name: "Fixture #1 Refractor", grade: "PSA 10", base: false, comp: { price: 1000, sampleSize: 4, asOf: "2026-12-05", source: "ebay_sold", confidence: "high", checked: true } },
  ...o,
});
const input = (o: Partial<TradeInput> = {}): TradeInput => ({
  ours: [ours()], theirs: [theirs()], counterparty: { name: "trader1", completedTrades: 12, failedFollowThroughs: 0 }, now: NOW, ...o,
});

test("a fair trade passes with fees, label, net, ship-by and penalty", () => {
  const r = tradeCheck(input());
  assert.equal(r.verdict, "pass", r.failures.join(" | "));
  assert.equal(r.ourTotal, 1000);
  assert.equal(r.theirTotal, 1000);
  assert.equal(r.feeUSD, 25); // 2.5% graded
  assert.equal(r.labelUSD, 20);
  assert.equal(r.netUSD, -45);
  assert.equal(r.netPct, -0.045);
  assert.equal(r.shipBy, "2026-12-15");
  assert.equal(r.penaltyUSD, 800);
  const small = theirs();
  const lo = tradeCheck(input({ ours: [ours({ value: tradeValue([comp({ price: 100 })], "PSA 10", NOW) })],
    theirs: [{ ...small, target: { ...small.target!, comp: { ...small.target!.comp!, price: 100 } } }] }));
  assert.equal(lo.penaltyUSD, 200); // the $200 floor
  assert.deepEqual(r.warnings, []);
});

test("raw outgoing card pays 3.2%; vault-to-vault 1.8% and no label", () => {
  const raw = ours({ grader: null, grade: null, status: "raw", value: tradeValue([comp({ grade: "raw", price: 1000 })], "raw", NOW) });
  assert.equal(tradeCheck(input({ ours: [raw] })).feeUSD, 32);
  const v = tradeCheck(input({ vaultToVault: true }));
  assert.equal(v.feeUSD, 18);
  assert.equal(v.labelUSD, 0);
});

test("a slab valued only by cl_value fails", () => {
  const r = tradeCheck(input({ ours: [ours({ value: tradeValue([comp({ source: "cardladder_value", method: "cl_value" })], "PSA 10", NOW) })] }));
  assert.equal(r.verdict, "fail");
  assert.match(r.failures.join(), /accepted values/);
});

test("a protected card fails unless Karim approved it for this deal", () => {
  assert.equal(tradeCheck(input({ ours: [ours({ protected: true })] })).verdict, "fail");
  assert.equal(tradeCheck(input({ ours: [ours({ protected: true })], protectedApproved: ["c1"] })).verdict, "pass");
});

test("a card committed to another offer fails; the same offer ref passes", () => {
  const c = ours({ committedTo: "veriswap", committedRef: "counter A" });
  const r = tradeCheck(input({ ours: [c] }));
  assert.equal(r.verdict, "fail");
  assert.match(r.failures.join(), /promised elsewhere.*counter A/);
  assert.equal(tradeCheck(input({ ours: [c], offerRef: "counter A" })).verdict, "pass");
});

test("cards at the grader or sold fail", () => {
  assert.equal(tradeCheck(input({ ours: [ours({ status: "at_grader" })] })).verdict, "fail");
  assert.equal(tradeCheck(input({ ours: [ours({ status: "sold" })] })).verdict, "fail");
});

test("their card must be a target: off-target, base, wrong grade or no 90-day comp fail", () => {
  assert.equal(tradeCheck(input({ theirs: [theirs({ target: null })] })).verdict, "fail");
  const t = theirs();
  assert.equal(tradeCheck(input({ theirs: [{ ...t, target: { ...t.target!, base: true } }] })).verdict, "fail");
  assert.equal(tradeCheck(input({ theirs: [{ ...t, grade: "9" }] })).verdict, "fail");
  assert.equal(tradeCheck(input({ theirs: [{ ...t, target: { ...t.target!, comp: null } }] })).verdict, "fail");
  assert.equal(tradeCheck(input({ theirs: [{ ...t, target: { ...t.target!, comp: { ...t.target!.comp!, asOf: "2026-09-01" } } }] })).verdict, "fail");
});

test("we give at most 10% over their comps, 15% when they trade down", () => {
  const big = (p: number) => ours({ value: tradeValue([comp({ price: p })], "PSA 10", NOW) });
  assert.equal(tradeCheck(input({ ours: [big(1100)] })).verdict, "pass");
  assert.equal(tradeCheck(input({ ours: [big(1110)] })).verdict, "fail");
  assert.equal(tradeCheck(input({ ours: [big(1150)], tradeDown: true })).verdict, "pass");
  assert.equal(tradeCheck(input({ ours: [big(1160)], tradeDown: true })).verdict, "fail");
});

test("each side needs about $70, either side alone fails", () => {
  const t = theirs();
  const cheapOurs = ours({ value: tradeValue([comp({ price: 60 })], "PSA 10", NOW) });
  const cheapTheirs = { ...t, target: { ...t.target!, comp: { ...t.target!.comp!, price: 60 } } };
  assert.match(tradeCheck(input({ ours: [cheapOurs], tradeDown: true, theirs: [{ ...t, target: { ...t.target!, comp: { ...t.target!.comp!, price: 65 } } }] })).failures.join(), /\$70/);
  assert.match(tradeCheck(input({ theirs: [cheapTheirs], ours: [ours({ value: tradeValue([comp({ price: 66 })], "PSA 10", NOW) })] })).failures.join(), /\$70/);
  const small = { ...t, target: { ...t.target!, comp: { ...t.target!.comp!, price: 60 } } };
  assert.equal(tradeCheck(input({ ours: [ours({ value: tradeValue([comp({ price: 60 })], "PSA 10", NOW) })], theirs: [small] })).verdict, "fail");
});

test("failed follow-through fails; no history and thin or unverified comps only warn", () => {
  assert.equal(tradeCheck(input({ counterparty: { name: "x", completedTrades: 3, failedFollowThroughs: 1 } })).verdict, "fail");
  const t = theirs();
  const thin = { ...t, ask: 1500, target: { ...t.target!, comp: { ...t.target!.comp!, sampleSize: 1, confidence: "medium" as const, checked: false } } };
  const r = tradeCheck(input({ theirs: [thin], counterparty: { name: "new", completedTrades: 0, failedFollowThroughs: 0 } }));
  assert.equal(r.verdict, "pass");
  assert.equal(r.warnings.length, 4);
});
