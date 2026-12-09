# V4: "Value if PSA N" counts missing grade values instead of falling back to value now

Id: V4. Status: approved (Karim, 2026-12-09 17:07 ET, "go both", relayed by the coordinator) -> built; checker Fail (2 Important, 4 Minor) fixed, awaiting checker re-run. Branch: feat/V4-psa-missing-value.

Why: In the Vault, "Price as" PSA 10/9/8 silently used a card's raw value now when the card had no comp for that grade.
Of the 34 cards at PSA, 28 have no PSA 10 comp, so "Value if PSA 10" read close to the raw total and understated it
without saying so.

Scope (no database, no new controls or pages):
- apps/dashboard/src/lib/vault-scenario.ts: `scenarioValue` (no fallback for ungraded cards), `vaultTotals` /
  `selectionTotals` (add `missing`), new `missingLabel`.
- apps/dashboard/src/lib/vault-scenario.test.ts.
- apps/dashboard/src/app/collection/collection-view.tsx: hero note and tile value text in the existing UI.
- apps/dashboard/test/uat/v1.uat.js (expected totals change), new test/uat/v4.uat.js (synthetic V1 fixture).

Acceptance criteria:
1. An ungraded card (raw, at PSA) with no comp for the chosen grade has no scenario value (null), not value now.
2. Totals at PSA 10/9/8 sum only cards with a value for that grade and report `missing` = number of ungraded cards
   without one. Test: 3 cards, one with no PSA 10 value -> value of the two, missing 1.
3. The hero shows "N card(s) with no PSA N value" under the value when missing > 0; tiles of those cards show
   "no PSA N value" instead of a dollar amount.
4. Graded cards keep their own value at every setting; "Now" is unchanged (missing 0, no note).
5. Cost still counts every card with a cost; gain only cards with both (existing rule).

Risk: low; display only. Totals at PSA 10/9/8 drop (the raw fallback is gone). Size: S.

**Change note (builder, 2026-12-09, branch feat/V4-psa-missing-value):**
- `scenarioValue` returns null for an ungraded card with no comp for the grade; new `missingGradeValue`, `missingLabel`;
  `vaultTotals`/`selectionTotals` return `missing`. Hero note uses its own class (`.missing`), so the V1/V2 UAT
  `selOut` selectors are unchanged. Sort: "Value" and "Upside vs now" put cards with no grade value last.
- Tests: dashboard 122/122 (new: no-fallback, 3 cards/1 missing, missing count and label); shared 117/117;
  `pnpm build` green; grade-screen test_borders.py exit 0; test_api.py fails `test_four_side_lights_catch_a_horizontal_crease`
  on main too (unrelated, not touched).
- UAT (synthetic V1 fixture): v4.uat.js 30 ok / 0 FAIL at 1280 and 390; v1.uat.js 80 ok / 0 FAIL (expected totals updated);
  v2.uat.js 48 ok / 0 FAIL. Screenshots: `docs/backlog/uat/V4/vault-{all,selected}-psa10-{1280,390}.png`.
- Open for Karim: at PSA N the Cost total still includes cards with no grade value while Value and Gain leave them out
  (existing rule, criterion 5), so Value - Cost != Gain when cards are missing.

**Checker fixes (builder, 2026-12-09):** only raw and at_grader cards are priced at the grade or counted missing (sold,
sealed and any other status keep value now); Value/Gain/Upside sort keys moved to `sortKeys` in vault-scenario.ts, missing
cards always last (`SORT_MISSING` = -2e9, below main's -1e9), other cards without a value keep main's keys (Upside 0 at Now
and for graded); tile text and hero note share `noGradeValueText`; new tests for sold/sealed, all-missing and sort order.
Rerun: dashboard 125/125, shared 117/117, `pnpm build` green; UAT v4 30/0, v1 80/0, v2 48/0; V4 screenshots re-taken.
