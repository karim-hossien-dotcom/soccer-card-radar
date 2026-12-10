# PC7: raw x multiplier may start from an index-adjusted raw value

Id: PC7. Status: shipped (Dec 9 2026) (Karim "Yes", 19:13 ET Dec 9 2026, relayed by the coordinator as the rule decision and
"approved" for this ticket). Size: XS. Risk: low-medium (widens the raw input of grade_multiplier by one method).
Branch: feat/PC7-multiplier-index-raw (from main 08e92ec).

Why: Karim, Dec 9 2026 19:13 ET, answered "Yes" to "can raw x 5 start from a raw value that was adjusted by the player
index?". Today (PC4 I4) comp-guard refuses any raw input that is an estimate, so a never-graded card whose raw value is
itself index_adjusted (no raw sale in 90 days) gets no PSA 10 / PSA 9 value at all.

Scope (no DB, no UI, no migration):
- packages/shared/src/comp-guard.ts: `RAW_ESTIMATE_METHODS = ["index_adjusted"]`; the I4 raw-input check also accepts
  rawSource `estimate` with rawMethod `index_adjusted` (case-insensitive).
- packages/shared/src/comp-guard.test.ts: PC7 test; the PC4 I4 refused list drops estimate / index_adjusted.
- .claude/skills/card-comps/SKILL.md value rule 3; .claude/agents/checker.md prices mode; docs/decisions.md Dec 9 row.

## Design
- The raw comp is used as is: price = rawPrice x multiplier. No second index step (the raw comp already carries the
  index move). The raw comp's own rule 2 evidence is checked when that raw comp is written, not again here.
- Everything else in grade_multiplier is unchanged: PSA 10 x5 / PSA 9 x2 only, anyGradedSale false, no graded sale in
  24 months in the input, sampleSize 0, confidence 1, no range, rawCompId required, price tolerance $0.01.

## Acceptance criteria (each is a test)
1. Raw input estimate / index_adjusted (any case) -> accepted by compGuard and compGuardPolicy.
2. Raw input estimate / grade_multiplier -> `grade_multiplier` error.
3. Raw input estimate / thin_blend (also base_move, parallel_ratio, empty method) -> `grade_multiplier` error.
4. index_adjusted with a non-estimate source (ebay_sold, workbook_import, cardladder_value) and workbook_import /
   cardladder_value medians -> refused.
5. Price still = rawPrice x multiplier: raw $24 index_adjusted x 5 = $120 ok; $100 refused.
6. All existing shared and dashboard tests pass; `pnpm build --force` green.

## Not in scope (flagged)
- No dashboard or worker code change: no app code builds the grade_multiplier input (the prices job builds it per the
  skill and runs comp-guard); vault-comp.ts and value-engine.ts only read stored comps and are unaffected.
- Same-date tie order (sale comp > index_adjusted > grade_multiplier) unchanged.
