#!/usr/bin/env bash
# Builds a reusable ext4 CI rootfs image (git, node, npm, ca-certificates, blade-init)
# for ELMO_BUILD_SANDBOX=firecracker.
#
# Usage:
#   ./scripts/build-ci-rootfs.sh <path-to-blade-init> [output.ext4] [size-mb]
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <blade-init> [output.ext4] [size-mb]" >&2
  exit 1
fi

BLADE_INIT="$1"
OUT="${2:-ci-rootfs.ext4}"
SIZE_MB="${3:-1024}"

test -x "$BLADE_INIT" || { echo "error: blade-init not executable: $BLADE_INIT" >&2; exit 1; }
command -v docker >/dev/null || { echo "error: docker is required to assemble the rootfs image" >&2; exit 1; }

WORK="$(mktemp -d)"
IMG="elmo-ci-rootfs-build:$$"
trap 'docker rmi -f "$IMG" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT

cp "$BLADE_INIT" "$WORK/blade-init"
cat >"$WORK/Dockerfile" <<'EOF'
FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl e2fsprogs git nodejs npm \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /workspace /proc /sys /dev /tmp /sbin /etc
COPY blade-init /sbin/blade-init
RUN chmod 755 /sbin/blade-init
EOF

echo "1. Building CI rootfs container..."
docker build -q -t "$IMG" "$WORK" >/dev/null

echo "2. Exporting filesystem to ${OUT} (${SIZE_MB}M ext4)..."
mkdir -p "$WORK/root"
CID="$(docker create "$IMG")"
docker export "$CID" | tar -x -C "$WORK/root"
docker rm "$CID" >/dev/null

rm -f "$OUT"
truncate -s "${SIZE_MB}M" "$OUT"
mkfs.ext4 -q -F -i 8192 -d "$WORK/root" "$OUT"
ls -lh "$OUT"
echo "ok: built CI ext4 rootfs -> $OUT (set ELMO_BUILD_SANDBOX=firecracker ELMO_BUILD_ROOTFS=$OUT)"
