# Deploying EmDash CMS on elmofire

This directory holds the Blade-compatible `wrangler.json` template for running [EmDash CMS](https://emdashcms.com/) (`emdash@1.8.0` + `@emdash-cms/cloudflare@1.8.0` + Astro 7.5) on elmofire + `blade`.

A scaffolded starter project is prepared at `/home/ryuz/Developer/emdash` (with `wrangler.json` configured and `npm run build` verified).

## Bindings Mapped onto Blade
- `DB` (`d1_databases`) → Blade SQLite D1
- `MEDIA` (`r2_buckets`) → Blade R2 object storage
- `EMDASH_ROOMS` (`durable_objects`, SQLite class `EmDashRoom`) → Blade Durable Objects
- `ASSETS` (`assets.directory = "assets"`) → Astro client static assets (21 MB built)
- `triggers.crons: ["* * * * *"]` → Blade cron scheduler

## Verified Build & Boot Status on `blade 0.1.0-beta.11`
- `npm run build` emits `.cloudflare/output/v1/workers/default/` (`bundle/entry.mjs` + `assets/`).
- `esbuild --minify` (aliasing bare `stream`/`path`/`url`/`fs` to `node:*`) produces a **5.7 MB** single-file `worker.js` — well under Blade's **16 MiB** limit.
- `GET /_emdash/admin` already renders **`HTTP 200 OK`** with full Astro HTML and CSP headers on `blade serve`.

## Remaining Upstream Blade/bsqlite Compatibility Blockers
1. **D1 `sqlite_master` introspection (`_blade_*`)**: EmDash filters `sqlite_%` and `_cf_%`, not `_blade_%`, so Blade initially rejects its introspection query. `scripts/deploy-emdash.sh` already patches the bundled query to exclude `_blade_%`.
2. **D1 migration DDL (`SQL error: unsupported SQLite feature`)**: After patching `_blade_%`, EmDash's migration fails inside `bsqlite` on an unsupported SQLite feature (EmDash creates FTS5 virtual tables / uses SQLite features outside `bsqlite`'s current subset). `GET /_emdash/api/setup/status` returns `NOT_CONFIGURED` until `bsqlite`/`blade` supports that DDL or EmDash migrations run with those features disabled.

## Secrets (`EMDASH_ENCRYPTION_KEY`)
Never commit `.env` or `EMDASH_ENCRYPTION_KEY`. Supply it via a gitignored `.env` / Blade `--secrets` file in production.

## Deploy
```bash
VOID_TOKEN=<token> /home/ryuz/Developer/elmo/scripts/deploy-emdash.sh /home/ryuz/Developer/emdash emdash
```
