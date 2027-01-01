<div align="center">

# Elmofire

**A headless-first, Void-compatible PaaS written in Blood.**

[Get started](#get-started) · [Docker](#docker) · [Security](#security) · [Packages](#packages) · [Spec](SPEC.md)

</div>

> [!WARNING]
> **Elmofire is early pre-1.0 software and will change quickly.**
> Set `ELMO_INTERNAL_SECRET` and `ELMO_BOOTSTRAP_SECRET` before exposing an instance — both fail closed when unset.

Elmofire runs Workers, Durable Objects, SQLite/D1, KV, R2, and static assets on [BLADE](https://github.com/ryuzcorp/blade) behind a [bxum](https://github.com/ryuzcorp/bxum) control plane compatible with the [`void`](https://void.cloud/reference/api) CLI (`VOID_API_URL`).

- **Single native CLI.** `elmo` hosts the control plane, tenant proxy, SQLite migrations, and WebSocket relay on `bxum.server`.
- **Passkey-first auth.** WebAuthn passkeys (P-256) with Email OTP enrollment/recovery, persistent `bxum.auth` sessions, and manual CLI token approval for cross-machine logins.
- **Wildcard tenant routing.** Resolves `*.apps.elmo.localhost` (or your own `*.domain`) across production, preview, and custom domains with static asset passthrough.
- **Real BLADE runtime.** Spawns per-project `blade serve` instances with `--trust-proxy`, sealed DB-backed secrets synced to `0600` files, and automatic restarts on secret updates.
- **Fail-closed security.** Unsigned or empty-secret artifact uploads, internal routes, and initial owner bootstrap are rejected whenever their required secrets are missing.
- **Minimal UI.** Auth and CLI-approval pages built with [Ilha](https://ilha.build) (`@ilha/inertia`), `coatx`, and `@ilha/ui-sdk`.

## Get started

Install the `elmo` CLI with [mise](https://mise.jdx.dev):

```sh
mise use -g github:ryuzcorp/elmofire
```

Start a local instance with required secrets set:

```sh
export ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)"
export ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)"

elmo doctor
elmo serve
```

Point the `void` CLI at your local control plane:

```sh
VOID_API_URL=http://127.0.0.1:8787 npx void connect http://127.0.0.1:8787
```

| Platform | Release archive | Needs |
|---|---|---|
| Linux x86-64 | `elmo-<version>-linux-amd64.tar.gz` | glibc 2.39+, `bubblewrap` (for BLADE) |
| Linux arm64 | `elmo-<version>-linux-arm64.tar.gz` | glibc 2.39+, `bubblewrap` (for BLADE) |

### Manual binary install

Download an archive from [GitHub Releases](https://github.com/ryuzcorp/elmofire/releases), verify `SHA256SUMS`, and install:

```sh
sha256sum -c SHA256SUMS --ignore-missing
tar -xzf elmo-<version>-linux-amd64.tar.gz
sudo install -m 0755 elmo /usr/local/bin/elmo
```

The archive also includes `ui/dist/client`; pass `ELMO_UI_DIR` to point `elmo serve` at the extracted `ui/` directory if running outside a checkout.

## CLI

| Command | Purpose |
|---|---|
| `elmo serve` | Start the control plane and tenant proxy on `127.0.0.1:$ELMO_PORT` (default) |
| `elmo info` | Print the Void Platform discovery document (JSON) |
| `elmo doctor` | Check runtime files, `blade`, `bubblewrap`, and required secret presence |
| `elmo version` | Print the installed `elmo` version |
| `elmo help` | Show commands and environment variables |

## Docker

Prebuilt multi-arch images (`linux/amd64`, `linux/arm64`) are published to GHCR:

```sh
docker run --rm -p 127.0.0.1:8787:8787 \
  -e ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)" \
  -e ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)" \
  -v elmo-data:/data \
  ghcr.io/ryuzcorp/elmofire:latest
```

Or build locally with [mise's Docker cookbook](https://mise.jdx.dev/mise-cookbook/docker.html) pattern (`ghcr.io/jdx/mise` binary copy + multi-stage runtime bundling `blade`):

```sh
export ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)"
export ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)"
docker compose up --build
```

`docker-compose.yml` requires both secrets with no insecure defaults and persists state in the `elmo-data` volume mounted at `/data`.

## Security

| Variable | Required | Purpose |
|---|---|---|
| `ELMO_INTERNAL_SECRET` | Yes | HMAC-signs upload URLs and guards `/internal/*`; uploads fail closed when unset |
| `ELMO_BOOTSTRAP_SECRET` | Yes | Gates initial `/auth/bootstrap` owner claim; bootstrap fails closed when unset |
| `ELMO_INVITE_ONLY` | Recommended | Set to `true` to restrict new signups and Email OTPs to invited or allowlisted emails |
| `ELMO_ALLOWED_EMAILS` | No | Comma-separated email allowlist permitted to register when `ELMO_INVITE_ONLY=true` |
| `ELMO_COOKIE_SECRET` | Recommended | 64-byte hex key for browser session cookies (persisted in SQLite if unset) |
| `ELMO_API_URL` | Production | Public control-plane origin (e.g. `https://api.elmofire.com`) |
| `ELMO_APP_DOMAIN` | Production | Wildcard tenant domain (default: `apps.elmo.localhost`) |
| `ELMO_PORT` | No | Listen port on `127.0.0.1` (default: `8787`) |
| `ELMO_DATA_DIR` | No | Control database, artifact blobs, and BLADE runtime directory (default: `data`) |
| `ELMO_UI_DIR` | No | Directory containing `dist/client` (default: `ui`) |
| `ELMO_BLADE_BIN` | No | Path to `blade` binary (default: `/usr/local/bin/blade`) |

Project secrets set via `PUT /projects/:id/secrets/:name` are AES-256-GCM sealed at rest and synced to `0600` files for `blade serve`. Secret values are never logged by `elmo doctor` or `elmo serve`.

## Packages

| Package | Directory | Role |
|---|---|---|
| `elmo.core` | [`pkg/core`](pkg/core/) | Error envelope, discovery schema, capability flags, ID/slug validators |
| `elmo.db` | [`pkg/db`](pkg/db/) | Control-plane SQLite (`bsqlite` / `$D1`) migrations and repository state |
| `elmo.artifacts` | [`pkg/artifacts`](pkg/artifacts/) | Content-addressed Worker module, asset, and release storage on `blade.artifact` |
| `elmo.auth` | [`pkg/auth`](pkg/auth/) | WebAuthn passkeys, Email OTP, OAuth2, and `DeployIdentity` on `bxum.auth` |
| `elmo.ui` | [`pkg/ui`](pkg/ui/) | `bxum.inertia` routes for bootstrap, login, register, CLI approve, and invites |
| `elmo.coordinators` | [`pkg/coordinators`](pkg/coordinators/) | Durable Objects (`AuthChallengeStore`, `CronScheduler`, `UsageCounter`, `BuildManager`, `ProjectSecret`, `ManagedWorkflowControl`) |
| `elmo.edge` | [`pkg/edge`](pkg/edge/) | Multi-tenant `Host` resolution (production, preview, custom domains) |
| `elmo.proxy` | [`pkg/proxy`](pkg/proxy/) | Tenant AI proxy, ISR revalidation, and `blade.oidc` federated calls |
| `elmo.tail` | [`pkg/tail`](pkg/tail/) | BLADE tail trace ingestion, runtime logs, and HTTP summaries |
| `elmo.email` | [`pkg/email`](pkg/email/) | Transactional Email OTP templates and inbound routing |
| `elmo.builder` | [`pkg/builder`](pkg/builder/) | Jailed (`bwrap`) remote GitHub build job definitions |
| `elmo.api` | [`pkg/api`](pkg/api/) | Void Platform HTTP API (`/.well-known/void-platform`, `/auth/*`, `/oauth/*`, `/projects/*`, `/internal/*`) |
| `elmo.worker` | [`pkg/worker`](pkg/worker/) | BLADE Blood Worker entrypoint (`wrangler.json`) |
| `elmo.cli` | [`pkg/cli`](pkg/cli/) | Native `elmo` CLI hosting `bxum.server` and per-project `blade` processes |

## Build from source

```sh
(cd ui && nub install && nub run build)
blood pkg fetch
blood check
blood test
./scripts/build.sh
```

See [`examples/`](examples/) for deploying [EmDash](examples/emdash/README.md), [Ember](examples/ember/README.md), and Blood Workers ([`blood-counter`](examples/blood-counter/)).

## License

Elmofire is licensed under the [Apache License, Version 2.0](LICENSE).
