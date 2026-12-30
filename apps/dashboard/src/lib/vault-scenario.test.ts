import { test } from "node:test";
import assert from "node:assert/strict";
import {
  scenarioValue, cardGain, vaultTotals, selectionTotals, totalsLabel, missingGradeValue, missingLabel, noGradeValueText,
  sortKeys, SORT_MISSING, toggleSelection, parseSelection,
  readStoredSelection, writeStoredSelection, SELECTION_KEY, SCENARIOS, type ScenarioCard, type Scenario,
} from "./vault-scenario.ts";

// Synthetic cards only.
const card = (id: string, o: Partial<ScenarioCard>): ScenarioCard =>
  ({ id, status: "raw", valueNow: 40, psa10: 300, psa9: 120, psa8: 70, cost: 20, ...o });
const A = card("a", {});
const B = card("b", { valueNow: 60, psa10: 500, psa9: 150, psa8: 90, cost: 35 });
const NO10 = card("no10", { valueNow: 25, psa10: null, psa9: 80, psa8: 50, cost: 10 });
const AT = card("at", { status: "at_grader", valueNow: 100, psa10: 900, psa9: 250, psa8: 140, cost: 130 });
const GRADED = card("g", { status: "graded", valueNow: 210, psa10: 999, psa9: 999, psa8: 999, cost: 150 });
const NOCOST = card("nc", { cost: null, valueNow: 15, psa10: 90, psa9: 40, psa8: 25 });
const NOVAL = card("nv", { valueNow: null, psa10: null, psa9: null, psa8: null, cost: 12 });
const ALL = [A, B, NO10, AT, GRADED, NOCOST, NOVAL];

// main's Vault code before V1 (regression reference); V2 removed the sealed branch (no sealed rows in the Vault).
function mainScenarioValue(c: ScenarioCard, sc: Scenario): number | null {
  if (sc === "now" || c.status === "graded") return c.valueNow;
  const v = sc === "10" ? c.psa10 : sc === "9" ? c.psa9 : c.psa8;
  return v ?? c.valueNow;
}
function mainTotals(list: ScenarioCard[], scen: Scenario) {
  let cost = 0, value = 0, withCost = 0;
  for (const c of list) {
    const v = mainScenarioValue(c, scen);
    if (v !== null) value += v;
    if (c.cost !== null) { cost += c.cost; if (v !== null) withCost += v - c.cost; }
  }
  return { cost, value, gain: withCost };
}

// V4 (Karim 2026-12-09): main's fallback to value now is gone for ungraded cards with no grade value. Everything else
// (Now, graded cards, cards that have the grade value) still equals main.
test("scenarioValue and vaultTotals equal main at Now, for graded cards and wherever the grade has a value", () => {
  for (const sc of SCENARIOS) {
    for (const c of ALL) {
      if (missingGradeValue(c, sc)) continue;
      assert.equal(scenarioValue(c, sc), mainScenarioValue(c, sc), `${c.id} @ ${sc}`);
    }
  }
  assert.deepEqual(vaultTotals(ALL, "now"), { ...mainTotals(ALL, "now"), missing: 1 });
  const full = [A, B, AT, GRADED, NOCOST];
  for (const sc of SCENARIOS) assert.deepEqual(vaultTotals(full, sc), { ...mainTotals(full, sc), missing: 0 }, `totals @ ${sc}`);
});

test("V4: an ungraded card with no value for the grade has none (no fallback to value now); graded keeps its own", () => {
  assert.equal(scenarioValue(NO10, "10"), null);
  assert.equal(scenarioValue(NO10, "9"), 80);
  assert.equal(scenarioValue(NO10, "now"), 25);
  assert.equal(scenarioValue({ ...NO10, status: "at_grader" }, "10"), null);
  assert.equal(scenarioValue(GRADED, "10"), 210);
  assert.equal(scenarioValue({ ...GRADED, psa10: null }, "10"), 210);
  assert.equal(cardGain(A, "10"), 280);
  assert.equal(cardGain(NO10, "10"), null);
  assert.equal(cardGain(NOCOST, "10"), null);
  assert.equal(cardGain(NOVAL, "10"), null);
  assert.equal(missingGradeValue(NO10, "10"), true);
  assert.equal(missingGradeValue(NO10, "9"), false);
  assert.equal(missingGradeValue(NO10, "now"), false);
  assert.equal(missingGradeValue(NOVAL, "now"), false);
  assert.equal(missingGradeValue({ ...GRADED, valueNow: null }, "10"), false);
});

