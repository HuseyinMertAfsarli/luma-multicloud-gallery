#!/usr/bin/env bash
# Offline tests for the frontend publication scripts using a stubbed `aws` command. No cloud access.
set -uo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
t="$(mktemp -d)"; trap 'rm -rf "$t"' EXIT
mkdir -p "$t/bin" "$t/state"
cat > "$t/bin/aws" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$STATE/log"
arg() { local k="$1"; shift; while [ $# -gt 0 ]; do [ "$1" = "$k" ] && { echo "$2"; return; }; shift; done; }
case "$1 $2" in
  "sts get-caller-identity") echo "${STUB_ACCOUNT:-390625802072}";;
  "s3api put-object")
    key="$(arg --key "$@")"; [ "${STUB_FAIL_KEY:-}" = "$key" ] && { echo "stub failure" >&2; exit 1; }
    mkdir -p "$STATE/meta/$(dirname "$key")"; printf '%s\t%s' "$(arg --content-type "$@")" "$(arg --cache-control "$@")" > "$STATE/meta/$key"
    echo "put $key" >> "$STATE/order"; echo '"etag"';;
  "s3api head-object") cat "$STATE/meta/$(arg --key "$@")" || exit 1; echo;;
  "s3api list-objects-v2") printf 'assets/old-111.js\tassets/live-222.js\n';;
  "s3api delete-object") echo "delete $(arg --key "$@")" >> "$STATE/deleted";;
  "s3 cp") echo '<script src="/assets/live-222.js"></script>';;
  *) echo "unexpected aws call: $*" >&2; exit 9;;
esac
STUB
chmod +x "$t/bin/aws"
export PATH="$t/bin:$PATH" STATE="$t/state"
pass=0; failn=0
ok() { if [ "$2" = 0 ]; then echo "PASS $1"; pass=$((pass+1)); else echo "FAIL $1"; failn=$((failn+1)); fi; }
reset() { rm -rf "$STATE"; mkdir -p "$STATE"; unset STUB_FAIL_KEY STUB_ACCOUNT; }

prod="$t/prod"; mkdir -p "$prod/assets" "$prod/photos"
echo '<script type="module" src="/assets/main-1.js"></script><link rel="stylesheet" href="/assets/main-1.css">' > "$prod/index.html"
echo '<script type="module" src="/assets/redirect-1.js"></script>' > "$prod/redirect.html"
echo '<script type="module" src="/assets/analytics-1.js"></script>' > "$prod/analytics.html"; echo js > "$prod/assets/analytics-1.js"
echo js > "$prod/assets/main-1.js"; echo js > "$prod/assets/redirect-1.js"; echo css > "$prod/assets/main-1.css"
echo jpg > "$prod/photos/a.jpg";

reset; "$root/scripts/deploy-frontend.sh" "$prod" >/dev/null 2>&1; ok "production publication succeeds" $?
a=$(grep -n 'put assets/' "$STATE/order" | tail -1 | cut -d: -f1); h=$(grep -n 'put index.html' "$STATE/order" | cut -d: -f1)
[ "$a" -lt "$h" ] && [ "$(tail -1 "$STATE/order")" = "put index.html" ]; ok "assets uploaded before HTML, index.html last" $?
[ ! -e "$STATE/deleted" ] && ! grep -qE 'delete|rm ' "$STATE/log"; ok "deployment deletes nothing" $?
grep -q 'text/javascript	public,max-age=31536000,immutable' "$STATE/meta/assets/main-1.js" && grep -q 'no-cache' "$STATE/meta/index.html"; ok "content types and cache metadata" $?
unk2="$t/unk2"; cp -r "$prod" "$unk2"; echo '{}' > "$unk2/staticwebapp.config.json"
reset; "$root/scripts/deploy-frontend.sh" "$unk2" >/dev/null 2>&1; [ $? -ne 0 ] && ! [ -e "$STATE/order" ]; ok "legacy SWA config file is rejected, not published" $?

reset; "$root/scripts/deploy-frontend.sh" "$prod" extra >/dev/null 2>&1; [ $? -ne 0 ] && ! [ -e "$STATE/order" ]; ok "extra bucket argument rejected" $?
reset; STUB_ACCOUNT=111111111111 "$root/scripts/deploy-frontend.sh" "$prod" >/dev/null 2>&1; [ $? -ne 0 ] && ! [ -e "$STATE/order" ]; ok "wrong AWS account rejected before upload" $?
reset; STUB_FAIL_KEY=assets/main-1.css "$root/scripts/deploy-frontend.sh" "$prod" >/dev/null 2>&1; r=$?
[ $r -ne 0 ] && ! grep -q 'put index.html' "$STATE/order"; ok "failed upload stops before HTML" $?

