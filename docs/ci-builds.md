---
title: CI Builds & Logs
description: Trigger remote Git builds from GitHub webhooks, isolate execution with bwrap or Firecracker, and tail live SSE logs.
group: Workflows
order: 5
---

Elmofire builds and deploys linked GitHub repositories automatically. Every build job persists to SQLite, streams logs to disk and Server-Sent Events (SSE), and runs inside a strict sandbox — never unsandboxed on your host.

## Build lifecycle

1. GitHub sends a signed `push` delivery (`X-Hub-Signature-256`) to `POST /webhooks/github`.
2. Elmofire verifies the HMAC signature in constant time, matches the branch against your production or preview patterns, and enqueues a `BuildJob` (deduplicating repeated pushes for the same SHA).
3. `AutoBuildTrigger` asynchronously kicks `POST /internal/builds/drain` (authenticated with `x-elmo-internal`), so the webhook returns `202 Accepted` immediately while the build runs in the background.
4. On completion, Elmofire stores the built worker bundle as a content-addressed blob, updates the deployment record, and marks the build `succeeded` or `failed` in SQLite.
5. On server restart, Elmofire reloads persisted `builds` rows and log files from disk and marks any interrupted `running` builds as `failed`.

> **Fail-closed requirement:** Set `ELMO_INTERNAL_SECRET` to enable automatic webhook draining. When unset, `/internal/builds/drain` rejects requests and builds remain queued until triggered manually.

## Choose a build sandbox

| Mode | Configuration | Best for |
| --- | --- | --- |
| **`bubblewrap` (default)** | `ELMO_BUILD_SANDBOX=bwrap` | Fast namespace/filesystem jails (`--unshare-all`, read-only host binds, no network) |
| **Firecracker microVM** | `ELMO_BUILD_SANDBOX=firecracker` | Hardware isolation for untrusted repos or agent-generated PRs |

To enable the Firecracker CI sandbox, build a reusable `ext4` rootfs with `git`, `nodejs`, `npm`, and `blade-init`:

```sh
./scripts/build-ci-rootfs.sh /usr/local/bin/blade-init /var/lib/elmo/containers/ci-rootfs.ext4 512
```

Then configure `elmo serve`:

```sh
export ELMO_BUILD_SANDBOX=firecracker
export ELMO_BUILD_ROOTFS=/var/lib/elmo/containers/ci-rootfs.ext4
export ELMO_FIRECRACKER_BIN=/usr/local/bin/firecracker
export ELMO_CONTAINER_KERNEL=/var/lib/elmo/containers/vmlinux
```

If any required binary, kernel, or rootfs file is missing, the build fails closed instead of falling back to host execution.

## Manage builds and tail logs

Use `elmo builds` with `VOID_TOKEN` and `VOID_API_URL` (tokens are passed through a `0600` temp curl config, never on argv):

```sh
# List builds for a project
elmo builds list <project>

# Manually drain the next queued build
elmo builds drain <project>

# Print logs for a finished build
elmo builds logs <project> <build-id>

# Follow an active build via SSE (resumes with Last-Event-ID)
elmo builds logs <project> <build-id> --follow
```

You can also consume the SSE endpoint directly:

```sh
curl -N -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Accept: text/event-stream" \
  "https://api.elmofire.com/projects/<project>/builds/<build-id>/logs/stream"
```

The stream sends sequential `id: <seq>` and `data: "<line>"` events, finishes with `event: pending` (`retry: 1000`) while the build is queued or running, and emits `event: done` once it reaches a terminal state.

## Next steps

- Manage deployments, secrets, and teams with the [Void CLI](void-cli.md).
- Configure Firecracker resource limits in [Containers on Firecracker](containers.md).
- Review isolation guarantees in the [Security Model](security.md).
