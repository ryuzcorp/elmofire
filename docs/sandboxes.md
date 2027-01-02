---
title: Sandboxes
label: Sandboxes
description: Run isolated Firecracker microVM sandboxes using the standard void/sandbox SDK and Blade's ctx.container runtime.
group: Sandboxes & Runtime
order: 40
---

# Sandboxes (`void/sandbox` on Firecracker)

Elmofire relies on the standard [`void/sandbox`](https://void.cloud/guide/sandboxes) SDK and **Blade's native Firecracker container runtime** (`ctx.container`)—with zero custom SDK or duplicate microVM daemon inside `elmo`.

Each sandbox runs inside its own hardware-isolated Firecracker microVM over Linux KVM and `virtio-vsock` (no TAP devices, no bridges, and no Docker daemon), with a read-only rootfs and a writable `ext4` scratch disk.

## Host Requirements

```bash
ELMO_FIRECRACKER_BIN=/usr/local/bin/firecracker
ELMO_CONTAINER_KERNEL=/var/lib/elmo/containers/vmlinux
ELMO_CONTAINER_INIT=/usr/local/bin/blade-init
ELMO_MAX_CONTAINERS=4
ELMO_GLOBAL_MAX_CONTAINERS=16
```

Use `elmo containers` to push pre-built rootfs images (for example, built from Void's `sandbox.Dockerfile` or [`@cloudflare/computer`](agent-computers.md)):

```bash
elmo containers status
elmo containers push my-app ./sandbox.ext4 sandbox.ext4
```

## Using `void/sandbox`

Import `getSandbox` directly from `void/sandbox`—no Elmofire-specific SDK required:

```ts
import { defineHandler } from "void";
import { getSandbox } from "void/sandbox";

export const POST = defineHandler(async (c) => {
  const sandbox = await getSandbox(`session-${c.req.param("id")}`, {
    inactivityTimeoutMs: 10 * 60 * 1000,
    enableInternet: false,
  });

  const result = await sandbox.run(["node", "--version"], {
    signal: AbortSignal.timeout(5_000),
  });

  return c.json({
    exitCode: result.exitCode,
    stdout: new TextDecoder().decode(result.stdout),
  });
});
```

### Direct `ctx.container` Access (Durable Objects)

Inside a Durable Object configured with `containers` in `wrangler.json`, Blade exposes Firecracker lifecycle and snapshot controls directly:

- `container.start({ enableInternet, inactivityTimeoutMs, env, cmd })`
- `container.exec(cmd, { cwd, env, timeoutMs })`
- `container.getTcpPort(port).fetch(request)` (proxied over `virtio-vsock`)
- `container.snapshotContainer({ name })` (full Firecracker VM + memory snapshot)
- `container.setInactivityTimeout(ms)` / `container.destroy()`

## Measured performance

On `elmo-vm-tunnel` (`1 vCPU / 256 MiB`, `vmlinux-6.6.75-x86_64`), Firecracker restores a full snapshot in **6.11 ms median** (`54.83 ms` to first guest `exec` over `virtio-vsock`) vs **243.4 ms p50** cold boot. See [Benchmarks](benchmarks.md) for the full dataset.

## Next steps

- Configure kernels, limits, and live metrics in [Containers on Firecracker](containers.md).
- Run full `@cloudflare/computer` workspaces with `/dev/fuse` in [Agent Computers](agent-computers.md).
- Compare cold starts and loopback latency in [Benchmarks](benchmarks.md).
