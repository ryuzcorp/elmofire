#!/usr/bin/env bash
set -euo pipefail

# Deploys the blade `examples/counter` Durable Object demo onto elmofire.
# Usage: VOID_TOKEN=<token> [VOID_API_URL=https://api.elmofire.com] ./scripts/deploy-counter-smoke.sh [slug]

API_URL="${VOID_API_URL:-https://api.elmofire.com}"
API_URL="${API_URL%/}"
SLUG="${1:-counter}"
BLADE_COUNTER_DIR="${BLADE_COUNTER_DIR:-/home/ryuz/Developer/blade/examples/counter}"

if [[ -z "${VOID_TOKEN:-}" ]]; then
  echo "error: VOID_TOKEN is required (sign in at $API_URL/auth/login or export VOID_TOKEN)" >&2
  exit 1
fi

for f in counter.js worker.js wrangler.json; do
  if [[ ! -f "$BLADE_COUNTER_DIR/$f" ]]; then
    echo "error: missing $BLADE_COUNTER_DIR/$f" >&2
    exit 1
  fi
done

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Bundle counter.js + worker.js into one ES module worker.js (preserving Durable Object export).
python3 - "$BLADE_COUNTER_DIR" "$TMP" "$SLUG" <<'PY'
import json, pathlib, sys
src = pathlib.Path(sys.argv[1])
dst = pathlib.Path(sys.argv[2])
slug = sys.argv[3]

counter_js = (src / "counter.js").read_text()
worker_js = (src / "worker.js").read_text()
worker_body = worker_js.replace('import { Counter } from "./counter.js";\n', "")
worker_body = worker_body.replace("export { Counter };\n", "")
bundled = counter_js.rstrip() + "\n\n" + worker_body.lstrip()
(dst / "worker.js").write_text(bundled)

cfg = json.loads((src / "wrangler.json").read_text())
cfg["name"] = slug
(dst / "wrangler.json").write_text(json.dumps(cfg, indent=2) + "\n")
PY

WORKER_SHA="$(sha256sum "$TMP/worker.js" | awk '{print $1}')"
WORKER_SIZE="$(wc -c < "$TMP/worker.js" | tr -d ' ')"
WRANGLER_SHA="$(sha256sum "$TMP/wrangler.json" | awk '{print $1}')"
WRANGLER_SIZE="$(wc -c < "$TMP/wrangler.json" | tr -d ' ')"

echo "1. Ensuring project '$SLUG' exists on $API_URL..."
PROJ_CODE="$(curl -sS -o "$TMP/proj.json" -w '%{http_code}' \
  -X POST "$API_URL/projects" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"slug\":\"$SLUG\",\"name\":\"$SLUG\"}")"
if [[ "$PROJ_CODE" != "200" && "$PROJ_CODE" != "201" && "$PROJ_CODE" != "409" ]]; then
  echo "error: create project failed (HTTP $PROJ_CODE): $(cat "$TMP/proj.json")" >&2
  exit 1
fi
PROJ_ID="$(curl -fsS -H "Authorization: Bearer $VOID_TOKEN" "$API_URL/projects/resolve?slug=$SLUG" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"
echo "   project id: $PROJ_ID"

echo "2. Requesting signed upload URL for worker.js ($WORKER_SIZE bytes, $WORKER_SHA)..."
WORKER_PLAN="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy/worker-upload-urls" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"modules\":[{\"path\":\"worker.js\",\"sha256\":\"$WORKER_SHA\",\"size\":$WORKER_SIZE}],\"store\":true}")"
WORKER_URL="$(echo "$WORKER_PLAN" | python3 -c 'import json,sys; u=json.load(sys.stdin)["uploads"]; print(u[0]["uploadUrl"] if u else "")')"
if [[ -n "$WORKER_URL" ]]; then
  curl -fsS -X PUT --data-binary @"$TMP/worker.js" "$WORKER_URL"
  echo "   uploaded worker.js"
else
  echo "   worker.js already cached"
fi

echo "3. Requesting signed upload URL for wrangler.json ($WRANGLER_SIZE bytes, $WRANGLER_SHA)..."
ASSET_PLAN="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy/asset-segment-urls" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"modules\":[{\"path\":\"wrangler.json\",\"sha256\":\"$WRANGLER_SHA\",\"size\":$WRANGLER_SIZE}],\"store\":true}")"
ASSET_URL="$(echo "$ASSET_PLAN" | python3 -c 'import json,sys; u=json.load(sys.stdin)["uploads"]; print(u[0]["uploadUrl"] if u else "")')"
if [[ -n "$ASSET_URL" ]]; then
  curl -fsS -X PUT --data-binary @"$TMP/wrangler.json" "$ASSET_URL"
  echo "   uploaded wrangler.json"
else
  echo "   wrangler.json already cached"
fi

echo "4. Deploying '$SLUG' to production..."
DEPLOY_OUT="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"environment\":\"production\",\"workerSha256\":\"$WORKER_SHA\",\"assets\":[{\"path\":\"wrangler.json\",\"sha256\":\"$WRANGLER_SHA\",\"size\":$WRANGLER_SIZE}]}")"
APP_URL="$(echo "$DEPLOY_OUT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])')"
echo "   live URL: $APP_URL"

echo "5. Probing deployed counter..."
echo "   GET /          -> $(curl -fsS "$APP_URL/")"
echo "   GET /increment -> $(curl -fsS "$APP_URL/increment")"
echo "   GET /stats     -> $(curl -fsS "$APP_URL/stats")"
