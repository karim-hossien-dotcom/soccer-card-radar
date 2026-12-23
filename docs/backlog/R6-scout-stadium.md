# R6 Scout: fly to the stadium (Karim, Dec 23 2026: "go")

Status: in progress, built on branch `feat/R6-scout-stadium` (off main dcdabce), local only. Approval to build: Karim,
Dec 23 2026, in the card chat ("go" to the plan below), relayed to the builder by the coordinator; the builder did not
see the message itself. Scope change (Karim, Dec 23 2026, 12:46 PM ET, relayed by the coordinator): "remove the badge,
just zoom in to the stadium." Not shipped. No push, merge, deploy, schema change or database write.

Id: R6 (free). Size: M. Risk: medium. One new dependency (`maplibre-gl` 6.x, BSD-3, approved in the brief), one new
outside host the browser talks to (`tiles.openfreemap.org`), one build-time file copy. No schema, no API, no env.

## Why
Picking a player should show where he plays: the globe turns to his club's country and keeps going down, in one move
with no stop and no badge, to street level, and lands on the stadium with its outline and name (Senny Mayulu, Paris Saint-Germain, Parc des Princes).

## Scope
- New (apps/dashboard): `src/app/scout/stadium-map.tsx` (MapLibre map; club and stadium as a text label in its corner),
  `src/lib/stadium.ts` + test (stadium lookup, flight plan, the frame-by-frame dive (`diveFrame`) and runner, map-or-globe choice, outline pick),
  `src/lib/scout-map-style.ts` (map style, attribution), `src/data/stadiums.json`, `test/uat/r6.uat.js`.
