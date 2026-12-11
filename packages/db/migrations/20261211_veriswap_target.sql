-- V5: VeriSwap's own trade target list (Karim, Dec 11 2026: "Make the six fixes").
-- NOT APPLIED. Applied by hand only after Karim's yes. Idempotent: safe to re-run.
--
-- Additive only. Nothing existing reads these: SnipeTarget, Listing and the eBay snipe board are unchanged, and
-- VeriswapListing."targetId" (SnipeTarget link) stays as it is. VeriswapListing itself was created on Nov 12 2026
-- (migration 20261112b_veriswap_listing.sql on branch feat/veriswap-trades; the table exists in Supabase).
--
-- Scope (Karim, Nov 12 2026): 2017-18 Topps Chrome UEFA Champions League, non-base, PSA 9 and 10; CR7, Mbappe,
-- Messi, Salah (Haaland has no card in this set). One row per card and grade. comp* = our 90-day comp for that exact
-- card and grade (card-comps rules); null when there is no sale in the window (the trade check then refuses it).

create table if not exists "VeriswapTarget" (
  "id"             uuid primary key default gen_random_uuid(),
  "key"            text not null unique,                 -- e.g. 'cr7-93-with-ball-refractor-psa10'
  "player"         text not null,
  "year"           text not null default '2017-18',
  "set"            text not null default 'Topps Chrome UEFA Champions League',
  "cardNumber"     text not null,
  "variation"      text,                                 -- 'With Ball', 'Right Leg Forward'
  "parallel"       text not null check (lower("parallel") <> 'base'),
  "printRun"       integer check ("printRun" > 0),
  "grade"          text not null check ("grade" in ('PSA 9', 'PSA 10')),
  "compPrice"      numeric check ("compPrice" > 0),
  "compSampleSize" integer not null default 0 check ("compSampleSize" >= 0),
  "compAsOf"       date,                                 -- date of the newest kept sale (the 90-day window is sale age)
  "compSource"     text,
  "compSales"      jsonb not null default '[]',          -- [{ date, price, source }] kept sales behind compPrice
  "confidence"     text check ("confidence" in ('high', 'medium', 'low')),
  "checked"        boolean not null default false,       -- true once the checker (or Karim) verified the comp
  "active"         boolean not null default true,
  "notes"          text,
  "createdAt"      timestamptz not null default now(),
  "updatedAt"      timestamptz not null default now(),
  constraint "VeriswapTarget_comp_check" check (("compPrice" is null) = ("compSampleSize" = 0)),
  constraint "VeriswapTarget_comp_date_check" check (("compPrice" is null) = ("compAsOf" is null))
);

alter table "VeriswapTarget" enable row level security;
revoke all on "VeriswapTarget" from anon, authenticated;

-- Link each VeriSwap listing to the target it is a copy of (separate from the SnipeTarget link).
alter table "VeriswapListing" add column if not exists "veriswapTargetId" uuid
  references "VeriswapTarget" ("id") on delete set null;
create index if not exists "VeriswapListing_veriswapTargetId_idx" on "VeriswapListing" ("veriswapTargetId");

-- Card.committedTo / committedRef / committedAt already exist in Supabase (added by hand, no migration file). Recorded
-- here so the repo matches; a no-op on the live database. The trade check refuses a card committed to another offer.
alter table public."Card" add column if not exists "committedTo" text;
alter table public."Card" add column if not exists "committedRef" text;
alter table public."Card" add column if not exists "committedAt" timestamptz;

-- Each VeriSwap run writes one JobRun row (job = 'veriswap').
alter table "JobRun" drop constraint if exists "JobRun_job_check";
alter table "JobRun" add constraint "JobRun_job_check"
  check (job = any (array['prices', 'players', 'photos', 'price-audit', 'veriswap']));
