import { test } from "node:test";
import assert from "node:assert/strict";
import { expectedGraded, maxBid, maxBidConfigFromAssumptions, DEFAULT_CONFIG, type MaxBidCard } from "./max-bid.ts";

const FEE = { fee_to_grade_a_raw_in_hand_card: 32.99 };
const noPop = { popTotal: null, pop9: null, pop10: null };
// Grade Screen row: 2014 Prizm WC #161 Ronaldo base (raw 25, PSA 9 84, PSA 10 331, pop 6599 / 3981 / 1755).
const ronaldo161: MaxBidCard = { raw: 25, psa9: 84, psa10: 331, popTotal: 6599, pop9: 3981, pop10: 1755 };
const messi12: MaxBidCard = { raw: 59.99, psa9: 124.99, psa10: 510.5, popTotal: 7236, pop9: 4026, pop10: 2563 };
const yamalRefractor: MaxBidCard = { raw: 299.99, psa9: 325, psa10: 1259.56, ...noPop };
const mbappe41: MaxBidCard = { raw: 139, psa9: 212, psa10: 511, ...noPop };

test("matches the workbook Grade Screen for #161", () => {
  assert.equal(expectedGraded(ronaldo161, { ...DEFAULT_CONFIG, gemHaircut: 1, psa9Haircut: 1 })!.ev, 141.97);
});

test("haircuts scale pop rates; the rest is valued at raw", () => {
  // pop rates 26.6% and 60.3%, x 0.6 and x 0.5: 15.957% PSA 10, 30.164% PSA 9, 53.879% raw = 52.82 + 25.34 + 13.47
  assert.equal(expectedGraded(ronaldo161)!.ev, 91.62);
});

test("no pop data uses the assumed rates and says so", () => {
  // 20% x 511 + 50% x 212 + 30% x 139
  assert.deepEqual(expectedGraded(mbappe41), { ev: 249.9, gem: 0.2, r9: 0.5, assumed: true });
});

test("80% of raw caps the bid; the fee formula binds below it", () => {
  assert.equal(maxBid(messi12), 47.99);
  assert.equal(maxBid(yamalRefractor), 202.92);
  assert.equal(maxBid(mbappe41), 92.21);
});

test("a missing price, or a bid of nothing, is no max bid", () => {
  assert.equal(maxBid({ ...mbappe41, psa10: null }), null);
  assert.equal(maxBid({ ...mbappe41, psa9: null }), null);
  assert.equal(maxBid({ ...mbappe41, raw: null }), null);
  assert.equal(maxBid({ raw: 10, psa9: 20, psa10: 40, ...noPop }), null); // 21 x 0.87 - 32.99 < 0
});

test("Assumptions override the defaults", () => {
  const cfg = maxBidConfigFromAssumptions({ snipe_sell_fee: 0.1, snipe_target_multiple: 3, snipe_raw_cap: 0.5, fee_to_grade_a_raw_in_hand_card: 25 });
  assert.equal(maxBid(mbappe41, cfg), 66.64); // (249.9 x 0.9 - 25) / 3; cap 69.5
  assert.equal(maxBid(mbappe41, maxBidConfigFromAssumptions({ ...FEE, snipe_raw_cap: 0.3 })), 41.7);
  // haircuts of 1 = the workbook row: (141.97 x 0.87 - 32.99) / 2 = 45.26, over the 80% cap of 20
  assert.equal(maxBid(ronaldo161, maxBidConfigFromAssumptions({ ...FEE, snipe_gem_haircut: 1, snipe_psa9_haircut: 1, snipe_raw_cap: 5 })), 45.26);
});

test("a setting that is missing or makes no sense gives no max bid, never one from a default", () => {
  assert.equal(maxBid(mbappe41, maxBidConfigFromAssumptions({})), null, "no grading fee");
  for (const bad of [{ snipe_target_multiple: "x" }, { snipe_target_multiple: 0 }, { snipe_target_multiple: -1 }, { snipe_sell_fee: null }, { snipe_raw_cap: "" }]) {
    assert.equal(maxBid(mbappe41, maxBidConfigFromAssumptions({ ...FEE, ...bad })), null, JSON.stringify(bad));
  }
});

test("impossible pop counts give no max bid", () => {
  assert.equal(maxBid({ ...mbappe41, popTotal: 10, pop9: 20, pop10: 20 }), null);
});
