import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { compGuard, serialsIn, GRADE_LABEL_RE, type CompGuardInput, type GuardSale } from "./comp-guard.ts";

// All cards, prices, titles and sellers below are made up (the repo is public).
const NOW = "2026-11-12T12:00:00Z";
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.parse(NOW) - d * DAY).toISOString();
const day = (d: number) => ago(d).slice(0, 10);

const sale = (price: number, days: number, title: string, extra: Partial<GuardSale> = {}): GuardSale => ({
  date: ago(days),
  price,
  title,
  source: "ebay_sold",
  url: "https://example.invalid/sale",
  kept: true,
  ...extra,
});

/** A clean base raw card with 3 kept sales, median 20. */
const base = (): CompGuardInput => ({
  now: NOW,
  card: { item: "2019 Fictional Chrome Test Player #7", year: "2019", set: "Fictional Chrome", number: "7", parallel: null, printRun: null, isAuto: false, grader: null, grade: null, status: "raw" },
  proposed: { grade: "raw", price: 20, low: 18, high: 22, sampleSize: 3, source: "ebay_sold", method: "median", confidence: 3 },
  sales: [
    sale(18, 10, "2019 Fictional Chrome Test Player #7"),
    sale(20, 30, "2019 Fictional Chrome Test Player #7 RC"),
    sale(22, 60, "Test Player 2019 Fictional Chrome #7 Rookie"),
  ],
  ledger: [{ date: day(200), amount: 15, kind: "purchase" }],
  ownSellerIds: ["my-own-account"],
});

/** Same card, graded PSA 10 comp. */
const graded = (): CompGuardInput => {
  const g = base();
  g.card = { ...g.card, grader: "PSA", grade: "10", status: "graded" };
  g.proposed = { ...g.proposed, grade: "PSA 10", price: 100 };
  g.sales = [
    sale(90, 10, "2019 Fictional Chrome Test Player #7 PSA 10"),
    sale(100, 20, "2019 Fictional Chrome Test Player #7 PSA 10 GEM MINT"),
    sale(110, 40, "Test Player #7 PSA GEM MT 10 Fictional Chrome"),
  ];
  return g;
};

const codes = (inp: CompGuardInput) => compGuard(inp).errors.map((e) => e.code);
const onlyCode = (inp: CompGuardInput, code: string, saleIdx?: number) => {
  const r = compGuard(inp);
  assert.equal(r.ok, false, `expected ${code}`);
  assert.deepEqual([...new Set(r.errors.map((e) => e.code))], [code], JSON.stringify(r.errors));
  if (saleIdx !== undefined) assert.ok(r.errors.every((e) => e.sale === saleIdx), JSON.stringify(r.errors));
};

test("clean raw and graded proposals pass", () => {
  const r = compGuard(base());
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.errors, []);
  const g = compGuard(graded());
  assert.equal(g.ok, true, JSON.stringify(g.errors));
});

test("grade_label: CGC AUTH, Authentic, Altered and free text are rejected; raw / PSA 10 / BGS 9.5 pass", () => {
  for (const bad of ["CGC AUTH", "Authentic", "PSA Altered", "PSA10", "psa 10", "VGC 9", "Raw", ""]) {
    const inp = base();
    inp.proposed.grade = bad;
    assert.ok(codes(inp).includes("grade_label"), bad);
  }
  for (const ok of ["raw", "PSA 10", "BGS 9.5", "SGC 9", "CGC 8.5"]) assert.ok(GRADE_LABEL_RE.test(ok), ok);
});

test("source_forbidden: workbook_import", () => {
  const inp = base();
  inp.proposed.source = "workbook_import";
  onlyCode(inp, "source_forbidden");
});

test("no_evidence: market source with zero kept sales; estimate / owner_set / ratio_to_base are exempt", () => {
  const inp = base();
  inp.proposed.sampleSize = 0;
  inp.sales = inp.sales.map((s) => ({ ...s, kept: false, rejectReason: "parallel" }));
  onlyCode(inp, "no_evidence");
  for (const source of ["estimate", "owner_set", "ratio_to_base"]) {
    const ok = base();
    ok.proposed = { ...ok.proposed, source, method: source === "estimate" ? "proxy" : "owner", sampleSize: 1, confidence: 1 };
    ok.sales = [];
    assert.deepEqual(codes(ok), [], source);
  }
});

test("n_mismatch: sampleSize differs from kept sales", () => {
  const inp = base();
  inp.proposed.sampleSize = 5;
  onlyCode(inp, "n_mismatch");
});

test("not_median: price is not the median of kept prices (±0.01)", () => {
  const inp = base();
  inp.proposed.price = 20.02;
  onlyCode(inp, "not_median");
  const near = base();
  near.proposed.price = 20.01;
  assert.deepEqual(codes(near), []);
  const even = base();
  even.sales.pop();
  even.proposed = { ...even.proposed, sampleSize: 2, price: 19 }; // median(18, 20)
  assert.deepEqual(codes(even), []);
});

test("sale_age: kept sale over 90 days for a market comp; over 24 months for an estimate", () => {
  const inp = base();
  inp.sales[2] = sale(22, 91, "2019 Fictional Chrome Test Player #7");
  onlyCode(inp, "sale_age", 2);

  const est = base();
  est.proposed = { ...est.proposed, source: "estimate", method: "thin_blend", price: 21, confidence: 1 };
  est.sales = [sale(20, 400, "2019 Fictional Chrome Test Player #7"), sale(22, 731, "2019 Fictional Chrome Test Player #7")];
  onlyCode(est, "sale_age", 1);
  assert.ok(compGuard(est).warnings.some((w) => w.code === "no_market_12m"));
});

test("parallel_word: colour word or serial on a base card", () => {
  const inp = base();
  inp.sales[1] = sale(20, 30, "2019 Fictional Chrome Test Player #7 Purple Refractor");
  onlyCode(inp, "parallel_word", 1);
  const serial = base();
  serial.sales[1] = sale(20, 30, "2019 Fictional Chrome Test Player #7 12/99");
  onlyCode(serial, "parallel_word", 1);
});

test("parallel_word: parallel card keeps its own parallel and print run only", () => {
  const card = () => {
    const inp = base();
    inp.card = { ...inp.card, parallel: "Gold Refractor", printRun: 50 };
    inp.sales = [
      sale(18, 10, "2019 Fictional Chrome Test Player #7 Gold Refractor /50"),
      sale(20, 30, "2019 Fictional Chrome Test Player #7 Gold Refractor 07/50"),
      sale(22, 60, "2019 Fictional Chrome Test Player #7 Gold Ref #/50"),
    ];
    return inp;
  };
  assert.deepEqual(codes(card()), []);
  const rose = card();
  rose.sales[0] = sale(18, 10, "2019 Fictional Chrome Test Player #7 Rose Gold Refractor /50");
  onlyCode(rose, "parallel_word", 0);
  const run = card();
  run.sales[0] = sale(18, 10, "2019 Fictional Chrome Test Player #7 Gold Refractor /25");
  onlyCode(run, "parallel_word", 0);
});

test("serialsIn ignores four-digit season years, treats 24/25 as a serial (ambiguous)", () => {
  assert.deepEqual(serialsIn("2024/25 Fictional Set Player"), []);
  assert.deepEqual(serialsIn("Fictional Set 24/25 Player"), [25]);
  assert.deepEqual(serialsIn("Player 09/10 Gold"), [10]);
  assert.deepEqual(serialsIn("Player #/99"), [99]);
});

test("auto_mismatch: non-auto card with auto/patch title; auto card without auto word", () => {
  const inp = base();
  inp.sales[0] = sale(18, 10, "2019 Fictional Chrome Test Player #7 Auto");
  onlyCode(inp, "auto_mismatch", 0);
  const relic = base();
  relic.sales[0] = sale(18, 10, "2019 Fictional Chrome Test Player #7 Patch");
  onlyCode(relic, "auto_mismatch", 0);

  const auto = base();
  auto.card = { ...auto.card, isAuto: true };
  auto.sales = auto.sales.map((s) => ({ ...s, title: `${s.title} Autograph` }));
  assert.deepEqual(codes(auto), []);
  auto.sales[2] = sale(22, 60, "2019 Fictional Chrome Test Player #7");
  onlyCode(auto, "auto_mismatch", 2);
});

test("grade_mismatch: raw comp with a graded sale; PSA 10 comp with PSA 9, BGS, Authentic or no grade", () => {
  const raw = base();
  raw.sales[0] = sale(18, 10, "2019 Fictional Chrome Test Player #7 PSA 9");
  onlyCode(raw, "grade_mismatch", 0);

  for (const title of [
    "2019 Fictional Chrome Test Player #7 PSA 9",
    "2019 Fictional Chrome Test Player #7 BGS 10",
    "2019 Fictional Chrome Test Player #7 PSA Authentic",
    "2019 Fictional Chrome Test Player #7",
  ]) {
    const g = graded();
    g.sales[0] = sale(90, 10, title);
    onlyCode(g, "grade_mismatch", 0);
  }
});

test("grade_mismatch: a player name containing a grader's letters is not a grader", () => {
  const raw = base();
  raw.card.item = "2019 Fictional Chrome Isakov #7";
  raw.sales[0] = sale(18, 10, "2019 Fictional Chrome Isakov #7");
  assert.deepEqual(codes(raw), []);
});

test("lot: lot, bundle, x2, set of", () => {
  for (const extra of ["Lot", "Bundle", "x2", "Set of 3"]) {
    const inp = base();
    inp.sales[0] = sale(18, 10, `2019 Fictional Chrome Test Player #7 ${extra}`);
    onlyCode(inp, "lot", 0);
  }
});

test("own_sale: own seller id, or same date and price (±1%) as a ledger purchase", () => {
  const seller = base();
  seller.sales[0] = { ...seller.sales[0], seller: "My-Own-Account" };
  onlyCode(seller, "own_sale", 0);

  const led = base();
  led.ledger = [{ date: day(30), amount: 20.15, kind: "purchase" }];
  onlyCode(led, "own_sale", 1);

  const off = base();
  off.ledger = [{ date: day(30), amount: 21, kind: "purchase" }]; // 5% off
  assert.deepEqual(codes(off), []);
});

test("thin: one sale with no low/high and confidence above 2", () => {
  const inp = base();
  inp.sales = [sale(20, 10, "2019 Fictional Chrome Test Player #7")];
  inp.proposed = { ...inp.proposed, sampleSize: 1, low: null, high: null, confidence: 3 };
  onlyCode(inp, "thin");
  inp.proposed.confidence = 2;
  assert.deepEqual(codes(inp), []);
});

