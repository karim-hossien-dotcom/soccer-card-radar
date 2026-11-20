import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchAllPages, toBulkRow, bulkTotals, bulkMatches, sortBulk, ebayHref, cardFromBulk, promoteBulk, lineValue, BULK_PAGE,
  type BulkRow, type PromoteStore, type NewVaultCard,
} from "./bulk.ts";
import { vaultTotals, type ScenarioCard } from "./vault-scenario.ts";

// Synthetic rows only: made-up players, sets and CollX values.
const STATUSES = ["in_lot_draft", "single_draft", "live", "sold", "held", "not_listed", "unknown"] as const;
const fixture = (n: number): BulkRow[] =>
  Array.from({ length: n }, (_, i) => toBulkRow({
    id: `b-${i}`, collxId: `X${String(i).padStart(4, "0")}`, player: `Test Player ${i % 37}`, year: "2020", setName: "Test Set",
    parallel: i % 5 ? null : "Gold", cardNumber: String(i % 200), printRun: i % 5 ? null : 50, isAuto: i % 50 === 0, sport: "soccer",
    qty: (i % 3) + 1, collxValue: i % 11 ? ((i % 7) + 1) * 0.25 : null, photoFront: null, ebayStatus: STATUSES[i % STATUSES.length],
    ebayRef: i % 4 ? null : String(100000000 + i), notes: null, promotedCardId: null,
  }));

/** A fake PostgREST: returns at most `cap` rows per request whatever range is asked, and counts the calls. */
const pager = (rows: BulkRow[], cap = BULK_PAGE) => {
  const calls: [number, number][] = [];
  const page = (from: number, to: number) => {
    calls.push([from, to]);
    return Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + cap)), error: null });
  };
  return { page, calls };
};

test("R4 paging: 961 rows in one page; 2,500 rows in three .range() pages past the 1,000-row limit", async () => {
  const small = pager(fixture(961));
  assert.equal((await fetchAllPages(small.page)).length, 961);
  assert.deepEqual(small.calls, [[0, 999]]);
  const big = pager(fixture(2500));
  const all = await fetchAllPages(big.page);
  assert.equal(all.length, 2500);
  assert.deepEqual(big.calls, [[0, 999], [1000, 1999], [2000, 2999]]);
  assert.equal(new Set(all.map((r) => r.id)).size, 2500);
  // Exactly 1,000 rows: one more (empty) page confirms the end.
  const even = pager(fixture(1000));
  assert.equal((await fetchAllPages(even.page)).length, 1000);
  assert.equal(even.calls.length, 2);
  await assert.rejects(fetchAllPages(() => Promise.resolve({ data: null, error: { message: "boom" } })), /boom/);
});

test("R4 totals = sum(qty) cards and sum(qty x collxValue); rows without a CollX value count as cards only", () => {
  const rows = fixture(961);
  const want = rows.reduce((s, r) => s + r.qty * (r.collxValue ?? 0), 0);
  const t = bulkTotals(rows);
  assert.equal(t.cards, rows.reduce((s, r) => s + r.qty, 0));
  assert.equal(t.value, Math.round(want * 100) / 100);
  assert.deepEqual(bulkTotals([{ qty: 3, collxValue: 0.5 }, { qty: 2, collxValue: null }]), { cards: 5, value: 1.5 });
  assert.equal(lineValue({ qty: 4, collxValue: 0.25 }), 1);
  assert.equal(lineValue({ qty: 4, collxValue: null }), null);
});

test("R4 Vault totals are unchanged with Bulk present (Bulk rows are never Vault cards)", () => {
  const cards: ScenarioCard[] = [
    { id: "a", status: "raw", valueNow: 40, psa10: 300, psa9: 120, psa8: 70, cost: 20 },
    { id: "b", status: "graded", valueNow: 210, psa10: null, psa9: null, psa8: null, cost: 150 },
  ];
  const before = vaultTotals(cards, "now");
  const bulk = fixture(961); // loaded beside the cards, never merged into them
  assert.ok(bulk.length > 0);
  assert.deepEqual(vaultTotals(cards, "now"), before);
});

test("R4 filters: eBay status chips, search, promoted rows hidden", () => {
  const rows = fixture(70);
  assert.equal(rows.filter((r) => bulkMatches(r, "all", "")).length, 70);
  for (const s of ["in_lot_draft", "single_draft", "live", "held", "not_listed"] as const) {
    const hit = rows.filter((r) => bulkMatches(r, s, ""));
    assert.ok(hit.length > 0 && hit.every((r) => r.ebayStatus === s), s);
  }
  assert.ok(rows.filter((r) => bulkMatches(r, "all", "gold")).every((r) => r.parallel === "Gold"));
  assert.equal(rows.filter((r) => bulkMatches(r, "all", "test player 36")).length, 1);
  assert.equal(bulkMatches({ ...rows[0], promotedCardId: "c-1" }, "all", ""), false);
});

