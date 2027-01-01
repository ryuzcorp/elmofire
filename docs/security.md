---
title: Security Model
description: Passkeys-only authentication, fail-closed master secrets, AES-256-GCM secret sealing, Zero Trust, and VM isolation.
group: Operations
order: 5
---

Elmofire is designed to fail closed at every boundary. Missing secrets, unauthenticated internal requests, and weak auth methods are rejected rather than degraded.

## Passkeys only (no passwords)

- **WebAuthn P-256 passkeys** are the sole login credential (`bxum.auth` persistent sessions).
- **Email OTP never logs a user in.** It only authorizes initial passkey enrollment or passkey rotation/recovery.
- Cross-machine CLI login uses a session-authed, rate-limited manual token endpoint after browser passkey verification.

## Required secrets (fail-closed)

| Variable | Required | Behavior when unset |
| --- | --- | --- |
| `ELMO_INTERNAL_SECRET` | Yes | All signed artifact uploads and `/internal/*` routes fail closed |
| `ELMO_BOOTSTRAP_SECRET` | Yes | Initial `/auth/bootstrap` owner claim fails closed |
| `ELMO_INVITE_ONLY` | Recommended | Set to `true` to restrict new signups and Email OTPs to pending invitations or `ELMO_ALLOWED_EMAILS` |
| `ELMO_COOKIE_SECRET` | Recommended | 64-byte hex cookie signing key (auto-persisted in SQLite if unset) |

## Sealed project secrets

Secrets uploaded via `PUT /projects/:id/secrets/:name` (or `void secret put`) are:

1. Sealed at rest with **AES-256-GCM**.
2. Synced to per-project `0600` files for the isolated `blade serve` runtime.
3. Never echoed in logs, `elmo doctor`, or API responses.

## Process & VM isolation

- **Remote Git builds** execute inside `bubblewrap` (`bwrap`) filesystem/namespace jails.
- **Cloudflare Containers** execute inside hardware-isolated **Firecracker microVMs** on KVM with dedicated kernels and ext4 scratch volumes.
- **Zero Trust** (`void zero-trust protect`) gates any project or preview deployment behind a verified Elmofire session (and optional `allowedEmails` allowlist) directly at the native edge proxy (`tenant_host_guard`). Policy state is persisted in SQLite.
