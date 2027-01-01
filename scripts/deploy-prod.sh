#!/usr/bin/env bash
# Fast production deploy to elmo-vm-tunnel (~15s vs ~9.5m building on the VM).
# Usage:
#   ./scripts/deploy-prod.sh                # pull latest GitHub release binary (amd64)
#   ./scripts/deploy-prod.sh v0.1.6         # pull specific GitHub release tag
#   ./scripts/deploy-prod.sh --local        # build locally on this workstation and upload
set -euo pipefail

HOST="${ELMO_PROD_HOST:-elmo-vm-tunnel}"
REMOTE_DIR="${ELMO_PROD_DIR:-/home/ryuz/elmo}"
REPO="${ELMO_GITHUB_REPO:-ryuzcorp/elmofire}"
MODE="release"
TAG=""

if [[ "${1:-}" == "--local" ]]; then
  MODE="local"
elif [[ -n "${1:-}" ]]; then
  TAG="$1"
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

if [[ "$MODE" == "local" ]]; then
  echo "1. Building Elmofire release binary & UI locally..."
  (cd "$(dirname "$0")/.." && ./scripts/build.sh)
  cp "$(dirname "$0")/../bin/elmo" "$STAGE/elmo"
  cp -r "$(dirname "$0")/../ui/dist/client" "$STAGE/client"
else
  if [[ -z "$TAG" ]]; then
    TAG="$(gh release view --repo "$REPO" --json tagName -q .tagName)"
  fi
  VER="${TAG#v}"
  ARCHIVE="elmo-${VER}-linux-amd64.tar.gz"
  echo "1. Downloading release ${TAG} (${ARCHIVE}) from ${REPO}..."
  gh release download "$TAG" --repo "$REPO" --dir "$STAGE" \
    --pattern "$ARCHIVE" --pattern "SHA256SUMS"
  echo "2. Verifying SHA-256 checksum..."
  (cd "$STAGE" && grep " ${ARCHIVE}\$" SHA256SUMS | sha256sum -c -)
  mkdir -p "$STAGE/extract"
  tar -xzf "$STAGE/$ARCHIVE" -C "$STAGE/extract"
  cp "$STAGE/extract/elmo" "$STAGE/elmo"
  cp -r "$STAGE/extract/ui/dist/client" "$STAGE/client"
fi

echo "3. Uploading binary & UI assets to ${HOST}:${REMOTE_DIR}..."
scp -q "$STAGE/elmo" "${HOST}:${REMOTE_DIR}/bin/elmo.new"
tar -czf "$STAGE/ui-client.tar.gz" -C "$STAGE/client" .
scp -q "$STAGE/ui-client.tar.gz" "${HOST}:/tmp/elmo-ui-client.tar.gz"

echo "4. Atomically swapping & restarting elmo..."
ssh "$HOST" "set -euo pipefail
  chmod +x '${REMOTE_DIR}/bin/elmo.new'
  mv -f '${REMOTE_DIR}/bin/elmo.new' '${REMOTE_DIR}/bin/elmo'
  rm -rf '${REMOTE_DIR}/ui/dist/client.new'
  mkdir -p '${REMOTE_DIR}/ui/dist/client.new'
  tar -xzf /tmp/elmo-ui-client.tar.gz -C '${REMOTE_DIR}/ui/dist/client.new'
  rm -f /tmp/elmo-ui-client.tar.gz
  rm -rf '${REMOTE_DIR}/ui/dist/client.old'
  if [[ -d '${REMOTE_DIR}/ui/dist/client' ]]; then
    mv '${REMOTE_DIR}/ui/dist/client' '${REMOTE_DIR}/ui/dist/client.old'
  fi
  mv '${REMOTE_DIR}/ui/dist/client.new' '${REMOTE_DIR}/ui/dist/client'
  rm -rf '${REMOTE_DIR}/ui/dist/client.old'
  sudo systemctl restart elmo
  sleep 2
  systemctl is-active elmo
  '${REMOTE_DIR}/bin/elmo' --version"

echo "5. Probing live endpoints..."
curl -fsS -o /dev/null -w "   GET https://api.elmofire.com/health                     -> HTTP %{http_code}\n" https://api.elmofire.com/health
curl -fsS -o /dev/null -w "   GET https://api.elmofire.com/.well-known/void-platform  -> HTTP %{http_code}\n" https://api.elmofire.com/.well-known/void-platform
curl -fsS -o /dev/null -w "   GET https://counter.elmofire.com/                       -> HTTP %{http_code}\n" https://counter.elmofire.com/
echo "ok: deployed to ${HOST}"
