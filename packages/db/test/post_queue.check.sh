#!/usr/bin/env bash
# R3 check: run the PostQueue migration and the ticket's mirror SQL against a THROWAWAY Postgres (never the Supabase
# project) and verify constraints, indexes, grants, the upsert and the cert link. Synthetic rows only.
# Usage: PGURL=postgres://postgres@localhost:5433/postgres bash packages/db/test/post_queue.check.sh
set -u
: "${PGURL:?set PGURL to a throwaway Postgres}"
case "$PGURL" in *supabase*|*zsubyufjenapkgkwpqzv*) echo "refusing: PGURL looks like Supabase"; exit 2;; esac
MIG="$(dirname "$0")/../migrations/20261222_post_queue.sql"
export PGOPTIONS="-c client_min_messages=warning"
q() { psql "$PGURL" -v ON_ERROR_STOP=1 -qAtX "$@"; }
fail=0
ok()  { echo "ok   $1"; }
bad() { echo "FAIL $1"; fail=1; }
q -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end \$\$;
      grant usage on schema public to anon, authenticated;
      alter default privileges in schema public grant all on tables to anon, authenticated;" >/dev/null
# A stand-in for the live "Card" table: only the two columns the mirror touches.
q -c 'drop table if exists "PostQueue"; drop table if exists "Card";
      create table "Card" ("id" uuid primary key default gen_random_uuid(), "cert" text unique);' >/dev/null
A=00000000-0000-4000-8000-000000005101; B=00000000-0000-4000-8000-000000005102
q -c "insert into \"Card\" (id, cert) values ('$A', '00005101'), ('$B', '00005102'), (gen_random_uuid(), null)" >/dev/null
q -f "$MIG" >/dev/null && ok "migration applies" || bad "migration applies"
q -f "$MIG" >/dev/null && ok "migration re-runs (idempotent)" || bad "migration re-runs"
ins() { q -c "insert into \"PostQueue\" (id, kind, title, status${2:+, $2}) values ('$1', 'Instagram · Story', 'SYNTHETIC', ${3:-'pending'}${4:+, $4})" >/dev/null 2>&1; }
ins m1 && ok "minimal row (only the not-null columns)" || bad "minimal row"
[ "$(q -c "select \"syncedAt\" is not null and \"whenAt\" is null and \"cardId\" is null from \"PostQueue\" where id='m1'")" = t ] && ok "defaults: syncedAt filled, whenAt and cardId null" || bad "defaults"
ins m1 && bad "same id twice rejected" || ok "same id twice rejected"
for s in pending approved scheduled posted declined stale missed; do ins "s-$s" "" "'$s'" || bad "status $s accepted"; done; ok "every listed status accepted"
ins x1 "" "'draft'" && bad "status 'draft' rejected" || ok "status 'draft' rejected"
q -c "insert into \"PostQueue\" (id, title, status) values ('x2', 't', 'pending')" >/dev/null 2>&1 && bad "missing kind rejected" || ok "missing kind rejected"
q -c "insert into \"PostQueue\" (id, kind, status) values ('x3', 'k', 'pending')" >/dev/null 2>&1 && bad "missing title rejected" || ok "missing title rejected"
ins x4 '"cardId"' "'pending'" "'00000000-0000-4000-8000-00000000ffff'" && bad "cardId of no Card rejected" || ok "cardId of no Card rejected"
[ "$(q -c "select count(*) from pg_indexes where tablename='PostQueue' and indexname in ('PostQueue_cardId_idx', 'PostQueue_cert_idx')")" = 2 ] && ok "cardId and cert indexes present" || bad "indexes"
[ "$(q -c "select relrowsecurity from pg_class where relname='PostQueue'")" = t ] && ok "row level security on" || bad "rls"
[ "$(q -c "select count(*) from pg_policies where tablename='PostQueue'")" = 0 ] && ok "no policy (service role only)" || bad "policies"
[ "$(q -c "select count(*) from information_schema.role_table_grants where table_name='PostQueue' and grantee in ('anon','authenticated')")" = 0 ] && ok "anon and authenticated have no grant" || bad "grants"

