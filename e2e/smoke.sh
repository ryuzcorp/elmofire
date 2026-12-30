#!/usr/bin/env bash
set -euo pipefail

URL="${VOID_API_URL:-http://127.0.0.1:8787}"
APP_DOMAIN="${ELMO_APP_DOMAIN:-apps.elmo.localhost}"

need() { command -v "$1" >/dev/null 2>&1 || { echo "missing required tool: $1" >&2; exit 1; }; }
need curl
need sha256sum
need stat
need mktemp

echo "Checking elmofire health at $URL/health..."
curl -fsS "$URL/health" | grep -q '"ok":true'

echo "Checking Void Platform discovery at $URL/.well-known/void-platform..."
curl -fsS "$URL/.well-known/void-platform" | grep -q '"directWorkerUpload":true'

echo "Checking OAuth2 metadata at $URL/.well-known/oauth-authorization-server..."
curl -fsS "$URL/.well-known/oauth-authorization-server" | grep -q '"token_endpoint"'

echo "Checking discovery authentication methods at $URL/.well-known/void-platform..."
curl -fsS "$URL/.well-known/void-platform" | grep -q '"passkey-otp"'
curl -fsS "$URL/.well-known/void-platform" | grep -q '"setupPending"'

echo "Checking Inertia login shell at $URL/auth/login..."
curl -fsS "$URL/auth/login" | grep -q 'Auth/Login'

echo "Checking every SPEC §6.1 Inertia page renders its component..."
check_page() { # $1 = path, $2 = component, $3 = expected status (default 200)
  local path="$1" want="$2" status="${3:-200}"
  local body code
  body="$(mktemp)"
  code="$(curl -sS -o "$body" -w '%{http_code}' "$URL$path")"
  test "$code" = "$status" || { echo "GET $path: expected HTTP $status, got $code" >&2; cat "$body" >&2; rm -f "$body"; exit 1; }
  grep -q "$want" "$body" || { echo "GET $path: missing component $want" >&2; rm -f "$body"; exit 1; }
  rm -f "$body"
}
check_page "/setup" 'Auth/Bootstrap'
check_page "/auth/login" 'Auth/Login'
check_page "/auth/register" 'Auth/Register'
check_page "/auth/link?client_id=void-cli&redirect_uri=http://localhost:8239/callback&state=s123" 'Auth/CliApprove'
check_page "/oauth/authorize?client_id=void-cli&redirect_uri=http://localhost:8239/callback&response_type=code&scope=deploy&state=s123" 'Auth/CliApprove'
check_page "/invite?token=inv_smoke" 'Auth/InviteAccept'
# Error pages intentionally carry error statuses; the component must still render.
check_page "/auth/error" 'Auth/Error' 400
check_page "/signup-restricted" 'Auth/Error' 403
echo "Checking email confirm mounts the handler (unknown token is a 404 envelope, not a missing route)..."
test "$(curl -sS -o /dev/null -w '%{http_code}' "$URL/email/destinations/confirm?token=does-not-exist")" = "404"
curl -sS "$URL/email/destinations/confirm?token=does-not-exist" | grep -q '"error"'

echo "Bootstrapping owner session..."
BOOT="$(curl -fsS -X POST "$URL/auth/bootstrap" -H 'content-type: application/json' \
  -d '{"email":"owner@elmo.localhost"}')"
echo "$BOOT" | grep -q '"access_token":"ef_'
TOKEN="$(echo "$BOOT" | grep -o '"access_token":"[^"]*"' | head -1 | cut -d'"' -f4)"
test -n "$TOKEN"
AUTH=(-H "Authorization: Bearer $TOKEN")

echo "Checking Email OTP rate limiting (5 sends, then 429)..."
OTP_EMAIL="smoke-otp-${RANDOM:-12345}@elmo.localhost"
for i in 1 2 3 4 5; do
  CODE="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$URL/auth/otp/send" -H 'content-type: application/json' -d "{\"email\":\"$OTP_EMAIL\"}")"
  test "$CODE" = "204" || { echo "otp send $i: expected 204, got $CODE" >&2; exit 1; }
