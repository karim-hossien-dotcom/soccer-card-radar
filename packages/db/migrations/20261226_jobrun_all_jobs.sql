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
