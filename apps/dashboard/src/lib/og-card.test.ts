import { test } from "node:test";
import assert from "node:assert/strict";
import { ogImageSource } from "./og-card.ts";
import { ogCard, toShareCard, SHARE_CTA } from "./squad.ts";

const row = { id: "00000000-0000-4000-8000-000000005101", status: "graded", item: "SYNTHETIC 2022-23 TEST INCEPTION #ES-9 AUTOGRAPH BLUE 19/49", player: "Synthetic Nine", grader: "PSA", grade: "10", imagePath: "/cards/x.webp", isAuto: true, autoGrade: 10, printRun: 49, protected: false };
const pop = { asOf: "2026-12-20", total: 11, gem10: 8, pop9: 3, gemRate: 0.7273, source: "synthetic" };
// A row as the database could hand it over if someone widened the select: none of this may reach the image.
const loaded = { ...row, cost: 4321, valueNow: 98765, notes: "SECRET note", cert: "00005101", maxBid: 777 };

test("the image fields come from the share whitelist only: no price, cost, value, cert or note", () => {
  const og = ogCard(toShareCard(loaded, pop, 9))!;
  assert.deepEqual(Object.keys(og).sort(), ["alt", "cardLine", "grade", "imagePath", "player", "serial", "tag"]);
  assert.equal(og.player, "Synthetic Nine");
  assert.equal(og.grade, "PSA 10 · Auto 10");
  assert.equal(og.serial, "19/49");
  const text = JSON.stringify(og);
  for (const leak of ["4321", "98765", "SECRET", "00005101", "777", "$"]) assert.equal(text.includes(leak), false, leak);
});

test("no share card, no image: a sold card and an unknown card give null", () => {
  assert.equal(ogCard(toShareCard({ ...row, status: "sold" }, pop, 9)), null);
  assert.equal(ogCard(null), null);
  assert.equal(ogCard(undefined), null);
});

test("the image never invites a buy or trade; a protected card says personal collection; unknown flag says nothing", () => {
  const open = ogCard(toShareCard(row, pop, 9))!;
  assert.equal(open.tag, null);
  assert.equal(JSON.stringify(open).includes("buy"), false);
  assert.equal(JSON.stringify(open).includes(SHARE_CTA), false);
  assert.equal(ogCard(toShareCard({ ...row, protected: true }, pop, 9))!.tag, "Personal collection");
  // protected flag not readable (legacy column set): fail closed, exactly like the page's missing closing line
  const unknown = toShareCard({ ...row, protected: true }, pop, 9, false)!;
  assert.equal(unknown.cta, null);
  assert.equal(ogCard(unknown)!.tag, null);
});

test("raw and at-PSA cards carry the share card's own grade words; long text is cut", () => {
  assert.equal(ogCard(toShareCard({ ...row, grader: null, grade: null, status: "raw", isAuto: false, autoGrade: null }, null, null))!.grade, "Raw");
  assert.equal(ogCard(toShareCard({ ...row, grader: null, grade: null, status: "at_grader", autoGrade: null }, null, null))!.grade, "At PSA");
  const long = ogCard(toShareCard({ ...row, item: "X".repeat(400), player: "P".repeat(90) }, null, null))!;
  assert.ok(long.cardLine.length <= 120 && long.player.length <= 40);
});

test("photo source: inline image, a path on this site or https; anything else is no photo", () => {
  assert.deepEqual(ogImageSource("/cards/00f71eed-e3e2.webp"), { kind: "site", path: "/cards/00f71eed-e3e2.webp" });
  assert.deepEqual(ogImageSource("https://example.com/a.jpg"), { kind: "remote", url: "https://example.com/a.jpg" });
  assert.equal(ogImageSource("data:image/svg+xml;utf8,%3Csvg/%3E")!.kind, "inline");
  for (const bad of [null, "", "//evil.example/x.png", "/cards/../../etc/passwd", "http://example.com/a.jpg", "javascript:alert(1)", "file:///etc/passwd", "data:text/html,<p>", "/api/comps?cardId=1"]) assert.equal(ogImageSource(bad), null, String(bad));
});
