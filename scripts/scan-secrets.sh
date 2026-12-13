#!/usr/bin/env bash
# Scans tracked files for credential patterns. Prints file names and pattern names only, never the matched text.
# Usage: scripts/scan-secrets.sh [file ...]   (defaults to every tracked file)
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
if [ $# -gt 0 ]; then files=("$@"); else mapfile -t files < <(git ls-files); fi

declare -A patterns=(
  [aws-access-key-id]='(AKIA|ASIA)[0-9A-Z]{16}'
  [private-key-block]='-----BEGIN ([A-Z]+ )?PRIVATE KEY-----'
  [json-web-token]='eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}'
  [github-token]='(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})'
  [azure-client-secret]='[A-Za-z0-9~._-]{3}[0-9]Q~[A-Za-z0-9~._-]{30,}'
  [static-web-apps-token]='[0-9a-f]{60,}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[0-9]+'
  [presigned-signature]='X-Amz-Signature=[0-9a-f]{64}'
  [aws-secret-assignment]='aws_secret_access_key[[:space:]]*[=:][[:space:]]*[A-Za-z0-9/+]{30,}'
  [quoted-secret-assignment]='(password|passwd|secret|api[_-]?key|client[_-]?secret|access[_-]?token)[A-Za-z0-9_]*["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"'][A-Za-z0-9/+_=.~-]{20,}["'"'"']'
)
found=0
for file in "${files[@]}"; do
  [ -f "$file" ] || continue
  case "$file" in *package-lock.json|*.lock|*.lock.hcl|*requirements*.txt|*.png|*.jpg|*.jpeg|*.webp|*.woff|*.woff2|*.svg|scripts/scan-secrets.sh|scripts/tests/*) continue;; esac
  for name in "${!patterns[@]}"; do
    # Lines that declare themselves synthetic test values are ignored; everything else is reported.
    if grep -IE -- "${patterns[$name]}" "$file" 2>/dev/null | grep -qviE 'synthetic|placeholder|example|dummy'; then echo "POSSIBLE SECRET [$name] in $file"; found=1; fi
  done
done
if [ "$found" -ne 0 ]; then echo "Secret scan failed. Review the files above without printing their contents into logs."; exit 1; fi
echo "Secret scan passed: ${#files[@]} files, no credential patterns."
