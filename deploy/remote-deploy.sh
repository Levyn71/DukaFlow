#!/usr/bin/env bash
# Runs on the DukaFlow VM (invoked by SSM). Idempotent: safe to re-run per release.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/dukaflow}"
BUNDLE_S3="${BUNDLE_S3:?BUNDLE_S3 missing}"
AWS_REGION="${AWS_REGION:-eu-north-1}"
ECR_REGISTRY="${ECR_REGISTRY:?ECR_REGISTRY missing}"

mkdir -p "$APP_DIR"
cd "$APP_DIR"

echo "== fetching bundle"
aws s3 cp "$BUNDLE_S3" /tmp/dukaflow-release.tgz --region "$AWS_REGION"
tar -xzf /tmp/dukaflow-release.tgz -C "$APP_DIR"

test -f docker-compose.prod.yml || { echo "compose file missing in bundle"; exit 1; }
test -f .env || { echo ".env missing (run the bootstrap step)"; exit 1; }

# Disk guard: image layers need ~4 GB free (three app images + monitoring stack).
# Failing fast here keeps the previous release running instead of half-applying.
free_mb() { df -Pm / | awk 'NR==2 {print $4}'; }
if [ "$(free_mb)" -lt 4096 ]; then
  echo "== low disk ($(free_mb) MB free): pruning unused images"
  docker image prune -a -f >/dev/null 2>&1 || true
  docker builder prune -f >/dev/null 2>&1 || true
  if [ "$(free_mb)" -lt 2048 ]; then
    echo "ERROR: only $(free_mb) MB free after pruning; refusing to deploy (see docs/SRE.md#hostdisklow)"
    exit 1
  fi
fi

set -a
# shellcheck disable=SC1091
source release.env
set +a

echo "== ecr login"
aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$ECR_REGISTRY"

COMPOSE="docker compose --env-file .env --env-file release.env -f docker-compose.prod.yml"

# 909 MB RAM: pull one image at a time so the SSM agent and containerd are not starved.
export COMPOSE_PARALLEL_LIMIT=1
for image in "$BACKEND_IMAGE" "$FRONTEND_IMAGE" "$MIGRATE_IMAGE"; do
  echo "== pulling $image"
  docker pull "$image"
done

echo "== running migrations"
$COMPOSE run --rm migrate

echo "== freeing the one-shot migrate image"
docker rmi "$MIGRATE_IMAGE" >/dev/null 2>&1 || true

echo "== starting services"
$COMPOSE up -d --remove-orphans

echo "== waiting for health"
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${FRONTEND_PORT:-8080}/api/health" >/dev/null; then
    echo "health ok after ${i} attempt(s)"
    curl -fsS "http://127.0.0.1:${FRONTEND_PORT:-8080}/api/health"
    echo
    # Only images in use survive: three releases of layers filled a 20 GB disk on
    # 2026-12-17. Rollback re-pulls from ECR (last 10 tags are kept there).
    docker image prune -a -f >/dev/null
    MONITORING_OK=1
    break
  fi
  sleep 4
done

if [ "${MONITORING_OK:-0}" -ne 1 ]; then
  echo "health check failed"
  $COMPOSE ps
  $COMPOSE logs --tail 50 backend
  exit 1
fi

# Observability must never block a release: the app is already healthy at this point,
# so a monitoring failure is reported and the deploy still succeeds.
if [ -f monitoring-setup.sh ] && [ -d monitoring ]; then
  echo "== monitoring stack (non-fatal)"
  if bash monitoring-setup.sh; then
    echo "monitoring ok"
  else
    echo "WARNING: monitoring setup failed; the application is unaffected"
  fi
fi

exit 0