test("rejected sales need a rejectReason; kept sales must not have one", () => {
  const inp = base();
  inp.sales.push(sale(500, 5, "2019 Fictional Chrome Test Player #7 Gold /10", { kept: false }));
  onlyCode(inp, "reject_reason_missing", 3);
  const ok = base();
  ok.sales.push(sale(500, 5, "2019 Fictional Chrome Test Player #7 Gold /10", { kept: false, rejectReason: "parallel" }));
  assert.deepEqual(codes(ok), []); // rejected sales are not re-checked
  const kept = base();
  kept.sales[0] = { ...kept.sales[0], rejectReason: "parallel" };
  onlyCode(kept, "reject_reason_on_kept", 0);
});

test("garbage input returns errors, never throws", () => {
  for (const bad of [null, undefined, {}, { now: NOW }, { now: "x", card: {}, proposed: {}, sales: [] }]) {
    const r = compGuard(bad as unknown as CompGuardInput);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.code === "input"));
  }
});

// CLI
const BIN = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "comp-guard.ts");
const run = (args: string[]) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8" });
const writeJson = (o: unknown) => {
  const file = join(mkdtempSync(join(tmpdir(), "comp-guard-")), "in.json");
  writeFileSync(file, JSON.stringify(o));
  return file;
};

test("CLI exits 0 when ok, 1 with errors, 2 on usage or bad JSON", () => {
  const ok = run([writeJson(base())]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).ok, true);

  const bad = base();
  bad.proposed.grade = "CGC AUTH";
  const r = run([writeJson(bad)]);
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.errors[0].code, "grade_label");

  assert.equal(run([]).status, 2);
  const file = join(mkdtempSync(join(tmpdir(), "comp-guard-")), "bad.json");
  writeFileSync(file, "{nope");
  const parse = run([file]);
  assert.equal(parse.status, 2);
  assert.ok(JSON.parse(parse.stdout).error);
});

// review(PC1): false rejects and false accepts found in review. All titles are made up.
const titled = (title: string, card: Partial<CompGuardInput["card"]> = {}, grade = "raw"): CompGuardInput => {
  const inp = base();
  inp.card = { ...inp.card, ...card };
  inp.proposed = { ...inp.proposed, grade, price: 20, sampleSize: 1, low: 18, high: 22, confidence: 2 };
  inp.sales = [sale(20, 10, title)];
  return inp;
};
const T = "2019 Fictional Chrome Test Player #7";

test("review(PC1) grader labels and club nicknames with colour words are not parallels", () => {
  for (const [title, grade] of [
    [`${T} BGS 10 Black Label`, "BGS 10"],
    [`${T} Beckett Black Label 10`, "BGS 10"],
    [`${T} SGC 10 Gold Label`, "SGC 10"],
    [`${T} BGS Pristine 10`, "BGS 10"],
    [`${T} PSA 10 Gem Mint`, "PSA 10"],
    [`${T} Red Bull Salzburg`, "raw"],
    [`${T} Red Star Belgrade`, "raw"],
    [`${T} Red Devils`, "raw"],
    [`${T} Chelsea Blues`, "raw"],
    [`${T} Ghana Black Stars`, "raw"],
    [`${T} Sunderland Black Cats`, "raw"],
    [`${T} Villarreal Yellow Submarine`, "raw"],
    [`${T} Japan Blue Samurai`, "raw"],
    [`${T} Rose Bowl`, "raw"],
  ]) {
    const inp = titled(title, grade === "raw" ? {} : { grader: grade.split(" ")[0], grade: grade.split(" ")[1], status: "graded" }, grade);
    assert.deepEqual(codes(inp), [], title);
  }
});

test("review(PC1) an insert name with colour words in the card's own item is allowed; other colours are not", () => {
  const card = { item: "2019 Fictional Chrome Black Gold Test Player #BG7", number: "BG7" };
  assert.deepEqual(codes(titled("2019 Fictional Chrome Black Gold Test Player #BG7", card)), []);
  onlyCode(titled("2019 Fictional Chrome Black Gold Test Player #BG7 Red", card), "parallel_word", 0);
});

test("review(PC1) base card rejects every parallel name and spelling", () => {
  for (const w of [
    "Silver", "Purple Mojo", "Tie-Dye", "Tie Dye", "TieDye", "Zebra", "Gold", "Rose Gold Shimmer", "White", "Red Wave",
    "Multi-Color", "Multicolor", "Multi Colour", "Blue Refractor", "Refractors", "X-Fractor", "Lava", "Wave", "Gold Vinyl",
    "Copper", "Lime Green", "Sepia", "Negative Refractor", "Cracked Ice", "Laser", "Logofractor", "Rainbow Foil", "Prizms",
  ]) {
    onlyCode(titled(`${T} ${w}`), "parallel_word", 0);
  }
});

test("review(PC1) parallel card: Gold is not Rose Gold, and Rose Gold Shimmer /299 is not Gold /50", () => {
  onlyCode(titled(`${T} Gold`, { parallel: "Rose Gold Shimmer", printRun: 299 }), "parallel_word", 0);
  onlyCode(titled(`${T} Gold /50`, { parallel: "Rose Gold Shimmer", printRun: 299 }), "parallel_word", 0);
  assert.deepEqual(codes(titled(`${T} Rose Gold Shimmer /299`, { parallel: "Rose Gold Shimmer", printRun: 299 })), []);
  const g = titled(`${T} Rose Gold Shimmer /299`, { parallel: "Gold", printRun: 50 });
  onlyCode(g, "parallel_word", 0);
  assert.equal(compGuard(g).errors.length, 2); // the phrase and the serial
  assert.deepEqual(codes(titled(`${T} Gold Refractors 07/50`, { parallel: "Gold Refractor", printRun: 50 })), []);
  onlyCode(titled(`${T} Gold Wave /50`, { parallel: "Gold", printRun: 50 }), "parallel_word", 0);
  onlyCode(titled(`${T} Blue`, { parallel: "Blue Wave", printRun: null }), "parallel_word", 0);
});

test("review(PC1) parallel card with neither its name nor its print run in the title is kept with a warning", () => {
  const r = compGuard(titled(T, { parallel: "Gold", printRun: 50 }));
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.code === "parallel_unconfirmed" && w.sale === 0));
  for (const t of [`${T} Gold`, `${T} 12/50`]) {
    const ok = compGuard(titled(t, { parallel: "Gold", printRun: 50 }));
    assert.ok(!ok.warnings.some((w) => w.code === "parallel_unconfirmed"), t);
  }
  assert.ok(!compGuard(titled(T)).warnings.some((w) => w.code === "parallel_unconfirmed"), "base card");
});

test("review(PC1) serials: 1 of 1, numbered to, any /xx not the print run; seasons are not serials", () => {
  for (const t of [`${T} 1 of 1`, `${T} 07 of 10`, `${T} numbered to 25`, `${T} #'d /99`, `${T} 1/1`, `${T} #24/25`]) {
    onlyCode(titled(t, { year: "2024-25" }), "parallel_word", 0);
  }
  assert.deepEqual(serialsIn("2024/2025 Fictional Set Player"), []);
  assert.deepEqual(serialsIn("Fictional Set Player 1 of 1"), [1]);
  assert.deepEqual(serialsIn("Top Player of 2024"), []);
  assert.deepEqual(codes(titled("2024/2025 Fictional Chrome Test Player #7", { year: "2024-25" })), []);
  // "24/25" is the season when the card is 2024-25 (or Card Ladder's "2025"); for a 2019 card it stays a serial.
  assert.deepEqual(codes(titled("24/25 Fictional Chrome Test Player #7", { year: "2024-25" })), []);
  assert.deepEqual(codes(titled("24/25 Fictional Chrome Test Player #7", { year: "2025" })), []);
  onlyCode(titled("24/25 Fictional Chrome Test Player #7", { year: "2019" }), "parallel_word", 0);
  onlyCode(titled("24/25 Fictional Chrome Test Player #7 05/25", { year: "2024-25" }), "parallel_word", 0);
});

test("review(PC1) auto: non-auto rejects AU/signed/RPA; patch auto and on-card auto are different cards", () => {
  for (const w of ["AU", "Signed", "Signature", "Autographed", "RPA", "Relic", "Jersey"]) onlyCode(titled(`${T} ${w}`), "auto_mismatch", 0);
  const onCard = { isAuto: true, item: "2019 Fictional Chrome Test Player Autograph #A7", number: "A7" };
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player Autograph #A7", onCard)), []);
  onlyCode(titled("2019 Fictional Chrome Test Player #A7 RPA", onCard), "auto_mismatch", 0);
  onlyCode(titled("2019 Fictional Chrome Test Player #A7 Auto Patch", onCard), "auto_mismatch", 0);
  onlyCode(titled("2019 Fictional Chrome Test Player #A7", onCard), "auto_mismatch", 0);
  const patch = { isAuto: true, item: "2019 Fictional Chrome Test Player Auto Patch #AP7", number: "AP7" };
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player Auto Patch #AP7", patch)), []);
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player #AP7 RPA", patch)), []);
  onlyCode(titled("2019 Fictional Chrome Test Player #AP7 On Card Auto", patch), "auto_mismatch", 0);
});

test("review(PC1) grade: CGC AUTH / Authentic / Altered and PSA qualifiers are not the grade", () => {
  const psa9 = { grader: "PSA", grade: "9", status: "graded" };
  for (const t of [`${T} PSA 9 OC`, `${T} PSA 9 (ST)`, `${T} PSA 9 MK`]) onlyCode(titled(t, psa9, "PSA 9"), "grade_mismatch", 0);
  assert.deepEqual(codes(titled(`${T} PSA 9 MINT`, psa9, "PSA 9")), []);
  const cgc = { grader: "CGC", grade: "10", status: "graded" };
  for (const t of [`${T} CGC AUTH`, `${T} CGC Authentic`, `${T} CGC 10 Altered`]) onlyCode(titled(t, cgc, "CGC 10"), "grade_mismatch", 0);
  onlyCode(titled(`${T} CGC Authentic`), "grade_mismatch", 0);
});

test("review(PC1) own_sale: ledger match on the next UTC calendar day; a ledger sale stored negative", () => {
  const next = base();
  next.sales[0] = { ...next.sales[0], date: `${day(9)}T23:30:00Z` };
  next.ledger = [{ date: day(10), amount: 18, kind: "purchase" }];
  onlyCode(next, "own_sale", 0);
  const two = base();
  two.sales[0] = { ...two.sales[0], date: `${day(8)}T00:30:00Z` };
  two.ledger = [{ date: day(10), amount: 18, kind: "purchase" }];
  assert.deepEqual(codes(two), []);
  const sold = base();
  sold.ledger = [{ date: day(10), amount: -18, kind: "sale" }];
  onlyCode(sold, "own_sale", 0);
  const fee = base();
  fee.ledger = [{ date: day(10), amount: 18, kind: "shipping" }];
  assert.deepEqual(codes(fee), []);
});

