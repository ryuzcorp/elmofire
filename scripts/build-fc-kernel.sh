#!/usr/bin/env bash
# Builds a minimal stripped x86_64 Firecracker guest kernel (vmlinux) with:
#   - CONFIG_FUSE_FS=y (required by @cloudflare/computer's computerd)
#   - CONFIG_VIRTIO_VSOCKETS=y (host<->guest control/HTTP/egress transport)
#   - CONFIG_VIRTIO_BLK=y + CONFIG_EXT4_FS=y + CONFIG_DEVTMPFS=y
#   - No SELinux, ACPI, SCSI, IOMMU, sound, USB, or debug bloat
#
# Output: ${OUT:-./vmlinux}
set -euo pipefail

KVER="${KVER:-6.6.75}"
OUT="${OUT:-$(pwd)/vmlinux}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "1. Downloading Linux ${KVER}..."
curl -fsSL "https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-${KVER}.tar.xz" -o "$WORK/linux.tar.xz"
tar -xf "$WORK/linux.tar.xz" -C "$WORK"
SRC="$WORK/linux-${KVER}"

echo "2. Configuring minimal Firecracker + FUSE kernel..."
cat >"$SRC/.config" <<'CFG'
CONFIG_64BIT=y
CONFIG_SMP=y
CONFIG_PREEMPT_VOLUNTARY=y
CONFIG_NO_HZ_IDLE=y
CONFIG_HIGH_RES_TIMERS=y
CONFIG_TICK_CPU_ACCOUNTING=y
CONFIG_PRINTK=y
CONFIG_BUG=y
CONFIG_ELF_CORE=y
CONFIG_FUTEX=y
CONFIG_EPOLL=y
CONFIG_SIGNALFD=y
CONFIG_TIMERFD=y
CONFIG_EVENTFD=y
CONFIG_SHMEM=y
CONFIG_AIO=y
CONFIG_IO_URING=y
CONFIG_MULTIUSER=y
CONFIG_TTY=y
CONFIG_SERIAL_8250=y
CONFIG_SERIAL_8250_CONSOLE=y
CONFIG_UNIX98_PTYS=y
CONFIG_DEVTMPFS=y
CONFIG_DEVTMPFS_MOUNT=y
CONFIG_BLK_DEV=y
CONFIG_VIRTIO=y
CONFIG_VIRTIO_MMIO=y
CONFIG_VIRTIO_MMIO_CMDLINE_DEVICES=y
CONFIG_VIRTIO_BLK=y
CONFIG_VSOCKETS=y
CONFIG_VIRTIO_VSOCKETS=y
CONFIG_VIRTIO_VSOCKETS_COMMON=y
CONFIG_NET=y
CONFIG_UNIX=y
CONFIG_INET=y
CONFIG_PACKET=y
CONFIG_EXT4_FS=y
CONFIG_FUSE_FS=y
CONFIG_TMPFS=y
CONFIG_PROC_FS=y
CONFIG_SYSFS=y
CONFIG_OVERLAY_FS=y
CONFIG_BINFMT_ELF=y
CONFIG_BINFMT_SCRIPT=y
CONFIG_NAMESPACES=y
CONFIG_PID_NS=y
CONFIG_IPC_NS=y
CONFIG_UTS_NS=y
CONFIG_USER_NS=y
CONFIG_NET_NS=y
CONFIG_CGROUPS=y
# Disabled bloat for fast cold boot
# CONFIG_SECURITY_SELINUX is not set
# CONFIG_ACPI is not set
# CONFIG_SCSI is not set
# CONFIG_IOMMU_SUPPORT is not set
# CONFIG_USB_SUPPORT is not set
# CONFIG_SOUND is not set
# CONFIG_DRM is not set
# CONFIG_DEBUG_INFO is not set
# CONFIG_KPROBES is not set
CFG

make -C "$SRC" olddefconfig
echo "3. Building vmlinux with $(nproc) cores..."
make -C "$SRC" -j"$(nproc)" vmlinux
cp "$SRC/vmlinux" "$OUT"
ls -lh "$OUT"
echo "ok: minimal FUSE-enabled Firecracker kernel written to $OUT"
