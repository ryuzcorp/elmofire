# elmofire — Technical Specification

> **Location:** `~/Developer/elmo`
> **Language:** [Blood](https://blood-lang.org/) (0.0.30+)
> **Runtime & Storage:** [`@blade/`](../blade) (BLADE — Blood Workers, Cells, `blade.artifact`, `blade.oidc`, `fleet`)
> **HTTP Framework:** [`@bxum/`](../bxum) (bxum + Inertia adapter)
> **Minimal UI:** [`@ilha/`](../ilha) + `coatx` + `@ilha/ui-sdk` (auth & approval pages only)
> **CLI Compatibility Target:** [`void`](https://void.cloud/reference/api) CLI via `VOID_API_URL` / `void connect <url>`

---

## 1. Overview & Goals

**elmofire** is a self-hostable, headless-first PaaS written in **Blood** that implements the **Void Platform HTTP API** (`voidzero-dev/void/platform` & `@void/platform`) on top of **BLADE** instead of Cloudflare Workers for Platforms.

Developers point the unmodified `void` CLI at an elmofire instance:

```sh
VOID_API_URL=https://api.elmo.example.com npx void connect https://api.elmo.example.com
npx void auth login
npx void deploy
```

or in CI/CD:

```sh
VOID_API_URL=https://api.elmo.example.com VOID_TOKEN=ef_... VOID_PROJECT=my-app npx void deploy
```

### Core Design Principles

1. **High `void` CLI Compatibility**: Implements the Void Platform discovery document (`/.well-known/void-platform`), OAuth2/CLI login flow, content-addressed Worker module uploads, asset segment uploads, preflight, SSE deployment streaming, rollbacks, secrets, domains, databases/migrations, Durable Objects, logs, GitHub builds, email, and team/token APIs with Void's exact JSON shapes and error codes.
2. **Hybrid BLADE-Native Architecture**:
   - The **Control Plane (`elmofire-api`)** is written in Blood using `bxum` routing/extractors and runs as a **BLADE Blood Worker + Durable Object cells** (`blade.worker` + `bxum.Router`), with an optional standalone native `bxum.server` mode for bootstrap/dev.
   - The **Tenant Edge & Compute Runtime (`elmofire-edge`)** runs BLADE's jailed multi-process architecture (`keeper`, `front`, `cell`, `egress`, and optional `fleet`) to execute tenant JavaScript/TypeScript Workers (via Bless) and Blood Workers (via BLADE's WASM interpreter).
3. **Artifact-Backed Code & Bundle Storage**: All Worker module bundles, deployment asset segments, and tenant Git repositories are stored using **`blade.artifact`** (`artifacts/<namespace>` `$D1` system objects with atomic single-transaction CAS across `artifact_repos`, `artifact_refs`, and `artifact_blobs`).
4. **OIDC-Native Workload Identity**: Uses **`blade.oidc`** (P-256 ECDSA, node OIDC issuer, `DeployIdentity`, and federated credential exchange for AWS/GCP/OpenAI/Anthropic) for both tenant workload federation and platform OIDC/GitHub Actions authentication.
5. **PaaS Authentication (Headless-First, Minimal UI)**:
   - **Login credential:** WebAuthn **Passkey** (FIDO2 / ES256) — the sole login credential; a valid assertion alone opens the session.
   - **Email OTP:** 6-digit time-limited code used only as email-ownership proof for passkey enrollment/rotation — never a login credential.
   - Optional GitHub OAuth & external OIDC connections.
   - Minimal UI built with **Ilha + `coatx` + `@ilha/ui-sdk`** served via an **Inertia.js** protocol layer in `bxum` — strictly limited to auth, passkey enrollment, OTP verification, CLI/OAuth approval, invitations, and first-run bootstrap.
6. **Single-Node First, Fleet-Ready**: v1 runs on a single node using SQLite (`bsqlite` / BLADE `$D1` + Durable Object SQLite) and local disk under `DATA/`, while keeping all state boundaries compatible with BLADE `fleet` (S3/R2 bucket + LTX replication + peer quorum) for multi-node scale-out.

---

## 2. System Architecture

### 2.1 High-Level Topology

```mermaid
flowchart TB
  CLI["void CLI / CI (VOID_API_URL)"]
  Browser["Browser (Auth UI / Tenant Apps)"]
  Proxy["Reverse Proxy / TLS Terminator (Caddy / Nginx / BLADE TLS)"]

  subgraph ControlPlane["elmofire-api (Blood Worker + DO Cells on BLADE / bxum)"]
    API["bxum Router (Void Platform HTTP API + Inertia Auth UI)"]
    DOs["Control Plane DOs: CronScheduler, UsageCounter, BuildManager, BuildScheduler, ProjectSecret, ManagedWorkflowControl"]
    CtrlDB[("Control Plane SQLite ($D1 / bsqlite)")]
    ArtStore[("blade.artifact ($D1 artifacts/<ns>: repos, refs, blobs)")]
    OIDC["blade.oidc (P-256 Mint, JWKS, Federated Exchange)"]
  end

  subgraph EdgePlane["elmofire-edge (BLADE Runtime)"]
    Front["blade front (HTTP/1.1, H2, WS, Host/Domain Router)"]
    Cells["blade cell 0..N (Jailed bwrap+seccomp VMs: Bless JS + Blood WASM)"]
    Egress["blade egress (Fetch, Sockets, AI Proxy, OIDC Federation)"]
    Tail["elmofire-tail (Tail Worker -> Log/Request SQLite Ring)"]
    Mail["elmofire-email (Inbound/Outbound Email Gateway)"]
    Build["elmofire-builder (Jailed Remote Build Runner)"]
    Fleet["blade fleet (Optional Multi-Node S3/LTX Sync)"]
  end

  CLI --> Proxy
  Browser --> Proxy
  Proxy -->|"api.<domain>"| API
  Proxy -->|"*.<app-domain> & custom domains"| Front
  API --> CtrlDB
  API --> DOs
  API --> ArtStore
  API --> OIDC
  API -->|"Internal Control / Deploy Activation"| Front
  API -->|"Trigger Remote Build"| Build
  Front --> Cells
  Cells --> Egress
  Cells -->|"Tail Events"| Tail
  Tail --> CtrlDB
  Mail -->|"Route Check"| API
  Mail --> Front
  Front -.-> Fleet
```

### 2.2 Process & Component Breakdown

| Component | Implementation | Responsibility |
|---|---|---|
| **`elmofire-api`** | Blood Worker (`blade.worker` + `bxum`) | Void-compatible HTTP API, discovery (`/.well-known/void-platform`), Passkey + Email OTP auth, Inertia auth UI, project/deployment orchestration, resource provisioning, RBAC/teams/quotas, internal service endpoints. |
| **`elmofire-edge`** | BLADE runtime (`keeper`, `front`, `cell`, `egress`) | Tenant ingress routing (`<slug>.<app-domain>`, previews, custom domains), static asset serving + skew fallback, isolated Worker/DO execution, KV/D1/R2/Queue/Cron/Workflow built-in `$` objects, outbound egress allowlists. |
| **`elmofire-proxy`** | Blood Worker / `egress` integration | Tenant AI proxy (`env.AI.run()`), remote binding proxy, ISR cache revalidation (`/internal/revalidate`), OIDC federated token exchange (`blade.oidc`). |
| **`elmofire-tail`** | BLADE Tail Worker | Consumes BLADE cell trace/console/exception events (`pkg/cell` tail protocol) and persists structured runtime logs & request metrics for `/projects/:id/logs`, `/projects/:id/requests`, and `/projects/:id/analytics`. |
| **`elmofire-email`** | Blood Worker + SMTP bridge | Inbound email reception, route verification against `elmofire-api`, delivery to tenant `email()` handlers, outbound transactional sending & Email OTP delivery. |
| **`elmofire-builder`** | Jailed build worker (`bwrap`) | Executes GitHub-triggered remote builds (`vite build` / `void build` / `blood build`), streams build logs to `BuildManager` DO, and publishes artifacts into `blade.artifact`. |
| **`elmofire-ui`** | TypeScript (`@ilha/` + `coatx` + `@ilha/ui-sdk`) | Minimal prebuilt static bundle served by `elmofire-api` for Inertia auth, passkey, Email OTP, OAuth/CLI approval, invitation, and bootstrap pages. |

### 2.3 Control Plane as a BLADE Blood Worker

Per [BLADE Workers in Blood](https://blade.bloodpkgs.org/guide/blood.html), `elmofire-api` is structured as a Blood Worker package exporting `@export("worker") pub fn main() needs { worker.Host }`:

- **HTTP Routing**: Uses `bxum.Router` directly inside `w.fetch { mut r => ... }`, including `r.sse` (for deployment event streaming and build logs), `r.stream`, and `r.receive` (streaming artifact/asset uploads without buffering large payloads in WASM heap).
- **Stateful Coordinators as Blood Durable Objects**:
  - `CronScheduler`: Schedules and dispatches tenant cron triggers via `on.alarm`.
  - `UsageCounter`: Per-org/per-project metered request, CPU, storage, and AI counters with plan-limit enforcement.
  - `BuildManager` / `BuildScheduler`: Serializes remote GitHub builds, stores build log chunks in DO SQLite, and streams live build output.
  - `ProjectSecret`: Encrypted per-project secret store (AES-256-GCM sealed at rest) with versioned rotation.
  - `ManagedWorkflowControl`: Tracks tenant workflow runs and retention limits.
  - `AuthChallengeStore`: Short-lived WebAuthn Passkey challenges, Email OTP codes (with rate-limiting & attempt counters), and CLI OAuth device/authorization codes.
- **Standalone Mode**: Because `elmofire-api`'s routing and business logic are written against `bxum.Router` and a thin `Storage`/`Host` effect interface, a thin native wrapper (`elmofire-cli` / `elmofire serve`) can also boot the control plane directly with `bxum.server` + `bsqlite` during single-binary local development or initial bootstrap.

---

## 3. Code & Artifact Storage (`blade.artifact`)

All deployable code, Worker modules, static asset segments, and tenant Git repositories are stored using BLADE's **`artifact`** namespace (`pkg/artifact`).

### 3.1 Storage Layout

Each namespace maps to a single `$D1` system object named `artifacts/<namespace>` (via `artifact.store_name(ns)`), providing atomic single-transaction compare-and-swap across three tables:

| Table | Role in elmofire |
|---|---|
| `artifact_repos` | One row per repository/store incarnation keyed by validated name (`validate_repo_name`). Deletion removes the row so recreation mints a fresh `repo_id` and can never alias prior data. Lifecycle states: `STATUS_CREATING`, `STATUS_FORKING`, `STATUS_IMPORTING`, `STATUS_READY`. |
| `artifact_refs` | Maps `(repo_id, name)` -> 40-hex Git OID (`validate_oid`, `validate_ref`). Tracks active deployments (`refs/deployments/<deploy_id>`), active production/preview pointers (`refs/heads/prod`, `refs/heads/preview/<id>`), and Git branches. |
| `artifact_blobs` | Content-addressed blobs keyed by lowercase hex SHA-256, chunked transparently when exceeding single-row limits (`CONTENT_MAX`, `BUNDLE_MAX`). |

### 3.2 Namespace Mapping

| Namespace | Purpose |
|---|---|
| `artifacts/sys-workers-<project_id>` | Content-addressed Worker module store (`workerModuleStore: true`). `POST /projects/:id/deploy/worker-upload-urls` checks `artifact_blobs` by SHA-256 and returns signed upload URLs **only for missing modules**. |
| `artifacts/sys-assets-<project_id>` | Deployment static asset segments (`assetSegments: true`). Supports hashed asset deduplication and cross-deployment skew fallback during cutovers. |
| `artifacts/sys-releases-<project_id>` | Immutable release pack manifests (resolved `wrangler.json`, module map, asset manifest, `_headers`, `_redirects`, `.assetsignore`, DO migrations) enabling instant `POST /projects/:id/rollback`. |
| `artifacts/<tenant_ns>` | User-facing Void `artifacts` capability binding, exposing Git smart-HTTP push (`X-Artifacts-Push-Policy: fast-forward | any`, `PUSH_DEFAULT = 32 MiB`, `PUSH_MIN = 1 MiB`, `PUSH_MAX = 1 GiB`), bundle uploads (`BUNDLE_MAX`), and HMAC-signed webhooks (`WEBHOOK_SIGNATURE_HEADER`, `WEBHOOK_DELIVERY_HEADER`, max 64 events/POST, 10s timeout). |

### 3.3 Signed Upload URLs (Direct Upload Protocol)

The `void` CLI uploads Worker modules and asset segments directly to presigned URLs returned by the API:
- In **single-node mode**, `elmofire-api` mints HMAC-SHA256-signed upload URLs pointing to its own streaming ingest endpoint (`PUT /internal/upload/:kind/:projectId/:sha256?exp=...&sig=...`), which streams via `bxum.BodyStream` (`r.receive`) directly into `artifact_blobs`, verifying the SHA-256 digest on completion.
- In **fleet/S3 mode**, `elmofire-api` can optionally return S3/R2 presigned `PUT` URLs or proxy through the same streaming endpoint before replicating to the fleet bucket.

---

## 4. Workload Identity & Federation (`blade.oidc`)

elmofire incorporates BLADE's **`oidc`** package (`pkg/oidc`) for cryptographic identity across both the platform and tenant Workers:

1. **Node OIDC Issuer**:
   - Exposes standard OIDC discovery and JWKS at:
     - `GET /_blade/oidc/accounts/{account}/.well-known/openid-configuration`
     - `GET /_blade/oidc/accounts/{account}/jwks.json`
   - Uses P-256 ECDSA keys (`oidc.generate_key`, deterministic RFC 6979 `oidc.p256_sign`, `oidc.p256_verify`) managed by `oidc.Mint` with key rotation and failure backoff (`KEY_FAILURE_BACKOFF_SECONDS`).
2. **Tenant Deployment Identity (`DeployIdentity`)**:
   - Every deployed Worker receives a deterministic `worker_id` and subject `worker:{worker_id}`.
   - When a project declares `oidc_tokens` or `federated_credentials` bindings, `elmofire-api` records `issuer` and `federated_issuer` (`{issuer}/federated`) in the deployment record and returns them in deployment metadata.
3. **Federated Credential Exchange (Zero-Secret External Calls)**:
   - Tenant Workers can call AWS (`aws_call` + `sign_aws` SigV4), GCP (`gcp_sts_call`, `gcp_access_call`, `gcp_idtoken_call`, `gcp_oauth_call`, `gcp_signjwt_call`), OpenAI (`openai_call`), and Anthropic (`anthropic_call`) without storing static long-lived API keys.
   - `blade egress` attaches freshly minted JWTs (`oidc.attach`), enforces strict URL allowlists (`oidc.authorize`), and caches exchanged credentials with `credential_window` refresh margins and `EVICT_AFTER_401_MS` eviction.
4. **GitHub Actions OIDC (`POST /auth/github-oidc`)**:
   - Verifies GitHub Actions OIDC JWTs against `https://token.actions.githubusercontent.com/.well-known/openid-configuration` (issuer, audience matching `apiUrl`, `repository`, `ref`, and project GitHub connection authority) to mint short-lived deploy tokens for passwordless CI deployments.

---

## 5. Authentication & PaaS Identity Model

### 5.1 Passkey Human Authentication

elmofire is designed as a modern PaaS with phishing-resistant, passwordless-by-default authentication. The **Passkey is mandatory for login**: a valid WebAuthn assertion alone opens the session. There is no password, and Email OTP alone never logs anyone in.

| Role | Mechanism | Details |
|---|---|---|
| **Login Credential (Sole)** | **WebAuthn Passkey** | FIDO2/WebAuthn resident key (`discoverable credential`) using ES256 (P-256 verified via `blade.oidc.p256_verify`) or Ed25519. Supports multiple passkeys per user (laptop, YubiKey, phone) with sign-count replay detection and RP ID bound to the API origin. |
| **Email-Ownership Proof** | **Email OTP** | 6-digit CSPRNG numeric code, SHA-256 hashed at rest, 10-minute TTL, max 5 verification attempts per challenge, per-email & per-IP rate limiting. Delivered via `elmofire-email` (SMTP / configured mail transport; logged to stdout in local dev mode). A valid OTP mints only a short-lived, single-use, email-bound **enrollment authorization** (`ee_...`, 10-minute TTL) that authorizes registering an additional or replacement passkey for an account that already holds keys — never a session. The very first key needs no grant and enrolls directly. |
| **Optional Federation** | **GitHub OAuth / OIDC** | Enabled via platform auth config (`github`, `oidc` login methods). Links GitHub identity for repo access and optionally allows federated sign-in subject to signup allowlist/admission policy. |

**Login Flow:**
1. User visits `/auth/login` (or is redirected there by `void auth login` / `/oauth/authorize`).
2. **Passkey**: User authenticates with Passkey (conditional UI / discoverable credential, or email lookup -> WebAuthn `navigator.credentials.get()`). `POST /auth/passkey/verify` checks the assertion (including sign-count replay detection) and immediately mints the session: an `HttpOnly; Secure; SameSite=Lax` signed session cookie (`bxum.extra.PrivateCookieJar`) plus the bearer form of the same token (cookie for browsers, bearer for the CLI), then completes any pending CLI callback or OAuth approval.
3. **Signup**: For new users during onboarding/invitation, the user registers their initial Passkey directly (`navigator.credentials.create()` -> `POST /auth/passkey/verify` with `kind: "registration"` and no grant — `POST /auth/passkey/options` reports `hasKeys: false` so the UI offers this path), which enrolls the key and mints the first session.
4. **Lost passkey / add key**: The user proves email ownership via Email OTP to obtain an enrollment authorization, then enrolls a new key with a WebAuthn registration ceremony: logged-out users call `POST /auth/recover` (existing accounts only — recovery never creates accounts, and mints no session; the user signs in with the new passkey next), while signed-in users enroll additional keys via `POST /auth/passkey/add` (session + grant, no new session minted).

**Security tradeoff (by design):** whoever can read the mailbox can enroll a replacement passkey and take over the account. Email takeover equals account takeover. There are no pre-generated recovery codes and no admin-override login: the mailbox is the root of trust for key rotation, and rotation always requires a fresh WebAuthn ceremony — a grant alone never authenticates.

### 5.2 Void CLI & Programmatic Authentication

- **Interactive CLI Login (`void auth login`)**:
  1. CLI fetches `GET /.well-known/void-platform` to discover `apiUrl` and enabled `authentication.methods`.
  2. CLI starts a local loopback callback server and opens `<apiUrl>/auth/login?redirect_uri=...&state=...&code_challenge=...` (or `/oauth/authorize` PKCE flow).
  3. User completes Passkey sign-in in the minimal Inertia UI and clicks **Approve CLI Access** (`/oauth/approve` or `/auth/link/confirm`).
  4. CLI exchanges the authorization code via `POST /auth/exchange` or `POST /oauth/token` (or `POST /auth/cli/token`) to obtain a scoped bearer token.
- **Headless CI/CD (`VOID_TOKEN`)**:
  - Project-scoped tokens (`POST /projects/:projectId/tokens`) with fine-grained scopes (`deploy`, `secrets:read`, `secrets:write`, `logs:read`, `admin`) and expiration/renewal (`POST /projects/:projectId/tokens/:credentialId/renew`).
  - GitHub Actions OIDC (`POST /auth/github-oidc`).
- **Bootstrap Setup (`/setup`, `/auth/bootstrap`)**:
  - On a fresh single-node instance with zero users, `/.well-known/void-platform` reports `authentication.setupPending: true`.
  - First-run operator visits `/setup` (guarded by a one-time bootstrap secret printed at startup) to register the initial owner account (Passkey + verified email) and configure platform base domain & SMTP settings.

---

## 6. Minimal Headless-First UI (Inertia in `bxum` + Ilha + `coatx` + `@ilha/ui-sdk`)

elmofire intentionally avoids shipping a full web dashboard in v1. All project management, deployments, logs, domains, and secrets are driven by the `void` CLI and HTTP API. Only browser-mandatory flows have UI pages.

### 6.1 Pages in Scope

| Route | Inertia Component | Purpose |
|---|---|---|
| `/setup` | `Auth/Bootstrap` | First-run platform initialization (bootstrap secret -> owner email -> OTP -> Passkey enrollment). |
| `/auth/login` | `Auth/Login` | Passkey-only PaaS sign-in, plus optional GitHub OAuth button. Lost passkeys recover through an in-page Email OTP -> replacement-key enrollment flow. |
| `/auth/register` | `Auth/Register` | Invite-gated or allowlisted signup: Email -> Passkey registration (direct first-key enrollment, no OTP). |
| `/auth/link` & `/oauth/authorize` | `Auth/CliApprove` | Displays requesting CLI/OAuth client, requested scopes, and Approve/Deny actions (`POST /auth/link/confirm`, `POST /oauth/approve`). |
| `/invite` | `Auth/InviteAccept` | Displays project/org invitation details and accepts/declines after authentication. |
| `/email/destinations/confirm` | `Auth/EmailConfirm` | Confirms a project email destination address. |
| `/auth/error` & `/signup-restricted` | `Auth/Error` | Clean error / admission-policy feedback pages. |

### 6.2 Inertia Protocol Layer (`bxum.inertia` + `@ilha/inertia`)

elmofire uses **`bxum.inertia`** (`bxum` v0.7.0+) on the Blood backend and **`@ilha/inertia`** on the Ilha frontend (wrapped in `pkg/ui`, `elmo.ui`):

- **Server (`bxum.inertia`)**:
  - `bxum.inertia.layer(mut r, config)` negotiates full HTML documents vs Inertia v3 JSON visits (`X-Inertia: true`), checks `X-Inertia-Version` (returning `409 Conflict` + `X-Inertia-Location` on asset version drift), supports partial reloads (`X-Inertia-Partial-Data`, `X-Inertia-Partial-Except`, `X-Inertia-Partial-Component`), deferred props (`page.defer`), shared props (`bxum.inertia.share`), flash/validation error handoff cookies, and optional SSR (`Config.with_ssr()`).
  - Runs seamlessly inside both a BLADE Blood Worker (`provide { worker.Live }`, which satisfies `bxum.inertia.Rendering`) and standalone `bxum.server`.
- **Client (`@ilha/inertia` + `coatx` + `@ilha/ui-sdk`)**:
  - `createInertiaApp` mounts Ilha pages in place without a virtual DOM.
  - Styled with precompiled `coatx/styles.css` + `coatx/themes.stylex` (`theme("dark")`) and `coatx/*` recipes (`card`, `button`, `input`, `input-otp`, `alert`, `badge`, `label`).
  - Accessible headless behaviors from `@ilha/ui-sdk/*` (`Button`, `OTPInput` 6-digit slot input) paired with `@ui-sdk/core/layer.css`.

---

## 7. Void Platform HTTP API Contract

All API errors follow the Void Platform error envelope:

```json
{
  "error": "project_slug_taken",
  "message": "A project with slug 'my-app' already exists."
}
```

Standard platform error codes supported:
- `unauthorized` (401), `forbidden` (403), `not_found` (404)
- `project_slug_taken` (409), `deployment_in_progress` (409)
- `quota_exceeded` (402/429), `rate_limited` (429, with `Retry-After`)
- `platform_busy` (503, with `retryAfterSeconds` & `Retry-After`), `platform_disabled` (503)

### 7.1 Discovery, Health & Bootstrap

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness & DB readiness check (`SELECT 1 FROM users LIMIT 1`). |
| `GET` | `/.well-known/void-platform` | Void Platform Discovery Document (`schemaVersion: 3`, `apiUrl`, `proxyUrl`, `applicationDomain`, `applicationRouting`, `authentication`, `capabilities`, `directWorkerUpload: true`, `workerModuleStore: true`, `assetSegments: true`, `usageProtocolVersion: 2`). |
| `GET` | `/.well-known/oauth-authorization-server` | RFC 8414 OAuth2 metadata for CLI & connected apps. |
| `GET` | `/capabilities` | Active `PlatformCapabilities` flags (`ai`, `customDomains`, `email`, `githubActions`, `githubOAuth`, `managedBuilds`, `artifacts`, `dynamicWorkers`, `analyticsEngine`, etc.). |
| `GET` | `/setup` | Inertia first-run bootstrap page (only when `setupPending: true`). |
| `POST` | `/auth/bootstrap` | Begins initial admin Passkey + Email OTP bootstrap. |
| `POST` | `/auth/bootstrap/confirm` | Completes initial admin bootstrap and locks `/setup`. |

### 7.2 Authentication, OAuth2 & User Session

| Method | Path | Description |
|---|---|---|
| `GET` | `/auth/login` | Inertia Passkey login page (supports CLI `redirect_uri` & `state`). |
| `POST` | `/auth/passkey/options` | Issues WebAuthn assertion/registration challenge (`AuthChallengeStore` DO). |
| `POST` | `/auth/passkey/verify` | Verifies P-256/Ed25519 WebAuthn assertion (or registration — grant-free for the first key, grant-backed once keys exist) and mints the session directly. |
| `POST` | `/auth/passkey/add` | Enrolls an additional passkey for the signed-in user (session + OTP-issued enrollment grant); mints no session. |
| `POST` | `/auth/recover` | Enrolls a replacement passkey for an existing account (OTP-issued enrollment grant + registration ceremony); mints no session. |
| `POST` | `/auth/otp/send` | Sends 6-digit Email OTP (rate-limited). |
| `POST` | `/auth/otp/verify` | Verifies Email OTP and returns a short-lived, single-use, email-bound enrollment authorization — never a session. |
| `GET` | `/auth/callback` | External OAuth (GitHub / OIDC) callback. |
| `GET` / `POST` | `/auth/link`, `/auth/link/confirm` | CLI browser approval & account linking. |
| `POST` | `/auth/exchange` | Exchanges CLI auth code for bearer token. |
| `POST` | `/auth/cli/token` | Mints/refreshes CLI bearer token. |
| `POST` | `/auth/logout` | Revokes current session. |
| `POST` | `/auth/github-oidc` | Exchanges GitHub Actions OIDC JWT for short-lived deploy token. |
| `GET` / `POST` | `/oauth/authorize`, `/oauth/approve`, `/oauth/token`, `/oauth/userinfo`, `/oauth/revoke` | OAuth2 PKCE flow for CLI & third-party apps. |
| `GET` | `/me` | Authenticated user profile, orgs, and active capabilities. |
| `POST` | `/me/sessions/revoke` | Revokes all or selected user sessions. |

### 7.3 Projects, Deployments, Assets & Rollbacks

| Method | Path | Description |
|---|---|---|
| `GET` | `/projects` | Lists accessible projects (scoped by org/membership/token). |
| `GET` | `/projects/choices` | Lightweight project selector list for CLI prompts. |
| `GET` | `/projects/resolve` | Resolves project by `slug` or `name` query parameter. |
| `POST` | `/projects` | Creates a project, validates unique slug, allocates default bindings. |
| `GET` | `/projects/:id` | Project metadata, active production deployment, URLs, bindings summary. |
| `DELETE` | `/projects/:id` | Soft/hard deletes project, drains BLADE cells, cleans up `blade.artifact` repos & storage. |
| `POST` | `/projects/:id/deploy/preflight` | Validates deployment manifest, compatibility flags, bindings, `assetSegments: true`, quotas, and returns required resource provisioning plan. |
| `GET` | `/projects/:id/deploy/subdomains` | Returns assigned production/preview hostnames for the project. |
| `POST` | `/projects/:id/deploy/worker-upload-urls` | Accepts `{ modules: [{ path, sha256, size }], store: true }`; queries `blade.artifact` `artifact_blobs` and returns presigned upload URLs only for missing digests. |
| `POST` | `/projects/:id/deploy/upload-urls` | Legacy per-asset presigned upload URLs. |
| `POST` | `/projects/:id/deploy/asset-segment-urls` | Segment-based asset bundle upload URLs backed by `blade.artifact`. |
| `POST` | `/projects/:id/deploy` | Finalizes deployment: verifies uploaded digests, provisions bindings (D1/KV/R2/DO/Queue/Cron/Workflow/Artifacts), applies D1 migrations, stages release pack in `blade.artifact`, atomically switches routing in `elmofire-edge`, and returns deployment record. |
| `GET` | `/projects/:id/deployments` | Lists deployment history with status, commit/source, and rollback eligibility. |
| `GET` | `/projects/:id/deployments/:deploymentId/events` | **SSE stream** (`bxum` `r.sse`) reporting real-time deployment phases (`staging`, `migrating`, `activating`, `live`, `failed`). |
| `POST` | `/projects/:id/deployments/:deploymentId/cancel` | Cancels an in-flight deployment. |
| `POST` | `/projects/:id/rollback` | Atomically points active routing record back to a retained release pack in `blade.artifact` and reloads `elmofire-edge`. |
| `POST` | `/projects/:id/revalidate` | Triggers ISR cache revalidation for paths/tags. |
| `POST` | `/projects/:id/prerender-token` | Mints short-lived prerender bypass token. |

### 7.4 Previews

| Method | Path | Description |
|---|---|---|
| `POST` | `/previews` | Creates a preview deployment target. |
| `POST` | `/preview-deployment-requests` | Requests preview deployment approval/allocation. |
| `POST` | `/previews/:id/launch` | Activates a private/public preview deployment. |
| `ALL` | `/preview-serve/:id` | Authenticated preview proxy/gate for private checkpoint previews. |

### 7.5 Secrets, Feature Flags, Databases, Durable Objects & Domains

| Method | Path | Description |
|---|---|---|
| `GET` | `/projects/:id/secrets` | Lists secret names & metadata (never plaintext values). |
| `PUT` / `DELETE` | `/projects/:id/secrets/:name` | Sets (AES-256-GCM encrypted in `ProjectSecret` DO) or removes a secret and triggers cell env reload. |
| `PUT` | `/projects/:id/flags/:key` | Sets a project feature flag. |
| `GET` | `/projects/:id/resources` | Lists provisioned BLADE bindings (D1, KV, R2, DO, Queues, Workflows, Artifacts). |
| `POST` | `/projects/:id/database` | Provisions/queries project D1 database metadata. |
| `GET` / `PUT` | `/projects/:id/database-url` | Reads or configures external database connection URL (optional override). |
| `POST` | `/projects/:id/database/restore` | Restores D1 SQLite database from a point-in-time snapshot/LTX bookmark. |
| `GET` | `/projects/:id/migrations` | Lists applied and pending D1 SQL migrations. |
| `POST` | `/projects/:id/migrations/apply` | Applies SQL migrations transactionally against the project's `$D1` object. |
| `POST` | `/projects/:id/migrations/rename` | Renames a recorded migration entry. |
| `GET` | `/projects/:id/durable-objects` | Lists active Durable Object classes & storage usage. |
| `GET` / `DELETE` | `/projects/:id/durable-objects/:className` | Inspects deletion status or schedules deletion of a DO class. |
| `GET` / `POST` | `/projects/:id/domains` | Lists or attaches a custom domain (generates HTTP DCV / TXT verification challenge). |
| `GET` / `DELETE` | `/projects/:id/domains/:domainId` | Checks domain verification/TLS status or detaches custom domain. |

### 7.6 Logs, Analytics, Usage & Quotas

| Method | Path | Description |
|---|---|---|
| `GET` | `/projects/:id/logs` | Queries or streams (SSE/NDJSON) runtime console/exception logs ingested by `elmofire-tail`. |
| `GET` | `/projects/:id/requests` | Queries recent HTTP request summaries (status, latency, path, colo/node). |
| `GET` | `/projects/:id/usage` | Project-level metered usage (requests, CPU ms, D1/R2/KV storage, AI tokens, email). |
| `GET` | `/usage` | Account/org-level usage & quota limits. |
| `GET` | `/projects/:id/analytics`, `/projects/:id/analytics/breakdown` | Aggregated traffic series & breakdowns (pages, referrers, countries, devices, browsers). |
| `PUT` | `/projects/:id/analytics/settings` | Configures analytics collection level (`full` vs `minimal`). |

### 7.7 GitHub OAuth & Managed Remote Builds

| Method | Path | Description |
|---|---|---|
| `GET` | `/github/install-url`, `/github/installations`, `/github/link-url`, `/github/link-callback`, `/github/callback` | GitHub App / OAuth installation & account linking. |
| `GET` / `POST` / `PATCH` / `DELETE` | `/projects/:id/github` | Connects/updates/disconnects a GitHub repository, production branch, preview branch policy, and build settings. |
| `POST` | `/webhooks/github` | Verifies `X-Hub-Signature-256` HMAC, enqueues build in `BuildScheduler` DO, and reports GitHub Check Runs. |
| `GET` | `/projects/:id/builds` | Lists remote builds and statuses. |
| `GET` | `/projects/:id/builds/:buildId/logs` | Streams or fetches remote build logs from `BuildManager` DO SQLite. |

### 7.8 Email Gateway

| Method | Path | Description |
|---|---|---|
| `GET` | `/projects/:id/email/settings`, `/usage`, `/logs` | Project email configuration, send/receive quotas, and delivery logs. |
| `GET` / `POST` / `DELETE` | `/projects/:id/email/destinations`, `/:destId` | Manages verified forwarding/recipient destinations. |
| `GET` / `POST` | `/email/destinations/confirm` | Confirmation endpoint & Inertia page for email destination verification. |
| `PUT` | `/projects/:id/email/alias` | Configures inbound email alias on the shared platform domain. |
| `GET` / `POST` / `DELETE` | `/projects/:id/email/domains`, `/:domain` | Manages custom sending/receiving email domains (SPF/DKIM/DMARC DNS records, `rotate-secret`, `sync`, operation polling). |

### 7.9 Multi-Tenant Orgs, Teams, RBAC, Project Tokens & Zero Trust

| Method | Path | Description |
|---|---|---|
| `GET` / `PATCH` / `DELETE` | `/projects/:id/members`, `/:userId`, `POST /:id/leave` | Project/org RBAC (`owner`, `admin`, `developer`, `viewer`). |
| `GET` / `POST` / `DELETE` | `/projects/:id/invitations`, `/:invitationId`, `/:invitationId/resend` | Manages team invitations (delivered via Email Gateway). |
| `GET` | `/me/project-invitations` | Lists pending invitations for the authenticated user. |
| `POST` | `/project-invitations/:invitationId/accept`, `/decline` | Accepts or declines an invitation. |
| `GET` / `POST` / `DELETE` | `/projects/:projectId/tokens`, `/:credentialId`, `/:credentialId/renew` | Manages scoped CI/CD project tokens (`VOID_TOKEN`). |
| `GET` / `PUT` | `/projects/:id/zero-trust` | Configures project access protection (public, platform-authenticated, or custom OIDC/IP policy). |
| `POST` | `/projects/:id/zero-trust/reconcile` | Reconciles edge zero-trust rules. |
| `ALL` | `/operator/v1/*` | Headless operator/admin CLI endpoints (users, plans, quotas, signup allowlist, platform status/pause, auth config). |

### 7.10 Internal Service-to-Service Endpoints

Authenticated via a mutually verified internal HMAC / mTLS / Unix-socket token (never exposed publicly):

- `POST /internal/resolve-worker`: Resolves incoming hostname/path -> active deployment release pack + bindings + zero-trust policy for `elmofire-edge`.
- `POST /internal/resolve-resource`: Maps logical binding IDs to BLADE partition/store coordinates.
- `POST /internal/authorize-proxy`: Authorizes `elmofire-proxy` requests (AI, remote bindings, OIDC federation) and records usage.
- `POST /internal/ai-logging`: Persists AI usage/latency records.
- `POST /internal/revalidate`: Dispatches ISR cache purge to `$Cache` objects.
- `POST /internal/email/*`: Inbound email route resolution and outbound domain credential lookup.
- `POST /internal/github-webhook`: Internal ingress handoff for verified webhooks.

---

## 8. Mapping Void Bindings & Runtime onto BLADE

Every Cloudflare/Void binding declared by a tenant app maps cleanly to a native BLADE primitive:

| Void / Cloudflare Binding | BLADE Runtime Backing | Isolation & Tenancy |
|---|---|---|
| **Worker Script (JS/TS or Blood WASM)** | `blade cell` (Bless JS VM or Blood WASM interpreter) | `bwrap` + `seccomp` jail, 64 MiB VM heap, configurable `limits.cpu_ms` & `limits.subrequests`. |
| **Static Assets (`ASSETS`)** | `blade.artifact` (`sys-assets-<project_id>`) materialized read-only to `/assets` + skew fallback | Per-project read-only bind mount; `.assetsignore`, `_headers`, `_redirects` enforced by `js/assets.ts`. |
| **D1 (`DB`)** | BLADE `$D1` system Durable Object (`DATA/part-X/$D1/<id>.sqlite`) | One SQLite file per database; single-writer actor; transactional migrations; snapshot restore. |
| **KV (`KV`)** | BLADE `$KV` system Durable Object | Content-addressed blob rows, TTL expiry, scoped per project binding ID. |
| **R2 (`BUCKET`)** | BLADE `$R2` system Durable Object (local blob chunks in v1; S3-backed in fleet mode) | Streaming multipart uploads, SHA-256/MD5 checksums, optional SSE-C AES-256-GCM. |
| **Durable Objects** | Native BLADE Durable Objects (`DATA/part-X/<project>_<class>/<id>.sqlite`) | Class names prefixed by `project_id` to prevent cross-tenant class collisions; hibernation via `pkg/delta`; WebSockets & SQLite storage supported. |
| **Queues** | BLADE `$Queue` system Durable Object | At-least-once delivery to project consumer Worker with configurable batch size & retries. |
| **Cron Triggers** | BLADE `$Cron` + `CronScheduler` DO | Per-project trigger schedule registered on deployment activation, cleaned up on delete. |
| **Workflows** | BLADE `$Workflow_<sha256>` private actor classes | Durable step journal, sleep/backoff alarms, event FIFO, pause/resume/restart. |
| **Service Bindings** | BLADE multi-worker `--service` / switch routing | Same-node switch hop with subrequest budget accounting and `project_id` grant verification. |
| **Tail Workers / Logs** | BLADE `pkg/cell` Tail Producer -> `elmofire-tail` | Captures `console.*`, uncaught exceptions, wall/CPU time, outcome (`ok`, `exceededCpu`, `exceededMemory`, `exception`). |
| **Artifacts (`ARTIFACTS`)** | `blade.artifact` (`$D1` `artifacts/<project_ns>`) | Full Git repository & blob storage with smart-HTTP push and webhooks. |
| **OIDC / Federated Creds** | `blade.oidc` + `blade egress` | Zero-secret AWS/GCP/OpenAI/Anthropic calls with strict allowlists and credential caching. |
| **Workers AI (`AI`)** | `blade egress` `--ai-endpoint` + `elmofire-proxy` | Routes `env.AI.run()` to configured OpenAI-compatible / vLLM / Ollama / Cloudflare upstream with per-project quota metering and SSE streaming. |
| **Email (`EMAIL`)** | `elmofire-email` | Outbound sends checked against verified destinations/domains; inbound routed to tenant `email()` handler. |
| **ISR / Cache (`caches`)** | BLADE `$Cache` system Durable Object | Per-project cache namespace; purged by `POST /projects/:id/revalidate`. |

### Multi-Tenant Routing in `elmofire-edge`

1. Incoming request arrives at `front` (HTTP/1.1, HTTP/2, or WebSocket upgrade) with `Host` header.
2. `elmofire-edge` resolves `Host` against an in-memory routing table (pushed on deploy/rollback and backed by control-plane SQLite):
   - `<slug>.<app-domain>` -> project's active production release pack.
   - `<deploy-id>--<slug>.<app-domain>` -> specific preview deployment.
   - `<custom-domain>` -> verified custom domain mapping.
3. If Zero Trust is enabled on the project, `elmofire-edge` validates the platform session / access token before forwarding to the tenant cell.
4. Tenant cells are started lazily on first request, kept warm within an LRU pool, and hibernated/evicted on idle or rolling deployment cutover (using BLADE's graceful shard drain so in-flight requests finish cleanly).

---

## 9. Control Plane Data Model (SQLite / `bsqlite`)

All tables live in the control plane SQLite database (WAL mode, `foreign_keys = ON`, monotonic numbered SQL migrations in `migrations/`):

- **Identity & Auth**:
  - `users (id, email, email_verified_at, display_name, role, status, created_at)`
  - `passkey_credentials (id, user_id, credential_id_b64u, public_key_cose, alg, sign_count, transports, label, created_at, last_used_at)`
  - `sessions (id, user_id, token_hash, passkey_verified_at, otp_verified_at, ip, user_agent, expires_at, revoked_at)`
  - `oauth_identities (id, user_id, provider, connection_id, subject, login, email, created_at)`
  - `oauth_clients (id, name, redirect_uris_json, scopes_json, created_at)`
  - `oauth_tokens (id, client_id, user_id, token_hash, refresh_hash, scopes_json, expires_at, revoked_at)`
  - `signup_allowlist (id, type, pattern, connection_id, subject, note, created_at)`
- **Multi-Tenancy, Orgs & RBAC**:
  - `orgs (id, slug, name, plan_id, created_at)`
  - `org_members (org_id, user_id, role, created_at)`
  - `projects (id, org_id, slug, name, owner_user_id, mode, active_deployment_id, analytics_mode, zero_trust_json, created_at, deleted_at)`
  - `project_members (project_id, user_id, role, created_at)`
  - `project_invitations (id, project_id, email, role, token_hash, invited_by, status, expires_at, created_at)`
  - `project_tokens (id, project_id, name, token_hash, scopes_json, created_by, expires_at, revoked_at, last_used_at)`
- **Deployments, Bindings & Domains**:
  - `deployments (id, project_id, number, environment, status, release_ref, worker_sha256, asset_manifest_json, bindings_json, oidc_identity_json, source_kind, commit_sha, created_by, created_at, activated_at)`
  - `project_resources (id, project_id, kind, binding_name, physical_id, config_json, created_at)`
  - `project_migrations (id, project_id, db_resource_id, name, checksum, applied_at)`
  - `project_domains (id, project_id, hostname, status, dcv_token, tls_status, verified_at, created_at)`
  - `project_flags (project_id, key, value_json, updated_at)`
- **GitHub, Builds & Email**:
  - `github_installations (id, user_id, installation_id, account_login, access_meta_json, created_at)`
  - `project_github_links (project_id, installation_id, repo_full_name, prod_branch, preview_branches, build_command, root_dir, updated_at)`
  - `builds (id, project_id, deployment_id, status, commit_sha, branch, pr_number, check_run_id, started_at, finished_at)`
  - `email_domains (id, project_id, domain, dkim_selector, secret_enc, status, dns_records_json, updated_at)`
  - `email_destinations (id, project_id, email, confirmed_at, confirm_token_hash, created_at)`
- **Observability & Quotas**:
  - `plans (id, name, limits_json)`
  - `usage_rollups (org_id, project_id, period_start, metric, value)`
  - `runtime_logs (id, project_id, deployment_id, ts_ms, level, outcome, cpu_ms, wall_ms, message_json)`
  - `request_logs (id, project_id, deployment_id, ts_ms, method, path, status, duration_ms, bytes_out)`
  - `platform_settings (key, value_json, revision, updated_at)`

---

## 10. Workspace Layout (`~/Developer/elmo`)

```text
~/Developer/elmo/
├── workspace.blood              # Blood workspace manifest (packages + local/git deps on blade & bxum)
├── package.lock                 # Locked Blood dependencies
├── wrangler.json                # BLADE config to run elmofire-api as a Blood Worker + DOs
├── SPEC.md                      # This specification
├── migrations/                  # Control plane SQLite schema migrations
├── pkg/
│   ├── core/                    # Domain types, Void error codes, capability flags, ID/slug validation
│   ├── db/                      # SQLite (bsqlite / $D1) repository layer & migration runner
│   ├── auth/                    # WebAuthn Passkey (P-256 via blade.oidc), Email OTP, sessions, OAuth2, GitHub OIDC
│   ├── inertia/                 # Inertia.js protocol middleware & response builder for bxum
│   ├── artifacts/               # Higher-level wrapper over blade.artifact (worker module store, asset segments, releases)
│   ├── api/                     # Complete Void Platform HTTP API routes on bxum.Router
│   ├── coordinators/            # Blood Durable Objects (CronScheduler, UsageCounter, BuildManager, ProjectSecret, AuthChallengeStore)
│   ├── edge/                    # elmofire-edge multi-tenant router & cell lifecycle manager on BLADE packages
│   ├── proxy/                   # AI proxy, OIDC federation proxy, ISR revalidator
│   ├── tail/                    # Tail worker ingesting runtime logs & request metrics
│   ├── email/                   # Inbound/outbound email gateway + OTP mailer
│   ├── builder/                 # Jailed bwrap remote build runner for GitHub webhooks
│   └── cli/                     # `elmo` operator binary (serve, migrate, bootstrap, doctor, fleet-enable)
├── ui/                          # Minimal Inertia UI (@ilha/ + coatx + @ilha/ui-sdk)
│   ├── package.json
│   ├── src/
│   │   ├── app.tsx              # Ilha + Inertia router adapter
│   │   ├── layouts/AuthLayout.tsx
│   │   └── pages/
│   │       ├── Bootstrap.tsx
│   │       ├── Login.tsx        # Passkey-only sign-in + lost-passkey email recovery
│   │       ├── Register.tsx
│   │       ├── CliApprove.tsx
│   │       ├── InviteAccept.tsx
│   │       ├── EmailConfirm.tsx
│   │       └── Error.tsx
│   └── dist/                    # Prebuilt static bundle embedded/served by elmofire-api
└── tests/
    ├── unit/                    # Blood unit tests (`blood test`)
    ├── api/                     # Void API contract tests
    └── e2e/                     # Real `void` CLI E2E suite (`VOID_API_URL=... npx void connect && npx void deploy`)
```

---

## 11. Security & Isolation Boundaries

1. **Tenant Code Isolation**: Every tenant Worker and Durable Object executes inside a BLADE `bwrap` + `seccomp` jail with no host filesystem access, no direct network access, memory cap (64 MiB/VM), CPU cap (`limits.cpu_ms`), and subrequest cap (`limits.subrequests`).
2. **One-Way Trust**: `keeper` does not trust `front`; `front` treats frames as hostile; `cell` treats host calls as hostile; `elmofire-api` verifies every signed upload digest and enforces `project_id` scoping on every binding (`$D1`, `$KV`, `$R2`, DO class prefix, `artifacts/<ns>`).
3. **Egress SSRF Protection**: All tenant outbound `fetch`, WebSockets, TCP sockets, and OIDC/AI calls go through `blade egress`, which resolves DNS once and blocks private/loopback/link-local/NAT64/multicast ranges unless explicitly allowlisted.
4. **Secrets & Cryptography**:
   - Project secrets are encrypted at rest with AES-256-GCM using a master key held outside tenant jails (never exposed to `front` or tenant `cell`s except as bound `env` vars for that specific project).
   - Because Blood's TLS/crypto is early pre-alpha, production deployments should terminate external TLS at a hardened reverse proxy (e.g., Caddy or Nginx) in front of `elmofire-api` and `elmofire-edge`, with automated ACME/HTTP-01 integration for custom domains.
5. **Auth Hardening**: Passkey assertions enforce exact RP ID, origin, challenge single-use TTL, and user-presence/verification flags; Email OTP enforces constant-time comparison, 5-attempt lockout, and exponential backoff; all cookies are `HttpOnly`, `Secure`, `SameSite=Lax`.

---

## 12. Fleet & Multi-Node Evolution Path (Post-v1)

v1 runs on a single node (SQLite + local disk), but every boundary is designed so multi-node BLADE fleet can be enabled without API or tenant changes:

1. **Tenant State**: Enable BLADE `--bucket s3://...` and `--confirm peers`. Durable Objects, `$D1`, `$KV`, `$R2`, `$Queue`, and `artifacts/<ns>` automatically replicate via LTX frames and peer voting with zero tenant code changes.
2. **Artifact Storage**: `blade.artifact` `$D1` namespaces replicate automatically via BLADE fleet, and large blobs can optionally spill directly to the shared S3/R2 bucket.
3. **Control Plane DB**: Control plane SQLite can run on a BLADE `$D1` system object (replicated via fleet) or swap the `pkg/db` repository backend to PostgreSQL (using `bxum`'s Postgres stack) for multi-region control plane replicas.
4. **Routing Propagation**: `elmofire-edge` nodes subscribe to deployment activation events via the fleet bucket / control-plane SSE stream to update their host routing tables.

---

## 13. Phased Implementation Plan

| Milestone | Scope | Exit Criteria |
|---|---|---|
| **M0 — Skeleton & Stack Wiring** | Initialize `~/Developer/elmo` Blood workspace (`blade`, `bxum`, `bsqlite`), `elmofire-api` Blood Worker entrypoint, `migrations/`, `pkg/inertia`, and `ui/` (`@ilha/` + `coatx` + `@ilha/ui-sdk`). | `blood test` passes; `GET /health` & `GET /.well-known/void-platform` respond; Inertia shell renders `Auth/Bootstrap` with `coatx` styling. |
| **M1 — PaaS Auth & CLI Login** | Implement Passkey login (via `blade.oidc` P-256) + Email OTP as enrollment proof, `/setup` bootstrap, `/auth/*`, `/oauth/*`, `/me`, `project_tokens`, and `POST /auth/github-oidc`. | `VOID_API_URL=... npx void connect <url>` and `npx void auth login` succeed end-to-end in a browser with a Passkey; `VOID_TOKEN` works headlessly. |
| **M2 — Core Deploy Loop & `blade.artifact`** | Implement `/projects/*`, `blade.artifact` worker module store & asset segment ingest, preflight, `POST /projects/:id/deploy`, SSE deployment events, rollback, and `elmofire-edge` subdomain routing. | `npx void deploy` builds and deploys a full-stack Void app (Worker + static assets) to elmofire; `<slug>.<app-domain>` serves live traffic; `npx void rollback` restores prior release. |
| **M3 — Full BLADE Bindings & Observability** | Wire D1 + migrations, KV, R2, Durable Objects, Queues, Cron (`CronScheduler`), Workflows, Service bindings, Secrets (`ProjectSecret`), Custom Domains (DCV), and `elmofire-tail` logs/requests/analytics. | Deployed Void apps using D1, KV, R2, DOs, Queues, Cron, Workflows, and Secrets pass E2E tests; `npx void logs` streams live runtime logs. |
| **M4 — GitHub Builds, AI Proxy, OIDC Federation & Email** | Implement GitHub OAuth + `/webhooks/github` + jailed `elmofire-builder`, `elmofire-proxy` (`env.AI.run()` + ISR revalidate), `blade.oidc` federated credentials, and `elmofire-email` gateway. | Git push triggers jailed remote build & auto-deploy; tenant Worker calls `env.AI.run()`, OIDC-federated cloud APIs, and inbound/outbound email. |
| **M5 — Multi-Tenant Teams, RBAC, Quotas & Hardening** | Implement Orgs, Teams, Invitations, RBAC, `UsageCounter` plan enforcement, Zero Trust project gates, `/operator/v1/*`, and full `void` CLI compatibility test suite. | Full E2E matrix passes; multi-user org isolation and quota enforcement verified; operator CLI commands functional. |

---

## 14. Verification & `void` CLI Compatibility Matrix

The primary acceptance gate is an automated E2E suite in `tests/e2e/` running the real `void` CLI against a local elmofire instance (`VOID_API_URL=http://127.0.0.1:8787`):

1. `void connect http://127.0.0.1:8787` — validates `/.well-known/void-platform` schema & capabilities.
2. `void auth login` / `void whoami` — validates Passkey + Email OTP browser flow and `VOID_TOKEN` CI flow.
3. `void deploy` (JS/TS Vite Void app + static assets) — validates preflight, deduplicated `worker-upload-urls` into `blade.artifact`, `asset-segment-urls`, SSE deploy stream, and live HTTP serving.
4. `void deploy` (second release) & `void rollback` — validates zero-downtime cutover, asset skew fallback, and instant rollback.
5. `void secret set` / `list` / `delete` — validates encrypted secret injection into tenant cells.
6. `void db migrate` — validates D1 provisioning and transactional SQL migrations.
7. `void domains add` / `list` / `remove` — validates custom domain DCV and host routing.
8. `void logs` — validates `elmofire-tail` capture and log query/streaming.
9. `void github connect` + simulated webhook — validates jailed remote build and check-run reporting.
10. Multi-tenant isolation test — verifies two projects cannot access each other's `$D1`, `$KV`, `$R2`, Durable Objects, `artifacts/<ns>`, or secrets.
