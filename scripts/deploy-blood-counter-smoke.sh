#!/usr/bin/env bash
set -euo pipefail

# Builds and deploys the pure Blood WebAssembly Counter Durable Object demo
# (`examples/blood-counter`) onto elmofire.
# Usage: VOID_TOKEN=<token> [VOID_API_URL=https://api.elmofire.com] ./scripts/deploy-blood-counter-smoke.sh [slug]

API_URL="${VOID_API_URL:-https://api.elmofire.com}"
API_URL="${API_URL%/}"
SLUG="${1:-blood-counter}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_DIR="$REPO_DIR/examples/blood-counter"
SSH_HOST="${ELMO_SSH_HOST:-elmo-vm-tunnel}"

if [[ -z "${VOID_TOKEN:-}" ]]; then
  echo "error: VOID_TOKEN is required" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "1. Building pure Blood Wasm Worker via blade build..."
if command -v blade >/dev/null 2>&1 && command -v wasm-ld >/dev/null 2>&1; then
  blade build "$APP_DIR" --out "$TMP/build"
else
  echo "   building on $SSH_HOST (has blade + blood + wasm-ld)..."
  ssh "$SSH_HOST" 'set -euo pipefail
    OUT=$(mktemp -d)
    trap "rm -rf $OUT" EXIT
    export PATH=/home/ryuz/.local/share/mise/shims:/usr/local/bin:/usr/bin:/bin
    blade build /home/ryuz/elmo/examples/blood-counter --out "$OUT/build" >&2
    tar -C "$OUT/build" -czf - app.wasm blood.js worker.js wrangler.json' | {
      mkdir -p "$TMP/build"
      tar -C "$TMP/build" -xzf -
    }
fi

# Ensure wrangler.json carries the requested slug.
python3 - "$TMP/build/wrangler.json" "$SLUG" <<'PY'
import json, pathlib, sys
p = pathlib.Path(sys.argv[1])
cfg = json.loads(p.read_text())
cfg["name"] = sys.argv[2]
p.write_text(json.dumps(cfg, indent=2) + "\n")
PY

WASM_SHA="$(sha256sum "$TMP/build/app.wasm" | awk '{print $1}')"
WASM_SIZE="$(wc -c < "$TMP/build/app.wasm" | tr -d ' ')"

echo "2. Ensuring project '$SLUG' exists on $API_URL..."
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

echo "3. Uploading app.wasm ($WASM_SIZE bytes, $WASM_SHA)..."
WORKER_PLAN="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy/worker-upload-urls" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"modules\":[{\"path\":\"app.wasm\",\"sha256\":\"$WASM_SHA\",\"size\":$WASM_SIZE}],\"store\":true}")"
WORKER_URL="$(echo "$WORKER_PLAN" | python3 -c 'import json,sys; u=json.load(sys.stdin)["uploads"]; print(u[0]["uploadUrl"] if u else "")')"
if [[ -n "$WORKER_URL" ]]; then
  curl -fsS -X PUT --data-binary @"$TMP/build/app.wasm" "$WORKER_URL"
  echo "   uploaded app.wasm"
else
  echo "   app.wasm already cached"
fi

echo "4. Uploading blood.js, worker.js, and wrangler.json..."
ASSETS_JSON="["
FIRST=1
for f in blood.js worker.js wrangler.json; do
  FSHA="$(sha256sum "$TMP/build/$f" | awk '{print $1}')"
  FSIZE="$(wc -c < "$TMP/build/$f" | tr -d ' ')"
  PLAN="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy/asset-segment-urls" \
    -H "Authorization: Bearer $VOID_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"modules\":[{\"path\":\"$f\",\"sha256\":\"$FSHA\",\"size\":$FSIZE}],\"store\":true}")"
  URL="$(echo "$PLAN" | python3 -c 'import json,sys; u=json.load(sys.stdin)["uploads"]; print(u[0]["uploadUrl"] if u else "")')"
  if [[ -n "$URL" ]]; then
    curl -fsS -X PUT --data-binary @"$TMP/build/$f" "$URL"
    echo "   uploaded $f ($FSIZE bytes)"
  else
    echo "   $f already cached"
  fi
  if [[ "$FIRST" -eq 0 ]]; then ASSETS_JSON+=","; fi
  FIRST=0
  ASSETS_JSON+="{\"path\":\"$f\",\"sha256\":\"$FSHA\",\"size\":$FSIZE}"
done
ASSETS_JSON+="]"

echo "5. Deploying '$SLUG' to production..."
DEPLOY_OUT="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"environment\":\"production\",\"workerSha256\":\"$WASM_SHA\",\"assets\":$ASSETS_JSON}")"
APP_URL="$(echo "$DEPLOY_OUT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])')"
echo "   live URL: $APP_URL"

echo "6. Probing deployed pure Blood Wasm counter..."
echo "   GET /          -> $(curl -fsS "$APP_URL/")"
echo "   GET /increment -> $(curl -fsS "$APP_URL/increment")"
echo "   GET /stats     -> $(curl -fsS "$APP_URL/stats")"
echo "   GET /stats/r2  -> $(curl -fsS "$APP_URL/stats/r2")"
