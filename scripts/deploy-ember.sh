#!/usr/bin/env bash
set -euo pipefail

# Builds Ember (https://github.com/nyllon-software/ember) and deploys it onto
# elmofire + blade.
#
# Usage:
#   VOID_TOKEN=<token> [VOID_API_URL=https://api.elmofire.com] \
#     ./scripts/deploy-ember.sh [/path/to/ember] [slug]

PROJECT_DIR="${1:-/home/ryuz/Developer/ember}"
SLUG="${2:-ember}"
API_URL="${VOID_API_URL:-https://api.elmofire.com}"
API_URL="${API_URL%/}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TEMPLATE_WRANGLER="$SCRIPT_DIR/../examples/ember/wrangler.json"

if [[ -z "${VOID_TOKEN:-}" ]]; then
  echo "error: VOID_TOKEN is required (sign in at $API_URL/auth/login)" >&2
  exit 1
fi
if [[ ! -d "$PROJECT_DIR" ]]; then
  echo "error: Ember project directory not found: $PROJECT_DIR" >&2
  exit 1
fi
if ! command -v esbuild >/dev/null 2>&1; then
  echo "error: esbuild is required to bundle the Ember Worker" >&2
  exit 1
fi

PNPM=(pnpm)
if ! command -v pnpm >/dev/null 2>&1; then
  PNPM=(npx --yes pnpm@10.18.3)
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "1. Building Ember web frontend at $PROJECT_DIR..."
(cd "$PROJECT_DIR" && "${PNPM[@]}" --filter @ember/web build)

ASSETS_DIR="$PROJECT_DIR/apps/web/dist"
WORKER_ENTRY="$PROJECT_DIR/apps/worker/src/index.ts"
if [[ ! -f "$WORKER_ENTRY" || ! -d "$ASSETS_DIR" ]]; then
  echo "error: expected $WORKER_ENTRY and $ASSETS_DIR" >&2
  exit 1
fi

echo "2. Bundling & minifying Worker with esbuild (Blade/workerd flags)..."
mkdir -p "$TMP/out"
esbuild "$WORKER_ENTRY" \
  --bundle \
  --minify \
  --format=esm \
  --platform=neutral \
  --main-fields=module,main \
  --conditions=workerd,worker,browser,import \
  --external:node:* \
  --external:cloudflare:* \
  --loader:.html=text \
  --loader:.sql=text \
  --loader:.png=binary \
  --loader:.svg=text \
  --outfile="$TMP/out/worker.js"

# Patch bundled Ember Worker for Blade 0.1.0-beta.11 / bsqlite compatibility:
#   1. 0026_push_subscription_ids.sql: avoid ALTER TABLE ... RENAME TO.
#   2. 0041_email_links.sql: replace lower(email_address) expression indexes.
#   3. 0048_recent_searches.sql: drop WITH RECURSIVE backfill from empty table.
#   4. passwords.ts: use Ember's built-in Web Crypto PBKDF2-SHA256 instead of scrypt.
#   5. request-url.ts: upgrade non-loopback http:// -> https:// (blade strips X-Forwarded-Proto).
#   6. store.ts (LATEST_CHANGE): replace multi-arg scalar MAX(subq, subq) with UNION ALL.
#   7. store.ts (SELECT_MESSAGES): replace nested correlated latest_at subquery with max(replies.created_at).
python3 - "$TMP/out/worker.js" <<'PY'
import pathlib, re, sys

p = pathlib.Path(sys.argv[1])
s = p.read_text()
applied = []

# 1. 0026_push_subscription_ids
old_26 = "ALTER TABLE push_subscriptions_numbered RENAME TO push_subscriptions;"
repl_26 = (
    "CREATE TABLE push_subscriptions ("
    "id INTEGER PRIMARY KEY AUTOINCREMENT, "
    "user_id TEXT NOT NULL REFERENCES users (id), "
    "endpoint TEXT NOT NULL, p256dh_key TEXT NOT NULL, auth_key TEXT NOT NULL, "
    "user_agent TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);"
    "INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh_key, auth_key, user_agent, created_at, updated_at) "
    "SELECT id, user_id, endpoint, p256dh_key, auth_key, user_agent, created_at, updated_at FROM push_subscriptions_numbered;"
    "DROP TABLE push_subscriptions_numbered;"
)
c26 = s.count(old_26)
s = s.replace(old_26, repl_26)
applied.append(f"mig_0026={c26}")

