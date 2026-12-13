#!/usr/bin/env bash
# Separate, controlled cleanup of stale frontend objects. Dry run unless --apply is given.
# Usage: scripts/prune-frontend-assets.sh <source-dir> [--apply]
# Only keys under assets/ that are absent from the current build AND not referenced by the live
# index.html or redirect.html are candidates. Run it some time after a deployment, not during one.
set -euo pipefail
readonly FRONTEND_BUCKET="luma-frontend-d67ec4aa3fed"
src="${1:?usage: prune-frontend-assets.sh <source-dir> [--apply]}"; mode="${2:-}"
[ "$mode" = "" ] || [ "$mode" = "--apply" ] || { echo "unknown option" >&2; exit 2; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
(cd "$src" && find assets -type f 2>/dev/null | LC_ALL=C sort) > "$work/local"
aws s3api list-objects-v2 --bucket "$FRONTEND_BUCKET" --prefix assets/ --query 'Contents[].Key' --output text | tr '\t' '\n' | sed '/^None$/d;/^$/d' | LC_ALL=C sort > "$work/remote"
: > "$work/live"
for page in index.html redirect.html; do
  aws s3 cp "s3://$FRONTEND_BUCKET/$page" - 2>/dev/null | grep -oE '(src|href)="/assets/[^"]+"' | sed -E 's/^(src|href)="\/(.*)"$/\2/' >> "$work/live" || true
done
LC_ALL=C sort -u "$work/live" -o "$work/live"
comm -13 "$work/local" "$work/remote" | comm -23 - "$work/live" > "$work/stale"
echo "Stale candidates: $(wc -l < "$work/stale" | tr -d ' ')"; cat "$work/stale"
if [ "$mode" = "--apply" ]; then
  while IFS= read -r key; do [ -n "$key" ] && aws s3api delete-object --bucket "$FRONTEND_BUCKET" --key "$key"; done < "$work/stale"
  echo "Deleted the candidates above."
else
  echo "Dry run only; pass --apply to delete."
fi
