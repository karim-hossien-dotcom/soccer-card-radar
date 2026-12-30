import { test } from "node:test";
import assert from "node:assert/strict";
import { vaultComp, maxBidInputs, compLabel, type VaultComp } from "./vault-comp.ts";
import { maxBid, DEFAULT_CONFIG } from "../../../../packages/shared/src/max-bid.ts";

const c = (grade: string, price: number, method: string, source: string, asOf: string): VaultComp => ({ grade, price, method, source, asOf });

// Fixture: Mainoo Inception 19/49 (at PSA).
const mainoo = [
  c("raw", 338.95, "value_used", "workbook_import", "2026-10-16"),
  c("PSA 10", 618, "median", "workbook_import", "2026-10-16"),
  c("PSA 9", 206, "median", "workbook_import", "2026-10-16"),
  c("raw", 529, "median", "cardladder_manual", "2026-10-16"),
];

test("workbook value_used loses a same-date tie to a sale median (Mainoo 19/49 raw 529, not 338.95)", () => {
  // Workbook "Value used" rows are old prices, not owner overrides. Both row orders (sort is stable).
  for (const rows of [mainoo, [...mainoo].reverse()]) {
    assert.deepEqual(maxBidInputs(rows), { raw: 529, psa9: 206, psa10: 618 });
    assert.equal(vaultComp(rows, "raw")?.source, "cardladder_manual");
  }
  // C5 max bid by hand (no pop -> assumed 20% PSA 10 / 50% PSA 9 / 30% raw; 13% sell fee, $32.99 grading, / 2, 80% raw cap):
  // EV = 0.2 x 618 + 0.5 x 206 + 0.3 x 529 = 385.30; (385.30 x 0.87 - 32.99) / 2 = 151.11 < cap 423.20.
  const bid = maxBid({ ...maxBidInputs(mainoo), popTotal: null, pop9: null, pop10: null }, DEFAULT_CONFIG);
  assert.equal(bid, 151.11);
});

test("owner values (owner_set, ratio_to_base) win same-date ties, in both row orders", () => {
  for (const source of ["owner_set", "ratio_to_base"]) {
    const rows = [
      c("raw", 400, "value_used", source, "2026-10-20"),
      c("raw", 529, "median", "cardladder_manual", "2026-10-20"),
      c("raw", 338.95, "value_used", "workbook_import", "2026-10-20"),
    ];
    for (const r of [rows, [...rows].reverse()]) assert.equal(vaultComp(r, "raw")?.price, 400, source);
    // The source decides, not the method: an owner row stored with the schema default method "median" still wins.
    const medianRows = [c("raw", 400, "median", source, "2026-10-20"), c("raw", 529, "median", "cardladder_manual", "2026-10-20")];
    for (const r of [medianRows, [...medianRows].reverse()]) assert.equal(vaultComp(r, "raw")?.price, 400, `${source} (median)`);
  }
});

test("within one source the earlier tie-break stays: workbook value_used beats a same-date workbook median", () => {
  const rows = [c("PSA 9", 10, "median", "workbook_import", "2026-10-16"), c("PSA 9", 12, "value_used", "workbook_import", "2026-10-16")];
  for (const r of [rows, [...rows].reverse()]) assert.equal(vaultComp(r, "PSA 9")?.price, 12);
});

test("newest comp wins over any source", () => {
  const comps = [
    c("raw", 100, "value_used", "owner_set", "2026-10-01"),
    c("raw", 120, "median", "cardladder_manual", "2026-10-20"),
    c("PSA 10", 500, "median", "cardladder_manual", "2026-10-01"),
    c("PSA 10", 450, "value_used", "owner_set", "2026-10-25"),
    c("PSA 9", 200, "median", "cardladder_manual", "2026-10-01"),
    c("PSA 9", 247.66, "value_used", "ratio_to_base", "2026-10-30"),
    c("PSA 8", 80, "median", "cardladder_manual", "2026-10-01"),
    c("PSA 8", 90, "value_used", "workbook_import", "2026-10-16"),
  ];
  assert.deepEqual(maxBidInputs(comps), { raw: 120, psa9: 247.66, psa10: 450 });
  assert.equal(vaultComp(comps, "PSA 8")?.price, 90);
});

