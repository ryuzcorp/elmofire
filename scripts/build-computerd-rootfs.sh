#!/usr/bin/env bash
# Packages blade-init + @cloudflare/computer's computerd binary into a minimal
# ext4 rootfs image ready to boot in Firecracker with CONFIG_FUSE_FS=y.
#
# Usage:
#   ./scripts/build-computerd-rootfs.sh <path-to-blade-init> <path-to-computerd> [output.ext4] [size-mb]
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "usage: $0 <blade-init> <computerd> [output.ext4] [size-mb]" >&2
  exit 1
fi

BLADE_INIT="$1"
COMPUTERD="$2"
OUT="${3:-computerd-rootfs.ext4}"
SIZE_MB="${4:-128}"

test -x "$BLADE_INIT" || { echo "error: blade-init not executable: $BLADE_INIT" >&2; exit 1; }
test -x "$COMPUTERD" || { echo "error: computerd not executable: $COMPUTERD" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

ROOT="$WORK/rootfs"
mkdir -p "$ROOT"/{sbin,usr/local/bin,workspace,proc,sys,dev,tmp,etc,data}
cp "$BLADE_INIT" "$ROOT/sbin/blade-init"
cp "$COMPUTERD" "$ROOT/usr/local/bin/computerd"
chmod 755 "$ROOT/sbin/blade-init" "$ROOT/usr/local/bin/computerd"

# Ensure /etc/resolv.conf and minimal passwd/group exist for FUSE/userland tools.
cat >"$ROOT/etc/passwd" <<'EOF'
root:x:0:0:root:/root:/bin/sh
EOF
cat >"$ROOT/etc/group" <<'EOF'
root:x:0:
EOF

rm -f "$OUT"
truncate -s "${SIZE_MB}M" "$OUT"
mkfs.ext4 -q -F -d "$ROOT" "$OUT"
ls -lh "$OUT"
echo "ok: built computerd ext4 rootfs -> $OUT (boot with init=/sbin/blade-init, /dev/fuse auto-mounted by devtmpfs)"
