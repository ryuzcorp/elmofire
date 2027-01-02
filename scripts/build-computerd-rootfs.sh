#!/usr/bin/env bash
# Packages blade-init + @cloudflare/computer's computerd binary into a Debian
# trixie ext4 rootfs image (with libfuse 3.17+ / fuse3) ready to boot in
# Firecracker with CONFIG_FUSE_FS=y.
#
# Usage:
#   ./scripts/build-computerd-rootfs.sh <path-to-blade-init> [computerd-image-or-path] [output.ext4] [size-mb]
# Example:
#   ./scripts/build-computerd-rootfs.sh /usr/local/bin/blade-init ghcr.io/cloudflare/computer-computerd-linux-x64:0.11.6 computerd-rootfs.ext4 512
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <blade-init> [computerd-image-or-path] [output.ext4] [size-mb]" >&2
  exit 1
fi

BLADE_INIT="$1"
SRC="${2:-ghcr.io/cloudflare/computer-computerd-linux-x64:0.11.6}"
OUT="${3:-computerd-rootfs.ext4}"
SIZE_MB="${4:-512}"

test -x "$BLADE_INIT" || { echo "error: blade-init not executable: $BLADE_INIT" >&2; exit 1; }
command -v docker >/dev/null || { echo "error: docker is required to install Debian trixie fuse3 runtime libs" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$WORK/ctx" "$WORK/rootfs"
cp "$BLADE_INIT" "$WORK/ctx/blade-init"
chmod 755 "$WORK/ctx/blade-init"

if [[ -f "$SRC" ]]; then
  cp "$SRC" "$WORK/ctx/computerd"
  chmod 755 "$WORK/ctx/computerd"
  COPY_LINE="COPY computerd /usr/local/bin/computerd"
  FROM_LINE=""
else
  COPY_LINE="COPY --from=computerd /usr/local/bin/computerd /usr/local/bin/computerd"
  FROM_LINE="FROM ${SRC} AS computerd"
fi

cat >"$WORK/ctx/Dockerfile" <<EOF
${FROM_LINE}
FROM debian:trixie-slim
RUN apt-get update \\
 && apt-get install -y --no-install-recommends fuse3 ca-certificates \\
 && rm -rf /var/lib/apt/lists/* \\
 && mkdir -p /workspace /data /proc /sys /dev /tmp
${COPY_LINE}
COPY blade-init /sbin/blade-init
RUN chmod 755 /sbin/blade-init /usr/local/bin/computerd
EOF

IMG="elmo-computerd-rootfs:build-$$"
docker build --platform linux/amd64 -t "$IMG" "$WORK/ctx" >/dev/null
CID="$(docker create --platform linux/amd64 "$IMG" /sbin/blade-init)"
docker export "$CID" | tar -x -C "$WORK/rootfs"
docker rm "$CID" >/dev/null
docker rmi "$IMG" >/dev/null || true

rm -f "$OUT"
truncate -s "${SIZE_MB}M" "$OUT"
mkfs.ext4 -q -F -i 8192 -d "$WORK/rootfs" "$OUT"
ls -lh "$OUT"
echo "ok: built computerd ext4 rootfs -> $OUT (boot with init=/sbin/blade-init, /dev/fuse auto-mounted by devtmpfs)"