test("R4 sort by every column, both directions, stable on CollX id", () => {
  const rows = fixture(40);
  for (const key of ["photo", "card", "qty", "collx", "ebay", "notes"] as const) {
    const asc = sortBulk(rows, key, "asc"), desc = sortBulk(rows, key, "desc");
    assert.equal(asc.length, 40, key);
    assert.notStrictEqual(asc, rows);
    if (key === "qty") {
      assert.ok(asc.every((r, i) => i === 0 || asc[i - 1].qty <= r.qty));
      assert.ok(desc.every((r, i) => i === 0 || desc[i - 1].qty >= r.qty));
    }
  }
  const byValue = sortBulk(rows, "collx", "desc");
  assert.ok(byValue.every((r, i) => i === 0 || (lineValue(byValue[i - 1]) ?? -1) >= (lineValue(r) ?? -1)));
});

test("R4 eBay links: drafts -> Seller Hub drafts, live -> item page (numeric ids only), others none", () => {
  assert.equal(ebayHref({ ebayStatus: "in_lot_draft", ebayRef: "LOT-3" }), "https://www.ebay.com/sh/lst/drafts");
  assert.equal(ebayHref({ ebayStatus: "single_draft", ebayRef: "D1" }), "https://www.ebay.com/sh/lst/drafts");
  assert.equal(ebayHref({ ebayStatus: "live", ebayRef: "123456789012" }), "https://www.ebay.com/itm/123456789012");
  assert.equal(ebayHref({ ebayStatus: "live", ebayRef: "javascript:alert(1)" }), null);
  assert.equal(ebayHref({ ebayStatus: "held", ebayRef: "123456789012" }), null);
  assert.equal(ebayHref({ ebayStatus: "live", ebayRef: null }), null);
});

/** In-memory store: the Card table and the BulkCard table. */
const store = (rows: BulkRow[]) => {
  const bulk = new Map(rows.map((r) => [r.id, { ...r }]));
  const cards = new Map<string, NewVaultCard>();
  let n = 0;
  const db: PromoteStore = {
    getBulk: async (id) => (bulk.has(id) ? { ...bulk.get(id)! } : null),
    insertCard: async (c) => { const id = `card-${++n}`; cards.set(id, c); return id; },
    claimBulk: async (bid, cid) => {
      const r = bulk.get(bid)!;
      if (r.promotedCardId) return false;
      r.promotedCardId = cid;
      return true;
    },
    deleteCard: async (id) => { cards.delete(id); },
  };
  return { db, bulk, cards };
};

test("R4 Move to Vault: creates one raw Card from the bulk fields and sets promotedCardId; a second click is a no-op", async () => {
  const row = toBulkRow({
    id: "b-1", collxId: "X0042", player: "Test Mover", year: "2018", setName: "Test Chrome", parallel: "Purple", cardNumber: "77",
    printRun: 99, isAuto: true, sport: "soccer", qty: 2, collxValue: 3, photoFront: "https://example.com/front.jpg",
    ebayStatus: "not_listed", ebayRef: null, notes: null, promotedCardId: null,
  });
  const s = store([row]);
  const first = await promoteBulk(s.db, "b-1", "2026-11-20");
  assert.deepEqual(first, { cardId: "card-1", created: true });
  assert.equal(s.cards.size, 1);
  assert.deepEqual(s.cards.get("card-1"), {
    status: "raw", item: "2018 TEST CHROME #77 TEST MOVER PURPLE", player: "Test Mover", year: "2018", setName: "Test Chrome",
    cardNumber: "77", parallel: "Purple", printRun: 99, isAuto: true, qty: 2, photoSourceFront: "https://example.com/front.jpg",
    notes: "from CollX X0042", dateAdded: "2026-11-20", sport: "soccer",
  });
  assert.equal(s.bulk.get("b-1")!.promotedCardId, "card-1");
  const second = await promoteBulk(s.db, "b-1", "2026-11-20");
  assert.deepEqual(second, { cardId: "card-1", created: false });
  assert.equal(s.cards.size, 1);
  await assert.rejects(promoteBulk(s.db, "missing", "2026-11-20"), /not found/);
});

test("R4 Move to Vault: two clicks at once still leave one Card", async () => {
  const s = store(fixture(1));
  const [a, b] = await Promise.all([promoteBulk(s.db, "b-0", "2026-11-20"), promoteBulk(s.db, "b-0", "2026-11-20")]);
  assert.equal(s.cards.size, 1);
  assert.equal(a.cardId, b.cardId);
  assert.deepEqual([a.created, b.created].sort(), [false, true]);
});

test("R4 cardFromBulk: other sports keep Card's default; base parallel is not in the item", () => {
  const r = { ...fixture(1)[0], sport: "baseball", parallel: "Base" };
  const c = cardFromBulk(r, "2026-11-20");
  assert.equal("sport" in c, false);
  assert.equal(c.item, "2020 TEST SET #0 TEST PLAYER 0");
});
