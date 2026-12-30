import { test } from "node:test";
import assert from "node:assert/strict";
import { splitLedger, soldProfit, soldTotals } from "./vault-sold.ts";

test("sale rows are the sold price, not cost", () => {
  const l = [{ kind: "purchase", amount: 20 }, { kind: "grading_fee", amount: 6.58 }, { kind: "sale", amount: 170 }];
  assert.deepEqual(splitLedger(l), { cost: 26.58, soldFor: 170 });
  assert.deepEqual(splitLedger([{ kind: "sale", amount: 50 }]), { cost: null, soldFor: 50 });
  assert.deepEqual(splitLedger([]), { cost: null, soldFor: null });
});

test("profit and totals; a card without a sale price or a cost is counted as missing, never as $0 paid", () => {
  assert.equal(soldProfit({ cost: 26.58, soldFor: 170 }), 143.42);
  assert.equal(soldProfit({ cost: null, soldFor: 50 }), null);
  assert.equal(soldProfit({ cost: 0, soldFor: 50 }), 50, "a pack pull has a $0 cost row");
  assert.equal(soldProfit({ cost: 10, soldFor: null }), null);
  assert.deepEqual(soldTotals([{ cost: 26.58, soldFor: 170 }, { cost: null, soldFor: 50 }, { cost: 10, soldFor: null }]),
    { soldFor: 170, cost: 26.58, profit: 143.42, missing: 2 });
});
