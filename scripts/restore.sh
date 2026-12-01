#!/usr/bin/env bash
# Restore a backup made by backup.sh.
#   bash scripts/restore.sh <archive.gz> [target_db]
# By default the archive is restored into a SEPARATE database named "<db>_restore_check" so you can verify it safely
# (restore verification procedure: docs/runbook.md). To overwrite live data pass the live database name AND set
# CONFIRM_OVERWRITE=yes.
set -euo pipefail
cd "$(dirname "$0")"
[ -f docker-compose.prod.yml ] || cd ..

ARCHIVE="${1:?usage: restore.sh <archive.gz> [target_db]}"
SOURCE_DB="${MONGO_DB:-teamflow}"
TARGET_DB="${2:-${SOURCE_DB}_restore_check}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env.production}"
COMPOSE="docker compose --env-file $ENV_FILE -f $COMPOSE_FILE"

[ -s "$ARCHIVE" ] || { echo "Archive not found or empty: $ARCHIVE" >&2; exit 1; }

DROP=""
if [ "$TARGET_DB" = "$SOURCE_DB" ]; then
  [ "${CONFIRM_OVERWRITE:-}" = "yes" ] || { echo "Refusing to overwrite the live database '$SOURCE_DB'. Re-run with CONFIRM_OVERWRITE=yes if you really mean it." >&2; exit 1; }
  DROP="--drop"
fi

echo "Restoring $ARCHIVE into database '$TARGET_DB'..."
$COMPOSE exec -T mongo sh -c 'mongorestore --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip '"$DROP"' --nsFrom="'"$SOURCE_DB"'.*" --nsTo="'"$TARGET_DB"'.*"' < "$ARCHIVE"

echo "Verifying restored collections..."
$COMPOSE exec -T mongo sh -c 'mongosh --quiet --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin "'"$TARGET_DB"'" --eval "
  const names = db.getCollectionNames();
  names.forEach((n) => print(n.padEnd(20), db[n].countDocuments()));
  if (!names.includes(\"users\")) { print(\"ERROR: users collection missing\"); quit(1); }
"'
echo "Restore finished."
