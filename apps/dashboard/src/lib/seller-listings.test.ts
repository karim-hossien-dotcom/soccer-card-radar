import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  READ_CALLS, MAX_DETAIL_CALLS, MAX_PAGES, ENTRIES_PER_PAGE,
  callStatus, certCandidates, certIndex, collectSellerListings, durationSeconds, itemRequest, itemUrl, listingType,
  matchCard, parseActiveList, parseItemDetails, parseSoldList, parseUnsoldList, sellingRequest,
  type ReadCall,
} from "./seller-listings.ts";

/* SYNTHETIC fixtures written from eBay's documented response shape (Trading API reference, GetMyeBaySelling and
 * GetItem). Every id, title, price, name and cert below is made up; none of it is real listing or buyer data. */

const NOW = new Date("2026-12-22T15:00:00.000Z");
const ok = (name: string, inner: string) => `<?xml version="1.0" encoding="UTF-8"?><${name}Response xmlns="urn:ebay:apis:eBLBaseComponents"><Timestamp>2026-12-22T15:00:00.000Z</Timestamp><Ack>Success</Ack><Version>1349</Version>${inner}</${name}Response>`;

const AUCTION = `<Item>
  <BuyItNowPrice currencyID="USD">0.0</BuyItNowPrice>
  <ItemID>100000000001</ItemID>
  <ListingDetails><StartTime>2026-12-19T18:00:00.000Z</StartTime></ListingDetails>
  <ListingDuration>Days_7</ListingDuration>
  <ListingType>Chinese</ListingType>
  <PictureDetails><GalleryURL>https://i.ebayimg.example/synthetic/a.jpg</GalleryURL></PictureDetails>
  <Quantity>1</Quantity>
  <SellingStatus>
    <BidCount>4</BidCount><BidderCount>3</BidderCount>
    <CurrentPrice currencyID="USD">61.0</CurrentPrice>
    <HighBidder><FeedbackScore>12</FeedbackScore><UserID>synthetic_bidder_zz</UserID></HighBidder>
    <ReserveMet>true</ReserveMet>
  </SellingStatus>
  <StartPrice currencyID="USD">9.99</StartPrice>
  <TimeLeft>P3DT2H30M15S</TimeLeft>
  <Title>2099 Test Chrome Sample Player #7 PSA 10 Cert 12345678 &amp; Friends</Title>
  <WatchCount>9</WatchCount>
</Item>`;

const FIXED = `<Item>
  <BestOfferDetails><BestOfferCount>2</BestOfferCount></BestOfferDetails>
  <ItemID>100000000002</ItemID>
  <ListingDetails><StartTime>2026-12-01T12:00:00.000Z</StartTime></ListingDetails>
  <ListingDuration>GTC</ListingDuration>
  <ListingType>FixedPriceItem</ListingType>
  <Quantity>3</Quantity>
  <QuantityAvailable>2</QuantityAvailable>
  <SellingStatus><CurrentPrice currencyID="USD">250.0</CurrentPrice></SellingStatus>
  <TimeLeft>P9DT21H</TimeLeft>
  <Title>2098 Test Prizm Other Player Silver Raw</Title>
  <Variations><Variation><SellingStatus><CurrentPrice currencyID="USD">999.0</CurrentPrice></SellingStatus><StartPrice currencyID="USD">999.0</StartPrice><WatchCount>77</WatchCount></Variation></Variations>
</Item>`;

const BARE = `<Item><ItemID>100000000003</ItemID></Item>`;

