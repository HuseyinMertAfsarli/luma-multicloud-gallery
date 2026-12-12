# Azure-to-AWS workload federation

Phase 06A prepared and tested the credential bridge locally. The live Function App still uses the Phase 05B.3 package and stays fail-closed. ARM confirmed the deployed `id-luma-student-e2luma` is attached in the approved tenant and its client ID and principal object ID are distinct. Public Entra v1 discovery returned the exact tenant issuer and a JWKS on `login.microsoftonline.com`. No managed identity token was requested from the running app during 06A.

## Token and trust

1. Use the existing user-assigned managed identity to obtain an app-only Entra v1 access token from the local Functions identity endpoint. Select the identity with its ARM-verified client ID as `client_id`, authenticate to the platform endpoint with `X-IDENTITY-HEADER`, and set `resource` to the dedicated workload application URI.
2. The isolated [Entra workload root](../infra/proposals/entra-workload/) proposes a single-tenant application, identifier URI `api://<workload-application-id>`, service principal requiring assignment, and `Luma.AwsExchange` app-role assignment to the existing managed identity principal object ID. No delegated permission, password, redirect, or user consent is required for that workload audience. It is separate from the end-user API and SPA registrations.
3. Verify that the issued token has `ver=1.0`, `iss=https://sts.windows.net/<tenant-id>/` including the trailing slash, `tid` from the resource tenant, exact `aud` matching the generated workload URI, `appid` matching the managed identity client ID, `oid` matching its principal object ID, and the sole `Luma.AwsExchange` role. Verify the exact `sub` independently. AWS's reference example uses the managed identity object ID as the subject. Use it as the candidate for a live comparison, then pin the observed value. The bridge requires that exact subject separately from `appid` and `oid`. It rejects delegated scope or `azp`. If the issuer, audience, subject or claim shape differs, stop before creating AWS trust.
4. Send the app-only token over TLS to `sts.eu-north-1.amazonaws.com` for `AssumeRoleWithWebIdentity`. STS verifies the token signature using the tenant's OIDC discovery and signing keys and applies the role trust. The bridge's unsigned claim checks only reject mismatched configuration before transmission. Neither those checks nor a decoded payload establish identity on their own.

The [AWS federation root](../infra/proposals/aws-federation/) proposes one IAM OIDC provider with the exact v1 issuer URL, one runtime role, and one attachment of the existing `luma-student-backend` policy. The role trusts only that provider ARN for `sts:AssumeRoleWithWebIdentity`, with the following `StringEquals` conditions and no wildcard.

| Condition | Value |
| --- | --- |
| `sts.windows.net/<tenant-id>/:aud` | Exact dedicated workload URI |
| `sts.windows.net/<tenant-id>/:oaud` | The same original token audience |
| `sts.windows.net/<tenant-id>/:sub` | Exact live-verified managed identity subject |

AWS maps `aud` to `azp` when present and exposes the original audience as `oaud`. The proposed trust and bridge target a v1 token without `azp`. Do not use end-user tokens, GitHub deployment credentials, or a tenant-wide trust. Read-only AWS inspection found zero matching OIDC providers and the existing policy had zero attachments. It permits bounded reads and writes on the single Luma DynamoDB table, upload to the original prefix, and reads of display and thumbnail derivatives only. It grants no S3 state, IAM administration or Lambda deployment access. Confirm the role and issuer are still absent before generating the final IAM plan. IAM and STS have no separate usage charge for this flow. Read-only IAM simulation allowed the proposed action types. Verify the actual session authorization before any later writes.

