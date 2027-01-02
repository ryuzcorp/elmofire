---
title: Benchmarks
label: Benchmarks
description: Measured Firecracker snapshot restore, cold-start percentiles, control-plane footprint, and loopback Worker latency on Linux KVM.
group: CI & Operations
order: 110
---

# Benchmarks

All numbers below are **real, measured outputs** captured directly on KVM-enabled Linux x86-64 hosts running Elmofire. Reproduce the snapshot and control-plane metrics on your own host with:

```bash
./scripts/bench-workers.sh
```

## Control Plane & Snapshot Restore (`elmo v0.1.18`)

Captured via `./scripts/bench-workers.sh` on `elmo-vm-tunnel` (`Linux 7.0.0-56-generic x86_64`, `ci-rootfs.ext4`, `vmlinux-6.6.75-x86_64`, `1 vCPU`, `256 MiB` RAM, `n = 5` consecutive restores):

| Metric | Value | Range / Notes |
| --- | ---: | --- |
| Native `elmo` binary size | **7.8 MiB** (`8,215,920 B`) | Single self-contained release binary |
| Live idle `VmRSS` | **4.7 MiB** (`4,856 kB`) | Active systemd service serving control plane & tenant routing |
| Guest kernel (`vmlinux-6.6.75-x86_64`) | **17 MiB** | Stripped `allnoconfig`, KVM + `virtio-vsock` + `/dev/fuse` |
| Cold boot → first guest `exec` | **242.96 ms** | `InstanceStart` → `echo WARM > /tmp/marker && cat /tmp/marker` |
| Full snapshot create | **218.33 ms** | `PATCH /vm Paused` + `PUT /snapshot/create` (`snap=13,920 B`, `mem=256 MiB`) |
| **Snapshot restore (`PUT /snapshot/load`)** | **6.11 ms** median | `min 5.50 ms`, `max 10.17 ms` (**~40× faster** than cold boot) |
| Restore → first `cat /tmp/marker` (`vsock`) | **54.83 ms** median | `min 53.46 ms`, `max 71.80 ms`, returns `WARM` (`exitCode: 0`) |

## Cold-Start Percentiles

Measured on a 2 vCPU nested-KVM Ubuntu host (`1 vCPU / 256 MiB` guest, `vmlinux-6.6.75-x86_64`):

| Benchmark | p50 | p95 | p99 | Success |
| --- | ---: | ---: | ---: | ---: |
| Firecracker `InstanceStart` | 14.2 ms | 21.0 ms | 27.6 ms | 100/100 |
| `blade-init` ready | 241.1 ms | 250.2 ms | 269.8 ms | 100/100 |
| First HTTP `200 OK` | **252.1 ms** | 262.5 ms | **281.7 ms** | 100/100 |
| `op:exec` exit `0` | **243.4 ms** | 254.6 ms | **257.1 ms** | 50/50 |

## JS Worker vs Blood WASM Worker (Loopback, `elmo v0.1.23`)

Measured directly on `elmo-vm-tunnel` loopback (`http://127.0.0.1:8787`, `n = 50` sequential `GET /` requests after 3 warmups through `elmo` → `blade`, direct in-process `std.sys.Net` proxy & TCP probe):

| Runtime | App | Status | p50 | p95 | p99 | Min |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Direct `blade` baseline | `:19000` | `200` | **0.73 ms** | 0.93 ms | — | 0.60 ms |
| JS Worker | `counter.elmofire.com` | `200` (16 B) | **1.17 ms** | 2.34 ms | 2.53 ms | 0.92 ms |
| Blood WASM Worker | `blood-counter.elmofire.com` | `200` (26 B) | **1.83 ms** | 2.47 ms | 2.94 ms | 1.63 ms |

Replacing the per-request `curl` + `python3` TCP probe subprocesses with direct `std.sys.Net` loopback sockets reduced JS Worker p50 from **33.33 ms → 1.17 ms** (**28.5× faster**) and Blood WASM Worker p50 from **34.36 ms → 1.83 ms** (**18.8× faster**).

See [Containers on Firecracker](containers.md) for tuning notes and static guest binary requirements (`-march=x86-64`).

## Next steps

- Configure Firecracker sandboxes using [`void/sandbox`](sandboxes.md).
- Tune VM memory, vCPUs, and live RSS in [Containers on Firecracker](containers.md).
- Compare self-hosted Firecracker microVMs against Docker PaaS tools in [vs Coolify, Dokku & Kamal](elmofire-vs-docker-paas.md).
