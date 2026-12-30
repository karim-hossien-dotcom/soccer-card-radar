import { test } from "node:test";
import assert from "node:assert/strict";
import { popFromSpec, specFromCert, frontImage, refreshPsa, type PsaFetch } from "./psa.ts";

test("PSA parsers", () => {
  assert.deepEqual(popFromSpec({ SpecID: 1, PSAPop: { Total: 210, Auth: 10, Grade10: 50, Grade9: 90 } }), { total: 210, gem10: 50, pop9: 90, gemRate: 0.25 });
  assert.equal(popFromSpec({}), null);
  assert.equal(specFromCert({ PSACert: { SpecID: 4242 } }), 4242);
  assert.equal(specFromCert({ PSACert: {} }), null);
  assert.equal(frontImage([{ IsFrontImage: false, ImageURL: "https://x/b.jpg" }, { IsFrontImage: true, ImageURL: "https://x/f.jpg" }]), "https://x/f.jpg");
  assert.equal(frontImage([{ ImageURL: "javascript:alert(1)" }]), null);
  assert.equal(frontImage(null), null);
});

const fake = (routes: Record<string, { status: number; body: unknown }>, log: string[]): PsaFetch => async (p) => {
  log.push(p);
  return routes[p] ?? { status: 404, body: null };
};

test("refreshPsa: spec cache, images, budget, errors", async () => {
  const log: string[] = [];
  const f = fake({
    "/cert/GetByCertNumber/1": { status: 200, body: { PSACert: { SpecID: 7 } } },
    "/pop/GetPSASpecPopulation/7": { status: 200, body: { PSAPop: { Total: 100, Auth: 0, Grade10: 20, Grade9: 40 } } },
    "/cert/GetImagesByCertNumber/1": { status: 200, body: [{ IsFrontImage: true, ImageURL: "https://img/1.jpg" }] },
  }, log);
  const r = await refreshPsa(
    [
      { cardId: "a", cert: "1", specId: null, needsImage: true },
      { cardId: "b", cert: "2", specId: 7, needsImage: false }, // shares spec 7: cached, 0 calls
      { cardId: "c", cert: "3", specId: null, needsImage: false }, // cert 404 -> error, continue
      { cardId: "d", cert: "4", specId: 9, needsImage: true }, // needs 2 calls, 1 left: over budget
    ],
    f,
    5,
  );
  assert.equal(r.calls, 4);
  assert.deepEqual(r.specIds, [{ cardId: "a", specId: 7 }]);
  assert.deepEqual(r.pops.map((p) => [p.cardId, p.gemRate]), [["a", 0.2], ["b", 0.2]]);
  assert.deepEqual(r.images, [{ cardId: "a", url: "https://img/1.jpg" }]);
  assert.deepEqual(r.errors.map((e) => e.cardId), ["c"]);
  assert.equal(r.stopped, "call budget used");
  assert.equal(r.pending, 1);
});

test("refreshPsa stops on 429 and bad token", async () => {
  const r = await refreshPsa([{ cardId: "a", cert: "1", specId: 3, needsImage: false }], async () => ({ status: 429, body: null }), 90);
  assert.equal(r.stopped, "PSA daily limit reached");
  assert.equal(r.pending, 1);
  const r2 = await refreshPsa([{ cardId: "a", cert: "1", specId: 3, needsImage: false }], async () => ({ status: 401, body: null }), 90);
  assert.match(r2.stopped!, /token/);
});

test("a population with a missing count is unknown, never pop 0", () => {
  assert.equal(popFromSpec({ PSAPop: { Total: 210, Auth: 10, Grade9: 90 } }), null);
  assert.equal(popFromSpec({ PSAPop: { Total: 210, Grade10: 50, Grade9: 90 } })?.gemRate, null);
});
