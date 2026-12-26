---
name: ebay
description: eBay workstream - draft Karim's listings and posts, and find and save snipes for the Vault's target list. Use for listing drafts, lot pricing, sell decisions, or finding eBay auctions that match snipe targets.
---
# eBay (workstream 2 of 4)

Reads the Vault (values, costs, protected flag) and the watchlist targets (WatchTarget). Never owns a second list.
"Check eBay" means eBay itself. No bulk scraping (IP bans): stop when eBay starts returning error pages.

## Selling: drafts and posts
1. Pick cards: raw cards not on a grading list, not Card.protected, not Messi or Ronaldo (Karim: skip those on eBay).
2. Singles vs lots: a card whose expected net is $15 or more is a single; the rest go into lots by player, team or set.
3. Price:
   - Single: 90-day median of the exact card (card-comps rules); one sale = say n=1.
   - Lot: sold lots of the same kind in 90 days, $ per card. Ask = card count x a $/card between the lot median and
     p75 (above p75 is cut to p75, below the median is raised to it). No lot comps = "Estimate" in the draft notes.
4. Fees: eBay 13.25% + $0.40 per order; buyer pays shipping. Show expected net and a realistic net (offer at ~85%).
5. Title: Year + Set + Player + Parallel (+ serial, grade). Photos show only the card(s).
6. Drafts only. Nothing goes live, is repriced or relisted without Karim's yes for that listing.
Output: card-mcp ebay/listings-<date>.md (draft | cards | ask | expected net | realistic net | basis).

## Buying: raw cards to grade (Dec 26 2026; the snipe board and SnipeTarget list were retired Dec 16 2026)
1. Candidates come from the watchlist job (Sun, Tue, Fri): Karim's eBay watchlist plus the cards and players he picked
   in the Command Center. Raw, gradable cards only; no slabs, lots or Buy It Now.
2. Photos go through tools/grade-screen, not an eyeball check. A pass needs a clear front and back plus an angled-light
   shot or corner close-ups; too few photos = ask the seller (the job drafts the message; Karim sends or approves it).
3. Max all-in price = PSA 9 median x 0.87 - grading fee; with no PSA 9 sales, 80% of the raw median. Above max = watch.
4. Rows go to "WatchTarget" (the Snipe tab shows them). Never place a bid: every bid is Karim's.
Output: card-mcp research/<date>-watchlist-targets.md.
