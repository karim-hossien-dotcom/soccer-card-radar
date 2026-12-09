# PC5: store the basis of an estimate comp on CardComp (follow-up to PC4)

Id: PC5. Status: proposed (follow-up only; Karim, Dec 9 2026: do not build now). Size: S. Risk: low (nullable column).

Why: PC4's index_adjusted and grade_multiplier comps are checked by comp-guard with their evidence (index now/then and
dates, indexFactor, raw comp id and price, multiplier), but CardComp has no column for it, so after insert the evidence
lives only in the job report / snapshot. The checker and the Vault drawer cannot show why an estimate has its value.

Scope: migration packages/db/migrations/<date>_card_comp_basis.sql adding nullable `basis jsonb` to "CardComp"
(applied by hand only with Karim's yes); card-comps skill "Writing a value" step 3 writes it; Vault drawer shows it in
the existing value line (no new control).

Acceptance criteria (draft):
1. Migration is idempotent; existing rows stay valid (basis null).
2. index_adjusted rows hold {indexNow, indexNowDate, indexThen, indexThenDate, indexFactor, saleDate, salePrice}.
3. grade_multiplier rows hold {rawCompId, rawPrice, rawMethod, multiplier}.
4. The drawer shows "index x1.20 since <sale date>" / "raw $20 x 5" next to the estimate.
