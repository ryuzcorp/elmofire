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

Run `./scripts/bench-workers.sh` on your deployment host to record your exact `elmo` binary size and live `VmRSS`. We update this section only with numbers captured straight from the running production binary.