test("review(PC1) not_median also checks method single", () => {
  const inp = titled(T);
  inp.proposed = { ...inp.proposed, method: "single", price: 25 };
  onlyCode(inp, "not_median");
});

// ---- PC1b: card identity, estimate signals, value_jump, method (made-up cards only) ----

test("PC1b card: number with or without hyphen / #; missing number rejects", () => {
  const r1 = { number: "R-1", item: "2019 Fictional Chrome Test Player Rookie Rush #R-1" };
  for (const t of ["2019 Fictional Chrome Test Player R-1", "2019 Fictional Chrome Test Player R1", "2019 Fictional Chrome Test Player #R1", "2019 Fictional Chrome #R-1 Test Player"]) {
    assert.deepEqual(codes(titled(t, r1)), [], t);
  }
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player #07")), []); // leading zero
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player 7 RC")), []); // bare number
  onlyCode(titled("2019 Fictional Chrome Test Player RC"), "card", 0);
  onlyCode(titled("2019 Fictional Chrome Test Player R-11", r1), "card", 0);
});

test("PC1b card: a different #nnn rejects", () => {
  onlyCode(titled("2019 Fictional Chrome Test Player #103"), "card", 0);
  onlyCode(titled("2019 Fictional Chrome Test Player #7 #103"), "card", 0);
  onlyCode(titled("2019 Fictional Chrome Test Player #R-2 7", { number: "7" }), "card", 0);
});

test("PC1b card: the number is not found inside a grade, serial or print run", () => {
  const ten = { number: "10", item: "2019 Fictional Chrome Test Player #10" };
  onlyCode(titled("2019 Fictional Chrome Test Player PSA 10", { ...ten, grader: "PSA", grade: "10", status: "graded" }, "PSA 10"), "card", 0);
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player #10 PSA 10", { ...ten, grader: "PSA", grade: "10", status: "graded" }, "PSA 10")), []);
  const gold = { ...ten, parallel: "Gold", printRun: 10 };
  onlyCode(titled("2019 Fictional Chrome Test Player Gold 07/10", gold), "card", 0);
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player #10 Gold 07/10", gold)), []);
  // "#/10" and "#'d to 10" are serials, not a card number
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player #10 Gold #/10", gold)), []);
});

test("PC1b card: another season or year rejects; the card's own season forms pass", () => {
  onlyCode(titled("2021 Fictional Chrome Test Player #7"), "card", 0); // review(PC1b): bare 2020 now needs number + set
  onlyCode(titled("2020 Other Set Test Player #7"), "card", 0);
  onlyCode(titled("2017-18 Fictional Chrome Test Player #7"), "card", 0);
  assert.deepEqual(codes(titled("2018-19 Fictional Chrome Test Player #7")), []); // single year 2019 is in the season
  assert.deepEqual(codes(titled("2019-20 Fictional Chrome Test Player #7")), []);
  const season = { year: "2024-25", item: "2024-25 Fictional Chrome Test Player #7" };
  for (const t of ["2024-25 Fictional Chrome Test Player #7", "2024/25 Fictional Chrome Test Player #7", "2024/2025 Fictional Chrome Test Player #7", "24-25 Fictional Chrome Test Player #7", "2025 Fictional Chrome Test Player #7", "Fictional Chrome Test Player #7"]) {
    assert.deepEqual(codes(titled(t, season)), [], t);
  }
  onlyCode(titled("2023-24 Fictional Chrome Test Player #7", season), "card", 0);
  onlyCode(titled("23-24 Fictional Chrome Test Player #7", season), "card", 0);
  onlyCode(titled("2025-26 Fictional Chrome Test Player #7", season), "card", 0);
  // a year in the card's own set name is not another season; no card year = no season check
  const wc = { year: "2021", set: "Fictional Cup 2022", item: "2021 Fictional Cup 2022 Test Player #7" };
  assert.deepEqual(codes(titled("2021 Fictional Cup 2022 Test Player #7", wc)), []);
  assert.deepEqual(codes(titled("2020 Fictional Chrome Test Player #7", { year: null })), []);
});

const estimate = (): CompGuardInput => {
  const e = base();
  e.proposed = { ...e.proposed, source: "estimate", method: "parallel_ratio", sampleSize: 0, low: null, high: null, price: 40, confidence: 1 };
  e.card = { ...e.card, parallel: "Gold", printRun: 50 };
  e.sales = [];
  e.signals = [
    { kind: "parallel_ratio", ratio: 2, sales: [sale(20, 30, "2019 Fictional Chrome Test Player #7"), sale(30, 400, "2018 Fictional Chrome Test Player #12 Gold /50")] },
    { kind: "grade_ratio", ratio: 0.5, grade: "PSA 10", sales: [sale(80, 50, "2019 Fictional Chrome Test Player #7 PSA 10")] },
  ];
  return e;
};

test("PC1b signals: other parallel / number / season / grade pass; only the listed checks run", () => {
  const r = compGuard(estimate());
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test("PC1b signals: auto, grade label, lot, own sale and 24-month age are checked, with signal + sale index", () => {
  const auto = estimate();
  auto.signals![0].sales[1] = sale(30, 400, "2018 Fictional Chrome Test Player Gold /50 Auto");
  onlyCode(auto, "auto_mismatch", 1);
  assert.equal(compGuard(auto).errors[0].signal, 0);

  const label = estimate();
  label.signals![1].sales[0] = sale(80, 50, "2019 Fictional Chrome Test Player #7 PSA 9 OC");
  onlyCode(label, "grade_label", 0);
  const authentic = estimate();
  authentic.signals![1].sales[0] = sale(80, 50, "2019 Fictional Chrome Test Player #7 CGC Authentic");
  onlyCode(authentic, "grade_label", 0);
  const badGrade = estimate();
  badGrade.signals![1].grade = "CGC AUTH";
  onlyCode(badGrade, "grade_label");

  const lot = estimate();
  lot.signals![0].sales[0] = sale(20, 30, "Lot of 3 2019 Fictional Chrome Test Player");
  onlyCode(lot, "lot", 0);

  const own = estimate();
  own.signals![0].sales[0] = { ...own.signals![0].sales[0], seller: "my-own-account" };
  onlyCode(own, "own_sale", 0);
  const ledger = estimate();
  ledger.ledger = [{ date: day(50), amount: 80, kind: "purchase" }];
  onlyCode(ledger, "own_sale", 0);
  assert.equal(compGuard(ledger).errors[0].signal, 1);

  const old = estimate();
  old.signals![0].sales[1] = sale(30, 731, "2018 Fictional Chrome Test Player #12 Gold /50");
  onlyCode(old, "sale_age", 1);
});

test("PC1b signals: reject bookkeeping, purchase kind, bad ratio, market comp with signals", () => {
  const rej = estimate();
  rej.signals![0].sales[1] = { ...rej.signals![0].sales[1], kept: false };
  onlyCode(rej, "reject_reason_missing", 1);
  const dropped = estimate();
  dropped.signals![0].sales[1] = { ...sale(30, 400, "2018 Fictional Chrome Lot x3"), kept: false, rejectReason: "lot" };
  assert.deepEqual(codes(dropped), []);
  const purchase = estimate();
  purchase.signals!.push({ kind: "purchase", sales: [] });
  onlyCode(purchase, "input");
  const ratio = estimate();
  ratio.signals![0].ratio = 0;
  onlyCode(ratio, "input");
  const market = base();
  market.signals = [{ kind: "proxy", sales: [] }];
  onlyCode(market, "input");
  // exact-card sales of an estimate still get the full check
  const exact = estimate();
  exact.sales = [sale(40, 100, "2019 Fictional Chrome Test Player #12 Gold /50")];
  onlyCode(exact, "card", 0);
});

test("PC1b value_jump: >50% from the previous comp of the same grade needs a reason", () => {
  const up = base();
  up.previous = { grade: "raw", price: 13 }; // 20 is +54%
  onlyCode(up, "value_jump");
  up.reason = "new parallel identified on the cert page";
  assert.deepEqual(codes(up), []);
  const down = base();
  down.previous = { grade: "raw", price: 41 }; // 20 is -51%
  onlyCode(down, "value_jump");
  const edge = base();
  edge.previous = { grade: "raw", price: 40 }; // exactly -50%: allowed
  assert.deepEqual(codes(edge), []);
  const blank = base();
  blank.previous = { grade: "raw", price: 100 };
  blank.reason = "   ";
  onlyCode(blank, "value_jump");
  const otherGrade = base();
  otherGrade.previous = { grade: "PSA 10", price: 100 };
  assert.deepEqual(codes(otherGrade), []);
});

test("PC1b method_forbidden: mean / average never; market comps median or single only", () => {
  for (const m of ["mean", "Average", "avg"]) {
    const inp = base();
    inp.proposed.method = m;
    onlyCode(inp, "method_forbidden");
  }
  const est = base();
  est.proposed = { ...est.proposed, source: "estimate", method: "mean", confidence: 1 };
  onlyCode(est, "method_forbidden");
  const other = base();
  other.proposed.method = "thin_blend";
  onlyCode(other, "method_forbidden");
  const owner = base();
  owner.proposed = { ...owner.proposed, source: "owner_set", method: "owner", sampleSize: 0 };
  owner.sales = [];
  assert.deepEqual(codes(owner), []);
});

// ---- review(PC1b): false rejects / accepts found in review (made-up cards only) ----

test("review(PC1b) one-year card: the other year of its season alone passes only with card number and set", () => {
  assert.deepEqual(codes(titled("2020 Fictional Chrome Test Player #7")), []);
  assert.deepEqual(codes(titled("2018 Fictional Chrome Test Player #7")), []);
  assert.deepEqual(codes(titled("2024 Fictional Chrome Test Player #7", { year: "2025" })), []);
  onlyCode(titled("2020 Other Set Test Player #7"), "card", 0); // set missing
  onlyCode(titled("2020 Chrome Test Player #7"), "card", 0); // only part of the set
  onlyCode(titled("2020 Fictional Chrome Test Player #7", { set: null }), "card", 0); // no set to check
  onlyCode(titled("2020 Fictional Chrome Test Player #7", { number: null }), "card", 0); // no number to check
  onlyCode(titled("2020 Fictional Chrome Test Player #7 #12"), "card", 0); // another number
  const noNum = compGuard(titled("2020 Fictional Chrome Test Player"));
  assert.equal(noNum.errors.length, 2, JSON.stringify(noNum.errors)); // number missing and the year is not excused
  onlyCode(titled("2017 Fictional Chrome Test Player #7"), "card", 0); // not adjacent
  onlyCode(titled("2021 Fictional Chrome Test Player #7"), "card", 0);
  onlyCode(titled("2023 Fictional Chrome Test Player #7", { year: "2024-25" }), "card", 0); // season cards unchanged
});

test("review(PC1b) 24/25 is a season only when it is the card's season; 24-25 is not card #24 / #25", () => {
  assert.deepEqual(codes(titled("24/25 Fictional Chrome Test Player #7", { year: "2024-25" })), []);
  onlyCode(titled("23/24 Fictional Chrome Test Player #7", { year: "2024-25" }), "parallel_word", 0);
  onlyCode(titled("25/26 Fictional Chrome Test Player #7", { year: "2024-25" }), "parallel_word", 0);
  for (const n of ["24", "25"]) {
    onlyCode(titled("24-25 Fictional Chrome Test Player", { year: "2024-25", number: n }), "card", 0);
    assert.deepEqual(codes(titled(`24-25 Fictional Chrome Test Player #${n}`, { year: "2024-25", number: n })), []);
  }
});

test("review(PC1b) a print run written after the number with a space keeps the number", () => {
  const gold = { parallel: "Gold", printRun: 25 };
  assert.deepEqual(codes(titled(`${T} /25`, gold)), []);
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player 7 /25", gold)), []);
  onlyCode(titled("2019 Fictional Chrome Test Player Gold 07/25", { ...gold, number: "25" }), "card", 0);
});

// ---- Nov 19 2026: estimates withdrawn (the CLI runs compGuardPolicy) ----
test("policy: a new estimate comp is refused with estimate_withdrawn; market comps pass through unchanged", async () => {
  const { compGuardPolicy, compGuard } = await import("./comp-guard.ts");
  const est = estimate();
  const r = compGuardPolicy(est);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === "estimate_withdrawn"));
  const market = base();
  assert.deepEqual(compGuardPolicy(market), compGuard(market));
});

