# E1 Read-only "my eBay listings" endpoint for the eBay agent (Karim, Dec 22 2026)

Status: in progress. Built on branch feat/E1-seller-listings (local only: not pushed, not merged, not deployed). Tests
and build green. Checker (code mode): Fail 5, no blockers (Dec 22 2026); all five fixed in a second commit; re-check
open. No live eBay call has been made: the builder has no token.
Approval relayed by the coordinator = build on a branch only (Karim, Dec 22 2026: the eBay agent must read his live
listings through eBay's API, not browser automation; eBay's User Agreement bans automated browsing). Merge and deploy
wait for Karim's "ship".

Id: E1. Size: S (one route, one pure library, one read-token helper, one line in the site lock). Risk: low. It reads; it cannot change a listing, and
it does not write to the database. The one thing to watch is that it returns private selling data, so it sits behind
the site lock plus its own check.

## Why
The eBay workstream needs to see what is live on Karim's eBay account (price, bids, watchers, offers, time left) to
draft listing advice. Reading eBay pages with a browser is against eBay's User Agreement; the Trading API with the
token the app already holds is the allowed route.

## Scope
- `apps/dashboard/src/app/api/seller/listings/route.ts` (new): GET only, `dynamic = "force-dynamic"`.
- `apps/dashboard/src/lib/seller-listings.ts` + `seller-listings.test.ts` (new): request bodies, XML -> typed rows,
  Vault cert match, paging and caps. Pure; the route injects the HTTP call, so the library never sees the token.
- `apps/dashboard/src/lib/seller-read.ts` + `seller-read.test.ts` (new): the `SELLER_READ_TOKEN` check.
- `apps/dashboard/src/middleware.ts` (one added line) + `src/lib/middleware.test.ts` (new, runs the real middleware):
  the site lock lets that bearer through to GET /api/seller/listings and to nothing else.
- `.env.example`: the variable's name, no value.
- One new env var, `SELLER_READ_TOKEN` (see below). `src/lib/admin.ts` is unchanged.
- No UI, no nav change, no table, no migration, no database write, no cron, no new dependency.
- Not touched: src/app/collection, the shell/masthead, global styles (ticket R1's area).

## Acceptance criteria
1. `GET /api/seller/listings` returns `{ fetchedAt, counts: {active, auctions, fixedPrice}, listings: [...],
   sold, unsold, truncated, notes }`. Each listing: `itemId, title, url, type (auction | fixedPrice | other), price,
   startPrice, currency, bids, watchers, bestOfferEnabled, offers, endsAt, timeLeft, quantity, pictureUrl, views,
   cardId`.
2. All ActiveList pages are read (200 per page), never more than 10 pages; hitting the cap sets `truncated: true` and
   a note. A page with no listings before the last page (or no listings at all when eBay counts some) is a 502
   error, not a short list.
3. `sold` and `unsold`: last 60 days (eBay's maximum), from the same first call: `{ days, count, items: [{ itemId,
   title, type, price, quantity, at }] }`, first 200 rows each, a note when there are more.
4. GetItem is called only with `?details=1` (alias `?views=1`), for at most 60 listings (those ending soonest).
   `truncated: true` plus a note with the number whenever details are incomplete: more than 60 listings, any GetItem
   that failed, or eBay so slow that the 25 s details budget ran out.
5. Read-only: the only Trading calls are GetMyeBaySelling and GetItem. A unit test fails if the route or the library
   names any other Trading call; if the route exports anything but GET, `dynamic` and `maxDuration` (`export const
   POST`, `export { GET as POST }`, re-exports and default exports included); if it imports a module outside its
   fixed list; if one of those other modules mentions eBay; if it calls another URL; or if it writes to the database.
6. Not public. Allowed: `Authorization: Bearer <SELLER_READ_TOKEN>` on GET (timing-safe compare; unset or empty
   never authorises), or a logged-in browser calling from a page of the site (same-site Origin/Referer), or a session
   plus `x-admin-token`. No session and no read token = 401; a session without any of those = 403. Neither carries
   data. CRON_SECRET is not accepted by this route. The read token opens no other route or page and no other method
   (middleware test).
7. The response never holds the token, buyer or bidder ids, emails or addresses, or a card's cost or value.
8. A field eBay did not send is `null`. Nothing is filled in.
9. `cardId` is the Vault card whose `Card.cert` equals a 7-10 digit number in the title (or, with details, in a
   "cert" item specific). No number, no such cert, two different cards, or a cert on two Vault rows = `null`.
10. `pnpm --filter @soccer-card-radar/dashboard test` and `pnpm build` pass.
11. Each eBay call has a 15 s timeout; a timed-out list call returns the 502 JSON error.

## How to call it
Scheduled agent:

    curl -s -H "Authorization: Bearer $SELLER_READ_TOKEN" https://soccer-card-radar.vercel.app/api/seller/listings

Add `?details=1` for bestOfferEnabled, eBay's exact end time, eBay's own item URL and the cert item specific (up to 60
extra eBay calls).

From a logged-in browser: typing the URL into the address bar gets 403, because the browser sends no Origin or
Referer for a typed address. Call it from a page of the site instead (open any page of the app, then in the browser
console: `fetch("/api/seller/listings").then(r => r.json()).then(console.log)`), or use the read token.

Errors: 502 `{ status: "failed", error }` with eBay's short message (for example an expired token), a timeout, or an
incomplete page.

## Env var: SELLER_READ_TOKEN (new; Karim sets it in Vercel)
- A long random string that Karim creates and sets in Vercel (Production), marked sensitive. Never in git, chat or a
  screenshot. The scheduled eBay agent gets the same string.
- It only reads: GET /api/seller/listings. It cannot run a cron job, open a page or reach any other API route.
- Until it is set, the token route is closed (an unset or empty value never authorises); the endpoint then works only
  from a page of the site in a logged-in browser.
- Changing it in Vercel (and redeploying) cuts off the old value.

## What eBay's docs say (developer.ebay.com, Trading API reference, read Dec 22 2026)
- GetMyeBaySelling ActiveList returns: ItemID, Title, ListingType, StartPrice, BuyItNowPrice, Quantity,
  QuantityAvailable, TimeLeft, WatchCount, BestOfferDetails.BestOfferCount, SellingStatus.BidCount / CurrentPrice,
  ListingDetails.StartTime, PictureDetails.GalleryURL. EntriesPerPage maximum 200. Sold/Unsold DurationInDays max 60.
- It does not document BestOfferEnabled, EndTime or ViewItemURL for the active list. So without details:
  `bestOfferEnabled` is `true` only when offers exist, else `null`; `endsAt` = fetch time + eBay's TimeLeft;
  `url` = `https://www.ebay.com/itm/<itemId>`. GetItem (details) supplies all three.
