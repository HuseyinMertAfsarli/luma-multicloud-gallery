# Azure deployment runbook

These commands are for Phase 05B after each applicable approval. The Phase 05A workspace contains no approved live plan.

## Verify the target and prepare the plan

Use the existing approved temporary AWS profile set in `AWS_PROFILE`. Compare the returned account privately to the approved AWS account. Resolve Azure identifiers from the verified CLI session and enter them only in the ignored tfvars file. Confirm available East US 2 Flex quota for up to 20,480 MB of configured app capacity. The portal's Flex Consumption Quota diagnostic opens from an existing Flex app. In an empty subscription, retry the quota check after provider registration and ask Azure support to confirm capacity if it remains unavailable. Inspect Microsoft.Web, Storage, Key Vault and Managed Identity for SKU, name availability and current registration. The owner has approved a separate monthly budget change. Complete that change under its own phase and verify the USD 5 monthly period and alert configuration before planning.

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

With separate approval for provider registration, the owner can run the following commands. Confirm completion before proceeding. Verify a unique six-character suffix for the storage, vault, app and SWA names under the target subscription and region. Verify authorization for the two scoped role assignments and any applicable regional policy.

```powershell
foreach ($namespace in 'Microsoft.Web','Microsoft.Storage','Microsoft.KeyVault','Microsoft.ManagedIdentity') {
    az provider register --namespace $namespace --subscription $sub --wait
    if ($LASTEXITCODE -ne 0) { throw "Registration failed for $namespace" }
}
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