const SOLD = `<SoldList>
  <OrderTransactionArray>
    <OrderTransaction><Transaction>
      <Buyer><BuyerInfo><ShippingAddress><PostalCode>99999</PostalCode></ShippingAddress></BuyerInfo><Email>synthetic.buyer@example.invalid</Email><UserID>synthetic_buyer_qq</UserID></Buyer>
      <CreatedDate>2026-12-10T20:15:00.000Z</CreatedDate>
      <Item>
        <ItemID>100000000101</ItemID>
        <ListingDetails><StartTime>2026-12-03T20:00:00.000Z</StartTime><EndTime>2026-12-10T20:00:00.000Z</EndTime></ListingDetails>
        <ListingType>Chinese</ListingType>
        <SellingStatus><CurrentPrice currencyID="USD">88.5</CurrentPrice><QuantitySold>1</QuantitySold></SellingStatus>
        <Title>2097 Test Select Third Player PSA 9</Title>
      </Item>
      <OrderLineItemID>100000000101-5000000001</OrderLineItemID>
      <QuantityPurchased>1</QuantityPurchased>
      <TotalPrice currencyID="USD">93.5</TotalPrice>
      <TransactionID>5000000001</TransactionID>
    </Transaction></OrderTransaction>
    <OrderTransaction><Order>
      <OrderID>20-00000-00000</OrderID>
      <TransactionArray><Transaction>
        <Buyer><Email>second.buyer@example.invalid</Email><UserID>synthetic_buyer_ww</UserID></Buyer>
        <CreatedDate>2026-11-30T01:00:00.000Z</CreatedDate>
        <Item><ItemID>100000000102</ItemID><ListingType>FixedPriceItem</ListingType><SellingStatus><CurrentPrice currencyID="USD">40.0</CurrentPrice></SellingStatus><Title>Synthetic lot A</Title></Item>
        <OrderLineItemID>100000000102-5000000002</OrderLineItemID><QuantityPurchased>2</QuantityPurchased>
      </Transaction></TransactionArray>
    </Order></OrderTransaction>
  </OrderTransactionArray>
  <PaginationResult><TotalNumberOfPages>1</TotalNumberOfPages><TotalNumberOfEntries>2</TotalNumberOfEntries></PaginationResult>
</SoldList>`;

const UNSOLD = `<UnsoldList>
  <ItemArray><Item>
    <ItemID>100000000201</ItemID>
    <ListingDetails><StartTime>2026-11-01T00:00:00.000Z</StartTime><EndTime>2026-11-08T00:00:00.000Z</EndTime></ListingDetails>
    <ListingType>Chinese</ListingType><Quantity>1</Quantity>
    <SellingStatus><CurrentPrice currencyID="USD">19.99</CurrentPrice></SellingStatus>
    <StartPrice currencyID="USD">19.99</StartPrice><Title>Synthetic unsold card</Title>
  </Item></ItemArray>
  <PaginationResult><TotalNumberOfPages>1</TotalNumberOfPages><TotalNumberOfEntries>1</TotalNumberOfEntries></PaginationResult>
</UnsoldList>`;

const active = (items: string, pages = 1, entries = 3) => `<ActiveList><ItemArray>${items}</ItemArray><PaginationResult><TotalNumberOfPages>${pages}</TotalNumberOfPages><TotalNumberOfEntries>${entries}</TotalNumberOfEntries></PaginationResult></ActiveList>`;
const PAGE = ok("GetMyeBaySelling", active(AUCTION + FIXED + BARE) + SOLD + UNSOLD);

const ITEM = (id: string, extra = "") => ok("GetItem", `<Item>
  <BestOfferDetails><BestOfferCount>1</BestOfferCount><BestOfferEnabled>true</BestOfferEnabled></BestOfferDetails>
  <ItemID>${id}</ItemID>
  <ItemSpecifics>
    <NameValueList><Name>Player/Athlete</Name><Value>Sample Player</Value></NameValueList>
    <NameValueList><Name>Card Number</Name><Value>87654321</Value></NameValueList>
    <NameValueList><Name>Certification Number</Name><Value>23456789</Value></NameValueList>
  </ItemSpecifics>
  <ListingDetails><StartTime>2026-12-19T18:00:00.000Z</StartTime><EndTime>2026-12-26T18:00:00.000Z</EndTime><ViewItemURL>https://www.ebay.com/itm/Synthetic-Title/${id}</ViewItemURL></ListingDetails>
  <Seller><Email>seller@example.invalid</Email><UserID>synthetic_seller</UserID></Seller>
  <SellingStatus><HighBidder><UserID>synthetic_bidder_zz</UserID></HighBidder></SellingStatus>
  <WatchCount>11</WatchCount>${extra}
</Item>`);

