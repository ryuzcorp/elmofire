---
title: Elmofire vs Coolify, Dokku & Kamal
label: vs Coolify, Dokku & Kamal
description: Compare Elmofire's Cloudflare Workers and Firecracker microVM architecture against Docker-based self-hosted PaaS tools like Coolify, Dokku, and Kamal.
group: Guides & Comparisons
order: 140
---

Coolify, Dokku, and Kamal are great tools for running Docker containers on your own servers. Elmofire solves a different problem: **self-hosting Cloudflare Worker APIs, stateful Durable Objects, and hardware-isolated Firecracker microVMs without running a Docker daemon.**

## Side-by-side comparison

| Dimension | Elmofire | Coolify / Dokku / Kamal |
| --- | --- | --- |
| **Primary runtime** | Cloudflare Workers (`blade`) + Firecracker microVMs | Docker / OCI containers |
| **Container daemon** | None (direct KVM + Firecracker) | Required (`dockerd` / containerd) |
| **Isolation boundary** | Hardware VM (`vmlinux` per microVM) + `bwrap` builds | Shared host kernel (Linux namespaces + cgroups) |
| **Stateful primitives** | Built-in Durable Objects, SQLite/D1, KV, R2, Queues, Cron | Provision separate Postgres/Redis/MinIO containers |
| **Cold start (measured)** | `252 ms` p50 / `282 ms` p99 (1 vCPU / 256 MiB Firecracker) | Container-dependent (typically 1–5s+ for app containers) |
| **Agent computers** | Native `@cloudflare/computer` Tier 3 (`computerd` + `/dev/fuse`) | DIY DinD / privileged containers |
| **Control plane** | Single native Blood binary, headless Void API | Web dashboard (Ruby/PHP/Rails) + Docker socket |
| **CLI compatibility** | Unmodified stock `void@1.22.0` CLI | Tool-specific CLI / UI |
| **Auth model** | Passkeys only (WebAuthn P-256), fail-closed secrets | Passwords, OAuth, or SSH keys |

## When to choose Elmofire

- You already build on **Cloudflare Workers, Durable Objects, D1/SQLite, KV, or R2** and want to run the exact same app (like `cloudflare-os`, EmDash, or Ember) on your own VPS or private VPC.
- You run **untrusted code, AI coding agents, or CI builds** and want a dedicated Linux kernel per workload via KVM instead of sharing your host kernel or mounting `/var/run/docker.sock`.
- You want a **headless PaaS backend** you can wrap with your own dashboard, billing, or automation via a clean HTTP API and `void` CLI.

## When to choose Coolify, Dokku, or Kamal

- You have existing **Docker Compose stacks** (Rails, Django, Next.js Node servers, Postgres, Redis) and just want straightforward git-push deployment on a VPS.
- Your host does **not** expose `/dev/kvm` (nested virtualization disabled on a low-end cloud VM) and you only need standard namespace isolation.

## Next steps

- Install Elmofire in under five minutes with the [Quickstart](getting-started.md).
- Explore hardware-isolated [Containers on Firecracker](containers.md).
- See real apps running unmodified in [Deploy cloudflare-os on Elmofire](deploy-cloudflare-os.md).
