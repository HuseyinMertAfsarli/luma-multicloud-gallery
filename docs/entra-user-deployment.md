# Production Entra user authentication

The browser requests the delegated `api://<gallery-api-client-id>/Gallery.Access` scope through MSAL Browser v5 using authorization code flow with PKCE. The SPA and API use accounts in the project tenant only. The SPA's sole callback is `https://gentle-forest-07922470f.8.azurestaticapps.net/redirect.html`. Static Web Apps serves this as a separate bridge document, outside the navigation fallback and without a Cross-Origin-Opener-Policy header. The frontend sends the access token only to `https://func-luma-student-e2luma.azurewebsites.net`. [MSAL redirect bridge](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/redirect-bridge)

The API expects an RS256 v2 access token with the tenant-specific `https://login.microsoftonline.com/<tenant-id>/v2.0` issuer, the API registration's bare client ID as `aud`, and matching `tid`, valid `exp` and `nbf`, an object ID, and delegated `Gallery.Access`. It derives the application user from verified `tid/oid`. The existing app-only v1 workload audience and AWS federation trust remain separate. [Entra access token claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference)

The project operator authenticated to the correct tenant as an enabled Member with Global Administrator. This verifies directory eligibility and the reviewed consent prerequisites. Gallery sign-in requires the registrations, consent, and a published frontend. Instructors and demonstration users need an approved account in the project tenant. A tenant administrator can separately approve a B2B guest invitation when the user has no tenant account. Verify invitation redemption and tenant sign-in policy before assigning or testing access. The proposed consent applies to `Gallery.Access` for eligible users in this tenant.

## Deployed directory and storage configuration

The reviewed six-addition Entra plan ran once in Phase 07B. Microsoft Graph confirmed the two applications, two service principals, API identifier URI, and a tenant-wide grant for exactly `Gallery.Access`. The production SPA client ID is `accea436-a542-497d-8f7f-1eca1f930e98`. The API client ID is `3673ea1b-6056-4a33-91b5-8b43e2c75375`. The production build already contains these public IDs and the tenant-specific authority. The isolated Entra state is in `entra-user/terraform.tfstate`. Keep the local identifier URI lifecycle fix with the Entra root so the parent application does not plan to remove the URI managed by the separate resource.

The approved S3 CORS update is also live. The production HTTPS origin is the sole allowed origin. For future read-only AWS drift checks, use `build/phase07b/aws-cors.tfvars.json` after the baseline local inputs, or supply the equivalent production origin as an explicit variable. Both applied artifacts are historical records. [Verified deployment and artifact hashes](evidence/azure/phase07b.md)

## Production rollout after separate approval

1. Recheck the approved settings plan, live account, and state from the repository root. Apply only this exact artifact after the owner approves its hash.

   ```powershell
   $env:AWS_PROFILE = 'default'
   $plan = 'phase07b-production-settings.tfplan'
   $expected = '5a5cf5d2219eaebfb710b2dce6a6aa90c757f084fb4f92a5fe9f45342f2dd190'
   if ((Get-FileHash "infra/azure/$plan" -Algorithm SHA256).Hash -ne $expected) { throw 'Azure plan hash changed' }
   terraform '-chdir=infra/azure' apply -input=false $plan
   if ($LASTEXITCODE) { throw 'Azure settings apply failed. Reconcile state before continuing.' }
   ```

