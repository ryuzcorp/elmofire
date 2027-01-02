---
title: Containers on Firecracker
description: Run Cloudflare Containers inside hardware-isolated Firecracker microVMs on KVM with zero Docker daemon.
group: Platform
order: 3
---

Elmofire supports the [Cloudflare Containers](https://developers.cloudflare.com/containers/) programming model (`ctx.container`) backed by **Firecracker microVMs** over Linux KVM — no Docker daemon, no containerd, and no shared host kernel between untrusted workloads.

## How it works

1. A Worker or Durable Object calls `this.ctx.container.start()` and proxies traffic via `container.getTcpPort(port).fetch(request)`.
2. BLADE boots a dedicated Firecracker microVM (`v1.19+`) with its own Linux `vmlinux` kernel, read-only rootfs image, and per-instance writable `ext4` scratch disk.
3. Network egress is controlled per container (`enableInternet`), and idle microVMs automatically sleep and wake cleanly on the next request.

## Example Worker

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

## Example `wrangler.json`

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

## Host requirements & published kernel

- Linux host with `/dev/kvm` available (bare metal or nested virtualization VM)
- `firecracker` installed on the host (`elmo doctor` verifies KVM and Firecracker readiness)
- Zero Docker or containerd services required at runtime
- Each Elmofire release publishes a stripped ~17 MiB `vmlinux-6.6.75-x86_64` kernel built with `allnoconfig` + KVM paravirt + `CONFIG_FUSE_FS=y` (required by `@cloudflare/computer`'s `computerd`). Install it automatically during deploy:

```sh
./scripts/deploy-prod.sh v0.1.8 --with-kernel
```

You can also build the kernel from source with `./scripts/build-fc-kernel.sh` or package a `computerd` rootfs with `./scripts/build-computerd-rootfs.sh`.

## Resource limits & metrics

| Variable | Default | Purpose |
| --- | --- | --- |
| `ELMO_MAX_CONTAINERS` | `4` | Max Firecracker microVMs per project |
| `ELMO_GLOBAL_MAX_CONTAINERS` | `16` | Global microVM ceiling reported by `/containers/status` & `/containers/metrics` |
| `ELMO_CONTAINER_MEM_MIB` | `256` | Default guest RAM budget per microVM (MiB) |
| `ELMO_CONTAINER_VCPUS` | `1` | Default guest vCPU count per microVM |

Authenticated callers can inspect live Firecracker VM count, aggregate RSS, host memory, and 1-minute load average at `GET /containers/metrics`.

## Measured cold starts (`vmlinux-6.6.75-x86_64`, 2 vCPU nested KVM)

- **HTTP 200 (`n=100/100`, 0 failures):** `252.1 ms` p50 / `281.7 ms` p99 (`fc_instance_start`: `14.2 ms` p50)
- **`op:exec` exit 0 (`n=50/50`, 0 failures):** `243.4 ms` p50 / `257.1 ms` p99
- **`@cloudflare/computer` Tier 3 (`computerd 0.11.6` + real `/dev/fuse`):** spawns in `337 ms`, `GET /health` `200 OK` in `1.25 s`

## Egress control & secret injection

Blade `v0.1.0-beta.23` adds host-scoped `op: "egress-secret"` rules (credentials injected only when the destination hostname matches) and `intercepted: true` bypass in `egress-fetch` so `interceptOutboundHttp` routes through the Worker even when `enableInternet: false`. See [examples/computer-agent](../examples/computer-agent/README.md).
