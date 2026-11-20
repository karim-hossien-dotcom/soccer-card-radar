-- R3 (Karim, Nov 19-20 2026): "no market" marker, and the new comp-guard sale reject codes.
-- NOT APPLIED. Apply by hand only with Karim's yes. Idempotent: safe to re-run. No rows are changed.
--
-- 1. CardComp source no_market: the newest valid value is withdrawn and there is no 90-day sale and no CL value. Its price
--    is null (this source only) and method holds the reason. The Vault shows "No market" and no value; older comps stay
--    as history. Jobs write it instead of leaving old rows to stand.
alter table "CardComp" alter column "price" drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'CardComp_price_no_market_check') then
    alter table "CardComp" add constraint "CardComp_price_no_market_check"
      check (("price" is not null and "source" <> 'no_market') or ("price" is null and "source" = 'no_market'));
  end if;
end $$;

-- 2. The pricing queue carries no_market proposals the same way (apply_proposed_comps copies price as is).
alter table "ProposedComp" alter column "price" drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ProposedComp_price_no_market_check') then
    alter table "ProposedComp" add constraint "ProposedComp_price_no_market_check"
      check (("price" is not null and "source" <> 'no_market') or ("price" is null and "source" = 'no_market'));
  end if;
end $$;

-- 3. CompSale stores comp-guard's sale codes as is: add outlier and auto_grade_mismatch.
alter table "CompSale" drop constraint if exists "CompSale_reason_check";
alter table "CompSale" add constraint "CompSale_reason_check"
  check ("rejectReason" in ('card', 'parallel_word', 'auto_mismatch', 'grade_mismatch', 'lot', 'own_sale', 'unclear', 'sale_age',
                            'outlier', 'auto_grade_mismatch'));
