#!/usr/bin/env bash
# W1 check: run the WatchTarget migration against a THROWAWAY Postgres (never the Supabase project) and verify
# constraints, the per-run unique key and grants. Synthetic rows only.
# Usage: PGURL=postgres://postgres@localhost:5433/postgres bash packages/db/test/watch_target.check.sh
set -u
: "${PGURL:?set PGURL to a throwaway Postgres}"
case "$PGURL" in *supabase*|*zsubyufjenapkgkwpqzv*) echo "refusing: PGURL looks like Supabase"; exit 2;; esac
MIG="$(dirname "$0")/../migrations/20261222_watch_target.sql"
export PGOPTIONS="-c client_min_messages=warning"
q() { psql "$PGURL" -v ON_ERROR_STOP=1 -qAtX "$@"; }
fail=0
ok()  { echo "ok   $1"; }
bad() { echo "FAIL $1"; fail=1; }
# Supabase roles, so the revoke has something to act on
q -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end \$\$;
      grant usage on schema public to anon, authenticated;
      alter default privileges in schema public grant all on tables to anon, authenticated;" >/dev/null
q -c 'drop table if exists "WatchTarget"' >/dev/null
q -f "$MIG" >/dev/null && ok "migration applies" || bad "migration applies"
q -f "$MIG" >/dev/null && ok "migration re-runs (idempotent)" || bad "migration re-runs"
RUN="'2026-12-22T15:00:00Z'"
# ins <item> <extra columns> <extra values>
ins() { q -c "insert into \"WatchTarget\" (\"runAt\", \"ebayItemId\", card, url${2:+, $2}) values ($RUN, '$1', 'Sample card', 'https://www.ebay.com/itm/$1'${3:+, $3})" >/dev/null 2>&1; }
ins 1 && ok "minimal row (only the not-null columns)" || bad "minimal row"
[ "$(q -c "select shown and tier is null and \"createdAt\" is not null and id is not null from \"WatchTarget\" where \"ebayItemId\"='1'")" = t ] && ok "defaults: shown true, id and createdAt filled" || bad "defaults"
ins 1 && bad "same item twice in one run rejected" || ok "same item twice in one run rejected"
q -c "insert into \"WatchTarget\" (\"runAt\", \"ebayItemId\", card, url) values ('2026-12-25T15:00:00Z', '1', 'Sample card', 'https://www.ebay.com/itm/1')" >/dev/null 2>&1 && ok "same item in the next run accepted" || bad "same item in the next run"
ins 2 'tier, kind, "maxRule", "photoVerdict", "gemRate", rank, shown' "'high', 'auction', 'psa9_floor', 'pass', 0.665, 1, false" && ok "full enumerated row" || bad "full enumerated row"
ins 3 'tier' "'mid'" && ins 4 'tier' "'low'" && ins 5 'kind' "'buy_it_now'" && ins 6 '"maxRule"' "'raw_80'" && ins 7 '"photoVerdict"' "'ask_seller'" && ins 8 '"photoVerdict"' "'fail'" && ok "every listed tier, kind, rule and verdict accepted" || bad "listed values"
ins 10 'tier' "'S'" && bad "tier 'S' rejected" || ok "tier 'S' rejected"
ins 11 'kind' "'best_offer'" && bad "kind 'best_offer' rejected" || ok "kind 'best_offer' rejected"
ins 12 '"maxRule"' "'gut'" && bad "maxRule 'gut' rejected" || ok "maxRule 'gut' rejected"
ins 13 '"photoVerdict"' "'great'" && bad "photoVerdict 'great' rejected" || ok "photoVerdict 'great' rejected"
ins 14 '"gemRate"' "67" && bad "gemRate 67 (a percent, not a fraction) rejected" || ok "gemRate 67 (a percent, not a fraction) rejected"
ins 15 '"gemRate"' "1" && ok "gemRate 1 accepted" || bad "gemRate 1 accepted"
q -c "insert into \"WatchTarget\" (\"ebayItemId\", card, url) values ('20', 'c', 'u')" >/dev/null 2>&1 && bad "missing runAt rejected" || ok "missing runAt rejected"
q -c "insert into \"WatchTarget\" (\"runAt\", \"ebayItemId\", card) values ($RUN, '21', 'c')" >/dev/null 2>&1 && bad "missing url rejected" || ok "missing url rejected"
[ "$(q -c "select \"runAt\" = '2026-12-25T15:00:00Z' from \"WatchTarget\" order by \"runAt\" desc limit 1")" = t ] && ok "newest run first by runAt desc" || bad "newest run"
[ "$(q -c "select count(*) from pg_indexes where tablename='WatchTarget' and indexname='WatchTarget_runAt_idx'")" = 1 ] && ok "runAt index present" || bad "runAt index"
[ "$(q -c "select relrowsecurity from pg_class where relname='WatchTarget'")" = t ] && ok "row level security on" || bad "RLS on"
[ "$(q -c "select count(*) from pg_policies where tablename='WatchTarget'")" = 0 ] && ok "no policies (service role only)" || bad "no policies"
for r in anon authenticated; do
  q -c "set role $r; select count(*) from \"WatchTarget\"" >/dev/null 2>&1 && bad "$r select denied" || ok "$r select denied"
  q -c "set role $r; insert into \"WatchTarget\" (\"runAt\", \"ebayItemId\", card, url) values (now(), '99', 'c', 'u')" >/dev/null 2>&1 && bad "$r insert denied" || ok "$r insert denied"
done
q -c 'drop table "WatchTarget"' >/dev/null
[ $fail = 0 ] && echo "all ok" || { echo "FAILED"; exit 1; }
