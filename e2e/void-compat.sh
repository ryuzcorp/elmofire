#!/usr/bin/env bash
set -euo pipefail

# SPEC §14 smoke check against a live elmofire control plane.
# Usage: ./e2e/void-compat.sh [https://api.elmofire.com]

BASE_URL="${1:-${VOID_API_URL:-https://api.elmofire.com}}"
BASE_URL="${BASE_URL%/}"

fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

echo "Checking elmofire Void compatibility at $BASE_URL"

# 1. /health
HEALTH="$(curl -fsS "$BASE_URL/health")"
python3 -c '
import json, sys
d = json.loads(sys.argv[1])
assert d.get("ok") is True, d
assert d.get("platform"), d
' "$HEALTH" || fail "/health invalid: $HEALTH"
pass "/health ok"

# 2. /.well-known/void-platform discovery (platformVersion >= 1.22.0)
DISC="$(curl -fsS "$BASE_URL/.well-known/void-platform")"
python3 -c '
import json, sys
d = json.loads(sys.argv[1])
ver = d.get("platformVersion", "0.0.0")
parts = [int(x) for x in ver.split(".")[:3]]
assert parts >= [1, 22, 0], f"platformVersion too old: {ver}"
assert d.get("apiUrl"), d
assert d.get("authentication", {}).get("methods"), d
providers = set(d.get("authenticationProviders", []))
caps = d.get("capabilities", {})
assert ("github" in providers) == bool(caps.get("githubOAuth")), f"github mismatch: {providers} vs {caps.get(\"githubOAuth\")}"
assert ("google" in providers) == bool(caps.get("googleOAuth")), f"google mismatch: {providers} vs {caps.get(\"googleOAuth\")}"
' "$DISC" || fail "discovery invalid: $DISC"
pass "discovery platformVersion >= 1.22.0"

# 3. HTML Cache-Control: no-store
HDRS="$(curl -fsSI "$BASE_URL/auth/login")"
echo "$HDRS" | grep -iq "^cache-control:.*no-store" || fail "missing no-store on /auth/login: $HDRS"
pass "/auth/login sends Cache-Control: no-store"

# 4. /assets/* Cache-Control: immutable
ASSET_PATH="$(curl -fsS "$BASE_URL/auth/login" | grep -oE '/assets/[^"'\'']+\.(js|css)' | head -n 1 || true)"
if [[ -n "$ASSET_PATH" ]]; then
  AHDRS="$(curl -fsSI "$BASE_URL$ASSET_PATH")"
  echo "$AHDRS" | grep -iq "^cache-control:.*immutable" || fail "missing immutable on $ASSET_PATH: $AHDRS"
  pass "$ASSET_PATH sends Cache-Control: immutable"
else
  echo "SKIP: no /assets/ reference found on /auth/login"
fi

# 5. Invalid bearer token returns 401 with code=invalid_token
BAD_RES="$(curl -sS -w '\n%{http_code}' -H 'Authorization: Bearer ef_invalid_smoke_token' "$BASE_URL/me")"
BAD_CODE="$(echo "$BAD_RES" | tail -n 1)"
BAD_BODY="$(echo "$BAD_RES" | sed '$d')"
[[ "$BAD_CODE" == "401" ]] || fail "expected 401 for bad bearer token, got $BAD_CODE: $BAD_BODY"
python3 -c '
import json, sys
d = json.loads(sys.argv[1])
err = d.get("error")
code = err.get("code") if isinstance(err, dict) else (err or d.get("code"))
assert code == "invalid_token", d
' "$BAD_BODY" || fail "expected error code invalid_token, got: $BAD_BODY"
pass "/me returns 401 invalid_token for bad bearer token"

# 6. /account page renders HTTP 200
ACC_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "$BASE_URL/account")"
[[ "$ACC_CODE" == "200" ]] || fail "expected 200 on /account, got $ACC_CODE"
pass "/account renders 200"

# 7. Wildcard tenant host isolation (*.elmofire.com covered by Universal SSL)
if [[ "$BASE_URL" == "https://api.elmofire.com" ]]; then
  for HOST in "nonexistent-smoke.elmofire.com" "www.elmofire.com"; do
    TENANT_RES="$(curl -sS -w '\n%{http_code}' "https://$HOST/")"
    TENANT_CODE="$(echo "$TENANT_RES" | tail -n 1)"
    TENANT_BODY="$(echo "$TENANT_RES" | sed '$d')"
    [[ "$TENANT_CODE" == "404" ]] || fail "expected 404 on https://$HOST/, got $TENANT_CODE: $TENANT_BODY"
    python3 -c '
import json, sys
d = json.loads(sys.argv[1])
assert d.get("error") == "not_found", d
' "$TENANT_BODY" || fail "expected JSON not_found on https://$HOST/, got: $TENANT_BODY"
    pass "https://$HOST/ returns TLS-valid JSON 404"
  done
elif [[ "$BASE_URL" == http://127.0.0.1* || "$BASE_URL" == http://localhost* ]]; then
  for HOST in "nonexistent-smoke.elmofire.com" "www.elmofire.com"; do
    TENANT_RES="$(curl -sS -w '\n%{http_code}' -H "Host: $HOST" "$BASE_URL/")"
    TENANT_CODE="$(echo "$TENANT_RES" | tail -n 1)"
    TENANT_BODY="$(echo "$TENANT_RES" | sed '$d')"
    [[ "$TENANT_CODE" == "404" ]] || fail "expected 404 on Host: $HOST, got $TENANT_CODE: $TENANT_BODY"
    python3 -c '
import json, sys
d = json.loads(sys.argv[1])
assert d.get("error") == "not_found", d
' "$TENANT_BODY" || fail "expected JSON not_found on Host: $HOST, got: $TENANT_BODY"
    pass "Host: $HOST returns JSON 404"
  done
fi

# 8. Optional authenticated checks if VOID_TOKEN is set
if [[ -n "${VOID_TOKEN:-}" ]]; then
  ME_BODY="$(curl -fsS -H "Authorization: Bearer $VOID_TOKEN" "$BASE_URL/me")"
  python3 -c '
import json, sys
d = json.loads(sys.argv[1])
u = d.get("user", d)
assert u.get("login"), d
assert u.get("plan"), d
' "$ME_BODY" || fail "/me missing login/plan: $ME_BODY"
  pass "/me includes login and plan"

  SESS_CODE="$(curl -sS -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $VOID_TOKEN" "$BASE_URL/me/sessions")"
  [[ "$SESS_CODE" == "200" ]] || fail "expected 200 on /me/sessions, got $SESS_CODE"
  pass "/me/sessions returns 200"

  PK_CODE="$(curl -sS -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $VOID_TOKEN" "$BASE_URL/me/passkeys")"
  [[ "$PK_CODE" == "200" ]] || fail "expected 200 on /me/passkeys, got $PK_CODE"
  pass "/me/passkeys returns 200"
else
  echo "SKIP: VOID_TOKEN unset; skipping authenticated /me checks"
fi

echo "ALL CHECKS PASSED"
