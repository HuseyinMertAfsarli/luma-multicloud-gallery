#!/usr/bin/env bash
# Owner workstation only. Use an isolated checkout of the reviewed PR commit.
# This helper only plans and prints a redacted summary. Infrastructure applies use reviewed saved plans separately.
set -euo pipefail
umask 077

if [ "$#" -ne 2 ] || [ "$1" != plan ]; then
  echo "usage: $0 plan <aws|frontend|azure|cicd-aws|cicd-azure>" >&2
  exit 2
fi
root="$2"
case "$root" in aws|frontend|azure|cicd-aws|cicd-azure) ;; *) echo "unsupported Terraform root" >&2; exit 2;; esac
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  echo "Production state planning is owner-local only." >&2
  exit 2
fi

here="$(cd "$(dirname "$0")" && pwd)"
dir="infra/$root"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if ! terraform -chdir="$dir" init -input=false -reconfigure -no-color -lockfile=readonly \
    -backend-config=bucket=luma-tfstate-d67ec4aa3fed >"$work/init.log" 2>&1; then
  echo "terraform init failed for $root" >&2
  exit 1
fi

status=0
terraform -chdir="$dir" plan -input=false -no-color -lock=false -detailed-exitcode \
  -out="$work/plan.bin" >"$work/plan.log" 2>&1 || status=$?
case "$status" in
  0|2) ;;
  *) echo "terraform plan failed for $root (exit $status)" >&2; exit "$status";;
esac

if ! terraform -chdir="$dir" show -json "$work/plan.bin" >"$work/plan.json" 2>"$work/show.log"; then
  echo "terraform show failed for $root" >&2
  exit 1
fi
printf 'root: %s\n' "$root"
"${PYTHON:-python3}" "$here/tf_plan_summary.py" "$work/plan.json"
