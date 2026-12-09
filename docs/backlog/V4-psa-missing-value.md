# V4: "Value if PSA N" counts missing grade values instead of falling back to value now

Id: V4. Status: approved (Karim, 2026-12-09 17:07 ET, "go both") -> in progress. Branch: feat/V4-psa-missing-value.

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
