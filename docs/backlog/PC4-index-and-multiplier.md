# PC4: index-adjusted old sale and grade multiplier

Id: PC4 (PC3 is the Nov 12 open-items ticket). Status: ready for prod (checker Pass Dec 9 2026, c83e29a; awaiting Karim's "ship"). Was: approved (Karim, Dec 9 2026 ~18:00 ET, relayed by the
coordinator) -> built; checker Fail (6 Important, 7 Minor) fixed; re-check Fail (3 Important, 3 Minor) fixed, awaiting checker re-run. Branch: feat/PC4-index-and-multiplier (from main 6e2a9a3).
Source: Karim, chat Dec 9 2026 17:40 ET: "For stuff that is older apply that price and see the player index from the
same date align that movement of index to today. For stuff that no psa grade anywhere and only then use the
multiplication rule but as soon as there is then we remove that equation."

Why: under the Nov 19 rule a card with no 90-day sale in its grade gets the Card Ladder value or no value; 28 of 34 cards
at PSA have no PSA 10 comp (V4). The Dec 9 rule fills them from the card's own older sale moved by the player index, and
for never-graded cards from raw x a grade multiplier.

## Rule (precedence)
1. Median of the exact card's sales in this grade, last 90 days (unchanged).
2. No 90-day sale in this grade, older one (at most 730 days): newest kept sale x (player CL index now / last index
   point on or before the sale date). source `estimate`, method `index_adjusted`, sampleSize 1, confidence 1, the sale
   stored as a CompSale. Replaces the Nov 19 Card Ladder value step.
3. No graded sale of the exact card (PSA/BGS/SGC/CGC, any grade) in 24 months: current raw comp x multiplier (method
   `grade_multiplier`). Flat multipliers PSA 10 = 5, PSA 9 = 2 (`GRADE_MULTIPLIERS`); other grades unset and refused.

## Karim's answers (Dec 9 ~18:00 ET)
Id PC4; multipliers PSA 10 x5, PSA 9 x2; index_adjusted replaces the CL value step; the multiplier is blocked by any
graded sale (any grader, any grade, 24 months), flag `anyGradedSale`; raw input = current raw comp, not index-adjusted;
keep criteria 5-7; index evidence in the input and recomputed by the guard; CardComp basis column = follow-up ticket
only (docs/backlog/PC5-comp-basis.md).

## Scope (no database, no UI)
- packages/shared/src/comp-guard.ts (+ comp-guard.test.ts)
- apps/dashboard/src/lib/vault-comp.ts (+ vault-comp.test.ts)
- .claude/skills/card-comps/SKILL.md, docs/decisions.md

## Acceptance criteria (tests)
1. Policy: `estimate` with method `index_adjusted` or `grade_multiplier` passes the withdrawn gate; any other estimate
   method still fails `estimate_withdrawn` (also via the CLI: exit 0 / 1).
2. index_adjusted: exactly one kept sale, age > 90 and <= 730 days (`sale_age`), sampleSize 1, confidence 1, no signals.
3. index_adjusted: `proposed.indexFactor` positive number; input `index` {now, nowDate, then, thenDate} required;
   thenDate on or before the sale date, nowDate on or after it and not in the future; indexFactor = now / then within
   0.0001; price = sale x indexFactor within $0.01.
4. grade_multiplier: exactly one signal {kind "grade_multiplier", rawPrice > 0, rawMethod, multiplier > 0}, signal
   grade raw if given; price = rawPrice x multiplier within $0.01; proposed grade must be graded (never raw from graded);
   rawMethod index_adjusted / grade_multiplier refused; rawCompId optional (warning when missing).
5. grade_multiplier: `anyGradedSale` must be a boolean (missing = refused); true -> `graded_sale_exists`; no kept
   exact-card sales of the grade.
6. grade_multiplier: multiplier must equal `GRADE_MULTIPLIERS[grade]` (PSA 10 = 5, PSA 9 = 2); other grades refused.
7. Vault, same-date tie for one grade: sale comp > index_adjusted > grade_multiplier > workbook_import, any row order.
   Recency still comes first.