- eBay leaves out WatchCount and BestOfferCount when zero, and StartPrice on fixed-price items. Those come back
  `null`, which for watchers and offers on a live listing means none.
- `Item.HitCount` (page views) was retired in Feb 2022 (schema 1247) and is no longer in GetItem's response.
  `views` is therefore `null`; the code reads the field if eBay ever sends it.

## What it cannot do
- No page views, impressions or click-through. Those need the REST Analytics API (traffic report) and an OAuth user
  token with sell scopes. The app's token is an Auth'n'Auth Trading token. Later ticket.
- No write of any kind: it cannot revise, end, relist or create a listing, or answer an offer.
- No offer amounts (only the count), no buyer or bidder identity.
- No cost or value: the agent reads those from the database by `cardId`.
- Raw cards and slabs whose title has no cert number are not matched (`cardId: null`).
- More than 2,000 active listings, or more than 60 listings with details, are cut off (`truncated: true`).

## Decisions made while building (Karim or the coordinator can override)
- `?details=1` is the real name of the GetItem switch, because views no longer exist; `?views=1` does the same.
- `sold` / `unsold` carry item rows, not only counts: they come in the same call at no extra cost. The buyer block is
  cut out before parsing.
- Extra fields beyond the brief: `currency`, `timeLeft`, `pictureUrl`.
- If the Vault read fails the listings still come back, with `cardId: null` and a note.
- Fixtures in the test are synthetic (made-up ids, titles, prices, names); no real data is in the repo.

## Not verified
- No live call: the builder cannot read EBAY_USER_TOKEN. After deploy the coordinator runs, once:

      curl -s -H "Authorization: Bearer $SELLER_READ_TOKEN" https://soccer-card-radar.vercel.app/api/seller/listings | jq '{counts, truncated, first: .listings[0], notes}'

  and compares `counts.active` and the first listing with eBay > Selling > Active. Then the same with `?details=1`.

## Post-deploy checklist (coordinator, after Karim's "ship" and after SELLER_READ_TOKEN is set in Vercel)
1. `/api/health` is up; the one-line call above returns 200 with `counts.active` equal to eBay > Selling > Active.
2. Without the header the same URL returns 401; the read token on another route (for example /api/snipe/wins)
   returns 401.
3. WatchCount: does the list call (no `?details`) return `watchers` for a listing that eBay shows as watched? If it is
   null there but filled with `?details=1`, the list call does not return it and the ticket/notes get corrected.
4. Sold price: for a sale that closed on an accepted Best Offer, is `sold.items[].price` the accepted offer amount or
   the listing price? Compare with eBay > Selling > Sold. If it is the listing price, the field is wrong for offers
   and needs a follow-up (documented alternatives in the response: Transaction.TotalTransactionPrice).
5. `?details=1`: `bestOfferEnabled` and `endsAt` agree with one listing's page; `truncated` is false when all GetItem
   calls worked.

## Test results (Dec 22 2026, after the checker fixes)
- `pnpm --filter @soccer-card-radar/dashboard test`: 196 pass, 0 fail (20 new: 17 seller-listings, 1 seller-read,
  2 middleware). Mutation check: loosening the path test in seller-read.ts makes the middleware and seller-read
  tests fail.
- `pnpm build`: 5 of 5 tasks successful; `/api/seller/listings` is a dynamic route.
- Local `next start` (production mode, synthetic secrets, no eBay token): no credentials 401; read token reaches the
  handler (502 "EBAY_USER_TOKEN is not set"); cron secret 403; read token on /api/snipe/wins 401, on /collection 307
  to the login, with POST 401.
