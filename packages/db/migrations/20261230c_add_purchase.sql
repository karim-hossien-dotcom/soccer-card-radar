-- An eBay purchase and its card are saved together or not at all, and one eBay order line only once (Dec 30 2026).
-- Before this, two runs at once saved the card twice, and a failed cost write could leave a card that looks free.
-- Applied to Supabase Dec 30 2026 (Karim's yes in the card chat); the app's purchase import needs it. Idempotent.
create unique index if not exists "LedgerEntry_ebay_line_key" on "LedgerEntry" (ref)
  where source = 'ebay' and kind = 'purchase' and ref ~ '^\d+-\d+$';

-- Returns the new card's id, or null when that order line is already in the ledger.
create or replace function add_ebay_purchase(p_card jsonb, p_amount numeric, p_on date, p_ref text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into "Card" (status, item, player, year, "printRun", grader, grade, qty, "dateAdded", notes)
  select status, item, player, year, "printRun", grader, grade, qty, "dateAdded", notes from jsonb_populate_record(null::"Card", p_card)
  returning id into v_id;
  insert into "LedgerEntry" ("cardId", kind, amount, "occurredOn", source, ref) values (v_id, 'purchase', p_amount, p_on, 'ebay', p_ref);
  return v_id;
exception when unique_violation then
  if exists (select 1 from "LedgerEntry" where source = 'ebay' and kind = 'purchase' and ref = p_ref) then return null; end if;
  raise;
end $$;
revoke all on function add_ebay_purchase(jsonb, numeric, date, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function add_ebay_purchase(jsonb, numeric, date, text) to service_role;
  end if;
end $$;
