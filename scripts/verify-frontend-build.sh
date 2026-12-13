#!/usr/bin/env bash
# Checks a production frontend build directory before it is published. Prints file names only.
# Usage: scripts/verify-frontend-build.sh <dist-dir>   (expects the genuine VITE_LUMA_* values in the environment)
set -euo pipefail
dist="${1:?usage: verify-frontend-build.sh <dist-dir>}"
fail() { echo "ERROR: $*" >&2; exit 1; }
for f in index.html redirect.html analytics.html luma.svg; do [ -s "$dist/$f" ] || fail "missing $f"; done
ls "$dist"/assets/*.js >/dev/null 2>&1 || fail "no JavaScript bundles"
ls "$dist"/assets/*.css >/dev/null 2>&1 || fail "no stylesheet"
[ ! -e "$dist/photos" ] || fail "demo sample photos must not ship"
[ ! -e "$dist/staticwebapp.config.json" ] || fail "legacy Static Web Apps config must not ship"
: "${VITE_LUMA_ENTRA_CLIENT_ID:?}" "${VITE_LUMA_API_ORIGIN:?}" "${VITE_LUMA_API_SCOPE:?}" "${VITE_LUMA_GA_MEASUREMENT_ID:?}"
grep -rqF "$VITE_LUMA_ENTRA_CLIENT_ID" "$dist/assets" || fail "production Entra client ID is not in the build"
grep -rqF "$VITE_LUMA_API_ORIGIN" "$dist/assets" || fail "production API origin is not in the build"
grep -rqF "$VITE_LUMA_GA_MEASUREMENT_ID" "$dist/assets" || fail "production GA4 measurement ID is not in the build"
if grep -rqiE 'VITE_LUMA_MODE:"demo"|example\.invalid|mock-gallery|10000000-0000-4000|G-TESTAB1234' "$dist/assets" "$dist"/*.html; then fail "test or demo configuration found"; fi
if grep -rIlE 'AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|BEGIN [A-Z ]*PRIVATE KEY' "$dist"; then fail "possible credential in the build output"; fi
echo "Frontend build verified: entry points, bundles, production configuration, no demo or credential content."