test("active list: documented fields parse to typed values", () => {
  const { listings, pages, entries } = parseActiveList(PAGE, NOW);
  assert.equal(pages, 1);
  assert.equal(entries, 3);
  assert.deepEqual(listings[0], {
    itemId: "100000000001",
    title: "2099 Test Chrome Sample Player #7 PSA 10 Cert 12345678 & Friends",
    url: "https://www.ebay.com/itm/100000000001",
    type: "auction", price: 61, startPrice: 9.99, currency: "USD", bids: 4, watchers: 9,
    bestOfferEnabled: null, offers: null,
    endsAt: "2026-12-25T17:30:15.000Z", timeLeft: "P3DT2H30M15S",
    quantity: 1, pictureUrl: "https://i.ebayimg.example/synthetic/a.jpg", views: null, cardId: null,
  });
});

test("fixed price: variation prices and watch counts are not mistaken for the listing's; offers imply best offer on", () => {
  const l = parseActiveList(PAGE, NOW).listings[1];
  assert.equal(l.type, "fixedPrice");
  assert.equal(l.price, 250);
  assert.equal(l.startPrice, null); // eBay does not return StartPrice for fixed-price items here
  assert.equal(l.watchers, null);
  assert.equal(l.bids, null);
  assert.equal(l.offers, 2);
  assert.equal(l.bestOfferEnabled, true);
  assert.equal(l.quantity, 2); // QuantityAvailable wins over Quantity
  assert.equal(l.endsAt, "2027-01-01T12:00:00.000Z");
});

test("missing fields are null, never invented; an item without an id is dropped", () => {
  const l = parseActiveList(PAGE, NOW).listings[2];
  assert.deepEqual(l, {
    itemId: "100000000003", title: null, url: "https://www.ebay.com/itm/100000000003", type: null, price: null,
    startPrice: null, currency: null, bids: null, watchers: null, bestOfferEnabled: null, offers: null, endsAt: null,
    timeLeft: null, quantity: null, pictureUrl: null, views: null, cardId: null,
  });
  assert.deepEqual(parseActiveList(ok("GetMyeBaySelling", active("<Item><Title>No id</Title></Item>")), NOW).listings, []);
  assert.deepEqual(parseActiveList(ok("GetMyeBaySelling", ""), NOW), { listings: [], pages: null, entries: null });
  const junk = parseActiveList(ok("GetMyeBaySelling", active("<Item><ItemID>100000000009</ItemID><WatchCount>many</WatchCount><SellingStatus><CurrentPrice>n/a</CurrentPrice><BidCount>1.5</BidCount></SellingStatus><TimeLeft>soon</TimeLeft></Item>")), NOW).listings[0];
  assert.deepEqual([junk.watchers, junk.price, junk.bids, junk.endsAt], [null, null, null, null]);
});

test("small helpers: listing type, durations, item url", () => {
  assert.deepEqual(["Chinese", "FixedPriceItem", "StoresFixedPrice", "AdType", null].map(listingType), ["auction", "fixedPrice", "fixedPrice", "other", null]);
  assert.equal(durationSeconds("PT0S"), 0);
  assert.equal(durationSeconds("P1DT1H1M1S"), 90061);
  assert.equal(durationSeconds("PT45M"), 2700);
  for (const bad of ["P1M", "P1Y2D", "P", "", "3 days", null]) assert.equal(durationSeconds(bad), null);
  assert.equal(itemUrl("123456789012", "http://www.ebay.com/itm/Some-Title/123456789012"), "https://www.ebay.com/itm/Some-Title/123456789012");
  for (const bad of ["https://ebay.com.evil.example/itm/1", "javascript:alert(1)", "not a url", "https://notebay.com/itm/1"]) assert.equal(itemUrl("123456789012", bad), "https://www.ebay.com/itm/123456789012");
});

