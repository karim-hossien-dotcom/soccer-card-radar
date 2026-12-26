-- J1 (Dec 26 2026): every scheduled job can log a run, and a run can be logged at its start.
--   job:    adds 'watchlist', 'ebay-agent', 'scout', 'social', 'digest' (keeps 'prices', 'players', 'photos', 'price-audit', 'veriswap').
--   status: adds 'running' (keeps 'complete', 'incomplete').
-- NOT applied. Applied by hand, once, only after Karim's yes. Idempotent: safe to re-run. No data changes.
-- Replaces "JobRun_job_check" (20261103_job_run.sql, widened in 20261112f_jobrun_price_audit.sql) and "JobRun_status_check"
-- (the inline status check in 20261103_job_run.sql; Postgres names it <table>_<column>_check).
-- Unchanged: "JobRun_status_open_check" ((status = 'incomplete') = ("openCount" > 0)), so a 'running' row has openCount 0.
-- Before applying, confirm the live names:
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = '"JobRun"'::regclass and contype = 'c';
begin;
alter table "JobRun" drop constraint if exists "JobRun_job_check";
alter table "JobRun" add constraint "JobRun_job_check"
  check (job = any (array['prices','players','photos','price-audit','veriswap','watchlist','ebay-agent','scout','social','digest']));
alter table "JobRun" drop constraint if exists "JobRun_status_check";
alter table "JobRun" add constraint "JobRun_status_check"
  check (status = any (array['running','complete','incomplete']));
-- Post-assert (checker, Dec 26 2026): "drop ... if exists" skips a check that has another name in the live table, which
-- would stay in force. Raise (the whole transaction rolls back) unless the two checks above exist with exactly these
-- values and no other check on job or status remains, apart from "JobRun_status_open_check".
do $$
declare
  extra text;
  job_vals text[];
  status_vals text[];
begin
  select string_agg(c.conname, ', ') into extra
  from pg_constraint c
  where c.conrelid = '"JobRun"'::regclass and c.contype = 'c'
    and c.conname not in ('JobRun_job_check', 'JobRun_status_check', 'JobRun_status_open_check')
    and exists (select 1 from pg_attribute a
                where a.attrelid = c.conrelid and a.attnum = any (c.conkey) and a.attname in ('job', 'status'));
  if extra is not null then
    raise exception 'JobRun: another check on job/status is still in force: %. Rolled back.', extra;
  end if;
  select array_agg(m[1] order by m[1]) into job_vals
  from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') m
  where c.conrelid = '"JobRun"'::regclass and c.contype = 'c' and c.conname = 'JobRun_job_check';
  select array_agg(m[1] order by m[1]) into status_vals
  from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') m
  where c.conrelid = '"JobRun"'::regclass and c.contype = 'c' and c.conname = 'JobRun_status_check';
  if job_vals is distinct from array['digest','ebay-agent','photos','players','price-audit','prices','scout','social','veriswap','watchlist'] then
    raise exception 'JobRun_job_check is not the intended check: %. Rolled back.', job_vals;
  end if;
  if status_vals is distinct from array['complete','incomplete','running'] then
    raise exception 'JobRun_status_check is not the intended check: %. Rolled back.', status_vals;
  end if;
  if (select count(*) from pg_constraint c where c.conrelid = '"JobRun"'::regclass and c.contype = 'c'
        and c.conname = 'JobRun_status_open_check') <> 1 then
    raise exception 'JobRun_status_open_check is missing. Rolled back.';
  end if;
end $$;
commit;

-- Rollback (by hand; fails while rows with a new job or status 'running' exist: finish or delete those rows first):
-- begin;
-- alter table "JobRun" drop constraint if exists "JobRun_job_check";
-- alter table "JobRun" add constraint "JobRun_job_check"
--   check (job = any (array['prices','players','photos','price-audit','veriswap']));
-- alter table "JobRun" drop constraint if exists "JobRun_status_check";
-- alter table "JobRun" add constraint "JobRun_status_check"
--   check (status = any (array['complete','incomplete']));
-- commit;