// ---- PC4 (Karim, Dec 9 2026): index_adjusted and grade_multiplier are the only estimates allowed ----
const PT = "2019 Fictional Chrome Test Player #7 PSA 10";
/** PSA 10, newest exact sale 200 days ago at $100; index 50 then, 60 now -> factor 1.2, price $120. */
const indexed = (): CompGuardInput => {
  const g = graded();
  g.proposed = { grade: "PSA 10", price: 120, low: null, high: null, sampleSize: 1, source: "estimate", method: "index_adjusted", confidence: 1, indexFactor: 1.2 };
  g.sales = [sale(100, 200, PT), { ...sale(150, 30, `${PT} Auto`), kept: false, rejectReason: "auto_mismatch" }];
  g.index = { now: 60, nowDate: day(1), then: 50, thenDate: day(203) };
  return g;
};
/** PSA 10 from raw $20 x 5 = $100; no graded sale in 24 months. */
const multiplied = (): CompGuardInput => {
  const g = graded();
  g.proposed = { grade: "PSA 10", price: 100, low: null, high: null, sampleSize: 0, source: "estimate", method: "grade_multiplier", confidence: 1 };
  g.sales = [];
  g.signals = [{ kind: "grade_multiplier", grade: "raw", rawPrice: 20, rawSource: "ebay_sold", rawMethod: "median", rawCompId: 42, multiplier: 5, sales: [] }];
  g.anyGradedSale = false;
  return g;
};

test("PC4 policy: index_adjusted and grade_multiplier pass the estimate gate; every other estimate method is refused", async () => {
  const { compGuardPolicy } = await import("./comp-guard.ts");
  for (const inp of [indexed(), multiplied()]) {
    const r = compGuardPolicy(inp);
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.deepEqual(r, compGuard(inp));
  }
  for (const m of ["thin_blend", "base_move", "parallel_ratio", "proxy", ""]) {
    const e = estimate();
    e.proposed.method = m;
    assert.ok(compGuardPolicy(e).errors.some((x) => x.code === "estimate_withdrawn"), m);
  }
  // an allowed method with its own checks failing is still refused (by those checks)
  const bad = indexed();
  bad.proposed.price = 130;
  const r = compGuardPolicy(bad);
  assert.equal(r.ok, false);
  assert.ok(!r.errors.some((x) => x.code === "estimate_withdrawn"));
});

test("PC4 CLI: index_adjusted exits 0, a thin_blend estimate exits 1", () => {
  assert.equal(run([writeJson(indexed())]).status, 0);
  const tb = estimate();
  tb.proposed.method = "thin_blend";
  assert.equal(run([writeJson(tb)]).status, 1);
});

test("PC4 index_adjusted: one kept sale, older than 90 days and at most 730, sampleSize 1, confidence 1", () => {
  assert.deepEqual(codes(indexed()), []);
  const recent = indexed();
  recent.sales = [sale(100, 60, PT)];
  recent.index!.thenDate = day(61);
  onlyCode(recent, "sale_age", 0);
  const edge90 = indexed();
  edge90.sales = [sale(100, 90, PT)];
  edge90.index!.thenDate = day(90);
  onlyCode(edge90, "sale_age", 0);
  const old = indexed();
  old.sales = [sale(100, 731, PT)];
  old.index!.thenDate = day(731);
  onlyCode(old, "sale_age", 0);
  const at730 = indexed();
  at730.sales = [sale(100, 730, PT)];
  at730.index!.thenDate = day(731);
  assert.deepEqual(codes(at730), []);
  const two = indexed();
  two.sales.push(sale(90, 300, PT));
  onlyCode(two, "index_adjusted");
  const none = indexed();
  none.sales = [];
  onlyCode(none, "index_adjusted");
  const n = indexed();
  n.proposed.sampleSize = 2;
  onlyCode(n, "index_adjusted");
  const conf = indexed();
  conf.proposed.confidence = 2;
  onlyCode(conf, "index_adjusted");
  const sig = indexed();
  sig.signals = [{ kind: "proxy", sales: [] }];
  onlyCode(sig, "index_adjusted");
  // the kept sale still gets the full exact-card check
  const other = indexed();
  other.sales = [sale(100, 200, "2019 Fictional Chrome Test Player #7 PSA 9")];
  onlyCode(other, "grade_mismatch", 0);
});

test("PC4 index_adjusted: indexFactor required, recomputed from the index evidence, price = sale x factor within 1 cent", () => {
  for (const f of [undefined, null, 0, -1, Number.NaN]) {
    const inp = indexed();
    inp.proposed.indexFactor = f as number;
    onlyCode(inp, "index_adjusted");
  }
  const noIx = indexed();
  noIx.index = null;
  onlyCode(noIx, "index_adjusted");
  const badIx = indexed();
  badIx.index = { ...badIx.index!, then: 0 };
  onlyCode(badIx, "index_adjusted");
  const badDate = indexed();
  badDate.index = { ...badDate.index!, nowDate: "not a date" };
  onlyCode(badDate, "index_adjusted");
  const future = indexed();
  future.index = { ...future.index!, nowDate: day(-5) };
  onlyCode(future, "index_adjusted");
  const thenAfter = indexed();
  thenAfter.index = { ...thenAfter.index!, thenDate: day(150) }; // after the sale (200 days ago)
  onlyCode(thenAfter, "index_adjusted");
  const nowBefore = indexed();
  nowBefore.index = { ...nowBefore.index!, nowDate: day(250) };
  onlyCode(nowBefore, "index_adjusted");
  const sameDay = indexed();
  sameDay.index = { ...sameDay.index!, thenDate: day(200) };
  assert.deepEqual(codes(sameDay), []);
  // factor must match index now / then
  const mismatch = indexed();
  mismatch.proposed = { ...mismatch.proposed, indexFactor: 1.3, price: 130 };
  onlyCode(mismatch, "index_adjusted");
  // price within 1 cent of sale x factor
  const cent = indexed();
  cent.proposed.price = 120.01;
  assert.deepEqual(codes(cent), []);
  const off = indexed();
  off.proposed.price = 120.02;
  onlyCode(off, "index_adjusted");
  // index fell: value falls too
  const down = indexed();
  down.index = { ...down.index!, now: 40 };
  down.proposed = { ...down.proposed, indexFactor: 0.8, price: 80 };
  assert.deepEqual(codes(down), []);
});

test("PC4 grade_multiplier: price = rawPrice x approved multiplier; config PSA 10 = 5, PSA 9 = 2, other grades refused", async () => {
  const { GRADE_MULTIPLIERS } = await import("./comp-guard.ts");
  assert.deepEqual({ ...GRADE_MULTIPLIERS }, { "PSA 10": 5, "PSA 9": 2 });
  assert.ok(Object.isFrozen(GRADE_MULTIPLIERS));
  assert.deepEqual(codes(multiplied()), []);
  const nine = multiplied();
  nine.proposed = { ...nine.proposed, grade: "PSA 9", price: 40 };
  nine.signals![0].multiplier = 2;
  assert.deepEqual(codes(nine), []);
  const notConfig = multiplied();
  notConfig.signals![0].multiplier = 4;
  notConfig.proposed.price = 80;
  onlyCode(notConfig, "grade_multiplier");
  for (const gr of ["PSA 8", "BGS 9.5", "SGC 10"]) {
    const inp = multiplied();
    inp.proposed.grade = gr;
    onlyCode(inp, "grade_multiplier");
  }
  const raw = multiplied();
  raw.proposed.grade = "raw";
  onlyCode(raw, "grade_multiplier");
  const cent = multiplied();
  cent.proposed.price = 100.01;
  assert.deepEqual(codes(cent), []);
  const off = multiplied();
  off.proposed.price = 100.02;
  onlyCode(off, "grade_multiplier");
});

