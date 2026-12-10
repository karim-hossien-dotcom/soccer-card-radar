# PC6: a sale with no card number counts when the number is implied (and "Prizm" inside an Optic/Prizm parallel)

Id: PC6. Status: shipped (Dec 9 2026) (Karim "Approved", 18:45 ET Dec 9 2026, relayed by the coordinator, with the surname addition). Size: S. Risk: medium (loosens the identity check that keeps other cards out of values).
Branch: feat/PC6-number-implied (rebased on main 85c94aa; first cut from 32475d5).

Why: Karim, Dec 9 2026 18:39 ET (AskUserQuestion, relayed by the coordinator). Question: "A sale title has no card
number but names the same set, insert, player, parallel and print run as your card. Should that sale count?" Answer:
"Yes, if same card and set". Before that: "it should not if it's a different card or set". Today comp-guard refuses every
title without the card number (`card`), so cards whose sellers never write the number (one-per-player inserts) have no
90-day median. Second fix: a Donruss Optic "Argyle" card's sales titled "Argyle Prizm" are refused as `parallel_word`
because "prizm" is a parallel word.

Scope (no new files besides this ticket and tests; no DB, no UI):
- packages/shared/src/comp-guard.ts: `GuardCard.numberImplied?: boolean | null`; number check and parallel alias below.
- packages/shared/src/comp-guard.test.ts: one test per criterion.
- .claude/skills/card-comps/SKILL.md: sale check step 1, and "Writing a value" step 1 (`card.numberImplied`).
- docs/decisions.md: Dec 9 row.

## Design
A. `numberImplied: true` (the job sets it only when the set checklist shows the player has exactly one card in that
   insert/set; the checker re-checks it against the checklist). Only `=== true` turns it on.
   - Title shows no card number: kept, warning `number_implied`, instead of error `card`, ONLY IF every word of
     `card.set` (years excluded, same `setWords` as today) is in the title. Set words missing -> still `card`
     ("same card and set").
   - Title shows a DIFFERENT number -> still `card`. Decision on "#7" for card FF-7: with the flag, a "#nnn" in the
     title that has NO letters and whose digits equal the card number's digits (leading zeros ignored: "#07" = 7) is the
     same number written without its prefix -> accepted with `number_implied`. Any letters that differ ("#FF-8",
     "#BG7", "#RC7") or other digits ("#8", "#17", "#70") -> `card`. A card number with no digits (TC-KM) accepts no
     digits-only "#nnn". Without the flag, "#7" for FF-7 stays `card` (unchanged).
   - Season/year: unchanged, and the one-year-card adjacent-year allowance still needs the number actually shown
     (an implied number does not unlock "2018" for a 2019 card).
   - Parallel, serial, auto/patch, grade, lot, own-sale, age: unchanged.
B. Parallel alias (narrow). Applies only when the card is Optic/Prizm family (card parallel or set contains "optic" or
   "prizm"). The parallel's own name = `card.parallel` minus the words optic / prizm / donruss / panini; if that name is
   non-empty and appears as a phrase in the title, "prizm" in that title is not counted as a parallel word. Every other
   colour word still counts ("Red Argyle Prizm" for Optic Argyle -> still `parallel_word` for red).

C. Added on approval: with `numberImplied` and no number in the title, `card.player`'s surname (last word, Jr/Sr/II-IV
   skipped, case and accents ignored, whole word) must be in the title; no `card.player` -> `card`. A title that shows
   the number needs neither set words nor surname (unchanged). "argyle" added to PARALLEL_WORDS.

## Acceptance criteria (each is a test)
1. Flag absent, null or false: a title without the number -> `card` (unchanged); "#7" for FF-7 -> `card` (unchanged).
2. Flag true, title has all set words, no number -> ok, one warning `number_implied` on that sale, no `card` error.
3. Flag true, title missing a set word, no `card.player`, or another surname -> `card`; surname matches ignoring case,
   accents and a Jr suffix.
4. Flag true, FF-7: "#7" and "#07" -> ok + `number_implied`; "#FF-7" / "FF7" -> ok, no warning; "#8", "#17", "#FF-8",
   "#BG7" -> `card`. Card TC-KM with "#7" -> `card`. Plain card #7 with "#8" -> `card`.
5. Flag true, other season (2018-19 for a 2019-20 card; "2021" for a 2019 card; "2018" for a 2019 card with no number)
   -> `card`.
6. Flag true, no number: parallel word, serial, auto, patch, other grade, lot, own sale, sale_age each still refused.
7. Optic Argyle card: "Argyle Prizm" title -> no `parallel_word`; "Red Argyle Prizm" -> `parallel_word` (red); base
   Optic card with "Prizm" -> `parallel_word`; non-Optic/Prizm card (Topps Chrome) parallel "Argyle" + "Prizm" in title
   -> `parallel_word`; base card with "Argyle" -> `parallel_word`.
8. All existing shared and dashboard tests pass; `pnpm build --force` green.

D. Checker fixes (checker Fail: 8, Dec 9 2026; coordinator's fix list). With the number implied (not shown) a title must:
   - show every set word, after synonyms (UCC = UEFA Club Competitions, UCL = UEFA Champions League, EPL / PL = Premier
     League; set word autograph(s) = auto / autograph(s) / signature(s)) and without fillers (panini, topps, to, the,
     two-digit season numbers);
   - show the player's full name (every folded token except Jr / Sr / II-IV / Junior; a one-name player has one token);
   - name no insert / edition word (built-in INSERT_WORDS plus `card.otherSetWords` from the checklist) that is not in
     the card's own set, item or parallel ("prizm" exempt when the Optic/Prizm parallel alias applies);
   - show the year: a season card the season pair (2025-26, 2025/26, 2025/2026, 25-26, 25/26) or its second year alone,
     never the first year alone, never no year; a one-year card that year only, no season pair.
   `number_implied` is warned only on a sale with no other error.
E. Re-check fixes (checker Fail: 2): `numberImplied` requires a non-empty `card.otherSetWords` (else `input`); insert
   matching folds plurals and apostrophes (flashbacks = flashback, legend = legends, women's = womens); INSERT_WORDS adds
   dual, triple, women's, signature series, update, 1st edition, starball, hidden gems, kick off, fortune 15, superstar,
   knockout, gilded, topps now, deco. No `number_implied` warning when any error has no sale index.
   Ten-card probe (scratchpad/probe-pc6/ten.mjs, 13 kept titles): 7 pass the title checks, 6 refused for a missing set
   word (UEFA Club Competitions / Champions League not fully named). Since E the probe also needs `otherSetWords`.

## Not in scope (flagged)
- comp-guard still does not check the player name when the number is shown (unchanged).
- No CompSale/DB change: `number_implied` is a warning, the sale is stored as kept as today.

F. Re-check 2 (checker Important: sibling releases whose name contains the full set name still passed). `otherSetWords` =
   the release's other inserts and editions plus the names of sibling releases that extend the set name (Heritage, Mini,
   Sapphire, Japan Edition, Knockout ...); the checker's prices-mode re-check of `numberImplied` verifies that list
   against the checklist. INSERT_WORDS adds heritage, mini, overtime, lunar, midnight, inception, museum, tier one,
   pristine. "BGS / Beckett Pristine" in a title is a grade label and is blanked before the insert check.
