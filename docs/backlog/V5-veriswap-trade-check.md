# V5: VeriSwap trade check, own target list, yes / no cards

Id: V5. Status: in progress (code on branch, not merged or deployed; migration and seed applied to Supabase Dec 10 2026 22:4x ET on Karim's yes "Apply them"). Approved: Karim, Dec 10 2026 21:41 ET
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
   Also records Card.committedTo / committedRef / committedAt (exist in Supabase, no migration file; no-op live).
   packages/db/seed/20261211_veriswap_targets.sql: 19 targets, comps for 15 (Card Ladder sales Sep 12 - Nov 12 2026;
   compAsOf = newest sale; checked = false; SportsCardsPro only corroborates),
   28 listing links (one held back: "R/L FRWRD-BLUE ... /1 PSA 9" does not fit Blue /150).
   packages/db/test/veriswap_target.check.sh: throwaway-Postgres check (refuses Supabase URLs).
3. packages/shared/src/trade-check.ts `tradeValue`: newest accepted own-grade comp within 90 days (sales median /
   single from comp-guard RAW_SALE_SOURCES, index_adjusted, grade_multiplier unless superseded; owner_set / ratio_to_base
   at any age; same-date order as the Vault); refuses cl_value, cardladder_manual, no_market, workbook_import, other
   estimates, future dates, another grade. Graders other than PSA/BGS/SGC/CGC count as raw.
4. `tradeCheck`: one scorecard for every pick (rules, fees, label, net $ and %, premium, ship-by, penalty, warnings);
   checker.md offers mode and researcher.md updated; only a checker Pass becomes a yes / no card.
5. Committed cards: `tradeCheck` fails a card whose committedTo is set for another offer; skill rule added.
6. JobRun job 'veriswap' (migration) + skill and WORKFLOW.md.

## Acceptance criteria (each is a test)
1. cl_value / cardladder_value, cardladder_manual, market_90d, no_market, workbook_import, thin_blend and mean comps
   are refused; ebay / sales median / single, index_adjusted, grade_multiplier, owner_set and ratio_to_base accepted;
   sale sources equal comp-guard RAW_SALE_SOURCES (trade-check.test.ts).
2. A newer cl_value never beats an older accepted comp; sale comps older than 90 days refused; owner_set at any age;
   another grade's comp never used; a grade_multiplier is dropped once a graded grade has a newer sale comp; same-date
   order owner > sale > index_adjusted > grade_multiplier; future-dated comps refused; VGC counts as raw.
3. Protected card fails unless Karim approved it for the deal; committed card fails unless it is this offer's ref;
   at_grader / sold cards fail.
4. Their side: off-target, base, wrong grade, no comp or a comp older than 90 days fail.
5. Premium: 10% passes, 11% fails; trade-down 15% passes, 16% fails. Either side under $70 fails. Failed follow-through
   fails; no history, thin or unverified comps and high asks only warn.
6. Fees: 2.5% graded, 3.2% raw, 1.8% vault-to-vault with no label; ship-by skips weekends; penalty max($200, 80%), floor tested.
7. Migration + seed apply twice; base / PSA 8 / price-without-sales refused; 'veriswap' JobRun accepted and existing
   jobs still accepted; price without sale date refused; RLS on; anon/authenticated denied (veriswap_target.check.sh,
   14/14 on local PG 16).
8. All shared and dashboard tests pass; `pnpm build` green.

## Checker (Dec 11 2026, diff 34bff7b): Fail, 12 findings; fixed in the next commit
Fixed: sale sources = comp-guard's (cardladder_manual and market_90d refused, ebay accepted); ratio_to_base owner value;
superseded grade_multiplier dropped; their-side window on the newest sale date (compAsOf) and SportsCardsPro-only sales
dropped from the seed; Card committed columns recorded; Vault same-date order; compAsOf required with a price; future
dates refused; tests for either side under $70 and the $200 floor; non-approved graders as raw.
Open (by design): our side's 90-day window is on CardComp.asOf (the weekly prices job rewrites it), not on each sale;
`tradeDown` is an input, not derived; the checker re-checks both.

## Not in scope (flagged)
- No UI (the V3 Trades tab on feat/veriswap-trades stays proposed). No app code reads VeriswapTarget yet; the daily run
  (coordinator, Chrome) builds tradeCheck inputs from the DB.
- Target comps are provisional (Card Ladder rows read Nov 12 + SportsCardsPro records Dec 11; 130point and PSA Auction
  Prices not reachable from the cloud session). The researcher refreshes and the checker verifies before `checked`.
- The three-agent contest Karim described was not found in the repo or project files (likely on his computer).