- New: `tools/scout/stadiums.py` (fills `stadiums.json` from OpenStreetMap Nominatim).
- Changed: `scout-view.tsx`, `globe.tsx` (one optional prop), `scout.module.css`, `scout/page.tsx`, `next.config.js`
  (copies MapLibre's worker file into `public/`, git-ignored), `.gitignore`, `package.json`, lockfile.
- Not touched: middleware, database, env, API routes, scout.json, the other pages.

## Acceptance criteria (test in brackets)
1. The street map loads only on Scout, in the browser, by dynamic import; flat vector style in the site's colours, globe
   projection at rest, no raster, no sprite, no key (unit: style test; UAT: login page requests no map code).
2. League list, class filter, markers (buttons), "Whole globe", player panel and keyboard access all still work (UAT).
3. A pick flies in ONE continuous move of about 6 s: the globe turns to the place and keeps going down to the stadium at
   zoom 16, pitch 40 (turn, zoom and tilt overlap; the camera never stands still). A club with no row: one move to the
   city, about 2.5 s. At the landing: stadium name label; outline highlighted where the tiles hold it (unit: plan,
   `diveFrame`, runner; UAT: phases, duration and a camera sample every 100 ms read from the page).
4. Reduced motion: one jump to the end state (unit + UAT).
5. A second press on the open player, or "Whole globe", flies back out (unit `nextPress`; UAT).
6. Map code, style, tiles or WebGL missing, or no first frame in 12 s: the SVG globe stays and works (unit
   `chooseEngine`; UAT with the tile host blocked).
7. No badge: no shield, no crest, no image. The club name and the stadium name are shown as text only, in the map's
   corner, from the start of the flight until it flies back out (unit: no badge file, no svg/img in the map code; UAT:
   the label's markup). No price on the map or the label (unit + UAT).
8. Every `stadiums.json` row: valid lat/lng, within 60 km of the club's city in scout.json, club spelled as scout.json
   spells it; missing clubs are printed (unit).
9. Attribution on the map, always open: "OpenFreeMap © OpenMapTiles Data from OpenStreetMap", three links (unit + UAT).

## Stadium data
79 of 80 clubs have a row (stadium, lat, lng, source; no colours: nothing shows them). 78 rows are what OpenStreetMap
Nominatim returned (one search per club, 1.1 s apart, Dec 23 2026).
- Gangwon FC: added Dec 23 2026 from the English Wikipedia article "Chuncheon Songam Sports Town" (coordinates
  37°51'21.87"N 127°41'27.79"E; tenants list "Gangwon FC (2009-present)"), about 4 km from Chuncheon in scout.json.
  The club also plays home games in Gangneung; the row is its Chuncheon ground.
- Casa Pia AC: row removed (checker, Dec 23 2026). It had the Estádio Pina Manique in Lisbon; the club plays home games
  at the Estádio Municipal de Rio Maior, further than 60 km from Lisbon (its city in scout.json), so it flies to the city
  only. It is left out of `QUERIES` so the fill script does not put the wrong ground back.
- NOT verified against a source: which stadium belongs to which club, for the 78 OSM rows. The search text per club
  (`QUERIES` in `tools/scout/stadiums.py`) is hand-kept. Rows worth a second look because of recent or shared grounds:
  Everton (Hill Dickinson Stadium), Inter Miami CF (Nu Stadium), Gwangju FC, FC Barcelona.
- Names are OSM's (`accept-language=en`), so some read oddly: "Dragon Stadium", "Olympic Stadium", "Bernabéu",
  "SIGNAL IDUNA PARK", one in Cyrillic (FK Radnički 1923).

## Weekly Scout job (for the coordinator)
The Tuesday Scout job must add a stadium row for every new club it writes into scout.json: add the club to `QUERIES`
in `tools/scout/stadiums.py` (after checking its ground against a current source), run
`python3 tools/scout/stadiums.py` from the repo root (it only looks up clubs with no row), and run the dashboard tests (criterion 8 fails on a bad row and prints the clubs still missing). The club key
must match scout.json exactly ("Racing Santander" and "Racing de Santander" both exist today and both have a row).

## Decisions made while building (tell me if any is wrong)
- The SVG globe is what the page shows first; the map takes over once its first frame is drawn (about a second here).
- A club with no stadium row flies to its city and shows its name alone in the corner text.
- The stadium's name label on the map appears at the landing; the corner text carries the name during the flight.
- A drag or key press during the flight stops it where it is and offers "Whole globe".
- Phone: the map moves with two fingers, so one finger still scrolls the page (MapLibre's own hint text appears).
- A second press flies out but keeps the player's panel open.
- The panel gains one line, "Home ground: <stadium>", so the fallback globe and screen readers get the name too.
- MapLibre's worker file is served from `/maplibre-gl-worker.mjs` (behind the login), copied by `next.config.js`.
- `SCOUT_GLOBE=1` (ignored in production) keeps the SVG globe so `sc1.uat.js` / `sc2.uat.js` run as written.
- The browser now calls `tiles.openfreemap.org` from the Scout page; that host sees the visitor's IP and the site's
  origin as referrer. No key, no account, no cookie.

## Open items
- Club-to-stadium pairing unverified for the OSM rows (above).
- Not run against a production build behind the login (`next start`); verified on the dev server only. `pnpm build` passes.
- `sc1.uat.js` and `sc2.uat.js` were not re-run (the repo's own playwright has no browser here).
- Mid-zoom (roughly zoom 5 to 9) shows little detail during the dive until tiles arrive; the turn of the globe before
  it and the streets after it are fully drawn.
- Outline quality varies with how OSM maps the ground: Parc des Princes is clean; Allianz Arena shows seam lines
  where tiles cut the ground into pieces.

## Bundle
Scout route 61.5 kB, first load 149 kB (stadiums.json and the flight logic are in it). Loaded on demand on Scout only:
MapLibre 263 kB gzip (994 kB raw), its worker 144 kB gzip, its CSS 10 kB gzip. Other routes unchanged.

## How to run the UAT
Steps at the top of `apps/dashboard/test/uat/r6.uat.js` (real scout.json, global Playwright from outside the repo,
nothing installed). Result Dec 23 2026 after the no-badge change: 131 checks pass (1280, 390 with touch, 1280 reduced
motion, fallback at 1280 and 390, login page); real tiles loaded in every map run; flight 6.1 s, camera never still for
more than 0.2 s. Dashboard unit tests 281 pass.
Screenshots (2x) in `docs/backlog/uat/R6/`: `globe-rest`, `mid-flight`, `stadium-psg`, `fallback-globe` at 1280 and 390;
`stadium-liverpool-1280`, `stadium-bayern-1280`, `no-stadium-row-city-1280`, `layout-full-390`,
`reduced-motion-end-1280-reduced`.

## Post-deploy check
1. `/api/health` ok. 2. `/scout` logged in: the map replaces the globe; `/maplibre-gl-worker.mjs` returns 200.
3. Press Senny Mayulu: one move down to the Parc des Princes with outline, no badge; press again: back out. 4. Phone: no sideways scroll.