bad="$t/bad"; cp -r "$prod" "$bad"; rm "$bad/redirect.html"
reset; "$root/scripts/deploy-frontend.sh" "$bad" >/dev/null 2>&1; [ $? -ne 0 ] && ! [ -e "$STATE/order" ]; ok "production mode requires redirect.html" $?
noan="$t/noan"; cp -r "$prod" "$noan"; rm "$noan/analytics.html"
reset; "$root/scripts/deploy-frontend.sh" "$noan" >/dev/null 2>&1; [ $? -ne 0 ] && ! [ -e "$STATE/order" ]; ok "production mode requires analytics.html" $?
miss="$t/miss"; cp -r "$prod" "$miss"; rm "$miss/assets/main-1.css"
reset; "$root/scripts/deploy-frontend.sh" "$miss" >/dev/null 2>&1; [ $? -ne 0 ] && ! [ -e "$STATE/order" ]; ok "missing referenced asset rejected" $?
unk="$t/unk"; cp -r "$prod" "$unk"; echo x > "$unk/assets/data.bin"
reset; "$root/scripts/deploy-frontend.sh" "$unk" >/dev/null 2>&1; [ $? -ne 0 ] && ! [ -e "$STATE/order" ]; ok "unknown file type rejected" $?

gen="$t/gen"; mkdir "$gen"; echo '<!DOCTYPE html><p>check</p>' > "$gen/index.html"
reset; LUMA_REQUIRE_REDIRECT=0 "$root/scripts/deploy-frontend.sh" "$gen" >/dev/null 2>&1; [ $? -eq 0 ] && [ "$(cat "$STATE/order")" = "put index.html" ]; ok "generic mode publishes only index.html" $?
reset; "$root/scripts/deploy-frontend.sh" "$gen" >/dev/null 2>&1; [ $? -ne 0 ]; ok "generic page rejected in production mode" $?

reset; "$root/scripts/prune-frontend-assets.sh" "$prod" >/dev/null 2>&1; [ ! -e "$STATE/deleted" ]; ok "prune is a dry run by default" $?
reset; "$root/scripts/prune-frontend-assets.sh" "$prod" --apply >/dev/null 2>&1; [ "$(cat "$STATE/deleted")" = "delete assets/old-111.js" ]; ok "prune removes only stale unreferenced assets" $?

export PROD_FIXTURE="$prod"
curl() {
  local output='' status='' head=0 url=''
  while [ "$#" -gt 0 ]; do
    case "$1" in
      -o) output="$2"; shift;;
      -w) status="$2"; shift;;
      --max-time) shift;;
      -fsSI) head=1;;
      http*) url="$1";;
    esac
    shift
  done
  case "$url" in
    http:*) [ -n "$status" ] && printf 301;;
    */assets/does-not-exist.js|*s3.eu-north-1.amazonaws.com*) [ -n "$status" ] && printf 403;;
    *)
      if [ "$head" = 1 ]; then
        printf 'Strict-Transport-Security: max-age=31536000\nContent-Security-Policy: default-src self\n'
      elif [ -n "$status" ]; then
        printf 200
      elif [ "${BAD_BRIDGE:-}" = true ] && [[ "$url" == */redirect.html ]]; then
        cp "$PROD_FIXTURE/index.html" "$output"
      else
        local entry="${url##*/}"
        case "$entry" in redirect.html|analytics.html) ;; *) entry=index.html;; esac
        cp "$PROD_FIXTURE/$entry" "$output"
      fi;;
  esac
}
export -f curl
"$root/scripts/verify-frontend-hosting.sh" https://host.example.invalid "$prod/index.html" >/dev/null 2>&1
ok "hosting verifies all exact entry points" $?
BAD_BRIDGE=true "$root/scripts/verify-frontend-hosting.sh" https://host.example.invalid "$prod/index.html" >/dev/null 2>&1
[ $? -ne 0 ]; ok "hosting rejects an index page substituted for the redirect bridge" $?
unset -f curl

echo "passed=$pass failed=$failn"; [ "$failn" = 0 ]
