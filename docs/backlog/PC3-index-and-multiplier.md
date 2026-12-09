# PC3 (id clash, see Q1): index-adjusted old sale and PSA grade multiplier

Id: PC3 (proposed rename PC4). Status: proposed. Branch: feat/PC3-index-and-multiplier (from main 6e2a9a3).
Source: Karim, chat Dec 9 2026 17:40 ET, relayed by the coordinator: "For stuff that is older apply that price and see
the player index from the same date align that movement of index to today. For stuff that no psa grade anywhere and only
then use the multiplication rule but as soon as there is then we remove that equation."

Why: under the Nov 19 rule a card with no 90-day sale in its grade gets the Card Ladder value or no value. Many cards
(28 of 34 at PSA have no PSA 10 comp, V4) end up "no market". The Dec 9 rule fills them from the card's own older sale,
moved by the player index, and only for never-graded cards from raw x a grade multiplier.

## Rule (precedence)
1. Median of the exact card's sales in this grade, last 90 days (unchanged).
2. No 90-day sale in this grade, older one exists (at most 730 days): newest kept sale x (player CL index now / index on
   the last point on or before the sale date). source `estimate`, method `index_adjusted`, sampleSize 1, confidence 1,
   the sale stored as a CompSale.
3. No PSA sale of the card in any grade, anywhere: raw value x multiplier for the grade (method `grade_multiplier`).
   Multipliers live in one config constant Karim sets; no number in the logic. Refused once any PSA sale exists; for the
   graded value, a 90-day sale or index_adjusted comp replaces it.

## Scope (no database, no UI)
- packages/shared/src/comp-guard.ts (+ comp-guard.test.ts): `compGuardPolicy` keeps refusing `estimate` except methods
  `index_adjusted` and `grade_multiplier`; new checks below; `GRADE_MULTIPLIERS` config (empty until Karim sets it).
- apps/dashboard/src/lib/vault-comp.ts (+ test): same-date tie, see criterion 7.
- .claude/skills/card-comps/SKILL.md: value rules section; keep "no raw from graded"; raw->graded only in case 3.
- docs/decisions.md: Dec 9 2026 row.

## Acceptance criteria (each a test in comp-guard.test.ts / vault-comp.test.ts)
1. Policy: `estimate` with method `index_adjusted` or `grade_multiplier` passes the withdrawn-source gate when its own
   checks pass; any other estimate method (thin_blend, base_move, proxy, ...) still fails `estimate_withdrawn`.
2. index_adjusted: exactly one kept sale; its age > 90 and <= 730 days, else `sale_age`; sampleSize 1; confidence 1.
3. index_adjusted: `proposed.indexFactor` missing, not a number or <= 0 -> error; price != sale x indexFactor by more
   than $0.01 -> error.
4. grade_multiplier: needs one signal {kind "grade_multiplier", rawPrice > 0, multiplier > 0}; price != rawPrice x
   multiplier by more than $0.01 -> error; grade must be a graded label (not raw: no graded->raw).
5. grade_multiplier: input `anyPsaSale` must be a boolean; true -> refused; missing -> refused (fail closed).
6. grade_multiplier: multiplier must equal the configured multiplier for that grade; grade with no configured
   multiplier -> refused (so nothing passes until Karim sets the numbers).
7. Vault: on a same-date tie for one grade, a sale comp (median/single, any non-estimate market source) beats an
   `estimate` comp. Today both rank 1 in `tieRank` and the order of the input array decides, so a change is needed.
8. Existing tests stay green (shared 117, dashboard 125 on main+V4; main counts re-taken on the branch).

Risk: medium. It re-opens estimates after the Nov 19 withdrawal; a wrong index factor or multiplier moves values
directly. Mitigations: fail-closed defaults (criteria 5, 6), confidence 1, checker re-verifies every comp. Size: S-M.

## Questions for Karim before "approved"
1. Id: PC3 is already used (OpenItem on Radar home, shipped Nov 12, docs/backlog/pricing-controls.md). Rename to PC4?
2. Card Ladder value: the relayed precedence drops the Nov 19 step "no 90-day sale -> the CL value for that card and
   grade". Is index_adjusted a replacement for the CL value, or does it come after it (90-day -> CL value -> index ->
   multiplier)? The skill today says "do no index math of our own".
3. "No PSA grade anywhere": PSA only, or any of PSA/BGS/SGC/CGC? And does a sale older than 24 months count as
   "a PSA sale exists" (blocking the multiplier while index_adjusted can't use it)?
4. Case 3 raw input: must the raw value be a 90-day raw median (or CL raw value), or may it be an index_adjusted raw?
5. Evidence: CardComp has no column for indexFactor, rawPrice/raw comp id or multiplier, and CompSale.source allows
   only ebay|cardladder|psa_apr. Without a migration these live only in the job report / snapshot. Option A: accept
   that (no DB change). Option B: small migration adding a nullable `basis jsonb` to CardComp (index now/then,
   dates, raw comp id, multiplier). Recommend B, as a follow-up ticket.
6. Index evidence: guard can only check price = sale x factor. Recommend the input also carries indexNow / indexThen
   and their dates so the checker can recompute the factor. In or out?
7. Multiplier numbers: approved separately; until then the config is empty and every grade_multiplier comp is refused.