[AWS Entra federation pattern](https://aws.amazon.com/blogs/security/how-to-access-aws-resources-from-microsoft-entra-id-tenants-using-aws-security-token-service/) · [AWS OIDC claim mapping](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_iam-condition-keys.html) · [STS operation and session limits](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) · [Managed identity endpoint](https://learn.microsoft.com/en-us/azure/app-service/overview-managed-identity)

## Refresh and readiness

The bridge uses an explicit Boto3 credential resolver backed by per-worker in-memory temporary sessions. It requests a 900-second session, within the proposed 3,600-second role maximum. A lock coalesces refreshes and the SDK and bridge refresh with 360 seconds remaining. The private identity request and regional STS exchange have 2- and 3-second socket timeouts, respectively. The bridge makes one attempt at each endpoint per refresh and uses a five-second per-worker cooldown on transient failure. Short or invalid sessions fail closed. Both S3 signers require credential lifetime beyond the 300-second upload or 120-second read TTL plus 30 seconds. Temporary credentials, tokens and signed URLs stay out of logs and disk. The production Functions composition selects managed identity only. An explicitly supplied rotating token file remains available to local adapter tooling.

The public health route reports only process health and aggregate readiness. A healthy process can return `ready:false`. The production gate requires accepted application configuration, a resolved cursor key, fresh Entra user-signing keys and a usable workload session. Data routes return 503 when a mandatory dependency is missing or unavailable. A true result represents dependency readiness at request time. An authenticated end-user request and bounded live DynamoDB/S3 verification still establish the complete application path. DynamoDB and S3 operation failures go through the existing service error handling.

## Phase 06B approval sequence and Phase 06C checks

1. Review the saved Entra workload plan and its SHA-256 in the [06A evidence](evidence/azure/phase06a.md). Confirm directory write and app-role assignment authorization, use the existing tenant and managed identity, and obtain approval for that exact plan. Only with that approval, use `terraform '-chdir=infra/proposals/entra-workload' apply -input=false phase06a-entra-workload.tfplan`. Verify the four objects and the one assigned principal. Store no credentials in state.
2. After separately approving an operator-only verification rollout, obtain a token inside the existing Function App worker under the attached identity. Use a temporary non-HTTP timer or other authorized private worker entry and a bounded run window. Invoke `ManagedIdentity.from_env` and `access_token` with the generated audience and candidate subject. Emit only booleans for the pinned claims, expected app role and expiry. For a mismatch, keep trust disabled and review the necessary non-secret claim values privately. Keep the public API unconfigured throughout this check.
3. After claim verification, recheck the existing IAM provider, policy and role. Initialize the AWS federation root under its separate state prefix with the approved account guard, and generate a saved plan with the verified tenant, audience and subject. Expect three additions and zero updates or destroys. Review and get explicit hash-specific approval for the IAM plan. Use the same provider/role only if independently verified and imported into this state under a reviewed migration.
4. Separately approve the [Key Vault operator procedure](azure-secret-management.md). With the same private worker boundary, call `WorkloadCredentials.current` to verify STS and expiry. Use a single DynamoDB `GetItem` on the Luma table against an agreed synthetic key and an authorized private S3 derivative read against an approved fixture. Use policy simulation or an explicitly approved negative fixture for unrelated-resource denial checks. Keep outputs to status and boolean checks. Remove any approved temporary probe entry and synthetic fixtures when the run ends.
5. Once the dedicated delegated API registration and workload inputs are real and verified, save and review the Azure hosting plan with the `production_integration` object. It should change only Functions application settings in place. Configure the Key Vault reference, republish the verified backend package only with separate authorization, and run a bounded real Entra user request through the API. Test unauthorized requests, cursor pagination, and failure on missing required dependencies. Leave browser publication, AWS CORS, GA4 and CI/CD to their own approval sequences.

State ownership is separate. The existing Azure hosting root owns the Function App settings and vault reference at `azure/terraform.tfstate`. The Entra workload root owns its audience and role assignment at `entra-workload/terraform.tfstate`. The AWS federation root owns only new trust and attachment at `federation/terraform.tfstate`. The AWS application root keeps ownership of the policy, table, bucket and Lambda. All three use the existing encrypted, versioned state bucket and native locks. Backend inputs and plan binaries remain ignored.

For the private claim check, the following callable can run from the separately authorized non-HTTP entry point. The return value is the only output. Keep the regular production settings unset during the check.

```python
import os
from datetime import UTC, datetime

from luma_api.workload import ManagedIdentity


def private_claim_check() -> bool:
    try:
        identity = ManagedIdentity.from_env(os.environ)
        identity.access_token(datetime.now(UTC))
    except Exception:
        return False
    return True
```
