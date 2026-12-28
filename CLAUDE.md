# soccer-card-radar

Karim's personal soccer-card app: Vault (collection, costs, values), Grading (grade screen, PSA orders), Snipe (eBay
watchlist targets with max bids, read-only; the old snipe board was retired Dec 16 2026), Scout (top 5 rookies, second- and third-year players per league),
Dips/player form, Radar home. Next.js 14 dashboard on Vercel (soccer-card-radar.vercel.app,
behind a login), Supabase Postgres (project zsubyufjenapkgkwpqzv). The repo is PUBLIC.

## Hard rules (apply to every agent and the coordinator)
- Read the card-mcp project doc rules/lessons.md first, every job and every chat: it is the current list of Karim's
  corrections and wins over older wording anywhere, including this file.
- Karim approves money, bids, offers, trades, eBay listings and their prices, Instagram posts, merges to main and
  database schema changes: none of these without his yes for that change. Subagents report and propose; only the
  coordinator applies.
- No approval needed (Karim, Dec 16 2026): Vault value updates under the card-comps rules, and job writes that an
  approved rule already covers (costs, photos, certs, job logs). Routine social and eBay prep runs on autopilot.
  The weekly Scout data commit (scout.json) and the photos job's card-photo commits go to main without asking.
- No secrets in git, chat or screenshots (tokens, keys, .env values, passwords). Never type Karim's password.
- Don't search or read Karim's email unless he asks. "Check eBay" means eBay itself.
- Never invent a price. Card values follow the Dec 9 2026 rules in the card-comps skill
  (.claude/skills/card-comps/SKILL.md): 90-day median, else index-adjusted older sale, else raw x5 / x2 for
  never-graded PSA 10 / 9. A Card Ladder value is the number only when those three give nothing
  (Karim, Dec 28 2026) and for the cards he named on Dec 22 2026 ("Always card ladder", listed in rules/lessons.md).
- No bulk eBay scraping (IP bans). No duplicate UI: extend what exists instead of adding a second control/page.
- Vault photos show only the card. Graded cards use PSA's cert-page scan of Karim's own slab.
- Rules Karim has approved (comps, max bid incl. 80% of raw when no graded comps) are applied without asking him.
  Ask only about what no rule covers (a missing cost, a card that can't be identified).
- Jobs answer their own questions (Karim, Nov 3 2026): ownership and certs from his PSA collection (app.collectors.com,
  not "Previously Owned") and Card Ladder collection, adding missing slabs to the Vault; card identity and parallel from
  the PSA cert page or his PSA order; cost from his eBay purchase history (eBay itself; also eBay Selling > "past purchases" for older buys) and PSA order fees;
  an eBay price replaces a Card Ladder cost entry; a delivered eBay card buy with no Vault row (not refunded/returned)
  is added as a raw card with its cost (coordinator default, Nov 12 2026); no eBay or PSA
  record = pack pull at $0 (ledger source pack_pull_assumed); values with no 90-day sale follow rules 2 and 3 of the
  card-comps skill, else no value; photos
  from PSA/SGC/Beckett scans. Only photos no site has go on a short "take photo" list. Buying/bidding stays Karim's.
- Buys (Karim, Dec 16 2026): raw, gradable cards only. A listing's photos go through the grade-screen module
  (tools/grade-screen), not an eyeball check, before it is called worth grading.
- Not owned (Karim, Nov 3 2026), never add to the Vault even if his PSA collection lists them: PSA certs 69127224
  (2021 Road to Qatar #116 Ronaldo Optic Holo) and 69127228 (2021 Road to Qatar #26 Vinicius Optic Red); the 2024-25
  Topps Chrome UCC Roman Numeral Salah III/XI (eBay Oct 15 2026, refunded as damaged, Nov 2026).
- Graders other than PSA, BGS, SGC and CGC (e.g. VGC) are valued as raw cards. PlayerForm: when no source publishes a
  stat for the row's scope (e.g. an all-competitions rating), switch that player to league scope (coordinator default, Nov 10 2026; Karim can override).
- A job is not done while items are open: retry blocked or conflicting items by another route, then a verifier agent;
  the report's first line says "Complete" or "Incomplete: N items open" with the reason for each.

## How the work is organised (Karim, Nov 19 2026)
One coordinator (the main Claude session, ONE card chat) runs four workstreams and is the only writer. Subagents only read
(research in parallel) or check (clean context). Rules live in one place: .claude/skills/card-comps.

| Workstream skill | Covers |
|---|---|
| vault (.claude/skills/vault) | intake, costs, values, photos and grading checks |
| ebay (.claude/skills/ebay) | listing drafts; buys come from the watchlist job (Snipe tab targets; the grade hunt was merged into it Dec 26 2026) |
| veriswap (.claude/skills/veriswap) | trade-ups and good deals, bundles, offers for Karim's yes |
| social (no skill file; rules in rules/lessons.md, "Posts") | Instagram @futball_kollection posts, approved in the Command Center |

| Agent (.claude/agents) | Does | Writes |
|---|---|---|
| researcher | read-only research: undervalued cards, rookies, 90-day sales, features; parallel runs allowed | nothing (returns a table) |
| checker | clean-context check of prices, costs, photos, offers, drafts and code diffs | its report only |
| builder | app changes: ticket -> "approved" -> branch + tests -> checker -> UAT -> "ship" -> merge | branch, ticket |

price-auditor.md and photo-auditor.md remain as pointers to the checker for the scheduled jobs. Workflow: @docs/WORKFLOW.md

Auditors get live data as a snapshot file the coordinator exports to `.snapshots/<YYYY-MM-DD>-<name>.json`
(git-ignored: it holds costs). They refuse a snapshot that isn't from today.

## Repo map
- apps/dashboard: Next.js app (src/app per tab, src/lib logic + tests); api/*.py Vercel Python functions
  (grade screen, vendored from tools/grade-screen by tools/grade-screen/sync_vercel.py)
- apps/worker, packages/db (migrations in packages/db/migrations, applied by hand), packages/shared (value engine,
  snipe score), packages/scrapers
- docs/: WORKFLOW.md, decisions.md (owner decisions log), backlog/, research/, audits/, design/, archive/

## Commands
- `pnpm install`, `pnpm build` (turbo), dev server: `pnpm --filter @soccer-card-radar/dashboard dev` (port 3100)
- Tests: `pnpm --filter @soccer-card-radar/dashboard test`, `pnpm --filter @soccer-card-radar/shared test`,
  `cd tools/grade-screen && python3 test_borders.py && python3 test_api.py`
