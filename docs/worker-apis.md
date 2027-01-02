---
title: Worker APIs
label: Worker APIs
description: Run Workers, Durable Objects, SQLite/D1, KV, R2, Queues, Cron, and Static Assets natively on Blade.
group: Sandboxes & Runtime
order: 70
---

Elmofire executes every deployed project on [Blade](https://github.com/ryuzcorp/blade). You write standard Cloudflare Workers (or pure Blood Workers) and run them on your own hardware without cloud lock-in.

## Supported bindings

| Primitive | Binding / Handler | Runtime implementation |
| --- | --- | --- |
| **Workers** | `export default { fetch }` | ES modules, Web Streams, and native Blood Workers |
| **Durable Objects** | `env.<DO>` | Stateful actors with SQLite storage, alarms, and WebSocket hibernation |
| **SQLite / D1** | `env.DB` | Per-project SQLite database in WAL mode |
| **KV** | `env.KV` | Low-latency key-value store with TTL support |
| **R2** | `env.BUCKET` | Object storage backed by content-addressed local blobs |
| **Queues & Cron** | `queue()`, `scheduled()` | Coordinated background jobs and cron triggers |
| **Static Assets** | `env.ASSETS` | Content-addressed assets served directly with passthrough |
| **Dynamic Workers** | `env.LOADER` | Isolated dynamic Worker loading (`MAX_DYNAMIC_VMS = 32`, `globalOutbound: null`) |
| **Containers** | `ctx.container` | Firecracker microVMs over Linux KVM (zero Docker) |

## How isolation works

Elmofire isolates each project in its own managed `blade serve` subprocess behind the native edge proxy (`--trust-proxy 127.0.0.1/32`):

1. When a request matches `<project>.<domain>`, `<branch>.<project>.<domain>`, or a verified custom domain, Elmofire checks Zero Trust policy at the edge.
2. If the project is not yet running, Elmofire stages its worker bundle, writes its decrypted runtime secrets to a `0600` file, and starts `blade serve` inside systemd's cgroup.
3. When you update secrets with `void secret put`, Elmofire re-seals them in SQLite, rewrites the `0600` file, and restarts the affected project automatically.

## Verified workloads

You can deploy full-stack Workers applications without rewriting their platform bindings:

- **Astro + EmDash CMS** — `@astrojs/cloudflare` SSR Worker with D1, KV, R2, and passkey authentication.
- **Ember** — real-time collaborative chat on Durable Objects, WebSockets, and SQLite migrations.
- **Pure Blood Workers** — native Blood modules compiled and deployed alongside JS/TS Workers.
- **`@cloudflare/computer` agents** — dynamic code execution, `worker-shell`, and `computerd` over `/dev/fuse`.

## Next steps

- Add hardware-isolated [Containers on Firecracker](containers.md) to a Durable Object.
- Build sandboxed [Agent Computers](agent-computers.md) with egress secret injection.
- Deploy and manage projects with [CLI & Teams](void-cli.md).