# ---- the ticket's mirror SQL (keep in step with docs/backlog/R3-posts-board.md)
UPSERT() { q -c "insert into \"PostQueue\" as p (id, kind, \"whenText\", \"whenAt\", title, card, cert, \"cardId\", status, use, \"syncedAt\")
select v.id, v.kind, v.\"whenText\", v.\"whenAt\"::timestamptz, v.title, v.card, v.cert,
       (select c.id from \"Card\" c where c.cert = v.cert), v.status, v.use, now()
from (values $1) as v (id, kind, \"whenText\", \"whenAt\", title, card, cert, status, use)
on conflict (id) do update set
  kind = excluded.kind, \"whenText\" = excluded.\"whenText\", \"whenAt\" = excluded.\"whenAt\", title = excluded.title,
  card = excluded.card, cert = excluded.cert, \"cardId\" = excluded.\"cardId\", status = excluded.status, use = excluded.use,
  \"syncedAt\" = excluded.\"syncedAt\";" >/dev/null; }
LINK='update "PostQueue" p set "cardId" = c.id from "Card" c where p.cert is not null and c.cert = p.cert and p."cardId" is distinct from c.id;'
UPSERT "('q1', 'Instagram · Story', 'Wed Dec 23, 8:00 PM ET', '2026-12-23T20:00:00-05:00', 'SYNTHETIC one', 'SYNTHETIC card PSA 10 cert 00005101', '00005101', 'approved', 'post'),
        ('q2', 'Instagram · Reel', 'sometime next week', null, 'SYNTHETIC two', 'SYNTHETIC raw card', null, 'pending', null)" && ok "upsert inserts two rows" || bad "upsert inserts"
[ "$(q -c "select \"cardId\" from \"PostQueue\" where id='q1'")" = "$A" ] && ok "upsert links q1 to its Card by cert" || bad "upsert link"
[ "$(q -c "select \"cardId\" is null and \"whenAt\" is null from \"PostQueue\" where id='q2'")" = t ] && ok "no cert and no parsed time stay null" || bad "nulls"
UPSERT "('q1', 'Instagram · Story', 'Thu Dec 24, 9:00 AM ET', '2026-12-24T09:00:00-05:00', 'SYNTHETIC one', 'SYNTHETIC card PSA 10 cert 00005102', '00005102', 'scheduled', 'post')" && ok "upsert re-runs on the same id" || bad "upsert re-run"
[ "$(q -c "select status || '|' || \"whenText\" || '|' || \"cardId\" from \"PostQueue\" where id='q1'")" = "scheduled|Thu Dec 24, 9:00 AM ET|$B" ] && ok "second upsert updates status, time and link" || bad "upsert update"
[ "$(q -c "select count(*) from \"PostQueue\" where id in ('q1','q2')")" = 2 ] && ok "no duplicate rows" || bad "duplicates"
q -c "insert into \"PostQueue\" (id, kind, title, cert, status) values ('l1', 'Instagram · Story', 'SYNTHETIC', '00005101', 'approved'), ('l2', 'Instagram · Story', 'SYNTHETIC', '0000510', 'approved'), ('l3', 'Instagram · Story', 'SYNTHETIC', null, 'approved')" >/dev/null
q -c "$LINK" >/dev/null && ok "link statement runs" || bad "link statement"
[ "$(q -c "select string_agg(coalesce(\"cardId\"::text, '-'), ',' order by id) from \"PostQueue\" where id in ('l1','l2','l3')")" = "$A,-,-" ] && ok "link: exact cert only (a prefix and a null cert stay unlinked)" || bad "link exact"
[ "$(q -c "with u as ($( echo "$LINK" | sed 's/;$//' ) returning 1) select count(*) from u")" = 0 ] && ok "link statement re-run changes nothing" || bad "link idempotent"
q -c "delete from \"Card\" where id = '$A'" >/dev/null
[ "$(q -c "select \"cardId\" is null from \"PostQueue\" where id='l1'")" = t ] && ok "deleting the Card sets cardId null (row kept)" || bad "on delete set null"
q -c 'drop table "PostQueue"; drop table "Card";' >/dev/null
[ $fail = 0 ] && echo "PostQueue check: PASS" || { echo "PostQueue check: FAIL"; exit 1; }
