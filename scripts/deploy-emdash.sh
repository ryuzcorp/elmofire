#!/usr/bin/env bash
set -euo pipefail

# Builds an EmDash CMS (Astro 7 + @astrojs/cloudflare 15 + @emdash-cms/cloudflare)
# project and deploys it onto elmofire + blade.
#
# Usage:
#   VOID_TOKEN=<token> [VOID_API_URL=https://api.elmofire.com] \
#     ./scripts/deploy-emdash.sh [/path/to/emdash] [slug]

PROJECT_DIR="${1:-/home/ryuz/Developer/emdash}"
SLUG="${2:-emdash}"
API_URL="${VOID_API_URL:-https://api.elmofire.com}"
API_URL="${API_URL%/}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TEMPLATE_WRANGLER="$SCRIPT_DIR/../examples/emdash/wrangler.json"

if [[ -z "${VOID_TOKEN:-}" ]]; then
  echo "error: VOID_TOKEN is required (sign in at $API_URL/auth/login)" >&2
  exit 1
fi
if [[ ! -d "$PROJECT_DIR" ]]; then
  echo "error: EmDash project directory not found: $PROJECT_DIR" >&2
  exit 1
fi
if ! command -v esbuild >/dev/null 2>&1; then
  echo "error: esbuild is required to bundle the EmDash Worker" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "1. Building EmDash project at $PROJECT_DIR..."
(cd "$PROJECT_DIR" && npm run build)

# Locate Astro/Cloudflare Worker entrypoint (Astro 7 / @astrojs/cloudflare 15 emits
# .cloudflare/output/v1/workers/default/bundle/entry.mjs; older builds use dist/).
WORKER_ENTRY=""
ASSETS_DIR=""
for cand in \
  "$PROJECT_DIR/.cloudflare/output/v1/workers/default/bundle/entry.mjs" \
  "$PROJECT_DIR/dist/server/entry.mjs" \
  "$PROJECT_DIR/dist/_worker.js/index.js" \
  "$PROJECT_DIR/dist/_worker.js" \
  "$PROJECT_DIR/src/worker.ts"; do
  if [[ -f "$cand" ]]; then
    WORKER_ENTRY="$cand"
    break
  fi
done
for cand in \
  "$PROJECT_DIR/.cloudflare/output/v1/workers/default/assets" \
  "$PROJECT_DIR/dist/client" \
  "$PROJECT_DIR/dist"; do
  if [[ -d "$cand" ]]; then
    ASSETS_DIR="$cand"
    break
  fi
done
if [[ -z "$WORKER_ENTRY" ]]; then
  echo "error: could not locate built Worker entrypoint in $PROJECT_DIR" >&2
  exit 1
fi
echo "   worker entry: $WORKER_ENTRY"
echo "   assets dir:   ${ASSETS_DIR:-<none>}"

echo "2. Bundling & minifying Worker with esbuild (Blade/workerd flags)..."
mkdir -p "$TMP/out"
esbuild "$WORKER_ENTRY" \
  --bundle \
  --minify \
  --format=esm \
  --platform=neutral \
  --main-fields=module,main \
  --conditions=workerd,worker,browser,import \
  --external:node:* \
  --external:cloudflare:* \
  --alias:stream=node:stream \
  --alias:path=node:path \
  --alias:url=node:url \
  --alias:fs=node:fs \
  --loader:.wasm=copy \
  --outfile="$TMP/out/worker.js"

# Patch EmDash's Kysely SQLite introspection to exclude Blade's private `_blade_*`
# bookkeeping tables (otherwise Blade rejects queries mentioning `_blade_`).
python3 - "$TMP/out/worker.js" <<'PY'
import pathlib, sys
p = pathlib.Path(sys.argv[1])
s = p.read_text()
for old, new in [
    ('.where("name","not like","_cf_%")', '.where("name","not like","_cf_%").where("name","not like","_blade_%")'),
    ('.where("name","not like","sqlite_%")', '.where("name","not like","sqlite_%").where("name","not like","_blade_%")'),
]:
    s = s.replace(old, new)
p.write_text(s)
PY

