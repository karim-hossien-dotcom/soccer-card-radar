import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fetchAll } from "./fetch-all.ts";
import { vaultComp } from "./vault-comp.ts";

const table = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, grade: "raw", price: i + 1, method: "median", source: "ebay_sold", asOf: i < 1000 ? "2026-11-19" : "2026-11-29" }));
const server = <T>(rows: T[], cap = 1000) => (from: number, to: number) =>
  Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + cap)), error: null });

describe("fetchAll", () => {
  it("reads past the 1,000-row cap so the newest comp wins", async () => {
    const rows = table(1959);
    const r = await fetchAll(server(rows));
    assert.equal(r.data!.length, 1959);
    assert.equal(vaultComp(r.data!, "raw")?.asOf, "2026-11-29");
  });
  it("stops on an exact multiple of the page size", async () => {
    const r = await fetchAll(server(table(2000)));
    assert.equal(r.data!.length, 2000);
  });
  it("returns the error", async () => {
    const r = await fetchAll(() => Promise.resolve({ data: null, error: { message: "boom" } }));
    assert.equal(r.error?.message, "boom");
  });
});
