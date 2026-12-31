#!/usr/bin/env bash
set -euo pipefail

# Builds an EmDash CMS (Astro 7 + @astrojs/cloudflare 15 + @emdash-cms/cloudflare)
# project and deploys it onto elmofire + blade.
#
# Usage:
#   VOID_TOKEN=<token> [VOID_API_URL=https://api.elmofire.com] \
#     ./scripts/deploy-emdash.sh [/path/to/emdash] [slug]

PROJECT_DIR="${1:-/home/ryuz/Developer/emdash}"
SLUG="${2:-emdash}"
API_URL="${VOID_API_URL:-https://api.elmofire.com}"
API_URL="${API_URL%/}"
if [[ -z "${SITE_URL:-}" ]]; then
  APP_HOST="${API_URL#http://}"
  APP_HOST="${APP_HOST#https://}"
  APP_HOST="${APP_HOST%%/*}"
  APP_HOST="${APP_HOST#api.}"
  SITE_URL="https://${SLUG}.${APP_HOST}"
fi
SITE_URL="${SITE_URL%/}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TEMPLATE_WRANGLER="$SCRIPT_DIR/../examples/emdash/wrangler.json"

if [[ -z "${VOID_TOKEN:-}" ]]; then
  echo "error: VOID_TOKEN is required (sign in at $API_URL/auth/login)" >&2
  exit 1
fi
if [[ ! -d "$PROJECT_DIR" ]]; then
  echo "error: EmDash project directory not found: $PROJECT_DIR" >&2
  exit 1
fi
if ! command -v esbuild >/dev/null 2>&1; then
  echo "error: esbuild is required to bundle the EmDash Worker" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "1. Building EmDash project at $PROJECT_DIR..."
(cd "$PROJECT_DIR" && npm run build)

# Locate Astro/Cloudflare Worker entrypoint (Astro 7 / @astrojs/cloudflare 15 emits
# .cloudflare/output/v1/workers/default/bundle/entry.mjs; older builds use dist/).
WORKER_ENTRY=""
ASSETS_DIR=""
for cand in \
  "$PROJECT_DIR/.cloudflare/output/v1/workers/default/bundle/entry.mjs" \
  "$PROJECT_DIR/dist/server/entry.mjs" \
  "$PROJECT_DIR/dist/_worker.js/index.js" \
  "$PROJECT_DIR/dist/_worker.js" \
  "$PROJECT_DIR/src/worker.ts"; do
  if [[ -f "$cand" ]]; then
    WORKER_ENTRY="$cand"
    break
  fi
done
for cand in \
  "$PROJECT_DIR/.cloudflare/output/v1/workers/default/assets" \
  "$PROJECT_DIR/dist/client" \
  "$PROJECT_DIR/dist"; do
  if [[ -d "$cand" ]]; then
    ASSETS_DIR="$cand"
    break
  fi
done
if [[ -z "$WORKER_ENTRY" ]]; then
  echo "error: could not locate built Worker entrypoint in $PROJECT_DIR" >&2
  exit 1
fi
echo "   worker entry: $WORKER_ENTRY"
echo "   assets dir:   ${ASSETS_DIR:-<none>}"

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
  --alias:stream=node:stream \
  --alias:path=node:path \
  --alias:url=node:url \
  --alias:fs=node:fs \
  --loader:.wasm=copy \
  --outfile="$TMP/out/worker.js"

# Patch the bundled EmDash Worker for Blade 0.1.0-beta.11 / bsqlite compatibility.
# Each patch targets an exact SQLite/Kysely pattern that Blade or bsqlite currently
# rejects during introspection or migrations 001..102:
#   1. Exclude Blade's private `_blade_%` tables from Kysely introspection.
#   2. Rewrite `pragma_table_info(...)` table-valued queries to `PRAGMA table_info(...)`.
#   3. Guard `035_bounded_404_log` `UPDATE ... FROM` dedup when the table is empty.
#   4. Skip `062_media_usage_cleanup_fence` `CREATE TRIGGER ... WHEN EXISTS (...)` triggers.
#   5. Rewrite `086_relations_structural` `ALTER TABLE ... RENAME COLUMN` and
#      `ALTER TABLE ... RENAME TO` using create/copy/drop (preserving existing rows).
#   6. Rewrite `(translation_group, lower(locale))` expression unique indexes to
#      `(translation_group, locale)` (bsqlite rejects expression indexes).
#   7. Short-circuit `hasExactCaptureTriggers` to avoid creating `emdash_mu_*`
#      media-usage capture triggers (bsqlite cannot parse their SQL body).
#   8. Inject canonical `SITE_URL` into `getConfiguredOrigin` because `blade serve`
#      strips `X-Forwarded-Proto` and constructs `request.url` with `http://`.
python3 - "$TMP/out/worker.js" "$SITE_URL" <<'PY'
import json, pathlib, re, sys

