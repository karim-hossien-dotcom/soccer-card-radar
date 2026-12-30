import { test } from "node:test";
import assert from "node:assert/strict";
import { numberOrNull } from "./number.ts";

test("numbers and numeric text pass; everything else is null, never 0", () => {
  assert.deepEqual([12.5, 0, "12.50", " 7 ", "0"].map(numberOrNull), [12.5, 0, 12.5, 7, 0]);
  assert.deepEqual([null, undefined, "", " ", "abc", "1,250.00", NaN, Infinity, true, [], {}].map(numberOrNull), Array(11).fill(null));
});
