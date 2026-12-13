# Azure deployment runbook

Phase 05B.3 used the approved East US 2 plan once and deployed the verified Linux backend package. The [deployment evidence](../../docs/evidence/azure/phase05b3.md) records live hostnames, smoke-test results, security controls and the case-only Terraform drift. The original plan and approval are historical. Review and approve any future infrastructure change against the current Azure state.

Phase 06A verified a live no-change plan after normalizing only the `serverFarms` path segment to Azure's returned `serverfarms` spelling. Phase 06B deployed the workload audience and AWS role and created the cursor secret. The original fail-closed package remains the backend baseline. Production settings, end-user authentication and the backend rollout require separate approval. [Phase 06A evidence](../../docs/evidence/azure/phase06a.md) · [Phase 06B.3 evidence](../../docs/evidence/azure/phase06b3.md)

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

The following commands document preparation for a separately requested follow-up plan. The deployed stack uses suffix `e2luma`. Verify the current resources, applicable policy, any new name availability and any planned role assignment changes.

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

The initial backend deployment used the verified Linux ZIP with Azure CLI One Deploy, Microsoft Entra authentication and remote build disabled. Both basic publishing policies were verified disabled before and after the upload. After authorization for a future code deployment, the operator procedure is:

```powershell
$group = terraform '-chdir=infra/azure' output -raw resource_group
$app = terraform '-chdir=infra/azure' output -raw function_name
$apiOrigin = terraform '-chdir=infra/azure' output -raw api_origin
az functionapp deployment source config-zip --subscription $sub --resource-group $group --name $app --src build/luma-api.zip --build-remote false
curl.exe -i "$apiOrigin/v1/health"
curl.exe -i "$apiOrigin/v1/photos"
```

Expect HTTP 200 with `{"status":"ok","ready":false}` for liveness after code deployment, and HTTP 503 on data routes while dependencies are absent. The empty host route prefix keeps the OpenAPI paths at `/v1/*`. Health reflects local service composition. Verify remote AWS connectivity separately with signed-in requests and a bounded AWS operation in the later integration phase. Validate package start-up and cold latency at 512 MB before any production cutover.

The cursor key already exists in Key Vault. The pending Phase 07B plan sets `LUMA_CURSOR_SECRET` to the versionless reference using the existing `keyVaultReferenceIdentity`. The plan updates only the Function App settings and requires separate hash-specific approval. The Phase 07B rollout uses the checked Linux package and verifies the reference through the App Service status API before deploying code. [Exact production rollout commands](../../docs/entra-user-deployment.md) · [Cursor secret lifecycle](../../docs/azure-secret-management.md)

Enable durable configuration only after the live workload, vault and Entra checks. Supply the verified `production_integration` object in a separately reviewed Azure plan. Terraform sets `LUMA_AWS_CREDENTIAL_SOURCE=azure_managed_identity`, the selected identity IDs, the exact workload audience and subject, and the versionless cursor reference. Keep the durable application disabled until its prerequisites are verified. [Federation sequence](../../docs/azure-aws-federation.md) · [Cursor secret lifecycle](../../docs/azure-secret-management.md)

## Production integration sequence

1. Review the separate end-user Entra plan for the live Static Web Apps `/redirect.html` URI. The single-tenant API uses the delegated v2 `Gallery.Access` scope. The saved plan orders the registrations before their service principals and the exact delegated consent. [Entra rollout and acceptance](../../docs/entra-user-deployment.md)
2. After the genuine API client ID exists, combine it with the verified AWS role, table and bucket, workload audience and subject, and the short `Gallery.Access` scope in `production_integration`. Save a reviewed Azure hosting plan for the Function App settings only. Verify `keyVaultReferenceIdentity` selects the deployed user-assigned identity and `LUMA_CURSOR_SECRET` contains the versionless reference.
3. After separate authorization, apply the settings and publish a hash-reviewed production backend ZIP. Verify reference resolution, authenticated pagination, valid and invalid Entra token behavior, and fail-closed responses. Leave the Phase 05B.3 archive available for rollback.
4. Review the S3 CORS change for the exact production frontend origin. The API already derives its CORS origin from the live Static Web Apps hostname. Validate production-origin and foreign-origin preflight behavior after separately approving and applying S3 CORS.
5. Build the production frontend using the actual API origin, tenant, SPA client ID, and fully qualified API scope URI. Publish and verify end-to-end login and private media only after the backend and exact browser origins are ready.

For GitHub Actions, use a separate Azure GitHub OIDC deployment identity with repository, branch or protected environment restrictions and Website Contributor scoped to this app. Use `azure/login` and `Azure/functions-action` with the artifact, `sku: flexconsumption` and remote build off. The Azure workload identity uses separate credentials and role scopes. Leave FTP and SCM publish profile authentication disabled.

## Deploy the frontend later

Use the actual generated `frontend_origin` and `api_origin` outputs. Build with `npm ci` and `npm run build` in `frontend/`, setting `VITE_LUMA_MODE=production`, `VITE_LUMA_API_ORIGIN` to the HTTPS API origin, and the public `VITE_LUMA_ENTRA_TENANT_ID`, `VITE_LUMA_ENTRA_CLIENT_ID` and `VITE_LUMA_API_SCOPE` only after the Entra registrations exist. Vite compiles them into public JavaScript. Demo remains a local development option and the current production bundle stays closed until real adapters land.

Deploy `frontend/dist` with the supported SWA action using `app_location: frontend/dist`, `api_location: ""`, `output_location: ""` and `skip_app_build: true`. Link the authorized repository in the SWA deployment flow. Prefer its supported GitHub authorization policy where practical. Microsoft also documents a deployment-token policy and workflow examples that still reference the Azure deployment token. Confirm the specific selected workflow's authentication path, including any platform-provisioned GitHub secret, before enabling it. ARM OIDC login to Functions alone does not authorize the SWA upload action. No repository connection, deployment token, secret or workflow is created in 05A.

Test deep links such as `/photos/<id>`, asset 404s, a rejected foreign CORS origin and the exact HTTPS SWA origin. The API emits CORS from the application using `LUMA_CORS_ORIGINS`. Keep the platform CORS layer unused for this API. A separate approved AWS plan must set the S3 photo bucket's upload CORS origin to this exact HTTPS origin before browser uploads. Keep AWS bootstrap, state and signing settings intact.

[One Deploy and Flex](https://learn.microsoft.com/en-us/azure/azure-functions/functions-deployment-technologies) · [Functions GitHub Actions and OIDC](https://learn.microsoft.com/en-us/azure/azure-functions/functions-how-to-github-actions) · [Static Web Apps deployment authentication](https://learn.microsoft.com/en-us/azure/static-web-apps/build-configuration)

## Replacement Static Web App (Phase 07C)

The original `swa-luma-student-e2luma` rejected every deployment token (`ApiToken is invalid`) and its `default` build is stuck in `Uploading`. A second Free Static Web App, `swa-luma-student-e2luma-wus2` (West US 2), is declared by the `replacement_frontend` variable, whose code default keeps it in every plan even when ignored `*.tfvars` files are omitted. `active_frontend` stays `current` until the replacement is verified; set it to `replacement` to move Function App CORS and `LUMA_CORS_ORIGINS` to the single new origin. Publication is verified first with the generic page in `deploy-check/` (`gh workflow run frontend-deploy.yml -f artifact=verification`), then with `-f artifact=luma`. The `AZURE_STATIC_WEB_APPS_API_TOKEN` secret must hold the token of the resource being published.
