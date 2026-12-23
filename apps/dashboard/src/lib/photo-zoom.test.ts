import { test } from "node:test";
import assert from "node:assert/strict";
import { originPercent, tiltFor, largerSrc, countAt, tiltOn, MAX_TILT, LOUPE_SCALE } from "./photo-zoom.ts";

const box = { left: 100, top: 50, width: 200, height: 400 };

test("loupe origin: pointer position as a percentage of the photo, clamped to its edges", () => {
  assert.deepEqual(originPercent(box, 200, 250), { x: 50, y: 50 });
  assert.deepEqual(originPercent(box, 100, 50), { x: 0, y: 0 });
  assert.deepEqual(originPercent(box, 300, 450), { x: 100, y: 100 });
  assert.deepEqual(originPercent(box, 150, 150), { x: 25, y: 25 });
  assert.deepEqual(originPercent(box, -40, 9999), { x: 0, y: 100 });
  assert.deepEqual(originPercent({ left: 0, top: 0, width: 0, height: 0 }, 10, 10), { x: 50, y: 50 });
  assert.equal(LOUPE_SCALE, 2.5);
});

test("tilt: level at the centre, at most 6 degrees at a corner, never more", () => {
  assert.deepEqual(tiltFor(50, 50), { rx: 0, ry: 0 });
  assert.deepEqual(tiltFor(100, 0), { rx: MAX_TILT, ry: MAX_TILT });
  assert.deepEqual(tiltFor(0, 100), { rx: -MAX_TILT, ry: -MAX_TILT });
  assert.deepEqual(tiltFor(75, 50), { rx: 0, ry: 3 });
  for (const [x, y] of [[500, -500], [-1, 101], [100, 100]]) {
    const t = tiltFor(x!, y!, 40);
    assert.ok(Math.abs(t.rx) <= MAX_TILT && Math.abs(t.ry) <= MAX_TILT, `${x},${y}`);
  }
  assert.deepEqual(tiltFor(100, 100, 0), { rx: 0, ry: 0 });
});

test("larger source: only the eBay size rule; every other address is left alone", () => {
  assert.equal(largerSrc("https://i.ebayimg.com/images/g/abc/s-l225.jpg"), "https://i.ebayimg.com/images/g/abc/s-l1600.jpg");
  assert.equal(largerSrc("https://i.ebayimg.com/images/g/abc/s-l500.webp"), "https://i.ebayimg.com/images/g/abc/s-l1600.webp");
  assert.equal(largerSrc("https://i.ebayimg.com/images/g/abc/s-l1600.jpg"), "https://i.ebayimg.com/images/g/abc/s-l1600.jpg");
  for (const same of ["/cards/00f71eed.webp", "data:image/svg+xml;utf8,<svg/>", "https://example.com/x/s-l225.jpg", "http://i.ebayimg.com/images/g/abc/s-l225.jpg", ""]) assert.equal(largerSrc(same), same);
});

test("count-up: starts at from, ends exactly on the value, never overshoots", () => {
  assert.equal(countAt(0, 1200, 0), 0);
  assert.equal(countAt(0, 1200, 1), 1200);
  assert.equal(countAt(0, 1200, 7), 1200);
  assert.equal(countAt(0, 1200, NaN), 1200);
  let prev = 0;
  for (let k = 0; k <= 1; k += 0.05) { const v = countAt(0, 1200, k); assert.ok(v >= prev && v <= 1200); prev = v; }
  assert.ok(countAt(500, -100, 0.5) < 500 && countAt(500, -100, 0.5) > -100);
});

test("R7: tilt and glare are off wherever the loupe is on, and on only where it was asked for", () => {
  assert.equal(tiltOn(true, true), false); // drawer photo: loupe wins
  assert.equal(tiltOn(true, false), true); // share card: no loupe, tilt stays
  assert.equal(tiltOn(false, false), false);
  assert.equal(tiltOn(false, true), false);
});
