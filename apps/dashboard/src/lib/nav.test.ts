import { test } from "node:test";
import assert from "node:assert/strict";
import { tabs, tabActive } from "./nav.ts";

test("R7: Home is the first menu item and leads to the Radar home page; the other items are unchanged", () => {
  assert.deepEqual(tabs[0], { label: "Home", href: "/" });
  assert.deepEqual(tabs.slice(1).map((t) => t.href), ["/collection", "/snipe", "/scout", "/grading", "/office"]);
  assert.equal(new Set(tabs.map((t) => t.href)).size, tabs.length);
});

test("R7: Home is current on / only; exactly one item is current on each section, none on a retired or login path", () => {
  const current = (path: string) => tabs.filter((t) => tabActive(t.href, path)).map((t) => t.label);
  assert.deepEqual(current("/"), ["Home"]);
  assert.deepEqual(current("/collection"), ["Squad"]);
  assert.deepEqual(current("/collection/abc/share"), ["Squad"]);
  assert.deepEqual(current("/snipe"), ["Targets"]);
  assert.deepEqual(current("/scout"), ["Scout"]);
  assert.deepEqual(current("/grading"), ["Grading room"]);
  assert.deepEqual(current("/office"), ["Office"]);
  assert.deepEqual(current("/dips"), []);
  assert.deepEqual(current("/login"), []);
});
