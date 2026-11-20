-- R3 (Karim, Nov 19 2026): the autograph grade of a dual-graded auto slab (PSA 10 / auto 10) is part of the card's identity.
-- NOT APPLIED. Apply by hand only with Karim's yes. Idempotent: safe to re-run.
-- The app reads Card with select("*"), so it works before and after this is applied (autoGrade reads as absent = null).
alter table "Card" add column if not exists "autoGrade" numeric(3,1) null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'Card_autoGrade_check') then
    alter table "Card" add constraint "Card_autoGrade_check"
      check ("autoGrade" is null or ("autoGrade" >= 1 and "autoGrade" <= 10));
  end if;
end $$;

comment on column "Card"."autoGrade" is 'Autograph grade on a dual-graded auto slab (PSA 10 / auto 10 -> 10). Null = no auto grade. comp-guard keeps only sales that show the same auto grade.';

-- Backfill only from notes that say "auto <n>" on cards with isAuto = true and no autoGrade yet. Prints each row it sets.
do $$
declare r record; g numeric;
begin
  for r in
    select id, item, notes from "Card"
    where "isAuto" = true and "autoGrade" is null and notes ~* 'auto (\d{1,2})(?![\d./])'
  loop
    g := ((regexp_match(r.notes, 'auto (\d{1,2})(?![\d./])', 'i'))[1])::numeric;
    if g between 1 and 10 then
      update "Card" set "autoGrade" = g where id = r.id;
      raise notice 'autoGrade % set on Card % (%)', g, r.id, r.item;
    end if;
  end loop;
end $$;
