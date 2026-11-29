#!/bin/sh
# Cozomia PostgreSQL backup.
#   backup.sh once   — take one backup now
#   backup.sh loop   — take a backup every day at BACKUP_HOUR (Europe/Istanbul), forever
#
# Required env:
#   PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
#   BACKUP_AGE_RECIPIENT   age public key (age1...) — the private key is kept OFF the server
#   RCLONE_CONFIG_BACKUP_TYPE=s3 + RCLONE_CONFIG_BACKUP_PROVIDER / _ACCESS_KEY_ID /
#   _SECRET_ACCESS_KEY / _ENDPOINT / _REGION   (rclone remote named "backup")
#   BACKUP_BUCKET          bucket/path, e.g. cozomia-backups/prod
# Optional: BACKUP_RETENTION_DAYS (default 30), BACKUP_HOUR (default 3)
set -eu

if [ -z "${BACKUP_AGE_RECIPIENT:-}" ] || [ -z "${BACKUP_BUCKET:-}" ]; then
  # Not configured yet: keep the container up (the stack must still deploy) but say so loudly.
  # The healthcheck fails because /tmp/backup-ok is never written.
  if [ "${1:-once}" = "loop" ]; then
    while true; do
      echo "[backup] WARNING: backups are NOT configured (BACKUP_AGE_RECIPIENT / BACKUP_BUCKET / BACKUP_S3_*). No backups are being taken." >&2
      sleep 3600
    done
  fi
  echo "[backup] BACKUP_AGE_RECIPIENT and BACKUP_BUCKET are required" >&2
  exit 1
fi
RETENTION="${BACKUP_RETENTION_DAYS:-30}"

backup_once() {
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  file="/tmp/cozomia-${stamp}.dump.age"
  echo "[backup] starting ${stamp}"
  pg_dump -Fc --no-owner --no-privileges | age -r "$BACKUP_AGE_RECIPIENT" > "$file"
  rclone copyto "$file" "backup:${BACKUP_BUCKET}/daily/cozomia-${stamp}.dump.age"
  # Keep the first backup of each month for 12 months.
  if [ "$(date -u +%d)" = "01" ]; then
    rclone copyto "$file" "backup:${BACKUP_BUCKET}/monthly/cozomia-${stamp}.dump.age"
    rclone delete --min-age 365d "backup:${BACKUP_BUCKET}/monthly"
  fi
  rclone delete --min-age "${RETENTION}d" "backup:${BACKUP_BUCKET}/daily"
  rm -f "$file"
  # Uploaded media (local storage driver). Not encrypted: everything under public/ is public anyway;
  # private/ files must move to an encrypted target before Phase 4 (LMS) stores private material.
  if [ -n "${MEDIA_DIR:-}" ] && [ -d "$MEDIA_DIR" ]; then
    rclone sync "$MEDIA_DIR" "backup:${BACKUP_BUCKET}/media" --exclude "private/**"
  fi
  date +%s > /tmp/backup-ok
  echo "[backup] done ${stamp}"
}

case "${1:-once}" in
  once) backup_once ;;
  loop)
    hour="${BACKUP_HOUR:-3}"
    while true; do
      now_h=$(TZ=Europe/Istanbul date +%H | sed 's/^0//')
      if [ "${now_h:-0}" -eq "$hour" ] && [ ! -f "/tmp/done-$(date +%F)" ]; then
        if backup_once; then touch "/tmp/done-$(date +%F)"; else echo "[backup] FAILED" >&2; fi
      fi
      sleep 600
    done ;;
  *) echo "usage: backup.sh once|loop" >&2; exit 2 ;;
esac
