#!/usr/bin/env bash
# Installs/updates the DukaFlow monitoring stack on the VM. Idempotent; invoked by
# deploy/remote-deploy.sh (non-fatal) or manually over SSM.
#
# Secrets come from SSM under $PARAM_PREFIX (default /dukaflow/monitoring):
#   GRAFANA_ADMIN_PASSWORD  (SecureString, required)
#   SLACK_WEBHOOK_URL       (SecureString, optional - alerts stay in the Alertmanager UI if absent)
#   GRAFANA_ADMIN_USER      (String, optional, default admin)
set -euo pipefail

MON_DIR="${MON_DIR:-/opt/dukaflow/monitoring}"
PARAM_PREFIX="${PARAM_PREFIX:-/dukaflow/monitoring}"
REGION="${AWS_REGION:-eu-north-1}"
PROJECT="dukaflow-monitoring"
APP_NETWORK="dukaflow_default"

log() { printf '%s %s\n' "$(date -u +%H:%M:%SZ)" "$*"; }

param() {
  aws ssm get-parameter --region "$REGION" --name "$PARAM_PREFIX/$1" \
    --with-decryption --query Parameter.Value --output text 2>/dev/null || true
}

cd "$MON_DIR"

for required in docker-compose.monitoring.yml prometheus/prometheus.yml prometheus/rules \
  alertmanager/alertmanager.yml.tpl grafana/provisioning blackbox/blackbox.yml; do
  [ -e "$required" ] || { log "ERROR: missing $MON_DIR/$required (incomplete bundle)"; exit 1; }
done

if ! docker network inspect "$APP_NETWORK" >/dev/null 2>&1; then
  log "ERROR: docker network $APP_NETWORK not found - deploy the application first"
  exit 1
fi

GRAFANA_ADMIN_PASSWORD="$(param GRAFANA_ADMIN_PASSWORD)"
if [ -z "$GRAFANA_ADMIN_PASSWORD" ]; then
  # Preferred source is SSM (/dukaflow/monitoring). Until an identity with
  # ssm:PutParameter is available, fall back to a host-generated password kept in
  # .env (0600) so the stack can still be deployed; it is never printed.
  if [ -f .env ] && grep -q '^GRAFANA_ADMIN_PASSWORD=' .env; then
    GRAFANA_ADMIN_PASSWORD="$(grep '^GRAFANA_ADMIN_PASSWORD=' .env | cut -d= -f2-)"
    log "grafana password: reusing the value stored in $MON_DIR/.env"
  else
    GRAFANA_ADMIN_PASSWORD="$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | cut -c1-28)"
    log "grafana password: generated on the host; run 'npm run monitor:secrets' to move it to SSM"
  fi
fi
GRAFANA_ADMIN_USER="$(param GRAFANA_ADMIN_USER)"
GRAFANA_ADMIN_USER="${GRAFANA_ADMIN_USER:-admin}"
SLACK_WEBHOOK_URL="$(param SLACK_WEBHOOK_URL)"

umask 077
{
  printf 'GRAFANA_ADMIN_USER=%s\n' "$GRAFANA_ADMIN_USER"
  printf 'GRAFANA_ADMIN_PASSWORD=%s\n' "$GRAFANA_ADMIN_PASSWORD"
  printf 'GRAFANA_ROOT_URL=%s\n' "${GRAFANA_ROOT_URL:-http://localhost:3000}"
} > .env

# --- Alertmanager config: render the webhook into a 0600 file, never into git.
if printf '%s' "$SLACK_WEBHOOK_URL" | grep -q "'"; then
  log "ERROR: SLACK_WEBHOOK_URL contains a single quote; refusing to render YAML"
  exit 1
fi
if [ -n "$SLACK_WEBHOOK_URL" ]; then
  SLACK_LINE="      - api_url: '${SLACK_WEBHOOK_URL}'"
  log "slack receiver: enabled"
else
  SLACK_LINE="      - api_url: 'http://127.0.0.1:9/slack-not-configured'"
  log "slack receiver: disabled (no webhook); alerts are visible in the Alertmanager API/UI"
fi
AM_DIR="$MON_DIR/alertmanager"
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    *__SLACK_API_URL__*) printf '%s\n' "$SLACK_LINE" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < "$AM_DIR/alertmanager.yml.tpl" > "$AM_DIR/alertmanager.yml"
# The Alertmanager image runs as uid 65534 (nobody): the file must be owned by that
# user, otherwise both amtool and the daemon fail with "permission denied".
chmod 600 "$AM_DIR/alertmanager.yml"
chown 65534:65534 "$AM_DIR/alertmanager.yml"

# Fail fast on a bad config instead of crash-looping the container.
docker run --rm -v "$MON_DIR/prometheus:/etc/prometheus:ro" \
  --entrypoint /bin/sh prom/prometheus:v2.55.1 \
  -c 'promtool check rules /etc/prometheus/rules/*.yml' >/dev/null
log "prometheus rules validated (promtool)"

docker run --rm -v "$AM_DIR/alertmanager.yml:/tmp/am.yml:ro" \
  --entrypoint /bin/amtool prom/alertmanager:v0.27.0 \
  check-config /tmp/am.yml
log "alertmanager config validated (amtool)"

log "== starting monitoring stack"
COMPOSE="docker compose -p $PROJECT -f docker-compose.monitoring.yml --env-file .env"
$COMPOSE pull -q
$COMPOSE up -d --remove-orphans

# --- Readiness: every endpoint must answer before we declare success.
wait_ready() {
  local name="$1" url="$2"
  for _ in $(seq 1 40); do
    if docker exec "$($COMPOSE ps -q "$name")" \
      wget -qO- "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 3
  done
  log "ERROR: $name did not become ready at $url"
  $COMPOSE logs --tail 30 "$name"
  return 1
}

wait_ready prometheus http://127.0.0.1:9090/-/ready
wait_ready alertmanager http://127.0.0.1:9093/-/ready
wait_ready grafana http://127.0.0.1:3000/api/health

# --- Targets: the point of the exercise is that scrapes actually succeed.
TARGETS=""
for _ in $(seq 1 30); do
  TARGETS="$(docker exec "$($COMPOSE ps -q prometheus)" \
    wget -qO- 'http://127.0.0.1:9090/api/v1/targets?state=active' 2>/dev/null || true)"
  # `|| true`: grep exits 1 when nothing matches, and `set -o pipefail` would abort.
  DOWN="$(printf '%s' "$TARGETS" | grep -o '"health":"down"' | wc -l || true)"
  TOTAL="$(printf '%s' "$TARGETS" | grep -o '"scrapeUrl"' | wc -l || true)"
  # `if` (not `&&`) so `set -e` does not abort on the first not-yet-ready poll.
  if [ "$TOTAL" -ge 5 ] && [ "$DOWN" -eq 0 ]; then
    break
  fi
  sleep 5
done

printf '%s' "$TARGETS" | grep -o '"scrapeUrl":"[^"]*","[^}]*"health":"[a-z]*"' \
  | sed 's/.*"job":"\([a-z]*\)".*"health":"\([a-z]*\)".*/\1=\2/' | sort -u || true

if [ "${DOWN:-1}" -ne 0 ]; then
  log "WARNING: $DOWN target(s) down - see http://127.0.0.1:9090/targets"
  exit 1
fi

log "monitoring ready: ${TOTAL} targets up"
log "grafana: 127.0.0.1:3000 (SSM port-forward: npm run monitor:tunnel)"
