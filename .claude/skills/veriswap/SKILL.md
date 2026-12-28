---
name: veriswap
description: Veriswap workstream - use the research and Vault values to find trade-ups and good deals on Veriswap, build bundles, and draft offers for Karim's yes. Use for any Veriswap check, offer, counteroffer or trade plan.
---
# Veriswap (workstream 3 of 4)

Karim's logged-in Veriswap (Chrome). A few page views per run, no crawling. Asks are owner-set, not values:
every offer is built on our comps (card-comps rules).

## Goal: the trade-up ladder (Karim, Dec 28 2026; card-mcp rules/veriswap-ladder-2026-12-28.md has the full rules and wins)
Cards under $100 go first, until every card is worth $500 or more.
- Step 1: 3 to 5 cards worth $25-100 for one graded card worth $100+. Step 2: 2 to 4 cards under $500 for one worth $500+.
- What we receive is only Mbappe, Cristiano Ronaldo, Jude Bellingham or Messi.
- Under $25: sold as lots, not traded. Card.protected = true: never in a trade.

## Never over value (gates.py trade checks it)
- Their card: the lower of its 90-day median and the median of its last three sales. No sale in 90 days = no trade.
- Ours: the higher of Vault value (own grade) and any price Karim named himself.
- Our asks + cash <= their value, AND our values + cash + fee <= their value. A second reader re-checks both sides.
- Exception: their card is worth $2,000+ and Karim approved that trade with the overpay shown in dollars.

## Offer rules
- Accept in the Command Center means the coordinator sends it the same day, after re-checking value, visibility and fee.
  Nothing is sent, accepted, countered or repriced without his yes for that offer. One exception (Karim, Dec 28 2026): the job
  sends free interest notes itself, within the limits in the card-mcp doc rules/veriswap-ladder-2026-12-28.md.
- At most three live proposals. A passed listing returns only if its ask drops 10%. Fees are fine; added cash is not.
- Graded only on the incoming side; vault the incoming slab.
- Prefer counterparties with completed trades and no failed follow-throughs; flag owners with no history.
- Ship within 2 business days of acceptance (penalty $200 or 80%).
- Visibility (Karim, Dec 25 2026) is read from his Veriswap collection page the same day, never guessed: a hidden card
  shows a crossed-out eye (isHidden). A card the offer builder's search does not find is not hidden: search by the exact
  title text on that page. One Command Center row per listing; update it, never add -v2 rows.

## Daily run (report only)
Incoming offers with a verdict; replies to our interests; cheapest asks on each target vs our comp; Trading Floor
"Wants to Trade Down" leads; a numbered ready-to-send list with every card's own-grade comp shown.
