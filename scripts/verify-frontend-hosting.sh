#!/usr/bin/env bash
# Verify the CloudFront + private S3 hosting. Usage: scripts/verify-frontend-hosting.sh <https-origin> [expected-index-file]
set -uo pipefail
origin="${1:?origin}"; bucket="luma-frontend-d67ec4aa3fed"; expected="${2:-}"
fail=0; check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1 (got '$2', want '$3')"; fail=1; fi; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
check "HTTP redirects to HTTPS" "$(code "http://${origin#https://}/")" 301
check "HTTPS index" "$(code "$origin/")" 200
[ "${LUMA_REQUIRE_REDIRECT:-1}" = 1 ] && check "redirect.html reachable" "$(code "$origin/redirect.html")" 200
check "SPA route returns index" "$(curl -s "$origin/gallery/example" | head -c 15 | tr 'A-Z' 'a-z')" "<!doctype html>"
miss=$(code "$origin/assets/does-not-exist.js"); case "$miss" in 403|404) echo "PASS missing asset is an error ($miss)";; *) echo "FAIL missing asset returned $miss"; fail=1;; esac
check "HSTS header present" "$(curl -sI "$origin/" | grep -ci '^strict-transport-security')" 1
check "CSP header present" "$(curl -sI "$origin/" | grep -ci '^content-security-policy')" 1
direct=$(code "https://$bucket.s3.eu-north-1.amazonaws.com/index.html"); check "direct anonymous S3 read denied" "$direct" 403
if [ -n "$expected" ]; then
  check "served page equals expected file" "$(curl -s "$origin/" | sha256sum | cut -d' ' -f1)" "$(sha256sum "$expected" | cut -d' ' -f1)"
fi
exit $fail
