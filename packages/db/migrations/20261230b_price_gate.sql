-- Price gate (Karim, Dec 30 2026). Since Nov 22, 559 of 1,252 applied prices had failed comp-guard and nothing said which
-- were approved exceptions. From here a price reaches "CardComp" only through "ProposedComp", and only when comp-guard
-- passed or the exception is named. A named exception also covers sales left out (unclear photo, one sale logged twice). The database also re-does the arithmetic and refuses a price that leaves out sales
-- already on file for the card. Karim's own values (owner_set, ratio_to_base) and "no market" markers may still be written directly.
-- Applied to Supabase Dec 30 2026 (Karim's yes in the card chat). Idempotent. Existing rows are not touched.
alter table "ProposedComp" add column if not exists "exceptionReason" text;
alter table "ProposedComp" add column if not exists "exceptionBy" text;
alter table "CardComp" add column if not exists "proposedId" bigint references "ProposedComp"(id);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ProposedComp_exception_check') then
    alter table "ProposedComp" add constraint "ProposedComp_exception_check" check (
      ("exceptionReason" is null and "exceptionBy" is null)
      or (length(btrim("exceptionReason")) >= 20 and "exceptionBy" in ('karim', 'checker')));
  end if;
end $$;

create or replace function price_gate() returns trigger language plpgsql as $$
declare p "ProposedComp"; kept jsonb; missed jsonb; n int; mid numeric; oldest date; newest date; since date;
begin
  if new.source in ('owner_set', 'ratio_to_base', 'no_market') then return new; end if;
  if new."proposedId" is null then
    raise exception 'Price refused: write it to "ProposedComp" with its sales and comp-guard result, then run apply_proposed_comps. Direct "CardComp" writes are only for owner_set, ratio_to_base and no_market.';
  end if;
  select * into p from "ProposedComp" where id = new."proposedId";
  if (p."cardId", p.grade, p.price, p.source, p.method, p."asOf") is distinct from (new."cardId", new.grade, new.price, new.source, new.method, new."asOf") then
    raise exception 'Price refused: it does not match proposal %.', new."proposedId";
  end if;
  if p.status not in ('approved', 'applied') then
    raise exception 'Price refused: proposal % is %, not approved. The checker approves it first.', p.id, p.status;
  end if;
  if p."guardOk" is not true and p."exceptionReason" is null then
    raise exception 'Price refused: comp-guard did not pass (guardOk = %). Fix what it lists in guardErrors, or set exceptionReason (what was checked and how) and exceptionBy (karim or checker).', coalesce(p."guardOk"::text, 'not run');
  end if;
  select coalesce(jsonb_agg(s), '[]'), count(*), percentile_cont(0.5) within group (order by (s->>'price')::numeric), min((s->>'date')::date), max((s->>'date')::date)
    into kept, n, mid, oldest, newest from jsonb_array_elements(p.sales) s where (s->>'kept')::boolean;
  if p.method in ('median', 'single') then
    if n = 0 or n <> p."sampleSize" then
      raise exception 'Price refused: sampleSize % but % kept sales.', p."sampleSize", n;
    elsif abs(p.price - mid) > 0.011 then
      raise exception 'Price refused: % is not the median of its kept sales (%).', p.price, round(mid, 2);
    elsif oldest < p."asOf" - 90 then
      raise exception 'Price refused: a kept sale from % is older than 90 days. Use index_adjusted.', oldest;
    end if;
    since := p."asOf" - 91;
  elsif p.method = 'index_adjusted' then
    if n <> 1 then raise exception 'Price refused: index_adjusted needs exactly one kept sale, not %.', n; end if;
    if oldest < p."asOf" - 730 then raise exception 'Price refused: the sale from % is older than 24 months.', oldest; end if;
    since := newest;
  elsif p.method = 'grade_multiplier' or (p.source = 'cardladder_value' and p.method = 'cl_value') then
    since := p."asOf" - 731;
  else
    raise exception 'Price refused: method "%" with source "%" is not one of median, single, index_adjusted, grade_multiplier, or cl_value from cardladder_value.', p.method, p.source;
  end if;
  if p."exceptionReason" is not null then return new; end if;

  -- Sales already on file for this card and grade that the proposal neither keeps nor rejects for a reason. The latest
  -- verdict on file counts: kept, or set aside only for its age, is a real sale. Sources date one sale up to 2 days apart.
  select coalesce(jsonb_agg(jsonb_build_object('date', f.date, 'price', f.price) order by f.date desc), '[]') into missed from (
    select distinct on (s.date, s.price) s.date, s.price, s.kept, s."rejectReason"
    from "CompSale" s join "CardComp" c on c.id = s."compId"
    where c."cardId" = p."cardId" and (c.grade = p.grade or (p.method = 'grade_multiplier' and c.grade <> 'raw')) and s.date > since and s.date <= p."asOf"
    order by s.date, s.price, c.id desc, s.kept desc) f
  where (f.kept or f."rejectReason" = 'sale_age')
    and not exists (select 1 from jsonb_array_elements(p.sales) x
      where abs((x->>'date')::date - f.date) <= 2 and (x->>'price')::numeric = f.price
        and ((x->>'kept')::boolean or x->>'rejectReason' in ('card', 'parallel_word', 'auto_mismatch', 'grade_mismatch', 'auto_grade_mismatch', 'lot', 'own_sale', 'outlier')));
  if missed = '[]' then return new; end if;
  if p.method in ('median', 'single') then
    select percentile_cont(0.5) within group (order by (s->>'price')::numeric) into mid from jsonb_array_elements(kept || missed) s;
    if abs(mid / p.price - 1) < 0.1 then return new; end if;
    raise exception 'Price refused: % sales from the last 90 days are on file but not in this proposal (newest %, $%); with them the median is $%, not $%. Add them to sales, kept or with the reason they do not count; if only a photo or title is unclear, or a sale is logged twice, say so in exceptionReason.',
      jsonb_array_length(missed), missed->0->>'date', missed->0->>'price', round(mid, 2), p.price;
  end if;
  if p.method = 'grade_multiplier' then
    raise exception 'Price refused: a graded sale is on file (%, $%), so the raw multiplier does not apply. Use that grade''s own sales.', missed->0->>'date', missed->0->>'price';
  end if;
  raise exception 'Price refused: a newer sale is on file (%, $%). Use the newest sale, or list that one in sales with the reason it does not count. If only its photo or title is unclear, or it is the same sale logged twice, say so in exceptionReason.', missed->0->>'date', missed->0->>'price';
end $$;

drop trigger if exists price_gate on "CardComp";
create trigger price_gate before insert or update of "cardId", price, source, method, grade, "asOf", "proposedId" on "CardComp"
  for each row execute function price_gate();

create or replace function apply_proposed_comps(p_run text)
returns table(applied int, failed int) language plpgsql as $$
declare r record; v_id int; n_ok int := 0; n_bad int := 0;
begin
  for r in select * from "ProposedComp" where "runId"=p_run and status='approved' order by id for update loop
    begin
      insert into "CardComp" ("cardId",grade,price,low,high,"sampleSize",method,source,"asOf",confidence,"proposedId")
      values (r."cardId",r.grade,r.price,r.low,r.high,r."sampleSize",r.method,r.source,r."asOf",r.confidence,r.id)
      -- A correction on the same day replaces that day's price; the first proposal keeps the history.
      on conflict ("cardId",grade,source,"asOf") do update set price=excluded.price, low=excluded.low, high=excluded.high,
        "sampleSize"=excluded."sampleSize", method=excluded.method, confidence=excluded.confidence, "proposedId"=excluded."proposedId"
      returning id into v_id;
      delete from "CompSale" where "compId"=v_id;
      insert into "CompSale" ("compId",date,price,title,source,url,kept,"rejectReason")
      select v_id, (s->>'date')::date, (s->>'price')::numeric, s->>'title', s->>'source', s->>'url',
             coalesce((s->>'kept')::boolean,false), nullif(s->>'rejectReason','')
      from jsonb_array_elements(r.sales) s
      on conflict do nothing;
      update "ProposedComp" set status='applied', "appliedCompId"=v_id where id=r.id;
      update "PriceTask" set status='applied', "updatedAt"=now() where id=r."taskId";
      n_ok := n_ok + 1;
    exception when others then
      update "ProposedComp" set status='failed', "applyError"=sqlerrm where id=r.id;
      n_bad := n_bad + 1;
    end;
  end loop;
  return query select n_ok, n_bad;
end $$;
