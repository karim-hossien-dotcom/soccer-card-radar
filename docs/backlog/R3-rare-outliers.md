# R3: rare cards, autograph grade, outlier sales, pricing queue (builder ticket)

Approved by Karim Nov 19 2026 17:10 ET ("yes run everything"); queue approved Nov 20. Rules: card-mcp doc
rules/card-comps-rules-2026-11-19.md, sections "Autograph grade", "Rare cards", "Fake and freak sales". Base: main.
Gates: checker review -> Karim "ship". No costs, values or screenshots with values in git (public repo).

## Why
- A dual-graded auto (PSA 10 / auto 10) was valued from plain-grade and old sales; nothing knows the auto grade.
- A numbered /50 PSA 10 was valued on one old own sale; nothing flags scarcity.
- A fake low sale (e.g. $5 on a ~$250 card) would pass the sale check and drag the 90-day median down.

## 1. Card.autoGrade (DB + types)
- Migration `packages/db/migrations/<date>_card_auto_grade.sql`: `alter table "Card" add column "autoGrade" numeric(3,1) null`
  with check `"autoGrade" is null or ("autoGrade" >= 1 and "autoGrade" <= 10)`.
- Backfill in the same migration only from notes matching `auto (\d{1,2})` on cards with isAuto = true. Print what it set.
- database.types.ts: add autoGrade.

## 2. comp-guard
- GuardCard: `autoGrade?: number | null`.
- New codes: `auto_grade_mismatch`, `outlier`.
- auto grade: when card.autoGrade is set, a kept sale must show the same auto grade in the title
  ("auto 10", "AUTO 10", "10/10", "10 / 10", "dual 10") or be rejected `auto_grade_mismatch`. When card.autoGrade is null on
  an auto slab, a kept sale whose title shows an auto grade is rejected the same way (it is a different card).
- `source = cardladder_value` with card.autoGrade set -> error `auto_grade_mismatch` (CL cert value ignores auto grade).
- outlier, on kept sales after all other checks: for each kept sale s with at least 3 other kept sales,
  m = median(others); error `outlier` (sale index) if s < m/3 or s > 3m; also if s < 10 and m >= 50.
  Exported consts OUTLIER_LOW = 1/3, OUTLIER_HIGH = 3, OUTLIER_FLOOR = 10, OUTLIER_FLOOR_MEDIAN = 50.
  Override: sale field `outlierChecked: true` with a non-empty `outlierNote` (photo proves it) -> warning instead of error.
- Title words that reject any sale: reprint, rp, custom, digital, "read description" -> reason `card`.
- Title-wording exception (Karim, Nov 20): a sale flagged only on title wording (missing or glued card number, a parallel or
  grade word) is kept when `photoChecked: true` with a note; comp-guard returns a warning instead of an error.
  Fix the parsing bugs seen: "#154Cristiano" (number glued to the name) and "#59-1" not read as card numbers.
- Tests in comp-guard.test.ts: $5 among [236.5, 250, 305] -> outlier; $240 among same -> ok; 3 sales only (2 others) -> no
  outlier check; dual-10 card with "PSA 10" title -> auto_grade_mismatch; with "PSA 10 Auto 10" -> ok; cardladder_value
  on dual-10 -> error; override with note -> warning.

## 3. comp-guard must accept cardladder_value
- Today comp-guard rejects source cardladder_value (needs kept sales, method median/single), so rule 2 of the Nov 19
  rules ("else the Card Ladder value") cannot pass the gate.
- Add cardladder_value to the no-sales sources with its own checks: method "cl_value"; evidence (CL URL + read date)
  required in method or a new evidence field; grade label valid; error when card.autoGrade is set; value_jump reason still
  required over 50%. Tests for each.

## 4. Rare flag (shared)
- `packages/shared/src/rare.ts`: `isRare({ printRun, autoGrade, grade, pop }): { rare: boolean; why: string[] }`.
  Rare when printRun <= 10, or (grade 10 and autoGrade 10), or pop at grade <= 3 (pop optional, from the job).
- Tests for each reason and for none.