# 2. 0041_email_links
c41a = s.count("(kind, lower(email_address))")
s = s.replace("(kind, lower(email_address))", "(kind, email_address)")
c41b = s.count("(lower(email_address))")
s = s.replace("(lower(email_address))", "(email_address)")
applied.append(f"mig_0041={c41a + c41b}")

# 3. 0048_recent_searches
pat_48 = re.compile(
    r'WITH RECURSIVE collapsed[\s\S]*?ON CONFLICT \(user_id, search\) DO UPDATE SET position = max\(position, excluded\.position\);'
)
s, n48 = pat_48.subn("", s)
applied.append(f"mig_0048={n48}")

# 4. PBKDF2-SHA256 instead of node:crypto scrypt
pat_hp = re.compile(
    r'async function ([\w$]+)\(([\w$]+)\)\{let ([\w$]+)=crypto\.getRandomValues\(new Uint8Array\(([\w$]+)\)\);return`\$\{([\w$]+)\}\$\{([\w$]+)\(\3\)\}\$\$\{\6\(await ([\w$]+)\(\2,\3,([\w$]+),([\w$]+),([\w$]+),([\w$]+)\)\)\}`\}'
)
m_hp = pat_hp.search(s)
m_pb = re.search(
    r'async function ([\w$]+)\(([\w$]+),([\w$]+),([\w$]+),([\w$]+)\)\{let ([\w$]+)=await crypto\.subtle\.importKey\("raw",[\w$]+\.encode\(\2\),"PBKDF2"',
    s,
)
if m_hp and m_pb:
    fn, pw, salt, salt_len, cur, b64, scrypt_fn, ln, r, pp, hb = m_hp.groups()
    pb_fn = m_pb.group(1)
    s, nhp = pat_hp.subn(
        f'async function {fn}({pw}){{let {salt}=crypto.getRandomValues(new Uint8Array({salt_len}));return`$pbkdf2-sha256$i=100000$${{{b64}({salt})}}$${{{b64}(await {pb_fn}({pw},{salt},1e5,{hb}))}}`}}',
        s,
        count=1,
    )
    pat_ver = re.compile(
        r'async verify\(([\w$]+),([\w$]+)\)\{let ([\w$]+)=await ([\w$]+)\(\1,\2\);if\(!([\w$]+)\(\2\)\)\{let ([\w$]+)=await [\w$]+\(\1\);return\{matches:\3,rehash:\3\?\6:null\}\}return await ([\w$]+)\(\1,([\w$]+),([\w$]+),([\w$]+)\),\{matches:\3,rehash:null\}\}'
    )
    s, nv = pat_ver.subn(
        lambda mm: f'async verify({mm.group(1)},{mm.group(2)}){{return{{matches:await {mm.group(4)}({mm.group(1)},{mm.group(2)}),rehash:null}}}}',
        s,
        count=1,
    )
    applied.append(f"pbkdf2={nhp}+{nv}")
else:
    applied.append("pbkdf2=0")

# 5. Upgrade non-loopback http:// -> https:// inside urlOf(request)
pat_url = re.compile(r'function ([\w$]+)\(([\w$]+)\)\{return \2\[([\w$]+)\]\?\?=new URL\(\2\.url\)\}')
s, nu = pat_url.subn(
    lambda mm: f'function {mm.group(1)}({mm.group(2)}){{if(!{mm.group(2)}[{mm.group(3)}]){{let _u=new URL({mm.group(2)}.url);_u.protocol==="http:"&&_u.hostname!=="localhost"&&_u.hostname!=="127.0.0.1"&&_u.hostname!=="::1"&&(_u.protocol="https:");{mm.group(2)}[{mm.group(3)}]=_u}}return {mm.group(2)}[{mm.group(3)}]}}',
    s,
    count=1,
)
applied.append(f"https_url={nu}")

# 6. Replace multi-arg scalar MAX(subquery, subquery) in LATEST_CHANGE with UNION ALL.
pat_lc = re.compile(
    r'SELECT MAX\(\s*COALESCE\(\(SELECT MAX\(change_seq\) FROM messages WHERE room_id = \?\), 0\),\s*COALESCE\(\(SELECT MAX\(seq\) FROM message_deletions WHERE room_id = \?\), 0\)\s*\) AS seq'
)
s, nlc = pat_lc.subn(
    'SELECT MAX(seq) AS seq FROM (SELECT COALESCE(MAX(change_seq), 0) AS seq FROM messages WHERE room_id = ? UNION ALL SELECT COALESCE(MAX(seq), 0) AS seq FROM message_deletions WHERE room_id = ?)',
    s,
)
applied.append(f"latest_change={nlc}")

