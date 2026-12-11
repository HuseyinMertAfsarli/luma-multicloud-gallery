# Luma backend

This is a Python 3.12 Azure Functions v2 HTTP application. The host verifies its own readiness and can construct an Entra validator from public settings. Phase 03 leaves the production repository and storage composition unwired. Full route behavior is exercised in pytest with the real validator, synthetic RSA keys, a deterministic process-local repository, and offline storage adapters. The default host keeps data routes closed with a structured `503` until durable adapters are connected.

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

## Configuration and identity

| Setting | Purpose |
| --- | --- |
| `FUNCTIONS_WORKER_RUNTIME` | `python` for Azure Functions. |
| `LUMA_ENTRA_TENANT_ID` | GUID of a single Microsoft Entra organizational tenant. |
| `LUMA_ENTRA_API_CLIENT_ID` | GUID of the API application, the required v2 token audience. |
| `LUMA_ENTRA_SCOPE` | Delegated API scope name such as `Gallery.Access`, as it appears in `scp`. |
| `LUMA_CORS_ORIGINS` | Comma-separated exact origins. HTTPS origins and HTTP loopback origins are accepted. Omission disables browser cross-origin access. |

The validator uses trusted tenant-specific HTTPS JWKS and accepts RS256 with v2 issuer, audience, tenant, expiration, not-before, and delegated scope validation. It resolves users from the verified tenant and object ID pair. It accepts organizational users with an object in the configured tenant, including guests whose resource-tenant token meets the same checks. Consumer-tenant, v1, app-only, and scope-less tokens are rejected. JWKS keys expire after five minutes. Misses and failures can trigger at most one refresh per 30 seconds per process. No request headers or environment switches activate synthetic authentication. [Entra v2 token claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference)

## API and verification

- Public when ready: health, ready gallery listing, and ready photo detail. Valid optional bearer tokens add the viewer’s like state. An invalid supplied bearer token returns `401`.
- Authenticated: current-user profile, owned photos, liked photos, upload authorization and renewal, owner-only processing status, like, unlike, and owner-only deletion.
- Clients use `{items,nextCursor}` for collections, `{liked,likeCount}` for like writes, and `{error:{code,message,requestId,fields?}}` for handler errors. Route misses outside the supported handlers can receive the Functions host’s own response.
- Liveness says whether the process is up. Readiness also requires persistence, storage, and authentication adapters, so the current host always reports `ready:false`.

```powershell
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .
.\.venv\Scripts\python.exe -m pytest -q
```

The same locked runtime versions are included in the development lock. Production dependencies are in `requirements.txt`. To update the pinned files deliberately, run the uv commands recorded in their headers, then verify with the above checks. Boto3 is a test dependency for offline signature verification. The S3 adapter accepts a preconfigured client, leaving credential acquisition and deployment composition to a later phase.

[OpenAPI](../docs/openapi.json) · [Frontend API contract](../docs/frontend-api-contract.md) · [Backend architecture](../docs/backend-architecture.md) · [DynamoDB access patterns](../docs/dynamodb-access-patterns.md)
