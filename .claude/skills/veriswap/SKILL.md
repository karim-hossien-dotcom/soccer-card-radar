---
name: veriswap
description: Veriswap workstream - trade Karim's slabs up into his 2017-18 Topps Chrome UCL PSA 9/10 targets (CR7, Mbappe, Messi, Salah), run every pick through the trade check, and give Karim one yes / no card per offer. Use for any Veriswap check, offer, counteroffer or trade plan.
---
# Veriswap (workstream 3 of 3)

Karim's logged-in Veriswap (Chrome). A few page views per run, no crawling. Asks are owner-set, not values:
every offer is built on our comps (card-comps rules).

## Goal (Karim, Nov 12 2026; restated Dec 10-11 2026)
Trade up into 2017-18 Topps Chrome UEFA Champions League, non-base, PSA 9 and PSA 10, of Cristiano Ronaldo (#93 With
Ball), Kylian Mbappe (#41), Lionel Messi (#1 Right Leg Forward) and Mohamed Salah (#24). Haaland has no card in this
set. Base cards are never a target. Every card of Karim's is tradeable for a trade up, except protected ones.

## Targets: the VeriswapTarget table (not the snipe list)
- VeriSwap has its own target list, `VeriswapTarget` (migration 20261211_veriswap_target.sql): one row per card and
  grade, with our 90-day comp (`compPrice`, `compSampleSize`, `compSales`, `confidence`, `checked`). `compAsOf` is the
  newest kept sale, so a target drops out 90 days after its last sale unless the researcher finds a newer one.
- The Vault's SnipeTarget list is the eBay snipe list. It is never a VeriSwap target list, and VeriswapListing."targetId"
  (its SnipeTarget link) is not used for trades. Listings link to targets by `VeriswapListing."veriswapTargetId"`.
- A target with no sale in 90 days has no comp, so no offer for it can pass. The researcher refreshes target comps
  (card-comps rules, 90-day window) before the run; the checker sets `checked` only after verifying.

## Valuing both sides
- Our cards: `tradeValue` (packages/shared/src/trade-check.ts): the newest ACCEPTED comp for the card's own grade,
  written within 90 days: a sales median / single (eBay, Card Ladder sales, PSA APR), `index_adjusted` or a
  `grade_multiplier` not superseded by a newer graded sale comp (Dec 9 2026 rule), or an owner value (owner_set,
  ratio_to_base). Card Ladder values (`cl_value`, `cardladder_manual`), `no_market`, workbook imports and other estimates are refused, so a
  slab with only those is not offered until the Sunday prices job gives it a rule value. Never another grade's comp.
- Their cards: our VeriswapTarget comp for that exact card and grade, never their ask.
- Card.protected = true: never in a bundle or offer unless Karim approves that deal for a bigger card.
- A card with Card.committedTo set (promised to another offer, buyer or listing) is never put in a second offer. Free
  it first, with Karim's word, when the earlier offer is declined or withdrawn.

## One scorecard for every pick (the trade check)
Every pick, from any agent or researcher, is run through `tradeCheck` with the same inputs. A `fail` never reaches
Karim (keep it in the run report with its reasons). A `pass` goes to the checker (offers mode) with the tradeCheck
output; only a checker Pass becomes a yes / no card.

Rules the check enforces (Fail on any):
- Our cards: accepted own-grade values; in hand (status graded or raw); not protected; not committed elsewhere.
- Their cards: VeriSwap targets only; non-base; PSA 9 / 10 matching the target grade; a comp from the last 90 days.
- Each side at least about $70 (fee 2.5% graded, 3.2% raw, plus a $5-20 inbound label; vault-to-vault 1.8%).
- We give at most 10% over their comps (beyond that, the eBay route wins after fees); up to 15% when the other side
  trades down (one bigger card for several of ours), using cards whose cost is low against their value.
- Counterparty with a failed follow-through.
Warnings (shown on the card, not a Fail): counterparty with no completed trades; comps from fewer than 3 sales or not
yet verified; their ask more than 10% over our comp.
Ship within 2 business days of acceptance (penalty the greater of $200 or 80%).

## The yes / no card (one per offer, numbered)
1. Verdict line: "Yes, worth it" or "No" and the one reason that decides it.
2. You give: each card, grade, value, method (median n / index_adjusted / grade_multiplier / owner value), value date,
   what Karim paid. You get: each card, grade, our comp (n sales, dates), their ask.
3. Net after fees and label, in $ and % of what we give.
4. Target fit: which VeriswapTarget row it fills.
5. Rule checks: the tradeCheck rows, each Pass / Fail.
6. Counterparty: completed trades, failed follow-throughs.
7. Confidence: comp sources and dates; any warning.
8. Ship-by date and penalty if accepted today.
Karim answers yes or no per card ("yes 1, 3"). Nothing is sent, accepted, countered or repriced without Karim's yes
for that offer. A yes then marks the cards committedTo = veriswap with that offer as committedRef.

## Daily run (report only)
Incoming offers with a verdict; replies to our interests; cheapest asks on each target vs our comp; Trading Floor
"Wants to Trade Down" leads; then the numbered yes / no cards. Each run writes one JobRun row (job = 'veriswap'):
status complete / incomplete with open items, summary = the report's first lines, reportPath = the card-mcp report.
