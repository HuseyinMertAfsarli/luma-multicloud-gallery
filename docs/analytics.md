# Google Analytics 4

Property and web stream `Luma Production` (stream ID 16541123904) for `https://drps8bpm1kvvf.cloudfront.net`. The public measurement ID `G-5FKJ9JLSWV` is supplied as `VITE_LUMA_GA_MEASUREMENT_ID`: it is set in `.github/workflows/frontend-deploy.yml` for CI builds and must be exported for local production builds. It is not a credential.

## Behavior

- Disabled in the local demo, when the ID is missing or malformed, and until the visitor accepts the analytics banner. The choice is stored in `localStorage` (`luma.analytics.consent`), can be changed from the footer link, and a browser Do Not Track or Global Privacy Control signal keeps analytics off.
- On acceptance the adapter (`src/analytics/ga4.ts`) sets all four Google consent signals to denied, grants only `analytics_storage`, and configures GA4 with `send_page_view: false`, `allow_google_signals: false` and `allow_ad_personalization_signals: false`. Only then is `gtag.js` loaded.
- Only these events exist: `photo_upload_completed`, `photo_like`, `photo_unlike`, `photo_view` (no parameters) and `category_filter` (one parameter, `category`, from the fixed category list or `All`). Each is sent only after the real action succeeded (upload published and ready, like or unlike saved, photo loaded, filter changed). Identical events inside 750 ms are dropped, and `photo_view` is additionally guarded per photo at the call site.
- Every event carries a sanitized `page_location` (route template such as `/photos/:id`, no query, hash or identifier), a generic `page_title`, and an empty `page_referrer`. The redirect bridge page never loads analytics.
- Nothing is sent about names, email addresses, user or photo IDs, captions, tokens, signed URLs or authentication callbacks. All failures (blocked script, blocked storage, ad blockers) are swallowed.

## Property settings to apply in the GA4 admin (manual)

Turn off Enhanced measurement items that Luma does not need (scrolls, outbound clicks, site search, file downloads, form interactions, page changes based on browser history), keep Google signals off, set data retention to 2 months, and do not link Google Ads. These are configured in GA4 and cannot be enforced from the application.

## Content-Security-Policy

Prepared plan `infra/frontend/phase08-ga4-csp.tfplan` adds only: `script-src https://www.googletagmanager.com`; `connect-src https://www.googletagmanager.com https://www.google-analytics.com https://region1.google-analytics.com`; `img-src https://www.googletagmanager.com https://www.google-analytics.com`. Microsoft sign-in directives are unchanged. Google's CSP guide for Analytics without Ads features lists the wildcard hosts `https://*.google-analytics.com` and `https://*.google.com` for `connect-src`. Specific hosts are used here because Google signals and ad features are off. This narrowing is an assumption: if DebugView or Realtime shows blocked requests in the browser console, add the exact blocked host through a reviewed plan instead of a wildcard. [Google CSP guide](https://developers.google.com/tag-platform/security/guides/csp)

## Verification still to do

After the CSP plan is applied and the build is published, accept the banner, perform the five actions, and confirm the events in GA4 Realtime or DebugView (`?debug_mode` is not set by the application).
