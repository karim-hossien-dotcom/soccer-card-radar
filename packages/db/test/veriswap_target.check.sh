#!/usr/bin/env bash
# V5 check: run the VeriswapTarget migration and seed against a THROWAWAY Postgres (never the Supabase project).
# Needs Card, JobRun (20261103, 20261112f) and VeriswapListing (20261112b, branch feat/veriswap-trades) in place first.
# Usage: PGURL=postgres://postgres@localhost:5433/postgres bash packages/db/test/veriswap_target.check.sh
set -u
: "${PGURL:?set PGURL to a throwaway Postgres}"
case "$PGURL" in *supabase*|*zsubyufjenapkgkwpqzv*) echo "refusing: PGURL looks like Supabase"; exit 2;; esac
DIR="$(dirname "$0")/.."
MIG="$DIR/migrations/20261211_veriswap_target.sql"; SEED="$DIR/seed/20261211_veriswap_targets.sql"
export PGOPTIONS="-c client_min_messages=warning"
q() { psql "$PGURL" -v ON_ERROR_STOP=1 -qAtX "$@"; }
fail=0; ok() { echo "ok   $1"; }; bad() { echo "FAIL $1"; fail=1; }
refused() { q -c "$2" >/dev/null 2>&1 && bad "$1" || ok "$1"; }

q -f "$MIG" -f "$SEED" >/dev/null && ok "migration + seed apply" || bad "migration + seed apply"
q -f "$MIG" -f "$SEED" >/dev/null && ok "migration + seed re-run (idempotent)" || bad "re-run"
[ "$(q -c 'select count(*) from "VeriswapTarget"')" = 19 ] && ok "19 targets" || bad "19 targets"
[ "$(q -c 'select count(*) from "VeriswapTarget" where "checked"')" = 0 ] && ok "seeded comps are unchecked" || bad "unchecked"
refused "base parallel refused" "insert into \"VeriswapTarget\"(key,player,\"cardNumber\",parallel,grade) values ('t1','p','1','Base','PSA 10')"
refused "PSA 8 refused" "insert into \"VeriswapTarget\"(key,player,\"cardNumber\",parallel,grade) values ('t2','p','1','Refractor','PSA 8')"
refused "price without sales refused" "insert into \"VeriswapTarget\"(key,player,\"cardNumber\",parallel,grade,\"compPrice\") values ('t3','p','1','Refractor','PSA 9',100)"
refused "price without a sale date refused" "insert into \"VeriswapTarget\"(key,player,\"cardNumber\",parallel,grade,\"compPrice\",\"compSampleSize\") values ('t4','p','1','Refractor','PSA 9',100,1)"
[ "$(q -c "select count(*) from information_schema.columns where table_name='Card' and column_name like 'committed%'")" = 3 ] && ok "Card committed columns present" || bad "committed columns"
refused "unknown JobRun job refused" "insert into \"JobRun\"(job,\"ranAt\",status,summary) values ('nope',now(),'complete','x')"
q -c "insert into \"JobRun\"(job,\"ranAt\",status,summary) values ('veriswap',now(),'complete','fixture') " >/dev/null && ok "veriswap JobRun accepted" || bad "veriswap JobRun"
q -c "insert into \"JobRun\"(job,\"ranAt\",status,summary) values ('price-audit',now(),'complete','fixture') " >/dev/null && ok "existing jobs still accepted" || bad "existing jobs"
[ "$(q -c "select relrowsecurity from pg_class where relname='VeriswapTarget'")" = t ] && ok "RLS on" || bad "RLS on"
[ "$(q -c "select has_table_privilege('anon','\"VeriswapTarget\"','select') or has_table_privilege('authenticated','\"VeriswapTarget\"','select')")" = f ] && ok "anon/authenticated denied" || bad "grants"
q -c 'delete from "JobRun" where summary = '"'fixture'" >/dev/null
exit $fail
