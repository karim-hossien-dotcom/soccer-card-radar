import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync } from "node:fs";

/* Runs the real site-lock middleware. */
const { NextRequest } = await import("next/server.js");
const { middleware, config } = await import("../middleware.ts");
const { sign, COOKIE } = await import("./session.ts");

const READ = "synthetic-read-token", PW = "synthetic-password";
const env = process.env as Record<string, string | undefined>;
const withEnv = async (vars: Record<string, string | undefined>, fn: () => Promise<void>) => {
  const keep = { ...process.env };
  Object.assign(env, { NODE_ENV: "production", AUTH_PASSWORD: PW, SELLER_READ_TOKEN: READ });
  for (const [k, v] of Object.entries(vars)) if (v === undefined) delete env[k]; else env[k] = v;
  try { await fn(); } finally { for (const k of Object.keys(env)) if (!(k in keep)) delete env[k]; Object.assign(env, keep); }
};
const hit = async (path: string, headers: Record<string, string> = {}, method = "GET") => {
  const res = await middleware(new NextRequest(`https://cards.test${path}`, { method, headers }));
  return res.headers.get("x-middleware-next") === "1" ? "through" : res.status;
};
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

test("site lock: the read token opens GET /api/seller/listings and nothing else", async () => {
  await withEnv({}, async () => {
    assert.equal(await hit("/api/seller/listings", bearer(READ)), "through");
    assert.equal(await hit("/api/seller/listings?details=1", bearer(READ)), "through");
    // No other API route, with any method.
    for (const path of ["/api/snipe/wins", "/api/comps", "/api/psa-refresh", "/api/centering", "/api/seller", "/api/seller/listings/", "/api/seller/listings/x", "/api/seller/other", "/api/collection"]) {
      for (const method of ["GET", "POST"]) assert.equal(await hit(path, bearer(READ), method), 401, `${method} ${path}`);
    }
    // No page: they redirect to the login.
    for (const path of ["/", "/collection", "/snipe", "/grading", "/scout", "/office"]) assert.equal(await hit(path, bearer(READ)), 307, path);
    // Not with another method on its own path.
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal(await hit("/api/seller/listings", bearer(READ), method), 401, method);
    // Wrong, near-miss and missing credentials.
    for (const h of [{}, bearer("nope"), bearer(`${READ}x`), bearer(READ.slice(0, -1)), bearer(""), { authorization: READ }, { "x-admin-token": READ }]) {
      assert.equal(await hit("/api/seller/listings", h), 401, JSON.stringify(h));
    }
  });
});

test("site lock: an unset or empty read token authorises nobody; the session still works", async () => {
  for (const unset of [undefined, "", "  "]) {
    await withEnv({ SELLER_READ_TOKEN: unset }, async () => {
      for (const h of [bearer(""), bearer("undefined"), bearer("  "), bearer(READ), {}]) assert.equal(await hit("/api/seller/listings", h), 401, JSON.stringify(h));
    });
  }
  await withEnv({}, async () => {
    assert.equal(await hit("/api/seller/listings", { cookie: `${COOKIE}=${await sign(PW)}` }), "through");
    assert.equal(await hit("/collection", { cookie: `${COOKIE}=${await sign(PW)}` }), "through");
    assert.equal(await hit("/api/health"), "through");
    for (const method of ["GET", "POST"]) assert.equal(await hit("/api/ebay/account-deletion", {}, method), "through", "eBay calls this without a login");
    assert.equal(await hit("/api/ebay/account-deletion/x"), 401);
    assert.equal(await hit("/api/snipe/wins"), 401);
  });
});

test("site lock: every page and API route in the app needs the login, except the ones that must work without it", async () => {
  const paths = globSync("**/{page.tsx,route.ts}", { cwd: new URL("../app/", import.meta.url) }).map((f) => "/" + f.replace(/\/?(page\.tsx|route\.ts)$/, "").replace(/\[[^\]]+\]/g, "x"));
  assert.ok(paths.length > 12, "found the app's routes");
  const locked = new RegExp(`^${config.matcher[0]}$`);
  const open: string[] = [];
  await withEnv({}, async () => {
    for (const p of paths) if (!locked.test(p) || (await hit(p)) === "through") open.push(p);
  });
  assert.deepEqual(open.sort(), ["/api/ebay/account-deletion", "/api/health", "/api/login", "/api/logout", "/login"]);
});