8. Existing tests stay green.

Risk: medium. It re-opens estimates after the Nov 19 withdrawal; a wrong index or multiplier moves values directly.
Mitigations: fail-closed checks, confidence 1, checker re-verifies every comp. Size: S-M.

**Change note (builder, 2026-12-09):**
- comp-guard: `ALLOWED_ESTIMATE_METHODS`, `GRADE_MULTIPLIERS` (frozen), `PRICE_TOL`, `INDEX_FACTOR_TOL`; inputs
  `proposed.indexFactor`, `index`, `anyGradedSale`, signal fields `rawPrice`/`rawMethod`/`rawCompId`/`multiplier`;
  codes `index_adjusted`, `grade_multiplier`, `graded_sale_exists`. `compGuardPolicy` lets the two methods through.
- vault-comp: `tieRank` 0 owner, 1 sale/other, 2 index_adjusted, 3 other estimates, 4 workbook_import.
- Tests: shared 124/124 (7 new), dashboard 121/121 (1 new). No UI change, so no UAT screenshots.
- Not built: storing indexFactor / index / multiplier / raw comp on the CardComp row (PC5).

**Checker fixes (builder, 2026-12-09):**
- I1: a sale rejected as `sale_age` inside the limit (90 market, 730 estimate) -> `reject_reason_wrong`; grade_multiplier
  refused (`graded_sale_exists`) when any input sale (exact or signal) shows PSA/BGS/SGC/CGC within 730 days, unless
  rejected as card / parallel_word / auto_mismatch / lot / own_sale.
- I2: index nowDate at most 7 days before now; thenDate on or before the sale and at most 31 days before it.
- I3: indexFactor outside 1/3-3 needs `reason`.
- I4: signal `rawSource` required; raw comp = ebay / ebay_sold / cardladder / cardladder_sales / psa_apr with median or
  single, or owner_set / ratio_to_base; case-insensitive.
- I5: vault-comp `isSupersededMultiplier`: a grade_multiplier comp is skipped once any graded grade has a real-sale
  comp (median / single from a sale source, or index_adjusted) dated on or after it.
- I6: vault skill, checker.md, researcher.md, WORKFLOW.md and value-engine.ts comments follow the Dec 9 rule.
- M1-M4, M6: grade_multiplier sampleSize 0 / confidence 1 / no range; index_adjusted no range or low = high = price;
  factor tolerance relative 1e-4; no 12-month warning for index_adjusted; rawCompId required. M5, M7: card-comps skill.
- Rerun: shared 132/132, dashboard 122/122, `pnpm build --force` green.

**Re-check fixes (builder, 2026-12-09):**
1. vaultComp: when the top comp of a grade is a superseded multiplier, the grade has no value; only an owner_set /
   ratio_to_base comp of that grade stands (no fallback to workbook, CL value, estimate or older sale comps).
2. index_adjusted: a sale rejected as `sale_age` is refused only when newer than the kept sale.
3. `previous` gains source, method, newestSaleDate; index_adjusted / grade_multiplier refused (`previous_market`) when
   the previous comp of the grade is a sale median/single with its newest sale inside 90 calendar days.
4. vault-comp NOT_SALE_SOURCES includes cardladder_manual (matches the comp-guard raw allowlist).
5. The 1/3-3 factor range uses the relative 1e-4 tolerance.
6. checker.md: the multiplier's raw input is a raw sale comp or an owner_set / ratio_to_base value.
Rerun: shared 134/134, dashboard 123/123, `pnpm build --force` green.
Follow-up (coordinator): a sale median/single `previous` without a valid newestSaleDate is refused (`input`) for both estimate methods.
Follow-up 2 (checker Minor x2): an estimate's `previous` needs source and method (`input`); a sale-comp `previous`
without newestSaleDate falls back to its own date (asOf); refused only with neither date (`input`) or inside 90 days.
