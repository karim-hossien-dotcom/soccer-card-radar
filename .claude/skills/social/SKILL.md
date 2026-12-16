---
name: social
description: Social workstream - Instagram @futball_kollection posts (Card of the Week, countdowns, keep-or-sell, make-an-offer, guess the pop, ending-soon auction stories) built from the Vault and the weekly players report, approved in the Command Center. Use for any Instagram post, story, reel, caption or posting calendar.
---
# Social (workstream 4 of 4, added Dec 16 2026)

Calendar, design and caption rules: card-mcp project doc research/2026-12-07-social-branch.md (it wins).
Picks come from the weekly players report ("Post this week" table) and the sell desk; values follow card-comps.

## Rules (Karim)
- Every post goes into the Cards Command Center queue first (artifact XFtBXucN6SsNdsLF7TLc3r, data/social/queue,
  status "pending"). Nothing is posted or scheduled before Karim approves it there. A change after approval sends
  the row back to pending.
- Music on every story and feed post (Dec 10). Instagram only adds licensed music from its own app (the API ignores
  audio, proven Dec 11), so Karim posts from the app: send him the file and a Google Calendar reminder at the post time.
- No price on Card of the Week posts (Dec 16); no clock time on auction posts; "Make an offer" uses a different card
  than the Card of the Week; never a Card.protected or committed card in a for-sale post.
- Never invent a day, price, stat or fact; match facts need a dated source (ESPN, FotMob, club site).
- No league match footage or other people's videos.

## Tools
- Kit: tools/social (story.py, countdown_anim.py, reel4.py, post.py, kits.py; voice-over via Chatterbox, MIT).
  Until it is in the repo, the daily prep unpacks card-mcp/social/kit-2026-12-17.tar.gz from Karim's Mac.
- Photos: the card's eBay listing photo (s-l1600), else the PSA cert scan of Karim's cert.

## Schedule
Daily 09:47 ET Instagram prep (send_later in the one card chat): builds what today's weekday calls for, queues it,
sends approved files with reminders, then reschedules itself.
