#!/usr/bin/env bash
# MongoDB backup using mongodump inside the running mongo container (gzip archive).
#   bash scripts/backup.sh                 # backup to ./backups
# Environment (all optional): BACKUP_DIR (default ./backups), RETENTION_DAYS (default 14), MONGO_DB (default teamflow),
#   COMPOSE_FILE (default docker-compose.prod.yml), ENV_FILE (default .env.production).
# Schedule it with cron, e.g.:   0 2 * * *  cd /opt/teamflow && bash backup.sh >> backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"
[ -f docker-compose.prod.yml ] || cd ..

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env.production}"
MONGO_DB="${MONGO_DB:-teamflow}"
COMPOSE="docker compose --env-file $ENV_FILE -f $COMPOSE_FILE"

mkdir -p "$BACKUP_DIR"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE="$BACKUP_DIR/${MONGO_DB}-${STAMP}.archive.gz"

# Credentials come from the container's own environment, so they never appear in this script or in `ps`.
$COMPOSE exec -T mongo sh -c 'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db "'"$MONGO_DB"'" --archive --gzip' > "$FILE"

# Reject empty or truncated dumps
SIZE=$(wc -c < "$FILE")
if [ "$SIZE" -lt 200 ]; then rm -f "$FILE"; echo "ERROR: backup is suspiciously small ($SIZE bytes)" >&2; exit 1; fi
echo "Backup written: $FILE ($SIZE bytes)"

# Retention policy: delete archives older than RETENTION_DAYS
find "$BACKUP_DIR" -name "${MONGO_DB}-*.archive.gz" -type f -mtime +"$RETENTION_DAYS" -print -delete
