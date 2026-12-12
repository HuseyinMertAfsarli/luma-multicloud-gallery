# Phase 06A verification

Verified December 12, 2026. The Phase 05B.3 documentation-only checkpoint `6b7a65d966e7976d6b67e0b50a56fe1eb2d494d8` was verified on `origin/main`. It preserves the original observed comparison. The 06A source and documentation changes are local.

The interrupted run had completed the implementation, both saved plans, the package and the local regression suites. On resume, both plan binaries and the package matched the recorded hashes, and the 18 packaged application source entries matched the working tree. All regression suites ran again without failures. The repository still points to the documentation checkpoint with the 06A work unstaged.

## Plans and cloud reads

Direct ARM reads confirmed that the live Function App's service plan ID and the live FC1 plan's ID are identical, using `/serverfarms/`. AzureRM supplies `/serverFarms/`. The targeted `replace` expression now matches the exact delimited type segment. An initial local pattern was corrected after the live plan exposed extra slashes. The reviewed plan after correction returned **0 additions, 0 changes and 0 destroys**, without a corrective apply or provider upgrade.

| Plan | Add / change / destroy | Artifact or blocker |
| --- | --- | --- |
| Live Azure hosting, production integration unset | 0 / 0 / 0 | `infra/azure/phase06a-azure-verified.tfplan`, SHA-256 `ca889e2c5e580a9ffb7d5696b3001abc0db8fe9fd0a6c5a6c1993c26ff9ccfd4` |
| Live Entra workload root | 4 / 0 / 0 | `infra/proposals/entra-workload/phase06a-entra-workload.tfplan`, SHA-256 `6fe333ad7847c82241188bc3e5f10b423473f04fcb1e0b4bd77fa52a95051450` |
| AWS federation proposal | 3 expected additions | Mock trust and scope verified. A real saved plan awaits the actual generated audience and verified token subject. |
| Azure production app settings | One expected in-place Function App update | Mock configuration verified. A real saved plan awaits verified workload trust, delegated API registration and Key Vault secret. |

The Entra workload plan was verified against the live identity principal ID and contains an application, identifier URI, service principal and one app-role assignment. Its new state prefix remained empty after planning. AWS read-only checks found no matching Entra OIDC provider or runtime role, and zero attachments to the existing backend policy. AWS IAM policy simulation reported that creating an OIDC provider, creating a role and attaching a role policy are allowed for the simulated principal. This is not authorization to apply and cannot prove a live write will succeed. The account remains Free and Active.

The existing managed identity's attachment and tenant matched. On resume, both the exact `sts.windows.net` issuer's discovery URL and Microsoft's `login.microsoftonline.com` v1 discovery URL returned HTTP 200, the same expected v1 issuer, and a reachable JWKS with six RSA keys at the time of the check. The v2 discovery document advertised a different issuer. The actual workload token and STS exchange remain pending the approved private verification sequence. The Azure, AWS application and bootstrap state keys were present with no active locks after verification.

The live Function App still returned HTTP 200 with `ready:false` at `/v1/health` and HTTP 503 `SERVICE_UNAVAILABLE` at `/v1/photos` and `/v1/me`. No cloud resource, permission, identity, secret or application package was created or modified. Temporary Terraform locks were released.

## Tests and package

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Backend pytest | 152 | 0 | 0 |
| Frontend Playwright | 29 | 0 | 0 |
| Terraform configuration tests | 10 | 0 | 0 |

Ruff lint and formatting, frontend ESLint and production build, and Terraform formatting and validation passed. Playwright emitted Node's color-environment warning. The first backend run exposed the pinned SDK's deferred credential constructor difference. The bridge was adjusted to use its refresh threshold attributes and the full suite passed. The 23 accepted AWS media checks were not repeated.

The rebuilt, ignored `build/luma-api-phase06a.zip` is 24,107,434 bytes and has 2,655 entries, including three verified Linux x86-64 shared libraries. The archive passed integrity and local-configuration exclusions and contains the updated workload module. SHA-256 `c9bb21c08765e399e5b96cf988bd414ed9a77d9d49a08f7dd769c8fe62d4750e`. The ZIP was not uploaded.

## Costs and release gate

Both budgets remain USD 5 monthly. Visible Azure spend was USD 0.00, AWS spend was USD 0.003, and the AWS Free plan reported about USD 176.67 in credit. The existing conservative low-traffic allowance remains USD 0.90/month before credits. IAM and STS have no separate fee. Additional requests may affect metered DynamoDB, S3, Azure Storage, Key Vault and transfer usage. Preserve the budgets through final reconciliation. [Cost model](phase05b3.md#state-and-costs) · [AWS IAM pricing](https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction.html)

The next deployment decision is approval and authorized directory access for the exact four-addition Entra workload plan. Follow it with a private claim verification before approving AWS trust. Production secret creation, role changes, Terraform apply and package deployment remain separate actions. [Federation sequence](../../azure-aws-federation.md) · [Secret lifecycle](../../azure-secret-management.md)
