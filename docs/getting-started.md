---
title: Quickstart
label: Quickstart
description: Install Elmofire, claim your owner passkey, and connect the void CLI in under five minutes.
group: Get started
order: 10
---

Elmofire runs Cloudflare Workers, Durable Objects, SQLite/D1, KV, R2, and Firecracker microVM sandboxes in a single native binary (`elmo`). You get the control plane, artifact store, WebSocket relay, and wildcard edge proxy with no external database or Docker daemon.

## Choose your path

| Goal | Recommended setup |
| --- | --- |
| **Try locally** | Install `elmo` with [mise](https://mise.jdx.dev) and run `elmo serve` on `127.0.0.1:8787`. |
| **Run on a Linux KVM VPS** | Bootstrap systemd, Caddy TLS, `blade`, and the Firecracker kernel in one command. |
| **Run the control plane in Docker** | Start `ghcr.io/ryuzcorp/elmofire:latest` with your secrets and a `/data` volume. |

## 1. Install `elmo`

Install the prebuilt Linux binary (`amd64` or `arm64`) with [mise](https://mise.jdx.dev):

```sh
mise use -g github:ryuzcorp/elmofire
```

On a fresh Linux KVM VPS, bootstrap the full production stack (including `blade`, the FUSE-enabled Firecracker kernel, systemd, and Caddy TLS) instead:

```sh
curl -fsSL https://elmofire.com/install.sh | sudo bash -s -- --domain apps.example.com --caddy
```

Prefer Docker for the control plane? Run the multi-arch image from GHCR:

```sh
docker run --rm -p 127.0.0.1:8787:8787 \
  -e ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)" \
  -e ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)" \
  -e ELMO_SECRET_KEY="$(openssl rand -hex 32)" \
  -v elmo-data:/data \
  ghcr.io/ryuzcorp/elmofire:latest
```

> [!TIP]
> If you used the VPS bootstrap script, skip straight to [step 5](#5-connect-the-void-cli) using `https://api.apps.example.com`.

## 2. Export required secrets

Generate and export three secrets before you start the server:

```sh
export ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)"
export ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)"
export ELMO_SECRET_KEY="$(openssl rand -hex 32)"
```

| Variable | Purpose |
| --- | --- |
| `ELMO_INTERNAL_SECRET` | Signs artifact upload URLs and authenticates `/internal/*` routes (including auto-drain CI). |
| `ELMO_BOOTSTRAP_SECRET` | Protects the one-time owner claim at `/auth/bootstrap`. |
| `ELMO_SECRET_KEY` | Seals project secrets at rest with AES-256-GCM across restarts. |

> [!IMPORTANT]
> Elmofire fails closed when `ELMO_INTERNAL_SECRET` or `ELMO_BOOTSTRAP_SECRET` is unset. Store them in your service environment before exposing the server.

## 3. Check your host

Verify Blade, `bubblewrap`, `/dev/kvm`, Firecracker, the guest kernel, and secret flags with `elmo doctor`:

```sh
elmo doctor
```

`elmo doctor` prints booleans only — it never logs secret values.

## 4. Start the control plane

```sh
elmo serve
```

By default, `elmo serve` listens on `127.0.0.1:8787`, runs SQLite migrations, hydrates persisted state, and stores files in `./data`.

## 5. Connect the `void` CLI

Point the unmodified stock `void@1.22.0` CLI at your instance:

```sh
export VOID_API_URL=http://127.0.0.1:8787
npx void connect http://127.0.0.1:8787
```

Open `/auth/bootstrap` in your browser, paste `ELMO_BOOTSTRAP_SECRET`, and enroll your owner passkey. Then verify your session:

```sh
npx void auth status
npx void project list
```

## 6. Deploy your first Worker

From any Worker project directory with a `wrangler.json` or Void config:

```sh
npx void link
npx void deploy
```

Elmofire stores the bundle as a content-addressed blob, starts an isolated `blade serve` process, and routes `<project>.apps.elmo.localhost` (or your configured wildcard domain) to it.

## Optional: connect an AI coding agent

Enable the built-in OAuth 2.1 MCP server with `ELMO_MCP_ENABLED=true`, then connect Claude Code:

```sh
claude mcp add --transport http elmofire https://api.elmofire.com/mcp
```

See [MCP Server](mcp.md) for all 28 tools, scopes, resources, and prompts.

## Next steps

- Run daily workflows and passkey teams with [CLI & Teams](void-cli.md).
- Connect Claude Code, Cursor, or VS Code via the [MCP Server](mcp.md).
- Spawn Firecracker microVMs with [`void/sandbox`](sandboxes.md) or [`ctx.container`](containers.md).
- Run [`@cloudflare/computer`](agent-computers.md) workspaces with `/dev/fuse` and host-scoped egress secrets.
- Automate GitHub pushes with [CI Builds & Logs](ci-builds.md).
- Harden production deployments with [Self-Hosting](self-hosting.md) and the [Security Model](security.md).
