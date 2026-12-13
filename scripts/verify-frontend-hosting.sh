#!/usr/bin/env bash
# Verify CloudFront and private S3. Usage: scripts/verify-frontend-hosting.sh <https-origin> [expected-index-file]
set -euo pipefail
origin="${1:?origin}"
expected="${2:-}"
bucket="luma-frontend-d67ec4aa3fed"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

fail() { echo "FAIL $*" >&2; exit 1; }
code() { curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$@"; }
check_code() {
  local label="$1" wanted="$2" received
  received="$(code "$3")" || fail "$label request failed"
  [ "$received" = "$wanted" ] || fail "$label returned $received, expected $wanted"
  echo "PASS $label"
}
download() {
  curl -fsS --max-time 20 -o "$2" "$1" || fail "could not read $1"
}

check_code "HTTP redirects to HTTPS" 301 "http://${origin#https://}/"
check_code "HTTPS index" 200 "$origin/"
download "$origin/" "$work/index"
download "$origin/gallery/example" "$work/route"
cmp -s "$work/index" "$work/route" || fail "SPA route does not serve the index"
if [ -n "$expected" ]; then
  cmp -s "$expected" "$work/index" || fail "served index differs from the reviewed build"
fi
if [ "${LUMA_REQUIRE_REDIRECT:-1}" = 1 ]; then
  for entry in redirect.html analytics.html; do
    check_code "$entry is reachable" 200 "$origin/$entry"
    if [ -n "$expected" ]; then
      download "$origin/$entry" "$work/entry"
      cmp -s "$(dirname "$expected")/$entry" "$work/entry" || fail "served $entry differs from the reviewed build"
    fi
  done
fi

missing="$(code "$origin/assets/does-not-exist.js")" || fail "missing asset request failed"
case "$missing" in 403|404) ;; *) fail "missing asset returned $missing";; esac
curl -fsSI --max-time 20 "$origin/" > "$work/headers" || fail "could not read production headers"
grep -qi '^strict-transport-security:' "$work/headers" || fail "HSTS header missing"
grep -qi '^content-security-policy:' "$work/headers" || fail "CSP header missing"
check_code "direct anonymous S3 read denied" 403 "https://$bucket.s3.eu-north-1.amazonaws.com/index.html"
echo "PASS CloudFront content and security checks"
