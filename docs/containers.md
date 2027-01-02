---
title: Containers on Firecracker
label: Containers
description: Run Cloudflare Containers in hardware-isolated Firecracker microVMs over Linux KVM with zero Docker daemon.
group: Sandboxes & Runtime
order: 50
---

Elmofire implements the [Cloudflare Containers](https://developers.cloudflare.com/containers/) model (`ctx.container`) directly on **Firecracker microVMs** over Linux KVM. You get hardware isolation and sub-300 ms cold starts with no Docker or containerd daemon.

## Architecture

1. Your Worker or Durable Object calls `this.ctx.container.start(...)` and sends HTTP traffic through `container.getTcpPort(port).fetch(request)`.
2. Blade boots a Firecracker microVM (`v1.19+`) with a dedicated Linux kernel (`vmlinux`), read-only rootfs image, and writable per-instance `ext4` scratch disk.
3. Host-to-guest control, HTTP proxying, `op:exec`, and outbound egress all flow over `virtio-vsock` through `blade-init` (static PID 1).
4. Idle microVMs shut down automatically and wake on the next request.

## Use containers in a Durable Object

```ts
export class Sandbox extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (!container.running) {
      container.start({ enableInternet: false });
    }
    return container.getTcpPort(8080).fetch(request);
  }
}
```

Declare the container binding in `wrangler.json`:

```json
{
  "name": "container-hello",
  "main": "worker.js",
  "containers": [
    {
      "class_name": "Sandbox",
      "image": "./Dockerfile",
      "max_instances": 4,
      "instance_type": "basic"
    }
  ],
  "durable_objects": {
    "bindings": [{ "name": "SANDBOX", "class_name": "Sandbox" }]
  }
}
```

## Install the published FUSE kernel

Each Elmofire release publishes `vmlinux-6.6.75-x86_64` — a stripped ~17 MiB kernel built with `allnoconfig`, KVM paravirtualization, `virtio-vsock`, and `CONFIG_FUSE_FS=y`.

Install it automatically (SHA-256 verified) during deploy:

```sh
./scripts/deploy-prod.sh v0.1.25 --with-kernel
```

`deploy-prod.sh` preserves any existing kernel as `vmlinux.stock` before installing the new image. To build the kernel yourself from source, run:

```sh
./scripts/build-fc-kernel.sh
```

> [!WARNING]
> **Static guest binaries:** Compile guest C binaries such as `blade-init` with `-march=x86-64` (or build directly on the target host). Host-tuned AVX-512 instructions can fault with `SIGILL` inside older Xeon VM CPUs.

## Cold-start performance

Measured on a 2 vCPU nested-KVM Ubuntu host (`1 vCPU / 256 MiB` guest, `vmlinux-6.6.75-x86_64`):

| Benchmark | p50 | p95 | p99 | Success |
| --- | ---: | ---: | ---: | ---: |
| Firecracker `InstanceStart` | 14.2 ms | 21.0 ms | 27.6 ms | 100/100 |
| `blade-init` ready | 241.1 ms | 250.2 ms | 269.8 ms | 100/100 |
| First HTTP `200 OK` | **252.1 ms** | 262.5 ms | **281.7 ms** | 100/100 |
| `op:exec` exit `0` | **243.4 ms** | 254.6 ms | **257.1 ms** | 50/50 |

## Manage images with `elmo containers`

Set `VOID_TOKEN` and `VOID_API_URL` to inspect container status, upload flat rootfs images (`.ext4`, `.img`, `.tar`, `.tar.gz`, `.tgz`, `.tar.zst`), and tail logs:

```sh
elmo containers status
elmo containers list <project>
elmo containers push <project> ./rootfs.ext4 app.ext4
elmo containers logs <project>
elmo containers delete <project> app.ext4
```

## Resource limits and live metrics

Configure VM budgets with environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `ELMO_MAX_CONTAINERS` | `4` | Maximum Firecracker microVMs per project |
| `ELMO_GLOBAL_MAX_CONTAINERS` | `16` | Global ceiling reported by `/containers/status` and `/containers/metrics` |
| `ELMO_CONTAINER_MEM_MIB` | `256` | Default guest RAM budget per microVM (MiB) |
| `ELMO_CONTAINER_VCPUS` | `1` | Default guest vCPU count per microVM |

Call the authenticated `GET /containers/metrics` endpoint to inspect active VM count, aggregate RSS, host memory headroom, and 1-minute load average:

```sh
curl -H "Authorization: Bearer $VOID_TOKEN" https://api.elmofire.com/containers/metrics
```

## Host requirements

- Linux host with `/dev/kvm` (bare metal or nested-virtualization VM)
- `firecracker` binary (`v1.19+`)
- `ELMO_CONTAINER_KERNEL` pointing to `vmlinux-6.6.75-x86_64`

## Next steps

- Run [`@cloudflare/computer` agent computers](agent-computers.md) on top of Firecracker and `/dev/fuse`.
- Isolate untrusted Git builds with the [Firecracker CI sandbox](ci-builds.md).
- Review host and VM boundaries in the [Security Model](security.md).
