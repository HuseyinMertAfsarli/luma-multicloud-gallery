#!/usr/bin/env bash
# Publish the reviewed Functions ZIP to the one production Function App with One Deploy, then wait for readiness.
# Usage: scripts/deploy-backend.sh <package.zip>
# Credentials come from the caller's existing Azure session (CLI login or OIDC); none are stored here.
set -euo pipefail
readonly SUBSCRIPTION_ID="e424076e-5294-47f8-a472-eabe48feb069"
readonly RESOURCE_GROUP="rg-luma-student-e2luma"
readonly APP="func-luma-student-e2luma"
readonly HEALTH_URL="https://func-luma-student-e2luma.azurewebsites.net/v1/health"
zip="${1:?usage: deploy-backend.sh <package.zip>}"
[ $# -eq 1 ] || { echo "Unexpected extra arguments. The target is fixed to $APP." >&2; exit 2; }
fail() { echo "ERROR: $*" >&2; exit 1; }

[ -s "$zip" ] || fail "package not found or empty"
case "$zip" in *.zip) ;; *) fail "package must be a .zip";; esac
current="$(az account show --query id --output tsv)"
[ "$current" = "$SUBSCRIPTION_ID" ] || fail "Azure subscription $current is not the Luma subscription"

az functionapp deployment source config-zip --subscription "$SUBSCRIPTION_ID" --resource-group "$RESOURCE_GROUP" \
  --name "$APP" --src "$zip" --build-remote false --output none || fail "One Deploy failed"

tries="${LUMA_HEALTH_RETRIES:-30}"; pause="${LUMA_HEALTH_SLEEP:-10}"
for _ in $(seq 1 "$tries"); do
  if body="$(curl -fsS --max-time 15 "$HEALTH_URL" 2>/dev/null)" &&
    "${PYTHON:-python3}" -c 'import json, sys; result = json.load(sys.stdin); sys.exit(not (isinstance(result, dict) and result.get("status") == "ok" and result.get("ready") is True))' <<<"$body" 2>/dev/null; then
    echo "Backend deployed and ready."
    exit 0
  fi
  sleep "$pause"
done
fail "backend did not report ready:true after deployment"
