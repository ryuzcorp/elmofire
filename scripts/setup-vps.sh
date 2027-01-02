#!/usr/bin/env bash
# Zero-config VPS bootstrap for Elmofire (self-hosted PaaS + Firecracker microVMs).
# Idempotent: safe to re-run without overwriting existing secrets or data.
#
# Usage:
#   sudo ./scripts/setup-vps.sh --domain elmofire.example.com [--user ryuz] [--caddy | --cloudflared]
set -euo pipefail

DOMAIN=""
SERVICE_USER="${SUDO_USER:-$(id -un)}"
INSTALL_DIR="/opt/elmo"
DATA_DIR="/var/lib/elmo"
ENV_FILE="/etc/elmo.env"
PORT="8787"
TLS_MODE="none"
ELMO_TAG=""
BLADE_TAG=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain) shift; DOMAIN="${1:?--domain requires a value}" ;;
    --user) shift; SERVICE_USER="${1:?--user requires a value}" ;;
    --dir) shift; INSTALL_DIR="${1:?--dir requires a value}" ;;
    --data-dir) shift; DATA_DIR="${1:?--data-dir requires a value}" ;;
    --port) shift; PORT="${1:?--port requires a value}" ;;
    --elmo-tag) shift; ELMO_TAG="${1:?--elmo-tag requires a tag}" ;;
    --blade-tag) shift; BLADE_TAG="${1:?--blade-tag requires a tag}" ;;
    --caddy) TLS_MODE="caddy" ;;
    --cloudflared) TLS_MODE="cloudflared" ;;
    -h|--help)
      echo "Usage: sudo $0 --domain <example.com> [--user ryuz] [--caddy | --cloudflared] [--elmo-tag vX.Y.Z] [--blade-tag vX.Y.Z]"
      exit 0
      ;;
    *) echo "error: unknown flag $1" >&2; exit 1 ;;
  esac
  shift
done

if [[ -z "$DOMAIN" ]]; then
  echo "error: --domain <example.com> is required" >&2
  exit 1
fi

ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|amd64) ARCH_LABEL="amd64" ;;
  aarch64|arm64) ARCH_LABEL="arm64" ;;
  *) echo "error: unsupported architecture: $ARCH" >&2; exit 1 ;;
esac

if [[ "$(id -u)" -ne 0 ]]; then
  echo "error: run with sudo / as root" >&2
  exit 1
fi

echo "==> Preparing directories under ${INSTALL_DIR} and ${DATA_DIR}..."
install -d -m 0755 -o "$SERVICE_USER" -g "$SERVICE_USER" "$INSTALL_DIR" "$INSTALL_DIR/bin" "$INSTALL_DIR/ui/dist" "$INSTALL_DIR/scripts"
install -d -m 0750 -o "$SERVICE_USER" -g "$SERVICE_USER" "$DATA_DIR" "$DATA_DIR/containers" "$DATA_DIR/backups" "$DATA_DIR/sandboxes"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

latest_tag() {
  local repo="$1"
  curl -fsSL "https://api.github.com/repos/${repo}/releases/latest" | python3 -c "import json,sys; print(json.load(sys.stdin)['tag_name'])"
}

if [[ -z "$ELMO_TAG" ]]; then
  ELMO_TAG="$(latest_tag ryuzcorp/elmofire)"
fi
if [[ -z "$BLADE_TAG" ]]; then
  BLADE_TAG="$(curl -fsSL "https://api.github.com/repos/ryuzcorp/blade/releases" | python3 -c "import json,sys; print(json.load(sys.stdin)[0]['tag_name'])")"
fi

ELMO_VER="${ELMO_TAG#v}"
BLADE_VER="${BLADE_TAG#v}"

