#!/usr/bin/env bash
# Fast production deploy to elmo-vm-tunnel (~15s vs ~9.5m building on the VM).
# Usage:
#   ./scripts/deploy-prod.sh                # pull latest GitHub release binary (amd64)
#   ./scripts/deploy-prod.sh v0.1.17              # pull specific GitHub release tag
#   ./scripts/deploy-prod.sh v0.1.17 --with-kernel # also install release vmlinux (SHA-256 verified)
#   ./scripts/deploy-prod.sh v0.1.17 --with-blade v0.1.0-beta.28 # also install blade + blade-init (SHA-256 verified)
#   ./scripts/deploy-prod.sh --local             # build locally on this workstation and upload
set -euo pipefail

HOST="${ELMO_PROD_HOST:-elmo-vm-tunnel}"
REMOTE_DIR="${ELMO_PROD_DIR:-/home/ryuz/elmo}"
REPO="${ELMO_GITHUB_REPO:-ryuzcorp/elmofire}"
BLADE_REPO="${ELMO_BLADE_REPO:-ryuzcorp/blade}"
KERNEL_ASSET="${ELMO_KERNEL_ASSET:-vmlinux-6.6.75-x86_64}"
KERNEL_DEST="${ELMO_CONTAINER_KERNEL:-/var/lib/elmo/containers/vmlinux}"
MODE="release"
WITH_KERNEL=0
BLADE_TAG=""
TAG=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local) MODE="local" ;;
    --with-kernel) WITH_KERNEL=1 ;;
    --with-blade) shift; BLADE_TAG="${1:?--with-blade requires a tag}" ;;
    *) TAG="$1" ;;
  esac
  shift
done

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
  # Install the published FUSE kernel when requested or missing on the host.
  if [[ "$WITH_KERNEL" -eq 0 ]]; then
    if ! ssh "$HOST" "test -s '${KERNEL_DEST}'"; then
      WITH_KERNEL=1
    fi
  fi
  if [[ "$WITH_KERNEL" -eq 1 ]]; then
    echo "   Downloading kernel asset ${KERNEL_ASSET} from ${TAG}..."
    gh release download "$TAG" --repo "$REPO" --dir "$STAGE" --pattern "$KERNEL_ASSET"
    (cd "$STAGE" && grep " ${KERNEL_ASSET}\$" SHA256SUMS | sha256sum -c -)
  fi
fi

echo "3. Uploading binary & UI assets to ${HOST}:${REMOTE_DIR}..."
scp -q "$STAGE/elmo" "${HOST}:${REMOTE_DIR}/bin/elmo.new"
tar -czf "$STAGE/ui-client.tar.gz" -C "$STAGE/client" .
scp -q "$STAGE/ui-client.tar.gz" "${HOST}:/tmp/elmo-ui-client.tar.gz"
if [[ "$WITH_KERNEL" -eq 1 && -f "$STAGE/$KERNEL_ASSET" ]]; then
  echo "   Uploading verified ${KERNEL_ASSET} -> ${HOST}:${KERNEL_DEST}..."
  scp -q "$STAGE/$KERNEL_ASSET" "${HOST}:/tmp/elmo-vmlinux.new"
  ssh "$HOST" "set -euo pipefail
    sudo mkdir -p '$(dirname "$KERNEL_DEST")'
    if [[ -f '${KERNEL_DEST}' && ! -f '${KERNEL_DEST}.stock' ]]; then
      sudo cp -p '${KERNEL_DEST}' '${KERNEL_DEST}.stock'
    fi
    sudo install -m 0644 /tmp/elmo-vmlinux.new '${KERNEL_DEST}'
    rm -f /tmp/elmo-vmlinux.new"
fi

if [[ -n "$BLADE_TAG" ]]; then
  BVER="${BLADE_TAG#v}"
  BARCH="blade-${BVER}-linux-amd64.tar.gz"
  BINIT="blade-init-${BVER}-linux-amd64"
  echo "   Downloading Blade ${BLADE_TAG} (${BARCH} + ${BINIT}) from ${BLADE_REPO}..."
  mkdir -p "$STAGE/blade"
  gh release download "$BLADE_TAG" --repo "$BLADE_REPO" --dir "$STAGE/blade" \
    --pattern "$BARCH" --pattern "$BINIT" --pattern "SHA256SUMS"
  (cd "$STAGE/blade" && grep -E " (${BARCH}|${BINIT})\$" SHA256SUMS | sha256sum -c -)
  tar -xzf "$STAGE/blade/$BARCH" -C "$STAGE/blade"
  scp -q "$STAGE/blade/blade" "${HOST}:/tmp/blade.new"
  scp -q "$STAGE/blade/$BINIT" "${HOST}:/tmp/blade-init.new"
  ssh "$HOST" "set -euo pipefail
    sudo install -m 0755 /tmp/blade.new /usr/local/bin/blade
    sudo install -m 0755 /tmp/blade-init.new /usr/local/bin/blade-init
    rm -f /tmp/blade.new /tmp/blade-init.new
    /usr/local/bin/blade --version"
fi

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
curl -fsS -o /dev/null -w "   GET https://cloudflare-os.elmofire.com/                 -> HTTP %{http_code}\n" https://cloudflare-os.elmofire.com/
CSTATUS="$(curl -fsS https://api.elmofire.com/containers/status)"
echo "   GET https://api.elmofire.com/containers/status          -> ${CSTATUS}"
python3 - "$CSTATUS" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
for k in ("enabled", "kvm", "firecracker", "kernel"):
    assert d.get(k) is True, f"container status check failed: {k}={d.get(k)!r}"
PY
echo "ok: deployed to ${HOST}"
