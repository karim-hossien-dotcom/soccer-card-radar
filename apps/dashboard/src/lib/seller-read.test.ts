import { test } from "node:test";
import assert from "node:assert/strict";
import { SELLER_READ_PATH, sellerReadAuthorized } from "./seller-read.ts";

const T = "synthetic-read-token";

test("SELLER_READ_TOKEN: exact bearer, GET, exact path; unset or empty never authorises", async () => {
  assert.equal(SELLER_READ_PATH, "/api/seller/listings");
  assert.equal(await sellerReadAuthorized("GET", SELLER_READ_PATH, `Bearer ${T}`, T), true);
  for (const auth of [null, undefined, "", T, `bearer ${T}`, `Bearer ${T} `, `Bearer ${T}x`, `Bearer ${T.slice(0, -1)}`, "Bearer ", "Bearer undefined", `Basic ${T}`]) {
    assert.equal(await sellerReadAuthorized("GET", SELLER_READ_PATH, auth, T), false, String(auth));
  }
  for (const token of [undefined, "", "   "]) {
    for (const auth of ["Bearer ", "Bearer undefined", "Bearer    ", `Bearer ${token}`, null]) assert.equal(await sellerReadAuthorized("GET", SELLER_READ_PATH, auth, token), false);
  }
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "get"]) assert.equal(await sellerReadAuthorized(method, SELLER_READ_PATH, `Bearer ${T}`, T), false, method);
  for (const path of ["/", "/collection", "/api/seller", "/api/seller/listings/", "/api/seller/listings/x", "/api/seller/listingsx", "/API/seller/listings", "/api/snipe/wins", "/api/scan", "/api/health"]) {
    assert.equal(await sellerReadAuthorized("GET", path, `Bearer ${T}`, T), false, path);
  }
});
