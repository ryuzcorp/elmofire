# Firecracker Sandboxes

Elmofire exposes a one-command HTTP API and CLI for isolated Firecracker microVM sandboxes—built for AI agent computers, ephemeral code execution, and stateful tool loops.

Each sandbox boots with its own kernel, rootfs, writable 256 MiB ext4 scratch disk (`/workspace`), and `virtio-vsock` control channel—with **no TAP devices, no bridges, and no Docker daemon**.

## Requirements

Set these environment variables on your `elmo serve` host:

```bash
ELMO_FIRECRACKER_BIN=/usr/local/bin/firecracker
ELMO_CONTAINER_KERNEL=/var/lib/elmo/containers/vmlinux
ELMO_SANDBOX_ROOTFS=/var/lib/elmo/containers/ci-rootfs.ext4   # falls back to ELMO_BUILD_ROOTFS
ELMO_GLOBAL_MAX_CONTAINERS=16
```

## REST API

All routes require `Authorization: Bearer <VOID_TOKEN>` (or an authenticated browser session). Sandboxes are strictly scoped to the creating user.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/sandboxes` | Boot a new microVM (`{ memMib, vcpus }`) |
| `GET` | `/sandboxes` | List sandboxes owned by the caller |
| `GET` | `/sandboxes/{id}` | Inspect live status and snapshot list |
| `POST` | `/sandboxes/{id}/exec` | Run a command via `virtio-vsock` (`{ cmd, cwd, timeoutMs }`) |
| `POST` | `/sandboxes/{id}/fs` | Write a file (`{ path, content, encoding }`) |
| `GET` | `/sandboxes/{id}/fs?path=/...` | Read a file as base64 |
| `POST` | `/sandboxes/{id}/snapshot` | Pause, write full VM snapshot + RAM file, resume (`{ name }`) |
| `POST` | `/sandboxes/{id}/restore` | Restore sandbox in place from a snapshot (`{ snapshotId }`) |
| `DELETE` | `/sandboxes/{id}` | Kill the microVM and delete all state |

## CLI Usage

```bash
export VOID_API_URL=https://api.elmofire.com
export VOID_TOKEN=<your-token>

elmo sandboxes create
elmo sandboxes exec sbx_0123456789abcdef /bin/sh -c "echo ready > /workspace/state && uname -a"
elmo sandboxes snapshot sbx_0123456789abcdef warm
elmo sandboxes restore sbx_0123456789abcdef warm
elmo sandboxes destroy sbx_0123456789abcdef
```

## Client Examples

### TypeScript

```ts
const api = process.env.VOID_API_URL!;
const headers = {
  Authorization: `Bearer ${process.env.VOID_TOKEN}`,
  "Content-Type": "application/json",
};

const sbx = await fetch(`${api}/sandboxes`, {
  method: "POST",
  headers,
  body: JSON.stringify({ memMib: 256, vcpus: 1 }),
}).then((r) => r.json());

const res = await fetch(`${api}/sandboxes/${sbx.id}/exec`, {
  method: "POST",
  headers,
  body: JSON.stringify({ cmd: ["/bin/sh", "-c", "echo hi from microVM"] }),
}).then((r) => r.json());
console.log(res.stdout);

await fetch(`${api}/sandboxes/${sbx.id}/snapshot`, {
  method: "POST",
  headers,
  body: JSON.stringify({ name: "warm" }),
});
await fetch(`${api}/sandboxes/${sbx.id}/restore`, {
  method: "POST",
  headers,
  body: JSON.stringify({ snapshotId: "warm" }),
});
await fetch(`${api}/sandboxes/${sbx.id}`, { method: "DELETE", headers });
```

### Python

```python
import os, requests

api = os.environ["VOID_API_URL"]
h = {"Authorization": f"Bearer {os.environ['VOID_TOKEN']}"}

sbx = requests.post(f"{api}/sandboxes", headers=h, json={"memMib": 256, "vcpus": 1}).json()
out = requests.post(f"{api}/sandboxes/{sbx['id']}/exec", headers=h, json={"cmd": ["uname", "-a"]}).json()
print(out["stdout"])
requests.delete(f"{api}/sandboxes/{sbx['id']}", headers=h)
```

## Security Model

- Sandbox and snapshot IDs are strictly validated (`[A-Za-z0-9_-]{1,64}`).
- File read/write paths must be absolute with no control bytes; content is transferred via base64 so shell metacharacters are never interpolated.
- Active microVMs are capped by `ELMO_GLOBAL_MAX_CONTAINERS` via `/proc` inspection.
- Restoring a snapshot reloads Firecracker against the sandbox's own `vsock.sock` and `scratch.ext4` paths—no cross-tenant snapshot sharing.
