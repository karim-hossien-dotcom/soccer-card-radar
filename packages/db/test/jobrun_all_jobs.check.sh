#!/usr/bin/env bash
# J1 (Dec 26 2026) check: run the JobRun migrations against a THROWAWAY Postgres (never the Supabase project).
# Usage: PGURL=postgres://postgres@localhost:5433/postgres bash packages/db/test/jobrun_all_jobs.check.sh
set -u
: "${PGURL:?set PGURL to a throwaway Postgres}"
case "$PGURL" in *supabase*|*zsubyufjenapkgkwpqzv*) echo "refusing: PGURL looks like Supabase"; exit 2;; esac
DIR="$(dirname "$0")/../migrations"
export PGOPTIONS="-c client_min_messages=warning"
q() { psql "$PGURL" -v ON_ERROR_STOP=1 -qAtX "$@"; }
fail=0
ok()  { echo "ok   $1"; }
bad() { echo "FAIL $1"; fail=1; }
q -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end \$\$;" >/dev/null
q -c 'drop table if exists "JobRun"' >/dev/null
q -f "$DIR/20261103_job_run.sql" >/dev/null && q -f "$DIR/20261112f_jobrun_price_audit.sql" >/dev/null && ok "base migrations apply" || bad "base migrations apply"
ins() { q -c "insert into \"JobRun\" (job, \"ranAt\", status, \"openCount\", summary) values ('$1', now(), '$2', $3, 's')" >/dev/null 2>&1; }
ins watchlist complete 0 && bad "before: watchlist rejected" || ok "before: watchlist rejected"
ins prices running 0 && bad "before: running rejected" || ok "before: running rejected"
ins prices complete 0 && ok "before: prices row" || bad "before: prices row"
before="$(q -c 'select count(*) from "JobRun"')"
MIG="$DIR/20261226_jobrun_all_jobs.sql"
q -f "$MIG" >/dev/null && ok "migration applies" || bad "migration applies"
q -f "$MIG" >/dev/null && ok "migration re-runs (idempotent)" || bad "migration re-runs"
[ "$(q -c 'select count(*) from "JobRun"')" = "$before" ] && ok "no data change" || bad "no data change"
for j in prices players photos price-audit veriswap watchlist ebay-agent scout social digest; do
  ins "$j" running 0 && ok "$j running" || bad "$j running"
  ins "$j" complete 0 && ok "$j complete" || bad "$j complete"
  ins "$j" incomplete 1 && ok "$j incomplete" || bad "$j incomplete"
done
ins foo complete 0 && bad "job 'foo' rejected" || ok "job 'foo' rejected"
ins scout done 0 && bad "status 'done' rejected" || ok "status 'done' rejected"
ins scout running 1 && bad "running with openCount 1 rejected" || ok "running with openCount 1 rejected"
ins scout incomplete 0 && bad "incomplete with openCount 0 rejected" || ok "incomplete with openCount 0 rejected"
[ "$(q -c "select count(*) from pg_constraint where conrelid='\"JobRun\"'::regclass and contype='c' and conname in ('JobRun_job_check','JobRun_status_check','JobRun_status_open_check')")" = 3 ] && ok "three named checks" || bad "three named checks"
# Post-assert: a hand-made check under another name must make the migration fail and roll back, changing nothing.
q -c 'delete from "JobRun"' >/dev/null
q -c 'alter table "JobRun" drop constraint "JobRun_job_check"' >/dev/null
q -c "alter table \"JobRun\" add constraint \"jobrun_job_manual\" check (job = any (array['prices','players','photos','price-audit','veriswap']))" >/dev/null
q -f "$MIG" >/dev/null 2>&1 && bad "differently named job check: migration refused" || ok "differently named job check: migration refused"
[ -z "$(q -c "select 1 from pg_constraint where conrelid='\"JobRun\"'::regclass and conname='JobRun_job_check'")" ] && ok "refused run rolled back" || bad "refused run rolled back"
ins watchlist complete 0 && bad "after refusal: watchlist still rejected" || ok "after refusal: watchlist still rejected"
q -c 'alter table "JobRun" drop constraint "jobrun_job_manual"' >/dev/null
q -f "$MIG" >/dev/null && ok "applies once the stray check is dropped" || bad "applies once the stray check is dropped"
q -c 'drop table "JobRun"' >/dev/null
exit $fail
