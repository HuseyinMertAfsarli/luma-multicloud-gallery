# Azure hosting proposal

Phase 05A prepares a hosting stack for East US 2. The Azure subscription is empty. Confirm actual regional Flex capacity, provider registrations, the monthly budget and a reviewed live plan before provisioning. AWS photo storage, processing and the database remain in Stockholm.

| Terraform components | SKU and boundary |
| --- | --- |
| Resource group | Dedicated to the student deployment, tagged `Project=luma` and `Environment=student` |
| Static Web App | Free, generated HTTPS origin, SPA fallback, standalone Functions API |
| App Service plan and Function App | Linux FC1, Functions v4 Python 3.12, HTTPS, TLS 1.2 for site and SCM, 512 MB, maximum 40 instances, zero always-ready instances |
| Publishing policies (2) | Update Azure's site-managed FTP and SCM child settings to disable basic publishing authentication |
| Storage account and deployment container | General-purpose v2, Standard Hot LRS, private container, anonymous blob and shared-key access disabled, HTTPS and TLS 1.2 required |
| User-assigned managed identity and storage assignment | The Function App identity has Storage Blob Data Owner on the dedicated account for host and deployment storage |
| Key Vault and vault assignment | Standard RBAC vault, 7-day soft delete, purge protection, Key Vault Secrets User scoped to the dedicated vault |

The root has 12 Terraform instances, including the two publishing policy updates tracked as Terraform instances. AzureRM 5.16.0 and AzAPI 2.14.0 are pinned with a provider lockfile. Both disable automatic provider registration. AzAPI supplies the Flex site's managed identity for Key Vault references and limits exported ARM properties to required hostnames. The stack can provision a Functions host without application code, Entra credentials, AWS federation or secrets.

The state uses the existing S3 bucket in `eu-north-1`, SSE encryption and native locking at `azure/terraform.tfstate.tflock`. The Azure state path is `azure/terraform.tfstate`, separate from both AWS roots. The operator needs temporary AWS credentials for that prefix and Azure CLI authentication to the designated tenant and subscription. A future infrastructure workflow needs independently scoped Azure ARM privileges and AWS S3 state access. A code-only deployment workflow needs no state access if an authorized operator publishes the non-secret deployment coordinates separately.

Local commands from repository root

```powershell
terraform '-chdir=infra/azure' fmt -check -recursive
terraform '-chdir=infra/azure' init -backend=false -lockfile=readonly
terraform '-chdir=infra/azure' validate
terraform '-chdir=infra/azure' test
```

[Preflight, costs and evidence](../../docs/azure-phase05a.md) · [Deployment runbook](DEPLOYMENT.md) · [Cleanup runbook](CLEANUP.md)
