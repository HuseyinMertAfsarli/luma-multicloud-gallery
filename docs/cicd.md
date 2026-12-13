# CI/CD and OIDC

Pull requests run the existing CI checks, including offline Terraform validation and tests, without cloud credentials. A push to `main` runs the same checks and, when `CICD_ENABLED=true`, publishes the AWS frontend and deploys the Azure backend when backend files changed. A manual Deploy run must target `main` and can force the backend deployment. Deployment verifies backend readiness and the exact frontend entry points served by CloudFront. Deployment jobs share one concurrency group and active runs are not cancelled by later pushes.

## Cloud permissions

| Identity | Trust | Permissions |
| --- | --- | --- |
| `luma-gh-frontend-deploy` | Immutable GitHub repository subject ending in `:ref:refs/heads/main` and audience `sts.amazonaws.com` | `s3:PutObject` and `s3:GetObject` on `arn:aws:s3:::luma-frontend-d67ec4aa3fed/*` for publication and read-back. Zero CloudFront, IAM, state, bucket administration, photo, or delete permissions. |
| `id-luma-gh-deploy-backend` | Same immutable `main` subject and audience `api://AzureADTokenExchange` | Website Contributor scoped to `func-luma-student-e2luma` for One Deploy. The deployment identity lives in its own resource group and receives zero Azure role-assignment rights or direct Key Vault or storage data roles. |

The immutable repository prefix is `repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612`. The distinct pull request subject has no cloud trust. The old PR Plan and Infra Apply workflows and their proposed cloud identities were removed before deployment. CloudFront changes, IAM including runtime federation and processor policies, Azure RBAC and all Terraform operations remain under owner control. The Website Contributor assignment permits site management on the specified Function App. Code deployed there runs with the Function App's existing runtime identity, so review changes to the package and its build before merging.

CI receives no permission on the S3 state bucket. If delegating backend permissions to a future owner-operated Terraform identity, scope `s3:ListBucket` to the root's backend prefixes and grant `s3:GetObject` and `s3:PutObject` on the exact state key. Use a separate statement with `s3:GetObject`, `s3:PutObject`, and `s3:DeleteObject` on the exact `.tflock` key. Keep both `s3:DeleteObject` and `s3:DeleteObjectVersion` out of the state-key permissions. Use native S3 locks during owner applies. [S3 backend IAM requirements](https://developer.hashicorp.com/terraform/language/backend/s3)

