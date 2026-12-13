# CI/CD and OIDC (Phase 09)

GitHub Actions authenticates to AWS and Azure only with short-lived OIDC credentials. There are no AWS access keys, no Azure client secrets or certificates, and no GitHub personal access tokens. Nothing in this document is applied until the owner reviews and applies the saved plans.

## Workflows

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` | pull requests, and reused by `deploy.yml` | secret scan; script tests; frontend lint, 53 Playwright tests, production build and artifact verification; backend ruff, pytest and DynamoDB Local integration tests (none may be skipped); offline `fmt`, `validate` and `test` for all eight Terraform roots. It requests no cloud token at all |
| `pr-plan.yml` | same-repository pull requests | read-only Terraform plan summaries with the plan identities (after `CICD_ENABLED`) |
| `deploy.yml` | push to `main`, manual | runs `ci.yml`, prints a read-only infrastructure drift summary, deploys the backend only if backend files changed, then publishes the frontend and verifies the live site |
| `infra-apply.yml` | manual, from `main` only | re-plans one root (`aws`, `frontend` or `azure`), refuses unless the plan's summary hash equals the approved hash, applies that exact plan, then requires a clean re-plan |
| `oidc-diagnostics.yml` | manual and on its own changes | prints only the non-secret subject claims of the run's OIDC token, so trust policies can be checked against the real format. It performs no cloud login |

Cloud jobs are skipped until the repository variable `CICD_ENABLED` is `true`, so the workflows are safe to merge before the identities exist. All actions are pinned to full commit SHAs, workflow permissions default to `contents: read`, and only jobs that log in to a cloud request `id-token: write`. Production deploys share the `luma-production-deploy` concurrency group and infrastructure applies share `luma-infra-apply`, both without cancellation, so applies cannot overlap.

## Identities

Subjects use the repository's immutable form, reported by the GitHub API as `repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612`, so a renamed or recreated repository cannot reuse the trust. `oidc-diagnostics.yml` was run and confirmed that real tokens carry exactly `...:pull_request` (pull requests) and `...:ref:refs/heads/main` (main), with audience `sts.amazonaws.com`. A pull request run uses the workflow files of its merge ref, so anyone with write access could point the read-only plan identity at their own code. It cannot write cloud resources but can read the Terraform state of five roots.

| Identity | Cloud | Trusted from | Permissions |
|---|---|---|---|
| `luma-gh-terraform-plan` | AWS role | pull requests and `main` | read-only: state files of five roots, bucket, DynamoDB, Lambda, EventBridge, log, CloudFront and Luma IAM reads. No state write, no object reads on the photo or frontend buckets |
| `luma-gh-frontend-deploy` | AWS role | `main` | `ListBucket`, `PutObject` and `GetObject` on the frontend bucket only. No delete. `GetObject` is needed for the script's metadata read-back |
| `luma-gh-terraform-apply` | AWS role | `main` | state and lock files of `aws`, `frontend` and `azure`; management of `luma-photos-*` and `luma-frontend-*` bucket configuration (no object writes), the `luma-student-*` table, functions, rules, log groups, the processor role and policies, and CloudFront hosting. Explicit denies: deleting buckets, tables or the distribution, creating users or access keys, attaching managed policies, and any change to `luma-gh-*`, the Azure runtime role or OIDC providers |
| `id-luma-gh-plan` | Azure managed identity | pull requests and `main` | Reader on the application resource group |
| `id-luma-gh-apply` | Azure managed identity | `main` | Contributor on the application resource group, plus Role Based Access Control Administrator on it with a condition that allows only the Key Vault Secrets User and Storage Blob Data Owner roles. Never Owner, never subscription scope |
| `id-luma-gh-deploy-backend` | Azure managed identity | `main` | Website Contributor on the one Function App |

The Azure identities live in a separate resource group, `rg-luma-student-cicd`, so the apply identity cannot edit its own federated credentials. Federated credentials match exact subjects with the `api://AzureADTokenExchange` audience. No Entra application registration or Graph permission is involved.

Identity roots (`cicd-aws`, `cicd-azure`, `federation`, `entra`, `entra-workload`) are applied only by the owner, never by CI. CloudFront create and list calls cannot be resource-scoped, so those few actions are account-wide.

## Pull requests cannot write

Only the plan identities trust `pull_request`. Write identities trust `refs/heads/main` only, a pull request token cannot carry that subject, and fork pull requests receive no OIDC token at all. Plan jobs use `-lock=false`, build the reproducible Lambda package so no false change appears, and print only resource addresses, actions and a summary hash (`scripts/tf_plan_summary.py`): never attribute values, outputs, state or credentials.

## Infrastructure approval flow

1. A read-only plan (pull request, or the drift summary after a merge) prints `summary-sha256`.
2. The owner reviews the change and dispatches `Infra Apply` on `main` with the root and that hash.
3. The job re-plans under the apply identity. A different hash means nothing is applied. A matching hash applies that exact saved plan, and a clean re-plan is required afterwards.

This hash gate replaces environment reviewers because this private repository on a personal GitHub Free account cannot enforce required reviewers or branch protection. If the repository moves to a plan that supports them, add a protected `production` environment and branch protection and keep the hash gate. Pull requests are therefore a convention, not a technical control, until then. Optional hardening: `gh api -X PUT repos/HuseyinMertAfsarli/luma-multicloud-gallery/actions/permissions -F sha_pinning_required=true` (not applied).

## Remote state and locking

All roots use the AWS S3 backend with native lock files. Plans for pull requests take no lock and read only. Applies take the lock (`-lock-timeout=300s`) and the role can write only its own roots' keys and lock files. Azure plans and applies also authenticate to AWS, because the Azure root's state is in S3.

## Reproducibility

Non-secret production inputs are committed (`infra/azure/production.auto.tfvars.json`, `infra/aws/production.auto.tfvars`), so a clean checkout plans with no local files. With every local `terraform.tfvars` moved away, both roots plan with no changes.

## Rollout order (nothing below is applied yet)

1. (Done) Run `oidc-diagnostics.yml` on `main` and on a pull request; the subject strings match the plans.
2. Review and apply `infra/cicd-aws/phase09-cicd-aws.tfplan` (7 additions) and `infra/cicd-azure/phase09-cicd-azure.tfplan` (12 additions).
3. Set repository variables: `AZURE_CLIENT_ID_PLAN`, `AZURE_CLIENT_ID_APPLY`, `AZURE_CLIENT_ID_DEPLOY` (from the `cicd-azure` outputs), then `CICD_ENABLED=true`.
4. Open a test pull request and confirm the read-only plans succeed and cannot assume a write role; merge it and confirm the deploy, then dispatch `Infra Apply` with a deliberately wrong hash to confirm it refuses.
5. Record the runs and remove obsolete manual instructions.