test("V4: 3 cards, one with no PSA 10 value -> total of the two, 1 missing", () => {
  const t = selectionTotals(ALL, ["a", "at", "no10"], "10");
  assert.deepEqual(t, { selecting: true, count: 3, hidden: 0, value: 300 + 900, cost: 20 + 130 + 10, gain: 280 + 770, missing: 1 });
  assert.equal(missingLabel(t.missing, "10"), "1 card with no PSA 10 value");
  // Same cards at Now: all three valued, nothing missing.
  assert.deepEqual(selectionTotals(ALL, ["a", "at", "no10"], "now"), { selecting: true, count: 3, hidden: 0, value: 40 + 100 + 25, cost: 160, gain: 20 - 30 + 15, missing: 0 });
});

test("V4: missing counts every ungraded card without the grade value, never graded cards; at Now, every card with no value", () => {
  assert.equal(vaultTotals(ALL, "10").missing, 2); // no10, nv
  assert.equal(vaultTotals(ALL, "9").missing, 1); // nv
  assert.equal(vaultTotals(ALL, "now").missing, 1);
  assert.equal(vaultTotals([{ ...GRADED, valueNow: null }], "10").missing, 0);
  assert.equal(missingLabel(28, "10"), "28 cards with no PSA 10 value");
  assert.equal(missingLabel(2, "8"), "2 cards with no PSA 8 value");
  assert.equal(missingLabel(0, "10"), "");
  assert.equal(missingLabel(3, "now"), "3 cards with no value");
});

test("V4 review: only raw and at PSA cards are priced at the grade; sold and sealed keep value now, never missing", () => {
  const SOLD = card("sold", { status: "sold", valueNow: 70, psa10: null, psa9: 400, psa8: null, cost: 30 });
  const SEALED = card("sealed", { status: "sealed", valueNow: 55, psa10: null, psa9: null, psa8: null, cost: 40 });
  for (const sc of SCENARIOS) {
    assert.equal(scenarioValue(SOLD, sc), 70, `sold @ ${sc}`);
    assert.equal(scenarioValue(SEALED, sc), 55, `sealed @ ${sc}`);
    assert.equal(missingGradeValue(SOLD, sc), false);
    assert.equal(missingGradeValue(SEALED, sc), false);
  }
  assert.deepEqual(vaultTotals([SOLD, SEALED, NO10], "10"), { value: 70 + 55, cost: 30 + 40 + 10, gain: 40 + 15, missing: 1 });
});

test("V4 review: every card missing -> value 0, missing N", () => {
  const list = [NO10, NOVAL, card("x", { status: "at_grader", psa10: null })];
  assert.deepEqual(vaultTotals(list, "10"), { value: 0, cost: 10 + 12 + 20, gain: 0, missing: 3 });
  assert.equal(missingLabel(3, "10"), "3 cards with no PSA 10 value");
  assert.equal(noGradeValueText("10"), "no PSA 10 value");
  assert.ok(missingLabel(1, "9").endsWith(noGradeValueText("9")));
});