test("price-record labels: owner value / workbook value / sale method", () => {
  assert.equal(compLabel(c("raw", 1, "value_used", "owner_set", "2026-10-01")), "owner value");
  assert.equal(compLabel(c("raw", 1, "value_used", "ratio_to_base", "2026-10-01")), "owner value");
  assert.equal(compLabel(c("raw", 1, "value_used", "workbook_import", "2026-10-01")), "workbook value");
  assert.equal(compLabel(c("raw", 1, "median", "cardladder_manual", "2026-10-01")), "median");
});

test("max-bid inputs: comps only, no grade comp -> null (no band/multiple estimate)", () => {
  assert.deepEqual(maxBidInputs([c("raw", 50, "median", "cardladder_manual", "2026-10-20")]), { raw: 50, psa9: null, psa10: null });
  assert.deepEqual(maxBidInputs([]), { raw: null, psa9: null, psa10: null });
});

test("PC4: on a same-date tie a sale comp beats an estimate, and index_adjusted beats grade_multiplier, in any row order", () => {
  const sold = c("PSA 10", 110, "median", "ebay", "2026-12-09");
  const indexed = c("PSA 10", 120, "index_adjusted", "estimate", "2026-12-09");
  const multiplied = c("PSA 10", 100, "grade_multiplier", "estimate", "2026-12-09");
  const workbook = c("PSA 10", 90, "median", "workbook_import", "2026-12-09");
  const rows = [workbook, multiplied, indexed, sold];
  for (const order of [rows, [...rows].reverse(), [indexed, sold, workbook, multiplied]]) {
    assert.equal(vaultComp(order, "PSA 10"), sold);
  }
  for (const order of [[multiplied, indexed, workbook], [workbook, indexed, multiplied]]) {
    assert.equal(vaultComp(order, "PSA 10"), indexed);
  }
  assert.equal(vaultComp([workbook, multiplied], "PSA 10"), multiplied);
  // recency still comes first: a newer estimate replaces an older sale comp of the grade
  const newer = c("PSA 10", 120, "index_adjusted", "estimate", "2026-12-10");
  assert.equal(vaultComp([sold, newer], "PSA 10"), newer);
});

test("PC4 I5: a grade_multiplier comp is ignored once any graded grade has a real-sale comp on or after it", () => {
  const raw = c("raw", 20, "median", "ebay", "2026-12-01");
  const mult10 = c("PSA 10", 100, "grade_multiplier", "estimate", "2026-12-01");
  const mult9 = c("PSA 9", 40, "grade_multiplier", "estimate", "2026-12-01");
  // no graded sale yet: the multiplier stands
  assert.equal(vaultComp([raw, mult10, mult9], "PSA 10"), mult10);
  assert.deepEqual(maxBidInputs([raw, mult10, mult9]), { raw: 20, psa9: 40, psa10: 100 });
  // a later BGS 9.5 sale median (another grader and grade) removes both multiplier values: no value until rule 1/2
  for (const sold of [c("BGS 9.5", 90, "median", "ebay", "2026-12-08"), c("PSA 9", 45, "single", "cardladder", "2026-12-01"),
    c("SGC 10", 80, "index_adjusted", "estimate", "2026-12-05")]) {
    const comps = [raw, mult10, mult9, sold];
    assert.equal(vaultComp(comps, "PSA 10"), undefined, JSON.stringify(sold));
    assert.equal(vaultComp(comps, "PSA 9"), sold.grade === "PSA 9" ? sold : undefined);
    assert.equal(vaultComp(comps, "raw"), raw);
  }
  // not a real sale: raw comps, older graded comps, owner values, workbook imports, CL values, other multipliers
  for (const other of [c("raw", 25, "median", "ebay", "2026-12-08"), c("BGS 9.5", 90, "median", "ebay", "2026-11-30"),
    c("PSA 8", 30, "median", "cardladder_manual", "2026-12-08"),
    c("PSA 8", 30, "owner", "owner_set", "2026-12-08"), c("PSA 8", 30, "median", "workbook_import", "2026-12-08"),
    c("PSA 8", 30, "median", "cardladder_value", "2026-12-08"), c("PSA 8", 30, "grade_multiplier", "estimate", "2026-12-08")]) {
    assert.equal(vaultComp([raw, mult10, other], "PSA 10"), mult10, JSON.stringify(other));
  }
  // the newer real comp of the grade itself wins as before
  const sold10 = c("PSA 10", 120, "median", "ebay", "2026-12-09");
  assert.equal(vaultComp([raw, mult10, sold10], "PSA 10"), sold10);
});

