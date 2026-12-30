#!/usr/bin/env bash
# The price gate, against a THROWAWAY Postgres (never the Supabase project). Synthetic rows; the newer-sale case is the real
# Dec 27 2026 miss (Ronaldo Light Blue Lazer PSA 9). GATE=off runs the same cases without the gate, to show they bite.
set -u
: "${PGURL:?set PGURL to a throwaway Postgres}"
case "$PGURL" in *supabase*|*zsubyufjenapkgkwpqzv*) echo "refusing: PGURL looks like Supabase"; exit 2;; esac
M="$(dirname "$0")/../migrations"
export PGOPTIONS="-c client_min_messages=error"
psql "$PGURL" -qc 'drop database if exists price_gate_check' -c 'create database price_gate_check' >/dev/null
DB="${PGURL%/*}/price_gate_check"
q() { psql "$DB" -v ON_ERROR_STOP=1 -qAtX "$@"; }
fail=0
ok()  { echo "ok   $1"; }
bad() { echo "FAIL $1"; fail=1; }
q -c "do \$\$ begin create role anon; exception when duplicate_object then null; end \$\$; do \$\$ begin create role authenticated; exception when duplicate_object then null; end \$\$;" >/dev/null
for f in 20261016_collection_schema 20261103b_card_comp_range 20261112b_comp_sale 20261112c_comp_grade_check 20261120_price_queue 20261230_live_schema_catchup; do
  q -f "$M/$f.sql" >/dev/null || bad "$f applies"
done
if [ "${GATE:-on}" = on ]; then for i in 1 2; do q -f "$M/20261230b_price_gate.sql" >/dev/null && ok "gate applies ($i)" || bad "gate applies ($i)"; done
else q -c 'alter table "ProposedComp" add "exceptionReason" text, add "exceptionBy" text; alter table "CardComp" add "proposedId" bigint' >/dev/null; fi

C="'00000000-0000-0000-0000-000000000001'"
q -c "insert into \"Card\" (id, status, item) values ($C, 'graded', 'Synthetic card'); create sequence runs" >/dev/null
# propose <price> <n> <source> <method> <sales json> <guardOk> [exceptionReason] [exceptionBy] -> applied | the refusal
propose() {
  local run; run="$(q -c "select nextval('runs')")"
  q -c "insert into \"ProposedComp\" (\"runId\",\"cardId\",grade,price,\"sampleSize\",source,method,\"asOf\",sales,\"guardOk\",\"exceptionReason\",\"exceptionBy\",status)
        values ('r$run',$C,'PSA 9',$1,$2,'$3','$4',date '2026-12-01' + $run,'$5',$6,${7:-null},${8:-null},'approved')" >/dev/null || { echo "proposal refused"; return; }
  q -c "select applied from apply_proposed_comps('r$run')" >/dev/null
  q -c "select case status when 'applied' then 'applied' else \"applyError\" end from \"ProposedComp\" where \"runId\"='r$run'"
}
sale() { echo "{\"date\":\"$1\",\"price\":$2,\"title\":\"t\",\"source\":\"cardladder\",\"kept\":$([ -z "${3:-}" ] && echo true || echo false),\"rejectReason\":\"${3:-}\"}"; }
want() { case "$3" in $2) ok "$1";; *) bad "$1: got '$3'";; esac; }

