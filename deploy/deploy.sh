#!/usr/bin/env bash
# linaoi-v3 — one-shot deploy script.
# Usage:
#   ./deploy/deploy.sh              # full deploy: build + up + migrate
#   ./deploy/deploy.sh up           # just up
#   ./deploy/deploy.sh migrate      # run migrations only
#   ./deploy/deploy.sh pregen       # run pre-gen content scripts
#   ./deploy/deploy.sh logs <svc>   # tail logs
#   ./deploy/deploy.sh down         # stop everything

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f .env ]; then
  echo "ERROR: .env not found. Run: cp .env.example .env && edit values."
  exit 1
fi

cmd="${1:-all}"

case "$cmd" in
  all)
    echo "==> Building images..."
    docker compose build
    echo "==> Starting services..."
    docker compose up -d
    echo "==> Waiting for Postgres..."
    docker compose exec -T postgres sh -c 'until pg_isready -U $POSTGRES_USER; do sleep 1; done'
    echo "==> Running migrations..."
    docker compose exec -T backend npm run migration:run
    echo "==> Status:"
    docker compose ps
    echo
    echo "Backend: http://localhost:${BACKEND_PORT:-3000}"
    echo "LiveKit: ws://localhost:7880"
    echo "Run pre-gen (optional): ./deploy/deploy.sh pregen"
    ;;
  up)
    docker compose up -d
    ;;
  migrate)
    docker compose exec -T backend npm run migration:run
    ;;
  pregen)
    echo "==> Pre-gen Learning content (~233 lessons, may take 10-30 min)"
    docker compose run --rm pregen python -m scripts.pregen.gen_learning
    echo "==> Pre-gen Roleplay content"
    docker compose run --rm pregen python -m scripts.pregen.gen_roleplay
    ;;
  logs)
    svc="${2:-backend}"
    docker compose logs -f --tail=200 "$svc"
    ;;
  down)
    docker compose down
    ;;
  restart)
    svc="${2:-}"
    if [ -n "$svc" ]; then
      docker compose restart "$svc"
    else
      docker compose restart
    fi
    ;;
  *)
    echo "Unknown command: $cmd"
    echo "Usage: $0 [all|up|migrate|pregen|logs <svc>|down|restart [svc]]"
    exit 1
    ;;
esac