test("PC4 grade_multiplier: signal shape; the raw input is the current raw comp, never an estimate", () => {
  const noSig = multiplied();
  noSig.signals = [];
  onlyCode(noSig, "grade_multiplier");
  const twoSig = multiplied();
  twoSig.signals!.push({ ...twoSig.signals![0] });
  onlyCode(twoSig, "grade_multiplier");
  const wrongKind = multiplied();
  wrongKind.signals![0].kind = "grade_ratio";
  onlyCode(wrongKind, "grade_multiplier");
  for (const k of ["rawPrice", "multiplier"] as const) {
    for (const v of [undefined, 0, -5]) {
      const inp = multiplied();
      inp.signals![0][k] = v as number;
      onlyCode(inp, "grade_multiplier");
    }
  }
  const sigGrade = multiplied();
  sigGrade.signals![0].grade = "PSA 9";
  onlyCode(sigGrade, "grade_multiplier");
  for (const m of [undefined, "index_adjusted", "grade_multiplier"]) {
    const inp = multiplied();
    inp.signals![0].rawMethod = m;
    onlyCode(inp, "grade_multiplier");
  }
  // M6: rawCompId required
  for (const id of [undefined, null, 0, 1.5]) {
    const inp = multiplied();
    inp.signals![0].rawCompId = id as number;
    onlyCode(inp, "grade_multiplier");
  }
});

test("PC4 grade_multiplier: anyGradedSale true refused, missing or not boolean refused (fail closed); no exact graded sales", () => {
  const has = multiplied();
  has.anyGradedSale = true;
  onlyCode(has, "graded_sale_exists");
  for (const v of [undefined, null, "false", 0]) {
    const inp = multiplied();
    (inp as { anyGradedSale?: unknown }).anyGradedSale = v;
    onlyCode(inp, "grade_multiplier");
  }
  const withSale = multiplied();
  withSale.sales = [sale(100, 200, PT)];
  assert.ok(codes(withSale).includes("grade_multiplier"));
  assert.ok(codes(withSale).includes("graded_sale_exists"));
  // the flag only gates grade_multiplier: a market comp or index_adjusted ignores it
  const market = graded();
  market.anyGradedSale = false;
  assert.deepEqual(codes(market), []);
});

// ---- PC4 checker fixes (I1-I5, M1-M4, M6) ----
test("PC4 I1: a sale rejected as sale_age must be older than the limit (90 market, 730 estimates)", () => {
  const market = base();
  market.sales.push({ ...sale(25, 50, T), kept: false, rejectReason: "sale_age" });
  onlyCode(market, "reject_reason_wrong", 3);
  const marketOld = base();
  marketOld.sales.push({ ...sale(25, 120, T), kept: false, rejectReason: "sale_age" });
  assert.deepEqual(codes(marketOld), []);
  // index_adjusted: a newer sale (inside 730 days) cannot be dropped as "too old" to use an older one
  const hidden = indexed();
  hidden.sales.push({ ...sale(130, 150, PT), kept: false, rejectReason: "sale_age" });
  onlyCode(hidden, "reject_reason_wrong", 2);
  const reallyOld = indexed();
  reallyOld.sales.push({ ...sale(130, 800, PT), kept: false, rejectReason: "sale_age" });
  assert.deepEqual(codes(reallyOld), []);
  // re-check 2: an exact sale older than the kept one (inside 730 days) may be recorded as sale_age
  const olderThanKept = indexed();
  olderThanKept.sales.push({ ...sale(95, 400, PT), kept: false, rejectReason: "sale_age" });
  assert.deepEqual(codes(olderThanKept), []);
  const within90 = indexed();
  within90.sales.push({ ...sale(130, 20, PT), kept: false, rejectReason: "sale_age" });
  onlyCode(within90, "reject_reason_wrong", 2);
});

test("PC4 I1: grade_multiplier refused when the input holds a graded sale in 24 months, unless rejected as not this card", () => {
  for (const title of [PT, "2019 Fictional Chrome Test Player #7 BGS 9.5", "2019 Fictional Chrome Test Player #7 SGC 9", "2019 Fictional Chrome Test Player #7 CGC 8"]) {
    const inp = multiplied();
    inp.sales = [{ ...sale(100, 300, title), kept: false, rejectReason: "grade_mismatch" }];
    onlyCode(inp, "graded_sale_exists", 0);
  }
  const inSignal = multiplied();
  inSignal.signals![0].sales = [{ ...sale(100, 300, PT), kept: false, rejectReason: "unclear" }];
  onlyCode(inSignal, "graded_sale_exists", 0);
  for (const why of ["card", "parallel_word", "auto_mismatch", "lot", "own_sale"]) {
    const inp = multiplied();
    inp.sales = [{ ...sale(100, 300, PT), kept: false, rejectReason: why }];
    assert.deepEqual(codes(inp), [], why);
  }
  const old = multiplied();
  old.sales = [{ ...sale(100, 731, PT), kept: false, rejectReason: "sale_age" }];
  assert.deepEqual(codes(old), []);
  const rawSale = multiplied();
  rawSale.sales = [{ ...sale(20, 100, T), kept: false, rejectReason: "grade_mismatch" }];
  assert.deepEqual(codes(rawSale), []);
});

test("PC4 I2: index now within 7 days of now; index then on or before the sale and at most 31 days before it", () => {
  const now7 = indexed();
  now7.index!.nowDate = day(7);
  assert.deepEqual(codes(now7), []);
  const now8 = indexed();
  now8.index!.nowDate = day(8);
  onlyCode(now8, "index_adjusted");
  const gap31 = indexed();
  gap31.index!.thenDate = day(231); // sale 200 days ago
  assert.deepEqual(codes(gap31), []);
  const gap32 = indexed();
  gap32.index!.thenDate = day(232);
  onlyCode(gap32, "index_adjusted");
});

test("PC4 I3: an index factor outside 1/3 to 3 needs a reason", () => {
  const high = indexed();
  high.index = { ...high.index!, now: 155, then: 50 };
  high.proposed = { ...high.proposed, indexFactor: 3.1, price: 310 };
  onlyCode(high, "index_adjusted");
  high.reason = "player index tripled after the transfer";
  assert.deepEqual(codes(high), []);
  const low = indexed();
  low.index = { ...low.index!, now: 15, then: 50 };
  low.proposed = { ...low.proposed, indexFactor: 0.3, price: 30 };
  onlyCode(low, "index_adjusted");
  const at3 = indexed();
  at3.index = { ...at3.index!, now: 150, then: 50 };
  at3.proposed = { ...at3.proposed, indexFactor: 3, price: 300 };
  assert.deepEqual(codes(at3), []);
});

test("PC4 I4: the raw input is a sale median/single or an owner value; source and method case-insensitive", () => {
  for (const [src, m] of [["ebay", "median"], ["EBAY_SOLD", "Single"], ["cardladder", "median"], ["cardladder_sales", "single"], ["psa_apr", "MEDIAN"], ["owner_set", "owner"], ["Ratio_To_Base", "ratio"]]) {
    const inp = multiplied();
    inp.signals![0] = { ...inp.signals![0], rawSource: src, rawMethod: m };
    assert.deepEqual(codes(inp), [], `${src} ${m}`);
  }
  for (const [src, m] of [["Estimate", "median"], ["workbook_import", "median"], ["cardladder_value", "median"], ["ebay", "mean"], ["ebay", "thin_blend"], ["cardladder_manual", "median"], [undefined, "median"], ["ebay", undefined]]) {
    const inp = multiplied();
    inp.signals![0] = { ...inp.signals![0], rawSource: src, rawMethod: m };
    onlyCode(inp, "grade_multiplier");
  }
});

test("PC7: the raw input may be an index_adjusted raw estimate; other estimate methods, workbook and CL values refused", async () => {
  const { compGuardPolicy } = await import("./comp-guard.ts");
  for (const [src, m] of [["estimate", "index_adjusted"], ["Estimate", "Index_Adjusted"]]) {
    const inp = multiplied();
    inp.signals![0] = { ...inp.signals![0], rawSource: src, rawMethod: m };
    assert.deepEqual(codes(inp), [], `${src} ${m}`);
    assert.equal(compGuardPolicy(inp).ok, true, `${src} ${m}`);
  }
  for (const [src, m] of [["estimate", "grade_multiplier"], ["estimate", "thin_blend"], ["estimate", "base_move"], ["estimate", "parallel_ratio"],
    ["estimate", ""], ["ebay_sold", "index_adjusted"], ["workbook_import", "index_adjusted"], ["cardladder_value", "index_adjusted"],
    ["workbook_import", "median"], ["cardladder_value", "median"]]) {
    const inp = multiplied();
    inp.signals![0] = { ...inp.signals![0], rawSource: src, rawMethod: m };
    onlyCode(inp, "grade_multiplier");
  }
  // The price rule is unchanged: index-adjusted raw $24 x 5 = $120.
  const ok = multiplied();
  ok.signals![0] = { ...ok.signals![0], rawSource: "estimate", rawMethod: "index_adjusted", rawPrice: 24 };
  ok.proposed = { ...ok.proposed, price: 120 };
  assert.deepEqual(codes(ok), []);
  ok.proposed = { ...ok.proposed, price: 100 };
  onlyCode(ok, "grade_multiplier");
});

test("PC4 M1/M2: grade_multiplier sampleSize 0, confidence 1, no range; index_adjusted no range or low = high = price", () => {
  for (const patch of [{ sampleSize: 1 }, { confidence: 2 }, { low: 90 }, { high: 110 }]) {
    const inp = multiplied();
    inp.proposed = { ...inp.proposed, ...patch };
    onlyCode(inp, "grade_multiplier");
  }
  const flat = indexed();
  flat.proposed = { ...flat.proposed, low: 120, high: 120 };
  assert.deepEqual(codes(flat), []);
  for (const patch of [{ low: 100, high: 140 }, { low: 120 }, { high: 120 }]) {
    const inp = indexed();
    inp.proposed = { ...inp.proposed, ...patch };
    onlyCode(inp, "index_adjusted");
  }
});

test("PC4 M3: index factor tolerance is relative (1e-4)", () => {
  // now/then = 20 exactly; 20.001 is 5e-5 off (relative) -> ok; 20.003 is 1.5e-4 off -> refused
  const big = indexed();
  big.reason = "fixture: large index move";
  big.index = { ...big.index!, now: 1000, then: 50 };
  big.proposed = { ...big.proposed, indexFactor: 20.001, price: 2000.1 };
  assert.deepEqual(codes(big), []);
  big.proposed = { ...big.proposed, indexFactor: 20.003, price: 2000.3 };
  onlyCode(big, "index_adjusted");
  // small factor: 0.5 vs 0.50004 is 8e-5 relative -> ok
  const small = indexed();
  small.index = { ...small.index!, now: 25, then: 50 };
  small.proposed = { ...small.proposed, indexFactor: 0.50004, price: 50 };
  assert.deepEqual(codes(small), []);
});

test("PC4 M4: index_adjusted on a sale older than 12 months has no 'no market' warning", () => {
  const inp = indexed();
  inp.sales = [sale(100, 500, PT)];
  inp.index!.thenDate = day(505);
  const r = compGuard(inp);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.ok(!r.warnings.some((w) => w.code === "no_market_12m"));
});

