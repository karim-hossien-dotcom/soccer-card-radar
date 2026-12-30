#!/usr/bin/env bash
# Runs every *.check.sh against a throwaway Postgres: PGURL when set (CI), else one started here and removed after.
set -euo pipefail
cd "$(dirname "$0")"
if [ -z "${PGURL:-}" ]; then
  BIN="$(ls -d /usr/lib/postgresql/*/bin /opt/homebrew/opt/postgresql*/bin 2>/dev/null | sort -V | tail -1 || true)"
  [ -n "$BIN" ] || { echo "Database checks need Postgres: install it (apt install postgresql / brew install postgresql) or set PGURL to a throwaway database."; exit 1; }
  DIR="$(mktemp -d /var/tmp/pgcheck.XXXXXX)"
  as() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
  [ "$(id -u)" = 0 ] && chown postgres "$DIR"
  trap 'as "$BIN/pg_ctl -D $DIR/data stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
  as "$BIN/initdb -D $DIR/data -U postgres -A trust >/dev/null && $BIN/pg_ctl -D $DIR/data -o '-p 5599 -k $DIR -c listen_addresses=localhost' -l $DIR/log -w start >/dev/null"
  export PGURL="postgres://postgres@localhost:5599/postgres"
fi
status=0
for f in *.check.sh; do
  if out="$(bash "$f" 2>&1)"; then echo "ok   $f"; else echo "FAIL $f"; echo "$out" | grep -v '^ok' || true; status=1; fi
done
exit $status
