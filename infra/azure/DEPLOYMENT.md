# Azure deployment runbook

The Phase 05B.1 plan has been saved and reviewed, and Phase 05B.2 provider-level ARM validation passed. Use the [final deployment gate](../../docs/azure-phase05b2.md) for the exact SHA-256, action counts and pending approvals.

## Verify the target and prepare the plan

Use the existing approved temporary AWS profile set in `AWS_PROFILE`. Compare the returned account privately to the approved AWS account. Resolve Azure identifiers from the verified CLI session and enter them only in the ignored tfvars file. The Flex quota diagnostic opens from an existing Flex app. The App Service usage API did not report an FC1/Flex meter. Resolve the quota through a supported subscription-specific check or obtain explicit acceptance of one bounded attempt with the residual capacity risk. Verify course coverage or approval of the metered Storage and Key Vault operations before applying. The four providers and subscription-wide USD 5 monthly budget were verified in both Phase 05B.1 and Phase 05B.2.

```powershell
git status --short --branch
$approved = az account show --subscription Luma-MultiCloud -o json | ConvertFrom-Json
if ($approved.state -ne 'Enabled' -or $approved.name -ne 'Luma-MultiCloud') { throw 'Unexpected Azure subscription' }
$sub = $approved.id
if (-not $env:AWS_PROFILE) { throw 'Select the approved temporary AWS profile first' }
aws sts get-caller-identity --profile $env:AWS_PROFILE --region eu-north-1 --query Account --output text
if ($LASTEXITCODE -ne 0) { throw 'AWS identity verification failed' }
az functionapp list-flexconsumption-locations --subscription $sub --output table
az functionapp list-flexconsumption-runtimes --location eastus2 --runtime python --subscription $sub --output table
foreach ($namespace in 'Microsoft.Web','Microsoft.Storage','Microsoft.KeyVault','Microsoft.ManagedIdentity') {
    az provider show --namespace $namespace --subscription $sub --query registrationState --output tsv
}
```

The following plan preparation commands document the process for a replacement plan if it is separately requested. The existing reviewed plan uses suffix `e2luma`. Verify name availability, authorization for the two scoped role assignments and any applicable regional policy.

```powershell
if (-not (Test-Path infra/azure/azure.backend.hcl)) {
    Copy-Item infra/azure/backend.hcl.example infra/azure/azure.backend.hcl
}
if (-not (Test-Path infra/azure/terraform.tfvars)) {
    Copy-Item infra/azure/terraform.tfvars.example infra/azure/terraform.tfvars
}
# Edit the new ignored tfvars with $approved.id, $approved.tenantId and the checked suffix.
terraform '-chdir=infra/azure' init -reconfigure -lockfile=readonly '-backend-config=azure.backend.hcl'
if ($LASTEXITCODE -ne 0) { throw 'Azure backend initialization failed' }
terraform '-chdir=infra/azure' validate
if ($LASTEXITCODE -ne 0) { throw 'Azure configuration validation failed' }
terraform '-chdir=infra/azure' plan -input=false '-out=azure.tfplan'
if ($LASTEXITCODE -ne 0) { throw 'No new Azure plan is available for review' }
terraform '-chdir=infra/azure' show -no-color azure.tfplan
if ($LASTEXITCODE -ne 0) { throw 'Saved plan could not be inspected' }
Get-FileHash infra/azure/azure.tfplan -Algorithm SHA256
```

Stop after review. Share only the hash and sanitized resource summary. The plan must target the verified subscription, tenant, state key and region with the expected resource and role scopes. Obtain explicit approval of this exact SHA-256 and action counts before any apply. In that approved phase, verify the hash again and use `terraform '-chdir=infra/azure' apply -input=false azure.tfplan`. Confirm remote state under the Azure prefix and absence of an orphan lock.

## Recover from a partial apply

If a later approved apply fails, stop after that attempt. Record the failed address, Azure error code and correlation ID, and whether any resources completed. Keep the Azure remote state and version history intact. After the process exits, check the Azure lock, list Terraform state addresses and compare them with the live resources in the dedicated Azure resource group. Check the two intended scoped role assignments separately and identify any Azure resource that succeeded without being recorded in state.

Resolve the provider, capacity or permission issue before requesting a follow-up plan. Any import, state repair, new plan or cleanup requires its own review and applicable approval. An apply that changed state can invalidate the original plan. Preserve the same resource names and SKUs when reconciling a capacity failure, unless a separately approved decision changes them. Keep the AWS application and bootstrap state outside the recovery.

## Package and verify the API

Run the following from the repository root using CPython 3.12 with pip. In CI, select a reviewed Python and pip version. The builder reads pinned requirements, installs Linux x86-64 binary wheels, and packages only the app, host and pinned requirements at the ZIP root plus dependencies under `.python_packages/lib/site-packages`. It excludes local settings, tests and local environments. The dependency pins do not enforce wheel hashes. Keep the ZIP and any build logs containing environment details outside Git.

