import { test } from "node:test";
import assert from "node:assert/strict";
import { serialOf, autoGradeText, popView, sharePopLabel, boardLines, toShareCard, SHARE_CTA, SHARE_PERSONAL } from "./squad.ts";

test("serial chip: only a serial or print run written in the card line", () => {
  assert.equal(serialOf("2020 TOPPS FINEST BUNDESLIGA #31 TEST PLAYER PURPLE REFRACTOR 164/250"), "164/250");
  assert.equal(serialOf("2018 TOPPS CHROME UCL #87 TEST PLAYER GOLD REFRACTOR 3/50"), "3/50");
  assert.equal(serialOf("2025-26 TOPPS CHROME SAPPHIRE #7 TEST PLAYER GOLD /50"), "/50");
  assert.equal(serialOf("2022-23 SET #X TEST GOLD 04/05"), "4/5");
  assert.equal(serialOf("2018 PANINI PRIZM WORLD CUP #54 TEST PLAYER SILVER PRIZM"), null);
  assert.equal(serialOf(""), null);
  assert.equal(serialOf(null), null);
});

test("serial chip: seasons, card numbers and impossible serials are not serials", () => {
  assert.equal(serialOf("2024/25 TOPPS CHROME UCC #9 TEST PLAYER"), null);
  assert.equal(serialOf("2024-25 TOPPS CHROME UCC 24/25 #9 TEST PLAYER"), null);
  assert.equal(serialOf("2024-2025 TOPPS CHROME UCC 24/25 #9 TEST PLAYER"), null);
  assert.equal(serialOf("2023 SET #24/25 TEST PLAYER"), null);
  assert.equal(serialOf("2023 SET TEST PLAYER 60/50"), null);
  assert.equal(serialOf("2023 SET TEST PLAYER 0/50"), null);
  assert.equal(serialOf("2023 SET TEST PLAYER GOLD/50"), null);
  assert.equal(serialOf("2024-25 SET TEST PLAYER 24/25 /99"), "/99");
  assert.equal(serialOf("2023 SET TEST PLAYER 24/25"), "24/25", "no 2024-25 season in the line: it is a serial");
});

test("serial chip: Card.printRun fills in only when the card line has no serial or print run", () => {
  assert.equal(serialOf("2025-26 SET #7 TEST PLAYER GOLD", 50), "/50");
  assert.equal(serialOf("2025-26 SET #7 TEST PLAYER GOLD 19/49", 49), "19/49", "the explicit serial is kept");
  assert.equal(serialOf("2025-26 SET #7 TEST PLAYER GOLD /25", 50), "/25", "the card line wins");
  assert.equal(serialOf("2024-25 SET 24/25 #9 TEST PLAYER", 99), "/99");
  assert.equal(serialOf(null, 10), "/10");
  for (const bad of [0, -5, 2.5, NaN, null, undefined]) assert.equal(serialOf("2025-26 SET #7 TEST PLAYER", bad as number), null);
});

test("autograph grade comes from Card.autoGrade only", () => {
  assert.equal(autoGradeText(10), "10");
  assert.equal(autoGradeText(9.5), "9.5");
  assert.equal(autoGradeText("8"), "8");
  assert.equal(autoGradeText("10.0"), "10");
  for (const none of [null, undefined, "", 0, 11, "ten", NaN, true]) assert.equal(autoGradeText(none), null);
});

const pop = (o: object) => ({ asOf: "2026-12-20", total: null, gem10: null, pop9: null, gemRate: null, source: "psa_api", ...o });

test("How rare: sentence, bar and caption from the counts that exist", () => {
  const v = popView(pop({ total: 11, gem10: 8, pop9: 3, gemRate: 0.7273 }))!;
  assert.equal(v.sentence, "PSA has graded 11. 8 are PSA 10 and 3 are PSA 9.");
  assert.deepEqual(v.segments, [{ key: "gem10", count: 8, label: "8 × PSA 10" }, { key: "pop9", count: 3, label: "3 × 9" }]);
  assert.equal(v.barLabel, "Population bar: 8 of 11 graded copies are PSA 10, 3 are PSA 9");
  assert.equal(v.caption, "73% gem. Pop report, Dec 20, 2026.");
  const rest = popView(pop({ total: 20, gem10: 1, pop9: 4 }))!;
  assert.equal(rest.sentence, "PSA has graded 20. 1 is PSA 10 and 4 are PSA 9.");
  assert.deepEqual(rest.segments.map((s) => [s.key, s.count]), [["gem10", 1], ["pop9", 4], ["other", 15]]);
  assert.equal(rest.caption, "Pop report, Dec 20, 2026.");
});

