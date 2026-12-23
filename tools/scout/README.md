# Scout data (weekly refresh)

The Scout tab reads `apps/dashboard/src/data/scout.json`: per league, the top 5 rookies, top 5 second-year and top 5
third-year players, no prices.

- `rookie-pool.json`: every rookie-card player found on the set checklists (2024-25 to 2026-27), by the league of the
  club on the card, plus the list of sets seen. New sets and their rookies are added here. The working copy the weekly
  job reads and updates is the card-mcp project doc `scout/rookie-pool.json`; this file is a snapshot.
- `build.py <stats_dir> <date> [out file]`: run from the repo root; turns one `out-<league>.json` ranking file per league
  into `scout.json`. Exits 1 and writes nothing if a ranked player is over 23.

Rules (Karim, Dec 22 2026): a player has a rookie card in the pool, is aged 23 or under, plays in the league now, and has
at least 5 league games and 300 minutes this season (MLS and K League: 8 games, 500 minutes). Class comes from the
season of his earliest rookie card: 2026-27 (or 2026) = rookie, 2025-26 (or 2025) = second, 2024-25 (or 2024) = third.
Rank within the class by FotMob average rating. Each player: age, club, city with latitude and longitude, season line,
last 5 league games with a real highlight link or null, source link. Never a made-up number or link.

Ranking file shape: `{"league","country","classes":{"rookie":[...],"second":[...],"third":[...]}}`, each list best first,
each player `{"player","age","club","city","lat","lng","cards":[],"stats":{"apps","starts","goals","assists","rating"},
"games":[{"date","opponent","score","rating","minutes","goals","assists","highlight_url"}],"source_url"}`.

## Stadiums (R6)
`stadiums.py` fills `apps/dashboard/src/data/stadiums.json` (club -> stadium name, lat, lng, two colours, source) from
OpenStreetMap Nominatim, one spaced request per club that has no row yet. The weekly job runs it after adding a new
club's ground to `QUERIES`; a club without a row flies to its city only. Details: `docs/backlog/R6-scout-stadium.md`.
