import { test } from "node:test";
import assert from "node:assert/strict";
import { salesSparkline } from "./sparkline.ts";

test("fewer than two real sales: nothing to draw", () => {
  assert.equal(salesSparkline([]), null);
  assert.equal(salesSparkline(null), null);
  assert.equal(salesSparkline([{ date: "2026-12-01", price: 100 }]), null);
  // rows that are not a sale (no date, no price, zero, text) do not count toward the two
  assert.equal(salesSparkline([{ date: "2026-12-01", price: 100 }, { date: "", price: 90 }, { date: "2026-12-02", price: 0 }, { date: "soon", price: 5 }, { date: "2026-12-03", price: NaN }]), null);
});

test("one point per sale, oldest first, placed by date and price", () => {
  const s = salesSparkline([{ date: "2026-12-11", price: 150 }, { date: "2026-12-01", price: 100 }, { date: "2026-12-21", price: 200 }], 300, 56, 6)!;
  assert.equal(s.n, 3);
  assert.equal(s.points.length, 3);
  assert.deepEqual(s.points, [[6, 50], [150, 28], [294, 6]]);
  assert.deepEqual([s.from, s.to, s.first, s.last, s.low, s.high], ["2026-12-01", "2026-12-21", 100, 200, 100, 200]);
});

test("x follows the real dates (uneven gaps stay uneven); no point is added between sales", () => {
  const s = salesSparkline([{ date: "2026-10-01", price: 10 }, { date: "2026-10-02", price: 20 }, { date: "2026-12-30", price: 15 }], 100, 20, 0)!;
  assert.equal(s.points.length, 3);
  assert.ok(s.points[1]![0] < 2 && s.points[2]![0] === 100, JSON.stringify(s.points));
});

test("flat prices sit on the middle line; same-day sales are spread in order; every point is inside the box", () => {
  const flat = salesSparkline([{ date: "2026-12-01", price: 50 }, { date: "2026-12-05", price: 50 }], 300, 56, 6)!;
  assert.deepEqual(flat.points.map((p) => p[1]), [28, 28]);
  const day = salesSparkline([{ date: "2026-12-01", price: 50 }, { date: "2026-12-01", price: 70 }, { date: "2026-12-01", price: 60 }], 300, 56, 6)!;
  assert.deepEqual(day.points.map((p) => p[0]), [6, 150, 294]);
  assert.deepEqual([day.first, day.last], [50, 60]);
  for (const [x, y] of [...flat.points, ...day.points]) assert.ok(x >= 6 && x <= 294 && y >= 6 && y <= 50);
});

test("a timestamp date is read by its day", () => {
  const s = salesSparkline([{ date: "2026-12-01T18:30:00Z", price: 10 }, { date: "2026-12-03", price: 30 }])!;
  assert.deepEqual([s.from, s.to], ["2026-12-01", "2026-12-03"]);
});
