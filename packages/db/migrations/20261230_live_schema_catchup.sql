-- Changes already live in Supabase that no migration file recorded (found Dec 30 2026 by comparing the two). Idempotent;
-- running it on the live database changes nothing. A database built from this folder now matches it.
alter table "CardComp" alter column price drop not null;
alter table "ProposedComp" alter column price drop not null;
alter table "CardComp" drop constraint if exists "CardComp_price_no_market_check";
alter table "CardComp" add constraint "CardComp_price_no_market_check"
  check ((price is not null and source <> 'no_market') or (price is null and source = 'no_market'));
alter table "ProposedComp" drop constraint if exists "ProposedComp_price_no_market_check";
alter table "ProposedComp" add constraint "ProposedComp_price_no_market_check"
  check ((price is not null and source <> 'no_market') or (price is null and source = 'no_market'));
alter table "CompSale" drop constraint if exists "CompSale_reason_check";
alter table "CompSale" add constraint "CompSale_reason_check" check ("rejectReason" in
  ('card', 'parallel_word', 'auto_mismatch', 'grade_mismatch', 'lot', 'own_sale', 'unclear', 'sale_age', 'outlier', 'auto_grade_mismatch'));
