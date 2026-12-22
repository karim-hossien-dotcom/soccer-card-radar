# W1 Snipe tab: watchlist targets (Karim, Dec 22 2026)

Status: in progress (branch feat/W1, local only: not pushed). Checker: Fail (2 Important, 3 Minor), fixed in a second commit, re-check open. Approval relayed by the coordinator = build on a branch
only (Karim, Dec 22 2026: "Replace the current snipe tab in the site with this capability looking at the watch list and
providing the top information"; schedule "Every 3 days"). Not checked, not shipped. The migration is written, NOT
applied. No merge, deploy, push or database write until Karim says "ship" and gives his yes for the migration.

Id: W1. Size: M (one table, one page, one loader, one pure library). Risk: medium, because it removes the only screen
for the old snipe board (see "What the old tab's removal leaves behind").

## Why
The Snipe tab should answer one question: of the cards on my eBay watchlist, which are worth bidding on and what is the
most I can pay. A job on Karim's computer (every 3 days, not part of this ticket) reads the watchlist, prices each
candidate and writes rows; the tab shows the newest run. It never bids.

## Scope
- Table `"WatchTarget"` (new, private): `packages/db/migrations/20261222_watch_target.sql`; type in
  `packages/db/src/database.types.ts`; check script `packages/db/test/watch_target.check.sh` (throwaway Postgres only).
- `apps/dashboard/src/lib/watch.ts` + `watch.test.ts` (new): newest run, tier grouping, link allowlist, display text,
  time left. Pure; no money is worked out.
- `apps/dashboard/src/app/snipe/`: `page.tsx` (rewritten, server component), `watch-load.ts` (new, read only),
  `time-left.tsx` (new, the only client code: a ticking "time left"), `watch.module.css` (new).
- `apps/dashboard/test/uat/make-w1-fixture.js`, `w1.uat.js` (new). `WATCH_FIXTURE=<path>` makes /snipe read a file in
  local dev (ignored in production, like COLLECTION_FIXTURE / SCOUT_FIXTURE).
- No nav change (same "Snipe" entry, /snipe), no new dependency, no API route, no env change, no cron change.

## Acceptance criteria
1. /snipe, same nav entry, behind the same login. Heading "Watchlist targets", "Checked <run day>, N listings",
   "Runs every 3 days" (or, when the newest run is older than 4 days, "Last checked <day>, N listings; the
   every-3-days check has not run since"), and the rule line: max bid = the most you can pay and still not lose money at a PSA 9 (or 80% of raw when no PSA 9
   has sold).
2. Only rows of the newest `runAt` are shown. Sections High, Mid, Low hold the `shown = true` rows of that tier, by rank.
3. Each target card: card name linking to the eBay listing (new tab); bid + shipping; time left ("Ended" once past);
   Max bid as the most prominent thing; Raw / PSA 9 / PSA 10 with sale counts, "no sales" for null; valuesNote; PSA pop
   ("137 of 206, 67% gem" or "pop not found"); grading fee; why; photo chip (Pass / Ask seller for photos / Fails photo
   check) with photoNotes.
4. "Also checked": the `shown = false` rows of the same run (card, bid, max bid, one-line why).
5. No rows in the table: "No watchlist run yet."
6. Links: only `https://www.ebay.com/itm/...` is rendered as a link; any other url leaves the card name unlinked.
7. The page has no button, input or form: no bid, offer, approve, skip, add or scan control in the page body.
8. No money is computed in the page: values, max bid and all-in are shown as stored; the only derived things are
   formatting and time left. A null stays "no sales" / "No max bid".
9. Works at 390px with no horizontal scroll.
10. The old board is gone from the tab; its tables, API routes, cron jobs and shared code are untouched; /dips,
    /grading, /collection and / still load.

## Decisions made while building (Karim or the coordinator can override)
- `"gemRate"` is a fraction (0.67), enforced by a CHECK (0 to 1). The page shows it as a percent. A value over 1 is
  not shown (pop still is) rather than read as 6700%. **The watchlist job must write a fraction.**
- CHECKs were added for the listed values of `kind`, `maxRule`, `photoVerdict` (the brief listed them in brackets;
  only `tier` had an explicit check). A job writing any other word fails loudly at insert.
- Money columns are `numeric(12, 2)` like "SnipeTarget"; `"gemRate"` is `numeric(5, 4)`.
- Staleness: a newest run older than 4 days (`STALE_DAYS`) replaces "Runs every 3 days" with "Last checked <day>, N
  listings; the every-3-days check has not run since". The last run's rows stay on the page.
- A top pick (`shown = true`) with no tier is listed under "Also checked", so no row the job wrote goes missing.
- `"maxAllIn"` is shown under the max bid as "$N all-in with shipping" (the rule's all-in price, see the contract below).
- The header adds "Bids and shipping are as of the check": the numbers are up to 3 days old, only time left is live.
- Run day is shown in Eastern time (the job runs on Karim's computer). Time left: "45m left", "2h 5m left", "3d 3h left".
- Buy It Now rows say "Buy It Now $N" instead of "Bid $N"; no end time = "No end time".
- Sale counts read "(6 sales)"; a value with a null count shows the value alone (e.g. multiplier estimates).
- Access: RLS on, `revoke all from anon, authenticated`, no policies: the dashboard reads with the service-role client
  (same as "SnipeTarget", "JobRun", "OpenItem").
- Screenshots and fixtures are synthetic ("2099 Sample ..." cards, made-up item ids, round numbers). No real target,
  value or max bid is in the repo.

## Contract with the watchlist job (the page depends on these)
- **One `"runAt"` per run, one insert per run.** The job takes one timestamp, stamps it on every row and inserts the
  whole run in a single statement. The page shows rows whose `"runAt"` equals the newest one exactly, so a row stamped
  even a second later would be shown alone and hide the rest. The header's "N listings" is the cue: if it is lower
  than the number of listings the job checked, the run was split.
- `"gemRate"` is a fraction (0.67). `"url"` is `https://www.ebay.com/itm/<id>`. `tier`, `kind`, `maxRule` and
  `photoVerdict` take only the listed words.
- Max bid rule (Karim, Dec 22 2026, docs/decisions.md): the highest all-in price (bid + shipping) at which a PSA 9
  covers the buy + the PSA fee + 13% selling fees (`maxRule` = psa9_floor); with no PSA 9 sales, 80% of raw (raw_80).
  The job stores `"maxAllIn"` and `"maxBid"`; the page never works them out.
- **The migration must be applied before the page ships.** Without the table, /snipe shows "Couldn't load the
  watchlist targets: ..." instead of the empty state.

## Removed from the old tab
- Deleted (page components with no other user): `src/app/snipe/snipe-view.tsx` (targets board, score breakdown, live
  listings, approve/skip/undo bid controls, Gixen hand-off, budget strip, "Add target", "How scoring and max bid work")
  and `src/app/snipe/target-panel.tsx` (add/edit target form).
- `src/app/snipe/page.tsx` no longer renders the board, the freshness notice, or reads `?add=` (the Vault prefill).
- There was no scan button on the tab itself: "Scan eBay" is the shared masthead button (`scan-btn.tsx`), left as is.

## Left in place (not deleted)
- Tables: "SnipeTarget", "SnipeBid", "PlayerForm", "Listing", "ListingScreen", "Assumption" rows (snipe_budget etc.).
- API routes: /api/snipe/targets, /api/snipe/bids, /api/snipe/form, /api/snipe/wins, /api/scan. Cron jobs unchanged.
- `src/app/snipe/load.ts` (`loadSnipe`: Dips player-form table and the Grading tab read it; `mutateFixture`,
  `loadBids`: the API routes), `src/app/snipe/snipe.module.css` (used by `player-form.tsx` on Dips; several of its
  classes now have no user), `freshness.tsx` and `deal-rows.ts` (Dips).
- Library code that now has no caller in the app, only its tests: `src/lib/gixen.ts`, `src/lib/countdown.ts`,
  `screenMiniText` in `condition-report.ts`, `findTarget` in `grading.ts`. Not page components, so not deleted.

## Follow-ups from the checker round (done on this branch, second commit)
- Vault drawer: the "Snipe another copy →" link is gone (`collection-view.tsx`); the note paragraph renders only when
  the card has a max bid. Its wording no longer says "same rule and settings as the Snipe board": it now says the
  number is the Vault's own and that the Snipe tab's watchlist max follows a different rule. The Vault number is unchanged.
- `SnipePrefill`, `snipeHref`, `prefillFromComps` and their test removed from `src/lib/grading.ts` / `grading.test.ts`
  (no other user). `findTarget` stays (not asked for; only its test uses it).
- UAT folder: `snipe.uat.js`, `c3.uat.js`, `c3b.uat.js` deleted (they only drove the old board). `c5.uat.js` keeps its
  Vault drawer half and now asserts no link and no "same rule" wording; `g1.uat.js` keeps the Grading half; `s1.uat.js`
  checks the freshness stamp on Dips only. `ui1.uat.js` is generic (h1, overflow, fonts per route) and still valid for
  /snipe: not changed. `g1`, `s1` and `ui1` were syntax-checked, not re-run (they write to /tmp/uat and print JSON
  rather than assert). `make-snipe-fixture.js` stays: SNIPE_FIXTURE still feeds Dips and Grading in local UAT.

## Old snipe cron jobs (Karim approved switching them off, relayed by the coordinator Dec 22 2026)
- Nothing to remove on this branch: the only Vercel cron config, `apps/dashboard/vercel.json` (crons `/api/scan`
  47 11 * * * and `/api/snipe/wins` 17 12 * * *), was deleted on main on Dec 11 2026 (commit 3ba15e3). No `vercel.json`
  or other cron config exists in the repo, so a deploy of main or of this branch registers no cron. Whether the live
  Vercel project still lists a cron was not checked from here (no change to the live site from this ticket).
- That same file also held the `functions` settings (60s `maxDuration`, `excludeFiles`) for `api/condition.py` and
  `api/screen.py`; they went with it on Dec 11. Not restored here: outside this ticket.
- docs/WORKFLOW.md still lists both daily crons in its schedule table and has no row for the every-3-days watchlist
  job. Not edited by the builder (it is the workflow file): the coordinator to update.
- What still depends on the two routes and their data, all left in place:
  - `/api/scan` (POST): the masthead "Scan eBay" button on every tab. It is now the only thing that refreshes
    "Listing"; Dips hides listings older than 48 hours and shows its "last checked" notice when no scan has run.
    The GET (cron) handler also started the listing photo screen (`api/screen.py` -> "ListingScreen"); with no cron
    that chain does not start by itself.
  - `/api/snipe/wins`: the GET (cron) handler logged paid eBay purchases into the Vault and closed "SnipeBid" rows.
    With no cron, new eBay buys reach the Vault only through the Sunday prices job (CLAUDE.md: a delivered eBay buy
    with no Vault row is added as a raw card) or a manual POST with the admin token.
  - "SnipeTarget": the Grading tab and the Dips player-form table read it through `loadSnipe`; the Sunday prices job
    refreshes its comps and rule max bids (docs/WORKFLOW.md). `/api/snipe/targets` and `/api/snipe/bids` have no
    caller in the app any more; `/api/snipe/form` is still used by the Dips player-form table.
  - Library code with no caller in the app, only tests: `src/lib/gixen.ts`, `src/lib/countdown.ts`, `screenMiniText`
    in `condition-report.ts`, `findTarget` in `grading.ts`. Left (not page components).

## Not in scope
- The every-3-days watchlist job itself, its schedule entry in docs/WORKFLOW.md, and any eBay read.
- Any change to Dips, Grading, the masthead or API routes. (The Vault drawer note changed in the checker round.)

## Change note (builder, Dec 22 2026, branch feat/W1, local only: not pushed)
- Tests: dashboard 165/165 (13 new in `watch.test.ts`: newest run, time-not-text ordering, tier grouping, shown=false,
  empty/malformed, dropped rows and duplicates, nulls, numeric parsing, ended auctions, url allowlist, formatting, run
  day, money pass-through), shared 152/152, `pnpm build` 5/5 green (/snipe 929 B, dynamic).
- Migration check on a throwaway local Postgres 16 (never Supabase): `watch_target.check.sh` 24/24 (applies, re-runs,
  defaults, unique per run, listed values, bad values rejected, index, RLS on, anon/authenticated denied).
- UAT (Chrome, port 3100, `WATCH_FIXTURE`): flow 97/97 at 1280 and 390 (plus 375/360 fit; /dips, /grading,
  /collection, / still 200); empty state 28/28; login 1/1 on a server with a throwaway AUTH_PASSWORD
  (/snipe -> /login?next=/snipe). Screenshots (synthetic): docs/backlog/uat/W1/watch-1280.png, watch-390.png,
  watch-empty-1280.png, watch-empty-390.png.
- Open: checker review (code mode); Karim's yes to apply the migration; Karim's "ship"; the three flagged items above.

## Checker findings and fixes (checker: Fail, 2 Important, 3 Minor; relayed by the coordinator Dec 22 2026)
Fixed in a second commit on feat/W1 (local only: not pushed; no database write).
- Important 1 (a row with a slightly different runAt hides the rest of the run): exact-newest selection kept; the
  header now shows the run's row count ("Checked Dec 22, 10 listings"); the one-runAt, one-insert contract is stated
  above and in `watch.ts`. Unit test: a row one second later is shown alone and the count drops to 1.
- Important 2 (max-bid rule): Karim's buy-to-grade rule logged in docs/decisions.md (Dec 22 2026); the Vault drawer no
  longer claims its number matches the Snipe board.
- Minor 3: dead Vault link, `snipeHref` / `prefillFromComps` / `SnipePrefill` and their test removed; g1 and c5 UAT updated.
- Minor 4: `LOGIN_ONLY=1` run in `w1.uat.js` (locked server: 307 to /login?next=%2Fsnipe, no row data in the response,
  login page shows no targets).
- Minor 5: staleness line after 4 days; `--stale` fixture and `STALE=1` UAT run; "apply the migration first" noted above.
- 6: cron entries (already gone, see above) and the stale UAT scripts.
- Results: dashboard tests 166/166 (15 in `watch.test.ts`; the prefill test went with its code), shared 152/152,
  `pnpm build` 5/5 green. UAT (Chrome, port 3100, synthetic fixture): flow 99/99 at 1280 and 390; empty 28/28; stale
  28/28; login 5/5; trimmed `c5.uat.js` (Vault drawer) 24/24. The fixture's run time is now relative (2 hours old), so
  the run day in the flow screenshots is the day the UAT ran. Screenshots: docs/backlog/uat/W1/ (watch-1280, watch-390,
  watch-empty-1280, watch-empty-390, watch-stale-1280, watch-stale-390, watch-locked-1280).
- Open: checker re-check of this commit; Karim's yes to apply the migration (before ship); Karim's "ship";
  docs/WORKFLOW.md schedule table (coordinator).
