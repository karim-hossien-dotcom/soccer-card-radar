---
name: card-comps
description: Karim's rules for pricing a card (Dec 9 2026) - 90-day median of the exact card, else the newest older sale index-adjusted, else raw x grade multiplier for never-graded cards; the sale check, naming and Card Ladder search. Use whenever finding, checking or proposing a card's value or a comp.
---
# Card comps (single source of truth; the coordinator, every agent and every scheduled task follow this)

## Value rules (Karim, Dec 9 2026; confirmed for every job Dec 16 2026)
The card-mcp project doc rules/lessons.md wins over this file; rules/card-comps-rules-2026-12-09.md is the full text.
Three ways, in this order:
1. **90-day median** of the EXACT card's sales (year, set, insert, number, parallel, print run, auto status, autograph
   grade, grader and grade), after the sale check below.
2. **Index-adjusted older sale.** No exact 90-day sale in this grade, but one in the last 24 months: the newest kept exact
   sale x (the player's Card Ladder index now / index on or before the sale date), read from
   app.cardladder.com/players/<Name>; no player page = the Soccer index. Source `estimate`, method `index_adjusted`,
   sampleSize 1, confidence 1.
3. **Grade multiplier for never-graded cards.** PSA 10 and PSA 9 only, and only while the exact card has NO graded sale
   (PSA, BGS, SGC or CGC, any grade) in 24 months on any source: PSA 10 = raw x 5, PSA 9 = raw x 2. The raw input is the
   card's current raw comp (a sale comp, an owner value or an index_adjusted raw). Method `grade_multiplier`.
4. **Card Ladder value** (Karim, Dec 28 2026: "No, keep Card Ladder"). Nothing from 1 to 3 for a card we can identify: its
   Card Ladder collection value, read fresh every Sunday. Source `cardladder_value`, method `cl_value`, shown as an estimate.
   Not the nearest grade or version. First search Card Ladder with variations (set wording, parallel name, print run,
   grader). An exact sale replaces it. Never used for a max bid or for their side of a trade. Not an open item.
None of these (Card Ladder has no value either, or the card can't be identified): no value, open item.
- A Card Ladder value or PSA estimate is never the number while rules 1 to 3 give one. Take their sale LIST, not their figure. Exception (Karim,
  Dec 22 2026, "Always card ladder"): the dual-graded autos below 10/10 he named, listed in rules/lessons.md, keep their
  Card Ladder collection value (source cardladder_value); no job re-prices or flags them.
- Never derive raw from graded prices, or one grade from another, except rule 3.
- Withdrawn, never use: thin_blend, base-move and parallel ratios, proxies.
- Sources, in order: eBay sold -> Card Ladder sales history -> PSA Auction Prices. Zero results means the query was too
  narrow: broaden it before writing "no sale found".
- Karim's own purchases and sales are never comps and never a value by themselves. A card whose only sale is his own buy
  has no value ("no market"). Only when Karim names a card and says its raw value is his eBay price is his eBay item price written
  as an owner value, with no index step (Dec 23 2026) (source owner_set; docs/decisions.md, Dec 9 2026).
- Approved owner values are ONLY CardComp rows with source owner_set or ratio_to_base: they stand until a newer 90-day
  median for the same exact card and grade arrives. workbook_import rows are ordinary old prices.
- Vault value of a card = newest CardComp for its current grade ("raw" when raw or at PSA); helper
  apps/dashboard/src/lib/vault-comp.ts.
- Rare cards (PSA pop at our grade 3 or fewer, numbered /10 or lower, dual-10 autos) are worth more than plain sales
  suggest: flag them. A dual-10 auto is valued only from dual-10 sales; with none, Karim sets the value.
- Outliers: with 3+ other kept sales, reject a sale under one-third or over three times their median, or under $10 when
  the others are $50+, unless the photo proves the exact card and a genuine sale.
- Every proposed CardComp passes `pnpm -s --filter @soccer-card-radar/shared comp-guard <input.json>` before insert.
- Pricing is the coordinator's job: values are written under these rules with no price approval from Karim (Dec 16 2026).

## Sale check: every sale, before it can enter any value (Karim, Nov 12 2026)
Card Ladder and PSA results mix in parallels, autos, other grades and Karim's own sales; their CL Value and PSA Estimate
are built on that mix. Never take their number. Take their sale LIST and keep a sale only if ALL of these pass:
1. Same card: year, set, insert, card number (Select #4 Terrace is not #103 Mezzanine). Identity = PSA cert label.
   No number in the title (Karim, Dec 9 2026, PC6): counts only when the set checklist shows the player has exactly one
   card in that insert/set (job sets `card.numberImplied: true`; the checker re-checks it against the checklist) AND the
   title shows every set word (UCC/UCL/EPL/PL and auto/signature count; panini, topps, to, the ignored), the player's
   full name (Jr/Junior ignored), the card's year (season: the pair or its second year, never the first year alone; one
   year: that year, no pair) and no other insert/edition word (built-in list plus `card.otherSetWords` from the
   checklist). A different number is still refused ("#7" on FF-7 is the same number without its prefix; "#8", "#FF-8",
   "#BG7" are not).
2. Same parallel. Base card: reject any colour/parallel word (Silver, Prizm, Mojo, Purple, Tie-Dye, Zebra, Gold, Rose
   Gold, Shimmer, White, Red Wave, Multi-Color, Refractor colour, Lava, Wave...) and any serial (/xx, xx/xx). Parallel card:
   keep only that exact parallel and print run (Rose Gold /299 is not Gold /50). Names come from the set checklist.
   Optic/Prizm family (PC6): when the card's parallel name is in the title, "Prizm" is part of it ("Argyle Prizm" =
   Optic Argyle); any other colour word still rejects.
3. Same auto status as the card. Non-auto card: reject auto/autograph/signed/signature/AU/patch/relic. Auto card: keep
   only autos of the same kind (on-card vs patch).
4. Same grader and grade (raw = ungraded; "CGC Authentic"/"AUTH"/"Altered" is never a grade). No lots.
5. Not Karim's own sale or buy: seller or buyer = his eBay account, or same date+price as his ledger.
6. Ambiguous title: check the photo; still unclear -> reject.
7. Age: only sales in the last 90 days make a median. None: the newest older sale (24 months max), index-adjusted
   (value rule 2). None in 24 months: raw x multiplier if the card has no graded sale (rule 3), else "no market".
Write every kept and rejected sale (date, price, title, source, reason) into the job report. A value without its list
of kept sales is not written.

## Verifier gate (Karim, Nov 12 2026): nothing is written until it passes
Before any CardComp insert, a separate verifier agent (price-auditor role, fresh context) re-reads the kept-sales list
for every proposed value and re-applies the sale check above. It rejects a value when: any kept sale fails a check;
n=1 with no low/high and confidence above 2; the grade label is not raw/PSA/BGS/SGC/CGC + number; the source is
workbook_import; the value moved more than 50% from the last comp without the reason shown. Rejected values go back
for redo, then stay "open" in the report (first line Incomplete: N open). Only verified rows are inserted.

## Writing a value (shipped Nov 12 2026: comp-guard, CompSale, OpenItem). Every job, every value, in this order
1. Build the comp-guard input: `card` (from the Card row: item, year, setName, cardNumber, parallel, printRun, isAuto,
   grader, grade, status; plus `player`, `numberImplied: true` and `otherSetWords` (required, non-empty, from the checklist: the release's other inserts and editions plus the names of sibling releases that extend the set name, e.g. Heritage, Mini, Sapphire, Japan Edition, Knockout) only when sale check 1's checklist rule applies), `proposed` (grade, price, low, high, sampleSize, source, method, confidence), `sales` (exact-card
   sales only, each with kept true/false and rejectReason when false), `signals` (grade_multiplier only: the raw comp and multiplier), `index` (index_adjusted only), `anyGradedSale`
   (grade_multiplier only),
   `ledger` (the card's LedgerEntry rows), `ownSellerIds` (Karim's eBay account), `previous` (newest comp for the same
   grade, with source, method and the date of its newest kept sale) and `reason` (required when the value moves more than 50%).
2. Run `pnpm -s --filter @soccer-card-radar/shared comp-guard <input.json>` from a repo checkout. Exit 1 = not written:
   fix and retry, or record it as an open item. Exit 2 = bad input.
3. INSERT a "ProposedComp" row (runId, the proposed fields, `sales` with every kept and rejected sale, guardOk, guardErrors).
   The checker sets status approved or rejected; `select * from apply_proposed_comps('<runId>')` writes the approved ones to
   CardComp and CompSale. Never insert a price into CardComp yourself: the database refuses it (migration 20261230b), and
   "applyError" on a failed row names the fix. A price the guard refused but the checker or Karim accepts carries
   exceptionReason (what was checked and how) and exceptionBy ('checker' or 'karim'). Sales `source` is
   ebay|cardladder|psa_apr; `rejectReason` is a comp-guard code, or unclear when the photo or title can't settle it.
4. Open items: for each item still open at the end, upsert into "OpenItem" (job, cardId, title, reason) with
   `on conflict (job, "cardId", title) where "closedAt" is null do update set "lastSeen" = now(), reason = excluded.reason`;
   for each item from an earlier run that this run resolved, set closedAt = now() and closedHow (one line: what fixed it).

## Naming (cards were mis-identified before)
- Search as Year + Set + Player + Parallel, set as one simple word: "2026 Prizm Haaland White",
  "2018 Topps Chrome Ronaldo Purple", "2025 Select Ronaldo Dragon".
- Card Ladder labels a season by its SECOND year: "2025 Merlin" = 2024-25 Merlin.
- Seller titles are unreliable for the year and often omit the parallel colour: check each sale photo for a stamped
  serial ("09/10") before calling it base. Trust the card, not the title.
- Sellers name the same parallel differently (Merlin #97 Gold /50 is often titled "Gold Atomic"): search by print run
  and grade ("/50 PSA 10") as well as the colour word, and check the serial in the photo, before calling a card unsold.
- An "Auto Patch" / patch auto is a different card from an on-card "Autograph" of the same set (Dynasty DAV-KM1 is
  on-card; Sep 27 2026 $1,184 "Auto Patch Black 4/5" is not a comp for it). A Card Ladder value with no exact sale
  behind it for that exact card and grade is not a comp either.
- (Withdrawn Nov 19 2026: proxy signals. No value by the three value rules = "no market", never its purchase price.) Old note: proxy = the same player's
  same tier in the same grade (e.g. other 2024-26 Topps Gold /50 autos PSA 10 of that player), last 90 days; never
  other players unless the same player has none (Karim, Nov 10 2026: Bellingham gold auto PSA 10s).
- Confirm insert and parallel names on the official checklist. PSA's cert label is the authority for a graded card's name.

## Card Ladder
- Synonyms CL treats as equal: auto = autograph = signed = signature(s); refractor(s); x-fractor; rc = rookie;
  jsy = jersey = relic; rpa = rookie patch autograph; holo = holographic; die-cut; patch(es).
  Insert names and parallel colours are NOT synonyms.
- CL Value for a graded card with no ladder profile: exact card + grade + grader only. Last 6 months (3 if more than 10
  sales), IQR (1.5x) outliers removed on the newest 25, newest surviving sale, scaled by the player index if older than
  2 weeks. A CL value from one old sale is weak: say so.
- Query syntax: `(a,b)` = OR; `-word` excludes; `-(PSA 9)` excludes a phrase; `!` = exact words; `Raw` suffix = tracked raw.
  Always exclude other graders, other grades, lot/bundle, reprint, auto/patch/relic when the card has none, and every
  other parallel name.
- Graded: search by PSA cert first (the # button), then Same Grade / Same Grading Company. Raw: open one exact sale ->
  View All Sales -> Same Grade.
- CL rate-limits ("Too many searches"): one session, about 8 searches then a 2-minute pause; never in parallel.
- Full notes: docs/research/2026-10-30-card-ladder-method.md

