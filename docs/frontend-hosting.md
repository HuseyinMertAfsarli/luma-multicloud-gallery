# Frontend hosting: private S3 and CloudFront

Azure Static Web Apps rejected every deployment token on two separate resources (`ApiToken is invalid`), so the frontend moves to AWS. The Azure backend, Entra authentication, Key Vault, managed identity, workload federation, DynamoDB, photo bucket and Lambda are unchanged.

## Architecture

Terraform root: `infra/frontend` (remote state key `frontend/terraform.tfstate`, S3 native locking).

- Dedicated private bucket `luma-frontend-d67ec4aa3fed` (eu-north-1): four public-access blocks, BucketOwnerEnforced, SSE-S3, HTTPS-only policy, multipart cleanup. It is separate from the photo and state buckets, and the variable validation refuses either name.
- CloudFront with Origin Access Control (SigV4, always signed). The bucket policy allows `s3:GetObject` only to `cloudfront.amazonaws.com` when `AWS:SourceArn` is this distribution.
- Default `*.cloudfront.net` certificate, HTTP-to-HTTPS redirect, HTTP/2 and HTTP/3, `PriceClass_100`, default root object `index.html`. The default certificate does not allow choosing a minimum TLS version.
- SPA routing: a CloudFront Function rewrites only extensionless paths to `/index.html`. `redirect.html`, assets and images pass through, and there is no catch-all error page, so a missing bundle is an error and not HTML.
- Caching: `/assets/*` (content-hashed) uses `Managed-CachingOptimized` and `immutable` headers. Everything else uses `Managed-CachingDisabled`, so a deployment is visible immediately and no invalidation is needed.
- Security headers via a response headers policy: CSP with exact origins (self, the Azure API, the S3 photo origin and `login.microsoftonline.com`, no wildcards, no `unsafe-eval`), HSTS, `nosniff`, referrer policy.
- MSAL compatibility: the source uses `loginPopup`/`logoutPopup` with the `redirect-bridge` page and `acquireTokenSilent`, which MSAL 5 can fall back to a hidden iframe on `login.microsoftonline.com` that returns to `/redirect.html`. The applied policy used `frame-ancestors 'none'`, `X-Frame-Options: DENY` and no `frame-src`, which would block that renewal path. The reviewed correction (`phase07c-frontend-msal-headers.tfplan`) sets `frame-src https://login.microsoftonline.com`, `frame-ancestors 'self'` and `SAMEORIGIN`. No COOP header is set, because popups need `window.opener` semantics.
- Later GA4 (not enabled): add `script-src https://www.googletagmanager.com`, `connect-src https://www.google-analytics.com https://region1.google-analytics.com https://www.googletagmanager.com` and `img-src https://www.google-analytics.com`, plus any regional endpoint GA4 reports for the property. Do not use wildcards; send no tokens or media URLs.
- Not used: Lambda@Edge, WAF, custom domain, Route 53, flat-rate plan.

## Eligibility and cost (checked 2026-12-13)

- The account `390625802072` is in AWS Organization `o-d0946734ac`, on the AWS Free plan (`ACTIVE`, USD 176.67 credits left, plan expires 2027-05-20).
- The policy simulator allows CloudFront and S3 actions with an `AllowedByOrganizations` decision. The context-free `s3:CreateBucket` simulation reported an explicit deny; with `aws:RequestedRegion=eu-north-1` it is allowed (the earlier buckets exist). The real test is the apply.
- Distributions created by Terraform use CloudFront pay-as-you-go pricing. Its Free Tier (1 TB transfer and 10 million requests per month) is separate from the CloudFront flat-rate Free plan (1M requests, 100 GB) that has to be selected as a plan subscription. AWS documentation conflicts on whether Free Tier accounts can use flat-rate plans; this project does not use them and does not change the account plan.
- Estimate for a demo: S3 below 5 MB (cents or less), a few thousand requests and under 1 GB of transfer are inside the free tier, and a CloudFront Function is inside its free invocations. Expect USD 0.00 to USD 0.05 per month, well under the USD 5 budget. No invalidations are billed.

## Publishing

```
scripts/deploy-frontend.sh frontend/dist                      # production: requires index.html and redirect.html
LUMA_REQUIRE_REDIRECT=0 scripts/deploy-frontend.sh deploy-check   # generic verification page only
scripts/verify-frontend-hosting.sh https://DISTRIBUTION.cloudfront.net [expected-index-file]
scripts/prune-frontend-assets.sh frontend/dist [--apply]      # separate cleanup, dry run by default
bash scripts/tests/test-frontend-scripts.sh                   # offline stub tests
```

