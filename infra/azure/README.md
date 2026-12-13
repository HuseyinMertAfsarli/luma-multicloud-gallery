# Azure hosting proposal

Phase 05B.3 deployed all 12 managed Azure resources in East US 2 and published the backend package. The API remains fail-closed pending production configuration. The Free Static Web App has an active HTTPS hostname and awaits an authorized frontend publication. AWS photo storage, processing and the database remain in Stockholm.

| Terraform components | SKU and boundary |
| --- | --- |
| Resource group | Dedicated to the student deployment, tagged `Project=luma` and `Environment=student` |
| Frontend hosting | Not in this root. Private S3 and CloudFront are in `infra/frontend`; the two failed Static Web Apps were destroyed in Phase 07C |
| App Service plan and Function App | Linux FC1, Functions v4 Python 3.12, HTTPS, TLS 1.2 for site and SCM, 512 MB, maximum 40 instances, zero always-ready instances |
| Publishing policies (2) | Update Azure's site-managed FTP and SCM child settings to disable basic publishing authentication |
| Storage account and deployment container | General-purpose v2, Standard Hot LRS, private container, anonymous blob and shared-key access disabled, HTTPS and TLS 1.2 required |
| User-assigned managed identity and storage assignment | The Function App identity has Storage Blob Data Owner on the dedicated account for host and deployment storage |
| Key Vault and vault assignment | Standard RBAC vault, 7-day soft delete, purge protection, Key Vault Secrets User scoped to the dedicated vault |
| Subscription budget (manual) | `Luma-Azure-Budget-Monthly`, USD 5 monthly, pre-provisioning subscription alerts and no Action Group. See the [manual resource disclosure](../../docs/azure-phase05b1.md#manual-resource-disclosure). |

The root has 12 Terraform instances, including the two publishing policy updates tracked as Terraform instances. AzureRM 5.16.0 and AzAPI 2.14.0 are pinned with a provider lockfile. Both disable automatic provider registration. AzAPI supplies the Flex site's managed identity for Key Vault references and limits exported ARM properties to required hostnames. The stack can provision a Functions host without application code, Entra credentials, AWS federation or secrets.

The state uses the existing S3 bucket in `eu-north-1`, SSE encryption and native locking at `azure/terraform.tfstate.tflock`. The Azure state path is `azure/terraform.tfstate`, separate from both AWS roots. The operator needs temporary AWS credentials for that prefix and Azure CLI authentication to the designated tenant and subscription. A future infrastructure workflow needs independently scoped Azure ARM privileges and AWS S3 state access. A code-only deployment workflow needs no state access if an authorized operator publishes the non-secret deployment coordinates separately.

Local commands from repository root

```powershell
terraform '-chdir=infra/azure' fmt -check -recursive
terraform '-chdir=infra/azure' init -backend=false -lockfile=readonly
terraform '-chdir=infra/azure' validate
terraform '-chdir=infra/azure' test
```

[Azure evidence index](../../docs/evidence/azure/README.md) · [Live deployment and cost evidence](../../docs/evidence/azure/phase05b3.md) · [Deployment runbook](DEPLOYMENT.md) · [Cleanup runbook](CLEANUP.md)
