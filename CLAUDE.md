# soccer-card-radar

Karim's personal soccer-card app: Vault (collection, costs, values), Grading (grade screen, PSA orders), Snipe (eBay
watchlist targets with max bids, read-only), Scout (top 5 rookies, second- and third-year players per league), Radar home.
Next.js 14 dashboard on Vercel (soccer-card-radar.vercel.app, behind a login), Supabase Postgres (project
zsubyufjenapkgkwpqzv). The repo is PUBLIC.

Before every push: `pnpm check`. CI runs the same command. Never weaken a check to get a pass: its message names the fix.

## Rules, and what enforces each
Read the card-mcp project doc rules/lessons.md first, every job and every chat: it wins over this file. "Judgment" means
nothing fails when the rule is broken, so check it yourself.

| Rule | Enforced by |
|---|---|
| Karim's yes for that change: money, bids, offers, trades, eBay listings and prices, Instagram posts, merges to main, schema changes. Subagents report and propose; only the coordinator applies | judgment |
| No yes needed: Vault values under the card-comps rules, job writes an approved rule covers (costs, photos, certs, job logs), the weekly scout.json and card-photo commits to main | judgment |
| Never invent a price. Card values follow .claude/skills/card-comps/SKILL.md; a Card Ladder value only when its three rules give nothing (Dec 28 2026) and for the cards named in lessons.md | comp-guard; database price gate (20261230b, once applied) |
| A failed comp-guard needs a named exception (exceptionReason, exceptionBy) to be written | database price gate (once applied) |
| Unknown is never shown or stored as 0 | ESLint rule, tests |
| No costs in the repo | `pnpm costs` |
| No secrets in git, chat or screenshots. Never type Karim's password | judgment |
| Don't read Karim's email unless he asks. "Check eBay" means eBay itself. No bulk eBay scraping | judgment |
| No duplicate UI: extend what exists | judgment (`pnpm unused` fails on code nothing uses) |
| Vault photos show only the card; graded cards use PSA's cert-page scan of his own slab | judgment |
| Approved rules (comps, max bid incl. 80% of raw when no graded comps) are applied without asking. Ask only what no rule covers | max bid: tests; the rest judgment |
| Buys: raw, gradable cards only, photos through tools/grade-screen first. Buying and bidding stay Karim's | judgment |
| Graders other than PSA, BGS, SGC and CGC are valued as raw | database (CardComp_grade_check), comp-guard |
| Never add to the Vault: PSA certs 69127224 and 69127228; the 2024-25 Topps Chrome UCC Roman Numeral Salah III/XI (refunded) | judgment |
| A job is not done while items are open: retry another route, then the checker; the report starts "Complete" or "Incomplete: N items open" with reasons | database (JobRun status) in part, judgment |

Where jobs find answers before asking (Nov 3 2026): ownership and certs from his PSA collection (app.collectors.com, not
"Previously Owned") and Card Ladder; identity and parallel from the PSA cert page or order; cost from his eBay purchase
history (also Selling > "past purchases") and PSA order fees. An eBay price replaces a Card Ladder cost. A delivered eBay
card with no Vault row is added as raw with its cost. No record = pack pull at $0 (source pack_pull_assumed). Photos from
PSA/SGC/Beckett scans; only photos no site has go on a "take photo" list. PlayerForm: when no source publishes a stat for
the row's scope, switch that player to league scope.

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
- packages/db (migrations in packages/db/migrations, applied by hand; checks in packages/db/test), packages/shared (value
  engine, max bid, comp-guard), scripts/ (repo checks)
- docs/: WORKFLOW.md, decisions.md (owner decisions log), backlog/, research/, audits/, design/, archive/

## Commands
- `pnpm install`; `pnpm check` = costs, lint, unused code, tests, types and build, Python tests, database checks
- Dev server: `pnpm --filter @soccer-card-radar/dashboard dev` (port 3100)
- A bug fix starts with a test that fails for the right reason. Expected values come from the rule, not from the code.
