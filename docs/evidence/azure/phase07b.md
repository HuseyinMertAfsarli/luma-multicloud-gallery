# Phase 07B production user authentication

The 48-file Phase 07A checkpoint `fad2ade976c56894ca8c11b32aa0169f4149ea64` was pushed to `origin/main` and verified in sync. Both Git whitespace checks and the staged credential-pattern scan passed. The identifier URI ownership correction and this phase's documentation remain local.

## Live Entra verification

The approved plan `infra/proposals/entra/phase07a-entra-user-pkce.tfplan` applied once with 6 additions, 0 changes, and 0 destroys. Its SHA-256 was `62c28cbd057368af51af44db8f026dd0f1c1e1a8746491cee418dee8238b3624`.

| Terraform resource | Verified deployment |
| --- | --- |
| `azuread_application.api` | Luma Gallery API, client ID `3673ea1b-6056-4a33-91b5-8b43e2c75375`, single tenant, v2 access tokens |
| `azuread_application.frontend` | Luma Gallery SPA, client ID `accea436-a542-497d-8f7f-1eca1f930e98`, single tenant |
| `azuread_application_identifier_uri.api` | `api://3673ea1b-6056-4a33-91b5-8b43e2c75375` |
| `azuread_service_principal.api` | API enterprise application |
| `azuread_service_principal.frontend` | SPA enterprise application |
| `azuread_service_principal_delegated_permission_grant.gallery` | `AllPrincipals` consent from the SPA principal to the API principal for exactly `Gallery.Access` |

Microsoft Graph verified the exact `https://gentle-forest-07922470f.8.azurestaticapps.net/redirect.html` SPA callback, the single delegated scope, empty application and service principal credential lists, and the unchanged workload application and managed identity assignment. The first refreshed plan showed duplicate ownership of the identifier URI and proposed removing it. A local lifecycle rule leaves ownership with the separate URI resource. The refreshed plan then reported zero changes. The Entra remote state contained all six resources and its lock history showed successful release with no active lock. [AzureAD provider lifecycle guidance](https://github.com/hashicorp/terraform-provider-azuread/blob/v3.10.0/docs/resources/application_identifier_uri.md)

## Live S3 verification

The approved `infra/aws/phase06b3-next-production-cors.tfplan` applied with 0 additions, 1 change, and 0 destroys. Its SHA-256 was `ee49b49ce607e5c575b03651bd0c7cc29fdf606d1862697a6b57810be31fd416`. The rule replaced both development origins with the exact production Static Web Apps origin, leaving methods, headers, exposed headers, and max age unchanged. A production-origin S3 upload preflight succeeded and an unrelated origin received HTTP 403. All four bucket public-access blocks remained enabled. The AWS plan refreshed against the production CORS input and reported zero changes.

## Reviewed local artifacts

| Artifact | Verification | SHA-256 |
| --- | --- | --- |
| `infra/azure/phase07b-production-settings.tfplan` | 0 additions, 1 in-place update to `azapi_resource.api`, 0 destroys, 0 replacements | `5a5cf5d2219eaebfb710b2dce6a6aa90c757f084fb4f92a5fe9f45342f2dd190` |
| `build/phase07b/luma-api-phase07b.zip` | 2,655 ZIP entries with Unix file metadata, three Linux x86-64 native libraries, Python 3.12 compatible wheel tags, exact source match, and no local settings or diagnostic timers | `f086bd5311fb533e8b875c54f89b97e6314664907f2392c95c80f89da995510b` |
| `build/phase07b/luma-frontend-phase07b.zip` | 24 files from `build/phase07b/frontend`, genuine public IDs, production adapter, dedicated SPA bridge and routing, and no demo repository chunk | `ae8a4b2891e81d960b0ed5dd104fae49227a190553a90f6a5a50dba213818399` |

The Azure plan adds 14 app settings for tenant-pinned Entra JWT validation, durable AWS persistence, managed identity federation, and the versionless `luma-cursor-signing` Key Vault reference. The live AWS trust confirmed the configured issuer path, audience, and subject. The Function App reference identity, exact frontend CORS origin, hosting configuration, and publishing policies remain as configured. The plan is unapplied and both packages are unpublished. Live health reported `ready: false`, `/v1/me` returned HTTP 503, and the target frontend was verified as Free tier.

## Verification and costs

The six targeted Playwright tests passed on Edge, with zero failures or skips in that run. The first attempt passed four tests and failed the two browser cases before launch because the default Playwright Chromium executable was absent. The two focused Entra Terraform tests, Terraform formatting and validation, frontend lint, and the genuine-ID production build passed. Phase 07A's 65 targeted backend, 34 Playwright, and six targeted Terraform results remain the accepted baseline. The private workload probe and 23 AWS integration checks were not repeated.

Both budgets were active at USD 5 monthly. Azure reported USD 0.0018272744 and AWS reported USD 0.004 in visible budget actuals. Service billing and budget data can lag.

Real owner sign-in and the browser-to-cloud photo flow await approval for the Azure settings plan and publication of both packages. Static Web Apps publication also needs approval to use its deployment token for one upload. [Rollout commands and acceptance checks](../../entra-user-deployment.md)
