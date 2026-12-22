-- W1: watchlist targets for the Snipe tab (/snipe). One row per eBay watchlist item per run of the every-3-days
-- watchlist job on Karim's computer. The job writes; the page only reads the newest "runAt". Nothing here bids.
-- Applied by hand only after Karim's yes. Idempotent: safe to re-run.
--
-- Money columns are what the job sourced or what a rule produced (card-comps skill): the page formats them and never
-- works one out. "raw"/"psa9"/"psa10" = value at that grade, "rawN"/"psa9N"/"psa10N" = how many sales are behind it.
-- "gemRate" is a fraction (0.67 = 67% of the PSA pop is a 10), not a percent.
create table if not exists "WatchTarget" (
  "id"           uuid primary key default gen_random_uuid(),
  "runAt"        timestamptz not null,           -- same value on every row of one run
  "tier"         text check ("tier" in ('high', 'mid', 'low')),
  "rank"         integer,                        -- order inside the run's top picks
  "shown"        boolean not null default true,  -- true = one of the top picks, false = other candidate checked
  "ebayItemId"   text not null,
  "card"         text not null,                  -- Year Set #Number Player Parallel
  "player"       text,
  "url"          text not null,                  -- https://www.ebay.com/itm/... (the page links nothing else)
  "currentBid"   numeric(12, 2),
  "shipping"     numeric(12, 2),
  "endsAt"       timestamptz,
  "kind"         text check ("kind" in ('auction', 'buy_it_now')),
  "raw"          numeric(12, 2),
  "rawN"         integer,
  "psa9"         numeric(12, 2),
  "psa9N"        integer,
  "psa10"        numeric(12, 2),
  "psa10N"       integer,
  "valuesNote"   text,                           -- e.g. "90-day eBay sold medians" or "PSA 9/10 are multiplier estimates"
  "popTotal"     integer,
  "pop10"        integer,
  "gemRate"      numeric(5, 4) check ("gemRate" between 0 and 1),
  "gradingFee"   numeric(12, 2),
  "maxAllIn"     numeric(12, 2),
  "maxBid"       numeric(12, 2),
  "maxRule"      text check ("maxRule" in ('psa9_floor', 'raw_80')),
  "why"          text,
  "photoNotes"   text,
  "photoVerdict" text check ("photoVerdict" in ('pass', 'ask_seller', 'fail')),
  "createdAt"    timestamptz default now(),
  unique ("runAt", "ebayItemId")
);
create index if not exists "WatchTarget_runAt_idx" on "WatchTarget" ("runAt" desc);

alter table "WatchTarget" enable row level security;
revoke all on "WatchTarget" from anon, authenticated;
