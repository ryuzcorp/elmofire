---
title: Deploy cloudflare-os on Elmofire
description: How to self-host Cloudflare's cloudflare-os workspace on Elmofire and Blade with Cap'n Web WebSocket RPC, SQLite Durable Objects, KV, R2, and password auth lock-down.
group: Guides
order: 7
---

Elmofire runs [`cloudflare/cloudflare-os`](https://github.com/cloudflare/cloudflare-os) (`workshop-backend` + `workshop-frontend`) live at [cloudflare-os.elmofire.com](https://cloudflare-os.elmofire.com) on a single self-hosted Blood + Blade + Firecracker VM — with zero Docker daemon.

This guide records the exact build configuration, the two Blade compatibility fixes required today, and what works out of the box versus what needs optional external Cloudflare bindings.

## What works out of the box

Verified live on `elmo 0.1.11` and `blade 0.1.0-beta.25`:

- **Frontend SPA & static assets:** `GET /` and immutable hashed JS/CSS bundles served through `env.ASSETS` (`run_worker_first: ["/api/*", "/api", "/blueprint-screenshot/*"]`).
- **Cap'n Web RPC over HTTP & WebSocket:** Both `POST /api` and `wss://<host>/api` (`101 Switching Protocols` through Elmofire's `/api` WebSocket relay).
- **SQLite Durable Objects, KV, and R2:** `AdminSettings`, `UserDurableObject`, `OverseerDurableObject`, `PendingLogin`, `UserDirectoryDurableObject`, `AdminAuditDurableObject`, and `FeedbackReportsDurableObject` all run on embedded SQLite; `BLUEPRINTS`, `AVATARS`, and `URL_IDS` map to KV; `BLUEPRINT_CONTENT` and `FEEDBACK_IMAGES` map to R2.
- **Bundled blueprints:** All 3 bundled blueprints (`format.document`, `format.spreadsheet`, `format.slides`) install cleanly on first request with `failureCount: 0`.
- **Password auth:** Account creation and sign-in work immediately via `UserDurableObject`.

## Build the Worker and frontend

1. Install dependencies in `cloudflare-os`:

```sh
npx --yes pnpm@11.17.0 install --frozen-lockfile
```

2. Build the bundled blueprints, backend Worker validation tree, and frontend SPA:

```sh
pnpm --filter @gadgets/workshop-backend run build:worker
node packages/workshop-backend/scripts/build-bundled-blueprints.ts
pnpm --filter @gadgets/workshop-frontend run build
```

3. Bundle `workshop-backend` into a single ESM `worker.js` with `esbuild`:

```sh
esbuild packages/workshop-backend/.wrangler/validate/src/server.ts \
  --bundle --minify --format=esm --target=es2022 --platform=neutral \
  --main-fields=module,main --conditions=workerd,worker,browser \
  --external:cloudflare:workers --external:cloudflare:workflows \
  --external:node:buffer --external:node:crypto --external:node:path \
  --external:node:zlib --external:node:stream --external:node:util \
  --external:node:os --external:node:events \
  --alias:node:fs=./shims/empty.mjs \
  --alias:node:fs/promises=./shims/empty.mjs \
  --alias:node:child_process=./shims/empty.mjs \
  --alias:node:readline=./shims/empty.mjs \
  --alias:node:async_hooks=./shims/empty.mjs \
  --outfile=deploy/worker.js
```

Across `workshop-backend`, runtime imports only use `node:buffer`, `node:crypto`, `node:path`, and `node:zlib` (all supported natively in Blade). The shimmed modules come from Node-only branches inside optional SDK dependencies.

## Required `wrangler.json` configuration

Declare explicit `durable_objects.bindings` alongside `migrations[].new_sqlite_classes`:

```json
{
  "name": "cloudflare-os",
  "main": "worker.js",
  "compatibility_date": "2026-09-04",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": "./assets",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*", "/api", "/blueprint-screenshot/*"]
  },
  "kv_namespaces": [
    { "binding": "BLUEPRINTS", "id": "blueprints" },
    { "binding": "AVATARS", "id": "avatars" },
    { "binding": "URL_IDS", "id": "url-ids" }
  ],
  "r2_buckets": [
    { "binding": "BLUEPRINT_CONTENT", "bucket_name": "blueprint-content" },
    { "binding": "FEEDBACK_IMAGES", "bucket_name": "feedback-images" }
  ],
  "worker_loaders": [{ "binding": "LOADER" }],
  "durable_objects": {
    "bindings": [
      { "name": "DO_USER", "class_name": "UserDurableObject" },
      { "name": "DO_OVERSEER", "class_name": "OverseerDurableObject" },
      { "name": "DO_ADMIN", "class_name": "AdminSettings" },
      { "name": "DO_PENDING", "class_name": "PendingLogin" },
      { "name": "DO_DIR", "class_name": "UserDirectoryDurableObject" },
      { "name": "DO_AUDIT", "class_name": "AdminAuditDurableObject" },
      { "name": "DO_FEEDBACK", "class_name": "FeedbackReportsDurableObject" }
    ]
  },
  "migrations": [
    { "tag": "v0", "new_sqlite_classes": ["UserDurableObject", "OverseerDurableObject"] },
    { "tag": "v1", "new_sqlite_classes": ["AdminSettings"] },
    { "tag": "v2", "new_sqlite_classes": ["PendingLogin"] },
    { "tag": "v3", "new_sqlite_classes": ["UserDirectoryDurableObject"] },
    { "tag": "v4", "new_sqlite_classes": ["AdminAuditDurableObject"] },
    { "tag": "v5", "new_sqlite_classes": ["FeedbackReportsDurableObject"] }
  ]
}
```

> **Current Blade limitation:** Blade `0.1.0-beta.25` does not yet export `RpcStub`, `ServiceStub`, `RpcPromise`, or `RpcProperty` from `cloudflare:workers`. Guard the `capnweb` `RpcStub.prototype` check before deploying; `subscribeToUnreadState` also hits that export until Blade adds it.

## Lock down signups after creating your account

`cloudflare-os` enables password signups by default. Once you create your account, set `DISABLE_SIGNUPS` in `wrangler.json` `vars` (with a 1-line check in `readAdminConfig`) and redeploy:

- `getServerConfig` reports `signupsEnabled: false` and `passwordAuthEnabled: true` over both HTTP and WebSocket.
- `createAccount` rejects new callers with `"New signups are currently disabled on this deployment."`
- Existing accounts keep signing in normally and all SQLite Durable Object data persists across redeploys.

## Optional external bindings not bundled by Elmofire

These bindings are optional and are not configured on the default Elmofire deployment:

- `BROWSER` (Cloudflare Browser Rendering, used for blueprint screenshots)
- `WORKERS_AI` / `CF_AI_GATEWAY` (hosted AI model catalog and gateway)
- `CF_ACCESS_AUD` / `CF_ACCESS_ISS` (Cloudflare Access SSO; password auth is active instead)
- `CF_VERSION_METADATA` (`/api/version` returns `{"version": null}`)
- `FRONTEND_ERROR_REPORTER`, `PRODUCT_ANALYTICS`, `NOTIFICATION_SERVICE_URL`

## Next steps

- Review the full [Cloudflare Worker APIs](worker-apis.md) surface.
- Learn how Elmofire manages [Firecracker microVM Containers](containers.md).
- Configure [Security & fail-closed secrets](security.md) for your instance.