The bucket and AWS account are constants in the scripts, so any other bucket or account fails closed. Deployment never deletes. Upload order is `assets/`, other static files, `redirect.html`, then `index.html`. Every file needs a known content type, every local asset referenced by the HTML must exist, any failed upload stops publication, and each key's content type and cache control are read back. Stale hashed assets stay until the separate prune script is run, which keeps anything referenced by the live HTML. The verification script checks the HTTPS redirect, index, `redirect.html` (production), SPA fallback, a missing asset (an error, not HTML), headers, anonymous direct S3 access (403) and, for the generic page, an exact hash.

## GitHub Actions (prepared, not yet usable)

`.github/workflows/frontend-deploy.yml` keeps the lint, Playwright, build and artifact checks, and publishes with `aws-actions/configure-aws-credentials` using OIDC. It stays manually dispatched until the role is verified. It needs, not yet created, an IAM role and two repository variables (not secrets): `AWS_FRONTEND_DEPLOY_ROLE_ARN` and `FRONTEND_ORIGIN`.

Role trust: provider `token.actions.githubusercontent.com`, audience `sts.amazonaws.com`, subject `repo:HuseyinMertAfsarli/luma-multicloud-gallery:ref:refs/heads/main`.

Role permissions (nothing else):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::luma-frontend-d67ec4aa3fed" },
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject"], "Resource": "arn:aws:s3:::luma-frontend-d67ec4aa3fed/*" }
  ]
}
```

`s3:GetObject` is required because the deploy script reads back each uploaded key with `HeadObject` and verifies its metadata. Deletion is deliberately absent: `scripts/prune-frontend-assets.sh` is a separate manual operation (it would need `s3:DeleteObject` on `assets/*` only, granted to an operator, not to the pipeline). No access to the photo bucket, DynamoDB, state or Terraform. Add `cloudfront:CreateInvalidation` on the distribution ARN only if the optional invalidation is used. This is the frontend slice of the Phase 09 OIDC work; the OIDC role for infrastructure deployment is separate. The Azure SWA deployment secret and action are no longer used.

## Hostname migration (completed 2026-12-13)

The production origin is `https://drps8bpm1kvvf.cloudfront.net`. It is a committed, non-secret default in every root, so an omitted ignored tfvars file cannot revert it: `frontend_origin` in `infra/azure` (Function App platform CORS and `LUMA_CORS_ORIGINS`, no Static Web App dependency), `frontend_redirect_uri` in `infra/proposals/entra` (the single SPA redirect URI), and `browser_origins` in `infra/aws` (photo bucket CORS). Local development must override `browser_origins` explicitly. The ignored local `build/phase07b/aws-cors.tfvars.json` now holds the same origin.

## Removing the failed Static Web Apps (separate approval)

After acceptance: remove `azapi_resource.frontend` and `azapi_resource.frontend_replacement` (and the `replacement_frontend` variable and the `frontend_origin` fallback) in a reviewed plan expected to show exactly two destroys. Then delete the `AZURE_STATIC_WEB_APPS_API_TOKEN` secret, keeping historical evidence files unchanged. The resource group and backend stay.

## Obsolete sample photographs (cleanup proposal, not executed)

The production build no longer contains `photos/` (a `vite.config.ts` plugin removes `dist/photos`, and a Playwright test asserts it). The eight sample JPEGs published earlier remain in the frontend bucket and are not referenced by any production bundle. The exact allowlist, 1,911,975 bytes in total, is:

`photos/braies.jpg`, `photos/espresso.jpg`, `photos/fox.jpg`, `photos/kyoto.jpg`, `photos/namib.jpg`, `photos/portrait.jpg`, `photos/skogafoss.jpg`, `photos/tomar.jpg`

The frontend bucket is not versioned, so deletion is physical. Proposed commands (approval required; they touch only these keys of `luma-frontend-d67ec4aa3fed`, never the photo bucket):

```
for f in braies espresso fox kyoto namib portrait skogafoss tomar; do aws s3api head-object --bucket luma-frontend-d67ec4aa3fed --key photos/$f.jpg --query ContentLength --output text; done
for f in braies espresso fox kyoto namib portrait skogafoss tomar; do aws s3api delete-object --bucket luma-frontend-d67ec4aa3fed --key photos/$f.jpg; done
```

This is separate from `scripts/prune-frontend-assets.sh`, which handles only stale `assets/` files.
