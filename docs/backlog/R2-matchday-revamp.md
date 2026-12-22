# R2 "Matchday programme" revamp of the dashboard, first slice (Karim, Dec 22 2026: "go with the page")

Status: in progress, built, checked once (Fail 3, no blockers; fixed in the "Checker round" below), not rechecked (branch feat/R1-matchday, off main a02e326). Approved to build on a branch,
relayed by the coordinator: Karim approved the look from the 3-artboard mock-up. Next: checker (code mode), then
"ready for prod" and Karim's "ship". No push, merge, deploy, database write or migration in this ticket.

Id: R2 (renamed from R1 on Dec 22: R1 is `R1-pricing-rules.md`). The branch keeps its name, feat/R1-matchday.
Size: L. Risk: medium (the shared shell changes the look of every tab; the Vault list and card detail change layout;
one new page under the login).

## Why
Karim picked the "matchday programme" look for the app: beige paper, ink, one red accent, gold for decoration, Anton
headings. This slice puts the look on the shared shell so every tab inherits it, turns the Vault list into a squad
sheet, restyles the card detail, and adds a share card with no prices for posting.

## The look (one place: the `:root` block in `apps/dashboard/src/app/globals.css`)
Paper `#F3E6C4`, panel `#FFF8E6`, ink `#16130F`, gold `#C9A227` (decoration and the big shirt number only), red
`#B3261E`, dark red `#8E1F1F`, muted text `#5B4B2A`. Square corners, 3px ink borders, hard offset shadows, no blur, no
gradients. Anton for headings and big numbers, Barlow Condensed 600/700 uppercase for labels, Barlow for body, loaded
with `next/font/google` (self-hosted at build; no external stylesheet, no request to Google at runtime). Light theme
only. The token names the tabs already use (`--navy`, `--surface`, `--accent`, ...) now point at this palette, so no
tab was rewritten. No new dependency. CSS modules, no Tailwind. Nothing copied from another project.

## Scope (files; no tables changed, no migration, no API route, no env change, no scheduled job)
- Shell: `globals.css` (tokens, page, headings, `.sheet` tables, `.btn`, new `.chip`, notes, focus ring),
  `layout.tsx` (fonts, wordmark FUTBALL KOLLECTION, site title), `masthead.module.css`, `nav-bar.tsx` (labels Squad,
  Targets, Scout, Grading room; same routes; Log out kept; Form retired from the nav, see below).
- Vault: `collection/collection-view.tsx`, `collection.module.css` (squad sheet rows, card detail drawer),
  `collection/load.ts` (reads `CardPop.source`, `Card.isAuto`, `autoGrade`, `printRun`, `committedTo`, `committedRef`),
  `collection/page.tsx`.
