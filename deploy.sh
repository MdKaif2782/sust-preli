#!/usr/bin/env bash
#
# deploy.sh — redeploy QueueStorm Investigator to the VPS, automatically.
#
# What it does, each run:
#   1. rsync this folder to the VPS (incl. .env*, excl. node_modules/.git/dist).
#   2. On the VPS: install deps, generate Prisma client, apply DB migrations,
#      build, then (re)start under PM2 and persist the process list.
#
# The Postgres DB, nginx vhost and SSL cert are provisioned once (already done);
# this script only ships code + restarts the app, so it's safe to run anytime.
#
# Usage:  ./deploy.sh
set -euo pipefail

# ── config ──────────────────────────────────────────────────────────────────
VPS_HOST="${VPS_HOST:-root@93.127.199.251}"
REMOTE_DIR="${REMOTE_DIR:-/root/ju-tetris-sust-fest}"
PM2_NAME="${PM2_NAME:-ju-tetris-sust-fest}"
LOCAL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "▶ Deploying ${LOCAL_DIR}  →  ${VPS_HOST}:${REMOTE_DIR}  (pm2: ${PM2_NAME})"

# ── 1. sync code (keep node_modules/dist server-side; ship .env* for config) ──
ssh "${VPS_HOST}" "mkdir -p '${REMOTE_DIR}'"
rsync -az --delete \
  --exclude 'node_modules' \
  --exclude '.git' \
  --exclude 'dist' \
  --exclude 'coverage' \
  --exclude '*.log' \
  "${LOCAL_DIR}/" "${VPS_HOST}:${REMOTE_DIR}/"
echo "✓ files synced"

# ── 2. build + (re)start on the VPS ──────────────────────────────────────────
ssh "${VPS_HOST}" "bash -se" <<REMOTE
set -euo pipefail
cd '${REMOTE_DIR}'

# Runtime config: NestJS ConfigModule loads .env from cwd.
cp .env.production .env

echo '→ installing deps'
npm ci --silent

echo '→ prisma generate + migrate deploy'
npx prisma generate >/dev/null
npx prisma migrate deploy

echo '→ build'
npm run build

echo '→ (re)start under pm2'
if pm2 describe '${PM2_NAME}' >/dev/null 2>&1; then
  pm2 restart '${PM2_NAME}' --update-env
else
  pm2 start dist/main.js --name '${PM2_NAME}' --time
fi
pm2 save

echo '→ health check'
sleep 2
curl -fsS http://127.0.0.1:8000/health && echo
REMOTE

echo "✓ deployed — https://ju-tetris-sust-fest.inovate.it.com/health"
