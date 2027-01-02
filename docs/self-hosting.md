---
title: Self-Hosting
description: Run Elmofire in production on a Linux VM, bare metal, or Docker with wildcard *.domain routing.
group: Operations
order: 6
---

Elmofire is built to run comfortably on a single Linux VM, homelab server, or bare-metal host with wildcard routing (`*.yourdomain.com`).

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `ELMO_INTERNAL_SECRET` | *(required)* | HMAC-signs upload URLs and guards `/internal/*` |
| `ELMO_BOOTSTRAP_SECRET` | *(required)* | Gates initial owner bootstrap |
| `ELMO_INVITE_ONLY` | `false` | Set to `true` to lock new account registration to invited or allowlisted emails |
| `ELMO_ALLOWED_EMAILS` | *(empty)* | Optional comma-separated email allowlist when `ELMO_INVITE_ONLY=true` |
| `ELMO_API_URL` | `http://127.0.0.1:8787` | Public control-plane origin (e.g. `https://api.elmofire.com`) |
| `ELMO_APP_DOMAIN` | `apps.elmo.localhost` | Wildcard tenant domain (e.g. `elmofire.com`) |
| `ELMO_PORT` | `8787` | Listen port on `127.0.0.1` |
| `ELMO_DATA_DIR` | `data` | Control DB, content-addressed artifacts, and BLADE runtime state |
| `ELMO_UI_DIR` | `ui` | Directory containing `dist/client` |
| `ELMO_BLADE_BIN` | `/usr/local/bin/blade` | Path to the `blade` runtime binary |
| `ELMO_BUILD_SANDBOX` | `bwrap` | Remote CI sandbox: `bwrap` (default) or `firecracker` |
| `ELMO_BUILD_ROOTFS` | *(empty)* | Reusable ext4 CI rootfs (built via `scripts/build-ci-rootfs.sh`) when `ELMO_BUILD_SANDBOX=firecracker` |
| `ELMO_MAX_CONTAINERS` | `4` | Max Firecracker microVMs per project |
| `ELMO_GLOBAL_MAX_CONTAINERS` | `16` | Global microVM ceiling reported by `/containers/metrics` |
| `ELMO_CONTAINER_MEM_MIB` | `256` | Guest RAM budget per microVM (MiB) |
| `ELMO_CONTAINER_VCPUS` | `1` | Guest vCPU count per microVM |

## Wildcard routing & reverse proxy

Point `api.yourdomain.com` and `*.yourdomain.com` at `127.0.0.1:8787` via Cloudflare Tunnel, Caddy, or Nginx with WebSocket upgrade support enabled.

Elmofire automatically resolves:

- `api.yourdomain.com` → Control plane API and auth UI
- `<project>.yourdomain.com` → Production deployment
- `<branch>.<project>.yourdomain.com` → Preview deployment
- Custom verified domains → Mapped directly via `Host` header

## Health verification

Run `elmo doctor` on your host to check all runtime dependencies, file permissions, `blade`, `bubblewrap`, Firecracker/KVM, and secret presence without printing any secret values:

```sh
elmo doctor
```

## Operations

- **Fast production deploys:** `./scripts/deploy-prod.sh v0.1.8 --with-kernel` downloads the latest signed GitHub release tarball and `vmlinux-6.6.75-x86_64` kernel asset (SHA-256 verified), atomically replaces `bin/elmo` and `ui/dist/client`, restarts `elmo`, and probes health.
- **CI build management & live logs:** `elmo builds list <project>`, `elmo builds drain <project>`, and `elmo builds logs <project> <build-id> --follow` (resumes via `Last-Event-ID`). GitHub pushes also auto-drain via `/internal/builds/drain` when `ELMO_INTERNAL_SECRET` is configured.
- **Artifact garbage collection:** Run `elmo gc --dry-run` (or `elmo gc`) to reclaim unreferenced blobs and stale remote build directories.
- **Encrypted off-box backups:** `scripts/backup-db.sh` supports optional off-box sync via `ELMO_BACKUP_REMOTE` (`r2:bucket` with `rclone` or `s3://bucket/prefix` with AWS CLI) and client-side encryption via `ELMO_BACKUP_AGE_RECIPIENT` (`age`).

## Headless PaaS usage

Because Elmofire exposes a complete, documented Void-compatible HTTP API, you can also run it purely as a headless backend and build your own customer-facing dashboard, billing, or internal developer portal on top of it.
