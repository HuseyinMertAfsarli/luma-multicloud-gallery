# Production Entra user authentication

The browser requests the delegated `api://<gallery-api-client-id>/Gallery.Access` scope through MSAL Browser v5 using authorization code flow with PKCE. The SPA and API use accounts in the project tenant only. The SPA's sole callback is `https://gentle-forest-07922470f.8.azurestaticapps.net/redirect.html`. Static Web Apps serves this as a separate bridge document, outside the navigation fallback and without a Cross-Origin-Opener-Policy header. The frontend sends the access token only to `https://func-luma-student-e2luma.azurewebsites.net`. [MSAL redirect bridge](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/redirect-bridge)

The API expects an RS256 v2 access token with the tenant-specific `https://login.microsoftonline.com/<tenant-id>/v2.0` issuer, the API registration's bare client ID as `aud`, and matching `tid`, valid `exp` and `nbf`, an object ID, and delegated `Gallery.Access`. It derives the application user from verified `tid/oid`. The existing app-only v1 workload audience and AWS federation trust remain separate. [Entra access token claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference)

The project operator authenticated to the correct tenant as an enabled Member with Global Administrator. This verifies directory eligibility and the reviewed consent prerequisites. Gallery sign-in requires the registrations, consent, and a published frontend. Instructors and demonstration users need an approved account in the project tenant. A tenant administrator can separately approve a B2B guest invitation when the user has no tenant account. Verify invitation redemption and tenant sign-in policy before assigning or testing access. The proposed consent applies to `Gallery.Access` for eligible users in this tenant.

## Reviewed plan and approval gate

Use the saved `infra/proposals/entra/phase07a-entra-user-pkce.tfplan` with SHA-256 `62c28cbd057368af51af44db8f026dd0f1c1e1a8746491cee418dee8238b3624` only after a separate hash-specific approval. One Terraform apply orders the following six additions, with zero updates and zero destroys. The state key is `entra-user/terraform.tfstate` in the existing encrypted, versioned S3 backend with native locking.

| Resource | Intended name and purpose |
| --- | --- |
| `azuread_application.api` | Luma Gallery API, single-tenant v2, exposes one delegated admin-consent scope, `Gallery.Access` |
| `azuread_application_identifier_uri.api` | `api://<gallery-api-client-id>` |
| `azuread_application.frontend` | Luma Gallery SPA, single-tenant, exact redirect bridge, requests only the Gallery API scope |
| `azuread_service_principal.api` | Enterprise application for Luma Gallery API |
| `azuread_service_principal.frontend` | Enterprise application for Luma Gallery SPA |
| `azuread_service_principal_delegated_permission_grant.gallery` | Tenant-wide admin consent for just `Gallery.Access`, from the SPA principal to the Gallery API principal |

