---
title: Cloudflare Worker APIs
description: Workers, Durable Objects, SQLite/D1, KV, R2, Queues, Cron, and Static Assets running natively on BLADE.
group: Platform
order: 2
---

Elmofire executes every tenant project on [BLADE](https://github.com/ryuzcorp/blade), bringing Cloudflare Worker primitives to your own hardware without cloud lock-in.

## Supported primitives

| Primitive | Binding | Implementation |
| --- | --- | --- |
| **Workers** | `export default { fetch }` | ES modules + Web Streams + pure Blood Workers |
| **Durable Objects** | `env.<DO>` | Stateful actors with WebSocket hibernation, alarms, and SQLite storage |
| **SQLite / D1** | `env.DB` | Embedded per-project SQLite WAL databases |
| **KV** | `env.KV` | Low-latency key-value store with TTL support |
| **R2** | `env.BUCKET` | Object storage backed by content-addressed local blobs |
| **Queues & Cron** | `queue()`, `scheduled()` | Control-plane coordinated background jobs and cron triggers |
| **Static Assets** | `env.ASSETS` | Content-addressed client assets with automatic passthrough |

## Real-world compatibility

Elmofire runs full-stack Cloudflare Workers applications out of the box, including:

- **Astro + EmDash CMS** (`@astrojs/cloudflare` SSR Worker + D1 + KV + R2 + Passkey auth)
- **Ember** (real-time collaborative chat on Durable Objects + WebSockets + SQLite migrations)
- **Pure Blood Workers** compiled natively and deployed alongside JS/TS Workers

## Per-project runtime isolation

Each deployed project runs in its own managed `blade serve` process behind `elmo`'s edge proxy (`--trust-proxy`). When you update project secrets, Elmofire re-seals them in SQLite, syncs the `0600` runtime secret file, and restarts the affected project automatically.