test("How rare: nulls are left out, never filled in", () => {
  assert.equal(popView(null), null);
  assert.equal(popView(pop({})), null, "a row with no count gives no block");
  const noNine = popView(pop({ total: 11, gem10: 8 }))!;
  assert.equal(noNine.sentence, "PSA has graded 11. 8 are PSA 10.");
  assert.deepEqual(noNine.segments.map((s) => [s.key, s.count]), [["gem10", 8], ["other", 3]]);
  const gemOnly = popView(pop({ gem10: 8 }))!;
  assert.equal(gemOnly.sentence, "8 are PSA 10.");
  assert.deepEqual(gemOnly.segments, [], "no total: no bar");
  const totalOnly = popView(pop({ total: 11 }))!;
  assert.equal(totalOnly.sentence, "PSA has graded 11.");
  assert.deepEqual(totalOnly.segments, []);
  assert.deepEqual(popView(pop({ total: 5, gem10: 8 }))!.segments, [], "parts above the total: no bar");
  assert.equal(popView(pop({ total: 0, gem10: 0 }))!.sentence, "PSA has graded 0. 0 are PSA 10.");
  assert.equal(popView(pop({ total: -3, gem10: 2.5, pop9: 1 }))!.sentence, "1 is PSA 9.");
});

test("How rare on an autograph card: the stored source word for word, nothing about dual grades", () => {
  const v = popView(pop({ total: 11, gem10: 8, pop9: 3, source: "PSA pop, card grade only" }), true)!;
  assert.equal(v.caption, "Pop report, Dec 20, 2026. Source: PSA pop, card grade only.");
  assert.doesNotMatch(`${v.sentence} ${v.caption} ${v.barLabel}`, /dual|both|autograph grade|auto 10/i);
  assert.equal(popView(pop({ total: 11, gem10: 8, source: "psa_api" }), false)!.caption, "Pop report, Dec 20, 2026.");
});

test("share card bar label", () => {
  assert.equal(sharePopLabel(pop({ gem10: 8 }), "PSA 10"), "One of 8 PSA 10s");
  assert.equal(sharePopLabel(pop({ gem10: 8 }), "PSA 9"), "8 × PSA 10");
  assert.equal(sharePopLabel(pop({ gem10: 1 }), "PSA 10"), "1 × PSA 10");
  assert.equal(sharePopLabel(pop({ gem10: 8 }), "PSA 10", true), "8 × PSA 10", "autograph card: no claim about this copy");
  assert.equal(sharePopLabel(pop({ gem10: 0 }), "PSA 10"), null);
  assert.equal(sharePopLabel(pop({}), "PSA 10"), null);
  assert.equal(sharePopLabel(null, "PSA 10"), null);
});

test("On the board: committed cards and sold cards only", () => {
  assert.deepEqual(boardLines({ status: "graded", committedTo: "ebay", committedRef: "https://www.example.com/itm/1" }), [{ label: "Listed on eBay", ref: "https://www.example.com/itm/1", href: "https://www.example.com/itm/1" }]);
  assert.deepEqual(boardLines({ status: "graded", committedTo: "veriswap", committedRef: "offer 12" }), [{ label: "Out on a Veriswap offer", ref: "offer 12", href: null }]);
  assert.deepEqual(boardLines({ status: "raw", committedTo: "ebay", committedRef: null }), [{ label: "Listed on eBay", ref: null, href: null }]);
  assert.deepEqual(boardLines({ status: "raw", committedTo: "ebay", committedRef: "javascript:alert(1)" })[0]!.href, null);
  assert.deepEqual(boardLines({ status: "sold", committedTo: "ebay", soldOn: "2026-12-01" }), [{ label: "Sold", ref: "Dec 1, 2026", href: null }]);
  assert.deepEqual(boardLines({ status: "sold" }), [{ label: "Sold", ref: null, href: null }]);
  assert.deepEqual(boardLines({ status: "graded" }), []);
  assert.deepEqual(boardLines({ status: "graded", committedTo: null }), []);
  assert.deepEqual(boardLines({ status: "graded", committedTo: "instagram" }), [], "an unknown value shows nothing");
});

