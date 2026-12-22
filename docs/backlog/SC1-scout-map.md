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
10. Only http(s) links are rendered; eBay buttons only for ebay.* hosts (the file is data, not trusted markup).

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
- Open: checker (code mode) has not reviewed this branch; Karim's "ship".
