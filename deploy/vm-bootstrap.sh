#!/usr/bin/env bash
# One-time VM runtime setup for the CI/CD pipeline. Idempotent; runs via SSM.
set -euo pipefail

REGION="${AWS_REGION:-eu-north-1}"
PARAM_PREFIX="${PARAM_PREFIX:-/dukaflow/dev}"
APP_DIR="${APP_DIR:-/opt/dukaflow}"

echo "== swap (2 GB) if absent"
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
free -m | head -2

echo "== docker engine"
if ! command -v docker >/dev/null; then
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg jq
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
usermod -aG docker ubuntu || true
docker --version
docker compose version

echo "== app directory and secrets"
mkdir -p "$APP_DIR"
PARAMS=$(aws ssm get-parameters-by-path --path "$PARAM_PREFIX" --with-decryption \
  --region "$REGION" --query 'Parameters[].[Name,Value]' --output json)

echo "$PARAMS" | jq -r '.[] | "\(.[0] | split("/") | last)=\(.[1])"' > "$APP_DIR/.env"
if ! grep -q '^FRONTEND_PORT=' "$APP_DIR/.env"; then
  echo 'FRONTEND_PORT=8080' >> "$APP_DIR/.env"
fi
chmod 600 "$APP_DIR/.env"
echo "wrote $APP_DIR/.env with $(wc -l < "$APP_DIR/.env") entries"
