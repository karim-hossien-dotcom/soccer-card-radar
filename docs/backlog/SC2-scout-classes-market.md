# SC2 Scout: second- and third-year players, and the gold /50 market read (Karim, Dec 22 2026: "give me the same research for second and third year rookies across the globe at the globe as well")

Status: in progress (branch feat/SC2, off main a4fa36d). Approval relayed by the coordinator as Karim's request above =
build on a branch only. Not checked, not shipped. No push, merge, deploy or database write until Karim says "ship".

Id: SC2. Size: M. Risk: low to medium (one page; first price shown on Scout).

## Why
The Scout map covers this season's rookies. Karim wants the same view for players whose first rookie card is one or two
seasons old, and a quick read of whether a player's gold /50 is cheap for what he is doing on the pitch.

## Scope (files; no tables, no migration, no API route, no env change)
- `apps/dashboard/src/lib/scout.ts` + `scout.test.ts`: `class` per player, rank within class, class groups and filter,
  markers for the shown players, optional validated `market`, display text.
- `apps/dashboard/src/app/scout/` (`page.tsx`, `scout-view.tsx`, `scout.module.css`): class filter, grouped league list,
  class and market in the panel, chip in the list. `globe.tsx` unchanged.
- `apps/dashboard/test/uat/fixtures/sc2-classes.json` (synthetic) + `make-sc2-fixture.js`, `test/uat/sc2.uat.js`;
  `test/uat/sc1.uat.js` updated where SC2 changes what it asserts.