// ---- PC4 re-check fixes ----
test("PC4 re-check 3: an estimate is refused while the previous comp of the grade is a real-sale comp with a sale in 90 days", () => {
  for (const make of [indexed, multiplied]) {
    const recent = make();
    recent.previous = { grade: "PSA 10", price: 110, date: day(5), source: "EBAY", method: "median", newestSaleDate: day(60) };
    assert.ok(codes(recent).includes("previous_market"), make.name);
    const edge = make();
    edge.previous = { grade: "PSA 10", price: 110, date: day(5), source: "cardladder", method: "single", newestSaleDate: day(90) };
    assert.ok(codes(edge).includes("previous_market"), make.name);
    const old = make();
    old.previous = { grade: "PSA 10", price: 110, date: day(5), source: "ebay", method: "median", newestSaleDate: day(91) };
    assert.ok(!codes(old).includes("previous_market"), make.name);
    for (const p of [
      { source: "owner_set", method: "owner" }, { source: "workbook_import", method: "median" }, { source: "estimate", method: "index_adjusted" },
    ]) {
      const inp = make();
      inp.previous = { grade: "PSA 10", price: 110, date: day(5), newestSaleDate: day(30), ...p };
      assert.ok(!codes(inp).includes("previous_market"), JSON.stringify(p));
    }
    // re-check 4/2: no newestSaleDate -> the comp's own date bounds its sales
    for (const d of [null, undefined, "not a date"]) {
      const recentComp = make();
      recentComp.previous = { grade: "PSA 10", price: 110, date: day(5), source: "ebay_sold", method: "Single", newestSaleDate: d as string };
      assert.deepEqual([...new Set(codes(recentComp))], ["previous_market"], `${make.name} ${d}`);
      const oldComp = make();
      oldComp.previous = { grade: "PSA 10", price: 110, date: day(120), source: "ebay_sold", method: "Single", newestSaleDate: d as string };
      assert.deepEqual(codes(oldComp), [], `${make.name} ${d}`);
      const noDates = make();
      noDates.previous = { grade: "PSA 10", price: 110, date: null, source: "ebay_sold", method: "Single", newestSaleDate: d as string };
      assert.deepEqual([...new Set(codes(noDates))], ["input"], `${make.name} ${d}`);
    }
    // newestSaleDate wins over the comp date when given
    const bothDates = make();
    bothDates.previous = { grade: "PSA 10", price: 110, date: day(5), source: "ebay", method: "median", newestSaleDate: day(100) };
    assert.deepEqual(codes(bothDates), []);
    // re-check 4/1: an estimate's previous needs source and method
    for (const p of [{ source: undefined, method: "median" }, { source: "ebay", method: undefined }, { source: " ", method: "median" }, { source: null, method: null }]) {
      const inp = make();
      inp.previous = { grade: "PSA 10", price: 110, date: day(200), ...p } as CompGuardInput["previous"];
      assert.deepEqual([...new Set(codes(inp))], ["input"], `${make.name} ${JSON.stringify(p)}`);
    }
    const ownerNoDate = make();
    ownerNoDate.previous = { grade: "PSA 10", price: 110, date: day(5), source: "owner_set", method: "owner" };
    assert.ok(!codes(ownerNoDate).includes("input"));
    const otherGrade = make();
    otherGrade.previous = { grade: "PSA 9", price: 50, date: day(5), source: "ebay", method: "median", newestSaleDate: day(10) };
    assert.ok(!codes(otherGrade).includes("previous_market"));
  }
  // market comps are not affected
  const market = graded();
  market.previous = { grade: "PSA 10", price: 100, source: "ebay", method: "median", newestSaleDate: day(10) };
  assert.deepEqual(codes(market), []);
});

test("PC4 re-check 5: the 1/3-3 factor range uses the same relative 1e-4 tolerance", () => {
  const justOver = indexed();
  justOver.index = { ...justOver.index!, now: 300.02, then: 100 };
  justOver.proposed = { ...justOver.proposed, indexFactor: 3.0002, price: 300.02 };
  assert.deepEqual(codes(justOver), []); // 3.0002 is 6.7e-5 above 3
  const over = indexed();
  over.index = { ...over.index!, now: 300.06, then: 100 };
  over.proposed = { ...over.proposed, indexFactor: 3.0006, price: 300.06 };
  onlyCode(over, "index_adjusted");
  const justUnder = indexed();
  justUnder.index = { ...justUnder.index!, now: 33330, then: 100000 };
  justUnder.proposed = { ...justUnder.proposed, indexFactor: 0.3333, price: 33.33 };
  assert.deepEqual(codes(justUnder), []); // 0.3333 is 1e-5 relative below 1/3
  const under = indexed();
  under.index = { ...under.index!, now: 33300, then: 100000 };
  under.proposed = { ...under.proposed, indexFactor: 0.333, price: 33.3 };
  onlyCode(under, "index_adjusted");
});

// PC6 (Karim, Dec 9 2026): number implied by the checklist; Optic / Prizm parallel alias. Made-up cards and names.
const FF = "2019 Fictional Chrome Flash Fever Sam Delavert";
const implied = (title: string, card: Partial<CompGuardInput["card"]> = {}, grade = "raw"): CompGuardInput =>
  titled(title, {
    item: "2019 Fictional Chrome Flash Fever Sam Délavert FF-7",
    set: "Fictional Chrome Flash Fever",
    number: "FF-7",
    player: "Sam Délavert",
    numberImplied: true,
    otherSetWords: ["Fictional Other Insert"],
    ...card,
  }, grade);
const warns = (inp: CompGuardInput) => compGuard(inp).warnings.map((w) => w.code);

test("PC6 1: without numberImplied a title with no number, or #7 for FF-7, is still refused", () => {
  for (const flag of [undefined, null, false]) {
    onlyCode(implied(FF, { numberImplied: flag }), "card", 0);
    onlyCode(implied(`${FF} #7`, { numberImplied: flag }), "card", 0);
    assert.ok(!warns(implied(FF, { numberImplied: flag })).includes("number_implied"));
  }
});

test("PC6 2: numberImplied, set words and surname shown, no number -> kept with warning number_implied", () => {
  const r = compGuard(implied(FF));
  assert.deepEqual(r.errors, []);
  const w = r.warnings.filter((x) => x.code === "number_implied");
  assert.equal(w.length, 1);
  assert.equal(w[0].sale, 0);
  // Case and accents of the surname do not matter; word order does not either.
  assert.deepEqual(codes(implied("Sam DÉLAVERT Flash Fever 2019 Fictional Chrome")), []);
  assert.deepEqual(codes(implied(FF, { player: "Sam Delavert Jr." })), []);
  assert.deepEqual(codes(implied(`${FF.replace("Sam Delavert", "Kai Ødegård")}`, { player: "Kai Ødegård" })), []);
  assert.deepEqual(codes(implied(`${FF.replace("Sam Delavert", "Kai Odegard")}`, { player: "Kai Ødegård" })), []);
});

test("PC6 3: numberImplied still needs every set word and the player's surname", () => {
  onlyCode(implied("2019 Fictional Chrome Sam Delavert"), "card", 0); // no "Flash Fever"
  onlyCode(implied("2019 Fictional Flash Fever Sam Delavert"), "card", 0); // no "Chrome"
  onlyCode(implied(FF, { set: null }), "card", 0); // no set to match
  onlyCode(implied(FF, { player: null }), "card", 0); // player missing
  onlyCode(implied(FF, { player: "Sam Other" }), "card", 0); // another surname
  onlyCode(implied("2019 Fictional Chrome Flash Fever Sam Delaverte"), "card", 0); // whole word only
  // A title that shows the number needs neither (unchanged behaviour).
  assert.deepEqual(codes(implied("2019 Fictional Chrome FF-7", { player: null })), []);
});

test("PC6 4: other numbers are refused; #7 for FF-7 is the number without its prefix", () => {
  for (const n of ["#7", "#07"]) {
    assert.deepEqual(codes(implied(`${FF} ${n}`)), [], n);
    assert.ok(warns(implied(`${FF} ${n}`)).includes("number_implied"), n);
  }
  for (const n of ["#FF-7", "FF7", "#FF7", "FF-07"]) {
    assert.deepEqual(codes(implied(`${FF} ${n}`)), [], n);
    assert.ok(!warns(implied(`${FF} ${n}`)).includes("number_implied"), n);
  }
  for (const n of ["#8", "#17", "#70", "#FF-8", "#BG7", "#RC7"]) onlyCode(implied(`${FF} ${n}`), "card", 0);
  // A number with no digits accepts no digits-only number.
  onlyCode(implied(`${FF} #7`, { number: "TC-KM", item: "2019 Fictional Chrome Flash Fever Sam Délavert TC-KM" }), "card", 0);
  // A plain number card: #8 is another card.
  onlyCode(implied(`${FF} #8`, { number: "7", item: "2019 Fictional Chrome Flash Fever Sam Délavert #7" }), "card", 0);
  assert.deepEqual(codes(implied(FF, { number: "7", item: "2019 Fictional Chrome Flash Fever Sam Délavert #7" })), []);
});

test("PC6 5: numberImplied does not loosen seasons or years", () => {
  onlyCode(implied("2021 Fictional Chrome Flash Fever Sam Delavert"), "card", 0);
  // Adjacent year needs the number really shown.
  onlyCode(implied("2018 Fictional Chrome Flash Fever Sam Delavert"), "card", 0);
  onlyCode(implied("2018 Fictional Chrome Flash Fever Sam Delavert #7"), "card", 0);
  assert.deepEqual(codes(implied("2018 Fictional Chrome Flash Fever Sam Delavert FF-7")), []);
  onlyCode(implied("2018-19 Fictional Chrome Flash Fever Sam Delavert", { year: "2019-20" }), "card", 0);
  assert.deepEqual(codes(implied("2019-20 Fictional Chrome Flash Fever Sam Delavert", { year: "2019-20" })), []);
});