test("sold and unsold lists: item rows only; buyer data never reaches a row", () => {
  const sold = parseSoldList(PAGE)!;
  assert.equal(sold.count, 2);
  assert.deepEqual(sold.items, [
    { itemId: "100000000101", title: "2097 Test Select Third Player PSA 9", type: "auction", price: 88.5, quantity: 1, at: "2026-12-10T20:15:00.000Z" },
    { itemId: "100000000102", title: "Synthetic lot A", type: "fixedPrice", price: 40, quantity: 2, at: "2026-11-30T01:00:00.000Z" },
  ]);
  const unsold = parseUnsoldList(PAGE)!;
  assert.deepEqual(unsold.items, [{ itemId: "100000000201", title: "Synthetic unsold card", type: "auction", price: 19.99, quantity: 1, at: "2026-11-08T00:00:00.000Z" }]);
  assert.equal(parseSoldList(ok("GetMyeBaySelling", "")), null);
  assert.equal(parseUnsoldList(ok("GetMyeBaySelling", "")), null);
});

test("GetItem details: best offer flag, end time, url, watchers, cert specifics; HitCount only if eBay sends it", () => {
  const d = parseItemDetails(ITEM("100000000001"));
  assert.deepEqual(d, {
    itemId: "100000000001", url: "https://www.ebay.com/itm/Synthetic-Title/100000000001", endsAt: "2026-12-26T18:00:00.000Z",
    bestOfferEnabled: true, offers: 1, watchers: 11, views: null, certs: ["23456789"],
  });
  assert.equal(parseItemDetails(ITEM("100000000001", "<HitCount>227</HitCount>")).views, 227);
  assert.deepEqual(parseItemDetails(ok("GetItem", "")), { itemId: null, url: null, endsAt: null, bestOfferEnabled: null, offers: null, watchers: null, views: null, certs: [] });
});

test("Vault match is exact: a cert number in the title or a cert specific equal to Card.cert, else null", () => {
  const vault = certIndex([{ id: "card-a", cert: "12345678" }, { id: "card-b", cert: "23456789" }, { id: "card-c", cert: " 0034567890 " }, { id: "card-d", cert: null }, { id: "card-e", cert: "55555555" }, { id: "card-f", cert: "55555555" }, { id: "card-g", cert: "123" }]);
  assert.equal(matchCard("2099 Test Chrome PSA 10 Cert 12345678", [], vault), "card-a");
  assert.equal(matchCard("PSA 10 #12345678", [], vault), "card-a");
  assert.equal(matchCard("No cert here", ["23456789"], vault), "card-b");
  assert.equal(matchCard("Cert 0034567890", [], vault), "card-c");
  assert.equal(matchCard("PSA 10 Cert 12345679", [], vault), null);          // one digit off
  assert.equal(matchCard("Lot of 123456789 cards", [], vault), null);        // 9 digits containing a cert is not the cert
  assert.equal(matchCard("Item 123456789012", [], vault), null);             // 12-digit item id
  assert.equal(matchCard("PSA 10 Cert 12345678", ["23456789"], vault), null); // two different cards
  assert.equal(matchCard("Cert 55555555", [], vault), null);                 // cert on two Vault rows
  assert.equal(matchCard("2099 Sample 123 /99", [], vault), null);           // short numbers never match
  assert.equal(matchCard(null, [], vault), null);
  assert.deepEqual(certCandidates("a 12345678 b 12345678 c 1234567 $12345678 1,234,567"), ["12345678", "1234567"]);
});

const fake = (handler: (call: ReadCall, inner: string) => string) => {
  const calls: { call: ReadCall; inner: string }[] = [];
  const t = async (call: ReadCall, inner: string) => { calls.push({ call, inner }); return handler(call, inner); };
  return { t, calls };
};
const CARDS = [{ id: "card-a", cert: "12345678" }, { id: "card-b", cert: "23456789" }];

