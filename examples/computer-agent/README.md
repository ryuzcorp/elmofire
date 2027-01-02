# Computer Agent Example

Minimal `@cloudflare/computer`-compatible Worker example pairing Durable Object SQLite storage with a Firecracker container runtime on Elmofire (`v0.1.17` + Blade `v0.1.0-beta.28`).

## What's verified on Elmofire `v0.1.8`

- **Tier 1 (`codemode`)**: dynamic Worker loader with `globalOutbound: null` and DO SQLite access.
- **Tier 2 (`worker-shell`)**: isolated shell/process execution via `op:exec` (`-march=x86-64` `blade-init`).
- **Tier 3 (`computerd` + FUSE)**: `ghcr.io/cloudflare/computer-computerd-linux-x64:0.11.6` mounts real `/dev/fuse` on the shipped `vmlinux-6.6.75-x86_64` kernel and serves `GET /health` over vsock port `1025 -> 45678`.
- **Host-scoped egress secret injection**: Blade `v0.1.0-beta.23` supports `op: "egress-secret"` (injecting credentials only on matching destination hostnames in the host egress proxy) and `intercepted: true` bypass in `egress-fetch` so `interceptOutboundHttp` routes through the Worker even when `enableInternet: false`.

## Deploy

```sh
VOID_API_URL=https://api.elmofire.com VOID_TOKEN=<token> npx void deploy
```
