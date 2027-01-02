---
title: Security Model
label: Security Model
description: Passkeys-only authentication, fail-closed secrets, AES-256-GCM sealing, Zero Trust enforcement, and VM isolation.
group: CI & Operations
order: 100
---

Elmofire fails closed at every boundary. When a secret is missing, a token is invalid, or a sandbox binary is unavailable, Elmofire rejects the request instead of degrading security.

## Passkeys only (no passwords)

- **WebAuthn P-256 passkeys** are the only login credential, backed by persistent `bxum.auth` sessions.
- **Email OTP never signs you in.** It only authorizes initial passkey enrollment or passkey rotation/recovery.
- Cross-machine CLI login uses a session-authenticated, rate-limited token mint after passkey approval in the browser.
- Sign-count regressions on a passkey credential are rejected as potential authenticator cloning.

## Required secrets (fail-closed)

| Variable | Required | Behavior when unset |
| --- | --- | --- |
| `ELMO_INTERNAL_SECRET` | Yes | Signed artifact uploads, `/internal/*`, and `/internal/builds/drain` reject all requests |
| `ELMO_BOOTSTRAP_SECRET` | Yes | Initial `/auth/bootstrap` owner claim rejects all requests |
| `ELMO_SECRET_KEY` | Recommended | Uses an ephemeral in-memory AES-256-GCM seal key (secrets will not survive restarts) |
| `ELMO_INVITE_ONLY` | Recommended | Set to `true` to restrict signups and Email OTPs to pending invitations or `ELMO_ALLOWED_EMAILS` |
| `ELMO_COOKIE_SECRET` | Recommended | 64-byte hex signing key (auto-generated and persisted in SQLite if unset) |

## Sealed project secrets

When you upload a secret via `void secret put` or `PUT /projects/:id/secrets/:name`, Elmofire:

1. Seals the value at rest with **AES-256-GCM**.
2. Writes the runtime secret file with mode `0600` for that project's isolated `blade serve` process.
3. Never prints secret values in logs, `elmo doctor`, or API responses.

## Process, VM, and egress isolation

- **Workers:** Each project runs in its own managed `blade serve` process behind the edge proxy.
- **CI builds:** Default builds run in `bubblewrap` (`--unshare-all`, no network). Opt in to `ELMO_BUILD_SANDBOX=firecracker` for hardware microVM isolation on untrusted repositories.
- **Containers & agent computers:** Workloads boot inside dedicated **Firecracker microVMs** over Linux KVM with read-only rootfs images and per-instance `ext4` scratch disks. Keep `enableInternet: false` and inject host-scoped API keys with `op: "egress-secret"` so secrets never enter guest memory.
- **Zero Trust:** `void zero-trust protect` enforces verified Elmofire sessions (plus optional `allowedEmails` allowlists) directly at `tenant_host_guard` in the native edge proxy. Policies persist in SQLite.

## Next steps

- Deploy safely with the [Self-Hosting](self-hosting.md) checklist.
- Configure OAuth 2.1 scopes and audit logging for the [MCP Server](mcp.md).
- Configure egress interception in [Agent Computers](agent-computers.md).
- Isolate remote Git jobs in [CI Builds & Logs](ci-builds.md).