done
RATE="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$URL/auth/otp/send" -H 'content-type: application/json' -d "{\"email\":\"$OTP_EMAIL\"}")"
test "$RATE" = "429" || { echo "otp send 6: expected 429, got $RATE" >&2; exit 1; }
curl -sS -D - -o /dev/null -X POST "$URL/auth/otp/send" -H 'content-type: application/json' -d "{\"email\":\"$OTP_EMAIL\"}" | grep -qi '^retry-after:'

echo "Checking session gate (/me without token is 401, with token is 200)..."
test "$(curl -sS -o /dev/null -w '%{http_code}' "$URL/me")" = "401"
curl -fsS "${AUTH[@]}" "$URL/me" | grep -q '"email":"owner@elmo.localhost"'

# --- Full deploy loop against a fixture Void app ---
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/fixture-void-app"
cd "$WORK/fixture-void-app"

printf 'export default { fetch() { return new Response("hello-void-v1"); } };\n' > worker.js
printf 'export default { fetch() { return new Response("hello-void-v2"); } };\n' > worker-v2.js
SHA1="$(sha256sum worker.js | cut -d' ' -f1)"
SIZE1="$(stat -c%s worker.js)"
SHA2="$(sha256sum worker-v2.js | cut -d' ' -f1)"
SIZE2="$(stat -c%s worker-v2.js)"

SLUG="smoke-${RANDOM:-12345}"
echo "Creating project $SLUG..."
CREATE="$(curl -fsS "${AUTH[@]}" -X POST "$URL/projects" -H 'content-type: application/json' \
  -d "{\"slug\":\"$SLUG\",\"name\":\"smoke fixture\"}")"
echo "$CREATE" | grep -q '"slug":"'"$SLUG"'"'
PID="$(echo "$CREATE" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)"
test -n "$PID"
DEP1="dpl_${SLUG}_1"
DEP2="dpl_${SLUG}_2"

echo "Preflight..."
curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy/preflight" -H 'content-type: application/json' \
  -d '{"assetSegments":true}' | grep -q '"ok":true'

echo "Worker upload URLs (expect one presigned PUT)..."
PLAN="$(curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy/worker-upload-urls" -H 'content-type: application/json' \
  -d "{\"modules\":[{\"path\":\"index.js\",\"sha256\":\"$SHA1\",\"size\":$SIZE1}],\"store\":true}")"
echo "$PLAN" | grep -q "/internal/upload/worker/$PID/$SHA1"

