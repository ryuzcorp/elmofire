---
title: Getting Started
description: Install Elmofire, configure required secrets, and deploy your first Worker with the stock void CLI.
group: Start
order: 1
---

Elmofire runs a Void-compatible edge PaaS in a single native binary (`elmo`) written in Blood. You get the control plane, SQLite metadata store, content-addressed artifact storage, WebSocket relay, and wildcard tenant proxy with no external database or Docker daemon.

## 1. Install `elmo`

Install the prebuilt Linux binary (`amd64` or `arm64`) with [mise](https://mise.jdx.dev):

```sh
mise use -g github:ryuzcorp/elmofire
```

Prefer containers for the control plane? Run the multi-arch image from GHCR:

```sh
docker run --rm -p 127.0.0.1:8787:8787 \
  -e ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)" \
  -e ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)" \
  -e ELMO_SECRET_KEY="$(openssl rand -hex 32)" \
  -v elmo-data:/data \
  ghcr.io/ryuzcorp/elmofire:latest
```

## 2. Configure required secrets

Elmofire fails closed when required secrets are unset. Generate and export them before you start the server:

```sh
export ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)"
export ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)"
export ELMO_SECRET_KEY="$(openssl rand -hex 32)"
```

- `ELMO_INTERNAL_SECRET` signs artifact upload URLs and authenticates `/internal/*` routes (including automatic CI build draining).
- `ELMO_BOOTSTRAP_SECRET` protects the one-time owner claim at `/auth/bootstrap`.
- `ELMO_SECRET_KEY` seals project secrets at rest with AES-256-GCM across restarts.

## 3. Check your environment

Run `elmo doctor` to verify Blade, `bubblewrap`, KVM, Firecracker, the guest kernel, and secret configuration. It prints booleans only — never secret values:

```sh
elmo doctor
```

## 4. Start the control plane

```sh
elmo serve
```

By default, `elmo serve` listens on `127.0.0.1:8787`, runs SQLite migrations, hydrates persisted state and builds, and stores files in `./data`.

## 5. Connect the stock `void` CLI

Point the unmodified `void@1.22.0` CLI at your instance:

```sh
export VOID_API_URL=http://127.0.0.1:8787
npx void connect http://127.0.0.1:8787
```

Open `/auth/bootstrap` in your browser, enter your bootstrap secret, and enroll your owner passkey. Then verify your session from the terminal:

```sh
npx void auth status
npx void project list
```

## Next steps

- Explore the [Cloudflare Worker APIs](worker-apis.md) running on Blade.
- Boot hardware-isolated [Containers on Firecracker](containers.md).
- Run [`@cloudflare/computer` agent computers](agent-computers.md) with real `/dev/fuse` and host-scoped egress secrets.
- Wire automatic [CI builds and live SSE logs](ci-builds.md).
- Harden your deployment with the [Security Model](security.md) and [Self-Hosting](self-hosting.md) guides.
