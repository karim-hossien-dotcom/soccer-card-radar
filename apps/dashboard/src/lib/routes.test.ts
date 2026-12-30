import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { globSync } from "node:fs";
import { fakeDb } from "../../test/fake-db.ts";

const API = new URL("../app/api/", import.meta.url);
const load = (path: string) => import(new URL(`${path}/route.ts`, API).href) as Promise<Record<string, (req: Request) => Promise<Response>>>;
const from = (origin: string, path: string, init: RequestInit = {}) =>
  new Request(`https://cards.test/api/${path}`, { method: "POST", ...init, headers: { host: "cards.test", origin, "content-type": "application/json" } });
const own = (path: string, init?: RequestInit) => from("https://cards.test", path, init);

/** The routes another site may call: logging in and out, and eBay's account-deletion notice (it writes nothing). */
const OPEN = ["login", "logout", "ebay/account-deletion"];

test("every write route refuses a request from another site before it touches the database", async () => {
  const routes = globSync("**/route.ts", { cwd: API }).map((f) => f.replace(/\/route\.ts$/, "")).filter((r) => !OPEN.includes(r));
  let checked = 0;
  for (const route of routes) {
    const handlers = await load(route);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      if (!handlers[method]) continue;
      const db = fakeDb({});
      for (const site of ["https://evil.test", "https://evilcards.test"]) {
        const res = await handlers[method](from(site, route, { method, body: "{}" }));
        assert.equal(res.status, 403, `${method} /api/${route} accepted ${site}: start it with requireAdmin(req)`);
      }
      assert.deepEqual(db.writes, []);
      checked++;
    }
  }
  assert.ok(checked >= 3, `only ${checked} write routes found`);
});

const money = (tag: string, v: string) => `<${tag} currencyID="USD">${v}</${tag}>`;
const ebayOrder = (id: string, status = "Completed") => `<Order><OrderID>o-${id}</OrderID><OrderStatus>${status}</OrderStatus><TransactionArray><Transaction>
  <CreatedDate>2026-12-20T15:00:00.000Z</CreatedDate><Item><ItemID>${id}</ItemID><Title>SYNTHETIC 2024 Topps Test Player #1 /25</Title></Item>
  ${money("TransactionPrice", "50.0")}${money("ActualShippingCost", "4.0")}${money("TotalTaxAmount", "1.5")}<OrderLineItemID>${id}-1</OrderLineItemID></Transaction></TransactionArray></Order>`;
const ebay = (...orders: string[]) => () => new Response(`<GetOrdersResponse><Ack>Success</Ack><OrderArray>${orders.join("")}</OrderArray></GetOrdersResponse>`);
const ID = "900000000001";

test("purchases: a paid card is saved once, with shipping and tax in its cost", async () => {
  process.env.EBAY_USER_TOKEN = "synthetic";
  const { POST } = await load("snipe/wins");
  const db = fakeDb({ Card: [{ player: "Test Player" }] }, { other: ebay(ebayOrder(ID), ebayOrder("900000000002", "CancelPending")) });
  assert.equal((await POST(own("snipe/wins"))).status, 200);
  assert.deepEqual(db.writes.map((w) => w.table), ["Card", "LedgerEntry"]);
  const cost = db.writes[1].body as Record<string, unknown>;
  assert.deepEqual([cost.amount, cost.kind, cost.ref, cost.cardId], [55.5, "purchase", `${ID}-1`, "new-1"]);

  const again = fakeDb({ LedgerEntry: [{ ref: `${ID}-1`, amount: 55.5, occurredOn: "2026-12-20" }] }, { other: ebay(ebayOrder(ID)) });
  assert.equal((await POST(own("snipe/wins"))).status, 200);
  assert.deepEqual(again.writes, []);
});

test("purchases: when the cost cannot be saved the run fails and the card is taken back out", async () => {
  const { POST } = await load("snipe/wins");
  const db = fakeDb({}, { failWrite: "LedgerEntry", other: ebay(ebayOrder(ID)) });
  const res = await POST(own("snipe/wins"));
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /LedgerEntry is down/);
  assert.deepEqual(db.writes.map((w) => [w.table, w.method]), [["Card", "POST"], ["Card", "DELETE"]]);
});

test("purchases: a preview writes nothing", async () => {
  const { POST } = await load("snipe/wins");
  const db = fakeDb({}, { other: ebay(ebayOrder(ID)) });
  const body = await (await POST(own("snipe/wins?dry=1"))).json();
  assert.equal(body.newCards.length, 1);
  assert.deepEqual(db.writes, []);
});

test("eBay account deletion: answers eBay's check with the configured token", async () => {
  process.env.EBAY_DELETION_TOKEN = "synthetic-token";
  const { GET } = await import(new URL("ebay/account-deletion/route.ts", API).href);
  const { NextRequest } = await import("next/server.js");
  const ask = () => GET(new NextRequest("https://cards.test/api/ebay/account-deletion?challenge_code=abc"));
  const want = createHash("sha256").update("abcsynthetic-tokenhttps://cards.test/api/ebay/account-deletion").digest("hex");
  assert.deepEqual(await (await ask()).json(), { challengeResponse: want });
});
