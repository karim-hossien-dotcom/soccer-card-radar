# Workflow (one coordinator, four workstreams, approval gates) — Nov 19 2026, updated Dec 26 2026

Karim -> coordinator (main Claude session, one card chat) -> one of four workstreams -> report -> [Karim's yes where a gate applies] -> applied.
Read the card-mcp doc rules/lessons.md first; it wins over this file.
The coordinator is the only writer. Subagents read (researcher) or check (checker). App changes go through the builder.

| Workstream | Skill | Typical output | Gate |
|---|---|---|---|
| My Vault | vault | values, costs, photos, grading picks | values and rule-covered writes: none; anything else Karim's yes |
| eBay | ebay | listing drafts (card-mcp ebay/), saved snipe candidates | every listing and every bid: Karim's yes |
| Veriswap | veriswap | ready-to-send offer list (card-mcp veriswap/) | every offer: Karim's "send N" or his accept in the Command Center |
| Social | rules/lessons.md | Instagram stories and reels | every post: Karim's accept in the Command Center |

| Helper | When | Output |
|---|---|---|
| researcher | several independent lookups at once (players, sets, 90-day sales) | compact table to the coordinator |
| checker | before anything is written, sent or shipped; Sunday price audit; monthly photos | report, first line Pass / Fail: N |
| builder | any app change | ticket -> "approved" -> branch + tests -> checker -> UAT screenshots -> "ship" -> merge |

Ticket status: proposed -> approved -> in progress -> checked -> ready for prod -> shipped (or back to builder).
Subagents report first and change nothing. The coordinator applies value updates and rule-covered job writes without asking;
money, bids, offers, listings, posts, merges to main and schema changes need Karim's yes.
UAT environment: local (`pnpm --filter @soccer-card-radar/dashboard dev`, port 3100) with Playwright.

## Scheduled (run on Karim's computer so Card Ladder in Chrome works; reports saved to the card-mcp project)
| When (ET) | What | Workstream |
|---|---|---|
| Daily 8:17am | One card digest into the card chat | all |
| Daily 9:47am | Social media manager: stats, schedule, builds, queue (in the card chat) | Social |
| Daily 6:23am, 8:23am, 10:23am, 12:23pm, 2:23pm, 4:23pm, 6:23pm, 8:23pm, 10:23pm | Veriswap trade-up ladder (cards under $100 first; towards Mbappe, CR7, Bellingham, Messi only; sends free interest notes itself within the ladder rules, formal offers need Karim; at most 3 live proposals) | Veriswap |
| Sun, Tue, Fri 2:23pm | Watchlist targets, with the grade hunt merged in (raw cards to grade; writes WatchTarget; report only) | eBay |
| Mon, Thu 6:40pm | eBay agent: listings review from the seller endpoint (report only) | eBay |
| Tue 4:43am | Scout: top 5 rookies, second-year and third-year players per league re-ranked, new sets added to the rookie pool, scout.json published (tools/scout) | Vault (research) |
| Sun 7:43pm | Prices: ownership, costs, values (90-day median, else index-adjusted older sale, else raw x grade multiplier) | Vault |
| Mon 7:13am | Independent price audit (checker, prices mode; report only) | Vault |
| Mon 2:53pm | Players: form (rows written approved) + rookie radar from Scout (researcher) | Vault (research) |
| 1st of month 9:37pm | Photos (checker, photos mode) | Vault |

Every job closes its gaps (retry another route, then the checker) before reporting; first line Complete / Incomplete: N open.
Hard rules: CLAUDE.md. Owner decisions: docs/decisions.md.
