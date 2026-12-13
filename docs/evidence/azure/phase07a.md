# Phase 07A user authentication preparation

The Phase 06B.3 checkpoint was committed and pushed as `174799e208960e80f5a30ec03fa45dd389d802d7`. The six checkpoint files are documentation and sanitized evidence. Staged credential and whitespace checks passed. No generated artifacts or local inputs were included.

## Live read-only checks

The selected tenant matches the verified workload tenant. The signed-in project operator is an enabled directory Member with Global Administrator, and tenant policy allows app creation. The directory returned zero exact-name matches for Luma Gallery API and Luma Gallery SPA. The workload application remains separate and the managed identity still holds its sole existing `Luma.AwsExchange` assignment. The owner signed in to the tenant through the operator session. The Gallery SPA registration and publication are still pending, so a live Gallery sign-in was outside this phase.

The live Static Web Apps hostname was verified. The backend still returned 200 with `ready:false` on health and 503 `SERVICE_UNAVAILABLE` on photos and profile. The previously verified Linux backend package matched the current application sources and SHA-256 `c9bb21c08765e399e5b96cf988bd414ed9a77d9d49a08f7dd769c8fe62d4750e`.

## Plans

| Saved plan | Add, change, destroy | SHA-256 |
| --- | --- | --- |
| Phase 06B.3 user registration preview | 3, 0, 0 | `510e00816f478437f5738aa1b25851dcc58106290d787a560c46eb2130e2030f` |
| Phase 07A user registration and consent | 6, 0, 0 | `62c28cbd057368af51af44db8f026dd0f1c1e1a8746491cee418dee8238b3624` |
| Phase 06B.3 production S3 CORS preview | 0, 1, 0 | `ee49b49ce607e5c575b03651bd0c7cc29fdf606d1862697a6b57810be31fd416` |

The original user preview contains `azuread_application.api`, `azuread_application.frontend`, and `azuread_application_identifier_uri.api`. It used the site root callback and lacks enterprise applications and consent. The Phase 07A plan adds `azuread_service_principal.api`, `azuread_service_principal.frontend`, and `azuread_service_principal_delegated_permission_grant.gallery` in the same dependency-ordered apply. The two apps are single-tenant, the API accepts v2 tokens, and the SPA requests only delegated `Gallery.Access` from that API. There are no Graph permissions or credentials in the plan. MSAL Browser v5 uses the exact `https://gentle-forest-07922470f.8.azurestaticapps.net/redirect.html` callback. The isolated state key is `entra-user/terraform.tfstate`. Planning left the existing five remote-state keys and no active lock.

The S3 preview changes only `aws_s3_bucket_cors_configuration.photos`. It replaces the localhost origins with the single verified HTTPS frontend origin. The methods, headers, and max age match the existing rule. Both deployment plans remain unapplied.

## Application preparation

The frontend now opens tenant-pinned MSAL PKCE sign-in, renews scoped access tokens, and uses the existing Azure Functions API for lists, details, profile, likes, upload authorization, and status. It posts the original only to the configured regional S3 bucket and keeps demo repositories outside production. The Vite build emits the separate redirect bridge. The existing backend validates the user JWT independently of the workload bridge and rejects the signed workload token shape on user endpoints.

The ignored Azure and frontend input drafts contain verified workload, role, resource and origin values. The real API and SPA client IDs still come from the approved directory deployment. The Azure hosting plan awaits the real API client ID. Its existing identity reference and versionless cursor reference are the intended settings. No credentials were added to Git or settings.

## Verification

| Check | Result |
| --- | --- |
| Backend auth and workload tests | 65 passed, 0 failed, 0 skipped |
| Frontend Playwright | 34 passed, 0 failed, 0 skipped |
| Terraform Entra and Azure configuration tests | 6 passed, 0 failed |
| Frontend lint and builds | Passed. The configured build used synthetic public IDs and emitted the SPA and standalone MSAL bridge with no demo entry. |

The Playwright run exercised the actual MSAL PKCE request against mocked Microsoft endpoints, checked signed-out requests and one-time token renewal, and verified that the original file and delegated bearer token reached only their respective authorized destinations. Git whitespace and credential-pattern checks passed. The Windows sandbox denied the first Vite startup. Running the suite with the existing Edge installation outside that restriction completed the checks.

[Deployment sequence and acceptance checks](../../entra-user-deployment.md)
