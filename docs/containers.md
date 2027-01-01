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

## Host requirements

- Linux host with `/dev/kvm` available (bare metal or nested virtualization VM)
- `firecracker` installed on the host (`elmo doctor` verifies KVM and Firecracker readiness)
- Zero Docker or containerd services required at runtime
