#!/usr/bin/env bash
# add_ebay_purchase against a THROWAWAY Postgres (never the Supabase project). Synthetic rows only.
set -u
: "${PGURL:?set PGURL to a throwaway Postgres}"
case "$PGURL" in *supabase*|*zsubyufjenapkgkwpqzv*) echo "refusing: PGURL looks like Supabase"; exit 2;; esac
M="$(dirname "$0")/../migrations"
export PGOPTIONS="-c client_min_messages=error"
psql "$PGURL" -qc 'drop database if exists add_purchase_check' -c 'create database add_purchase_check' >/dev/null
DB="${PGURL%/*}/add_purchase_check"
q() { psql "$DB" -v ON_ERROR_STOP=1 -qAtX "$@"; }
fail=0
same() { [ "$2" = "$3" ] && echo "ok   $1" || { echo "FAIL $1: expected '$2', got '$3'"; fail=1; }; }
q -c "do \$\$ begin create role anon; exception when duplicate_object then null; end \$\$; do \$\$ begin create role authenticated; exception when duplicate_object then null; end \$\$;" >/dev/null
q -f "$M/20261016_collection_schema.sql" >/dev/null
for i in 1 2; do q -f "$M/20261230c_add_purchase.sql" >/dev/null || { echo "FAIL applies ($i)"; fail=1; }; done
buy() { echo "select add_ebay_purchase('{\"status\":\"raw\",\"item\":\"Synthetic\",\"qty\":1}', $1, '2026-12-20', '$2') is not null"; }
n() { q -c 'select (select count(*) from "Card") || $$ cards, $$ || (select count(*) from "LedgerEntry") || $$ costs$$'; }
same "a purchase is saved with its cost" t "$(q -c "$(buy 55.5 900-1)")"
same "the same order line again adds nothing" f "$(q -c "$(buy 55.5 900-1)")"
same "one card, one cost" "1 cards, 1 costs" "$(n)"
for i in 1 2 3 4 5 6; do q -c "$(buy 20 901-1)" >/dev/null 2>&1 & done; wait
same "six runs at once save it once" "2 cards, 2 costs" "$(n)"
q -c "$(buy null 902-1)" >/dev/null 2>&1
same "when the cost cannot be saved the card is not left behind" "2 cards, 2 costs" "$(n)"
same "site visitors cannot call it" f "$(q -c "select has_function_privilege('anon', 'add_ebay_purchase(jsonb,numeric,date,text)', 'execute')")"
psql "$PGURL" -qc 'drop database add_purchase_check' >/dev/null
exit $fail