- Share card: `collection/[id]/share/page.tsx`, `collection/share-load.ts`, `collection/share.module.css`.
- Matchday data: `src/data/matchday.json` (the coordinator's file, 63 players, read Dec 22; no prices in it), `src/lib/matchday.ts`, `collection/matchday-load.ts`.
- Pure helpers and tests: `src/lib/squad.ts`, `squad.test.ts`, `matchday.test.ts`, `theme.test.ts`, `site-lock.test.ts`.
- UAT: `test/uat/r2.uat.js`, `test/uat/make-r2-fixture.js`, `test/uat/fixtures/r2-collection.json`,
  `test/uat/fixtures/r2-matchday.json` (all synthetic), screenshots in `docs/backlog/uat/R2/`.

## Scope change (Karim via the coordinator, Dec 22, after the first brief)
Kit numbers, "Matchday" and "On the board" moved INTO this slice. Rule for all of them: a block or number shows when
its data exists and is simply absent when it does not. No placeholder text, nothing invented.

## Data
- `matchday.json`: `{"updated":"YYYY-MM-DD","players":{"<Card.player exactly>":{"club","kitNumber","status",
  "last":{"date","opponent","competition","minutes","goals","assists"},"next":{"date","kickoffET","opponent",
  "competition","home"},"source"}}}`. The loader coerces every field: kit number a whole number 1 to 99, dates real
  calendar days, `source` https only, a match without a date or opponent is dropped, anything else unknown = null.
  A missing player, an empty `players` object or an unreadable file all load fine. Local UAT:
  `MATCHDAY_FIXTURE=path` (ignored in production, like `SCOUT_FIXTURE`).
- "How rare": the newest `CardPop` row per card (`asOf`, `total`, `gem10`, `pop9`, `gemRate`, `source`).
- "On the board": `Card.committedTo` (`ebay` = "Listed on eBay", `veriswap` = "Out on a Veriswap offer") with
  `committedRef`, and the card's sold status. Any other value shows nothing.
- Serial chip: a serial in the card line ("19/49") first, then a print run in the card line ("/50"), then
  `Card.printRun`. A season ("2024/25", or "24/25" on a 2024-25 card) and a card number ("#24/25") are not serials.
  None of the three = no chip.
- Autograph grade: `Card.autoGrade` (1 to 10) when not null. The grade text is never parsed for it.
- The coordinator verified in Supabase on Dec 22 that Card has `autoGrade`, `committedTo`, `committedAt`,
  `committedRef`, `isAuto`, `printRun`. None has a migration file in this repo's `packages/db/migrations` except
  `isAuto`; the share loader falls back to the older column list if a column is missing.

## Acceptance criteria (each has a unit test or a UAT check; file in brackets)
1. Tokens: the seven approved colours are the `:root` values; radius 0 [theme.test].
2. Contrast: every text token reaches 4.5:1 on paper, panel and the second paper tone; light text on ink and on red
   reaches 4.5:1; borders 3:1; gold is not a text colour anywhere except the aria-hidden shirt number [theme.test];
   measured in the browser on every tab at both widths [r2.uat].
3. Shell: wordmark FUTBALL KOLLECTION outlined; nav reads Squad, Targets, Scout, Grading room, Log out with the
   old hrefs; /dips still opens but nothing links to it; document titles "<Tab> · Futball Kollection"; Barlow body, Barlow Condensed labels, Anton headings; no external font or stylesheet link; no request to
   Google Fonts at runtime [r2.uat, theme.test].
4. Vault list: one row per card with photo, name in Anton, card line, serial chip when the line has one, grade chip,
   value; gold outlined shirt number only when the matchday file has one. Show (All, Graded, Raw, At PSA, Stale,
   Sold), Price as, Player, Sort, Search, row tick and its totals, clear, the tracker and Update comps all still work;
   sold cards appear only under Sold [r2.uat].
5. Card detail (same drawer, same `?card=` link): photo on ink with a gold hard shadow; name; card line; strip of
   serial, card grade, autograph grade, cert, each only when present; value with the app's own source and date text
   (`compLabel`, comp grade, stale flag, and `estDrawerText` for estimates) unchanged, with the comp date written
   like the rest of the page ("Dec 20, 2026"); cost, sold, profit
   and gain rows kept; Price records and Ledger kept [r2.uat].
6. How rare: sentence and bar from the newest pop row; missing counts are left out ("PSA has graded 40. 12 are PSA
   10."; a PSA 10 count alone gives a sentence and no bar); "Pop report, {asOf}"; for an autograph card the caption
   carries `CardPop.source` word for word and nothing speaks about dual grades; no pop = no block [squad.test, r2.uat].
7. Matchday: last line, next line, status, "Fixtures from {source host}, read {updated}"; only the parts that exist;
   nothing but a kit number = no block; big faded number behind the name and a club chip when present
   [matchday.test, r2.uat].
8. On the board: "Listed on eBay" / "Out on a Veriswap offer" with the ref (a link only when it is https), "Sold" for
   a sold card; otherwise no block; no Instagram line [squad.test, r2.uat].
9. Share card at `/collection/{id}/share`: 390 x 844, fills the screen on a phone; wordmark, "From the squad", photo,
   big number when known, name, card line, serial / card / auto strip, pop bar; NO price, value, cost or cert in the
   page or its HTML (the loader selects none of those columns and the fields are a whitelist); sold, unknown or bad id
   = 404 [squad.test, r2.uat].
10. Under the login: signed out, the share URL redirects to `/login?next=...` like `/collection`; a forged cookie
    too; production with no password fails closed. The test runs the real middleware [site-lock.test]; also checked
    against a local server with a throwaway password (307 to /login).
11. Phone and accessibility: no horizontal overflow at 390; nav labels whole and not overlapping; every control in the
    masthead, Vault, card detail and share card at least 44 x 44; visible focus ring; reduced motion turns the drawer
    animation off [r2.uat, theme.test].
12. `pnpm --filter @soccer-card-radar/dashboard test` and `pnpm build` pass.

## Checker round and later changes (Dec 22)
- Share card closing line reads `Card.protected`: a protected card says "Personal collection · not for sale"; any
  other unsold card keeps "DM @futball_kollection to buy or trade" [squad.test, r2.uat].
- The big shirt number stays decoration (aria-hidden). Its text is the chip "Now: {Club} · No. 9" (club or number
  alone also works; neither = no chip). "Now:" because the matchday file is keyed on the player, so it is today's club
  and number, not the club on the card. Rows add "shirt number now 9" to the row button's label; the share card
  carries the number as hidden text [matchday.test, r2.uat].
- In the drawer the number is solid gold with an ink outline, beside the name; the heading keeps clear of it, so no
  text sits on it [r2.uat].
- Matchday caption: "Fixtures from {host}, read {date}" only when a last or next match is shown; a status-only entry
  reads "Source: {host}, read {date}" [matchday.test, r2.uat].
- A last match more than 60 days before the file's `updated` day shows its year ("Apr 14, 2026") [matchday.test].
- Scan eBay focus ring: a paper ring inside the ink button [r2.uat].
- Headings and titles follow the nav: "Grading room", "Form" on /dips, site title "Futball Kollection", tab titles
  Squad, Targets, Scout, Grading room, Form, Log in, Share card. The Targets heading is still "Watchlist targets".
- Form tab retired (Karim, Dec 22: "retire it"): removed from the masthead. The /dips route, its code and its data
  reads are untouched and old links still open. No home-page tile or link pointed to it.

## Decisions made while building (tell me if any is wrong)
- Rows keep the small card photo next to the shirt number (the mock-up has the number only): the photo and its hover
  zoom are existing features.
- Existing labels were kept on the Show filter (Graded, Raw, At PSA, Sold), not the mock-up's "Slabs" /
  "Transferred out", and the page heading is "The squad", not the mock-up's "Starting six" (the list is the whole Vault).
- Under 900px the masthead is no longer stuck to the top and the tabs wrap onto a second row; the Vault's filter bar
  is not stuck either. Six 44px labels do not fit one phone row and a stuck three-row header would cover the page.
- The Vault intro line now reads "Values from 90-day sales of the exact card; otherwise an older sale adjusted by
  the player's index, or an estimate from the raw price." (coordinator, Dec 22; the card count before it is kept).
- The slab tilt and sheen on hover were removed (no gradients in this look).
- "Value now" and "Priced" moved from the detail table into the value block, same text; "Grade" and "Cert" moved into
  the strip; "PSA pop" became the How rare block. Nothing else left the table.
- "See the sales" scrolls to the existing Price records; it is not a second list.
- A sold card has no share card (404) and no share button.
- Share bar label: "One of N PSA 10s" only for a non-autograph card that is itself a PSA 10 with N above 1; otherwise
  "N x PSA 10".
- Matchday "last" has no home/away field, so it reads "v {opponent}". "Next" reads "{club} v {opponent}" or the
  reverse only when both club and `home` are in the file.

## Not done, and why
- "Save image" button: left out. Turning the card into an image needs a DOM-to-image library (a new dependency) or
  a canvas path that fails on remote photos. On a phone the card fills the screen for a screenshot.
- No check against live data: UAT is synthetic only. The fixture has no ledger rows, so cost rows show a dash.
- Other tabs were not redesigned: they inherit colours, type and base buttons, and pass the contrast check, but keep
  their own rounded corners and a few cool-grey hairlines.
- The older UAT scripts for the Vault (v1 to v4, tb2, collection, comps) assert the old tile layout and were not
  updated.

## Follow-ups (not in this ticket)
- Delete the Dips page and its dead daily-scan wording.
- Checker notes left open: the estimate text appears twice in the card detail (value block and Price records);
  other tabs keep their old panels; the older Vault UAT scripts assert the old layout.
- Instagram posting schedule in "On the board": needs a mirror table = schema change Karim has not approved.
- Per-tab pass for Targets, Scout, Grading room, Form and the home page (square corners, chips, tables).
- Remove the unused `@fontsource-variable/*` packages (lockfile change).
- Dark theme.
- Migration files for the Card columns that exist live but not in `packages/db/migrations`.
- Update or retire the older Vault UAT scripts.

## How to run the UAT
The env line and steps are at the top of `apps/dashboard/test/uat/r2.uat.js`. On this machine the repo's playwright
(1.59.1) wants a browser build that is not installed, so the run used the global one
(`PLAYWRIGHT=<global playwright dir> node test/uat/r2.uat.js`). Nothing was installed. Result Dec 22 2026: all checks pass at 1280
and 390, including the shell, overflow and contrast checks on /snipe, /grading, /dips and /.

Screenshots (`docs/backlog/uat/R2/`, synthetic data), each at `-1280.png` and `-390.png`: `vault-list`, `card-detail`,
`card-detail-no-data`, `share-card`, `share-card-only`, `share-card-no-data`, `share-card-protected`, `scout`, and the
other tabs in the new shell (no layout change to them in this ticket): `targets` (/snipe, W1 synthetic fixture),
`grading-room` (/grading, R2 collection fixture: one raw card, one open order with no fee) and `home` (/, synthetic
job runs and open items). /dips has no screenshot (retired from the nav); the script only checks it still opens.
