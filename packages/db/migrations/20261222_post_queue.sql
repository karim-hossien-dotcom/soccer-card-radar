-- R3: daily mirror of the Instagram posting queue, for the card page's "On the board" block (/collection).
-- The queue itself lives outside the app (the Command Center). The social job replaces this mirror once a day with
-- one upsert (docs/backlog/R3-posts-board.md, "Mirror SQL"); the app only reads. Nothing here posts anything.
-- Applied by hand only after Karim's yes. Idempotent: safe to re-run.
--
-- "whenText" is the time exactly as queued and is what the page shows. "whenAt" is filled only when that text gives
-- one unambiguous time; otherwise it stays null (never a guessed time). The page uses "whenAt" only to drop past
-- posts and to order the lines.
create table if not exists "PostQueue" (
  "id"        text primary key,                  -- the queue row id
  "kind"      text not null,                     -- e.g. "Instagram · Story"; a kind starting "Idea" is never shown
  "whenText"  text,                              -- free text as queued, e.g. "Wed Dec 23, 8:00 PM ET"
  "whenAt"    timestamptz,                       -- parsed time when known, else null
  "title"     text not null,
  "card"      text,                              -- card text as queued
  "cert"      text,                              -- PSA cert parsed from the card text when present
  "cardId"    uuid references "Card" ("id") on delete set null,
  "status"    text not null check ("status" in ('pending', 'approved', 'scheduled', 'posted', 'declined', 'stale', 'missed')),
  "use"       text,                              -- 'idea' rows are never shown
  "syncedAt"  timestamptz not null default now() -- when the mirror job last wrote the row
);
create index if not exists "PostQueue_cardId_idx" on "PostQueue" ("cardId");
create index if not exists "PostQueue_cert_idx" on "PostQueue" ("cert");

alter table "PostQueue" enable row level security;
revoke all on "PostQueue" from anon, authenticated;
