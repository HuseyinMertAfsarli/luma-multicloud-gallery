# Phase 07C final cleanup (2026-12-13)

**Static Web Apps removed.** The reviewed plan `phase07c-remove-failed-swa.tfplan` (SHA-256 `d3178a1c…896f`) was applied after restoring the reviewed configuration: 0 added, 0 changed, 2 destroyed (`azapi_resource.frontend`, `azapi_resource.frontend_replacement[0]`). `az staticwebapp list` now returns nothing. The resource group still holds the remaining 5 resources. The backend reports `ready:true`, CloudFront returns 200 and a fresh Azure plan shows no changes (6 of 6 Azure Terraform tests pass). The `AZURE_STATIC_WEB_APPS_API_TOKEN` secret was deleted after confirming that no workflow or script referenced it. `frontend/public/staticwebapp.config.json` was removed, and its test was replaced by tests of the CloudFront artifact (entry points present, no legacy SWA config, no demo photos) and of the CloudFront SPA rewrite function. The deployment script now rejects, instead of silently skipping, an unexpected `staticwebapp.config.json`.

**Eight sample images deleted.** After verifying the AWS account, the bucket `luma-frontend-d67ec4aa3fed` and each key's exact size, these keys were deleted one at a time (no recursion, no wildcards): `photos/braies.jpg`, `espresso`, `fox`, `kyoto`, `namib`, `portrait`, `skogafoss`, `tomar`. Afterwards `photos/` held 0 objects, the 12 hashed assets, `index.html`, `redirect.html` and `luma.svg` were intact, all 8 hosting checks pass, the photo bucket is empty and all 7 remote-state keys remain. A headless browser load of `/`, `/explore` and `/profile` showed no console errors, no demo markers and a 200 from the production API.

## Known acceptance limitations (not tested, not claimed)

- Ownership isolation with a second account.
- Silent token renewal and logout. The owner confirmed sign-in and Profile only.
- Expired signed-URL rejection. Only tampered signatures and path swaps were tested; the 120-second expiry is configured but its rejection was not exercised.

## Phase 08 GA4 deployment (2026-12-13)

The approved plan `phase08-ga4-csp.tfplan` (SHA-256 `59819890…7e7`) applied once: 0 added, 1 changed, 0 destroyed, response headers policy only. The live CSP now includes the three Google hosts above and still includes `frame-src 'self' https://login.microsoftonline.com`, `frame-ancestors 'self'` and the Microsoft `connect-src`. Review of the implementation found and fixed: re-accepting after withdrawal now clears the disable flag; two instances (StrictMode) cannot load the tag twice; tests use the isolated ID `G-TESTAB1234` with all Google requests intercepted; and the consent text no longer calls collection anonymous. Live testing then showed that Google's automatic `page_view` ignores configured page parameters and sends the real URL and title, so the tag was moved into the isolated frame. See [analytics](../../analytics.md). Real events from the owner's actions are not yet confirmed in GA4.