test("PC4 re-check 1: a superseded multiplier leaves the grade with no value; only an owner value stands", () => {
  const mult10 = c("PSA 10", 100, "grade_multiplier", "estimate", "2026-12-01");
  const bgs = c("BGS 9.5", 90, "median", "ebay", "2026-12-08");
  for (const older of [c("PSA 10", 70, "median", "workbook_import", "2026-10-16"), c("PSA 10", 75, "median", "cardladder_value", "2026-11-01"),
    c("PSA 10", 80, "index_adjusted", "estimate", "2026-11-20"), c("PSA 10", 85, "median", "ebay", "2026-06-01"),
    c("PSA 10", 85, "median", "cardladder_manual", "2026-06-01")]) {
    assert.equal(vaultComp([older, mult10, bgs], "PSA 10"), undefined, JSON.stringify(older));
    assert.equal(maxBidInputs([older, mult10, bgs]).psa10, null);
  }
  for (const owner of [c("PSA 10", 95, "owner", "owner_set", "2026-11-01"), c("PSA 10", 96, "ratio", "ratio_to_base", "2026-10-01")]) {
    assert.equal(vaultComp([owner, mult10, bgs], "PSA 10"), owner, JSON.stringify(owner));
    assert.equal(vaultComp([mult10, bgs, owner], "PSA 10"), owner);
  }
});

test("same day: an exact sale beats a Card Ladder value and a no-market marker; the later of two sale values wins", () => {
  const at = (id: number, price: number | null, method: string, source: string): VaultComp => ({ id, grade: "PSA 9", price, method, source, asOf: "2026-12-28" });
  const cl = at(1, 347, "cl_value", "cardladder_value"), idx = at(2, 365, "index_adjusted", "estimate"), none = at(3, null, "no_market", "no_market"), med = at(4, 120, "median", "ebay");
  assert.equal(vaultComp([cl, idx], "PSA 9")?.price, 365);
  assert.equal(vaultComp([none, idx], "PSA 9")?.price, 365);
  assert.equal(vaultComp([none, med], "PSA 9")?.price, 120);
  assert.equal(vaultComp([none, cl], "PSA 9")?.price, 347);
  assert.equal(vaultComp([at(5, 100, "median", "cardladder"), at(6, 120, "median", "ebay")], "PSA 9")?.price, 120);
});

test("a Card Ladder value never feeds a max bid (Karim, Dec 28 2026)", () => {
  const comps: VaultComp[] = [
    { grade: "raw", price: 100, method: "median", source: "ebay", asOf: "2026-12-28" },
    { grade: "PSA 9", price: 300, method: "cl_value", source: "cardladder_value", asOf: "2026-12-28" },
    { grade: "PSA 10", price: 900, method: "median", source: "ebay", asOf: "2026-12-28" },
  ];
  assert.deepEqual(maxBidInputs(comps), { raw: 100, psa9: null, psa10: 900 });
});