p = pathlib.Path(sys.argv[1])
site_url = sys.argv[2]
s = p.read_text()
applied = []

# 1. Exclude `_blade_%` bookkeeping tables from Kysely SQLite introspection.
blade_hits = 0
for old, new in [
    ('.where("name","not like","_cf_%")', '.where("name","not like","_cf_%").where("name","not like","_blade_%")'),
    ('.where("name","not like","sqlite_%")', '.where("name","not like","sqlite_%").where("name","not like","_blade_%")'),
]:
    c = s.count(old)
    if c:
        blade_hits += c
        s = s.replace(old, new)
applied.append(f"blade_filter={blade_hits}")

# 2a. D1Introspector: SELECT * FROM pragma_table_info(...) -> PRAGMA table_info(...)
pti_hits = s.count("SELECT * FROM pragma_table_info(")
s = s.replace("SELECT * FROM pragma_table_info(", "PRAGMA table_info(")
applied.append(f"pragma_table_info={pti_hits}")

# 2b. columnExists helper
pat_col = re.compile(
    r'\(await ([\w$]+)`\s*SELECT name FROM pragma_table_info\(\$\{([\w$]+)\}\)\s*WHERE name = \$\{([\w$]+)\}\s*`\.execute\(([\w$]+)\)\)\.rows\.length>0'
)
m1 = pat_col.search(s)
if m1:
    sq, t, c, db = m1.groups()
    s, n1 = pat_col.subn(
        f'(await {sq}.raw("PRAGMA table_info(\\""+String({t}).replace(/"/g,"")+"\\")").execute({db})).rows.some(r=>r.name==={c})',
        s,
    )
    applied.append(f"column_exists={n1}")
else:
    applied.append("column_exists=0")

# 2c. getTableColumns helper
pat_cols = re.compile(
    r'\(await ([\w$]+)`\s*SELECT name, type\s*FROM pragma_table_info\(\$\{([\w$]+)\}\)\s*ORDER BY cid\s*`\.execute\(([\w$]+)\)\)\.rows'
)
m2 = pat_cols.search(s)
if m2:
    sq, t, db = m2.groups()
    s, n2 = pat_cols.subn(
        f'(await {sq}.raw("PRAGMA table_info(\\""+String({t}).replace(/"/g,"")+"\\")").execute({db})).rows.sort((a,b)=>(a.cid??0)-(b.cid??0))',
        s,
    )
    applied.append(f"table_columns={n2}")
else:
    applied.append("table_columns=0")

# 3. 035_bounded_404_log: guard UPDATE ... FROM dedup on empty table.
pat_035 = re.compile(
    r'await ([\w$]+)`\s*UPDATE _emdash_404_log\s*SET\s*hits = agg\.path_count[\s\S]*?WHERE rn > 1\s*\)\s*`\.execute\(([\w$]+)\)'
)
m3 = pat_035.search(s)
if m3:
    sq, db = m3.groups()
    s, n3 = pat_035.subn(
        f'((await {sq}.raw("SELECT COUNT(*) AS n FROM _emdash_404_log").execute({db})).rows[0]?.n>0&&({m3.group(0)}))',
        s,
    )
    applied.append(f"mig_035={n3}")
else:
    applied.append("mig_035=0")

# 4. 062_media_usage_cleanup_fence: skip triggers using WHEN EXISTS (...).
pat_062 = re.compile(
    r'await ([\w$]+)\.raw\(`\s*CREATE TRIGGER IF NOT EXISTS emdash_media_usage_[\s\S]*?END\s*`\)\.execute\(([\w$]+)\)'
)
s, n4 = pat_062.subn("void 0", s)
applied.append(f"mig_062_triggers={n4}")