GitHub Free does not enforce branch protection or rulesets on this private repository. Required environment reviewers are also unavailable on this plan for private repositories. Keep repository write access with trusted owners, review changes before updating `main`, and treat any commit on `main` as able to use the deployment identities once enabled. These operating rules are owner procedures. [Branch protection availability](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) ? [Deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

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
git worktree add --detach "build/phase09/pr-$pr" "$head"
(
  cd "build/phase09/pr-$pr"
  "${PYTHON:-python3}" functions/image_processor/build_package.py
  for root in aws frontend azure; do
    bash "$base/scripts/ci-terraform.sh" plan "$root"
  done
)
```

A Terraform error stops the command. The helper prints only addresses and action counts and removes temporary plan files. Review any change in full before approving a separate saved apply plan. Save and approve the actual binary SHA-256 and the exact clean Git commit. Keep binary plans, state and local inputs outside Git and GitHub artifacts.

## Apply the final identity plans and verify OIDC

The previous identity plans are obsolete. The final plans below have been inspected and are unapplied. Apply only after the owner separately approves both exact saved plans and their reviewed Git checkpoint.

| Plan | Add / change / destroy / replace | SHA-256 |
| --- | --- | --- |
| `infra/cicd-aws/phase09-final-ci-aws.tfplan` | 3 / 0 / 0 / 0 | `9a430712edec41af36f3168c48568ee5819868c5386ead12b05e59ec8fa4abdd` |
| `infra/cicd-azure/phase09-final-ci-azure.tfplan` | 4 / 0 / 0 / 0 | `dc61a21f1238eb1444c392cb7980fa57cc665c8c02e16bb2130945a79961e50a` |

For future manual infrastructure changes, set `CICD_ENABLED=false` and drain all queued or active Deploy runs before taking the owner apply lock. Coordinate a pause on pushes and workflow dispatches to `main` until the apply and read-only post-apply verification finish. Keep CI/CD disabled if an apply or verification fails. This procedure coordinates workstation applies with Actions. The Actions concurrency group serializes deploy runs within GitHub.

Run from the repo root in PowerShell after approval. Substitute the reviewed checkpoint SHA from the delivery report.

```powershell
$commit = '<approved checkpoint SHA>'
if ((git rev-parse HEAD) -ne $commit -or (git status --porcelain)) { throw 'Expected the clean approved checkout' }
$env:AWS_PROFILE = 'default'
if ((aws sts get-caller-identity --region eu-north-1 --query Account --output text) -ne '390625802072') { throw 'Wrong AWS account' }
if ((az account show --query id -o tsv) -ne 'e424076e-5294-47f8-a472-eabe48feb069') { throw 'Wrong Azure subscription' }
$vars = gh variable list --json name,value
if ($LASTEXITCODE -or (($vars | ConvertFrom-Json | Where-Object name -eq CICD_ENABLED).value -eq 'true')) { throw 'Cannot verify that CI/CD is disabled' }
$active = gh run list --workflow deploy.yml --limit 100 --json status
if ($LASTEXITCODE -or ($active | ConvertFrom-Json | Where-Object status -ne completed)) { throw 'Wait for Deploy runs to drain' }
$awsPlan = 'phase09-final-ci-aws.tfplan'
$azurePlan = 'phase09-final-ci-azure.tfplan'
if ((Get-FileHash "infra/cicd-aws/$awsPlan").Hash -ne '9a430712edec41af36f3168c48568ee5819868c5386ead12b05e59ec8fa4abdd') { throw 'Unexpected AWS plan' }
if ((Get-FileHash "infra/cicd-azure/$azurePlan").Hash -ne 'dc61a21f1238eb1444c392cb7980fa57cc665c8c02e16bb2130945a79961e50a') { throw 'Unexpected Azure plan' }
terraform '-chdir=infra/cicd-aws' apply -input=false '-lock-timeout=300s' $awsPlan
if ($LASTEXITCODE) { throw 'Reconcile AWS before continuing' }
terraform '-chdir=infra/cicd-azure' apply -input=false '-lock-timeout=300s' $azurePlan
if ($LASTEXITCODE) { throw 'Reconcile Azure before continuing' }
foreach ($root in 'infra/cicd-aws','infra/cicd-azure') {
  terraform "-chdir=$root" plan -input=false -detailed-exitcode
  if ($LASTEXITCODE) { throw "Post-apply drift or error in $root" }
}
$client = terraform '-chdir=infra/cicd-azure' output -raw deploy_client_id
if ($LASTEXITCODE -or !$client) { throw 'Missing Azure deploy client ID' }
gh variable set AZURE_CLIENT_ID_DEPLOY --body $client
if ($LASTEXITCODE) { throw 'Could not set the public deploy client ID' }
gh variable set CICD_ENABLED --body true
if ($LASTEXITCODE) { throw 'Could not enable CI/CD' }
```

Open one real PR, confirm its checks run without cloud login, and run the owner-reviewed local plan above against the same head. Merge from a trusted account and watch the automatically triggered deployment. For a merge with backend changes, both deploy jobs must pass. For a docs-only merge, verify automatic frontend deployment and run the following manual backend-inclusive acceptance once.

```powershell
gh run list --workflow deploy.yml --branch main --event push --limit 3
gh run watch <merge-run-id> --exit-status
gh workflow run deploy.yml --ref main -f force_backend=true
gh run list --workflow deploy.yml --branch main --event workflow_dispatch --limit 3
gh run watch <manual-run-id> --exit-status
```

Check the role assumption in the AWS credential step, Azure OIDC login and One Deploy, backend health, and verified CloudFront publication. Any failed or unexpectedly skipped required job blocks acceptance. [Phase 09 evidence](evidence/azure/phase09.md)
