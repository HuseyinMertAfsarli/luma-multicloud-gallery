# Phase 07C production application rollout

The authorized seven-file Phase 07B checkpoint `26800e98c82826dedaf3352db0ea228cd3298b42` was pushed and verified on `origin/main`. It includes the Entra identifier URI ownership correction. Git whitespace and credential-pattern checks passed. Phase 07C changes remain local.

## Production backend

The exact reviewed settings plan `infra/azure/phase07b-production-settings.tfplan`, SHA-256 `5a5cf5d2219eaebfb710b2dce6a6aa90c757f084fb4f92a5fe9f45342f2dd190`, applied once with zero additions, one in-place update, and zero destroys. Its 14 new settings included the versionless `luma-cursor-signing` reference. App Service reported `Resolved` from vault `kv-luma-student-e2luma` using the existing attached user-assigned identity identified by `keyVaultReferenceIdentity`.

Entra-authenticated One Deploy activated the reviewed backend ZIP as deployment `0cda02fb-b78d-4590-88ed-6550612f0bce`. The artifact SHA-256 was `f086bd5311fb533e8b875c54f89b97e6314664907f2392c95c80f89da995510b`. Remote build was disabled, and FTP and SCM basic authentication remained disabled. Azure registered exactly ten HTTP functions and no timers. Live settings show the existing managed identity credential bridge, AWS runtime role, API audience, and `Gallery.Access` scope. Health returned HTTP 200 with `{"status":"ok","ready":true}`. Anonymous requests to `/v1/me`, `/v1/me/photos`, and `/v1/me/likes` returned HTTP 401 `UNAUTHENTICATED`. Public `/v1/photos` returned HTTP 200 with an empty durable gallery.

## Browser publication gates

The reviewed frontend ZIP SHA-256 was `ae8a4b2891e81d960b0ed5dd104fae49227a190553a90f6a5a50dba213818399`. The extracted files were verified against the archive before publication. The single authorized deployment-token retrieval used process memory, and the variable was cleared after the CLI exited. The upload did not start. A token-free dry run reproduced the failure while the CLI searched the repository for configuration and received `EPERM` scanning `backend/.pytest_cache`. Running from the isolated extracted artifact with an explicit config path reached the deployment client without authenticating. The existing Free Static Web App still serves its placeholder, its production environment reports `WaitingForDeployment`, and `/redirect.html` returned HTTP 404.

