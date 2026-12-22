# R3 Instagram posting schedule in the card page's "On the board" block (Karim, Dec 22 2026: "add the posts table")

Status: in progress, built on branch feat/R3-posts-board (off main 5f0b018), local only. Approval to build, schema
change included, Karim, Dec 22 2026 ("Do them all", which named the posts table); migration applied Dec 22. Not checked by the checker, not shipped. The migration is written, NOT
applied. No push, merge, deploy or database write in this ticket: the coordinator applies the migration and ships
after Karim's "ship".

Id: R3 (note: `R3-rare-outliers.md` from November carries the same id; this file is `R3-posts-board.md`, UAT in
`uat/R3/`). Size: S. Risk: low (one new private table the app only reads; one extra tolerant read on the Vault and
Grading room loads; a few lines in one block of the card detail).

## Why
The card page says where a card is committed (eBay, Veriswap, sold) but not that a post about it is queued. The
posting queue lives in the Command Center, which the app cannot read. A daily job mirrors it into one table; the card
page shows the upcoming posts for that card. It approves, edits and posts nothing.

## Scope
- Table `"PostQueue"` (new, private): `packages/db/migrations/20261222_post_queue.sql`; type in
  `packages/db/src/database.types.ts`; check script `packages/db/test/post_queue.check.sh` (throwaway Postgres only).
- `apps/dashboard/src/lib/post-queue.ts` + `post-queue.test.ts` (new): which rows belong to a card, filter, order,
  limit, display text, tolerant read. Pure.
- `apps/dashboard/src/app/collection/load.ts` (reads the table, `CollectionCard.posts`), `collection-view.tsx` (the
  lines), `collection.module.css` (chip on the ink block).
- UAT: `test/uat/make-r2-fixture.js` (`POSTS=1` adds synthetic posts), `test/uat/r3.uat.js`, screenshots in
  `docs/backlog/uat/R3/`.
