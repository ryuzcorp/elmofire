# Deploying EmDash CMS on elmofire

This directory holds the Blade-compatible `wrangler.json` template for running [EmDash CMS](https://emdashcms.com/) (`emdash@1.8.0` + `@emdash-cms/cloudflare@1.8.0` + Astro 7.5) on elmofire + `blade`.

A scaffolded starter project is prepared at `/home/ryuz/Developer/emdash` (with `wrangler.json` configured and `npm run build` verified).

## Bindings Mapped onto Blade
- `DB` (`d1_databases`) → Blade SQLite D1
- `SESSION` (`kv_namespaces`) → Blade KV (Astro/EmDash login sessions)
- `MEDIA` (`r2_buckets`) → Blade R2 object storage
- `EMDASH_ROOMS` (`durable_objects`, SQLite class `EmDashRoom`) → Blade Durable Objects
- `ASSETS` (`assets.directory = "assets"`) → Astro client static assets (21 MB built)
- `triggers.crons: ["* * * * *"]` → Blade cron scheduler

## Verified Build & Boot Status on `blade 0.1.0-beta.11`
- `npm run build` emits `.cloudflare/output/v1/workers/default/` (`bundle/entry.mjs` + `assets/`).
- `esbuild --minify` (aliasing bare `stream`/`path`/`url`/`fs` to `node:*`) produces a **5.7 MB** single-file `worker.js` — well under Blade's **16 MiB** limit.
- All **102 EmDash D1 migrations** run to completion on `blade serve` (~1.0s cold start, validated with `node --check`):
  - `GET /` → **`HTTP 200 OK`** (`<title>My Site</title>`)
  - `GET /_emdash/admin` → **`302` → `200 /_emdash/admin/setup`** (`<title>EmDash Admin</title>`)
  - `GET /_emdash/api/setup/status` → **`HTTP 200 OK`** (`{"success":true,"data":{"needsSetup":true,"step":"start",...,"authMode":"passkey"}}`)

## Blade/bsqlite Compatibility Workarounds in `scripts/deploy-emdash.sh`
Applied automatically to the bundled `worker.js` (to be removed as upstream `blade`/`bsqlite` adds full support):
1. **Exclude `_blade_%` tables** from Kysely's `sqlite_master` introspection queries.
2. **Rewrite `pragma_table_info(...)`** table-valued queries (`D1Introspector`, `columnExists`, `getTableColumns`) to `PRAGMA table_info(...)` with JS filtering/sorting.
3. **Guard `035_bounded_404_log`** `UPDATE ... FROM` dedup query when `_emdash_404_log` is empty.
4. **Skip `062_media_usage_cleanup_fence`** `CREATE TRIGGER ... WHEN EXISTS (...)` triggers.
5. **Rewrite `086_relations_structural`** `ALTER TABLE ... RENAME COLUMN` (`_emdash_content_references`) and `ALTER TABLE ... RENAME TO` (`_emdash_relations_new` → `_emdash_relations`) using create/copy/drop (preserving existing rows in `_emdash_relations_new`).
6. **Rewrite `(translation_group, lower(locale))` expression unique indexes** to `(translation_group, locale)`.
7. **Short-circuit `hasExactCaptureTriggers`** to skip creating `emdash_mu_*` media-usage capture triggers that `bsqlite` cannot parse during collection seeding/creation.
8. **Inject canonical `SITE_URL`** (defaults to `https://<slug>.<domain>`, override via `SITE_URL=...`) into `getConfiguredOrigin` because `blade serve` strips `X-Forwarded-Proto` and constructs `request.url` with `http://`; this ensures WebAuthn passkey origin verification, `__Host-` `Secure` cookies, and canonical URLs all use `https://`.

(FTS5 virtual table creation in `fts-manager` is already caught gracefully by EmDash, which falls back to `LIKE` search.)

Note: If upgrading a project whose previous deploy failed mid-migration on an older unpatched bundle, clear its stale runtime `data/` directory before serving the fresh bundle.

## Secrets (`EMDASH_ENCRYPTION_KEY`)
Never commit `.env` or `EMDASH_ENCRYPTION_KEY`. Supply it via a gitignored `.env` / Blade `--secrets` file in production.

## Deploy
```bash
VOID_TOKEN=<token> /home/ryuz/Developer/elmo/scripts/deploy-emdash.sh /home/ryuz/Developer/emdash emdash
```