2. Confirm the versionless cursor reference resolves through the existing managed identity. Query its status only. If resolution is still pending, wait for App Service to resolve the reference before deploying. [App Service Key Vault reference status](https://learn.microsoft.com/en-us/rest/api/appservice/web-apps/get-app-setting-key-vault-reference?view=rest-appservice-2024-11-01)

   ```powershell
   $site = az functionapp show --subscription Luma-MultiCloud --resource-group rg-luma-student-e2luma --name func-luma-student-e2luma --query id -o tsv
   if ($LASTEXITCODE -or !$site) { throw 'Could not resolve the target Function App' }
   $status = az rest --url "https://management.azure.com$site/config/configreferences/appsettings/LUMA_CURSOR_SECRET?api-version=2024-11-01" --query properties.status -o tsv
   if ($LASTEXITCODE -or $status -cne 'Resolved') { throw 'Cursor reference is not resolved' }
   ```

3. After approval to publish backend code, deploy the reviewed Linux ZIP using the existing Azure CLI session and Flex Consumption One Deploy. Verify readiness before publishing the frontend. [Azure Functions deployment technologies](https://learn.microsoft.com/en-us/azure/azure-functions/functions-deployment-technologies)

   ```powershell
   $backend = 'build/phase07b/luma-api-phase07b.zip'
   $expected = 'f086bd5311fb533e8b875c54f89b97e6314664907f2392c95c80f89da995510b'
   if ((Get-FileHash $backend -Algorithm SHA256).Hash -ne $expected) { throw 'Backend package hash changed' }
   az functionapp deployment source config-zip --subscription Luma-MultiCloud --resource-group rg-luma-student-e2luma --name func-luma-student-e2luma --src $backend --build-remote false
   if ($LASTEXITCODE) { throw 'One Deploy failed' }
   $health = Invoke-RestMethod https://func-luma-student-e2luma.azurewebsites.net/v1/health
   if (!$health.ready) { throw 'Wait for the backend to become ready before publishing' }
   ```

4. After approval to publish the frontend **and** to use the existing Static Web Apps deployment token for this single upload, run the supported SWA CLI against the verified archive's contents. The example captures the token directly into the current process environment, passes it only to the upload, and clears it in a finally block. Keep shell tracing and verbose output disabled for this step. Token retrieval and frontend publication were outside Phase 07B. [SWA CLI deployment](https://learn.microsoft.com/en-us/azure/static-web-apps/static-web-apps-cli-deploy)

   ```powershell
   $frontend = 'build/phase07b/luma-frontend-phase07b.zip'
   $expected = 'ae8a4b2891e81d960b0ed5dd104fae49227a190553a90f6a5a50dba213818399'
   if ((Get-FileHash $frontend -Algorithm SHA256).Hash -ne $expected) { throw 'Frontend package hash changed' }
   $publish = Join-Path (Resolve-Path build/phase07b).Path ('swa-' + [guid]::NewGuid().ToString('N'))
   Expand-Archive -LiteralPath $frontend -DestinationPath $publish
   npm.cmd exec --yes --package=@azure/static-web-apps-cli@2.1.0 -- swa --version
   if ($LASTEXITCODE) { throw 'Static Web Apps CLI is unavailable' }
   try {
     $env:SWA_CLI_DEPLOYMENT_TOKEN = az staticwebapp secrets list --subscription Luma-MultiCloud --resource-group rg-luma-student-e2luma --name swa-luma-student-e2luma --query properties.apiKey -o tsv --only-show-errors
     if ($LASTEXITCODE -or !$env:SWA_CLI_DEPLOYMENT_TOKEN) { throw 'Authorized deployment token is unavailable' }
     npm.cmd exec --offline --yes --package=@azure/static-web-apps-cli@2.1.0 -- swa deploy $publish --env production
     if ($LASTEXITCODE) { throw 'Static Web Apps publication failed' }
   } finally {
     Remove-Item Env:SWA_CLI_DEPLOYMENT_TOKEN -ErrorAction SilentlyContinue
   }
   ```

## Bounded acceptance

- Confirm the owner can complete the Microsoft PKCE flow on the published origin. Verify a direct link, the callback, a renewed access token, and logout. Use only guests whose access has been approved.
- Verify health is ready and the private cursor key resolves. Page the gallery twice and exercise a signed-in profile request.
- Upload one synthetic photograph through the approved S3 form. Observe pending or processing followed by ready and open its sanitized derivative. Verify the upload appears on the profile, like and unlike it, and remove the application fixture through the approved cleanup procedure.
- Verify anonymous protected requests and expired, wrong-tenant, wrong-audience, wrong-scope, and workload-shaped tokens are rejected. Test a foreign browser origin and ownership rejection. Keep tokens, private media URLs, and secret values out of evidence.