test("V4 review: Value, Gain and Upside sorts put missing cards last; Now and graded keep main's keys", () => {
  const GNV = card("gnv", { status: "graded", valueNow: null, cost: 5 });
  const list = [NO10, A, GRADED, GNV, AT, NOVAL];
  const order = (k: keyof typeof sortKeys, sc: Scenario) =>
    [...list].sort((x, y) => sortKeys[k](y, sc) - sortKeys[k](x, sc)).map((c) => c.id);
  // PSA 10: no10 and nv (missing) last under every key.
  for (const k of ["value", "gain", "upside"] as const) assert.deepEqual(order(k, "10").slice(-2).sort(), ["no10", "nv"], k);
  assert.equal(sortKeys.value(NO10, "10"), SORT_MISSING);
  assert.equal(sortKeys.upside(NO10, "10"), SORT_MISSING);
  assert.equal(sortKeys.upside(A, "10"), 260);
  assert.equal(sortKeys.gain(NO10, "10"), SORT_MISSING);
  assert.equal(sortKeys.gain(GNV, "10"), -1e9);
  // Graded with no value: main's keys (value -1, upside 0), not missing.
  assert.equal(sortKeys.value(GNV, "10"), -1);
  assert.equal(sortKeys.upside(GNV, "10"), 0);
  // Now: main's keys, nobody missing.
  assert.equal(sortKeys.upside(NO10, "now"), 0);
  assert.equal(sortKeys.upside(NOVAL, "now"), 0);
  assert.equal(sortKeys.value(NOVAL, "now"), -1);
  assert.deepEqual(order("value", "now"), ["g", "at", "a", "no10", "gnv", "nv"]);
});

test("selectionTotals: 3 cards at PSA 10 add up by hand", () => {
  const t = selectionTotals(ALL, ["a", "b", "at"], "10");
  assert.deepEqual(t, { selecting: true, count: 3, hidden: 0, value: 300 + 500 + 900, cost: 20 + 35 + 130, gain: 280 + 465 + 770, missing: 0 });
});

test("selectionTotals follows Price as for the same selection (Now/10/9/8)", () => {
  const sel = ["a", "at"];
  const want: Record<Scenario, number> = { now: 140, "10": 1200, "9": 370, "8": 210 };
  for (const sc of SCENARIOS) {
    const t = selectionTotals(ALL, sel, sc);
    assert.equal(t.value, want[sc], sc);
    assert.equal(t.cost, 150);
    assert.equal(t.gain, want[sc] - 150);
  }
});

test("selectionTotals matches the tiles: no grade value -> missing (cost still counted); graded -> value now", () => {
  const t = selectionTotals(ALL, ["no10", "g"], "10");
  assert.deepEqual(t, { selecting: true, count: 2, hidden: 0, value: 210, cost: 10 + 150, gain: 60, missing: 1 });
});

test("selectionTotals: no cost adds value only; no value adds cost only (as the Vault totals do)", () => {
  assert.deepEqual(selectionTotals(ALL, ["nc", "nv"], "9"), { selecting: true, count: 2, hidden: 0, value: 40, cost: 12, gain: 0, missing: 1 });
});

test("selectionTotals ignores unknown ids and duplicates, and is independent of the filter list", () => {
  assert.deepEqual(selectionTotals(ALL, ["a", "a", "gone"], "now"), { selecting: true, count: 1, hidden: 0, value: 40, cost: 20, gain: 20, missing: 0 });
  assert.deepEqual(selectionTotals(ALL, [], "10"), { selecting: false, count: 0, hidden: 0, value: 0, cost: 0, gain: 0, missing: 0 });
  // Selection of all cards equals the Vault totals.
  for (const sc of SCENARIOS) {
    const { count, selecting: _s, hidden: _h, ...rest } = selectionTotals(ALL, ALL.map((c) => c.id), sc);
    assert.equal(count, ALL.length);
    assert.deepEqual(rest, vaultTotals(ALL, sc));
  }
});

// V2b (Karim 2026-11-12, "work both ways filter or selected"): top bar = filter totals, or the ticked cards in the filter.
test("V2b: none ticked -> top bar totals every card in the filter", () => {
  const view = [A, B, AT];
  for (const sc of SCENARIOS) {
    const { selecting, count, hidden, ...rest } = selectionTotals(ALL, [], sc, view);
    assert.equal(selecting, false);
    assert.equal(count, 0);
    assert.equal(hidden, 0);
    assert.deepEqual(rest, vaultTotals(view, sc), sc);
  }
  // Ticks that no longer exist (sold, removed) count as none ticked.
  assert.deepEqual(selectionTotals(ALL, ["gone"], "now", view), { selecting: false, count: 0, hidden: 0, ...vaultTotals(view, "now") });
});

