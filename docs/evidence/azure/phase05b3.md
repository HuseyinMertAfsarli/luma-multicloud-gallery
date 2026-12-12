# Phase 05B.3 Azure deployment

Verified December 12, 2026. The owner confirmed course cost clearance and accepted the documented Flex capacity uncertainty for one controlled apply. Preflight matched the approved Git checkpoint, both cloud identities, the deployment inputs and the USD 5 monthly budget. The target subscription had no resource groups or application resources and the state bucket had no active lock.

Terraform applied the exact saved plan once, with **12 added, 0 changed and 0 destroyed**. Saved plan SHA-256 `1404b3f5fb379710cec2c6a54cfac9d1fa6307127b06385cc69fe523166e6829`. The Azure hosting resources are in East US 2. Successful provisioning demonstrates this deployment could be created. Subscription-wide Flex scale-out capacity at the configured maximum was not load-tested.

## Live hosting and controls

| Managed item | Verified live result |
| --- | --- |
| Resource group | `rg-luma-student-e2luma`, succeeded |
| Static Web App | `swa-luma-student-e2luma`, Free, HTTPS 200 at `https://gentle-forest-07922470f.8.azurestaticapps.net`. The Luma frontend bundle has not been published. |
| Functions plan | `plan-luma-student-e2luma`, Linux FC1 |
| Function App | `func-luma-student-e2luma`, Running and Normal at `https://func-luma-student-e2luma.azurewebsites.net`. Python 3.12, 512 MB, maximum 40 instances, zero always-ready. HTTPS-only with minimum TLS 1.2 for the app and SCM. |
| FTP publishing policy | Basic auth disabled. FTPS is disabled. |
| SCM publishing policy | Basic auth disabled. |
| Storage account | `lumafunce2luma`, Standard Hot LRS, succeeded. Shared-key and anonymous blob access disabled. HTTPS required, minimum TLS 1.2. |
| Deployment container | `function-packages`, public access `None`. The Function App points to it using managed identity. |
| Managed identity | `id-luma-student-e2luma`, verified for the Function App, package storage and Key Vault references. |
| Storage grant | Exactly one matching Storage Blob Data Owner assignment for the app identity at the dedicated account scope. |
| Key Vault | `kv-luma-student-e2luma`, Standard, succeeded. RBAC, seven-day soft delete and purge protection enabled. |
| Vault grant | Exactly one matching Key Vault Secrets User assignment for the app identity at the vault scope. |

The existing frontend production artifact was checked against the tracked source snapshot. Its build contains the compiled HTML, JS and CSS, photo assets, and the checked-in `staticwebapp.config.json` rules. The SPA fallback points to `/index.html` and excludes static assets, photo files and API paths. Frontend publication requires its own authorized deployment. Real Entra sign-in, AWS photo CORS, production API integration, GA4 and CI/CD remain open.

## Backend package and HTTPS smoke test

Azure CLI 2.94.1 completed `az functionapp deployment source config-zip` for the existing Linux-compatible ZIP with `--build-remote false`. The ZIP is 24,103,650 bytes, with SHA-256 `cc874c12950cf26063eb6d200c84886c5b68e2faa2089f126ce74fce1759058b`. The command used the existing Microsoft Entra login, with SCM basic publishing authentication disabled before and after deployment. An initial local readiness check stopped before upload because the site API omits `provisioningState`. Fresh ARM reads confirmed `Running`, `Normal`, and the expected runtime before uploading.

| HTTPS check | Live response |
| --- | --- |
| `GET /v1/health` | HTTP 200, `{"status":"ok","ready":false}` |
| `GET /v1/photos` | HTTP 503, `SERVICE_UNAVAILABLE` |
| `GET /v1/me` | HTTP 503, `SERVICE_UNAVAILABLE` |

Azure listed all ten HTTP triggers from the package under `/v1`, including health, gallery, detail, profile, personal photos, likes, upload authorization and renewal, and processing status. No dummy credentials or backend authentication bypass were used. [Entra deployment authentication](https://learn.microsoft.com/en-us/azure/app-service/deploy-authentication-types)

## State and costs

`azure/terraform.tfstate` exists in the Stockholm S3 bucket with AES256 encryption and a version ID. Bucket versioning is enabled. The state list contained all 12 approved addresses. The AWS application and bootstrap state object ETags matched preflight. The read-only post-apply state check found zero active locks.

The unsaved drift check returned **0 additions, 1 in-place change, and 0 destroys**. Azure returns the Function App's `serverFarmId` with the `serverfarms` segment, while AzureRM supplies `serverFarms` in the same service plan ID. A direct ARM read confirmed the live ID and Function App reference are identical even with a case-sensitive comparison. AzAPI treats the provider casing difference as a change and therefore reports the API origin as unknown if that update were to run. No corrective apply ran. The drift check released its lock and both earlier state objects remained unchanged. The deployed resource inventory contains no Application Insights component or Log Analytics workspace. Review a targeted normalization of the ID in a separately authorized change before requiring a zero-change plan in CI.

Post-apply budget reads showed **USD 0.00 Azure** and **USD 0.003 AWS** in visible actual spend. The Azure budget remains USD 5 monthly with the verified notification configuration. AWS still had about USD 176.67 in available credit. Billing data can lag.

Using the East US 2 retail meters, an example month of 0.25 GB of Hot LRS, 2,000 writes, 4,000 reads, 1,000 list/container operations and 1,000 Standard Key Vault operations totals approximately USD 0.024 in Azure storage and vault meters. The sample's 10,000 invocations at 512 MB and 0.5 seconds average equal about 2,500 GB-s and fit the published on-demand Flex grant. The frontend remains on Free. This example excludes overage and transfer, and covers a representative workload rather than measured consumption. Keep the conservative planning allowance of USD 0.30 Azure plus USD 0.60 AWS, or USD 0.90/month before credits. [Microsoft retail meter API](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices) · [Flex pricing](https://azure.microsoft.com/en-us/pricing/details/functions/)