test("response shape, counts, and one list call when everything fits on a page", async () => {
  const { t, calls } = fake(() => PAGE);
  const out = await collectSellerListings(t, { cards: CARDS, now: () => NOW });
  assert.deepEqual(Object.keys(out), ["fetchedAt", "counts", "listings", "sold", "unsold", "truncated", "notes"]);
  assert.equal(out.fetchedAt, NOW.toISOString());
  assert.deepEqual(out.counts, { active: 3, auctions: 1, fixedPrice: 1 });
  assert.deepEqual(Object.keys(out.listings[0]), ["itemId", "title", "url", "type", "price", "startPrice", "currency", "bids", "watchers", "bestOfferEnabled", "offers", "endsAt", "timeLeft", "quantity", "pictureUrl", "views", "cardId"]);
  assert.deepEqual(out.listings.map((l) => l.cardId), ["card-a", null, null]);
  assert.equal(out.truncated, false);
  assert.equal(out.sold?.count, 2);
  assert.equal(out.unsold?.count, 1);
  assert.deepEqual(calls.map((c) => c.call), ["GetMyeBaySelling"]);
  assert.match(calls[0].inner, /<SoldList><Include>true<\/Include><DurationInDays>60<\/DurationInDays>/);
});

test("no private data in the response: buyer and bidder ids, emails, postal codes, cost and value keys are absent", async () => {
  const { t } = fake((call, inner) => (call === "GetItem" ? ITEM(inner.match(/<ItemID>(\d+)/)![1]) : PAGE));
  const json = JSON.stringify(await collectSellerListings(t, { cards: CARDS, details: true, now: () => NOW }));
  for (const leak of ["synthetic_bidder_zz", "synthetic_buyer_qq", "synthetic_buyer_ww", "synthetic_seller", "example.invalid", "99999", "eBayAuthToken"]) assert.ok(!json.includes(leak), leak);
  assert.doesNotMatch(json, /"(cost|value|buyer|email|userId|address|token)"/i);
});

test("all pages are read, later pages ask only for the active list, and the page cap sets truncated", async () => {
  const pageOf = (n: number, pages: number) => ok("GetMyeBaySelling", active(`<Item><ItemID>2000000000${String(n).padStart(2, "0")}</ItemID><ListingType>Chinese</ListingType></Item>`, pages, pages));
  const three = fake((_c, inner) => pageOf(Number(inner.match(/<ActiveList>.*?<PageNumber>(\d+)/)![1]), 3));
  const out = await collectSellerListings(three.t, { cards: [], now: () => NOW });
  assert.equal(out.counts.active, 3);
  assert.equal(out.truncated, false);
  assert.equal(three.calls.length, 3);
  assert.ok(!three.calls[1].inner.includes("SoldList") && !three.calls[1].inner.includes("UnsoldList"));
  assert.ok(three.calls.every((c) => c.inner.includes(`<EntriesPerPage>${ENTRIES_PER_PAGE}</EntriesPerPage>`)));

  const many = fake((_c, inner) => pageOf(Number(inner.match(/<ActiveList>.*?<PageNumber>(\d+)/)![1]), 500));
  const capped = await collectSellerListings(many.t, { cards: [], now: () => NOW });
  assert.equal(many.calls.length, MAX_PAGES); // never unbounded
  assert.equal(capped.truncated, true);
  assert.ok(capped.notes.some((n) => n.includes(`${MAX_PAGES} of 500 pages`)));
});