```powershell
python backend/build_azure_package.py build/luma-api.zip
Get-FileHash build/luma-api.zip -Algorithm SHA256
```

After separate code deployment authorization, use an Azure RBAC-authenticated deployment with One Deploy on Flex. For an operator smoke deployment, use:

```powershell
$group = terraform '-chdir=infra/azure' output -raw resource_group
$app = terraform '-chdir=infra/azure' output -raw function_name
$apiOrigin = terraform '-chdir=infra/azure' output -raw api_origin
az functionapp deployment source config-zip --subscription $sub --resource-group $group --name $app --src build/luma-api.zip --build-remote false
curl.exe -i "$apiOrigin/v1/health"
curl.exe -i "$apiOrigin/v1/photos"
```

Expect HTTP 200 with `{"status":"ok","ready":false}` for liveness after code deployment, and HTTP 503 on data routes while dependencies are absent. The empty host route prefix keeps the OpenAPI paths at `/v1/*`. Health reflects local service composition. Verify remote AWS connectivity separately with signed-in requests and a bounded AWS operation in the later integration phase. Validate package start-up and cold latency at 512 MB before any production cutover.

When integration is separately approved, provision a generated high-entropy cursor key of at least 32 bytes inside Key Vault through an owner-authorized secret writer. Use a secret value file with `az keyvault secret set --vault-name <vault> --name luma-cursor-signing --file <protected-file> --output none` or an equivalent approved workflow. Protect the temporary value file and remove it after verifying the write. Store only the versionless reference from `cursor_secret_reference` as `LUMA_CURSOR_SECRET` in approved Terraform-managed app settings. The platform resolves it using the Function App's managed identity. Keep the value out of arguments, state and source control.

Enable durable configuration only after the live Entra and workload checks. The existing backend expects `LUMA_PERSISTENCE=aws`, `LUMA_AWS_REGION=eu-north-1`, `LUMA_DYNAMO_TABLE`, `LUMA_PHOTO_BUCKET`, `LUMA_AWS_ROLE_ARN`, `LUMA_AWS_TOKEN_FILE`, `LUMA_CURSOR_SECRET` and the Entra settings documented in the [user authentication proposal](../../docs/entra-authentication.md). The Azure managed identity bridge must replace or explicitly supply the rotating-token-file boundary in a later phase. Validate app settings without emitting secret values and confirm the reference resolves before enabling the AWS and Entra switches.

For GitHub Actions, use a separate Azure GitHub OIDC deployment identity with repository, branch or protected environment restrictions and Website Contributor scoped to this app. Use `azure/login` and `Azure/functions-action` with the artifact, `sku: flexconsumption` and remote build off. The Azure workload identity uses separate credentials and role scopes. Leave FTP and SCM publish profile authentication disabled.

## Deploy the frontend later

Use the actual generated `frontend_origin` and `api_origin` outputs. Build with `npm ci` and `npm run build` in `frontend/`, setting `VITE_LUMA_MODE=production`, `VITE_LUMA_API_ORIGIN` to the HTTPS API origin, and the public `VITE_LUMA_ENTRA_TENANT_ID`, `VITE_LUMA_ENTRA_CLIENT_ID` and `VITE_LUMA_API_SCOPE` only after the Entra registrations exist. Vite compiles them into public JavaScript. Demo remains a local development option and the current production bundle stays closed until real adapters land.

Deploy `frontend/dist` with the supported SWA action using `app_location: frontend/dist`, `api_location: ""`, `output_location: ""` and `skip_app_build: true`. Link the authorized repository in the SWA deployment flow. Prefer its supported GitHub authorization policy where practical. Microsoft also documents a deployment-token policy and workflow examples that still reference the Azure deployment token. Confirm the specific selected workflow's authentication path, including any platform-provisioned GitHub secret, before enabling it. ARM OIDC login to Functions alone does not authorize the SWA upload action. No repository connection, deployment token, secret or workflow is created in 05A.

Test deep links such as `/photos/<id>`, asset 404s, a rejected foreign CORS origin and the exact HTTPS SWA origin. The API emits CORS from the application using `LUMA_CORS_ORIGINS`. Keep the platform CORS layer unused for this API. A separate approved AWS plan must set the S3 photo bucket's upload CORS origin to this exact HTTPS origin before browser uploads. Keep AWS bootstrap, state and signing settings intact.

[One Deploy and Flex](https://learn.microsoft.com/en-us/azure/azure-functions/functions-deployment-technologies) · [Functions GitHub Actions and OIDC](https://learn.microsoft.com/en-us/azure/azure-functions/functions-how-to-github-actions) · [Static Web Apps deployment authentication](https://learn.microsoft.com/en-us/azure/static-web-apps/build-configuration)
