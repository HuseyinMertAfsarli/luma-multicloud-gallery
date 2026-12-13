#!/usr/bin/env bash
# Terraform plan and apply for CI. Never prints plan contents: only resource addresses, actions and a summary hash.
# Usage: scripts/ci-terraform.sh plan  <root>
#        scripts/ci-terraform.sh apply <root> <approved-summary-sha256>
# plan mode is read-only: it takes no state lock and writes nothing. apply mode re-plans, requires the summary hash
# to equal the one approved from an earlier read-only plan, applies that exact plan, then requires a clean re-plan.
set -uo pipefail

readonly STATE_BUCKET="luma-tfstate-d67ec4aa3fed"
mode="${1:-}"; root="${2:-}"; approved="${3:-}"
case "$mode" in plan|apply) ;; *) echo "usage: $0 plan|apply <root> [approved-hash]" >&2; exit 2;; esac
case "$root" in aws|frontend|azure|cicd-aws|cicd-azure) ;; *) echo "root must be one of: aws frontend azure cicd-aws cicd-azure" >&2; exit 2;; esac
if [ "$mode" = apply ]; then
  case "$root" in aws|frontend|azure) ;; *) echo "CI never applies identity roots ($root)" >&2; exit 2;; esac
  [[ "$approved" =~ ^[0-9a-f]{64}$ ]] || { echo "apply requires the approved 64-character summary hash" >&2; exit 2; }
fi

here="$(cd "$(dirname "$0")" && pwd)"
dir="infra/$root"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
errors() { grep -E 'Error:|error:' "$1" | head -8 | cut -c1-220; }

terraform -chdir="$dir" init -input=false -reconfigure -no-color -backend-config="bucket=$STATE_BUCKET" >"$work/init.log" 2>&1 \
  || { echo "terraform init failed for $root"; errors "$work/init.log"; exit 1; }

lockflag="-lock=false"; [ "$mode" = apply ] && lockflag="-lock-timeout=300s"
terraform -chdir="$dir" plan -input=false -no-color "$lockflag" -detailed-exitcode -out="$work/plan.bin" >"$work/plan.log" 2>&1
code=$?
if [ "$code" -eq 1 ]; then echo "terraform plan failed for $root"; errors "$work/plan.log"; exit 1; fi

terraform -chdir="$dir" show -json "$work/plan.bin" >"$work/plan.json" 2>"$work/show.log" || { echo "terraform show failed"; errors "$work/show.log"; exit 1; }
summary="$(python3 "$here/tf_plan_summary.py" "$work/plan.json")" || exit 1
echo "root: $root ($mode)"
echo "$summary"
hash="$(printf '%s\n' "$summary" | sed -n 's/^summary-sha256: //p')"

if [ "$mode" = plan ]; then exit 0; fi

if [ "$code" -eq 0 ]; then echo "No changes to apply."; exit 0; fi
if [ "$hash" != "$approved" ]; then
  echo "REFUSING TO APPLY: the plan summary hash differs from the approved hash."
  echo "approved: $approved"; echo "current:  $hash"
  exit 3
fi
terraform -chdir="$dir" apply -input=false -no-color "$work/plan.bin" >"$work/apply.log" 2>&1 \
  || { echo "terraform apply failed for $root"; errors "$work/apply.log"; exit 1; }
echo "Applied the approved plan."
terraform -chdir="$dir" plan -input=false -no-color -lock-timeout=300s -detailed-exitcode >"$work/verify.log" 2>&1
vcode=$?
if [ "$vcode" -ne 0 ]; then echo "POST-APPLY DRIFT CHECK FAILED (exit $vcode)"; errors "$work/verify.log"; exit 1; fi
echo "Post-apply plan shows no changes."
