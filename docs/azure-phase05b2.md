# Phase 05B.2 final Azure deployment gate

Verified December 12, 2026. The reviewed Terraform plan remains unchanged. Provider-level ARM validation passed. The project is waiting for course cost clearance and explicit deployment approval, including acceptance of the residual East US 2 Flex capacity uncertainty if an account-specific quota cannot be obtained.

## Subscription and state

The existing Azure CLI session matched the enabled Luma-MultiCloud subscription and its tenant. ARM reported the `PayAsYouGo_2014-09-01` offer. Microsoft.Web, Microsoft.Storage, Microsoft.KeyVault and Microsoft.ManagedIdentity stayed Registered. The subscription still had zero resource groups and zero application resources after validation.

`Luma-Azure-Budget-Monthly` is the single active Luma budget, with a USD 5 monthly amount, subscription-wide scope, and dates of December 1, 2026 through December 11, 2027 UTC. It has actual alerts at 50%, 85% and 100% and a forecasted alert at 100%, each using `GreaterThan`, one configured recipient and no Action Group. Visible Azure spend was USD 0.00. Email delivery remains unverified.

The existing temporary AWS session matched the approved account. The S3 state bucket is versioned, uses AES256, and is in `eu-north-1`. Only the bootstrap and AWS application state keys were live. There was no Azure state object or active Terraform lock. The AWS monthly budget showed USD 0.003 actual spend and the active Free plan indicated about USD 176.67 in remaining AWS credit. Cloud billing data can lag. [Prior remote-state and budget evidence](azure-phase05b1.md)

## Capacity and ARM validation

The subscription-scoped Flex location catalog returned `eastus2`. The regional Python runtime catalog returned version 3.12, FC1 and the 512 MB option. The enforced regional policy restriction names West Europe. The Storage, Key Vault and Functions name-availability APIs returned available, and the subscription inventory showed no collisions. The Static Web App and other scoped names were included in the equivalent ARM template.

The earlier App Service usage API returned no FC1/Flex quota row in East US 2. That API cannot establish the Flex quota. No read-only result confirmed a deployment restriction or zero Flex capacity. The documented Flex quota diagnostic starts from an existing Flex app, and this subscription has none. The remaining uncertainty is the subscription-specific scale-out quota and service capacity at creation. Microsoft documents defaults of 250 regional cores for standard subscriptions and 15 for Free Trial or student subscriptions. The plan uses 0.25 cores per 512 MB instance, so the 40-instance cap represents up to 10 cores. Those defaults and the cap are planning inputs. They do not establish this subscription's quota or guarantee app creation. [Flex plan quotas](https://learn.microsoft.com/en-us/azure/azure-functions/flex-consumption-plan) · [Flex regional checks](https://learn.microsoft.com/en-us/azure/azure-functions/flex-consumption-how-to)

A local subscription-scope ARM template was derived from the saved plan's 12 proposed resources. It expressed computed resource IDs, role principals, and hostnames as ARM references and used deterministic role assignment names for validation. `az deployment sub validate --validation-level Provider` returned `Succeeded` with no reported error or diagnostics. No deployment record or resources resulted. Provider validation supports the template and permission preflight. Runtime authorization, provisioning capacity and actual deployment behavior still require live verification. [Subscription-level ARM validation](https://learn.microsoft.com/en-us/cli/azure/deployment/sub#az-deployment-sub-validate)

## Course cost compliance

| Service | Confirmed allowance or potential charge | Course status for this subscription |
| --- | --- | --- |
| Static Web Apps Free | Free SKU with 100 GB bandwidth per subscription and 250 MB maximum per app deployment. Service can stop if there is a quota overrun. | Planned frontend fits the Free SKU model. |
| Flex Consumption | Pay-As-You-Go on-demand subscription grant of 250,000 executions and 100,000 GB-s per month. Excess executions, compute, storage and networking are separate meters. | The low-traffic model of 10,000 calls and 2,500 GB-s/month fits the grant. No always-ready baseline is configured. |
| Standard Hot LRS Blob Storage | Microsoft advertises 5 GB Hot LRS with 20,000 reads and 10,000 writes monthly for 12 months on an eligible new Azure Free Account. Capacity, operations and applicable transfer can be metered under Pay-As-You-Go. | No active introductory benefit or applicable Azure credit was verified for this subscription. The model reserves USD 0.20/month for storage. |
| Standard Key Vault | Microsoft advertises 10,000 qualifying Standard key or secret operations monthly for 12 months on eligible Free Accounts. Secret operations can be metered. | No active benefit or applicable credit was verified for this subscription. The model reserves USD 0.10/month for the vault. |

Expected low-traffic cost before credits is about USD 0.30/month Azure and USD 0.60/month AWS, or USD 0.90/month combined. AWS credit does not cover Azure meters. The USD 30 assignment ceiling and USD 5 budget do not establish permission to incur a non-free-tier charge. Verify Azure allowance or credit coverage for both Storage and Key Vault, or get owner and instructor confirmation that the metered items are acceptable before applying. [Static Web Apps pricing](https://azure.microsoft.com/en-us/pricing/details/app-service/static/) · [Flex pricing](https://azure.microsoft.com/en-us/pricing/details/functions/) · [Azure Free Account allowances](https://azure.microsoft.com/en-in/pricing/free-services) · [Check benefit eligibility](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/check-free-service-usage) · [Key Vault pricing](https://azure.microsoft.com/en-us/pricing/details/key-vault/)

## Saved plan and gate decision

- Artifact `infra/azure/azure.tfplan`, SHA-256 `1404b3f5fb379710cec2c6a54cfac9d1fa6307127b06385cc69fe523166e6829`.
- Verified **12 additions, 0 changes, 0 destroys**. Saved variables matched the ignored local inputs and approved Azure scope. The Terraform configuration and provider lockfile matched the Phase 05A checkpoint. [Full planned inventory](azure-phase05b1.md#saved-plan-inventory)
- The plan keeps Static Web Apps Free, Linux FC1 with Python 3.12, 512 MB, max 40 and zero always-ready instances. It uses Standard Hot LRS with a private package container and managed identity for host and deployment storage. The Standard Key Vault uses RBAC, seven-day retention and purge protection. The two grants are scoped to the dedicated storage account and vault. No premium network or monitoring resource is planned. The Functions settings omit Entra and AWS credentials, and the application stays fail-closed until production dependencies are enabled.
- Hold deployment pending course cost clearance and explicit approval for this exact plan. A single bounded attempt is technically reasonable after clearance if the owner accepts the unresolved capacity risk. Before executing an approved attempt, recheck the two cloud identities, state locks and saved hash. If it partially fails, preserve the resulting state and follow the [deployment recovery procedure](../infra/azure/DEPLOYMENT.md#recover-from-a-partial-apply).

Exact command for a separately approved attempt from the repository root:

```powershell
terraform '-chdir=infra/azure' apply -input=false azure.tfplan
```

This preflight used read-only checks and ARM validation only. It neither regenerated nor applied the Terraform plan, changed cloud account configuration, nor created test or application resources.
