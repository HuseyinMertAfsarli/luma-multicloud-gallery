# CI/CD and OIDC

Pull requests run the existing CI checks, including offline Terraform validation and tests, without cloud credentials. A push to `main` runs the same checks and, when `CICD_ENABLED=true`, publishes the AWS frontend and deploys the Azure backend when backend files changed. A manual Deploy run must target `main` and can force the backend deployment. Deployment verifies backend readiness and the exact frontend entry points served by CloudFront. Deployment jobs share one concurrency group and active runs are not cancelled by later pushes.

## Cloud permissions

| Identity | Trust | Permissions |
| --- | --- | --- |
| `luma-gh-frontend-deploy` | Immutable GitHub repository subject ending in `:ref:refs/heads/main` and audience `sts.amazonaws.com` | `s3:PutObject` and `s3:GetObject` on `arn:aws:s3:::luma-frontend-d67ec4aa3fed/*` for publication and read-back. Zero CloudFront, IAM, state, bucket administration, photo, or delete permissions. |
| `id-luma-gh-deploy-backend` | Same immutable `main` subject and audience `api://AzureADTokenExchange` | Website Contributor scoped to `func-luma-student-e2luma` for One Deploy. The deployment identity lives in its own resource group and receives zero Azure role-assignment rights or direct Key Vault or storage data roles. |

The immutable repository prefix is `repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612`. The distinct pull request subject has no cloud trust. The old PR Plan and Infra Apply workflows and their proposed cloud identities were removed before deployment. CloudFront changes, IAM including runtime federation and processor policies, Azure RBAC and all Terraform operations remain under owner control. The Website Contributor assignment permits site management on the specified Function App. Code deployed there runs with the Function App's existing runtime identity, so review changes to the package and its build before merging.

CI receives no permission on the S3 state bucket. If delegating backend permissions to a future owner-operated Terraform identity, scope `s3:ListBucket` to the root's backend prefixes and grant `s3:GetObject` and `s3:PutObject` on the exact state key. Use a separate statement with `s3:GetObject`, `s3:PutObject`, and `s3:DeleteObject` on the exact `.tflock` key. Keep both `s3:DeleteObject` and `s3:DeleteObjectVersion` out of the state-key permissions. Use native S3 locks during owner applies. [S3 backend IAM requirements](https://developer.hashicorp.com/terraform/language/backend/s3)