A="$(sale 2026-11-10 100)"; B="$(sale 2026-11-20 120)"
want "a passing median is applied" "applied" "$(propose 110 2 cardladder median "[$A,$B]" true)"
want "guard failed, no exception: refused" "*comp-guard did not pass*" "$(propose 110 2 cardladder median "[$A,$B]" false)"
want "guard not run: refused" "*comp-guard did not pass*" "$(propose 110 2 cardladder median "[$A,$B]" null)"
want "guard failed, named exception: applied" "applied" "$(propose 110 2 cardladder median "[$A,$B]" false "'slab photo shows #154 Light Blue Lazer'" "'checker'")"
want "an exception with no real reason is refused" "proposal refused" "$(propose 110 2 cardladder median "[$A,$B]" false "'ok'" "'checker'" 2>/dev/null)"
want "a price that is not the median is refused" "*not the median*" "$(propose 150 2 cardladder median "[$A,$B]" true)"
want "wrong sale count is refused" "*kept sales*" "$(propose 110 3 cardladder median "[$A,$B]" true)"
want "a sale older than 90 days in a median is refused" "*older than 90 days*" "$(propose 100 1 cardladder single "[$(sale 2026-06-01 100)]" true)"
want "a Card Ladder value with an exception is applied" "applied" "$(propose 347 0 cardladder_value cl_value "[]" false "'Karim Dec 28 2026: keep Card Ladder'" "'karim'")"
around="$(q -c "insert into \"CardComp\" (\"cardId\",grade,price,source,method,\"asOf\") values ($C,'PSA 9',500,'ebay','median','2026-12-29')" 2>&1)"
want "a price written around the queue is refused, and told where to go" "*run apply_proposed_comps*" "$around"
q -c "insert into \"ProposedComp\" (\"runId\",\"cardId\",grade,price,\"sampleSize\",source,method,\"asOf\",sales,\"guardOk\",status) values ('unapproved',$C,'PSA 9',100,1,'cardladder','single','2026-11-30','[$A]',true,'proposed')" >/dev/null
want "a price nobody approved is not written" "0|0|proposed" "$(q -c "select a.applied, a.failed from apply_proposed_comps('unapproved') a")|$(q -c "select status from \"ProposedComp\" where \"runId\"='unapproved'")"
q -c "insert into \"CardComp\" (\"cardId\",grade,price,source,method,\"asOf\") values ($C,'PSA 9',500,'owner_set','Karim said so','2026-12-29')" >/dev/null 2>&1 && ok "Karim's own value goes straight in" || bad "Karim's own value goes straight in"

# Ronaldo LBL PSA 9: Aug 2 2026 $343.85 was on file (set aside for its age) when Dec 27 priced it from Nov 14 2025 $316.76.
q -c "delete from \"ProposedComp\" where \"appliedCompId\" is null; update \"ProposedComp\" set \"appliedCompId\"=null; alter table \"CardComp\" disable trigger user; delete from \"CardComp\";
      insert into \"CardComp\" (id,\"cardId\",grade,price,source,method,\"asOf\") values (9001,$C,'PSA 9',347,'cardladder_value','cl_value','2026-12-06');
      insert into \"CompSale\" (\"compId\",date,price,title,source,kept,\"rejectReason\") values (9001,'2026-08-02',343.85,'t','cardladder',false,'sale_age'),(9001,'2026-06-14',396,'t','cardladder',false,'own_sale'),(9001,'2025-11-14',316.76,'t','cardladder',false,'sale_age');
      alter table \"CardComp\" enable trigger user" >/dev/null || bad "setup"
OLD="$(sale 2025-11-14 316.76)"
want "an older sale is refused when a newer one is on file" "*newer sale is on file (2026-08-02, \$343.85)*" "$(propose 262.76 1 estimate index_adjusted "[$OLD]" true)"
want "calling the newer sale 'unclear' does not get past it" "*newer sale is on file*" "$(propose 262.76 1 estimate index_adjusted "[$OLD,$(sale 2026-08-02 343.85 unclear)]" true)"
want "the newest sale is accepted (his own newer buy does not block it)" "applied" "$(propose 365 1 estimate index_adjusted "[$(sale 2026-08-02 343.85)]" true)"
want "a newer sale shown to be another parallel does not block" "applied" "$(propose 262.76 1 estimate index_adjusted "[$OLD,$(sale 2026-08-02 343.85 parallel_word)]" true)"
want "a Card Ladder value is refused while a usable sale is on file" "*newer sale is on file*" "$(propose 347 0 cardladder_value cl_value "[]" true)"

# Mbappe Red Choice /85: Dec 27 2026 took a \$101.75 median and left out the \$62.50 sale already on file (\$71 with it).
q -c "insert into \"CardComp\" (id,\"cardId\",grade,price,source,method,\"asOf\") values (9002,$C,'PSA 9',71,'owner_set','setup','2026-12-07');
      insert into \"CompSale\" (\"compId\",date,price,title,source,kept) values (9002,'2026-11-11',62.50,'t','cardladder',true)" >/dev/null || bad "setup 2"
