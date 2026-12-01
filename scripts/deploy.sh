#!/usr/bin/env bash
# Rolling deploy on the server (runs from the deployment directory that holds docker-compose.prod.yml and .env.production).
#   bash deploy.sh <tag>        deploy a published image tag
#   bash deploy.sh --rollback   go back to the previously healthy release
# Requires IMAGE_REGISTRY in the environment (e.g. ghcr.io/your-org).
set -euo pipefail
cd "$(dirname "$0")"

COMPOSE="docker compose --env-file .env.production -f docker-compose.prod.yml"
STATE_DIR=".releases"
mkdir -p "$STATE_DIR"
CURRENT_FILE="$STATE_DIR/current"
PREVIOUS_FILE="$STATE_DIR/previous"
: "${IMAGE_REGISTRY:?IMAGE_REGISTRY must be set}"
export IMAGE_REGISTRY

wait_healthy() {
  local service="$1" tries=40
  echo "Waiting for $service to become healthy..."
  while [ $tries -gt 0 ]; do
    local id status
    id=$($COMPOSE ps -q "$service")
    status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$id" 2>/dev/null || echo missing)
    [ "$status" = "healthy" ] && { echo "$service is healthy"; return 0; }
    tries=$((tries - 1)); sleep 3
  done
  echo "ERROR: $service did not become healthy" >&2
  return 1
}

roll_to() {
  local tag="$1"
  export TAG="$tag"
  echo "==> Deploying tag $tag"
  $COMPOSE pull api1 api2 web
  $COMPOSE up -d mongo
  # Rolling restart: one API instance at a time, so Nginx always has a healthy upstream.
  for svc in api1 api2; do
    $COMPOSE up -d --no-deps "$svc"
    wait_healthy "$svc"
  done
  $COMPOSE up -d --no-deps web certbot
  wait_healthy web
}

if [ "${1:-}" = "--rollback" ]; then
  [ -s "$PREVIOUS_FILE" ] || { echo "No previous release recorded; nothing to roll back to." >&2; exit 1; }
  PREV=$(cat "$PREVIOUS_FILE")
  echo "==> Rolling back to $PREV"
  roll_to "$PREV"
  cp "$PREVIOUS_FILE" "$CURRENT_FILE"
  echo "Rollback complete."
  exit 0
fi

NEW_TAG="${1:?usage: deploy.sh <tag> | --rollback}"
[ -s "$CURRENT_FILE" ] && cp "$CURRENT_FILE" "$PREVIOUS_FILE"

# Take a database backup before every release (skipped on the very first deploy).
if [ -s "$CURRENT_FILE" ]; then bash ./backup.sh || echo "WARNING: pre-deploy backup failed" >&2; fi

if roll_to "$NEW_TAG"; then
  echo "$NEW_TAG" > "$CURRENT_FILE"
  echo "Deployed $NEW_TAG"
else
  echo "Deployment of $NEW_TAG failed." >&2
  if [ -s "$PREVIOUS_FILE" ]; then
    PREV=$(cat "$PREVIOUS_FILE")
    echo "==> Automatically rolling back to $PREV" >&2
    roll_to "$PREV" && echo "$PREV" > "$CURRENT_FILE"
  fi
  exit 1
fi