# Prepare wrangler.json with the requested slug.
SRC_WRANGLER="$PROJECT_DIR/wrangler.json"
if [[ ! -f "$SRC_WRANGLER" ]]; then
  SRC_WRANGLER="$TEMPLATE_WRANGLER"
fi
python3 - "$SRC_WRANGLER" "$TMP/out/wrangler.json" "$SLUG" <<'PY'
import json, pathlib, sys
src, dst, slug = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]
cfg = json.loads(src.read_text())
cfg["name"] = slug
for db in cfg.get("d1_databases", []):
    db["database_name"] = slug
    db["database_id"] = slug
for b in cfg.get("r2_buckets", []):
    b["bucket_name"] = f"{slug}-media"
dst.write_text(json.dumps(cfg, indent=2) + "\n")
PY

echo "3. Ensuring project '$SLUG' exists on $API_URL..."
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

WSHA="$(sha256sum "$TMP/out/worker.js" | awk '{print $1}')"
WSIZE="$(wc -c < "$TMP/out/worker.js" | tr -d ' ')"
echo "4. Uploading worker.js ($WSIZE bytes)..."
WPLAN="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy/worker-upload-urls" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"modules\":[{\"path\":\"worker.js\",\"sha256\":\"$WSHA\",\"size\":$WSIZE}],\"store\":true}")"
WURL="$(echo "$WPLAN" | python3 -c 'import json,sys; u=json.load(sys.stdin)["uploads"]; print(u[0]["uploadUrl"] if u else "")')"
if [[ -n "$WURL" ]]; then
  curl -fsS -X PUT --data-binary @"$TMP/out/worker.js" "$WURL"
  echo "   uploaded worker.js"
else
  echo "   worker.js already cached"
fi

echo "5. Uploading wrangler.json and static client assets..."
upload_asset() {
  local rel="$1"
  local file="$2"
  local sha size plan url
  sha="$(sha256sum "$file" | awk '{print $1}')"
  size="$(wc -c < "$file" | tr -d ' ')"
  if [[ "$size" -eq 0 ]]; then return 0; fi
  plan="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy/asset-segment-urls" \
    -H "Authorization: Bearer $VOID_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"modules\":[{\"path\":\"$rel\",\"sha256\":\"$sha\",\"size\":$size}],\"store\":true}")"
  url="$(echo "$plan" | python3 -c 'import json,sys; u=json.load(sys.stdin)["uploads"]; print(u[0]["uploadUrl"] if u else "")')"
  if [[ -n "$url" ]]; then
    curl -fsS -X PUT --data-binary @"$file" "$url"
  fi
  printf '{"path":"%s","sha256":"%s","size":%s}' "$rel" "$sha" "$size"
}

MANIFEST="["
FIRST=1
ENTRY="$(upload_asset "wrangler.json" "$TMP/out/wrangler.json")"
MANIFEST+="$ENTRY"
FIRST=0

if [[ -n "$ASSETS_DIR" ]]; then
  while IFS= read -r -d '' file; do
    rel="${file#"$ASSETS_DIR"/}"
    case "$rel" in
      _worker.js*|_routes.json|.dev.vars*|.assetsignore|server/*|wrangler.json) continue ;;
    esac
    ENTRY="$(upload_asset "$rel" "$file")"
    if [[ -n "$ENTRY" ]]; then
      if [[ "$FIRST" -eq 0 ]]; then MANIFEST+=","; fi
      FIRST=0
      MANIFEST+="$ENTRY"
    fi
  done < <(find "$ASSETS_DIR" -type f -print0 | sort -z)
fi
MANIFEST+="]"

echo "6. Deploying '$SLUG' to production..."
DEPLOY_OUT="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"environment\":\"production\",\"workerSha256\":\"$WSHA\",\"assets\":$MANIFEST}")"
APP_URL="$(echo "$DEPLOY_OUT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])')"
echo "   live URL: $APP_URL"
echo "7. Probing $APP_URL..."
curl -sS -o /dev/null -w "   GET /              -> HTTP %{http_code}\n" "$APP_URL/"
curl -sS -o /dev/null -w "   GET /_emdash/admin -> HTTP %{http_code}\n" "$APP_URL/_emdash/admin"