test("PC6 6: numberImplied keeps every other sale check", () => {
  onlyCode(implied(`${FF} Gold`), "parallel_word", 0);
  onlyCode(implied(`${FF} /99`), "parallel_word", 0);
  onlyCode(implied(`${FF} Auto`), "auto_mismatch", 0);
  onlyCode(implied(`${FF} Patch`), "auto_mismatch", 0);
  onlyCode(implied(`${FF} PSA 9`), "grade_mismatch", 0);
  onlyCode(implied(`${FF} Lot`), "lot", 0);
  const own = implied(FF);
  own.sales[0].seller = "my-own-account";
  onlyCode(own, "own_sale", 0);
  const ledger = implied(FF);
  ledger.ledger = [{ date: day(10), amount: 20, kind: "purchase" }];
  onlyCode(ledger, "own_sale", 0);
  const old = implied(FF);
  old.sales = [sale(20, 100, FF)];
  onlyCode(old, "sale_age", 0);
  const g = implied(`${FF} PSA 10`, { grader: "PSA", grade: "10", status: "graded" }, "PSA 10");
  assert.deepEqual(codes(g), []);
  onlyCode(implied(FF, { grader: "PSA", grade: "10", status: "graded" }, "PSA 10"), "grade_mismatch", 0);
});

test("PC6 7: 'Prizm' is part of an Optic / Prizm-family parallel named in the title", () => {
  const optic = { item: "2019 Fictional Optic Sam Délavert #7", set: "Fictional Optic", number: "7", player: "Sam Délavert" };
  const O = "2019 Fictional Optic Sam Delavert #7";
  assert.deepEqual(codes(titled(`${O} Argyle Prizm`, { ...optic, parallel: "Optic Argyle" })), []);
  assert.deepEqual(codes(titled(`${O} Argyle Prizms`, { ...optic, parallel: "Argyle" })), []); // family from the set
  assert.ok(!warns(titled(`${O} Argyle Prizm`, { ...optic, parallel: "Optic Argyle" })).includes("parallel_unconfirmed"));
  onlyCode(titled(`${O} Red Argyle Prizm`, { ...optic, parallel: "Optic Argyle" }), "parallel_word", 0);
  onlyCode(titled(`${O} Prizm`, { ...optic, parallel: "Optic Argyle" }), "parallel_word", 0); // name not in title
  // Base Optic card: Prizm and Argyle are parallels.
  onlyCode(titled(`${O} Prizm`, { ...optic, parallel: null }), "parallel_word", 0);
  onlyCode(titled(`${O} Argyle`, { ...optic, parallel: null }), "parallel_word", 0);
  // Not Optic / Prizm family: no alias.
  onlyCode(titled(`${T} Argyle Prizm`, { parallel: "Argyle" }), "parallel_word", 0);
  // Base Chrome card now refuses Argyle.
  onlyCode(titled(`${T} Argyle`), "parallel_word", 0);
});

test("PC6 nameTokens", async () => {
  const { nameTokens } = await import("./comp-guard.ts");
  assert.deepEqual(nameTokens("Sam Délavert"), ["sam", "delavert"]);
  assert.deepEqual(nameTokens("Sam Delavert Jr."), ["sam", "delavert"]);
  assert.deepEqual(nameTokens("Vin Fictivo Junior"), ["vin", "fictivo"]);
  assert.deepEqual(nameTokens("Ann Lee-Stone"), ["ann", "lee", "stone"]);
  assert.deepEqual(nameTokens("Pedrito"), ["pedrito"]);
  assert.deepEqual(nameTokens(null), []);
});

// PC6 checker fixes (Dec 9 2026). Made-up cards; the shapes follow the checker's real-card probes.
const S25 = { year: "2025-26", set: "Fictional Finest Premier League", number: "18", item: "2025-26 Fictional Finest Sam Délavert #18" };

test("PC6 fix 1: with the number implied, another insert or edition word refuses the title", () => {
  const ok = "2025-26 Fictional Finest Premier League Sam Delavert";
  assert.deepEqual(codes(implied(ok, S25)), []);
  for (const w of ["Swerve", "Japan Edition", "Future Stars", "Rookie Design Variation", "Variation", "8-Bit", "Chrome", "World Cup"]) {
    onlyCode(implied(`${ok} ${w}`, S25), "card", 0);
  }
  // A word of the card's own set / item / parallel is not another insert.
  const swerve = { ...S25, set: "Fictional Finest Premier League Swerve", number: "SV-28" };
  assert.deepEqual(codes(implied(`${ok} Swerve`, swerve)), []);
  // The checklist's own insert names (card.otherSetWords).
  onlyCode(implied(`${ok} Night Shift`, { ...S25, otherSetWords: ["Night Shift"] }), "card", 0);
  assert.deepEqual(codes(implied(`${ok} Night Shift`, { ...S25, set: "Fictional Finest Premier League Night Shift", otherSetWords: ["Night Shift"] })), []);
  onlyCode(implied(ok, { ...S25, otherSetWords: "Night Shift" as unknown as string[] }), "input");
  // Without the flag the insert list is not applied (the number decides, as before).
  assert.deepEqual(codes(implied(`${ok} Swerve #18`, { ...S25, numberImplied: false })), []);
  // Optic Argyle: "Prizm" is part of the parallel, not another edition.
  const optic = { year: "2019", item: "2019 Fictional Optic Sam Délavert #7", set: "Fictional Optic", number: "7", parallel: "Optic Argyle" };
  assert.deepEqual(codes(implied("2019 Fictional Optic Sam Delavert Argyle Prizm", optic)), []);
  assert.deepEqual(codes(implied("2019 Fictional Optic Sam Delavert Prizm", { ...optic, parallel: null })).sort(), ["card", "parallel_word"]);
});

test("PC6 fix 2: the full player name is required; a one-name player needs one token", () => {
  const t = "2025-26 Fictional Finest Premier League";
  assert.deepEqual(codes(implied(`${t} Theo Fernandel`, { ...S25, player: "Theo Fernandel" })), []);
  onlyCode(implied(`${t} Lucas Fernandel`, { ...S25, player: "Theo Fernandel" }), "card", 0);
  onlyCode(implied(`${t} Fernandel`, { ...S25, player: "Theo Fernandel" }), "card", 0);
  assert.deepEqual(codes(implied(`${t} Pedrito`, { ...S25, player: "Pedrito" })), []);
  assert.deepEqual(codes(implied(`${t} Vin Fictivo Jr`, { ...S25, player: "Vin Fictivo Junior" })), []);
});

test("PC6 fix 3: with the number implied the title must show the card's year or season", () => {
  const t = "Fictional Finest Premier League Sam Delavert";
  for (const y of ["2025-26", "2025/26", "2025/2026", "2025-2026", "25-26", "25/26", "2026"]) assert.deepEqual(codes(implied(`${y} ${t}`, S25)), [], y);
  for (const y of ["2025", ""]) onlyCode(implied(`${y} ${t}`.trim(), S25), "card", 0);
  assert.deepEqual(codes(implied(`${t} 2025-26`, { ...S25, year: "2025-2026" })), []);
  onlyCode(implied(`2025 ${t}`, { ...S25, year: "2025-2026" }), "card", 0);
  const one = { ...S25, year: "2020" };
  assert.deepEqual(codes(implied(`2020 ${t}`, one)), []);
  for (const y of ["2020-21", "2019-20", "2021", ""]) onlyCode(implied(`${y} ${t}`.trim(), one), "card", 0);
  // Without the flag the year rules are unchanged.
  assert.deepEqual(codes(implied(`2020-21 ${t} #18`, { ...one, numberImplied: false })), []);
});

test("PC6 fix 4: set-word synonyms and fillers", () => {
  const ucc = { ...S25, set: "Topps Fictional UEFA Club Competitions Legends Autographs", isAuto: true };
  assert.deepEqual(codes(implied("2025-26 Fictional UCC Legends Auto Sam Delavert", ucc)), []);
  assert.deepEqual(codes(implied("2025-26 Fictional UEFA Club Competitions Legends Signature Sam Delavert", ucc)), []);
  onlyCode(implied("2025-26 Fictional UEFA Legends Auto Sam Delavert", ucc), "card", 0);
  const ucl = { ...S25, set: "Fictional Finest UEFA Champions League" };
  assert.deepEqual(codes(implied("2025-26 Fictional Finest UCL Sam Delavert", ucl)), []);
  onlyCode(implied("2025-26 Fictional Finest Champions League Sam Delavert", ucl), "card", 0);
  for (const pl of ["EPL", "PL"]) assert.deepEqual(codes(implied(`2025-26 Fictional Finest ${pl} Sam Delavert`, S25)), [], pl);
  const filler = { ...S25, set: "Panini The Fictional Road to Glory 26" };
  assert.deepEqual(codes(implied("2025-26 Fictional Road Glory Sam Delavert", filler)), []);
});

test("PC6 fix 5: number_implied only on a sale that passes every check", () => {
  const ok = "2025-26 Fictional Finest Premier League Sam Delavert";
  assert.ok(warns(implied(ok, S25)).includes("number_implied"));
  for (const extra of ["Gold", "Auto", "PSA 9", "Lot"]) {
    const r = compGuard(implied(`${ok} ${extra}`, S25));
    assert.equal(r.ok, false, extra);
    assert.ok(!r.warnings.some((w) => w.code === "number_implied"), extra);
  }
  const old = implied(ok, S25);
  old.sales = [sale(20, 100, ok)];
  assert.ok(!warns(old).includes("number_implied"));
});

test("PC6 re-check 1: numberImplied needs a non-empty card.otherSetWords", () => {
  const ok = "2025-26 Fictional Finest Premier League Sam Delavert";
  for (const w of [undefined, null, [], [""], ["  "]]) {
    const r = compGuard(implied(ok, { ...S25, otherSetWords: w as string[] | null | undefined }));
    assert.ok(r.errors.some((e) => e.code === "input" && e.sale === undefined), JSON.stringify(w));
    assert.ok(!r.warnings.some((x) => x.code === "number_implied"), JSON.stringify(w));
  }
  // Without the flag it is not needed.
  assert.deepEqual(codes(implied(`${ok} #18`, { ...S25, numberImplied: false, otherSetWords: undefined })), []);
});

test("PC6 re-check 1: the checker's probes, plurals folded", () => {
  const ok = "2025-26 Fictional Finest Premier League Sam Delavert";
  for (const w of ["Hidden Gems", "Hidden Gem", "Flashbacks", "Variations", "Legend", "Women's", "Womens",
    "Update", "1st Edition", "Starball", "Kick Off", "Fortune 15", "Superstars", "Knockout", "Gilded", "Topps Now", "Deco", "Triple"]) {
    onlyCode(implied(`${ok} ${w}`, S25), "card", 0);
  }
  const auto = { ...S25, set: "Fictional Finest Premier League Autographs", isAuto: true };
  assert.deepEqual(codes(implied(`${ok} Auto`, auto)), []);
  onlyCode(implied(`${ok} Dual Auto`, auto), "card", 0);
  onlyCode(implied(`${ok} Signature Series Auto`, auto), "card", 0);
  // On a non-auto card it is also an auto word.
  assert.deepEqual(codes(implied(`${ok} Signature Series`, S25)).sort(), ["auto_mismatch", "card"]);
  // The card's own insert in another number: "Legend" title for a "Legends" set is its own name.
  const legends = { ...S25, set: "Fictional Finest Premier League Legends" };
  assert.deepEqual(codes(implied(`${ok} Legends`, legends)), []);
  onlyCode(implied(`${ok} Legends Flashbacks`, legends), "card", 0);
  // Checklist names fold the same way.
  onlyCode(implied(`${ok} Night Shifts`, { ...S25, otherSetWords: ["Night Shift"] }), "card", 0);
});

