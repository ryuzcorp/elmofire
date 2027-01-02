---
title: Self-Hosted Firecracker Agent Sandboxes
label: E2B / Daytona Alternative
description: Run fast, hardware-isolated AI agent computers and CI sandboxes on your own KVM servers using Elmofire, Firecracker, and @cloudflare/computer — a self-hosted alternative to E2B and Daytona.
group: Guides & Comparisons
order: 130
---

AI coding agents execute arbitrary shell commands, untrusted packages, and generated code. Running them in Docker shares your host kernel; paying per-minute for hosted sandboxes locks you into vendor pricing and egress rules.

Elmofire gives you **self-hosted Firecracker microVM sandboxes on your own KVM hardware** with measured sub-300 ms p99 cold starts, real `/dev/fuse` support for `@cloudflare/computer`, and egress interception back to your Worker or Durable Object.

## Measured cold-start latency on production KVM

Measured on `elmo-vm-tunnel` (`1 vCPU / 256 MiB`, custom `17 MiB` `vmlinux-6.6.75-x86_64` kernel with `CONFIG_FUSE_FS=y`, zero Docker):

| Workload | Samples | `fc_start` p50 / p99 | End-to-end p50 / p99 | Failures |
| --- | --- | --- | --- | --- |
| HTTP `200 OK` | `100` | `14.2 ms` / `27.6 ms` | **`252.1 ms` / `281.7 ms`** | `0` |
| `op:exec` exit `0` | `50` | `13.3 ms` / `21.4 ms` | **`243.4 ms` / `257.1 ms`** | `0` |

## What you get out of the box

- **Dedicated Linux kernel per sandbox:** Every microVM boots its own `17 MiB` `vmlinux-6.6.75-x86_64` kernel (published as a SHA-256-verified release asset with every Elmofire release).
- **Real `/dev/fuse` for `@cloudflare/computer` Tier 3:** Verified live running `computerd 0.11.6` inside Firecracker (`GET /health` `200`, mounted `/dev/fuse` at `/workspace`, full read/write/stat). See [Agent Computers](agent-computers.md).
- **Zero-trust outbound HTTP interception:** Route container egress through `interceptOutboundHttp` straight back to your Durable Object (`container-intercept` frame → DO handler → response relayed back) so API keys never enter the untrusted guest VM.
- **Per-VM and host-wide limits:** Enforce `ELMO_CONTAINER_VCPUS`, `ELMO_CONTAINER_MEM_MIB`, `ELMO_MAX_CONTAINERS` (per project), and `ELMO_GLOBAL_MAX_CONTAINERS` (host ceiling), with live RSS and memory headroom at `GET /containers/metrics`.
- **Fast Firecracker CI builds:** Reuse the same kernel + `blade-init` for hardware-isolated Git builds with `ELMO_BUILD_SANDBOX=firecracker`, live SSE logs, and `flock`-serialized persistent npm cache disks (`ELMO_BUILD_CACHE_DISK`). See [CI Builds & Logs](ci-builds.md).

## How Elmofire compares to hosted sandbox APIs

| Capability | Elmofire (Self-hosted) | Hosted sandboxes (E2B / Daytona / Modal) |
| --- | --- | --- |
| **Hosting & data residency** | Your bare metal or KVM VPS | Vendor cloud |
| **Isolation** | Firecracker microVM (KVM) | Firecracker / gVisor / containers |
| **Worker + DO orchestration** | Built-in (`ctx.container`, SQLite DOs, KV, R2) | External control plane required |
| **Egress secret injection** | `setEgressSecret` + `interceptOutboundHttp` | Plan-dependent |
| **Pricing** | Your hardware cost only (Apache-2.0) | Per-vCPU-second billing |

## Next steps

- Set up `@cloudflare/computer` in [Agent Computers](agent-computers.md).
- Configure resource budgets and host requirements in [Containers on Firecracker](containers.md).
- Enable isolated GitHub builds in [CI Builds & Logs](ci-builds.md).
