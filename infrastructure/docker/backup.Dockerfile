# Nightly encrypted PostgreSQL backups to off-site S3-compatible storage.
FROM postgres:17-alpine
RUN apk add --no-cache rclone age tini
COPY infrastructure/scripts/backup.sh infrastructure/scripts/restore.sh infrastructure/scripts/restore-drill.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/restore-drill.sh
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["/usr/local/bin/backup.sh", "loop"]
HEALTHCHECK --interval=1h --timeout=10s --start-period=10m \
  CMD test -f /tmp/backup-ok && [ $(( $(date +%s) - $(cat /tmp/backup-ok) )) -lt 93600 ]
