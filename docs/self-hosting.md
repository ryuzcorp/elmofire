---
title: Self-Hosting
label: Self-Hosting
description: Deploy Elmofire on a Linux VM, bare metal, or Docker with wildcard routing, verified kernel releases, and backups.
group: CI & Operations
order: 90
---

Run Elmofire on a single Linux VM, homelab box, or bare-metal server. You need one wildcard DNS record (`*.yourdomain.com`) and optionally `/dev/kvm` if you run Firecracker containers or microVM CI builds.

## Environment variables

### Control plane & security

| Variable | Default | Purpose |
| --- | --- | --- |
| `ELMO_INTERNAL_SECRET` | *(required)* | HMAC-signs upload URLs and guards `/internal/*` (including auto-drain CI) |
| `ELMO_BOOTSTRAP_SECRET` | *(required)* | Gates the one-time `/auth/bootstrap` owner claim |
| `ELMO_SECRET_KEY` | *(recommended)* | Persistent 32-byte key for AES-256-GCM sealing of project secrets |
| `ELMO_INVITE_ONLY` | `false` | Restricts registration and OTP sends to invited or allowlisted emails |
| `ELMO_ALLOWED_EMAILS` | *(empty)* | Comma-separated email allowlist when `ELMO_INVITE_ONLY=true` |
| `ELMO_MCP_ENABLED` | `false` | Opt-in flag enabling `/mcp`, RFC 9728 metadata, and `POST /oauth/register` |
| `ELMO_API_URL` | `http://127.0.0.1:8787` | Public control-plane origin (e.g. `https://api.elmofire.com`) |
| `ELMO_APP_DOMAIN` | `apps.elmo.localhost` | Wildcard tenant domain (e.g. `elmofire.com`) |
| `ELMO_PORT` | `8787` | Loopback HTTP listen port |
| `ELMO_DATA_DIR` | `data` | SQLite control DB, artifact blobs, build logs, and runtime state |
| `ELMO_UI_DIR` | `ui` | Directory containing `dist/client` |
| `ELMO_BLADE_BIN` | `/usr/local/bin/blade` | Path to the `blade` runtime binary |

### Containers & CI sandboxes

| Variable | Default | Purpose |
| --- | --- | --- |
| `ELMO_FIRECRACKER_BIN` | `/usr/local/bin/firecracker` | Path to the Firecracker VMM binary |
| `ELMO_CONTAINER_KERNEL` | *(empty)* | Path to `vmlinux-6.6.75-x86_64` (FUSE-enabled guest kernel) |
| `ELMO_CONTAINER_INIT` | *(empty)* | Optional path to static `-march=x86-64` `blade-init` guest PID 1 |
| `ELMO_MAX_CONTAINERS` | `4` | Max Firecracker microVMs per project |
| `ELMO_GLOBAL_MAX_CONTAINERS` | `16` | Global microVM ceiling reported by `/containers/metrics` |
| `ELMO_CONTAINER_MEM_MIB` | `256` | Default guest RAM budget per microVM (MiB) |
| `ELMO_CONTAINER_VCPUS` | `1` | Default guest vCPU count per microVM |
| `ELMO_BUILD_SANDBOX` | `bwrap` | Remote CI sandbox: `bwrap` or `firecracker` |
| `ELMO_BUILD_ROOTFS` | *(empty)* | Reusable `1024M` `ext4` CI rootfs built via `scripts/build-ci-rootfs.sh` |
| `ELMO_BUILD_CACHE_DIR` | *(empty)* | Optional host directory mounted as `npm_config_cache` for `bwrap` builds |
| `ELMO_BUILD_CACHE_DISK` | *(empty)* | Optional ext4 disk image attached read-write at `/dev/vdc` (`/tmp/npm-cache`) for Firecracker CI builds (serialized with non-blocking `flock`) |
| `ELMO_GITHUB_TOKEN` | *(empty)* | Optional fine-grained GitHub token for private repo clones & `elmofire/ci` commit statuses |

## Configure wildcard routing

Forward `api.yourdomain.com` and `*.yourdomain.com` to `127.0.0.1:8787` using Cloudflare Tunnel, Caddy, or Nginx with WebSocket upgrades enabled. Elmofire routes hosts automatically:

- `api.yourdomain.com` → Control plane API and auth UI
- `<project>.yourdomain.com` → Active production deployment
- `<branch>.<project>.yourdomain.com` → Branch preview deployment
- Verified custom domains → Direct `Host` header lookup (HTTP and DNS TXT DCV)

## Verify host readiness

Run `elmo doctor` after configuring your environment:

```sh
elmo doctor
```

It validates `blade`, `bubblewrap`, `/dev/kvm`, `firecracker`, the guest kernel, UI assets, SQLite path, invite-only mode, and required secrets without leaking secret values.

## Day-2 operations

- **Zero-config VPS bootstrap:** On a fresh Linux KVM server, run `curl -fsSL https://elmofire.com/install.sh | sudo bash -s -- --domain apps.example.com --caddy` (source: `scripts/setup-vps.sh`).
- **Deploy releases fast:** Run `./scripts/deploy-prod.sh v0.1.25 --with-kernel --with-blade v0.1.0-beta.29` to download the release archive, `vmlinux-6.6.75-x86_64`, `blade`, and `blade-init`, verify SHA-256 checksums, atomically swap `bin/elmo` and `ui/dist/client`, restart `elmo`, and probe health. Pass `--local` to build on your workstation instead.
- **CI build management & live logs:** Run `elmo builds list <project>`, `elmo builds drain <project>`, `elmo builds cancel <project> <build-id>`, and `elmo builds logs <project> <build-id> --follow` (resumes via `Last-Event-ID`). GitHub pushes auto-drain via `/internal/builds/drain` when `ELMO_INTERNAL_SECRET` is configured.
- **Reclaim disk space:** Run `elmo gc --dry-run` to preview unreferenced artifact blobs and stale build directories, then `elmo gc` to remove them.
- **Watch container headroom:** Poll authenticated `GET /containers/metrics` for active VM count, RSS usage, available host RAM, and load average.
- **Run backups:** Use `elmo backup create` / `elmo backup restore <file>` or `scripts/backup-db.sh`. Supports off-box sync via `ELMO_BACKUP_REMOTE` (`r2:bucket` or `s3://bucket/prefix`) encrypted with `ELMO_BACKUP_AGE_RECIPIENT` (`age`) or `ELMO_SECRET_KEY` (AES-256-CBC PBKDF2).

## Build a headless PaaS

Because Elmofire exposes a full Void-compatible HTTP API with zero mandatory dashboard coupling, you can embed it as the backend for your own developer portal, agent platform, or internal PaaS.

## Next steps

- Review fail-closed defaults in the [Security Model](security.md).
- Tune Firecracker VMs in [Containers on Firecracker](containers.md).
- Automate deployments with [CI Builds & Logs](ci-builds.md).
