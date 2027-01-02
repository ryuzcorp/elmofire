---
title: CI Builds & Logs
label: CI Builds & Logs
description: Trigger remote Git builds from GitHub webhooks, isolate execution with bwrap or Firecracker, report commit statuses, and tail live SSE logs.
group: CI & Operations
order: 80
---

Elmofire builds and deploys linked GitHub repositories automatically. Every build job persists to SQLite, streams logs incrementally to disk and Server-Sent Events (SSE), and runs inside a strict sandbox — never unsandboxed on your host.

## Build lifecycle

1. GitHub sends a signed `push` delivery (`X-Hub-Signature-256`) to `POST /webhooks/github`.
2. Elmofire verifies the HMAC signature in constant time, matches the branch against your production or preview patterns, and enqueues a `BuildJob` (deduplicating repeated pushes for the same SHA).
3. `AutoBuildTrigger` asynchronously calls `POST /internal/builds/drain` (authenticated with `x-elmo-internal`), so the webhook returns `202 Accepted` immediately while the build drains.
4. When you set `ELMO_GITHUB_TOKEN`, Elmofire posts `pending`, `success`, and `failure` commit statuses to `elmofire/ci` on GitHub and clones private repositories over a `0600` temporary `GIT_CONFIG_GLOBAL` file (never on argv or logs).
5. On completion, Elmofire stores the built worker bundle as a content-addressed blob, updates the deployment record, and marks the build `succeeded` or `failed` in SQLite.
6. On server restart, Elmofire reloads persisted `builds` rows and disk logs, and marks any interrupted `running` builds as `failed` so the queue never deadlocks.

> [!IMPORTANT]
> Set `ELMO_INTERNAL_SECRET` to enable automatic webhook draining. When unset, `/internal/builds/drain` rejects requests and builds remain queued until triggered manually.

## Choose a build sandbox

| Mode | Configuration | Best for |
| --- | --- | --- |
| **`bubblewrap` (default)** | `ELMO_BUILD_SANDBOX=bwrap` | Fast namespace/filesystem jails (`--unshare-all`, read-only host binds, no network) |
| **Firecracker microVM** | `ELMO_BUILD_SANDBOX=firecracker` | Hardware isolation for untrusted repos or agent-generated PRs |

To enable the Firecracker CI sandbox, build a reusable `1024 MiB` `ext4` rootfs (`-i 8192` inodes for `npm`) containing `git`, `nodejs`, `npm`, and static `-march=x86-64` `blade-init`:

```sh
./scripts/build-ci-rootfs.sh /usr/local/bin/blade-init /var/lib/elmo/containers/ci-rootfs.ext4 1024
```

You can also trigger the manual [`ci-rootfs.yml`](../.github/workflows/ci-rootfs.yml) GitHub Actions workflow to produce a reproducible `ci-rootfs.ext4` artifact with SHA-256 checksums.

Then configure `elmo serve`:

```sh
export ELMO_BUILD_SANDBOX=firecracker
export ELMO_BUILD_ROOTFS=/var/lib/elmo/containers/ci-rootfs.ext4
export ELMO_FIRECRACKER_BIN=/usr/local/bin/firecracker
export ELMO_CONTAINER_KERNEL=/var/lib/elmo/containers/vmlinux
export ELMO_GITHUB_TOKEN=<fine-grained-token>   # optional: private repos + commit statuses
export ELMO_BUILD_CACHE_DIR=/var/lib/elmo/cache # optional: shared npm cache for bwrap builds
export ELMO_BUILD_CACHE_DISK=/var/lib/elmo/containers/ci-cache.ext4 # optional: persistent ext4 npm cache for Firecracker builds
```

Each Firecracker CI build gets a unique guest CID (`200..899`), enforces `ELMO_GLOBAL_MAX_CONTAINERS` before booting, runs with `HOME=/tmp` on a read-only rootfs, and extracts `dist/worker.js`, `worker.js`, or `src/index.js` back to the host. When `ELMO_BUILD_CACHE_DISK` is set, Elmofire attaches the ext4 image at `/dev/vdc` (mounted at `/tmp/npm-cache` as `npm_config_cache`) under a non-blocking `flock` lock and unmounts it cleanly on exit; concurrent builds skip the disk safely instead of risking corruption. If any required binary, kernel, or rootfs file is missing, the build fails closed.

> [!NOTE]
> **Air-gapped guest VM:** Both `bwrap` and Firecracker CI sandboxes run without outbound network access. Pass a custom `buildCommand` when linking a repo via `POST /projects/{id}/github` (for example, `npm run build` with pre-populated `ci-cache.ext4` or `npm ci --offline && npm run build`) so builds never stall retrying `registry.npmjs.org`.

## Manage builds and tail live logs

Use `elmo builds` with `VOID_TOKEN` and `VOID_API_URL` (tokens pass through a `0600` temp curl config, never on argv):

```sh
# List builds for a project
elmo builds list <project>

# Manually drain the next queued build
elmo builds drain <project>

# Cancel a queued or running build
elmo builds cancel <project> <build-id>

# Print logs for a finished build
elmo builds logs <project> <build-id>

# Follow an active build via SSE (resumes with Last-Event-ID)
elmo builds logs <project> <build-id> --follow
```

Consume the SSE endpoint directly when building custom dashboards:

```sh
curl -N -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Accept: text/event-stream" \
  "https://api.elmofire.com/projects/<project>/builds/<build-id>/logs/stream"
```

The stream emits sequential `id: <seq>` and `data: "<line>"` events, sends `event: pending` (`retry: 1000`) while queued or running, and ends with `event: done` once the build reaches a terminal state.

## Next steps

- Manage deployments, secrets, and teams with [CLI & Teams](void-cli.md).
- Configure Firecracker resource limits in [Containers on Firecracker](containers.md).
- Review isolation guarantees in the [Security Model](security.md).