test("details: GetItem only when asked, never more than the cap, and truncated says so", async () => {
  const items = Array.from({ length: 75 }, (_, i) => `<Item><ItemID>3000000000${String(i).padStart(2, "0")}</ItemID><ListingType>FixedPriceItem</ListingType><Title>Synthetic ${i}</Title></Item>`).join("");
  const handler = (call: ReadCall, inner: string) => (call === "GetItem" ? ITEM(inner.match(/<ItemID>(\d+)/)![1]) : ok("GetMyeBaySelling", active(items, 1, 75)));

  const plain = fake(handler);
  const a = await collectSellerListings(plain.t, { cards: CARDS, now: () => NOW });
  assert.equal(plain.calls.filter((c) => c.call === "GetItem").length, 0);
  assert.ok(a.listings.every((l) => l.views === null && l.bestOfferEnabled === null && l.cardId === null));

  const full = fake(handler);
  const b = await collectSellerListings(full.t, { cards: CARDS, details: true, now: () => NOW });
  assert.equal(full.calls.filter((c) => c.call === "GetItem").length, MAX_DETAIL_CALLS);
  assert.equal(MAX_DETAIL_CALLS, 60);
  assert.equal(b.truncated, true);
  assert.ok(b.notes.some((n) => n.includes("60 listings ending soonest of 75")));
  assert.equal(b.listings[0].bestOfferEnabled, true);
  assert.equal(b.listings[0].endsAt, "2026-12-26T18:00:00.000Z");
  assert.equal(b.listings[0].url, "https://www.ebay.com/itm/Synthetic-Title/300000000000");
  assert.equal(b.listings[0].cardId, "card-b"); // from the cert item specific
  assert.equal(b.listings[0].views, null);       // eBay no longer sends HitCount
  assert.equal(b.listings[74].bestOfferEnabled, null);
  assert.equal(b.listings[74].cardId, null);
});

test("failures: a failed list call throws eBay's message; a failed or mismatched GetItem only costs that row its details", async () => {
  const bad = `<?xml version="1.0"?><GetMyeBaySellingResponse><Ack>Failure</Ack><Errors><ShortMessage>Auth token is invalid.</ShortMessage><LongMessage>Validation of the authentication token in API request failed.</LongMessage></Errors></GetMyeBaySellingResponse>`;
  assert.deepEqual(callStatus(bad), { ok: false, ack: "Failure", error: "Auth token is invalid." });
  await assert.rejects(collectSellerListings(fake(() => bad).t, { cards: [] }), /eBay GetMyeBaySelling failed: Auth token is invalid\./);
  await assert.rejects(collectSellerListings(fake(() => "<html>gateway</html>").t, { cards: [] }), /no Ack/);

  const f = fake((call, inner) => {
    if (call !== "GetItem") return PAGE;
    const id = inner.match(/<ItemID>(\d+)/)![1];
    if (id === "100000000002") throw new Error("network");
    return ITEM(id === "100000000003" ? "100000000999" : id);
  });
  const out = await collectSellerListings(f.t, { cards: CARDS, details: true, now: () => NOW });
  assert.equal(out.listings[0].bestOfferEnabled, true);
  assert.equal(out.listings[1].endsAt, "2027-01-01T12:00:00.000Z");
  assert.equal(out.listings[2].url, "https://www.ebay.com/itm/100000000003");
  assert.ok(out.notes.some((n) => n.startsWith("Details failed for 2 listing")));
  assert.equal(out.truncated, true); // partial data is never reported as whole

  const noVault = await collectSellerListings(fake(() => PAGE).t, { cards: null, now: () => NOW });
  assert.ok(noVault.listings.every((l) => l.cardId === null));
  assert.ok(noVault.notes.some((n) => n.startsWith("Vault match not available")));
});

test("partial reads: an empty page before the last, or none of the listings eBay counted, is an error; a slow eBay stops details and says so", async () => {
  const one = (n: number) => `<Item><ItemID>4000000000${String(n).padStart(2, "0")}</ItemID><ListingType>Chinese</ListingType></Item>`;
  const gap = fake((_c, inner) => ok("GetMyeBaySelling", active(/<ActiveList>.*?<PageNumber>2</.test(inner) ? "" : one(1), 3, 3)));
  await assert.rejects(collectSellerListings(gap.t, { cards: [] }), /eBay GetMyeBaySelling returned no listings on page 2 of 3/);
  assert.equal(gap.calls.length, 2);
  await assert.rejects(collectSellerListings(fake(() => ok("GetMyeBaySelling", active("", 1, 5))).t, { cards: [] }), /no listings on page 1 of 1 \(5 expected\)/);
  const none = await collectSellerListings(fake(() => ok("GetMyeBaySelling", active("", 0, 0))).t, { cards: [] }); // nothing listed is not an error
  assert.deepEqual([none.counts.active, none.truncated], [0, false]);

  let clock = NOW.getTime();
  const items = Array.from({ length: 20 }, (_, i) => one(i)).join("");
  const slow = fake((call, inner) => { if (call === "GetItem") { clock += 10_000; return ITEM(inner.match(/<ItemID>(\d+)/)![1]); } return ok("GetMyeBaySelling", active(items, 1, 20)); });
  const out = await collectSellerListings(slow.t, { cards: [], details: true, concurrency: 1, detailBudgetMs: 25_000, now: () => new Date(clock) });
  assert.equal(slow.calls.filter((c) => c.call === "GetItem").length, 3);
  assert.equal(out.truncated, true);
  assert.ok(out.notes.some((n) => n.startsWith("Details not read for 17 listing(s)")));
});