# 7. Replace nested correlated subquery inside SELECT_MESSAGES thread json_object with max(replies.created_at).
pat_th = re.compile(
    r"SELECT json_object\('count', count\(\*\), 'latest_at', \(\s*SELECT latest\.created_at FROM messages AS latest WHERE latest\.parent_id = messages\.id ORDER BY latest\.id DESC LIMIT 1\s*\)\) FROM messages AS replies WHERE replies\.parent_id = messages\.id"
)
s, nth = pat_th.subn(
    "SELECT json_object('count', count(*), 'latest_at', max(replies.created_at)) FROM messages AS replies WHERE replies.parent_id = messages.id",
    s,
)
applied.append(f"thread_latest_at={nth}")

p.write_text(s)
print("   blade patches:", ", ".join(applied))
PY

if command -v node >/dev/null 2>&1; then
  cp "$TMP/out/worker.js" "$TMP/out/worker.mjs"
  node --check "$TMP/out/worker.mjs"
  rm -f "$TMP/out/worker.mjs"
  echo "   js syntax verified (node --check)"
fi

python3 - "$TEMPLATE_WRANGLER" "$TMP/out/wrangler.json" "$SLUG" <<'PY'
import json, pathlib, sys
src, dst, slug = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]
cfg = json.loads(src.read_text())
cfg["name"] = slug
for b in cfg.get("r2_buckets", []):
    b["bucket_name"] = slug
dst.write_text(json.dumps(cfg, indent=2) + "\n")
PY

echo "3. Ensuring project '$SLUG' exists on $API_URL..."
PROJ_CODE="$(curl -sS -o "$TMP/proj.json" -w '%{http_code}' \
  -X POST "$API_URL/projects" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"slug\":\"$SLUG\",\"name\":\"$SLUG\"}")"
if [[ "$PROJ_CODE" != "200" && "$PROJ_CODE" != "201" && "$PROJ_CODE" != "409" ]]; then
  echo "error: create project failed (HTTP $PROJ_CODE): $(cat "$TMP/proj.json")" >&2
  exit 1
fi
PROJ_ID="$(curl -fsS -H "Authorization: Bearer $VOID_TOKEN" "$API_URL/projects/resolve?slug=$SLUG" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"
echo "   project id: $PROJ_ID"

WSHA="$(sha256sum "$TMP/out/worker.js" | awk '{print $1}')"
WSIZE="$(wc -c < "$TMP/out/worker.js" | tr -d ' ')"
echo "4. Uploading worker.js ($WSIZE bytes)..."
WPLAN="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy/worker-upload-urls" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"modules\":[{\"path\":\"worker.js\",\"sha256\":\"$WSHA\",\"size\":$WSIZE}],\"store\":true}")"
WURL="$(echo "$WPLAN" | python3 -c 'import json,sys; u=json.load(sys.stdin)["uploads"]; print(u[0]["uploadUrl"] if u else "")')"
if [[ -n "$WURL" ]]; then
  curl -fsS -X PUT --data-binary @"$TMP/out/worker.js" "$WURL"
  echo "   uploaded worker.js"
else
  echo "   worker.js already cached"
fi

echo "5. Uploading wrangler.json and static assets (batched + parallel)..."
python3 - "$API_URL" "$PROJ_ID" "$TMP/out/wrangler.json" "$ASSETS_DIR" "$TMP/manifest.json" <<'PY'
import hashlib, http.client, json, os, pathlib, sys, time, urllib.error, urllib.parse, urllib.request

api_url, proj_id, wrangler_path, assets_dir, manifest_path = sys.argv[1:6]
token = os.environ["VOID_TOKEN"]
headers = {
    "Authorization": f"Bearer {token}",
    "Content-Type": "application/json",
    "User-Agent": "elmofire-deploy/1.0",
}

files = [("wrangler.json", pathlib.Path(wrangler_path))]
root = pathlib.Path(assets_dir)
for f in sorted(root.rglob("*")):
    if not f.is_file():
        continue
    rel = f.relative_to(root).as_posix()
    if rel == "wrangler.json":
        continue
    files.append((rel, f))

