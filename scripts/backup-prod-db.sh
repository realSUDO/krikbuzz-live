#!/usr/bin/env bash
# Daily gzipped PostgreSQL backup for Krikbuzz Live production Docker Compose.
# Install on EC2:
#   mkdir -p /opt/krikbuzz/backups
#   chmod +x /opt/krikbuzz/backup-prod-db.sh
# Crontab (runs daily at 03:30 UTC / 09:00 IST):
#   30 3 * * * /opt/krikbuzz/backup-prod-db.sh >> /opt/krikbuzz/backups/backup.log 2>&1

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/krikbuzz}"
BACKUP_DIR="${BACKUP_DIR:-${APP_DIR}/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
COMPOSE_FILE="${COMPOSE_FILE:-${APP_DIR}/docker-compose.prod.yml}"

mkdir -p "$BACKUP_DIR"

# Load POSTGRES_USER and POSTGRES_DB from .env without printing secrets
if [ ! -f "${APP_DIR}/.env" ]; then
  echo "[$(date -u +%FT%TZ)] ERROR: ${APP_DIR}/.env not found" >&2
  exit 1
fi

POSTGRES_USER="$(grep -E '^POSTGRES_USER=' "${APP_DIR}/.env" | cut -d= -f2- | tr -d '"\r')"
POSTGRES_DB="$(grep -E '^POSTGRES_DB=' "${APP_DIR}/.env" | cut -d= -f2- | tr -d '"\r')"

TIMESTAMP="$(date -u +%Y-%m-%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/krikbuzz-${TIMESTAMP}.sql.gz"
TMP_FILE="${OUT_FILE}.tmp"
trap 'rm -f "$TMP_FILE"' EXIT

echo "[$(date -u +%FT%TZ)] Starting backup to ${OUT_FILE}..."
docker compose -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl \
  | gzip -9 > "$TMP_FILE"

# Verify non-empty valid gzip archive before moving into place
gzip -t "$TMP_FILE"
mv "$TMP_FILE" "$OUT_FILE"
FILE_SIZE="$(du -h "$OUT_FILE" | cut -f1)"
echo "[$(date -u +%FT%TZ)] Backup verified (${FILE_SIZE}): ${OUT_FILE}"

# Prune backups older than retention window
find "$BACKUP_DIR" -name 'krikbuzz-*.sql.gz' -type f -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -u +%FT%TZ)] Retention cleanup complete (kept last ${RETENTION_DAYS} days)."
