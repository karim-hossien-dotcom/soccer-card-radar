import { test } from "node:test";
import assert from "node:assert/strict";
import { isRare } from "./rare.ts";

test("rare: print run 10 or less", () => {
  assert.deepEqual(isRare({ printRun: 10 }), { rare: true, why: ["/10"] });
  assert.deepEqual(isRare({ printRun: 5 }), { rare: true, why: ["/5"] });
  assert.deepEqual(isRare({ printRun: 1 }), { rare: true, why: ["1 of 1"] });
  assert.equal(isRare({ printRun: 11 }).rare, false);
  assert.equal(isRare({ printRun: 0 }).rare, false);
});

test("rare: dual 10 (grade 10 and auto grade 10), grade as number or label", () => {
  for (const grade of [10, "10", "PSA 10"]) assert.deepEqual(isRare({ grade, autoGrade: 10 }), { rare: true, why: ["dual 10"] });
  assert.equal(isRare({ grade: 10, autoGrade: 9 }).rare, false);
  assert.equal(isRare({ grade: "PSA 9", autoGrade: 10 }).rare, false);
  assert.equal(isRare({ grade: 10, autoGrade: null }).rare, false);
});

test("rare: pop at grade 3 or less (pop optional)", () => {
  assert.deepEqual(isRare({ pop: 3 }), { rare: true, why: ["pop 3"] });
  assert.deepEqual(isRare({ pop: 1 }), { rare: true, why: ["pop 1"] });
  assert.equal(isRare({ pop: 4 }).rare, false);
  assert.equal(isRare({ pop: null }).rare, false);
});

test("rare: several reasons are all listed; none -> not rare", () => {
  assert.deepEqual(isRare({ printRun: 5, grade: "PSA 10", autoGrade: 10, pop: 2 }), { rare: true, why: ["/5", "dual 10", "pop 2"] });
  assert.deepEqual(isRare({}), { rare: false, why: [] });
  assert.deepEqual(isRare({ printRun: 99, grade: "PSA 10", autoGrade: null, pop: 40 }), { rare: false, why: [] });
});
