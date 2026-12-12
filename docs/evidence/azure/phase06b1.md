# Phase 06B.1 Entra workload deployment

Verified December 12, 2026. The Phase 06A implementation and sanitized evidence were committed as `1c33bd1fa7b9080d641c04a91f8f8dee1dd8ca40` and verified on `origin/main`. The checkpoint includes the workload provider lockfile and excludes local configuration, state, saved plans, ZIPs, and credential material. Both Git whitespace checks passed. The previous Azure no-change result and the pending live federation and vault verification are preserved.

## Preflight and apply

The enabled Luma-MultiCloud subscription and tenant matched the plan and ignored inputs. ARM confirmed that the existing `id-luma-student-e2luma` user-assigned identity remains attached to `func-luma-student-e2luma` and that its principal ID matches the plan. Microsoft Graph returned the Global Administrator directory role and the tenant permits application creation. Those reads established directory context. The successful apply subsequently confirmed that the session could perform all four approved writes; no consent or permission changes were made to the operator.

Graph found zero duplicate applications or service principals before the apply. The temporary AWS identity matched the approved state account, the bucket was in `eu-north-1` with AES256 and versioning, and the workload state prefix and active locks were empty. A local PowerShell address comparison initially stopped before apply. Explicit enumeration confirmed the expected four addresses.

Terraform applied the approved artifact `infra/proposals/entra-workload/phase06a-entra-workload.tfplan` exactly once. Immediately before apply its SHA-256 was `6fe333ad7847c82241188bc3e5f10b423473f04fcb1e0b4bd77fa52a95051450`. Result **4 additions, 0 changes, 0 destroys**.

| Managed resource | Live verification |
| --- | --- |
| `azuread_application.aws_exchange` | Luma AWS Workload Exchange, `AzureADMyOrg`, access token version 1, and one enabled application-only role `Luma.AwsExchange` |
| `azuread_application_identifier_uri.aws_exchange` | `api://<workload-application-client-id>` exactly matches the live application and Terraform output |
| `azuread_service_principal.aws_exchange` | Enabled in the expected tenant and requires app-role assignment |
| `azuread_app_role_assignment.functions` | Exactly one inbound assignment. The recipient, resource, and role match the existing Functions identity, new service principal, and intended role. |

Graph found zero unrelated assignees, client secrets, certificates, delegated scopes, effective delegated grants, or outbound app-role assignments. Verified non-secret IDs are stored in the ignored `build/phase06b1-workload-identifiers.json`. Its subject is unset because no live workload token was acquired.

## State, runtime, and costs

The `entra-workload/terraform.tfstate` object is AES256 encrypted and has a version ID. The remote bucket is versioned, state includes exactly the four approved addresses, and no orphan lock was present. The Azure hosting, AWS application, and bootstrap state object ETags matched preflight.

The backend still returns HTTP 200 with `ready:false` from `/v1/health`, and HTTP 503 `SERVICE_UNAVAILABLE` from `/v1/photos` and `/v1/me`. AWS IAM inspection confirmed `luma-student-backend` remains unattached. Its permissions remain restricted to the Luma DynamoDB table, writes to the original S3 image prefix, and reads from the display and thumbnail prefixes. It gives no Terraform state, IAM, or Lambda deployment permissions. Azure and AWS monthly budgets remain USD 5 each. Visible Azure spend was USD 0.00 and AWS spend was USD 0.003. AWS Free plan credit was about USD 176.67.

No AWS federation resources, production secrets, end-user registrations, or additional cloud permissions were created. The backend package and application configuration remain unchanged. The workload audience exists, but the actual signed token, subject, and STS path remain unverified. No AWS federation plan was generated. The [proposed private probe and follow-up commands](../../azure-workload-token-probe.md) require separate authorization.
