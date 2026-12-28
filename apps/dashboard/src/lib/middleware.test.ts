import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

/* Runs the real site-lock middleware. The app's "@/..." import alias (and bare "next/server") is resolved for this
 * test only, the way the Next.js bundler resolves them. */
register("data:text/javascript," + encodeURIComponent(
  `export async function resolve(s, c, next) { return next(s === "next/server" ? "next/server.js" : s.startsWith("@/") ? new URL("../" + s.slice(2) + ".ts", ${JSON.stringify(import.meta.url)}).href : s, c); }`,
));
const { NextRequest } = await import("next/server.js");
const { middleware } = await import("../middleware.ts");
const { sign, COOKIE } = await import("./session.ts");

const READ = "synthetic-read-token", CRON = "synthetic-cron", PW = "synthetic-password";
const env = process.env as Record<string, string | undefined>;
const withEnv = async (vars: Record<string, string | undefined>, fn: () => Promise<void>) => {
  const keep = { ...process.env };
  Object.assign(env, { NODE_ENV: "production", AUTH_PASSWORD: PW, CRON_SECRET: CRON, SELLER_READ_TOKEN: READ });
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
    for (const path of ["/api/snipe/wins", "/api/scan", "/api/comps", "/api/psa-refresh", "/api/snipe/bids", "/api/snipe/targets", "/api/centering", "/api/sold-prices", "/api/sold-scan", "/api/seller", "/api/seller/listings/", "/api/seller/listings/x", "/api/seller/other", "/api/collection"]) {
      for (const method of ["GET", "POST"]) assert.equal(await hit(path, bearer(READ), method), 401, `${method} ${path}`);
    }
    // No page: they redirect to the login.
    for (const path of ["/", "/collection", "/snipe", "/grading", "/dips", "/scout", "/office"]) assert.equal(await hit(path, bearer(READ)), 307, path);
    // Not with another method on its own path.
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal(await hit("/api/seller/listings", bearer(READ), method), 401, method);
    // Wrong, near-miss and missing credentials.
    for (const h of [{}, bearer("nope"), bearer(`${READ}x`), bearer(READ.slice(0, -1)), bearer(""), { authorization: READ }, { "x-admin-token": READ }]) {
      assert.equal(await hit("/api/seller/listings", h), 401, JSON.stringify(h));
    }
  });
});

test("site lock: an unset or empty read token authorises nobody; cron and the session still work as before", async () => {
  for (const unset of [undefined, "", "  "]) {
    await withEnv({ SELLER_READ_TOKEN: unset }, async () => {
      for (const h of [bearer(""), bearer("undefined"), bearer("  "), bearer(READ), {}]) assert.equal(await hit("/api/seller/listings", h), 401, JSON.stringify(h));
    });
  }
  await withEnv({}, async () => {
    assert.equal(await hit("/api/scan", bearer(CRON)), "through");
    assert.equal(await hit("/api/seller/listings", { cookie: `${COOKIE}=${await sign(PW)}` }), "through");
    assert.equal(await hit("/collection", { cookie: `${COOKIE}=${await sign(PW)}` }), "through");
    assert.equal(await hit("/api/health"), "through");
    assert.equal(await hit("/api/snipe/wins"), 401);
  });
});
