# SC1 Scout: rookie travel map (Karim, Dec 22 2026: "Just swarm it")

Status: in progress (branch feat/SC1). Approval was relayed by the coordinator as Karim's "Just swarm it" = build on a
branch only. Not checked, not shipped. No merge, deploy, push or database write until Karim says "ship".

Id: SC1. Size: M (one page, one loader, one static data file, three small client libraries). Risk: low.

## Why
A card scout's travel map: see where the rookies from the card checklists play, by league and club, and jump from a
league or club to the player, his rookie cards, his season and his games, with eBay searches one tap away.

## Scope (files; no tables, no migration, no API route, no env change)
- `apps/dashboard/src/data/scout.json` (new): the one static data source. Ships with 2 fake sample players
  ("Sample Player A/B"); the coordinator replaces the file with real data.
- `apps/dashboard/src/lib/scout.ts` + `scout.test.ts` (new): typed loader (`loadScout`), ranking, top 5, city markers,
  fly-to maths, URL safety, display formatters. Pure, no dependencies.
- `apps/dashboard/src/app/scout/` (new): `page.tsx` (server), `scout-view.tsx`, `globe.tsx` (client), `scout.module.css`.
- `apps/dashboard/src/app/nav-bar.tsx`: one new entry "Scout". No other control added.
- `apps/dashboard/package.json`: `d3-geo`, `topojson-client`, `world-atlas` (110m land, about 100 KB of JSON, loaded
  only on /scout) and their type packages. No WebGL library (the repo ships none).
- `apps/dashboard/test/uat/sc1.uat.js` (new): Playwright UAT at 1280 and 390.
- Login: nothing to change. `src/middleware.ts` already locks every path except its OPEN list; /scout is not on it.

## Acceptance criteria
1. /scout renders behind the same login as the other tabs (with AUTH_PASSWORD set, /scout redirects to /login).
2. The nav has exactly one new entry, "Scout", marked current on /scout.
3. Left list shows every league in the data; each shows at most its top 5 rookies ranked by season rating, highest
   first. A null rating ranks last; ties keep the file's `rank`, then name.
4. The globe spins by drag and shows one marker per club city that has a rookie (clubs sharing a city share a marker).
5. Picking a league (its top rookie), a rookie or a marker flies the globe to that club's city (animated; instant with
   reduced motion) and opens the player panel.
6. Panel: name, age, club, city, rookie cards (set, season, number), season line (apps, starts, goals, assists, average
   rating), per-game strip (date, opponent, score, rating, minutes, goals/assists). A game with `highlight_url` has a
   "Watch" link; eBay buttons come from the `ebay` array; both open in a new tab.
7. No prices anywhere on the page. The loader keeps only the documented fields, so a price field in the file is never
   rendered.
8. Missing data does not break the page: null rating, empty games, no cards, no eBay links, no coordinates (player is
   listed, panel opens, globe does not move), empty or malformed file (empty state).
