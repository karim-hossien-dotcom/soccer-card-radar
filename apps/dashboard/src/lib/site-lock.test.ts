import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { sign, COOKIE, USER } from "./session.ts";

// R2: the share card lives under the login like every other page. These run the real middleware (src/middleware.ts).
// node --test has no bundler, so a resolve hook maps the two specifiers the middleware uses: "next/server" and "@/".
const SRC = new URL("../", import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`
  export function resolve(spec, ctx, next) {
    if (spec === "next/server") return next("next/server.js", ctx);
    if (spec.startsWith("@/")) return next(${JSON.stringify(SRC)} + spec.slice(2) + ".ts", ctx);
    return next(spec, ctx);
  }`)}`);
const { NextRequest } = await import("next/server.js");
const { middleware, config } = await import("../middleware.ts");

const SHARE = "/collection/00000000-0000-4000-8000-000000000001/share";
const withEnv = async <T>(env: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> => {
  const old = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else (process.env as Record<string, string>)[k] = v;
  try { return await fn(); } finally { for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else (process.env as Record<string, string>)[k] = v; }
};
const req = (path: string, cookie?: string) => new NextRequest(`https://app.example.com${path}`, cookie ? { headers: { cookie: `${COOKIE}=${cookie}` } } : undefined);

test("signed out: the share card redirects to the login, like the Vault", async () => {
  await withEnv({ AUTH_PASSWORD: "unit-test-only", CRON_SECRET: undefined }, async () => {
    for (const path of [SHARE, "/collection", "/scout"]) {
      const res = await middleware(req(path));
      assert.equal(res.status, 307, path);
      const to = new URL(res.headers.get("location")!);
      assert.equal(to.pathname, "/login");
      assert.equal(to.searchParams.get("next"), path);
    }
    const bad = await middleware(req(SHARE, `${USER}.9999999999.forged`));
    assert.equal(new URL(bad.headers.get("location")!).pathname, "/login");
  });
});

test("signed in: the share card is served", async () => {
  await withEnv({ AUTH_PASSWORD: "unit-test-only", CRON_SECRET: undefined }, async () => {
    const res = await middleware(req(SHARE, await sign("unit-test-only")));
    assert.equal(res.headers.get("location"), null);
    assert.equal(res.headers.get("x-middleware-next"), "1");
  });
});

test("production with no password set: nobody gets the share card (fails closed)", async () => {
  await withEnv({ AUTH_PASSWORD: undefined, CRON_SECRET: undefined, NODE_ENV: "production" }, async () => {
    const res = await middleware(req(SHARE));
    assert.equal(new URL(res.headers.get("location")!).pathname, "/login");
  });
});

test("the share path is inside the middleware matcher and not on its open list", () => {
  const re = new RegExp(`^${config.matcher[0]}$`);
  assert.ok(re.test(SHARE));
  assert.ok(re.test("/collection"));
  assert.equal(re.test("/_next/static/x.js"), false);
});

// R5: the share card's link-preview image and the new icon files. Nothing new is public: the image and the phone icon
// sit behind the login like every page; only /favicon.ico and /icon.svg were already outside the matcher (the mark alone).
const OG = `${SHARE}/opengraph-image`;

test("the Open Graph image of a share card is behind the login, exactly like the share page", async () => {
  const re = new RegExp(`^${config.matcher[0]}$`);
  assert.ok(re.test(OG));
  await withEnv({ AUTH_PASSWORD: "unit-test-only", CRON_SECRET: undefined }, async () => {
    for (const path of [OG, "/apple-icon.png", "/cards/x.webp"]) {
      const res = await middleware(req(path));
      assert.equal(res.status, 307, path);
      assert.equal(new URL(res.headers.get("location")!).pathname, "/login", path);
    }
    const inside = await middleware(req(OG, await sign("unit-test-only")));
    assert.equal(inside.headers.get("x-middleware-next"), "1");
  });
  await withEnv({ AUTH_PASSWORD: undefined, CRON_SECRET: undefined, NODE_ENV: "production" }, async () => {
    assert.equal(new URL((await middleware(req(OG))).headers.get("location")!).pathname, "/login");
  });
});

test("the open list did not grow", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../middleware.ts", import.meta.url), "utf8");
  assert.match(src, /const OPEN = \["\/login", "\/api\/login", "\/api\/logout", "\/api\/health"\];/);
  assert.match(src, /matcher: \["\/\(\(\?!_next\/static\|_next\/image\|favicon\.ico\|icon\.svg\)\.\*\)"\]/);
});