Production-origin GET requests receive the exact allowed origin from Python. A real preflight returned HTTP 204 with no `Access-Control-Allow-Origin`, no allowed request headers, and no application request ID. The same headerless response occurred on a nonexistent route. OPTIONS without `Access-Control-Request-Method` reached Python and returned the application request ID. Azure CLI showed no Function App platform CORS policy. S3 separately accepted the production origin and rejected an unrelated origin with HTTP 403. [Azure Functions CORS](https://learn.microsoft.com/en-us/azure/azure-functions/functions-how-to-use-azure-function-app-settings#cors)

The unapplied remediation plan `infra/azure/phase07c-azure-browser-cors.tfplan` has SHA-256 `9e94f05d07cca8263215cb6d1233e36ca1e876bf44f95db650124227c72a5009`. It adds the exact HTTPS production origin to the Function App platform CORS configuration with credentialed CORS disabled. It has zero additions, one in-place update, zero destroys, and zero replacements. Four Azure Terraform tests passed, along with formatting and validation.

Real owner sign-in, the browser callback, and the synthetic photo workflow remain pending. Anonymous upload, like, and delete requests returned HTTP 401 `UNAUTHENTICATED`. S3 reported a non-public bucket policy and all four public-access blocks enabled. No test photo was uploaded. The gallery and photo bucket had no live objects to clean up. The generated local PNG remains in the ignored build directory for the eventual acceptance run.

## Infrastructure and costs

Live Terraform checks showed zero drift in Azure hosting against the applied settings, AWS application, AWS federation, and Entra user authentication. The six expected remote state keys were present and no active lock was listed. No Luma custom Azure roles or temporary matching AWS roles were listed. The registered function inventory contained no diagnostic probe. Azure reported USD 0.0018289488 in visible budget actuals and AWS reported USD 0.004. Both monthly limits remain USD 5.

[Production rollout and acceptance commands](../../entra-user-deployment.md)

## Claude Code continuation (2026-12-13)

**Azure browser CORS applied.** The saved plan hash matched `9e94f05d…5009` and showed 0 add, 1 change, 0 destroy (only `siteConfig.cors` on the Function App). It applied once: 0 added, 1 changed, 0 destroyed. Platform CORS now lists only `https://gentle-forest-07922470f.8.azurestaticapps.net` with `supportCredentials=false`. A live preflight (POST, `authorization,content-type`) from that origin returned HTTP 204 with the exact `Access-Control-Allow-Origin`, the requested methods and headers, and no `Allow-Credentials`. An unrelated origin received no CORS headers. Health returned `ready:true`. Anonymous `/v1/me` returned HTTP 401. No state lock existed before the apply.

**Frontend publication blocked.** The ZIP SHA-256 matched `ae8a4b28…8399`. It was extracted to an isolated directory outside the repository. It contains the production Entra client, tenant, API scope, API origin and S3 origin, plus `redirect.html` and `staticwebapp.config.json`. SWA CLI 2.1.0 reached the deployment client in a token-free dry run. The single authorized token retrieval followed, and the token variable was cleared in `finally`. The CLI exited with code 1 and printed no usable error. The environment now reports `Uploading`, the placeholder is still served, and `/redirect.html` returns 404. Real sign-in and the photo workflow are unverified.

## GitHub Actions frontend deployment attempt (2026-12-13)

Checkpoint `eaa2678` pushed (Azure CORS). Manual workflow `frontend-deploy.yml` added at `df7e301` (pinned actions, Ubuntu runner, `npm ci`, lint, Playwright, production build, output verification, `skip_app_build`). Secret `AZURE_STATIC_WEB_APPS_API_TOKEN` was set from the existing SWA token via stdin. Run 49112021541: every build, test and verification step passed. The deploy step failed with `ApiToken is invalid` (the deployment ID was allocated, so the request reached the service). This is the same error that the Windows CLI hid. The SWA authorization policy is `DeploymentToken`. The environment is still `Uploading`, the placeholder is still served, and `/redirect.html` returns 404. The action also warned that `skip_api_build` and `deployment_environment` are not valid inputs; they were removed.

## Token recovery attempts (2026-12-13)

| Attempt | Credential | Result |
|---|---|---|
| Run 49112021541 | Original token, piped by PowerShell | Build and tests passed; `ApiToken is invalid` |
| Run 49116038638 (rerun) | Same token re-set via stdin bytes with no trailing newline (119 bytes) | First attempt failed on a flaky focus assertion in `gallery.spec.ts:72` (deploy not reached); rerun passed tests; `ApiToken is invalid` |
| Run 49116556555 | Token after one `reset-api-key` rotation, set the same way | Build and tests passed; `ApiToken is invalid` |

The failure is therefore not caused by trailing characters or by a stale token. The control plane reports `deploymentAuthPolicy=DeploymentToken`, SKU Free, East US 2, `publicNetworkAccess=Enabled`. The only build, `default`, was created 2026-12-12T12:07Z and reports `Uploading`; it has never reached `Ready`. The production site still serves the placeholder and `/redirect.html` returns 404. No further deployment or rotation was attempted.

## Replacement Static Web App (2026-12-13)

The saved plan `phase07c-replacement-swa.tfplan` (SHA-256 `070ace65…5ca4`, 1 add, 0 change, 0 destroy) applied once. It created `swa-luma-student-e2luma-wus2`: Free SKU, West US 2, `DeploymentToken` policy, hostname `mango-coast-0e3cbd31e.4.azurestaticapps.net`. The unmodified Azure placeholder returns HTTP 200 over HTTPS, and the environment reports `WaitingForDeployment`. Commit `6cc362b` added the `replacement_frontend` code default (so a fresh plan using only the standard production var file shows no changes), the `active_frontend` switch, three tests (7 of 7 pass), `deploy-check/index.html`, and a workflow `artifact` input (`verification` or `luma`). The secret was then set from the new resource's token only, via stdin without a trailing newline.

Run 49117974893 (`artifact=verification`): the `verify-hosting` job executed and `deploy` was skipped, as intended. The deployment action failed with `ApiToken is invalid`, the same error as on the original resource. The new environment stayed `WaitingForDeployment`, so the rejection happens before any upload and cannot be explained by the earlier stuck upload. The token has the normal Static Web Apps format. Failures now span two resources, two regions, three tokens, a Windows CLI and an Ubuntu runner, so the cause is the Static Web Apps deployment service or subscription, not an individual resource, token or client. No further Static Web Apps attempts were made and no cutover plans were generated.

## CloudFront frontend hosting (2026-12-13)

The reviewed plan `infra/frontend/phase07c-frontend-hosting.tfplan` (SHA-256 `c28dd06c…1257`) applied once: 10 added, 0 changed, 0 destroyed. Origin `https://drps8bpm1kvvf.cloudfront.net`, bucket `luma-frontend-d67ec4aa3fed`, distribution `E1YBD53HUM2Z87`. Live checks: distribution `Deployed` and enabled, `PriceClass_100`, default certificate, redirect-to-https, OAC `always`/`sigv4`, all four public-access blocks, AES256, BucketOwnerEnforced, bucket policy scoped to the distribution ARN plus an HTTPS-only deny. The photo bucket's public-access blocks and the other six state keys were unchanged. A fresh plan showed no changes.

The generic page (`deploy-check/index.html`) was published with `LUMA_REQUIRE_REDIRECT=0`. Verification passed: HTTP redirects to HTTPS, HTTPS 200, SPA route returns the index, a missing JavaScript file returns 403 and not HTML, HSTS and CSP present, direct anonymous S3 read returns 403, and the served page hash matches the local file. The Luma application is not published. Sign-in and the photo workflow remain unverified.

The scripts were hardened (fixed bucket and account, no deletion on deploy, unique temporary directory, referenced-asset and content-type checks, read-back of metadata, separate prune script) and pass 15 offline stub tests.

MSAL review: the source uses `loginPopup`/`logoutPopup`, the redirect bridge and `acquireTokenSilent` (with a possible hidden-iframe fallback). The applied CSP (`frame-ancestors 'none'`, DENY, no `frame-src`) would block that fallback, so the correction below is prepared, not applied.

Prepared, unapplied plans (each 0 add, 1 change, 0 destroy):

| Plan | SHA-256 | Change |
|---|---|---|
| `infra/frontend/phase07c-frontend-msal-headers.tfplan` | `31ed6cf2…a4ba` | `aws_cloudfront_response_headers_policy.frontend`: `frame-src` Microsoft login, `frame-ancestors 'self'`, SAMEORIGIN |
| `infra/azure/phase07c-cloudfront-origin.tfplan` | `8e8bca86…8b8b` | `azapi_resource.api`: platform CORS and `LUMA_CORS_ORIGINS` set to the CloudFront origin |
| `infra/proposals/entra/phase07c-cloudfront-redirect.tfplan` | `abb88941…eafc` | `azuread_application.frontend`: SPA redirect URI is the CloudFront `/redirect.html` |
| `infra/aws/phase07c-cloudfront-s3-cors.tfplan` | `c900a8c3…da639` | `aws_s3_bucket_cors_configuration.photos`: allowed origin is the CloudFront origin |

## Production origin cutover and Luma publication (2026-12-13)

Three reviewed plans applied, each 0 added, 1 changed, 0 destroyed: Azure `azapi_resource.api` (platform CORS and `LUMA_CORS_ORIGINS`), Entra `azuread_application.frontend` (SPA redirect URI) and AWS `aws_s3_bucket_cors_configuration.photos`. Live checks: Function App CORS lists only `https://drps8bpm1kvvf.cloudfront.net` with credentials disabled; the preflight from that origin returns it, and a foreign origin gets no CORS headers; health is `ready:true`; the Key Vault reference is `Resolved`. Microsoft Graph shows exactly one SPA redirect URI, `https://drps8bpm1kvvf.cloudfront.net/redirect.html`, and no web or public-client URIs. S3 CORS allows only the CloudFront origin (GET and POST, `Content-Type`, 600 s, ETag and version-id exposed); a foreign origin returns 403; all four public-access blocks remain on.

The CSP header correction `phase07c-frontend-msal-headers.tfplan` was superseded before it was applied. A frame navigation is checked against `frame-src` at every redirect hop, so the silent-renewal iframe needs `'self'` to return to `/redirect.html`. The replacement `phase07c-frontend-msal-headers-v2.tfplan` (SHA-256 `63132f26…1167`, 0 add, 1 change, 0 destroy) sets `frame-src 'self' https://login.microsoftonline.com`, `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`. It is awaiting approval. The live headers still carry the original policy.

The production frontend was built with the genuine `VITE_LUMA_*` values after `npm ci`, lint and 34 Playwright tests passed. The bundle names are identical to the previously reviewed build. The output contains no demo configuration or credential patterns. `scripts/deploy-frontend.sh frontend/dist` published 23 files without deleting anything. All 8 hosting checks pass. `/`, `/profile`, `/redirect.html`, bundles, stylesheet and logo return 200 with correct types. A headless Edge load found the Luma title, sign-in controls, zero demo markers, zero console errors, and a 200 from `https://func-luma-student-e2luma.azurewebsites.net/v1/photos`. Real Microsoft sign-in and the photo workflow are not yet verified.

Durable inputs: the CloudFront origin is now the committed default for `frontend_origin` (Azure, which no longer reads a Static Web App hostname), `frontend_redirect_uri` (Entra) and `browser_origins` (AWS). Fresh plans with only the baseline inputs show no changes for Azure, AWS and Entra. The frontend root shows only the pending v2 header change.