GitHub Free does not enforce branch protection or rulesets on this private repository. Required environment reviewers are also unavailable on this plan for private repositories. Keep repository write access with trusted owners, review changes before updating `main`, and treat any commit on `main` as able to use the deployment identities once enabled. These operating rules are owner procedures. [Branch protection availability](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [Deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

## Plan an owner-reviewed pull request

The owner reviews the exact PR commit, including Terraform files, modules, lockfiles, executable hooks, and all build inputs that planning might run. Reject unreviewed execution paths and provider or module sources. Use a detached local checkout and the trusted helper from the existing `main` checkout. PR CI performs offline checks only, including for same-repository branches. Run these commands in Git Bash, using the existing approved AWS and Azure sessions. Set `PYTHON=python` if Git Bash resolves `python3` to the Windows Store alias.

```bash
set -euo pipefail
export AWS_PROFILE=default
pr=123  # Replace with the real PR number
base="$(pwd)"
head="$(gh pr view "$pr" --json headRefOid --jq .headRefOid)"
git fetch origin "pull/$pr/head"
test "$(git rev-parse FETCH_HEAD)" = "$head"
git diff "origin/main...$head"
# Continue only after reviewing the full diff and its execution inputs.
git -c core.autocrlf=false worktree add --detach "build/phase09/pr-$pr" "$head"
(
  cd "build/phase09/pr-$pr"
  "${PYTHON:-python3}" functions/image_processor/build_package.py
  for root in aws frontend azure; do
    bash "$base/scripts/ci-terraform.sh" plan "$root"
  done
)
```

A Terraform error stops the command. The helper prints only addresses and action counts and removes temporary plan files. Review any change in full before approving a separate saved apply plan. Save and approve the actual binary SHA-256 and the exact clean Git commit. Keep binary plans, state and local inputs outside Git and GitHub artifacts.

## Applied identity plans and release verification

Both exact Phase 09 identity plans were applied once. The binaries are local audit artifacts. Use a fresh, reviewed saved plan for any future identity changes.

| Applied plan | Add / change / destroy / replace | SHA-256 |
| --- | --- | --- |
| `infra/cicd-aws/phase09-final-ci-aws.tfplan` | 3 / 0 / 0 / 0 | `9a430712edec41af36f3168c48568ee5819868c5386ead12b05e59ec8fa4abdd` |
| `infra/cicd-azure/phase09-final-ci-azure.tfplan` | 4 / 0 / 0 / 0 | `dc61a21f1238eb1444c392cb7980fa57cc665c8c02e16bb2130945a79961e50a` |

For future manual infrastructure changes, set `CICD_ENABLED=false` and drain all queued and active Deploy runs before taking the owner apply lock. Pause pushes and workflow dispatches to `main` until the apply and read-only post-apply verification finish. Keep CI/CD disabled if an apply or verification fails. Verify the exact owner-reviewed commit and binary plan hash immediately before applying.

The current repository variables are `CICD_ENABLED=true` and `AZURE_CLIENT_ID_DEPLOY` set to the Terraform-managed Azure identity's public client ID. Follow an automatic merge deployment with the commands below. For a docs-only merge outside the backend path, only the frontend is expected to deploy. A manual backend-inclusive deployment must target `main`.

```powershell
gh run list --workflow deploy.yml --branch main --event push --limit 3
gh run watch <merge-run-id> --exit-status
gh workflow run deploy.yml --ref main -f force_backend=true
```

Follow the live logs for Azure OIDC login and One Deploy, AWS role assumption and private S3 publication, backend readiness, and byte-for-byte CloudFront verification of all three HTML entry points. [Phase 09 evidence](evidence/azure/phase09.md)

The acceptance merge completed Azure OIDC and One Deploy. The same run exposed an incorrect AWS credentials action input. Changing it to `role-to-assume` triggered a successful automatic AWS frontend deployment with the same application source and permissions. The corrected run skipped the backend because no backend files changed. [Azure merge run](https://github.com/HuseyinMertAfsarli/luma-multicloud-gallery/actions/runs/49146170110) · [AWS correction run](https://github.com/HuseyinMertAfsarli/luma-multicloud-gallery/actions/runs/49146931748)

## Automatic PR fixture plans

[`Terraform PR fixture plans`](../.github/workflows/terraform-pr-plan.yml) runs on `pull_request` for `infra/aws`, `infra/azure`, and `infra/frontend`. Each job archives the tracked files for its root from the PR checkout into a temporary directory, runs `terraform init -backend=false`, validates the configuration, and uses the existing `command = plan` fixtures with mocked providers and empty test state. The summary lists addresses and actions only. The temporary copy uses the locked provider version and can record checksum metadata for the runner platform. It receives neither a cloud identity nor production state. [Terraform test plan output](https://developer.hashicorp.com/terraform/cli/commands/test)

[PR #3](https://github.com/HuseyinMertAfsarli/luma-multicloud-gallery/pull/3) passed all three [fixture jobs](https://github.com/HuseyinMertAfsarli/luma-multicloud-gallery/actions/runs/49148720743) and all 12 [existing CI checks](https://github.com/HuseyinMertAfsarli/luma-multicloud-gallery/actions/runs/49148720744). The summaries show 20 AWS application, 11 Azure application and 10 AWS frontend additions against their empty fixtures, with zero updates, destroys or replacements. These are simulated creation plans and say nothing about live drift or permissions.

[The project specification](../PROJECT_SPEC.md) requires that pull requests run checks and a Terraform plan. The repository specification does not explicitly require a production-backed automated PR plan. Continue the distinct owner-local procedure above for production drift and review. If separate instructor guidance requires automation with live state, confirm that before designing a trusted owner approval gate and granting narrowly scoped state access.