echo "==> Downloading Elmofire ${ELMO_TAG} (linux-${ARCH_LABEL})..."
ELMO_ARCHIVE="elmo-${ELMO_VER}-linux-${ARCH_LABEL}.tar.gz"
curl -fsSL -o "$STAGE/$ELMO_ARCHIVE" "https://github.com/ryuzcorp/elmofire/releases/download/${ELMO_TAG}/${ELMO_ARCHIVE}"
curl -fsSL -o "$STAGE/elmo.SHA256SUMS" "https://github.com/ryuzcorp/elmofire/releases/download/${ELMO_TAG}/SHA256SUMS"
(cd "$STAGE" && grep " ${ELMO_ARCHIVE}\$" elmo.SHA256SUMS | sha256sum -c -)
tar -xzf "$STAGE/$ELMO_ARCHIVE" -C "$STAGE"
install -m 0755 -o "$SERVICE_USER" -g "$SERVICE_USER" "$STAGE/elmo" "$INSTALL_DIR/bin/elmo"
rm -rf "$INSTALL_DIR/ui/dist/client"
cp -r "$STAGE/ui/dist/client" "$INSTALL_DIR/ui/dist/client"
chown -R "$SERVICE_USER:$SERVICE_USER" "$INSTALL_DIR/ui"

if [[ "$ARCH_LABEL" == "amd64" ]]; then
  KERNEL_ASSET="vmlinux-6.6.75-x86_64"
  if grep -q " ${KERNEL_ASSET}\$" "$STAGE/elmo.SHA256SUMS" && [[ ! -s "$DATA_DIR/containers/vmlinux" ]]; then
    echo "==> Downloading FUSE-enabled Firecracker kernel (${KERNEL_ASSET})..."
    curl -fsSL -o "$STAGE/$KERNEL_ASSET" "https://github.com/ryuzcorp/elmofire/releases/download/${ELMO_TAG}/${KERNEL_ASSET}"
    (cd "$STAGE" && grep " ${KERNEL_ASSET}\$" elmo.SHA256SUMS | sha256sum -c -)
    install -m 0644 -o "$SERVICE_USER" -g "$SERVICE_USER" "$STAGE/$KERNEL_ASSET" "$DATA_DIR/containers/vmlinux"
  fi
fi

echo "==> Downloading Blade ${BLADE_TAG} & blade-init (linux-${ARCH_LABEL})..."
BLADE_ARCHIVE="blade-${BLADE_VER}-linux-${ARCH_LABEL}.tar.gz"
BINIT_ASSET="blade-init-${BLADE_VER}-linux-${ARCH_LABEL}"
curl -fsSL -o "$STAGE/$BLADE_ARCHIVE" "https://github.com/ryuzcorp/blade/releases/download/${BLADE_TAG}/${BLADE_ARCHIVE}"
curl -fsSL -o "$STAGE/blade.SHA256SUMS" "https://github.com/ryuzcorp/blade/releases/download/${BLADE_TAG}/SHA256SUMS"
(cd "$STAGE" && grep " ${BLADE_ARCHIVE}\$" blade.SHA256SUMS | sha256sum -c -)
mkdir -p "$STAGE/blade"
tar -xzf "$STAGE/$BLADE_ARCHIVE" -C "$STAGE/blade"
install -m 0755 "$STAGE/blade/blade" /usr/local/bin/blade
if grep -q " ${BINIT_ASSET}\$" "$STAGE/blade.SHA256SUMS"; then
  curl -fsSL -o "$STAGE/$BINIT_ASSET" "https://github.com/ryuzcorp/blade/releases/download/${BLADE_TAG}/${BINIT_ASSET}"
  (cd "$STAGE" && grep " ${BINIT_ASSET}\$" blade.SHA256SUMS | sha256sum -c -)
  install -m 0755 "$STAGE/$BINIT_ASSET" /usr/local/bin/blade-init
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "==> Creating fail-closed ${ENV_FILE} (mode 0600, secrets not printed)..."
  SECRET_KEY="$(openssl rand -hex 32)"
  INTERNAL_SECRET="$(openssl rand -hex 32)"
  BOOTSTRAP_SECRET="$(openssl rand -hex 24)"
  umask 077
  cat > "$ENV_FILE" <<EOF
