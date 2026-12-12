# Phase 05A preflight and cost evidence

Checks performed December 12, 2026. Subscription, tenant and principal IDs, email addresses and ARM access tokens are excluded.

| Check | Observed result |
| --- | --- |
| Azure identity | Azure CLI authenticated, organizational Entra member. Tenant authorization policy permits users to create apps. |
| Azure subscription | Luma-MultiCloud, Enabled, ARM offer quota ID `PayAsYouGo_2014-09-01`. Resource groups 0, resources 0. |
| Permissions | ARM returned a wildcard action grant in this session. Provider registration, policy, quota, specific role writes and Graph consent still require separate approval or verification. |
| Service catalog | East US 2 is in the subscription location catalog and in the Web sites, server farms, Static Web Apps, Storage, Vault and Managed Identity provider metadata. Flex catalog lists Python 3.12/FC1 with 512 MB and GitHub deployment compatibility. Central US is a potential alternative. West Europe is explicitly blocked by an enforced subscription policy. |
| Providers | Microsoft.Web, Microsoft.Storage, Microsoft.KeyVault and Microsoft.ManagedIdentity are NotRegistered. Microsoft.Authorization and Microsoft.Consumption are Registered. Microsoft.App is also NotRegistered and is needed if VNet integration is introduced. This stack has no VNet integration. |
| Quota | East US 2 Microsoft.Web usage endpoint returned HTTP 400 with extended code 51008. Subscription-specific Flex quota remains unverified. The documented portal diagnostic starts from an existing Flex app, and this subscription has none. Recheck the subscription after provider registration and use the owner’s Azure support channel for a capacity confirmation if the portal cannot surface it. The documented default is not evidence of this subscription's current limit. |
| Azure budget | USD 5 annually, period December 1, 2026 to December 11, 2027 UTC as reported. One configured email recipient, actual spend greater than 100%, no Action Group. Actual visible USD 0.00. The API exposes configuration, with email delivery unverified. The owner approved changing it to USD 5 monthly in a separate phase. Proposed actual alerts are 50%, 80% and 100%, with a 100% forecast alert if supported. |
| AWS state | Verified the expected AWS account using the existing temporary session. Existing bucket versioning Enabled, server-side encryption AES256 and zero current keys in the Azure state prefix. Azure backend left uninitialized to avoid creating or locking a new remote state during read-only preflight. |
| Git baseline | Phase 04C AWS evidence and signing fix are local. HEAD and the known remote `main` at inspection point to `ddadb315f752784501a3f42644367e157f22adf4`, the Phase 04B.2 documentation checkpoint. |

## Pay-As-You-Go estimate

The estimate assumes one site and app, about 10,000 Function calls/month at 0.5 GB for an average of 0.5 seconds, about 1 GB of frontend transfer, under 0.25 GB Azure storage, a few thousand storage transactions, fewer than 1,000 vault operations and under 1 GB of Function egress. These are low-traffic planning allowances in USD per month before taxes or credits. The existing AWS estimates remain separate from this Azure offer.

| East US 2 resource | Meter and low-traffic allowance | Recurring minimum and cost risk |
| --- | --- | --- |
| Resource group, user-assigned identity, two role assignments, two publishing settings | Control plane, USD 0 | No direct recurring meter |
| Static Web Apps Free | Site and bandwidth within Free allowance, USD 0 | No fixed charge, Free limits apply |
| FC1 plan and Python v4 Function App | On-demand requests and execution GB-s, about 2,500 GB-s in this scenario, USD 0 within the subscription-wide 250,000 requests and 100,000 GB-s monthly on-demand grants | No always-ready instance charge. Public traffic, duration and shared grant use can create billing. Flex can cold start. Avoid legacy Linux Consumption for this new app due its lifecycle and deployment differences. |
| Standard StorageV2 Hot LRS and private package container | Capacity, operations and transfers, USD 0.20 allowance | No provisioned capacity minimum. Package retention and host activity drive use. |
| Standard RBAC Key Vault | Secret operations, USD 0.10 allowance | No dedicated HSM or provisioned minimum. Repeated secret requests drive use. |
| Standard metrics and Activity Log, outbound connectivity | Included platform telemetry and bandwidth within the standard allowance, USD 0 in this scenario | Activity Log retained 90 days by default. No Log Analytics workspace, Application Insights or diagnostic export. Cross-region calls add latency and traffic. Export, long retention, alert rules and extra egress can incur charges. |
| Total Azure allowance | **USD 0.30/month** | No Azure credits assumed |
| AWS estimate before credits | **USD 0.60/month** | Phase 04C recorded USD 0 visible cost and USD 176.67 in AWS credits. Billing can lag. |
| Combined | **USD 0.90/month** | Below the USD 5 target and USD 30 assignment maximum at this load. Budget alerts do not cap charges. |

Use Activity Log for provisioning and deployment audit, standard metrics for availability and usage, and closely scoped diagnostics if later approved. Avoid logging tokens, signed URLs, private storage coordinates, raw image metadata or secret values. Production rate and abuse controls remain a release gate.

[Functions pricing](https://azure.microsoft.com/en-us/pricing/details/functions/) · [Flex regional quota and scaling](https://learn.microsoft.com/en-us/azure/azure-functions/flex-consumption-plan) · [Static Web Apps pricing](https://azure.microsoft.com/en-us/pricing/details/app-service/static/) · [Blob pricing](https://azure.microsoft.com/en-us/pricing/details/storage/blobs/) · [Key Vault pricing](https://azure.microsoft.com/en-us/pricing/details/key-vault/) · [Bandwidth pricing](https://azure.microsoft.com/en-us/pricing/details/bandwidth/) · [Monitor costs](https://learn.microsoft.com/en-us/azure/azure-monitor/fundamentals/cost-usage) · [Activity Log retention](https://learn.microsoft.com/en-us/azure/azure-monitor/fundamentals/activity-log)

## Planning outcome

Terraform initialized the Azure root locally with `-backend=false`. Validation passed for the Azure stack and both isolated identity proposals. The two valid mocked plans each show 12 additions, 0 changes and 0 destroys, including two Terraform instances that manage the publishing settings on the proposed Function App. The third test asserts invalid suffix rejection. A live Azure plan ready for approval depends on the four provider registrations, verified East US 2 quota and the monthly budget correction. No live plan or SHA-256 was produced. Keep the future state configuration and the saved plan private. See the [hosting stack](../infra/azure/README.md), [deployment runbook](../infra/azure/DEPLOYMENT.md), [cleanup runbook](../infra/azure/CLEANUP.md), [user identity proposal](entra-authentication.md), [AWS workload identity proposal](azure-aws-federation.md), and [prior AWS evidence](evidence/aws/README.md).

| Local verification | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Backend pytest | 121 | 0 | 0 |
| Frontend Playwright, including compiled SWA configuration | 29 | 0 | 0 |
| AWS app and bootstrap Terraform mock tests | 3 | 0 | 0 |
| Azure Terraform mock tests | 3 | 0 | 0 |
| Entra and AWS federation proposal Terraform mock tests | 2 | 0 | 0 |

Ruff lint and formatting, frontend ESLint and production build, and Terraform formatting and validation passed. Playwright emitted Node's `NO_COLOR` and `FORCE_COLOR` precedence warning. The One Deploy ZIP passed integrity and exclusion checks and contained 2,654 entries, including three Linux x86-64 libraries. The local ZIP SHA-256 is `cc874c12950cf26063eb6d200c84886c5b68e2faa2089f126ce74fce1759058b`. This was a cross-platform build and inspection. Azure runtime smoke testing is pending a separately approved deployment. No live AWS media tests were repeated.