manifest = []
items = []
for rel, f in files:
    data = f.read_bytes()
    if not data:
        continue
    sha = hashlib.sha256(data).hexdigest()
    items.append((rel, f, sha, len(data)))
    manifest.append({"path": rel, "sha256": sha, "size": len(data)})

print(f"   {len(items)} assets to check/upload...")
to_upload = []
seen_urls = set()
BATCH = 64
for i in range(0, len(items), BATCH):
    chunk = items[i:i + BATCH]
    payload = json.dumps({
        "modules": [{"path": r, "sha256": s, "size": sz} for r, _, s, sz in chunk],
        "store": True,
    }).encode()
    req = urllib.request.Request(
        f"{api_url}/projects/{proj_id}/deploy/asset-segment-urls",
        data=payload,
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            plan = json.loads(resp.read())
    except urllib.error.HTTPError as e:
        print(f"error: asset-segment-urls failed (HTTP {e.code}): {e.read().decode(errors='replace')}", file=sys.stderr)
        sys.exit(1)
    by_path = {r: f for r, f, _, _ in chunk}
    for u in plan.get("uploads", []):
        url = u["uploadUrl"]
        if url not in seen_urls:
            seen_urls.add(url)
            to_upload.append((url, by_path[u["path"]]))

print(f"   uploading {len(to_upload)} uncached assets ({len(items) - len(to_upload)} cached)...")

def make_conn(parsed):
    cls = http.client.HTTPSConnection if parsed.scheme == "https" else http.client.HTTPConnection
    return cls(parsed.hostname, parsed.port, timeout=30)

conn = None
conn_host = None
done = 0
for url, f in to_upload:
    data = f.read_bytes()
    parsed = urllib.parse.urlparse(url)
    target = parsed.path + (f"?{parsed.query}" if parsed.query else "")
    host_key = (parsed.scheme, parsed.hostname, parsed.port)
    last_err = None
    for attempt in range(4):
        try:
            if conn is None or conn_host != host_key:
                if conn is not None:
                    try: conn.close()
                    except Exception: pass
                conn = make_conn(parsed)
                conn_host = host_key
            conn.request("PUT", target, body=data, headers={"User-Agent": "elmofire-deploy/1.0"})
            resp = conn.getresponse()
            body = resp.read()
            if resp.status < 300:
                last_err = None
                break
            last_err = RuntimeError(f"HTTP {resp.status} for {f.name}: {body.decode(errors='replace')}")
            if resp.status not in (429, 500, 502, 503, 504):
                raise last_err
        except (OSError, http.client.HTTPException) as e:
            last_err = e
            try: conn.close()
            except Exception: pass
            conn = None
        time.sleep(0.2 * (2 ** attempt))
    if last_err is not None:
        raise last_err
    done += 1
    if done % 250 == 0 or done == len(to_upload):
        print(f"   uploaded {done}/{len(to_upload)}")
if conn is not None:
    try: conn.close()
    except Exception: pass

pathlib.Path(manifest_path).write_text(json.dumps(manifest))
PY

echo "6. Deploying '$SLUG' to production..."
python3 - "$WSHA" "$TMP/manifest.json" "$TMP/deploy.json" <<'PY'
import json, pathlib, sys
wsha, mp, dp = sys.argv[1:4]
manifest = json.loads(pathlib.Path(mp).read_text())
pathlib.Path(dp).write_text(json.dumps({
    "environment": "production",
    "workerSha256": wsha,
    "assets": manifest,
}))
PY
DEPLOY_OUT="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary @"$TMP/deploy.json")"
APP_URL="$(echo "$DEPLOY_OUT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])')"
echo "   live URL: $APP_URL"
echo "   project id: $PROJ_ID (secrets file on VM: /var/lib/elmo/runtime/$PROJ_ID/secrets.env)"
echo "7. Probing $APP_URL..."
curl -sS -o /dev/null -w "   GET /up        -> HTTP %{http_code}\n" "$APP_URL/up"
curl -sS -o /dev/null -w "   GET /first_run -> HTTP %{http_code}\n" "$APP_URL/first_run"
curl -sS -o /dev/null -w "   GET /          -> HTTP %{http_code}\n" "$APP_URL/"
