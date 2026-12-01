#!/bin/sh
# Backup → restore drill (Phase 6B, ADR-045). Proves that a backup taken exactly like backup.sh
# (pg_dump -Fc | age) restores with restore.sh into a fresh database with identical contents.
#
#   restore-drill.sh            — uses a throwaway age key pair; nothing leaves the machine
#
# Required env: PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE (the source database).
# Creates and drops a scratch database "<PGDATABASE>_drill" on the same server.
# Exit code is non-zero when any table's row count differs or the restore fails.
set -eu

src_db="$PGDATABASE"
drill_db="${src_db}_drill"
work=$(mktemp -d)
trap 'rm -rf "$work"; dropdb --if-exists "$drill_db" >/dev/null 2>&1 || true' EXIT

started=$(date +%s)
age-keygen -o "$work/key.txt" 2>/dev/null
recipient=$(age-keygen -y "$work/key.txt")

echo "[drill] backup of $src_db"
pg_dump -Fc --no-owner --no-privileges | age -r "$recipient" > "$work/drill.dump.age"
size=$(wc -c < "$work/drill.dump.age")

echo "[drill] restore into $drill_db"
dropdb --if-exists "$drill_db"
createdb -T template0 "$drill_db"
PGDATABASE="$drill_db" AGE_IDENTITY_FILE="$work/key.txt" sh "$(dirname "$0")/restore.sh" "$work/drill.dump.age"

counts() {
  psql -d "$1" -At -F ' ' -c "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1" |
    while read -r t; do
      echo "$t $(psql -d "$1" -At -c "select count(*) from public.\"$t\"")"
    done
}
counts "$src_db" > "$work/src.txt"
counts "$drill_db" > "$work/dst.txt"

if ! diff -u "$work/src.txt" "$work/dst.txt"; then
  echo "[drill] FAILED: row counts differ" >&2
  exit 1
fi
tables=$(wc -l < "$work/src.txt")
rows=$(awk '{s+=$2} END {print s}' "$work/src.txt")
migrations=$(psql -d "$drill_db" -At -c 'select count(*) from public."_prisma_migrations" where finished_at is not null')
echo "[drill] OK: $tables tables, $rows rows, $migrations migrations, encrypted dump $size bytes, $(( $(date +%s) - started )) s"