test("request bodies carry no credentials and item ids are digits only", () => {
  assert.ok(!sellingRequest(1).includes("RequesterCredentials"));
  assert.equal(itemRequest("123"), "<ItemID>123</ItemID><IncludeItemSpecifics>true</IncludeItemSpecifics><IncludeWatchCount>true</IncludeWatchCount>");
  assert.throws(() => itemRequest("1</ItemID><x>"));
});

// ---------- Read-only guard: the route and this library may name no Trading call but the read ones ----------

const here = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const ROUTE = here("../app/api/seller/listings/route.ts");
/** Everything the route may import. Only seller-listings knows eBay's calls; the others must not mention eBay at all. */
const ROUTE_IMPORTS = ["next/server", "@soccer-card-radar/db", "@/lib/admin", "@/lib/seller-read", "@/lib/fetch-all", "@/lib/seller-listings"];
const NO_EBAY = { admin: here("./admin.ts"), "seller-read": here("./seller-read.ts"), "fetch-all": here("./fetch-all.ts") };
const SOURCES = { route: ROUTE, lib: here("./seller-listings.ts") };

/** Trading API call names are Verb + Noun in PascalCase. Any word starting with a verb below that is not a read call fails. */
const VERBS = "Add|Revise|Relist|End|Verify|Respond|Place|Complete|Set|Delete|Leave|Send|Upload|Remove|Confirm|Extend|Issue|Revoke|Disable|Save|Move|Get|Fetch|Validate|Reverse|Cancel|Approve|Update|Create|Withdraw|Decline|Accept|Counter";
/** Response field names (not calls) that happen to start with a verb. EndTime = ListingDetails.EndTime. */
const FIELDS = ["EndTime"];
const callNames = (src: string) => [...new Set([...src.matchAll(new RegExp(`(?<![A-Za-z.])(?:${VERBS})[A-Z][A-Za-z]*`, "g"))].map((m) => m[0].replace(/(Request|Response)$/, "")))].filter((n) => !FIELDS.includes(n));

