# Phase 05B.1 Azure preflight and saved plan

Verified December 12, 2026. The saved plan is reviewed and awaiting East US 2 Flex capacity confirmation and explicit apply approval. The enabled Luma-MultiCloud Pay-As-You-Go subscription had zero resource groups and zero application resources after planning. Azure CLI authenticated as the existing organizational user to the verified subscription and tenant. The existing temporary AWS login matched the approved account in Stockholm. Account identifiers, email addresses, and the binary plan are excluded.

## Checkpoints and account changes

| Checkpoint | Pushed commit |
| --- | --- |
| Phase 04C AWS deployment and live verification | `f678d7c0e2204399be4a282c7d609555cd0f4779` |
| Phase 05A Azure hosting preparation | `90c3a33ef4cfde1e388174b710129cbd0caa6bd0` |

Both checkpoints are on `origin/main`. The retained AWS evidence includes the original signing failures, reconciliation timeout, Playwright retry and known limitations. [AWS evidence](evidence/aws/README.md)

The only Azure account-level changes were registration of Microsoft.Web, Microsoft.Storage, Microsoft.KeyVault and Microsoft.ManagedIdentity, each verified `NotRegistered` before and `Registered` after, and replacement of the annual budget. Azure returned HTTP 400 with `Budget time grain cannot be updated` on the in-place update. The monthly replacement was read back and verified before deleting the annual budget. The final listing confirmed one active Luma budget. No new IAM or RBAC assignments, policy changes, application deployment, or account or support upgrades occurred.

### Manual resource disclosure

`Luma-Azure-Budget-Monthly` is a manually managed Azure Cost Management budget at subscription scope with no resource, tag or service filters. It tracks USD 5 monthly from December 1, 2026 to December 11, 2027 UTC, preserving the existing budget dates and verified recipient. Actual thresholds are 50%, 85% and 100%. Forecasted threshold is 100%. All four notifications use `GreaterThan`, have one configured email recipient and use no Action Group. Visible Azure spend was USD 0.00. Receipt of an actual alert remains unverified.

