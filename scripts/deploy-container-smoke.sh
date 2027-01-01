#!/usr/bin/env bash
# Builds and deploys examples/container-hello to an Elmofire instance with Firecracker enabled.
# Usage: VOID_TOKEN=... VOID_API_URL=https://api.elmofire.com ./scripts/deploy-container-smoke.sh [slug]
set -euo pipefail

SLUG="${1:-container-hello}"
API_URL="${VOID_API_URL:-https://api.elmofire.com}"
if [[ -z "${VOID_TOKEN:-}" ]]; then
  echo "error: VOID_TOKEN must be set" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EXAMPLE="$ROOT/examples/container-hello"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

CFG="$TMP/curl.cfg"
umask 077
printf 'header = "Authorization: Bearer %s"\n' "$VOID_TOKEN" > "$CFG"

echo "1. Building static baseline x86-64 HTTP server..."
mkdir -p "$TMP/rootfs/app"
cc -O2 -static -march=x86-64 -Wall -Wextra -Werror -o "$TMP/rootfs/app/server" "$EXAMPLE/server.c"
chmod 0755 "$TMP/rootfs/app/server"
tar -czf "$TMP/hello.tar.gz" -C "$TMP/rootfs" .

echo "2. Ensuring project '$SLUG' exists on $API_URL..."
PROJ_ID="$(curl -sfS -K "$CFG" -X POST -H "Content-Type: application/json" \
  -d "{\"name\":\"$SLUG\",\"slug\":\"$SLUG\"}" \
  "$API_URL/projects" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("id",""))' || true)"
if [[ -z "$PROJ_ID" ]]; then
  PROJ_ID="$(curl -sfS -K "$CFG" "$API_URL/projects" | python3 -c 'import json,sys; slug=sys.argv[1]; items=json.load(sys.stdin); print(next((p["id"] for p in (items if isinstance(items,list) else items.get("projects",[])) if p.get("slug")==slug), ""))' "$SLUG")"
fi
test -n "$PROJ_ID"
echo "   project id: $PROJ_ID"

echo "3. Uploading containers/hello.tar.gz..."
curl -sfS -K "$CFG" -X POST --data-binary "@$TMP/hello.tar.gz" \
  "$API_URL/projects/$PROJ_ID/containers/images/hello.tar.gz" | head -c 200
echo ""

echo "4. Uploading worker.js and wrangler.json..."
upload_file() {
  local role="$1" path="$2" file="$3"
  local size sha url
  size="$(stat -c%s "$file")"
  sha="$(sha256sum "$file" | awk '{print $1}')"
  url="$(curl -sfS -K "$CFG" -X POST -H "Content-Type: application/json" \
    -d "{\"modules\":[{\"path\":\"$path\",\"size\":$size,\"sha256\":\"$sha\"}]}" \
    "$API_URL/projects/$PROJ_ID/deploy/$role" | python3 -c 'import json,sys; d=json.load(sys.stdin); u=d.get("uploads",[]); print(u[0]["url"] if u else "")')"
  if [[ -n "$url" ]]; then
    curl -sfS -X PUT --data-binary "@$file" "$url" >/dev/null
  fi
  echo "$sha"
}
W_SHA="$(upload_file worker-upload-urls worker.js "$EXAMPLE/worker.js")"
C_SHA="$(upload_file upload-urls wrangler.json "$EXAMPLE/wrangler.json")"
C_SIZE="$(stat -c%s "$EXAMPLE/wrangler.json")"

echo "5. Deploying '$SLUG'..."
curl -sfS -K "$CFG" -X POST -H "Content-Type: application/json" \
  -d "{\"environment\":\"production\",\"workerSha256\":\"$W_SHA\",\"assets\":[{\"path\":\"wrangler.json\",\"size\":$C_SIZE,\"sha256\":\"$C_SHA\"}]}" \
  "$API_URL/projects/$PROJ_ID/deploy" | head -c 240
echo ""
echo "Done. Probe: curl -sS https://$SLUG.elmofire.com/"
