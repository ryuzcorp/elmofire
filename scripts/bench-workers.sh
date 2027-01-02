#!/usr/bin/env bash
# Reproducible Elmofire benchmark suite.
# Measures real numbers on the host where it runs — never fabricates output.
#
# Usage:
#   ./scripts/bench-workers.sh
set -euo pipefail

ELMO_BIN="${ELMO_BIN:-$(command -v elmo || echo /home/ryuz/elmo/bin/elmo)}"
FC_BIN="${ELMO_FIRECRACKER_BIN:-/usr/local/bin/firecracker}"
KERNEL="${ELMO_CONTAINER_KERNEL:-/var/lib/elmo/containers/vmlinux}"
ROOTFS="${ELMO_BUILD_ROOTFS:-/var/lib/elmo/containers/ci-rootfs.ext4}"
RUNS="${BENCH_RUNS:-5}"

echo "=== Elmofire Reproducible Benchmark ==="
echo "host: $(uname -srmo)"
echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo ""

if [[ -x "$ELMO_BIN" ]]; then
  echo "--- elmo binary & live RSS ---"
  echo "binary: $ELMO_BIN ($(stat -c%s "$ELMO_BIN") bytes)"
  PID="$(pgrep -x elmo | head -n1 || true)"
  if [[ -n "$PID" && -r "/proc/$PID/status" ]]; then
    RSS_KB="$(awk '/^VmRSS:/ {print $2}' "/proc/$PID/status")"
    echo "pid: $PID  VmRSS: ${RSS_KB} kB ($((RSS_KB / 1024)) MiB)"
  fi
  echo ""
fi

if [[ -x "$FC_BIN" && -r "$KERNEL" && -r "$ROOTFS" && -w /dev/kvm ]]; then
  echo "--- Firecracker cold boot vs snapshot restore (n=${RUNS}) ---"
  python3 - "$FC_BIN" "$KERNEL" "$ROOTFS" "$RUNS" <<'PY'
import json, os, shutil, socket, statistics, subprocess, sys, tempfile, time

fc_bin, kernel, rootfs, runs = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
work = tempfile.mkdtemp(prefix="elmo-bench-")
api = os.path.join(work, "api.sock")
uds = os.path.join(work, "vsock.sock")
snap = os.path.join(work, "vm.snap")
mem = os.path.join(work, "vm.mem")

def req(method, path, body=None):
    for i in range(100):
        try:
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM); s.settimeout(10.0); s.connect(api); break
        except OSError:
            s.close()
            if i == 99: raise
            time.sleep(0.002)
    d = json.dumps(body).encode() if body is not None else b""
    s.sendall(f"{method} {path} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {len(d)}\r\nConnection: close\r\n\r\n".encode() + d)
    buf = b""
    while b"\r\n\r\n" not in buf:
        c = s.recv(4096)
        if not c: break
        buf += c
    head, rest = buf.split(b"\r\n\r\n", 1)
    status = head.split(b"\r\n", 1)[0].decode(errors="replace")
    cl = 0
    for line in head.split(b"\r\n")[1:]:
        if line.lower().startswith(b"content-length:"):
            cl = int(line.split(b":", 1)[1].strip())
    while len(rest) < cl:
        c = s.recv(4096)
        if not c: break
        rest += c
    s.close()
    if " 20" not in status:
        raise RuntimeError(f"{method} {path} -> {status}: {rest.decode(errors='replace')}")

def vsock_exec(cmd_list):
    t_end = time.perf_counter() + 10.0
    while time.perf_counter() < t_end:
        if os.path.exists(uds):
            try:
                s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM); s.settimeout(10.0); s.connect(uds)
                s.sendall(b"CONNECT 1024\n")
                if s.recv(128).startswith(b"OK "):
                    s.sendall((json.dumps({"op": "exec", "cmd": cmd_list, "cwd": "/tmp", "timeoutMs": 5000}, separators=(",", ":")) + "\n").encode())
                    buf = b""
                    while b"\n" not in buf:
                        c = s.recv(4096)
                        if not c: break
                        buf += c
                    s.close()
                    return json.loads(buf.split(b"\n", 1)[0].decode())
                s.close()
            except OSError:
                pass
        time.sleep(0.002)
    raise RuntimeError("vsock_exec timed out")

p = None
try:
    t0 = time.perf_counter()
    p = subprocess.Popen([fc_bin, "--api-sock", api], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    while not os.path.exists(api): time.sleep(0.001)
    req("PUT", "/boot-source", {"kernel_image_path": kernel, "boot_args": "console=ttyS0 reboot=k panic=1 pci=off quiet init=/sbin/blade-init"})
    req("PUT", "/machine-config", {"vcpu_count": 1, "mem_size_mib": 256, "smt": False})
    req("PUT", "/drives/rootfs", {"drive_id": "rootfs", "path_on_host": rootfs, "is_root_device": True, "is_read_only": True})
    req("PUT", "/vsock", {"guest_cid": 251, "uds_path": uds})
    req("PUT", "/actions", {"action_type": "InstanceStart"})
    r1 = vsock_exec(["/bin/sh", "-c", "echo WARM > /tmp/marker && cat /tmp/marker"])
    cold_ms = (time.perf_counter() - t0) * 1000.0
    assert r1.get("ok") and r1.get("stdout", "").strip() == "WARM", r1

    ts0 = time.perf_counter()
    req("PATCH", "/vm", {"state": "Paused"})
    req("PUT", "/snapshot/create", {"snapshot_type": "Full", "snapshot_path": snap, "mem_file_path": mem})
    snap_ms = (time.perf_counter() - ts0) * 1000.0
    p.kill(); p.wait(timeout=5); p = None

    loads, execs = [], []
    for _ in range(runs):
        for f in (api, uds):
            try: os.unlink(f)
            except OSError: pass
        tr0 = time.perf_counter()
        p = subprocess.Popen([fc_bin, "--api-sock", api], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        while not os.path.exists(api): time.sleep(0.001)
        req("PUT", "/snapshot/load", {"snapshot_path": snap, "mem_backend": {"backend_type": "File", "backend_path": mem}, "resume_vm": True})
        loads.append((time.perf_counter() - tr0) * 1000.0)
        r2 = vsock_exec(["/bin/sh", "-c", "cat /tmp/marker"])
        execs.append((time.perf_counter() - tr0) * 1000.0)
        assert r2.get("ok") and r2.get("stdout", "").strip() == "WARM", r2
        p.kill(); p.wait(timeout=5); p = None

    print(f"cold_boot_to_exec_ms:   {cold_ms:.2f}")
    print(f"snapshot_create_ms:     {snap_ms:.2f} (snap={os.path.getsize(snap)} B, mem={os.path.getsize(mem)} B)")
    print(f"snapshot_load_median:   {statistics.median(loads):.2f} ms (min={min(loads):.2f}, max={max(loads):.2f})")
    print(f"snapshot_exec_median:   {statistics.median(execs):.2f} ms (min={min(execs):.2f}, max={max(execs):.2f})")
finally:
    if p is not None:
        p.kill()
        try: p.wait(timeout=5)
        except Exception: pass
    shutil.rmtree(work, ignore_errors=True)
PY
else
  echo "skip: Firecracker benchmark requires /dev/kvm, $FC_BIN, $KERNEL, $ROOTFS"
fi