test("PC6 re-check 2: no number_implied warning when the comp has an error without a sale index", () => {
  const ok = "2025-26 Fictional Finest Premier League Sam Delavert";
  const inp = implied(ok, S25);
  assert.ok(warns(inp).includes("number_implied"));
  inp.proposed.sampleSize = 2; // n_mismatch, no sale index
  const r = compGuard(inp);
  assert.ok(r.errors.some((e) => e.code === "n_mismatch" && e.sale === undefined));
  assert.ok(!r.warnings.some((w) => w.code === "number_implied"));
});

test("PC6 re-check 3: sibling releases that extend the set name are other cards", () => {
  const ok = "2025-26 Fictional Finest Premier League Sam Delavert";
  for (const w of ["Heritage", "Mini", "Overtime", "Lunar", "Midnight", "Inception", "Museum", "Tier One", "Pristine"]) {
    onlyCode(implied(`${ok} ${w}`, S25), "card", 0);
  }
  onlyCode(implied("2025-26 Fictional Finest Heritage Premier League Sam Delavert", S25), "card", 0);
  onlyCode(implied("2025-26 Fictional Finest Mini Premier League Sam Delavert", S25), "card", 0);
  onlyCode(implied("2025-26 Fictional Finest Premier League Overtime Sam Delavert", S25), "card", 0);
  // The card's own release name is not another release.
  const heritage = { ...S25, set: "Fictional Finest Heritage Premier League" };
  assert.deepEqual(codes(implied("2025-26 Fictional Finest Heritage Premier League Sam Delavert", heritage)), []);
  // "BGS Pristine 10" is a grade label, not Pristine the release.
  const bgs = implied(`${ok} BGS Pristine 10`, { ...S25, grader: "BGS", grade: "10", status: "graded" }, "BGS 10");
  assert.deepEqual(codes(bgs), []);
  assert.ok(warns(bgs).includes("number_implied"));
});

// G1 (Dec 26 2026): a directly negated auto word is not an autograph claim. The first title is a real eBay sold title
// (public listing text); prices here are made up.
test("G1 negated auto: No Auto / Non-Auto / Unsigned pass a non-auto card; everything else stays strict", () => {
  for (const w of ["No Auto", "NO AUTO", "Non Auto", "Non-Auto", "- Not Auto", "No Autograph", "Non Autograph", "Non-Autograph",
    "(Not Signed)", "Unsigned", "unsigned", "| Not Auto", ", Not Autographed", "/ Not Signed", "- Not-Auto", "- Not Auto Autograph", "No Signature", "Without Auto", "Without Autograph", "No Auto Autograph", "No Auto Autograph-",
    "No Autographed", "Non Signed", "Without Signature", "No-Auto", "(No Auto)", "No Auto, RC"]) {
    assert.deepEqual(codes(titled(`${T} ${w}`)), [], w);
  }
  assert.deepEqual(codes(titled("No Auto 2019 Fictional Chrome Test Player #7")), []);
  assert.deepEqual(codes(titled("Not Auto 2019 Fictional Chrome Test Player #7")), []);
  assert.deepEqual(codes(titled(" NOT SIGNED - 2019 Fictional Chrome Test Player #7")), []);
  // "Non-Auto Refractor": the auto word is negated; the parallel word is still checked on its own.
  assert.deepEqual(codes(titled(`${T} Non-Auto Refractor`, { parallel: "Refractor" })), []);
  onlyCode(titled(`${T} Non-Auto Refractor`), "parallel_word", 0);
  // Still an autograph claim on a non-auto card.
  for (const w of ["Auto", "PSA 10 Auto", "Autograph", "Signed", "AU", "RPA", "On-card auto", "Not PSA Autograph", "No AU", "No RPA",
    "No Patch Auto", "Auto No Reserve", "No Auto Signed", "No Auto Patch", "Auto Non Auto", "Not Signed Auto Version", "Nonauto Auto",
    // Checker (Dec 26 2026): a question is a claim; "not" negates only auto / signed / autographed; a separator ends the phrase.
    "Why not Auto", "Why Not Signed", "why  not autographed", "Not Autograph", "Not Signature", "Hot Auto", "Knot Auto",
    "No Auto - Autograph", "No Auto / Autograph", "No Auto, Autograph", "No Auto -Autograph", "No - - Auto",
    // Second check (Dec 26 2026): "not" negates only at the start or after a separator, never with a "?"; card numbers and product names.
    "Not Auto", "Not Signed", "Not Autographed", "Why-not Auto", "Why? Not Auto", "Is it not Auto?", "Believe it or not Auto",
    "- Not Auto?", "Why - Not Auto", "or-not Auto", "- Not Signed Auto", "Not Signed Auto",
    "No Signature Series", "No Signature Edition", "Non Signed Set", "No Signature-Series", "Number No Auto", "# No Auto", "Number: No Auto",
    "No Reserve Auto", "No. 7 Auto", "On-card Autograph"]) {
    assert.ok(codes(titled(`${T} ${w}`)).includes("auto_mismatch"), w);
  }
  // Graded comp: "PSA 10 Auto" fails, "PSA 10 No Auto" passes.
  const g = graded();
  g.sales[0] = sale(90, 10, "2019 Fictional Chrome Test Player #7 PSA 10 Auto");
  onlyCode(g, "auto_mismatch", 0);
  g.sales[0] = sale(90, 10, "2019 Fictional Chrome Test Player #7 PSA 10 No Auto");
  assert.deepEqual(codes(g), []);
});

test("G1 negated auto never satisfies an auto card", () => {
  const onCard = { isAuto: true, item: "2019 Fictional Chrome Test Player Autograph #A7", number: "A7" };
  for (const t of ["2019 Fictional Chrome Test Player #A7 No Auto", "2019 Fictional Chrome Test Player #A7 No Auto Autograph", "2019 Fictional Chrome Test Player #A7 Unsigned"]) {
    const r = compGuard(titled(t, onCard));
    assert.deepEqual(r.errors.map((e) => e.code), ["auto_mismatch"], t);
    assert.match(r.errors[0].message, /not an auto/);
  }
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player #A7 Auto", onCard)), []);
  // A real claim elsewhere in the title still counts.
  assert.deepEqual(codes(titled("2019 Fictional Chrome Test Player #A7 Autograph Unsigned", onCard)), []);
});

test("G1 real title: no auto_mismatch; what is left is the card-number and set-word check (not loosened)", () => {
  const title = "Kylian Mbappe Renaissance Topps Merlin Chrome 2023 PSG PSA 10 No Auto Autograph-";
  const card = {
    item: "2022-23 Topps Merlin Chrome UEFA Club Competitions Renaissance #R1 Kylian Mbappe", year: "2022-23",
    set: "Topps Merlin Chrome UEFA Club Competitions", number: "R1", parallel: null, printRun: null, isAuto: false,
    grader: "PSA", grade: "10", status: "graded", player: "Kylian Mbappe",
  };
  const inp = (c: CompGuardInput["card"]): CompGuardInput => ({
    now: "2026-12-26T12:00:00Z", card: c,
    proposed: { grade: "PSA 10", price: 100, sampleSize: 1, source: "ebay_sold", method: "single", confidence: 2 },
    sales: [{ date: "2026-12-19", price: 100, title, source: "ebay_sold", url: "https://example.invalid/sale", seller: "some-seller", kept: true }],
    ownSellerIds: ["my-own-account"],
  });
  // As the Card row is named: the year (2023 for 2022-23), grade and auto checks pass; the title has no "#R1".
  const plain = compGuard(inp(card));
  assert.deepEqual(plain.errors, [{ code: "card", sale: 0, message: "title does not show card number R1" }]);
  // Number implied by the checklist: the title still lacks the set words UEFA Club Competitions (no "UCC" either).
  const impl = compGuard(inp({ ...card, numberImplied: true, otherSetWords: ["Sorcerers"] }));
  assert.deepEqual(impl.errors, [{ code: "card", sale: 0, message: "title does not show card number R1 and misses set word(s) uefa, club, competitions" }]);
  // Only when the set words are the ones the title shows does it pass (number_implied warning).
  const short = compGuard(inp({ ...card, set: "Topps Merlin Chrome", numberImplied: true, otherSetWords: ["Sorcerers"] }));
  assert.equal(short.ok, true);
  assert.deepEqual(short.warnings.map((w) => w.code), ["number_implied"]);
  // The same title never satisfies an auto version of the card.
  assert.ok(compGuard(inp({ ...card, set: "Topps Merlin Chrome", isAuto: true, numberImplied: true, otherSetWords: ["Sorcerers"] })).errors.some((e) => e.code === "auto_mismatch"));
});

test("G1 signals: a negated auto word passes a signal sale; a claim, a question or a separated word still rejects", () => {
  const SIG = "2018 Fictional Chrome Test Player #12 Gold /50";
  for (const w of ["No Auto", "Non-Auto", "Unsigned", "No Auto Autograph-"]) {
    const e = estimate();
    e.signals![0].sales[1] = sale(30, 400, `${SIG} ${w}`);
    assert.deepEqual(codes(e), [], w);
  }
  for (const w of ["Auto", "Why not Auto", "No Auto - Autograph", "Not PSA Autograph", "No Auto Signed"]) {
    const e = estimate();
    e.signals![0].sales[1] = sale(30, 400, `${SIG} ${w}`);
    onlyCode(e, "auto_mismatch", 1);
    assert.equal(compGuard(e).errors[0].signal, 0, w);
  }
  // An auto card's signal sale is not satisfied by a negated title.
  const a = estimate();
  a.card = { ...a.card, isAuto: true };
  a.signals = [{ kind: "parallel_ratio", ratio: 2, sales: [sale(20, 30, "2019 Fictional Chrome Test Player #7 No Auto")] }];
  const r = compGuard(a);
  assert.deepEqual(r.errors.map((x) => [x.code, x.signal, x.sale]), [["auto_mismatch", 0, 0]]);
});
