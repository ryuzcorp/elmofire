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

## Headless PaaS usage

Because Elmofire exposes a complete, documented Void-compatible HTTP API, you can also run it purely as a headless backend and build your own customer-facing dashboard, billing, or internal developer portal on top of it.