## 5. A "no market" marker
- Today a card-grade whose newest valid value is withdrawn falls back to older comps (estimates, sales of another card,
  values built on Karim's own buy). Deleting them destroys history, so some cards still show an old number.
- Add CardComp source `no_market` (price null allowed for this source only; method = reason; comp-guard accepts it with a
  reason). vault-comp.ts: newest comp no_market -> value null, label "No market". Jobs write it instead of leaving old rows.
- Dashboard vault_kpis counts no_market as "No value".

## 6. App
- Vault card row: small "Rare" chip when isRare; "Your value" label when the newest comp of the card's grade is owner_set;
  "No market" when it is no_market.
- Vault value (vault-comp.ts): newest comp wins; owner_set wins same-date ties and is never superseded by a newer
  cardladder_value or estimate (market median shown beside it as "market"). Test it.
- "Set value" flow (if none, a small form on the card page) writes CardComp source owner_set, sampleSize 0,
  method "Karim set <date>: <note>". Server route requires the existing owner auth.

## 7. Pricing queue (database part already live, Nov 20)
- Tables "PriceTask" and "ProposedComp", functions claim_price_tasks(run, worker, n, lease) and apply_proposed_comps(run),
  view price_queue_status: packages/db/migrations/20261120_price_queue.sql (applied Nov 20). Update database.types.ts.
- comp-guard CLI: add `--proposal <json>` that prints {guardOk, guardErrors} in the ProposedComp shape, so helpers paste the
  result straight into the row.
- The weekly prices job prompt already uses the queue (updated Nov 20).

## 8. Docs
- .claude/skills/card-comps/SKILL.md: add the rare, autograph-grade and outlier sections (copy from the rules doc), sale
  check items 8 (auto grade) and 9 (outlier), the title-wording exception, and "Writing a value" via the queue.
- docs/decisions.md: one entry for Nov 19-20 2026.

## Done when
- `pnpm -r test` and dashboard build pass; checker (fresh context) re-runs the comp-guard tests above and reviews the
  migrations; Karim says "ship".

## Status: built on feat/R3-R4, waiting for checker review and Karim's "ship" (Nov 20 2026)
- 1 autoGrade: packages/db/migrations/20261120b_card_auto_grade.sql (column, 1-10 check, backfill from notes "auto N" on
  isAuto cards, RAISE NOTICE per row set). NOT applied. The Vault reads Card with select("*"), so it runs before and after.
- 2 comp-guard: GuardCard.autoGrade; codes auto_grade_mismatch and outlier (OUTLIER_LOW/HIGH/FLOOR/FLOOR_MEDIAN exported;
  outlierChecked + outlierNote -> warning); auto grades read from "Auto 10", "AUTO 10", "Autograph 10", "Dual 10",
  "PSA 10/10", "PSA 10 / 10" (only on auto cards; "Auto 10/25" stays a serial); reprint/rp/custom/digital/"read
  description" -> card; title-wording exception (photoChecked + photoNote turns missing-number, colour-word and
  missing-grade errors into warnings; a different grade in the title, serials, other numbers, seasons, autos, lots, own
  sales, age, outliers never: Karim, Nov 20);
  "#154Cristiano" and "#59-1" now read as card numbers. Tests for every case in the ticket.
- 3 cardladder_value: no-sales source with method cl_value, CL URL (cardladder.com) + read date in `evidence` or in
  method, grade label, auto grade -> auto_grade_mismatch, value_jump unchanged. compGuardPolicy passes it.
- 4 packages/shared/src/rare.ts + tests. The Vault passes pop at the card's grade from CardPop (PSA 10 -> gem10, PSA 9 -> pop9).
- 5 no_market: comp-guard accepts it (price null, method = reason); vault-comp: newest no_market -> no value, "No market";
  packages/db/migrations/20261120c_comp_no_market.sql (CardComp and ProposedComp price nullable for no_market only;
  CompSale reason check adds outlier and auto_grade_mismatch). NOT applied.
  Deferred: "vault_kpis" does not exist in the repo (no view, query or component by that name).
- 6 App: Rare chip (tile + drawer row with reasons), "Your value" / "No market" labels, market median beside Karim's
  value; vaultComp: owner_set wins same-date ties and stands until a newer sale median or Card Ladder value
  (cardladder_value, cardladder_manual) arrives (Karim, Nov 20); a newer estimate or no_market never replaces it. "Set value" form in the card drawer -> POST /api/comps/owner (requireAdmin),
  comp-guard, CardComp owner_set, sampleSize 0, method "Karim set <date>: <note>", same card+grade+day overwrites.
- 7 types: PriceTask, ProposedComp, CardComp.price nullable, CompSale reasons, Card.isAuto/autoGrade. comp-guard
  `--proposal <input.json>` prints {guardOk, guardErrors}; warnings go into guardErrors prefixed "warn:" (Karim, Nov 20)
  and do not make guardOk false.
- 8 card-comps skill (value rules, check 8 and 9, wording exception, autograph/rare/fake-sale sections, queue) and
  docs/decisions.md.
- Tests: shared 132/132, dashboard 121/121; tsc clean (shared, dashboard); `pnpm build` green.
- UAT (synthetic fixture test/uat/make-r3-fixture.js, script test/uat/r3.uat.js, 1280 + 390): screenshots kept locally in
  docs/backlog/uat/R3/, not committed (public repo; git-ignored, as R1).
