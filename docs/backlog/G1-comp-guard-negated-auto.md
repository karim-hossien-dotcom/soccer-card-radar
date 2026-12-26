# G1: comp-guard rejects a real sale over "No Auto" in its title

Id: G1. Status: in progress (build approved by Karim, "Go for everything", Dec 26 2026 1:33 AM ET, relayed by the coordinator;
not checked, not shipped). Size: S. Risk: medium (loosens one sale check; a wrong pass puts a signed card's price into a
non-auto value). Branch: fix/G1-guard-and-jobrun.

Why: Dec 19 2026 eBay sale, PSA 10, title "Kylian Mbappe Renaissance Topps Merlin Chrome 2023 PSG PSA 10 No Auto Autograph-",
for the non-auto card 2022-23 Topps Merlin Chrome UEFA Club Competitions Renaissance #R1 Kylian Mbappe. The guard returned
`auto_mismatch` ("auto", "autograph" in the title) although the title says the card is NOT signed.

Scope: packages/shared/src/comp-guard.ts (autoCheck + one regex), comp-guard.test.ts, card-comps SKILL.md sale check 3 (one
sentence). No DB, no UI, no other check touched.

## Change
An autograph word is not a claim when the title negates it directly, as its own phrase (case-insensitive; whitespace or
one hyphen between): no / non / without + auto | autograph | autographed | signed | signature; "not" only as "not auto",
"not signed", "not autographed" and never after "why"; "unsigned". Auto / autograph words after a negated auto word with
only whitespace between belong to the same phrase ("No Auto Autograph", also with a trailing hyphen as in the real title).
The negated phrase is blanked in the raw title, then the old check runs on what is left.

Checker round (Dec 26 2026), decided:
- "Why not Auto" / "Why Not Signed": a claim, rejects.
- "No Auto - Autograph" (also "/", ","): REJECTS. A separator starts a new phrase, so the second word may be a claim of
  its own (a listing covering both versions); ambiguous titles are rejected under sale check 6. To tell it from the
  approved "No Auto Autograph", the negation is now matched on the raw title, before hyphens become spaces.
- Second check: "not auto" / "not signed" / "not autographed" negate only at the start of the title or directly after
  a separator (- | , / ( ), never after another word and never in a title with "?" ("Why-not Auto", "Why? Not Auto",
  "Is it not Auto?", "Believe it or not Auto" reject; so does a plain "... #7 Not Auto"). "No Signature Series" /
  Edition / Set is a product name and rejects; "Number No Auto" / "# No Auto" is a card number and rejects.
- "Not Autograph", "Not Signature": reject ("not" is accepted only with auto / signed / autographed).

## Acceptance criteria (each has a unit test)
1. Non-auto card: "... No Auto", "... Non-Auto Refractor" (card parallel Refractor), "... No Auto Autograph-" give no `auto_mismatch`.
2. Non-auto card still fails: "Auto", "PSA 10 Auto", "Autograph", "Signed", "AU", "RPA", "On-card auto", "Not PSA Autograph"
   (negation not adjacent), "No AU", "No RPA", "No Auto Signed", "No Auto Patch", "Auto Non Auto", "Not Signed Auto Version",
   "Nonauto Auto", "Why not Auto", "No Auto - Autograph", "Not Autograph".
3. Auto card: a title whose only auto words are negated fails `auto_mismatch` ("title says it is not an auto").
4. Patch / relic / jersey words are not affected by a negation ("No Patch Auto" still fails).
5. Signals (estimate inputs) use the same check (test "G1 signals").

## What the guard returns for the real title after the change (PSA 10, sale Dec 19 2026, now Dec 26 2026)
- Card as named above (set "Topps Merlin Chrome UEFA Club Competitions", number R1, year 2022-23, isAuto false):
  `ok: false`, one error: `card` "title does not show card number R1". Year (2023 = second year of 2022-23), grade,
  parallel, lot and auto checks pass.
- Same card with `numberImplied: true` (+ otherSetWords): `ok: false`, one error: `card` "title does not show card number R1
  and misses set word(s) uefa, club, competitions" (the title has neither the words nor "UCC").
- Only with the card's set given as "Topps Merlin Chrome" and `numberImplied: true`: `ok: true`, warning `number_implied`.

NOT loosened here (needs Karim's decision, not part of G1): the card-number rule and the PC6 every-set-word rule. So this
sale is still refused after G1, now for the right reason. Options for a follow-up ticket: (a) record this one sale by
photo / PSA cert under sale check 6 (no guard path for that today); (b) let "UEFA Club Competitions" be optional set
words when numberImplied (wider: affects every UCC card).

## Not in scope / risks
- "No AU", "No RPA", "Not Signed Auto" stay rejections.
- A title with a negation and a real claim elsewhere ("Auto ... Non Auto") still rejects for a non-auto card.
