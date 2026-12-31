# Deploying Ember on elmofire

This directory holds the Blade-compatible `wrangler.json` template for running [Ember](https://github.com/nyllon-software/ember) (Campfire-style realtime team chat) on elmofire + `blade 0.1.0-beta.11`.

A cloned and built checkout is prepared at `/home/ryuz/Developer/ember`.

## Bindings Mapped onto Blade
- `CHAT_ROOM`, `WORKSPACE`, `PASSWORD_HASHER`, `UNFURLER`, `SEARCH_INDEX`, `APP_CONNECTOR`, `OUTSIDE_AI` (`durable_objects`, SQLite classes) → Blade Durable Objects (`STORAGE_BACKEND: "do-sqlite"`)
- `FILES` (`r2_buckets`) → Blade R2 object storage
- `ASSETS` (`assets.directory = "assets"`) → Vite-built React SPA (`apps/web/dist`, 22 MB / ~3,608 files)

## Secrets (`SESSION_SECRET` & `EMBER_SETUP_PASSWORD`)
Ember requires `SESSION_SECRET` and uses `EMBER_SETUP_PASSWORD` to gate `/first_run` setup.
`elmo` automatically passes `--secrets /var/lib/elmo/runtime/<proj_id>/secrets.env` to `blade serve` when that file exists (outside both the app and `data/` directories). Never commit secrets to git.

Example `0600` file on the VM:
```env
SESSION_SECRET=<64-hex-random>
EMBER_SETUP_PASSWORD=<strong-random-setup-password>
```

## Blade/bsqlite Compatibility Workarounds in `scripts/deploy-ember.sh`
Applied automatically to the bundled `worker.js` (~2.0 MB, validated with `node --check`):
1. **`0026_push_subscription_ids.sql`**: replaces `ALTER TABLE push_subscriptions_numbered RENAME TO push_subscriptions;` with `CREATE TABLE` + `INSERT ... SELECT` + `DROP TABLE`.
2. **`0041_email_links.sql`**: replaces `lower(email_address)` expression indexes with plain `email_address` indexes.
3. **`0048_recent_searches.sql`**: drops the one-time `WITH RECURSIVE` backfill from legacy `searches` into `recent_searches` (empty on fresh install).
4. **Password hashing (`passwords.ts`)**: uses Ember's built-in Web Crypto **PBKDF2-SHA256** (`$pbkdf2-sha256$i=100000$...`) instead of `node:crypto`'s `scrypt` (not yet implemented in `blade 0.1.0-beta.11`).
5. **HTTPS origin normalization (`urlOf` in `request-url.ts`)**: upgrades non-loopback `http://` request URLs to `https://` because `blade serve` strips `X-Forwarded-Proto`; prevents redirect loops, satisfies same-origin CSRF checks, and enables `__Host-` `Secure` cookies + HSTS.
6. **`LATEST_CHANGE` (`store.ts`)**: replaces scalar multi-arg `MAX(subquery, subquery)` with `UNION ALL` + `MAX(seq)`.
7. **`SELECT_MESSAGES` thread summary (`store.ts`)**: replaces the nested correlated `latest.created_at` subquery inside `json_object(...)` with `max(replies.created_at)` (keeping real boosts, thread counts, repliers, and parent previews).

## Verified End-to-End on `blade 0.1.0-beta.11`
- `GET /up` → **`200 OK`**
- `GET /` → **`200 OK`** (`<title>Ember</title>`)
- `GET /first_run` → **`200 OK`** (all Workspace DO migrations pass with zero errors)
- `POST /api/first_run` → **`201 Created`** (`__Host-session_token=...; HttpOnly; SameSite=Lax; Secure`, creates admin + `#general` room)
- `POST /api/session` (PBKDF2 login) → **`201 Created`**

## Known Platform Follow-Ups
- **Drag-reorder queries**: `workspace-store.ts` has three `UPDATE ... SET position = listed.key FROM json_each(?)` queries for reordering rooms/sections/stars, which `bsqlite` may reject until upstream `UPDATE ... FROM` support lands.
- **Optional Cloudflare bindings**: `IMAGES` (image thumbnail generation) and `EMAIL` (Workers Email Service; `RESEND_API_KEY` secret can be used instead) are not bound by default.

## Deploy
```bash
VOID_TOKEN=<token> /home/ryuz/Developer/elmo/scripts/deploy-ember.sh /home/ryuz/Developer/ember ember
```
