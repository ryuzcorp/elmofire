# elmofire

Headless-first PaaS written in [Blood](https://blood-lang.org/), powered by [BLADE](https://github.com/ryuzcorp/blade) (`blade.worker`, `blade.artifact`, `blade.oidc`) and [bxum](https://github.com/ryuzcorp/bxum) (`bxum`, `bxum.inertia`), exposing an HTTP API compatible with the [`void`](https://void.cloud/reference/api) CLI (`VOID_API_URL`).

Minimal browser auth & CLI approval pages are built with [Ilha](https://ilha.build) (`@ilha/inertia`), [`coatx`](https://ryuzcorp.com/coatx), and [`@ilha/ui-sdk`](https://github.com/ilhajs/ilha/tree/main/packages/ui-sdk) — implementing **Passkey (1st factor) + Email OTP (2nd factor)** authentication.

See [SPEC.md](./SPEC.md) for the full architecture and API specification.

## Workspace Packages

| Package | Directory | Role |
|---|---|---|
| `elmo.core` | `pkg/core` | Void Platform error envelope, discovery schema, capability flags, ID/slug validators |
| `elmo.db` | `pkg/db` | Control-plane SQLite (`bsqlite` / `$D1`) schema records, migrations & repository state |
| `elmo.artifacts` | `pkg/artifacts` | Content-addressed Worker module, asset segment & release storage on `blade.artifact` |
| `elmo.auth` | `pkg/auth` | WebAuthn Passkey (P-256 via `blade.oidc`), 6-digit Email OTP, OAuth2 & `DeployIdentity` |
| `elmo.ui` | `pkg/ui` | Minimal `bxum.inertia` v3 routes for bootstrap, login, register, CLI approve & invites |
| `elmo.coordinators` | `pkg/coordinators` | Blood Durable Objects (`AuthChallengeStore`, `CronScheduler`, `UsageCounter`, `BuildManager`, `ProjectSecret`, `ManagedWorkflowControl`) |
| `elmo.edge` | `pkg/edge` | Multi-tenant `Host` resolution (prod, preview, custom domains) & Zero Trust gates |
| `elmo.proxy` | `pkg/proxy` | Tenant AI proxy, ISR cache revalidation & `blade.oidc` federated call helpers |
| `elmo.tail` | `pkg/tail` | BLADE tail trace ingestion, runtime logs & HTTP request summaries |
| `elmo.email` | `pkg/email` | Transactional Email OTP templates, destination verification & inbound routing |
| `elmo.builder` | `pkg/builder` | Jailed (`bwrap`) remote GitHub build job definitions & webhook verification |
| `elmo.api` | `pkg/api` | Void Platform HTTP API router (`/.well-known/void-platform`, `/auth/*`, `/oauth/*`, `/projects/*`, `/internal/*`) |
| `elmo.worker` | `pkg/worker` | BLADE Blood Worker entrypoint (`wrangler.json`) running `elmo.api` + `elmo.coordinators` |
| `elmo.cli` | `pkg/cli` | Native `elmo` operator CLI (`serve`, `info`, `doctor`) running on `bxum.server` |

## Install `elmo` CLI

Download the release archive for your architecture (`linux-amd64` or `linux-arm64`) from GitHub Releases, verify `SHA256SUMS`, and install:

```sh
tar -xzf elmo-<version>-linux-amd64.tar.gz
sudo install -m 0755 elmo /usr/local/bin/elmo
elmo --version
elmo doctor
```

Operating a local instance (required secrets fail closed when unset):

```sh
export ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)"
export ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)"
ELMO_UI_DIR="$PWD/ui" elmo serve
```

CLI commands: `elmo serve` (default), `elmo info`, `elmo doctor`, `elmo version`, `elmo help`.

## Docker

Built with [mise's Docker cookbook](https://mise.jdx.dev/mise-cookbook/docker.html) pattern (`ghcr.io/jdx/mise` binary copy + multi-stage runtime with `blade`):

```sh
export ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)"
export ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)"
docker compose up --build
```

## Quick Start

```sh
# 1. Build the minimal Inertia UI (@ilha/inertia + coatx + @ilha/ui-sdk)
(cd ui && nub install && nub run build)

# 2. Check & test all Blood packages
blood pkg lock
blood check
blood test

# 3a. Run standalone native control plane on bxum.server (:8787)
ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)" \
ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)" \
blood run elmo.cli.main -- serve

# 3b. Or run as a Blood Worker + Durable Object cells on BLADE
blade serve .

# 4. Point the void CLI at elmofire
VOID_API_URL=http://127.0.0.1:8787 npx void connect http://127.0.0.1:8787
```

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).