N4="$(sale 2026-10-20 66.71),$(sale 2026-10-25 71),$(sale 2026-11-15 132.5),$(sale 2026-11-20 140)"
want "a median that leaves out an on-file sale is refused when it moves the price" "*with them the median is \$71.00, not \$101.75*" "$(propose 101.75 4 cardladder median "[$N4]" true)"
want "the same median with that sale listed as a lot is applied" "applied" "$(propose 101.75 4 cardladder median "[$N4,$(sale 2026-11-11 62.50 lot)]" true)"
want "a left-out sale that barely moves the median does not block" "applied" "$(propose 64 1 cardladder single "[$(sale 2026-11-18 64)]" true)"
# What an independent review got past the first version (Dec 30 2026).
fresh() { q -c "alter table \"CardComp\" disable trigger user; update \"ProposedComp\" set \"appliedCompId\"=null; delete from \"CardComp\"; alter table \"CardComp\" enable trigger user" >/dev/null || bad "fresh"; }
fresh
want "an average is refused" "*is not one of median*" "$(propose 110 2 ebay mean "[$A,$B]" true)"
want "'Median' with a capital does not skip the arithmetic" "*is not one of median*" "$(propose 9999 2 ebay Median "[$A,$B]" true)"
want "a sale older than 24 months is refused" "*older than 24 months*" "$(propose 100 1 estimate index_adjusted "[$(sale 2020-12-29 100)]" true)"
want "index_adjusted from two sales is refused" "*exactly one kept sale*" "$(propose 100 2 estimate index_adjusted "[$(sale 2026-08-02 100),$(sale 2026-07-02 90)]" true)"
want "the multiplier is applied to a card with no graded sale" "applied" "$(propose 40 0 estimate grade_multiplier "[]" true)"
fresh
want "a real sale" "applied" "$(propose 100 1 cardladder single "[$(sale 2026-11-25 100)]" true)"
want "the multiplier is refused once a graded sale is on file" "*graded sale is on file*" "$(propose 5000 0 estimate grade_multiplier "[]" true)"
q -c "insert into \"CompSale\" (\"compId\",date,price,title,source,kept,\"rejectReason\") select id,'2026-06-03',77,'t','cardladder',false,'sale_age' from \"CardComp\" limit 1; delete from \"CompSale\" where date > '2026-06-03'" >/dev/null || bad "setup 3"
want "one sale dated a day apart by two sources is not a newer sale" "applied" "$(propose 80 1 estimate index_adjusted "[$(sale 2026-06-02 77)]" true)"
want "an unclear sale is let past with a named exception" "applied" "$(propose 50 1 psa_apr single "[$(sale 2026-11-20 50),$(sale 2026-11-25 100 unclear)]" true "'photo of the Nov 25 sale shows another serial'" "'checker'")"
fresh
P="(\"runId\",\"cardId\",grade,price,\"sampleSize\",source,method,\"asOf\",sales,\"guardOk\",status)"
row() { q -c "insert into \"ProposedComp\" $P values ('$1',$C,'PSA 9',$2,1,'ebay','single','2026-12-01','[$(sale 2026-11-20 "$2")]',true,'$3')" >/dev/null; }
row day1 100 approved; row day2 120 approved; row no 150 rejected
q -c "select apply_proposed_comps('day1'); select apply_proposed_comps('day2')" >/dev/null
want "a correction on the same day replaces the price and its sales" "120.00|1|120.00" "$(q -c "select c.price, count(*), min(s.price) from \"CardComp\" c join \"CompSale\" s on s.\"compId\"=c.id group by c.id, c.price")"
direct() { q -c "$1" 2>&1; }
want "a rejected proposal cannot be written" "*not approved*" "$(direct "insert into \"CardComp\" (\"cardId\",grade,price,\"sampleSize\",source,method,\"asOf\",\"proposedId\") select \"cardId\",grade,price,\"sampleSize\",source,method,\"asOf\",id from \"ProposedComp\" where \"runId\"='no'")"
want "a price cannot be changed afterwards" "*does not match proposal*" "$(direct "update \"CardComp\" set price=999")"
q -c "insert into \"Card\" (id, status, item) values ('00000000-0000-0000-0000-000000000002', 'graded', 'Another card')" >/dev/null
want "a price cannot be moved to another card" "*does not match proposal*" "$(direct "update \"CardComp\" set \"cardId\"='00000000-0000-0000-0000-000000000002'")"
psql "$PGURL" -qc 'drop database price_gate_check' >/dev/null
exit $fail