test("V2b: ticked cards in the filter -> only those, at the current Price as", () => {
  const view = [A, B, AT];
  assert.deepEqual(selectionTotals(ALL, ["a", "at"], "10", view), { selecting: true, count: 2, hidden: 0, value: 300 + 900, cost: 20 + 130, gain: 280 + 770, missing: 0 });
  assert.deepEqual(selectionTotals(ALL, ["a", "at"], "now", view), { selecting: true, count: 2, hidden: 0, value: 140, cost: 150, gain: -10, missing: 0 });
});

test("V2b: ticked cards hidden by the filter are not counted, only noted", () => {
  const view = [A, B, AT];
  // a in view; g and no10 hidden by the filter.
  assert.deepEqual(selectionTotals(ALL, ["a", "g", "no10"], "10", view), { selecting: true, count: 1, hidden: 2, value: 300, cost: 20, gain: 280, missing: 0 });
  // Every tick hidden: back to the filter totals (not $0), the hidden ticks still noted.
  for (const sc of SCENARIOS) {
    assert.deepEqual(selectionTotals(ALL, ["g", "no10"], sc, view), { selecting: false, count: 0, hidden: 2, ...vaultTotals(view, sc) }, sc);
  }
  assert.deepEqual(selectionTotals(ALL, ["g", "no10"], "now", view), { selecting: false, count: 0, hidden: 2, value: 40 + 60 + 100, cost: 20 + 35 + 130, gain: 20 + 25 - 30, missing: 0 });
  // Switching back to a filter that shows them counts them again (ticks are kept by the caller).
  assert.deepEqual(selectionTotals(ALL, ["a", "g", "no10"], "10", ALL), { selecting: true, count: 3, hidden: 0, value: 300 + 210, cost: 20 + 150 + 10, gain: 280 + 60, missing: 1 });
});

test("V2b: selection label keeps the Price as context", () => {
  const view = [A, B, AT];
  assert.equal(totalsLabel(selectionTotals(ALL, [], "now", view), "now"), "Value now");
  assert.equal(totalsLabel(selectionTotals(ALL, [], "9", view), "9"), "Value if PSA 9");
  assert.equal(totalsLabel(selectionTotals(ALL, ["a", "b"], "now", view), "now"), "2 selected · Value now");
  assert.equal(totalsLabel(selectionTotals(ALL, ["a", "g"], "10", view), "10"), "1 selected · Value if PSA 10");
  // Every tick hidden: filter totals, so the plain filter label.
  assert.equal(totalsLabel(selectionTotals(ALL, ["g"], "8", view), "8"), "Value if PSA 8");
});

test("toggleSelection adds and removes without mutating the input", () => {
  const s0: string[] = [];
  const s1 = toggleSelection(s0, "a");
  const s2 = toggleSelection(s1, "b");
  const s3 = toggleSelection(s2, "a");
  assert.deepEqual(s0, []);
  assert.deepEqual(s1, ["a"]);
  assert.deepEqual(s2, ["a", "b"]);
  assert.deepEqual(s3, ["b"]);
});

test("parseSelection never throws and keeps unique non-empty strings", () => {
  for (const raw of [null, "", "garbage", "{}", '{"a":1}', "42", "null"]) assert.deepEqual(parseSelection(raw), []);
  assert.deepEqual(parseSelection('["a", 1, "", null, "b", "a"]'), ["a", "b"]);
  assert.deepEqual(parseSelection(JSON.stringify(["x", "y"])), ["x", "y"]);
});

test("stored selection: round-trips, empty removes the key, missing or throwing storage is safe", () => {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  assert.equal(writeStoredSelection(store, ["a", "b"]), true);
  assert.deepEqual(readStoredSelection(store), ["a", "b"]);
  assert.equal(writeStoredSelection(store, []), true);
  assert.equal(mem.has(SELECTION_KEY), false);
  const bad = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("quota"); }, removeItem: () => { throw new Error("denied"); } };
  assert.deepEqual(readStoredSelection(bad), []);
  assert.equal(writeStoredSelection(bad, ["a"]), false);
  assert.deepEqual(readStoredSelection(null), []);
  assert.equal(writeStoredSelection(undefined, ["a"]), false);
});
