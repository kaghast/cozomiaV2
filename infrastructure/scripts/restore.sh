#!/bin/sh
# Restore a Cozomia backup into the database the PG* variables point at.
#   AGE_IDENTITY_FILE=/path/to/key.txt ./restore.sh backup:cozomia-backups/prod/daily/cozomia-XXXX.dump.age
# The target database is overwritten (--clean). Run against staging first.
set -eu
src="${1:?usage: restore.sh <rclone path or local .dump.age file>}"
: "${AGE_IDENTITY_FILE:?set AGE_IDENTITY_FILE to the age private key file}"
tmp=$(mktemp)
case "$src" in
  *:*) rclone copyto "$src" "$tmp" ;;
  *) cp "$src" "$tmp" ;;
esac
age -d -i "$AGE_IDENTITY_FILE" "$tmp" | pg_restore --clean --if-exists --no-owner --no-privileges -d "$PGDATABASE"
rm -f "$tmp"
echo "[restore] completed into $PGDATABASE"