The budget is intentionally outside Terraform ownership so cost alerts exist before the application stack is provisioned and remain available through teardown and billing reconciliation. The provider registrations are also subscription prerequisites, managed separately from the application stack. [Azure budget REST API](https://learn.microsoft.com/en-us/rest/api/consumption/budgets/create-or-update?view=rest-consumption-2024-08-01)

## Regional preflight and hosting

East US 2 appears in the subscription's location list and in provider metadata for Static Web Apps, sites, server farms, Storage, Key Vault and managed identity. The regional Functions catalog advertises Python 3.12 on FC1 and allows a 512 MB instance with a configurable maximum in the 1–1,000 range. The enforced policy blocks West Europe. The proposed storage account, Key Vault and Function App names passed read-only availability checks.

Before Microsoft.Web registration, App Service usage API version `2024-04-01` returned HTTP 400/51008. Repeating it after registration returned HTTP 405/51009, indicating the method is unavailable on that version. The documented version `2026-03-15` returned HTTP 200. East US 2, Central US and West US 2 each returned 67 App Service VM usage rows and no FC1/Flex/serverless quota row. The VM rows do not establish Flex capacity. Neither alternative provided stronger Flex capacity evidence, so the plan retains East US 2. The portal's Flex quota diagnostic starts from an existing Flex app. No probe was created. The result establishes catalog eligibility and leaves actual subscription capacity unresolved. [App Service usage API](https://learn.microsoft.com/en-us/rest/api/appservice/get-usages-in-location/list?view=rest-appservice-2026-03-15) · [Flex regional quota](https://learn.microsoft.com/en-us/azure/azure-functions/flex-consumption-plan)

Although the runtime catalog permits a smaller count, 40 is the lowest practical limit for this HTTP API under Microsoft's guidance on throttling below 40. The plan keeps 512 MB instances, zero always-ready instances and Windows-to-Linux package compatibility already checked in Phase 05A. Microsoft documents Blob Data Owner as the minimum host-storage role and supports identity-authenticated Flex package deployment. The same managed identity has account-scoped Blob Data Owner on the dedicated account and vault-scoped Secrets User on the dedicated vault. [HTTP scaling guidance](https://learn.microsoft.com/en-us/azure/azure-functions/migration/migrate-plan-consumption-to-flex) · [Functions identity and storage](https://learn.microsoft.com/en-us/azure/azure-functions/manage-connections) · [Flex deployment storage](https://learn.microsoft.com/en-us/azure/azure-functions/deployment-zip-push)

The saved plan configures only Azure host storage and the computed frontend CORS origin. A local Functions registration and HTTP handler smoke test registered all 10 routes without production authentication or AWS configuration. It returned HTTP 200 with `ready:false` for liveness and HTTP 503 for a data request without an Origin header. Actual Azure startup and managed identity authorization require post-deployment smoke tests. The plan creates no secrets, credentials, Entra applications, AWS federation roles or monitoring workspaces. The approved monitoring model uses platform metrics and the default 90-day Activity Log. The vault has seven-day soft delete and purge protection. Passive deleted-vault retention has no ongoing operation charge. [Azure cleanup runbook](../infra/azure/CLEANUP.md)

## Saved plan inventory

The actions are **12 additions, 0 changes, 0 destroys**. The two publishing policy entries are Terraform-managed updates to site-managed children when the parent is created. The role assignment IDs and platform-generated hostnames are resolved during apply.

| Azure resource type | Planned name | Configuration |
| --- | --- | --- |
| Microsoft.Resources/resourceGroups | `rg-luma-student-e2luma` | East US 2 |
| Microsoft.Web/staticSites | `swa-luma-student-e2luma` | Free, East US 2 |
| Microsoft.Web/serverfarms | `plan-luma-student-e2luma` | Linux FC1, East US 2 |
| Microsoft.Web/sites | `func-luma-student-e2luma` | Python 3.12, 512 MB, max 40, zero always-ready, East US 2, HTTPS and TLS 1.2 |
| Microsoft.Web/sites/basicPublishingCredentialsPolicies | `ftp` | Disable basic auth on the Function App |
| Microsoft.Web/sites/basicPublishingCredentialsPolicies | `scm` | Disable basic auth on the Function App |
| Microsoft.Storage/storageAccounts | `lumafunce2luma` | StorageV2 Standard Hot LRS, East US 2, TLS 1.2, shared key and anonymous blob access disabled |
| Microsoft.Storage/storageAccounts/blobServices/containers | `function-packages` | Private, attached to the planned storage account |
| Microsoft.ManagedIdentity/userAssignedIdentities | `id-luma-student-e2luma` | East US 2, used by the Function App |
| Microsoft.Authorization/roleAssignments | Platform-generated GUID | Managed identity gets Storage Blob Data Owner on `lumafunce2luma` |
| Microsoft.KeyVault/vaults | `kv-luma-student-e2luma` | Standard, East US 2, RBAC and purge protection |
| Microsoft.Authorization/roleAssignments | Platform-generated GUID | Managed identity gets Key Vault Secrets User on the planned vault |

The S3 backend initialized with the pinned AzureRM 5.16.0 and AzAPI 2.14.0 lockfile in read-only mode. It uses `azure/terraform.tfstate` in `luma-tfstate-d67ec4aa3fed`, region `eu-north-1`, with native lockfile. S3 version history shows one Azure lock version and its delete marker. No live lock or Azure state object remained. The AWS application and bootstrap objects retained their original ETags. The ignored backend and tfvars files hold local coordinates and AWS account guard.

Saved artifact `infra/azure/azure.tfplan`. SHA-256 `1404b3f5fb379710cec2c6a54cfac9d1fa6307127b06385cc69fe523166e6829`. The human-readable and JSON views were inspected against the approved subscription, tenant and resource and role scopes. A successful plan does not establish deployment capacity or authorization for each provider write.

## Costs and fresh verification

AWS showed USD 0.003 in its monthly budget and an active Free plan with about USD 176.67 of remaining credit. Azure showed USD 0.00. Billing data can lag. The low-traffic model remains USD 0.30/month Azure plus USD 0.60/month AWS, or USD 0.90 combined before credits. Static Web Apps is Free. The projected Flex workload fits within the Pay-As-You-Go grant if subscription-wide usage stays within it. Standard storage and Key Vault operations can incur small charges, so the Azure design is not a guaranteed zero-cost deployment. No Azure student credit is assumed. Verify acceptance of the metered Azure items if the course requires every item to be covered by free tier or credit. [Cost assumptions and pricing sources](azure-phase05a.md#pay-as-you-go-estimate)

| Fresh suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Backend pytest | 121 | 0 | 0 |
| Frontend Playwright | 29 | 0 | 0 |
| Azure hosting Terraform | 3 | 0 | 0 |
| Identity proposal Terraform | 2 | 0 | 0 |
| AWS infrastructure and bootstrap Terraform | 3 | 0 | 0 |

Ruff, frontend lint and production build, Terraform formatting and validation, and Git whitespace checks passed. Playwright emitted Node's color-environment warning. The 23 accepted AWS live checks were preserved without repeating the media workflow.

After capacity confirmation and explicit approval of this exact saved plan in Phase 05B.2, verify the hash again and use `terraform '-chdir=infra/azure' apply -input=false azure.tfplan`. Phase 05B.1 stopped after plan review.