- Not touched: `apps/dashboard/src/data/scout.json` (the coordinator's file; it has no `class` or `market` yet).

## Data (additions to the SC1 shape; both optional per player)
- `"class": "rookie" | "second" | "third"`: year of his first rookie card. Missing or unknown = "rookie".
- `"market": {"gold50": number|null, "n": integer, "asOf": "YYYY-MM-DD", "read": "cheap"|"in_line"|"expensive"|null}`.
  `gold50` is the 90-day eBay sold median of his raw gold /50 cards: a sourced number the coordinator supplies.
- A league's `players` holds up to 5 per class; `rank` is within the class.

## Acceptance criteria
1. Loader: each player has a class (missing/unknown = rookie); a league's players are grouped by class and ranked within
   the class by season rating (SC1 rule: null last, ties by file rank then name); at most 5 per class are shown.
2. A filter above the league list: All (default), Rookies, 2nd year, 3rd year. One control, buttons, keyboard reachable.
3. With a class picked: each league shows that class's top 5; a league with none shows "none yet"; the globe shows only
   those players' cities.
4. With All: each league shows its classes as short groups with a small heading (only classes it has); the globe shows
   every listed player's city.
5. The player panel shows the class ("Rookie card", "2nd-year card", "3rd-year card").
6. Market in the panel: "Gold /50 sold median, all sets: $18 (6 sales, 90 days to Dec 22, 2026)" plus a chip "Cheap for
   his output" / "Priced in" / "Expensive for his output", and under it the small note "A rough market read across his
   gold /50 cards, not a value for one card."; no market = "No gold /50 sales found". The league list shows the chip
   only. (Wording and note per the checker review, Dec 22 2026: the number is a scouting signal, not a card value.)
7. Market validation (tightened after the checker review): gold50 a number above 0 and at most 100000; n a whole number
   from 1 to 10000; asOf a real day, not after the file's `updated` day and at most 14 days before it; read one of the
   three or null. If any of the first three fails there is no price and no chip. Anything else in `market` is dropped.
   Every other price-like field in the file is still dropped.
8. The shipped file (no class, no market) loads and renders unchanged apart from the filter, the "Rookies" heading, the
   class line and "No gold /50 sales found".
9. Everything from SC1 still holds: link allowlists, phone layout at 390 with no horizontal scroll, keyboard, reduced
   motion, touch swipes, login lock.

## Rule change logged (SC1 AC7 "no prices anywhere on this page")
SC2 deliberately relaxes it for one field. The only money on /scout is `market.gold50`, shown in the panel's market
line. It is never computed by the app: it is a sold median the coordinator sources (card-comps skill) and writes into the
file, with its sale count and as-of date beside it. The loader still keeps only documented fields, so `price`, `value`,
`max_bid` and the like never reach the page. Tests that asserted "no price text" now assert "no price text outside the
market line".

## Decisions made while building (Karim or the coordinator can override)
- A price needs sales behind it: `gold50` with `n` of 0 (or no valid `n`) is treated as no price. With no price there is
  no chip either, even if `read` is set: a "cheap" label with no number beside it is a claim the page cannot back.
- In the league list the chip is the short word ("Cheap", "Priced in", "Expensive") with the full phrase as its
  accessible name; the full phrase is shown in the panel. The list column is 280px.
- Chip colours: cheap green, priced in neutral, expensive amber; the word carries the meaning, not the colour.
- The globe shows the cities of the players the list shows (top 5 per class). In SC1 a sixth-ranked player still had a
  marker with no list row; now list and globe agree.
- Changing the filter clears the open player if he is not in the picked class.
- On a phone in All view a league card can hold 15 rows, so the card is capped at about 60% of the screen height and
  scrolls inside; with a class picked it is 5 rows as in SC1.
- "Rookies in this city" in the panel is now "Players in this city".

## Not in scope (flagged)
- Computing or refreshing `gold50` or the read, any eBay lookup, any other price, parallel or grade.
- Changes to the weekly data tooling (it must add `class` and `market`; the page works without them).

## Change note (builder, Dec 22 2026, branch feat/SC2, local only: not pushed)
- `src/lib/scout.ts`: `ScoutClass`, `cls` and `market` on a player, rank within class, `classTop`, `leagueGroups`,
  `shownPlayers`, `clubMarkers(data, only)`, `loadMarket`, `marketLine`, `marketRead`, `fmtUsd`, labels.
- `src/app/scout/scout-view.tsx` + `scout.module.css`: class filter (segmented pills as in the Vault), grouped list,
  list chip, class tag and "Gold /50 market" block in the panel; markers are computed from the players the list shows.
  `page.tsx`: intro copy; markers no longer passed in. `globe.tsx` unchanged.
- Tests that asserted "no price" (logged rule change above): `scout.test.ts` "AC7 no prices" is now "SC2 prices: only
  market.gold50 survives"; `sc1.uat.js` checks price text outside the market line and chips (`textOutsideMarket`), and
  its real-data run counts top 5 per class with a missing class read as rookie.
- Results: dashboard tests 171/171 (26 in scout.test.ts, 6 new), shared 152/152, `pnpm build` 5/5 green (/scout
  55.5 kB, static). UAT (Chrome, port 3100, 1280 and 390): SC2 fixture 100/100; SC1 flow on the sample 90/90; SC1
  volume 44/44; real shipped file (no class, no market) 28/28; login 2/2.
- Screenshots: docs/backlog/uat/SC2/ (synthetic fixture); docs/backlog/uat/SC1/ regenerated with the filter in place.
- Open: checker (code mode) review; Karim's "ship". The weekly data tooling does not write `class` or `market` yet, so
  on the shipped file every player is a rookie and every panel says "No gold /50 sales found".

## Checker findings and fixes (checker: Fail, 2 Important, 5 Minor, plus coordinator items 6, 8, 9; relayed Dec 22 2026)
Two new commits on feat/SC2 (local only: not pushed): the data copy, then the fixes.
- Important 1 (market date): no valid `asOf` = no price and no chip; `asOf` after the file's `updated` day = no price;
  more than 14 days before it = no price (14 days is still shown). The line prints the year. One test each, plus the
  loader-level test. Builder decision: a file with no valid `updated` day shows no prices at all, because the age of
  the number cannot be told.
- Important 2 (globe wording): marker labels, tooltips and the globe's own label say "player / players".
- Minor 3: `n` must be a JSON number, whole, 1 to 10000. Minor 4: `gold50` must be above 0.
- Minor 5: the list chip shows the short word with `aria-hidden` and carries the full phrase as visually hidden text;
  no `aria-label` or `title` on the span.
- Minor 7: `data-marker-cities` removed from the page; the UAT turns the globe a full circle by arrow key and reads the
  `[data-marker]` elements.
- Item 6 (phone, All view): a capped league card shows a pinned "N more below" cue while rows are out of sight; the
  count drops as it scrolls and the cue goes at the end; a card goes back to its top when the filter changes. The
  default filter stays All on every screen: a phone-only default needs a screen-size check after first paint (the page
  is prerendered), which would flash All then switch, and would make the same link open differently by device.
- Item 8 (label): the line reads "Gold /50 sold median, all sets: ..." with the note under it (shown only with a price).
- Item 9 (real data): `/home/claude/scout/scout2.json` copied byte for byte over `src/data/scout.json`. Every UAT mode
  run on it. Data problems are reported to the coordinator, not edited (see the builder's report): the file holds 95
  players, not 111.
- Results: dashboard tests 176/176 (31 in scout.test.ts), shared 152/152, `pnpm build` 5/5 green (/scout 55.8 kB,
  static). UAT (Chrome, port 3100, 1280 and 390): SC2 fixture 127/127; SC1 flow on the sample 90/90; SC1 volume 44/44;
  real shipped file 45/45 (95 players opened, 711 links, each class filter); real-data screenshots 18/18; login 2/2.
- Screenshots: docs/backlog/uat/SC2/ (`sc2-*` synthetic, `scout-real-*` shipped data); docs/backlog/uat/SC1/ regenerated.
- Open: checker re-check; Karim's "ship".