- Not touched: the share card (its loader and whitelist), `boardLines`, nav, API routes, env, dependencies, cron.
- Outside this ticket: the mirror job itself (the social job on Karim's computer runs the SQL below).

## Acceptance criteria (test in brackets)
1. A card's rows are those with `"cardId"` = the card or `cert` = the card's own cert (exact; a card without a cert
   never matches by cert), status approved, scheduled or pending, and `"whenAt"` null or not more than one day past.
   Ordered by `"whenAt"`, rows without one last, at most 4 [post-queue.test, r3.uat].
2. One line per row in "On the board": `"whenText"` as written, " · ", the kind (the part after the first "·" when
   there is one), then a chip: Approved, Scheduled, or Waiting for your OK (pending, gold). No caption, title, card
   text, media or link; the page does not even read `title` or `card` [post-queue.test, r3.uat].
3. No time is made up: a row without `"whenText"` shows its kind only; `"whenAt"` is never formatted for display
   [post-queue.test].
4. A kind starting "Idea" and `use = 'idea'` are never shown [post-queue.test, r3.uat].
5. The block shows with only eBay/Veriswap lines, with only post lines, or both; absent with neither [r3.uat].
6. Table missing (before the migration) or any read error: no post lines, no error on the page; the error is logged
   on the server [post-queue.test].
7. The share card has no post line [post-queue.test, r3.uat].
8. No sideways scroll at 390; chips whole; text contrast at least 4.5:1 on the ink block [r3.uat].
9. `pnpm --filter @soccer-card-radar/dashboard test` and `pnpm build` pass.

## Migration (apply by hand after Karim's yes; idempotent)
`packages/db/migrations/20261222_post_queue.sql`: `"PostQueue"` with `id` text primary key (the queue row id), `kind`,
`"whenText"`, `"whenAt"` timestamptz null, `title`, `card`, `cert`, `"cardId"` uuid null references `"Card"(id)` on
delete set null, `status` (pending, approved, scheduled, posted, declined, stale, missed), `use`, `"syncedAt"`;
indexes on `"cardId"` and `cert`; row level security on, no policy, anon and authenticated revoked (the dashboard
reads with the service role, like `"WatchTarget"`).

## Mirror SQL (for the daily social job; one statement)
One row per queue row in the `values` list. `"whenAt"` is null unless `"whenText"` gives one unambiguous time (date,
clock time and zone); never a guessed time. `cert` is null unless the card text names a PSA cert. The statement links
`"cardId"` itself by exact cert (`"Card".cert` is unique), so a second statement is not needed on a normal day.

```sql
insert into "PostQueue" as p (id, kind, "whenText", "whenAt", title, card, cert, "cardId", status, use, "syncedAt")
select v.id, v.kind, v."whenText", v."whenAt"::timestamptz, v.title, v.card, v.cert,
       (select c.id from "Card" c where c.cert = v.cert), v.status, v.use, now()
from (values
  ('<queue id>', '<kind>', '<when as queued>', '<ISO time with offset, or null>', '<title>', '<card text>', '<cert or null>', '<status>', '<use or null>')
  -- , (...) one line per queue row; a null "whenAt" in the first line is written null::text
) as v (id, kind, "whenText", "whenAt", title, card, cert, status, use)
on conflict (id) do update set
  kind = excluded.kind, "whenText" = excluded."whenText", "whenAt" = excluded."whenAt", title = excluded.title,
  card = excluded.card, cert = excluded.cert,
  "cardId" = case when excluded.cert is null then p."cardId" else excluded."cardId" end, status = excluded.status, use = excluded.use,
  "syncedAt" = excluded."syncedAt";
```

Link by cert on its own (repair, e.g. after a slab is added to the Vault later in the day; safe to re-run):

```sql
update "PostQueue" p set "cardId" = c.id from "Card" c
where p.cert is not null and c.cert = p.cert and p."cardId" is distinct from c.id;
```

Both were run against a throwaway Postgres by `post_queue.check.sh` (24 checks pass, Dec 22 2026): insert, re-run on
the same id, link by exact cert only, link re-run changes nothing, deleting a Card nulls the link.

## Post-deploy check
1. Before the migration: /api/health is ok and /collection opens with no error and no post lines (tolerant read).
2. After the migration and the first mirror run: `select status, count(*) from "PostQueue" group by 1;` matches the
   queue; `select count(*) from "PostQueue" where cert is not null and "cardId" is null;` lists certs with no Vault row.
3. Open a card that has an approved or pending post (`/collection?card=<id>`): the line reads as queued, with the
   right chip; a card with no queued post is unchanged; the share card has no post line.
4. An anon-key read of `"PostQueue"` returns nothing.

## Decisions made while building (tell me if any is wrong)
- A sold card that still has a queued post shows the post line under "Sold".
- The kind is cut at the first "·" ("Instagram · Reel · Remix" reads "Reel · Remix").
- A `"whenAt"` that is not a readable time is treated as no time (the row stays, listed last).
- The read is part of the shared collection load, so the Grading room makes the same one extra read and ignores it.
- The queue row id reaches the browser as the list key of a shown line; nothing else of a row does.

## Open questions
- Rows that leave the queue: an upsert never removes them. An undated approved or pending row that was deleted in
  the Command Center would stay on the card until the mirror marks it. Proposed third statement for the job, run after
  the upsert: `update "PostQueue" set status = 'stale' where "syncedAt" < now() - interval '2 hours' and status in
  ('pending','approved','scheduled');`. Not built into the app (not in the brief).
- Posts with no cert (raw cards) can only be linked if the job writes `"cardId"` itself; the SQL above sets it from
  cert alone, and on the next run clears a hand-set link on a row without a cert.
- "Waiting for your OK" is gold on the ink block; Approved and Scheduled are paper.

## How to run the UAT
Steps at the top of `apps/dashboard/test/uat/r3.uat.js`. The fixture's post times are relative to the day it is made,
so it is written to a scratch path, not committed; the committed R2 fixture has no posts and `r2.uat.js` is unchanged.
On this machine the repo's playwright cannot find its browser, so both scripts ran with the global one from outside
the repo (`PLAYWRIGHT=<global playwright dir>`); nothing was installed. Result Dec 22 2026: R3 all checks pass at
1280 and 390; R2 script re-run on its own fixture, all pass. Synthetic data only; no ledger rows, so no cost on any
screenshot. Screenshots (`docs/backlog/uat/R3/`): `card-detail-posts-{1280,390}.png` (eBay line + four posts),
`card-detail-posts-only-{1280,390}.png` (a post and nothing else on the board).
