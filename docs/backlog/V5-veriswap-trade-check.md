# V5: VeriSwap trade check, own target list, yes / no cards

Id: V5. Status: in progress (code on branch; migration and seed NOT applied). Approved: Karim, Dec 10 2026 21:41 ET
"Make the six fixes", relayed by the coordinator (code on a branch, no merge or deploy; every database change shown to
him before it is made). Size: M. Risk: low for code (pure functions, no UI); the DB part is additive.
Branch: feat/V5-veriswap-trade-check (from main 131c4c7).

Why (diagnosis Dec 10 2026): the VeriSwap agents picked the wrong cards and kept failing because
1. the skill sent them to the eBay snipe list (2014 Prizm, Yamal ...) instead of Karim's 2017-18 Chrome UCL targets;
2. the 29 non-base 2017 Chrome listings pulled Nov 12 were never linked to anything, so never valued;
3. our side was priced from Card Ladder values (newest own-grade value on 115 of 131 slabs is cl_value), which the
   Dec 9 rule refuses, so the checker failed the offers;
4. picks from different agents were scored differently, and none reached Karim as a simple yes / no;
5. the Doncic 2018 Prizm Silver PSA 9 is committed to two VeriSwap counterparties at once;
6. VeriSwap runs leave no JobRun row.

## Scope
1. .claude/skills/veriswap/SKILL.md rewritten: goal = 2017-18 Topps Chrome UCL non-base PSA 9/10 (CR7, Mbappe, Messi,
   Salah; no Haaland card in the set); own target list; one scorecard; yes / no card fields; JobRun per run.
2. packages/db/migrations/20261211_veriswap_target.sql: VeriswapTarget table (RLS on, anon/authenticated revoked),
   VeriswapListing."veriswapTargetId" (FK, on delete set null), JobRun_job_check + 'veriswap'. Additive; SnipeTarget,
   Listing, the snipe board and VeriswapListing."targetId" unchanged.
   packages/db/seed/20261211_veriswap_targets.sql: 19 targets, comps for 15 (Sep 12 - Dec 11 2026; checked = false),
   28 listing links (one held back: "R/L FRWRD-BLUE ... /1 PSA 9" does not fit Blue /150).
   packages/db/test/veriswap_target.check.sh: throwaway-Postgres check (refuses Supabase URLs).
3. packages/shared/src/trade-check.ts `tradeValue`: newest accepted own-grade comp within 90 days (sales median /
   single, index_adjusted, grade_multiplier; owner_set at any age); refuses cl_value, no_market, workbook_import, other
   estimates, another grade.
4. `tradeCheck`: one scorecard for every pick (rules, fees, label, net $ and %, premium, ship-by, penalty, warnings);
   checker.md offers mode and researcher.md updated; only a checker Pass becomes a yes / no card.
5. Committed cards: `tradeCheck` fails a card whose committedTo is set for another offer; skill rule added.
6. JobRun job 'veriswap' (migration) + skill and WORKFLOW.md.

## Acceptance criteria (each is a test)
1. cl_value / cardladder_value, no_market, workbook_import, thin_blend and mean comps are refused; sales median /
   single, index_adjusted, grade_multiplier and owner_set accepted (trade-check.test.ts).
2. A newer cl_value never beats an older accepted comp; sale comps older than 90 days refused; owner_set at any age;
   another grade's comp never used.
3. Protected card fails unless Karim approved it for the deal; committed card fails unless it is this offer's ref;
   at_grader / sold cards fail.
4. Their side: off-target, base, wrong grade, no comp or a comp older than 90 days fail.
5. Premium: 10% passes, 11% fails; trade-down 15% passes, 16% fails. Each side under $70 fails. Failed follow-through
   fails; no history, thin or unverified comps and high asks only warn.
6. Fees: 2.5% graded, 3.2% raw, 1.8% vault-to-vault with no label; ship-by skips weekends; penalty max($200, 80%).
7. Migration + seed apply twice; base / PSA 8 / price-without-sales refused; 'veriswap' JobRun accepted and existing
   jobs still accepted; RLS on; anon/authenticated denied (veriswap_target.check.sh, 12/12 on local PG 16).
8. All shared and dashboard tests pass; `pnpm build` green.

## Not in scope (flagged)
- No UI (the V3 Trades tab on feat/veriswap-trades stays proposed). No app code reads VeriswapTarget yet; the daily run
  (coordinator, Chrome) builds tradeCheck inputs from the DB.
- Target comps are provisional (Card Ladder rows read Nov 12 + SportsCardsPro records Dec 11; 130point and PSA Auction
  Prices not reachable from the cloud session). The researcher refreshes and the checker verifies before `checked`.
- The three-agent contest Karim described was not found in the repo or project files (likely on his computer).