# 5a. 086_relations_structural: recreate _emdash_content_references without RENAME COLUMN.
pat_086_col = re.compile(
    r'await ([\w$]+)\.raw\([`"\']ALTER TABLE \\?"_emdash_content_references\\?" RENAME COLUMN \\?"relation_group\\?" TO \\?"relation_id\\?"[`"\']\)\.execute\(([\w$]+)\)'
)
m5 = pat_086_col.search(s)
if m5:
    sq, db = m5.groups()
    repl = (
        f'(await {sq}.raw("DROP TABLE IF EXISTS _emdash_content_references").execute({db}),'
        f'await {sq}.raw("CREATE TABLE _emdash_content_references (id text PRIMARY KEY, relation_id text NOT NULL, parent_group text NOT NULL, child_group text NOT NULL, sort_order integer NOT NULL DEFAULT 0, created_at text DEFAULT CURRENT_TIMESTAMP, UNIQUE(relation_id, parent_group, child_group))").execute({db}),'
        f'await {sq}.raw("CREATE INDEX IF NOT EXISTS idx__emdash_content_references_parent ON _emdash_content_references (parent_group, relation_id, sort_order)").execute({db}),'
        f'await {sq}.raw("CREATE INDEX IF NOT EXISTS idx__emdash_content_references_child ON _emdash_content_references (child_group, relation_id)").execute({db}),'
        f'await {sq}.raw("CREATE INDEX IF NOT EXISTS idx__emdash_content_references_relation ON _emdash_content_references (relation_id)").execute({db}))'
    )
    s, n5 = pat_086_col.subn(repl, s)
    applied.append(f"mig_086_col={n5}")
else:
    applied.append("mig_086_col=0")

# 5b. 086_relations_structural: replace ALTER TABLE ... RENAME TO with copy+drop (preserves rows).
pat_086_rel = re.compile(
    r'await ([\w$]+)\.raw\([`"\']ALTER TABLE "_emdash_relations_new" RENAME TO "_emdash_relations"[`"\']\)\.execute\(([\w$]+)\)'
)
m6 = pat_086_rel.search(s)
if m6:
    sq, db = m6.groups()
    repl = (
        f'(await (async()=>{{'
        f'const _rows=(await {sq}.raw("SELECT id,slug,parent_collection,child_collection,parent_label,child_label,parent_label_singular,child_label_singular,max_children_per_parent,max_parents_per_child,created_at,updated_at FROM _emdash_relations_new").execute({db})).rows;'
        f'await {sq}.raw("DROP TABLE IF EXISTS _emdash_relations").execute({db});'
        f'await {sq}.raw("CREATE TABLE _emdash_relations (id text PRIMARY KEY, slug text NOT NULL UNIQUE, parent_collection text NOT NULL, child_collection text NOT NULL, parent_label text NOT NULL, child_label text NOT NULL, parent_label_singular text, child_label_singular text, max_children_per_parent integer, max_parents_per_child integer, created_at text DEFAULT CURRENT_TIMESTAMP, updated_at text DEFAULT CURRENT_TIMESTAMP)").execute({db});'
        f'for(const _r of _rows)await {sq}`INSERT INTO _emdash_relations (id,slug,parent_collection,child_collection,parent_label,child_label,parent_label_singular,child_label_singular,max_children_per_parent,max_parents_per_child,created_at,updated_at) VALUES (${{_r.id}},${{_r.slug}},${{_r.parent_collection}},${{_r.child_collection}},${{_r.parent_label}},${{_r.child_label}},${{_r.parent_label_singular}},${{_r.child_label_singular}},${{_r.max_children_per_parent}},${{_r.max_parents_per_child}},${{_r.created_at}},${{_r.updated_at}})`.execute({db});'
        f'await {sq}.raw("DROP TABLE IF EXISTS _emdash_relations_new").execute({db});'
        f'}})())'
    )
    s, n6 = pat_086_rel.subn(repl, s)
    applied.append(f"mig_086_rel={n6}")
else:
    applied.append("mig_086_rel=0")

# 6. Replace expression unique index (translation_group, lower(locale)) with (translation_group, locale).
ll_hits = s.count("(translation_group, lower(locale))")
s = s.replace("(translation_group, lower(locale))", "(translation_group, locale)")
applied.append(f"lower_locale_idx={ll_hits}")

# 7. Short-circuit hasExactCaptureTriggers -> true (bsqlite cannot parse media-usage capture triggers).
pat_cap = re.compile(
    r'async function ([\w$]+)\(([\w$]+),([\w$]+),([\w$]+),([\w$]+)\)\{let ([\w$]+)=new Set\(Object\.values\(\3\.triggerNames\)\);'
)
s, n7 = pat_cap.subn(
    lambda mm: f'async function {mm.group(1)}({mm.group(2)},{mm.group(3)},{mm.group(4)},{mm.group(5)}){{return!0;let {mm.group(6)}=new Set(Object.values({mm.group(3)}.triggerNames));',
    s,
    count=1,
)
applied.append(f"capture_triggers={n7}")