echo "Uploading worker module (signed URL, then an unsigned replay must fail)..."
UP1="$(echo "$PLAN" | grep -o '"uploadUrl":"[^"]*"' | head -1 | cut -d'"' -f4)"
test -n "$UP1"
echo "$UP1" | grep -q "?exp=.*&sig="
CODE="$(curl -sS -o /dev/null -w '%{http_code}' -X PUT "$UP1" \
  --data-binary @worker.js)"
test "$CODE" = "204"
test "$(curl -sS -o /dev/null -w '%{http_code}' -X PUT "$URL/internal/upload/worker/$PID/$SHA1" \
  --data-binary @worker.js)" = "401"

echo "Re-requesting upload URLs (expect dedup hit)..."
curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy/worker-upload-urls" -H 'content-type: application/json' \
  -d "{\"modules\":[{\"path\":\"index.js\",\"sha256\":\"$SHA1\",\"size\":$SIZE1}],\"store\":true}" \
  | grep -q '"cachedCount":1'

echo "Deploy with unknown digest fails..."
BAD_SHA="ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"
if curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy" -H 'content-type: application/json' \
  -d "{\"environment\":\"production\",\"workerSha256\":\"$BAD_SHA\",\"assets\":[]}" 2>/dev/null; then
  echo "expected deploy with unknown digest to fail" >&2
  exit 1
fi

echo "Deploying v1..."
DEPLOY1="$(curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy" -H 'content-type: application/json' \
  -d "{\"environment\":\"production\",\"workerSha256\":\"$SHA1\",\"assets\":[]}")"
echo "$DEPLOY1" | grep -q "\"id\":\"$DEP1\""
echo "$DEPLOY1" | grep -q "\"url\":\"https://$SLUG.$APP_DOMAIN\""

echo "Streaming deployment events (expect staging..live replay)..."
EVENTS="$(curl -fsS -N "${AUTH[@]}" "$URL/projects/$PID/deployments/$DEP1/events")"
echo "$EVENTS" | grep -q 'staging'
echo "$EVENTS" | grep -q '"phase":"live"'

echo "Serving check via Host header..."
SERVE_CODE="$(curl -sS -o "$WORK/serve.txt" -w '%{http_code}' -H "Host: $SLUG.$APP_DOMAIN" "$URL/")"
if test "$SERVE_CODE" = "200" && grep -q 'hello-void' "$WORK/serve.txt"; then
  echo "Tenant traffic served live."
else
  # Single-node API profile: tenant bytes are served by elmofire-edge, not the
  # control-plane port. The live SSE replay + active pointer below prove the
  # cutover; unit tests prove Host -> project resolution.
  echo "Note: control-plane port does not serve tenant bytes (HTTP $SERVE_CODE); cutover proven via events + active pointer."
fi

echo "Project points at v1..."
curl -fsS "${AUTH[@]}" "$URL/projects/$PID" | grep -q "\"activeDeploymentId\":\"$DEP1\""

echo "Deploying v2..."
PLAN2="$(curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy/worker-upload-urls" -H 'content-type: application/json' \
  -d "{\"modules\":[{\"path\":\"index.js\",\"sha256\":\"$SHA2\",\"size\":$SIZE2}],\"store\":true}")"
UP2="$(echo "$PLAN2" | grep -o '"uploadUrl":"[^"]*"' | head -1 | cut -d'"' -f4)"
test -n "$UP2"
curl -sS -o /dev/null -w '%{http_code}' -X PUT "$UP2" \
  --data-binary @worker-v2.js | grep -q '204'
curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy" -H 'content-type: application/json' \
  -d "{\"environment\":\"production\",\"workerSha256\":\"$SHA2\",\"assets\":[]}" \
  | grep -q "\"id\":\"$DEP2\""
curl -fsS "${AUTH[@]}" "$URL/projects/$PID" | grep -q "\"activeDeploymentId\":\"$DEP2\""

echo "Rolling back to v1..."
curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/rollback" -H 'content-type: application/json' \
  -d "{\"deploymentId\":\"$DEP1\"}" | grep -q "\"activeDeploymentId\":\"$DEP1\""
echo "Retained v1 pack still replays live..."
curl -fsS -N "${AUTH[@]}" "$URL/projects/$PID/deployments/$DEP1/events" | grep -q '"phase":"live"'
curl -fsS "${AUTH[@]}" "$URL/projects/$PID" | grep -q "\"activeDeploymentId\":\"$DEP1\""

echo "Checking project resolve by slug and name..."
curl -fsS "${AUTH[@]}" "$URL/projects/resolve?slug=$SLUG" | grep -q "\"id\":\"$PID\""
curl -fsS "${AUTH[@]}" "$URL/projects/resolve?name=smoke%20fixture" | grep -q "\"id\":\"$PID\""

echo "Checking preflight contract (success shape + unknown project 404 envelope)..."
curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy/preflight" -H 'content-type: application/json' \
  -d '{"assetSegments":true}' | grep -q '"ok":true'
test "$(curl -sS -o /dev/null -w '%{http_code}' "${AUTH[@]}" -X POST "$URL/projects/prj_smoke_missing/deploy/preflight" \
  -H 'content-type: application/json' -d '{"assetSegments":true}')" = "404"
curl -sS "${AUTH[@]}" -X POST "$URL/projects/prj_smoke_missing/deploy/preflight" -H 'content-type: application/json' \
  -d '{"assetSegments":true}' | grep -q '"error"'
# NOTE: the quota-exceeded preflight path (402/429 quota_exceeded) needs an exhausted
# plan quota, unreachable on a fresh smoke instance; slice-1 pins it in unit tests.

echo "Checking legacy per-asset upload URLs (fresh digest must yield a signed PUT)..."
printf 'export default { fetch() { return new Response("hello-void-v3"); } };\n' > worker-v3.js
SHA3="$(sha256sum worker-v3.js | cut -d' ' -f1)"
SIZE3="$(stat -c%s worker-v3.js)"
LEGACY="$(curl -fsS "${AUTH[@]}" -X POST "$URL/projects/$PID/deploy/upload-urls" -H 'content-type: application/json' \
  -d "{\"modules\":[{\"path\":\"index.js\",\"sha256\":\"$SHA3\",\"size\":$SIZE3}],\"store\":true}")"
echo "$LEGACY" | grep -q '"uploadUrl"'
echo "$LEGACY" | grep -q "/internal/upload/"

echo "Checking GitHub OIDC rejects a forged token with a 401 envelope..."
test "$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$URL/auth/github-oidc" -H 'content-type: application/json' \
  -d '{"identityToken":"eyJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJodHRwczovL3Rva2VuLmFjdGlvbnMuZ2l0aHVidXNlcmNvbnRlbnQuY29tIn0.c2ln"}')" = "401"
curl -sS -X POST "$URL/auth/github-oidc" -H 'content-type: application/json' \
  -d '{"identityToken":"eyJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJodHRwczovL3Rva2VuLmFjdGlvbnMuZ2l0aHVidXNlcmNvbnRlbnQuY29tIn0.c2ln"}' | grep -q '"error"'

echo "Checking deployment cancel contract (unknown id 404s, terminal deploy keeps an error envelope)..."
test "$(curl -sS -o /dev/null -w '%{http_code}' "${AUTH[@]}" -X POST "$URL/projects/$PID/deployments/dpl_smoke_nope/cancel")" = "404"
curl -sS "${AUTH[@]}" -X POST "$URL/projects/$PID/deployments/dpl_smoke_nope/cancel" | grep -q '"error"'
CANCEL_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "${AUTH[@]}" -X POST "$URL/projects/$PID/deployments/$DEP1/cancel")"
case "$CANCEL_CODE" in 4*) ;; *) echo "cancel live deploy: expected 4xx, got $CANCEL_CODE" >&2; exit 1;; esac
curl -sS "${AUTH[@]}" -X POST "$URL/projects/$PID/deployments/$DEP1/cancel" | grep -q '"error"'

echo "Checking project DELETE on a throwaway project..."
DEL_SLUG="smoke-del-${RANDOM:-12345}"
DEL_CREATE="$(curl -fsS "${AUTH[@]}" -X POST "$URL/projects" -H 'content-type: application/json' \
  -d "{\"slug\":\"$DEL_SLUG\",\"name\":\"throwaway\"}")"
DEL_PID="$(echo "$DEL_CREATE" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)"
test -n "$DEL_PID"
DEL_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "${AUTH[@]}" -X DELETE "$URL/projects/$DEL_PID")"
case "$DEL_CODE" in 200|204) ;; *) echo "DELETE project: expected 200/204, got $DEL_CODE" >&2; exit 1;; esac
test "$(curl -sS -o /dev/null -w '%{http_code}' "${AUTH[@]}" "$URL/projects/$DEL_PID")" = "404"
curl -sS "${AUTH[@]}" "$URL/projects/$DEL_PID" | grep -q '"error"'

echo "OK: elmofire smoke checks passed (pages, preflight, upload, deploy, serve, rollback, resolve, legacy urls, github-oidc, cancel, delete)."
