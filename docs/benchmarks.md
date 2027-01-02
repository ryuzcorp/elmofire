# Benchmarks

All numbers below are **real, measured outputs** captured directly on Elmofire's production VM (`elmo-vm-tunnel`, 4 GiB RAM, KVM-enabled Linux x86-64). Reproduce them on your own host with:

```bash
./scripts/bench-workers.sh
```

## Firecracker MicroVM: Cold Boot vs Snapshot Restore

Measured with `ci-rootfs.ext4`, FUSE-enabled `vmlinux-6.6.75-x86_64`, `1 vCPU`, `256 MiB` RAM, and `blade-init` over `virtio-vsock` (`n = 5` consecutive restores):

| Metric | Value | Notes |
| --- | ---: | --- |
| Cold boot → first guest `exec` | **237.02 ms** | `InstanceStart` → `echo WARM > /tmp/marker && cat /tmp/marker` |
| Full snapshot create | **221.71 ms** | `PATCH /vm Paused` + `PUT /snapshot/create` (`vm.snap` = 13.9 KB, `vm.mem` = 256 MiB) |
| **Snapshot restore (`PUT /snapshot/load`)** | **6.62 ms** median | min `6.08 ms`, max `6.93 ms` (**35× faster** than cold boot) |
| Restore → first `cat /tmp/marker` over vsock | **59.03 ms** median | min `58.39 ms`, max `59.47 ms`, returns `WARM` (`exitCode: 0`) |

### Per-run Restore Trace

```text
cold: 237.02ms {'ok': True, 'exitCode': 0, 'timedOut': False, 'stdout': 'WARM\n', 'stderr': ''}
snap: 221.71ms snap_bytes= 13923 mem_bytes= 268435456
restore[0]: load=6.61ms exec=59.47ms {'ok': True, 'exitCode': 0, 'timedOut': False, 'stdout': 'WARM\n', 'stderr': ''}
restore[1]: load=6.66ms exec=59.03ms {'ok': True, 'exitCode': 0, 'timedOut': False, 'stdout': 'WARM\n', 'stderr': ''}
restore[2]: load=6.08ms exec=58.39ms {'ok': True, 'exitCode': 0, 'timedOut': False, 'stdout': 'WARM\n', 'stderr': ''}
restore[3]: load=6.93ms exec=59.31ms {'ok': True, 'exitCode': 0, 'timedOut': False, 'stdout': 'WARM\n', 'stderr': ''}
restore[4]: load=6.62ms exec=58.94ms {'ok': True, 'exitCode': 0, 'timedOut': False, 'stdout': 'WARM\n', 'stderr': ''}
MEDIAN load=6.62ms load+exec=59.03ms
```

## Control Plane & Memory Footprint

Measured on `elmo-vm-tunnel` (`Linux 7.0.0-56-generic x86_64`) running `elmo v0.1.18`:

| Metric | Value | Notes |
| --- | ---: | --- |
| Native `elmo` binary size | **8,215,920 B (7.8 MiB)** | Single self-contained release binary |
| Live idle `VmRSS` | **4,856 kB (4.7 MiB)** | Active systemd service serving control plane & tenant routing |
| Firecracker cold boot → `exec` | **242.96 ms** | `bench-workers.sh` (`n=5`) |
| Firecracker snapshot create | **218.33 ms** | `snap=13,920 B`, `mem=268,435,456 B` |
| Firecracker snapshot restore (`PUT /snapshot/load`) | **6.11 ms** median | `min=5.50 ms`, `max=10.17 ms` |
| Firecracker restore → `exec` round-trip | **54.83 ms** median | `min=53.46 ms`, `max=71.80 ms` |