ELMO_PORT=${PORT}
ELMO_DATA_DIR=${DATA_DIR}
ELMO_UI_DIR=${INSTALL_DIR}/ui
ELMO_API_URL=https://api.${DOMAIN}
ELMO_PROXY_URL=https://${DOMAIN}
ELMO_APP_DOMAIN=${DOMAIN}
ELMO_INVITE_ONLY=true
# Opt-in MCP Streamable HTTP server (/mcp + RFC 9728 + RFC 7591 DCR)
# ELMO_MCP_ENABLED=true
ELMO_SECRET_KEY=${SECRET_KEY}
ELMO_INTERNAL_SECRET=${INTERNAL_SECRET}
ELMO_BOOTSTRAP_SECRET=${BOOTSTRAP_SECRET}
ELMO_BLADE_BIN=/usr/local/bin/blade
ELMO_FIRECRACKER_BIN=/usr/local/bin/firecracker
ELMO_CONTAINER_KERNEL=${DATA_DIR}/containers/vmlinux
ELMO_CONTAINER_INIT=/usr/local/bin/blade-init
ELMO_BUILD_SANDBOX=firecracker
ELMO_BUILD_ROOTFS=${DATA_DIR}/containers/ci-rootfs.ext4
ELMO_BUILD_CACHE_DISK=${DATA_DIR}/containers/ci-cache.ext4
ELMO_MAX_CONTAINERS=4
ELMO_GLOBAL_MAX_CONTAINERS=16
EOF
  chmod 0600 "$ENV_FILE"
  chown "$SERVICE_USER:$SERVICE_USER" "$ENV_FILE"
fi

echo "==> Installing systemd unit (elmo.service + sbin PATH drop-in)..."
cat > /etc/systemd/system/elmo.service <<EOF
[Unit]
Description=Elmofire self-hosted PaaS
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${INSTALL_DIR}/bin/elmo serve
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

mkdir -p /etc/systemd/system/elmo.service.d
cat > /etc/systemd/system/elmo.service.d/path.conf <<EOF
[Service]
Environment="PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
EOF

if [[ -f "$(dirname "$0")/backup-db.sh" ]]; then
  install -m 0755 -o "$SERVICE_USER" -g "$SERVICE_USER" "$(dirname "$0")/backup-db.sh" "$INSTALL_DIR/scripts/backup-db.sh"
  cat > /etc/systemd/system/elmo-backup.service <<EOF
[Unit]
Description=Elmofire nightly SQLite backup

[Service]
Type=oneshot
User=${SERVICE_USER}
EnvironmentFile=${ENV_FILE}
ExecStart=${INSTALL_DIR}/scripts/backup-db.sh ${DATA_DIR}/control.sqlite ${DATA_DIR}/backups
EOF
  cat > /etc/systemd/system/elmo-backup.timer <<EOF
[Unit]
Description=Run Elmofire SQLite backup nightly

[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl enable --now elmo-backup.timer
fi

if [[ "$TLS_MODE" == "caddy" ]]; then
  echo "==> Writing Caddy wildcard TLS template to /etc/caddy/Caddyfile.elmo.example..."
  mkdir -p /etc/caddy
  cat > /etc/caddy/Caddyfile.elmo.example <<EOF
api.${DOMAIN}, ${DOMAIN}, *.${DOMAIN} {
    reverse_proxy 127.0.0.1:${PORT}
}
EOF
elif [[ "$TLS_MODE" == "cloudflared" ]]; then
  echo "==> Writing cloudflared ingress template to /etc/cloudflared/config.elmo.example.yml..."
  mkdir -p /etc/cloudflared
  cat > /etc/cloudflared/config.elmo.example.yml <<EOF
ingress:
  - hostname: api.${DOMAIN}
    service: http://127.0.0.1:${PORT}
  - hostname: "*.${DOMAIN}"
    service: http://127.0.0.1:${PORT}
  - service: http_status:404
EOF
fi

systemctl daemon-reload
systemctl enable --now elmo.service
sleep 2
systemctl is-active elmo.service
echo "ok: Elmofire installed and running on 127.0.0.1:${PORT} (env: ${ENV_FILE}, secrets kept private)."
echo "next: run '${INSTALL_DIR}/bin/elmo doctor' to verify /dev/kvm, firecracker, kernel, and rootfs."