9. Works at 390px wide with no horizontal page scroll.
10. Only https links without credentials are rendered. eBay buttons only for an explicit list of eBay's own sites
    (ebay.com, .co.uk, .de, .fr, .it, .es, .ca, .com.au and their www. forms), no port, no rover.* (the file is data,
    not trusted markup). (Tightened after the checker's review, Dec 22 2026.)

## Decisions made while building (Karim or the coordinator can override)
- Ranking follows the season rating, not the file's `rank` field (the brief says "ranked by season rating"); `rank`
  only breaks ties. The displayed rank is the computed position.
- Picking a league selects its top-ranked rookie. A city with several rookies gets a "Rookies in this city" switcher in
  the panel rather than several overlapping markers.
- A "Whole globe" button appears once the globe is zoomed (the fly-to zooms in; there was no way back otherwise).
- Sample data uses fake names and clubs on two real city coordinates so the fly-to is visible.

## Not in scope (flagged)
- Real player data, stats refresh, or any scrape (the coordinator supplies scout.json).
- Prices, values, links into the Vault or Snipe board, club badges, player photos.

## Change note (builder, Dec 22 2026, branch feat/SC1, local only: not pushed)
- New: `src/data/scout.json` (2 fake sample players), `src/lib/scout.ts` + `scout.test.ts` (14 tests), `src/app/scout/`
  (`page.tsx`, `scout-view.tsx`, `globe.tsx`, `scout.module.css`), `test/uat/sc1.uat.js`. Changed: `nav-bar.tsx` (+1 entry),
  `package.json` / lockfile (d3-geo, topojson-client, world-atlas + types).
- Globe: d3-geo orthographic on SVG with world-atlas countries-110m; no WebGL. /scout is 53.7 kB (141 kB first load),
  prerendered static; the middleware lock still applies.
- Tests: dashboard 145/145 (14 new), shared 152/152, `pnpm build` 5/5 green.
- UAT (Chrome, port 3100, sample data): `sc1.uat.js` 67/67 at 1280 and 390 plus reduced motion; login check 2/2 on a
  server started with a throwaway AUTH_PASSWORD (/scout -> /login?next=/scout). Screenshots: docs/backlog/uat/SC1/.
- Open at that point: checker review (done below); Karim's "ship".

## Checker findings and fixes (checker: Fail, 3 Important, 8 Minor; relayed by the coordinator Dec 22 2026)
Fixed in a separate commit on feat/SC1 (local only: not pushed).
- Important 1 (eBay host filter): the pattern is gone. `EBAY_HOSTS` in scout.ts is an explicit list (8 eBay sites and their
  www. forms); `ebayUrl` needs https, a listed host, no credentials, no port; rover.* is not on the list. `safeUrl`
  (highlight and source links) is https only and rejects credentials. Negative tests: ebay.com.co, ebay.xyz, ebay.io,
  http://, user:pw@, a port, rover.ebay.com (and ebay.us, m.ebay.com, look-alike hosts).
  Consequence for the data file: an eBay link on any other host (ebay.us short links, m.ebay.com, other country sites) or
  any http:// link is dropped without a message.
- Important 2 (Log out pushed off-screen at 390): masthead.module.css under 720px: tab padding 6px, no gap; under 380px
  14px type; Log out is pinned (sticky) as a fallback on anything narrower. All five tabs and Log out fit one row at 390,
  375 and 360. This is the shared masthead, so every tab changes at phone width. UAT asserts Log out in view on /scout,
  /snipe and /collection at 390, and the row fit at 390, 375 and 360.
- Important 3 (globe swallowed vertical swipes): `touch-action: pan-y`. On a phone a sideways drag spins the globe and a
  vertical swipe scrolls the page, so a phone cannot tilt the globe north/south by drag; picks still fly to any city.
- Minor 4: the "every shipped player has a marker" assertion moved to a fixture; the shipped-file test only needs the
  file to load clean with no price field.
- Minor 5: a rookie joins the nearest marker of the same named city within 30 km (`SAME_CITY_KM`), or any marker within
  5 km (`SAME_SPOT_KM`); real distances, not a degree box.
- Minor 6: ratings (season and game) outside 0 to 10 become null; game dates must be real YYYY-MM-DD days, others are
  shown as written and sorted last; `fmtDay` no longer formats Feb 31; `updated` uses the same check.
- Minor 8: the live region is one always-mounted line holding the picked player's name (not the whole panel); the phone
  scroll-to-globe runs in an effect after the panel renders and jumps under reduced motion; the league list is a
  labelled `section`, not a second `nav`.
- Minor 9: globe drag ignores non-primary pointers and follows only the pointer that started it.
- Minor 7, 10 and 11: left as they are by the coordinator's decision. The builder was given the numbers only, not the
  text of these three findings; see the checker's report for what they say.
- Volume (coordinator: about 10 leagues, up to 5 rookies each, long names): `SCOUT_FIXTURE=<path>` makes /scout read
  another file in local dev (ignored in production, like COLLECTION_FIXTURE). `test/uat/make-sc1-fixture.js` writes a
  synthetic 10-league, 49-player file with long names, shared cities, a rookie with no coordinates, a bad game date and a
  12-game strip. Found and fixed with it: city labels collided at city zoom, so only the picked city is labelled and it is
  drawn on top; long names wrap inside the panel and are cut to one line in the list.
- Results: dashboard tests 151/151 (20 in scout.test.ts), shared 152/152, `pnpm build` 5/5 green (/scout 54 kB, static).
  UAT (Chrome, port 3100): flow on the shipped sample 84/84 (1280, 390, plus 375/360 nav fit and reduced motion); volume
  on the fixture 44/44 (1280 and 390); login 2/2. Screenshots regenerated in docs/backlog/uat/SC1/ (scout-volume-* are
  the fixture; all synthetic).
- Open: checker re-check of the fix commit; Karim's "ship".

## Checker re-check and fixes (relayed by the coordinator Dec 22 2026: the three Important fixes pass; 1 new Important, 2 Minor)
Fixed in a third builder commit on feat/SC1 (local only: not pushed). `src/data/scout.json` (real data since 7b28519) not touched.
- Important (UAT hard-wired to the sample in the shipped file): the two-player sample now lives in
  `test/uat/fixtures/sc1-sample.json` and the flow run needs `SCOUT_FIXTURE` pointing at it (it stops with a message
  otherwise). New `REAL=1` run on the shipped file names no player: every league in the file listed (10), top 5 per
  league, every listed rookie opened, every link https and new-tab, no price text, no horizontal overflow, panel fits,
  at 1280 and 390.
- Minor (swipe asserted by style only): the 390 flow now sends real touch swipes to the globe (CDP touch events) and
  checks `window.scrollY`: up and down scroll the page and leave the globe alone; sideways spins it and does not scroll.
- Minor (a scroll swipe tilted the globe first): a touch moves nothing until it has travelled 8px and is mostly sideways
  (`dragIntent` in scout.ts, unit-tested); a mostly vertical one never moves the globe; `pointercancel` puts the view
  back. Mouse drags are unchanged. The swipe UAT fails on the previous globe.tsx (tilt of 3.5 degrees) and passes now.
- Results: dashboard tests 152/152 (21 in scout.test.ts), shared 152/152, `pnpm build` 5/5 green. UAT (Chrome, port 3100):
  flow on the sample fixture 88/88; volume fixture 44/44; real data 26/26 (49 rookies, 347 links: 196 eBay, 102 Watch);
  login 2/2. The loader keeps everything in the real file (196/196 eBay links, 102/102 highlights, 49/49 sources and
  ratings, 239/239 games; 40 city markers, no rookie without coordinates).
- Screenshots: docs/backlog/uat/SC1/ (scout-real-* are the shipped data; the rest are synthetic fixtures).
- Open: checker re-check of this commit; Karim's "ship".
