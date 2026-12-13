# Luma backend

This is a Python 3.12 Azure Functions v2 HTTP application. The default host keeps data routes closed with a structured `503` until Entra and durable AWS settings are supplied. Pytest exercises the real JWT validator with synthetic RSA keys, the reference repository, the DynamoDB adapter against DynamoDB Local, and S3 signing and version-aware test clients.

## Start locally

Use Python 3.12 and Azure Functions Core Tools 4. From the repository root in PowerShell:

```powershell
Set-Location .\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
$env:VIRTUAL_ENV = (Resolve-Path .\.venv).Path
$env:Path = "$env:VIRTUAL_ENV\Scripts;$env:Path"
$env:FUNCTIONS_WORKER_RUNTIME = 'python'
$env:FUNCTIONS_CORE_TOOLS_TELEMETRY_OPTOUT = '1'
func.cmd start --port 7071
```

In a second shell, `curl.exe -i http://localhost:7071/v1/health` should return HTTP 200 with `{"status":"ok","ready":false}`. A request to `/v1/photos` or `/v1/me` should return the JSON service-unavailable envelope with HTTP 503. Core Tools 4.17.0 reported an unhealthy `AzureWebJobsStorage` check during this HTTP-only smoke test. The routes still responded with the expected statuses. For features that need Functions host storage, use a local Azurite instance during development. Use `local.settings.example.json` as a template if you need local settings. Keep `local.settings.json` out of source control.

## Production smoke checks

After a deployment, request `/v1/health` and require HTTP 200 with `ready: true`. An anonymous request to `/v1/me` must return HTTP 401 with `UNAUTHENTICATED`.

## Configuration and identity

| Setting | Purpose |
| --- | --- |
| `FUNCTIONS_WORKER_RUNTIME` | `python` for Azure Functions. |
| `LUMA_ENTRA_TENANT_ID` | GUID of a single Microsoft Entra organizational tenant. |
| `LUMA_ENTRA_API_CLIENT_ID` | GUID of the API application, the required v2 token audience. |
| `LUMA_ENTRA_SCOPE` | Delegated API scope name such as `Gallery.Access`, as it appears in `scp`. |
| `LUMA_CORS_ORIGINS` | Comma-separated exact origins. HTTPS origins and HTTP loopback origins are accepted. Omission disables browser cross-origin access. |
| `LUMA_PERSISTENCE` | Set to `aws` only with a verified production deployment. |
| `LUMA_AWS_REGION` | Required region, `eu-north-1`. |
| `LUMA_DYNAMO_TABLE` | Approved DynamoDB table name. |
| `LUMA_PHOTO_BUCKET` | Approved private S3 photo bucket. |
| `LUMA_AWS_ROLE_ARN` | Future federated runtime role. |
| `LUMA_AWS_CREDENTIAL_SOURCE` | Production requires `azure_managed_identity`. |
| `LUMA_AZURE_MI_CLIENT_ID`, `LUMA_AZURE_MI_PRINCIPAL_ID` | The attached identity's client ID and principal object ID. |
| `LUMA_AWS_WORKLOAD_AUDIENCE`, `LUMA_AWS_WORKLOAD_SUBJECT` | The dedicated workload resource URI and exact verified subject. |
| `LUMA_AWS_TOKEN_FILE` | Explicit rotating token file for local adapter tooling using `LUMA_AWS_CREDENTIAL_SOURCE=token_file`. The production Functions host uses managed identity. |
| `LUMA_CURSOR_SECRET` | Resolved cursor-signing key. Use the versionless Key Vault reference in Azure. |

The managed identity endpoint and header come from Azure's platform environment. Complete workload and end-user identity verification before enabling production settings. [Federation](../docs/azure-aws-federation.md) · [Cursor secret lifecycle](../docs/azure-secret-management.md)

The validator uses trusted tenant-specific HTTPS JWKS and accepts RS256 with v2 issuer, audience, tenant, expiration, not-before, and delegated scope validation. It resolves users from the verified tenant and object ID pair. It accepts organizational users with an object in the configured tenant, including guests whose resource-tenant token meets the same checks. Consumer-tenant, v1, app-only, and scope-less tokens are rejected. JWKS keys expire after five minutes. Misses and failures can trigger at most one refresh per 30 seconds per process. No request headers or environment switches activate synthetic authentication. [Entra v2 token claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference)

## API and verification

- Public when ready: health, ready gallery listing, and ready photo detail. Valid optional bearer tokens add the viewer’s like state. An invalid supplied bearer token returns `401`.
- Authenticated: current-user profile, owned photos, liked photos, upload authorization and renewal, owner-only processing status, like, unlike, and owner-only deletion.
- Clients use `{items,nextCursor}` for collections, `{liked,likeCount}` for like writes, and `{error:{code,message,requestId,fields?}}` for handler errors. Route misses outside the supported handlers can receive the Functions host’s own response.
- Liveness says whether the process is up. Readiness reflects successful adapter configuration. Missing settings leave the host unready. The liveness endpoint performs no network probe of the configured identity, storage or database.

```powershell
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .
.\.venv\Scripts\python.exe -m pytest -q
```

For durable integration tests, extract [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html), install Java 17 or newer, and set `LUMA_DYNAMODB_LOCAL_DIR` to the directory containing its JAR and libraries. Rerun pytest. The fixture starts an isolated in-memory emulator on a temporary loopback port with telemetry disabled. The emulator-backed cases skip when the directory is omitted. The tests generate synthetic keys and never contact cloud storage.

The same locked runtime versions are included in the development lock. Production dependencies in `requirements.txt` include Boto3. To change pins, rerun the uv commands recorded in the lockfile headers and repeat verification. Production uses only the explicitly configured web-identity credential provider. Federation and credential refresh against AWS still require live verification after deployment approval.

[OpenAPI](../docs/openapi.json) · [Frontend API contract](../docs/frontend-api-contract.md) · [Backend architecture](../docs/backend-architecture.md) · [DynamoDB access patterns](../docs/dynamodb-access-patterns.md)
