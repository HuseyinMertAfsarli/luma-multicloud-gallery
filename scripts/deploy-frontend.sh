#!/usr/bin/env bash
# Publish a built frontend directory to the Luma frontend bucket. It never deletes anything.
# Usage: scripts/deploy-frontend.sh <source-dir>
# Production mode (default) requires index.html and redirect.html. LUMA_REQUIRE_REDIRECT=0 selects the
# generic verification mode, which requires only index.html.
# Upload order: assets/, other static files, redirect.html, index.html. Any failure stops publication.
# Credentials come from the caller's existing AWS session (CLI login or OIDC); none are stored here.
set -euo pipefail

readonly FRONTEND_BUCKET="luma-frontend-d67ec4aa3fed"
readonly EXPECTED_ACCOUNT="390625802072"
src="${1:?usage: deploy-frontend.sh <source-dir>}"
[ $# -eq 1 ] || { echo "Unexpected extra arguments. The bucket is fixed to $FRONTEND_BUCKET." >&2; exit 2; }
require_redirect="${LUMA_REQUIRE_REDIRECT:-1}"
case "$require_redirect" in 0|1) ;; *) echo "LUMA_REQUIRE_REDIRECT must be 0 or 1" >&2; exit 2;; esac

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
fail() { echo "ERROR: $*" >&2; exit 1; }

account="$(aws sts get-caller-identity --query Account --output text)"
[ "$account" = "$EXPECTED_ACCOUNT" ] || fail "AWS account $account is not the Luma account"

[ -d "$src" ] || fail "source directory not found"
[ -s "$src/index.html" ] || fail "missing index.html"
if [ "$require_redirect" = 1 ]; then
  [ -s "$src/redirect.html" ] || fail "production mode requires redirect.html"
  [ -s "$src/analytics.html" ] || fail "production mode requires analytics.html"
  ls "$src"/assets/*.js >/dev/null 2>&1 || fail "production mode requires JavaScript bundles"
  ls "$src"/assets/*.css >/dev/null 2>&1 || fail "production mode requires a stylesheet"
fi

immutable="public,max-age=31536000,immutable"; daily="public,max-age=86400"; revalidate="no-cache"
meta_type() { case "$1" in
  *.js) echo text/javascript;; *.css) echo text/css;; *.woff2) echo font/woff2;; *.woff) echo font/woff;;
  *.jpg|*.jpeg) echo image/jpeg;; *.png) echo image/png;; *.webp) echo image/webp;; *.svg) echo image/svg+xml;;
  *.html) echo "text/html; charset=utf-8";; *) return 1;; esac; }
meta_cache() { case "$1" in assets/*) echo "$immutable";; *.html) echo "$revalidate";; *) echo "$daily";; esac; }

# Every file in the build must have a known content type (fail closed).
(cd "$src" && find . -type f | sed 's|^\./||' | LC_ALL=C sort) > "$work/all"
awk '
  /^assets\// { print; next }
  $0 == "redirect.html" { redirect = $0; next }
  $0 != "index.html" { other[++count] = $0 }
  END {
    for (i = 1; i <= count; i++) print other[i]
    if (redirect != "") print redirect
    print "index.html"
  }
' "$work/all" > "$work/order"
while IFS= read -r key; do meta_type "$key" >/dev/null || fail "no content type for $key"; done < "$work/order"

# Every local asset referenced by an HTML entry point must exist in the build.
for page in index.html redirect.html analytics.html; do
  [ -f "$src/$page" ] || continue
  if grep -oE '(src|href)="/[^"]+"' "$src/$page" > "$work/refs"; then
    while IFS= read -r ref; do
      ref=${ref#*=\"/}
      ref=${ref%\"}
      [ -f "$src/$ref" ] || fail "$page references missing file $ref"
    done < "$work/refs"
  elif [ "$?" -ne 1 ]; then
    fail "could not inspect $page"
  fi
done

while IFS= read -r key; do
  aws s3api put-object --bucket "$FRONTEND_BUCKET" --key "$key" --body "$src/$key" \
    --content-type "$(meta_type "$key")" --cache-control "$(meta_cache "$key")" \
    --server-side-encryption AES256 --output text --query ETag >/dev/null \
    || fail "upload failed for $key; publication stopped"
done < "$work/order"

# Verify every uploaded key and its metadata before reporting success.
while IFS= read -r key; do
  got="$(aws s3api head-object --bucket "$FRONTEND_BUCKET" --key "$key" --query '[ContentType,CacheControl]' --output text)" \
    || fail "uploaded key $key is not readable"
  want="$(printf '%s\t%s' "$(meta_type "$key")" "$(meta_cache "$key")")"
  [ "$got" = "$want" ] || fail "metadata mismatch for $key: '$got'"
done < "$work/order"
echo "Published $(wc -l < "$work/order" | tr -d ' ') files to s3://$FRONTEND_BUCKET; nothing was deleted."