const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
/** Every name a module exports, however it is written: declarations, `export { a as B }`, default, re-exports. */
function exportedNames(source: string): string[] {
  const src = stripComments(source), names: string[] = [];
  for (const m of src.matchAll(/\bexport\s+(?:declare\s+)?(?:async\s+)?(?:function\s*\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.push(m[1]);
  for (const m of src.matchAll(/\bexport\s+(?:const|let|var)\s+[{[]([^=]*)=/g)) names.push(`destructured:${m[1].trim()}`);
  for (const m of src.matchAll(/\bexport\s*(?:type\s*)?\{([^}]*)\}/g)) for (const part of m[1].split(",")) { const n = part.trim().split(/\s+as\s+/).pop()!.trim(); if (n) names.push(n); }
  if (/\bexport\s+default\b/.test(src)) names.push("default");
  if (/\bexport\s*\*/.test(src)) names.push("*");
  return names;
}
const importsOf = (source: string) => [...stripComments(source).matchAll(/\b(?:import|export)\b[^;'"`]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)|\bimport\s*["']([^"']+)["']|\brequire\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]);

test("read-only: only GetMyeBaySelling and GetItem are named; no write call and no database write", () => {
  for (const [name, src] of Object.entries(SOURCES)) {
    const extra = callNames(src).filter((n) => !(READ_CALLS as readonly string[]).includes(n));
    assert.deepEqual(extra, [], `${name} names a Trading call that is not a read call: ${extra.join(", ")}`);
    assert.doesNotMatch(src, /\.(insert|update|upsert|delete|rpc)\s*\(/, `${name} writes to the database`);
  }
  assert.deepEqual([...READ_CALLS], ["GetMyeBaySelling", "GetItem"]);
  assert.deepEqual(importsOf(SOURCES.lib), []); // the library is self-contained: nothing else can hide a call
  assert.deepEqual([...new Set([...ROUTE.matchAll(/https?:\/\/[^\s"'`]+/g)].map((m) => m[0]))], ["https://api.ebay.com/ws/api.dll"]);
  assert.match(ROUTE, /"X-EBAY-API-CALL-NAME": name\b/); // the call name can only be a ReadCall
  assert.match(ROUTE, /signal: AbortSignal\.timeout\(EBAY_TIMEOUT_MS\)/);
  assert.match(ROUTE, /export const dynamic = "force-dynamic"/);
  // The guard itself works: a write call slipped into the source would be caught.
  assert.deepEqual(callNames('fetch(x, { headers: { "X-EBAY-API-CALL-NAME": "ReviseItem" } }); <EndItemRequest> RespondToBestOffer AddFixedPriceItem'), ["ReviseItem", "EndItem", "RespondToBestOffer", "AddFixedPriceItem"]);
});

test("read-only: the route exports GET as its only HTTP method, however an export is written", () => {
  const names = exportedNames(ROUTE);
  assert.deepEqual(names.sort(), ["GET", "dynamic", "maxDuration"]);
  assert.deepEqual(names.filter((n) => METHODS.includes(n)), ["GET"]);
  // The detector sees every way of exporting a method.
  const sneaky: Record<string, string> = {
    'export const POST = GET;': "POST",
    'export { GET as POST };': "POST",
    'export {\n  handler as DELETE,\n};': "DELETE",
    'export async function PUT(req: Request) {}': "PUT",
    'export function PATCH() {}': "PATCH",
    'export let OPTIONS = GET;': "OPTIONS",
    'export { POST } from "../other/route";': "POST",
    'export * from "../other/route";': "*",
    'export default GET;': "default",
    'export const { POST } = handlers;': "destructured:POST }",
  };
  for (const [code, want] of Object.entries(sneaky)) assert.ok(exportedNames(`export async function GET() {}\n${code}`).includes(want), code);
  assert.deepEqual(exportedNames("// export const POST = 1;\n/* export { GET as POST } */\nexport async function GET() {}"), ["GET"]);
});

test("read-only: the route imports only the listed modules, and none of the others touches eBay", () => {
  assert.deepEqual(importsOf(ROUTE).sort(), [...ROUTE_IMPORTS].sort());
  for (const [name, src] of Object.entries(NO_EBAY)) {
    assert.doesNotMatch(src, /ebay|api\.dll|\bfetch\s*\(/i, `${name} must not talk to eBay`);
    assert.deepEqual(callNames(src).filter((n) => /Item|Offer|Selling|Order|Listing/.test(n) && !(READ_CALLS as readonly string[]).includes(n)), [], name);
  }
  assert.deepEqual(importsOf('import a from "x";\nimport { b } from "@/lib/y";\nconst c = await import("z");\nexport { d } from "./w";\nimport "side";\nconst e = require("q");'), ["x", "@/lib/y", "z", "./w", "side", "q"]);
});

test("E1: the route checks who is calling before it reads the eBay token", () => {
  const src = stripComments(ROUTE);
  const auth = src.indexOf("sellerReadAuthorized("), admin = src.indexOf("requireAdmin(req)"), token = src.indexOf("process.env.EBAY_USER_TOKEN");
  assert.ok(auth > 0 && admin > auth, "the read-token check and the requireAdmin fallback are both present, in that order");
  assert.ok(token > admin, "EBAY_USER_TOKEN is read only after the auth check");
  assert.match(src, /const denied = requireAdmin\(req\);\s*if \(denied\) return denied;/);
});
