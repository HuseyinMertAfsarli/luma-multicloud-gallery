# Entra user authentication proposal

The Azure CLI signed-in user is an organizational member of the resource tenant. The tenant authorization policy permits ordinary users to create applications. The read-only check establishes that default policy, while individual role restrictions, B2B invitation approval and admin consent rights still need owner confirmation.

Use two single-tenant `AzureADMyOrg` registrations as outlined under [infra/proposals/entra](../infra/proposals/entra/). The professor and demo users use accounts in this tenant, including approved Entra B2B guests invited to this resource tenant and granted app access. Confirm invitation and consent policy with the owner, then test with a real representative user of each required type. Direct consumer Microsoft accounts and users authenticating only in their home tenant do not satisfy the current tenant-pinned validator. A broader audience model would require explicit scope and a reviewed issuer, tenant and authorization policy.

| Layer | Required configuration |
| --- | --- |
| SPA | MSAL public client, exact generated HTTPS frontend root with trailing slash as SPA redirect URI, authorization code flow with PKCE, public tenant and SPA application IDs |
| API | Separate application, version 2 access tokens, resource URI `api://<api-client-id>`, delegated scope `Gallery.Access`, explicit admin consent for the SPA |
| Verification | Tenant-specific Entra metadata and JWKS, signed token with expected lifetime, `ver=2.0`, `iss=https://login.microsoftonline.com/<tenant-id>/v2.0`, matching `tid`, GUID API client ID as `aud`, and `Gallery.Access` in `scp` |
| Stable user ID | Validated `tid` plus `oid`, including the guest's object identity in the resource tenant |

The backend settings are `LUMA_ENTRA_TENANT_ID`, `LUMA_ENTRA_API_CLIENT_ID` and `LUMA_ENTRA_SCOPE=Gallery.Access`. The SPA requests `api://<api-client-id>/Gallery.Access` for the Functions API. SPA client settings are public, and the SPA sends the resulting API bearer token only to the configured API origin. Keep tokens out of logs, URLs, diagnostics and analytics. The backend verifier already supports the proposed tenant and token model. Test incorrect tenant, audience, missing scope, ID token misuse and expired token before enabling release. Verify application access policy and whether the backend should also enforce an explicit caller application allowlist before exposing data routes.

The Terraform proposal defines the two applications, API URI and delegated scope request. An authorized owner still verifies or creates the enterprise application objects, performs admin consent and assigns users if required. The current production frontend lacks real frontend-to-API and MSAL adapters and remains closed. End-user tokens belong only to the gallery API. Runtime federation and GitHub deploy identities have independent trust.

[Entra access token claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference) · [SPA application registration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-spa-app-registration) · [Entra B2B](https://learn.microsoft.com/en-us/entra/external-id/what-is-b2b)
