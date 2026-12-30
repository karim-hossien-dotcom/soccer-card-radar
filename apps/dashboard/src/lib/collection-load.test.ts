import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeDb } from "../../test/fake-db.ts";
import { vaultTotals } from "./vault-scenario.ts";
const { loadCollection } = await import("../app/collection/load.ts");

const NOW = new Date("2026-12-30T12:00:00Z");
const card = (o: object) => ({ id: "a", status: "raw", item: "Synthetic card", player: "P", grader: null, grade: null, cert: null, qty: 1, submissionId: null, dateAdded: null, imagePath: null, notes: null, ...o });
const comp = (grade: string, price: unknown, o: object = {}) => ({ id: 1, cardId: "a", grade, price, method: "median", source: "ebay", asOf: "2026-12-28", ...o });
const none = { method: "no_market", source: "no_market" };
const paid = (amount: unknown) => ({ cardId: "a", kind: "purchase", amount, occurredOn: null, source: "ebay" });
const FEE = [{ key: "fee_to_grade_a_raw_in_hand_card", value: "32.99" }];
const load = async (o: { card?: object; comps?: unknown[]; ledger?: unknown[]; fee?: unknown[] }) => {
  fakeDb({ Card: [card(o.card ?? {})], CardComp: o.comps ?? [], LedgerEntry: o.ledger ?? [paid("120")], Assumption: o.fee ?? FEE });
  return (await loadCollection(NOW)).cards;
};

test("a no-market card has no value, not $0, and is not a loss", async () => {
  const cards = await load({ comps: [comp("raw", null, none), comp("PSA 9", null, { ...none, id: 2 })] });
  assert.deepEqual([cards[0].valueNow, cards[0].psa9, cards[0].net9], [null, null, null]);
  assert.equal(vaultTotals(cards, "now").gain, 0);
  assert.equal(vaultTotals(cards, "9").missing, 1);
});

test("a price that is not a number is no value", async () => {
  assert.equal((await load({ comps: [comp("raw", "abc")] }))[0].valueNow, null);
});

test("an unreadable cost line makes the cost unknown, not $0 or less than was paid", async () => {
  for (const bad of [null, "n/a"]) assert.equal((await load({ ledger: [paid("80"), paid(bad)] }))[0].cost, null);
});

test("a missing or unreadable grading fee is unknown: no profit, no max bid, and never 'Keep raw'", async () => {
  const comps = [comp("raw", "40"), comp("PSA 9", "500", { id: 2 }), comp("PSA 10", "2000", { id: 3 })];
  for (const fee of [[], [{ key: "fee_to_grade_a_raw_in_hand_card", value: "abc" }]]) {
    const [c] = await load({ comps, fee });
    assert.deepEqual([c.net9, c.net10, c.maxBid], [null, null, null]);
    assert.equal(c.decision, "Unknown: grading fee not set");
  }
});

test("a graded card is priced at its grade, a raw card at raw", async () => {
  const comps = [comp("raw", "40"), comp("PSA 10", "900", { id: 2 })];
  assert.equal((await load({ card: { status: "graded", grader: "PSA", grade: "10" }, comps }))[0].valueNow, 900);
  assert.equal((await load({ comps }))[0].valueNow, 40);
});

test("the grade call compares with the raw sale price", async () => {
  // PSA 9 sells for $60: not worth a $32.99 fee over a $40 raw card.
  assert.equal((await load({ comps: [comp("raw", "40"), comp("PSA 9", "60", { id: 2 })] }))[0].decision, "Keep raw");
  // His own newer price for the raw card ($20) does not replace the $40 sale comp in the call.
  const own = comp("raw", "20", { id: 3, method: "value_used", source: "owner_set", asOf: "2026-12-29" });
  assert.equal((await load({ comps: [comp("raw", "40"), comp("PSA 9", "60", { id: 2 }), own] }))[0].decision, "Keep raw");
});

test("a database error stops the page instead of showing an empty or partial Vault", async () => {
  for (const table of ["Card", "CardComp", "LedgerEntry", "Assumption"]) {
    fakeDb({ Card: [card({})], Assumption: FEE, [table]: { error: `${table} is down` } });
    await assert.rejects(loadCollection(NOW), new RegExp(`${table} is down`));
  }
});

test("the newest PSA count is used even when there are more than 1,000 counts", async () => {
  const pop = (asOf: string, total: number, cardId = "a") => ({ cardId, asOf, total, gem10: 1, pop9: 1, gemRate: null, source: "psa_api" });
  fakeDb({ Card: [card({})], LedgerEntry: [paid("1")], Assumption: FEE, CardPop: [pop("2026-11-01", 10), ...Array.from({ length: 999 }, () => pop("2026-11-01", 1, "b")), pop("2026-12-20", 500)] });
  assert.equal((await loadCollection(NOW)).cards[0].pop?.total, 500);
});
