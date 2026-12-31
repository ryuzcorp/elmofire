# Deploying Ember on elmofire

This directory holds the Blade-compatible `wrangler.json` template for running [Ember](https://github.com/nyllon-software/ember) (Campfire-style realtime team chat) on elmofire + `blade 0.1.0-beta.13`.

A cloned and built checkout is prepared at `/home/ryuz/Developer/ember`.

## Bindings Mapped onto Blade
- `CHAT_ROOM`, `WORKSPACE`, `PASSWORD_HASHER`, `UNFURLER`, `SEARCH_INDEX`, `APP_CONNECTOR`, `OUTSIDE_AI` (`durable_objects`, SQLite classes) → Blade Durable Objects (`STORAGE_BACKEND: "do-sqlite"`)
- `FILES` (`r2_buckets`) → Blade R2 object storage
- `ASSETS` (`assets.directory = "assets"`) → Vite-built React SPA (`apps/web/dist`, 22 MB / ~3,608 files; `/lucide/`, `/iconoir/`, etc. served directly by `elmo`)

## Secrets (`SESSION_SECRET` & `EMBER_SETUP_PASSWORD`)
Ember requires `SESSION_SECRET` and uses `EMBER_SETUP_PASSWORD` to gate `/first_run` setup.
You can manage secrets via the control-plane API (`PUT /projects/:id/secrets/:name`, AES-256-GCM sealed in DB) — `elmo` automatically syncs them into `/var/lib/elmo/runtime/<proj_id>/secrets.env` (`0600`) and passes `--secrets` to `blade serve` (preserving operator-managed files when the DB has none). Never commit secrets to git.

Example `0600` file on the VM:
```env
SESSION_SECRET=<64-hex-random>
EMBER_SETUP_PASSWORD=<strong-random-setup-password>
```

## Blade/bsqlite Compatibility Workarounds in `scripts/deploy-ember.sh`
Applied automatically to the bundled `worker.js` (~2.0 MB, validated with `node --check`).
`0026_push_subscription_ids.sql` (`RENAME TO`), `0048_recent_searches.sql` (leading `WITH RECURSIVE ... INSERT`), `LATEST_CHANGE` (`MAX(subq, subq)`), and canonical `https://` URLs via `--trust-proxy 127.0.0.1/32` are now native in `blade 0.1.0-beta.13`.
1. **`0041_email_links.sql`**: replaces `lower(email_address)` expression indexes with plain `email_address` indexes.
2. **Password hashing (`passwords.ts`)**: uses Ember's built-in Web Crypto **PBKDF2-SHA256** (`$pbkdf2-sha256$i=100000$...`) instead of pure-JS `node:crypto` `scrypt` (`N=1024`/`16384` exceeds the default 1s turn CPU budget in interpreted JS).
3. **`SELECT_MESSAGES` thread summary (`store.ts`)**: replaces the nested correlated `latest.created_at` subquery inside `json_object(...)` with `max(replies.created_at)` (keeping real boosts, thread counts, repliers, and parent previews).

## Verified End-to-End on `blade 0.1.0-beta.13`
- `GET /up` → **`200 OK`**
- `GET /` → **`200 OK`** (`<title>Ember</title>`)
- `GET /lucide/icons/users.svg` → **`200 OK`** (served directly by `elmo`)
- `POST /api/first_run`, `POST /api/session`, and realtime WebSocket chat verified live

## Known Platform Follow-Ups
- **Drag-reorder queries**: `workspace-store.ts` has `UPDATE ... FROM json_each(?)` queries for reordering rooms/sections/stars, which `bsqlite` rejects until upstream `UPDATE ... FROM` support lands.
- **Native `scrypt`**: `blade` includes RFC 7914 pure-TS `scrypt`/`scryptSync` (`N=16, r=8` runs in <1ms), but `N>=1024` needs native backing to stay within the 1s turn budget.

## Deploy
```bash
VOID_TOKEN=<token> /home/ryuz/Developer/elmo/scripts/deploy-ember.sh /home/ryuz/Developer/ember ember
```