The plan creates no passwords, client secrets, or Microsoft Graph grants. The AzureAD Terraform provider documents Global Administrator for delegated grants made through a user login. The provider uses the existing approved CLI session. [Provider consent requirements](https://github.com/hashicorp/terraform-provider-azuread/blob/v3.10.0/docs/resources/service_principal_delegated_permission_grant.md)

```powershell
# Run only after approving the exact six-addition plan and rechecking tenant and state.
$env:AWS_PROFILE = 'default'
$entraPlan = 'phase07a-entra-user-pkce.tfplan'
$expected = '62c28cbd057368af51af44db8f026dd0f1c1e1a8746491cee418dee8238b3624'
if ((Get-FileHash "infra/proposals/entra/$entraPlan").Hash -ne $expected) { throw 'Review the exact Entra plan' }
terraform '-chdir=infra/proposals/entra' apply -input=false $entraPlan
if ($LASTEXITCODE) { throw 'Reconcile the directory and state before continuing' }
$apiId = terraform '-chdir=infra/proposals/entra' output -raw api_client_id
if ($LASTEXITCODE -or !$apiId) { throw 'Missing user API registration' }
$spaId = terraform '-chdir=infra/proposals/entra' output -raw frontend_client_id
if ($LASTEXITCODE -or !$spaId) { throw 'Missing SPA registration' }
$scopeUri = terraform '-chdir=infra/proposals/entra' output -raw api_scope
if ($LASTEXITCODE -or $scopeUri -cne "api://$apiId/Gallery.Access") { throw 'Unexpected scope URI' }
```

Verify the exact registration and principal pairs, single delegated grant, public-client redirect, and empty credential lists in the directory before planning Functions settings.

## Configure and publish after separate approvals

1. Use the genuine API app ID in the prepared local Azure input. All other values come from verified workload claims and the existing AWS resources. The missing API ID in the pending file prevents enabling the production configuration.

   ```powershell
   $draft = Get-Content build/phase07a/azure-production.pending.tfvars.json -Raw | ConvertFrom-Json
   $draft.production_integration.entra_api_client_id = $apiId
   $inputs = Join-Path (Resolve-Path build/phase07a).Path 'azure-production.tfvars.json'
   [IO.File]::WriteAllText($inputs, ($draft | ConvertTo-Json -Depth 6))
   terraform '-chdir=infra/azure' plan -input=false "-var-file=$inputs" '-out=production-settings.tfplan'
   terraform '-chdir=infra/azure' show -no-color production-settings.tfplan
   Get-FileHash infra/azure/production-settings.tfplan -Algorithm SHA256
   ```

2. Review the Functions settings delta before approving its apply. Verify the existing identity on `keyVaultReferenceIdentity`, regional AWS workload values, exact HTTPS frontend CORS, and the versionless `@Microsoft.KeyVault(SecretUri=https://kv-luma-student-e2luma.vault.azure.net/secrets/luma-cursor-signing/)` reference. Use App Service reference status to confirm resolution without retrieving the value. The approved settings command is `terraform '-chdir=infra/azure' apply -input=false production-settings.tfplan` after separately verifying the new plan hash.
3. After separate approval, use the reviewed Linux backend package and supported Entra One Deploy. The local Phase 06A package is `build/luma-api-phase06a.zip`. Confirm its reviewed hash and run `az functionapp deployment source config-zip --subscription Luma-MultiCloud --resource-group rg-luma-student-e2luma --name func-luma-student-e2luma --src build/luma-api-phase06a.zip --build-remote false`. Keep the Phase 05B.3 package and settings review available for rollback. [Function App rollout and verification](../infra/azure/DEPLOYMENT.md)
4. Before publishing the browser build, review the CORS-only plan and confirm that SHA-256 `ee49b49ce607e5c575b03651bd0c7cc29fdf606d1862697a6b57810be31fd416` still matches. After separate approval, run `terraform '-chdir=infra/aws' apply -input=false phase06b3-next-production-cors.tfplan`. Validate that the exact Static Web Apps origin can preflight the required S3 methods and an unrelated origin is rejected.
5. Build and review the production frontend with genuine public values. After approval use the existing approved Static Web Apps deployment session to publish the bundle, including the redirect page. No deployment token belongs in source, build variables, or terminal output. [Static Web Apps CLI deployment](https://learn.microsoft.com/en-us/azure/static-web-apps/static-web-apps-cli-deploy)

   ```powershell
   $identity = Get-Content build/phase06b1-workload-identifiers.json -Raw | ConvertFrom-Json
   $env:VITE_LUMA_MODE = 'production'
   $env:VITE_LUMA_API_ORIGIN = 'https://func-luma-student-e2luma.azurewebsites.net'
   $env:VITE_LUMA_ENTRA_TENANT_ID = $identity.entra_tenant_id
   $env:VITE_LUMA_ENTRA_CLIENT_ID = $spaId
   $env:VITE_LUMA_API_SCOPE = $scopeUri
   $env:VITE_LUMA_S3_ORIGIN = "https://$($draft.production_integration.aws_bucket).s3.eu-north-1.amazonaws.com"
   npm.cmd --prefix frontend ci
   npm.cmd --prefix frontend run build
   swa deploy ./frontend/dist --app-name swa-luma-student-e2luma --resource-group rg-luma-student-e2luma --env production
   ```

## Bounded acceptance

- Confirm the owner can complete the Microsoft PKCE flow on the published origin. Verify a direct link, the callback, a renewed access token, and logout. Use only guests whose access has been approved.
- Verify health is ready and the private cursor key resolves. Page the gallery twice and exercise a signed-in profile request.
- Upload one synthetic photograph through the approved S3 form. Observe pending or processing followed by ready and open its sanitized derivative. Verify the upload appears on the profile, like and unlike it, and remove the application fixture through the approved cleanup procedure.
- Verify anonymous protected requests and expired, wrong-tenant, wrong-audience, wrong-scope, and workload-shaped tokens are rejected. Test a foreign browser origin and ownership rejection. Keep tokens, private media URLs, and secret values out of evidence.