test("share card carries no price, value, cost, cert or note, whatever the row holds", () => {
  const row = {
    id: "00000000-0000-4000-8000-000000000001", status: "graded", item: "SYNTHETIC 2022 TEST SET #1 TEST PLAYER BLUE 19/49", player: "Synthetic Nine",
    grader: "PSA", grade: "10", imagePath: "/x.png", isAuto: false, autoGrade: null, printRun: 49,
    cert: "98765432", notes: "paid $123.45", cost: 123.45, valueNow: 999.99, soldFor: 5, maxBid: 77, ledger: [{ kind: "purchase", amount: 123.45 }], comps: [{ price: 999.99 }],
  };
  const c = toShareCard(row, pop({ total: 11, gem10: 8, pop9: 3, gemRate: 0.7273 }), 9)!;
  assert.deepEqual(Object.keys(c).sort(), ["autoGrade", "cardGrade", "cardLine", "cta", "id", "imagePath", "kitNumber", "player", "pop", "serial"]);
  const json = JSON.stringify(c);
  assert.doesNotMatch(json, /\$|123\.45|999\.99|98765432|paid|cost|value|price|ledger|maxBid|soldFor|cert|notes/i);
  assert.equal(c.serial, "19/49");
  assert.equal(c.cardGrade, "PSA 10");
  assert.equal(c.autoGrade, null);
  assert.equal(c.kitNumber, 9);
  assert.deepEqual(c.pop, { label: "One of 8 PSA 10s", segments: [{ key: "gem10", count: 8, label: "8 × PSA 10" }, { key: "pop9", count: 3, label: "3 × 9" }], barLabel: "Population bar: 8 of 11 graded copies are PSA 10, 3 are PSA 9", caption: "11 graded by PSA. Pop report, Dec 20, 2026." });
});

test("share card: no pop and no kit number mean no block and no number; a sold card has no share card", () => {
  const row = { id: "x", status: "raw", item: "SYNTHETIC 2023 TEST SET #2 TEST PLAYER", player: null, grader: null, grade: null, imagePath: null };
  const c = toShareCard(row, null, null)!;
  assert.deepEqual([c.pop, c.kitNumber, c.serial, c.cardGrade, c.autoGrade, c.player], [null, null, null, "Raw", null, "Unknown"]);
  assert.equal(toShareCard(row, pop({}), 140)!.pop, null);
  assert.equal(toShareCard(row, null, 140)!.kitNumber, null);
  assert.equal(toShareCard({ ...row, status: "sold" }, null, 9), null);
  const auto = toShareCard({ ...row, grader: "PSA", grade: "10 AUTO 9", autoGrade: 10, printRun: 50, isAuto: true }, null, null)!;
  assert.deepEqual([auto.cardGrade, auto.autoGrade, auto.serial], ["PSA 10 AUTO 9", "10", "/50"], "autoGrade column, not the grade text; printRun when the line has no serial");
});

test("share card closing line: a protected card is never offered for sale or trade", () => {
  const row = { id: "x", status: "graded", item: "SYNTHETIC 2023 TEST SET #2 TEST PLAYER", player: "Synthetic Nine", grader: "PSA", grade: "10", imagePath: null };
  const open = toShareCard({ ...row, protected: false }, null, null)!;
  assert.equal(open.cta, "DM @futball_kollection to buy or trade");
  assert.equal(open.cta, SHARE_CTA);
  const kept = toShareCard({ ...row, protected: true }, null, null)!;
  assert.equal(kept.cta, "Personal collection · not for sale");
  assert.equal(kept.cta, SHARE_PERSONAL);
  assert.doesNotMatch(JSON.stringify(kept), /DM |buy|trade/i);
  for (const unset of [undefined, null]) assert.equal(toShareCard({ ...row, protected: unset }, null, null)!.cta, SHARE_CTA, "column missing or null: not protected");
  assert.equal(toShareCard({ ...row, protected: "true" as unknown as boolean }, null, null)!.cta, SHARE_CTA, "only a real true protects");
});

test("R2: when the protected flag could not be read, the share card shows no buy-or-trade line", () => {
  const row = { id: "x", status: "graded", item: "Synthetic 2024 Test #1", player: "Synthetic One", grader: "PSA", grade: "10", imagePath: null };
  assert.equal(toShareCard(row, null, null, false)?.cta, null);
  assert.equal(toShareCard({ ...row, protected: true }, null, null, false)?.cta, null);
  assert.equal(toShareCard(row, null, null)?.cta, SHARE_CTA);
});