# 8. Inject canonical SITE_URL into getConfiguredOrigin so WebAuthn, Secure cookies, and canonical URLs use https://.
pat_origin = re.compile(r'function ([\w$]+)\(([\w$]+),([\w$]+)\)\{return ([\w$]+)\(\3\)\?\?\2\.origin\}')
m_o = pat_origin.search(s)
if m_o:
    get_cfg = m_o.group(4)
    pat_cfg = re.compile(rf'function {re.escape(get_cfg)}\(([\w$]+)\)\{{return \1\?\.siteUrl\|\|([\w$]+)\(\)\|\|void 0\}}')
    m_c = pat_cfg.search(s)
    if m_c:
        cfg_arg, env_fn = m_c.groups()
        s, n8 = pat_cfg.subn(
            f'function {get_cfg}({cfg_arg}){{return {cfg_arg}?.siteUrl||{env_fn}()||{json.dumps(site_url)}}}',
            s,
            count=1,
        )
        applied.append(f"site_url={n8}")
    else:
        applied.append("site_url=0")
else:
    applied.append("site_url=0")

p.write_text(s)
print("   blade patches:", ", ".join(applied))
PY

if command -v node >/dev/null 2>&1; then
  cp "$TMP/out/worker.js" "$TMP/out/worker.mjs"
  node --check "$TMP/out/worker.mjs"
  rm -f "$TMP/out/worker.mjs"
  echo "   js syntax verified (node --check)"
fi

# Prepare wrangler.json with the requested slug.
SRC_WRANGLER="$PROJECT_DIR/wrangler.json"
if [[ ! -f "$SRC_WRANGLER" ]]; then
  SRC_WRANGLER="$TEMPLATE_WRANGLER"
fi
python3 - "$SRC_WRANGLER" "$TMP/out/wrangler.json" "$SLUG" <<'PY'
import json, pathlib, sys
src, dst, slug = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]
cfg = json.loads(src.read_text())
cfg["name"] = slug
for db in cfg.get("d1_databases", []):
    db["database_name"] = slug
    db["database_id"] = slug
kvs = cfg.setdefault("kv_namespaces", [])
if not any(k.get("binding") == "SESSION" for k in kvs):
    kvs.append({"binding": "SESSION", "id": f"{slug}-session"})
else:
    for k in kvs:
        if k.get("binding") == "SESSION":
            k["id"] = f"{slug}-session"
for b in cfg.get("r2_buckets", []):
    b["bucket_name"] = f"{slug}-media"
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

echo "5. Uploading wrangler.json and static client assets..."
upload_asset() {
  local rel="$1"
  local file="$2"
  local sha size plan url
  sha="$(sha256sum "$file" | awk '{print $1}')"
  size="$(wc -c < "$file" | tr -d ' ')"
  if [[ "$size" -eq 0 ]]; then return 0; fi
  plan="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy/asset-segment-urls" \
    -H "Authorization: Bearer $VOID_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"modules\":[{\"path\":\"$rel\",\"sha256\":\"$sha\",\"size\":$size}],\"store\":true}")"
  url="$(echo "$plan" | python3 -c 'import json,sys; u=json.load(sys.stdin)["uploads"]; print(u[0]["uploadUrl"] if u else "")')"
  if [[ -n "$url" ]]; then
    curl -fsS -X PUT --data-binary @"$file" "$url"
  fi
  printf '{"path":"%s","sha256":"%s","size":%s}' "$rel" "$sha" "$size"
}

MANIFEST="["
FIRST=1
ENTRY="$(upload_asset "wrangler.json" "$TMP/out/wrangler.json")"
MANIFEST+="$ENTRY"
FIRST=0

if [[ -n "$ASSETS_DIR" ]]; then
  while IFS= read -r -d '' file; do
    rel="${file#"$ASSETS_DIR"/}"
    case "$rel" in
      _worker.js*|_routes.json|.dev.vars*|.assetsignore|server/*|wrangler.json) continue ;;
    esac
    ENTRY="$(upload_asset "$rel" "$file")"
    if [[ -n "$ENTRY" ]]; then
      if [[ "$FIRST" -eq 0 ]]; then MANIFEST+=","; fi
      FIRST=0
      MANIFEST+="$ENTRY"
    fi
  done < <(find "$ASSETS_DIR" -type f -print0 | sort -z)
fi
MANIFEST+="]"

echo "6. Deploying '$SLUG' to production..."
DEPLOY_OUT="$(curl -fsS -X POST "$API_URL/projects/$PROJ_ID/deploy" \
  -H "Authorization: Bearer $VOID_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"environment\":\"production\",\"workerSha256\":\"$WSHA\",\"assets\":$MANIFEST}")"
APP_URL="$(echo "$DEPLOY_OUT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])')"
echo "   live URL: $APP_URL"
echo "7. Probing $APP_URL..."
curl -sS -o /dev/null -w "   GET /              -> HTTP %{http_code}\n" "$APP_URL/"
curl -sS -o /dev/null -w "   GET /_emdash/admin -> HTTP %{http_code}\n" "$APP_URL/_emdash/admin"
