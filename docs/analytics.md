# Google Analytics 4

Property and web stream `Luma Production` (stream ID 16541123904) for `https://drps8bpm1kvvf.cloudfront.net`. The public measurement ID `G-5FKJ9JLSWV` is supplied as `VITE_LUMA_GA_MEASUREMENT_ID`: it is set in `.github/workflows/frontend-deploy.yml` for CI builds and must be exported for local production builds. It is not a credential. Automated tests use the isolated ID `G-TESTAB1234` and never contact Google.

## Why the tag runs in an isolated frame

Live testing showed that Google's tag sends an automatic `page_view` containing the real document URL and title even when `send_page_view: false` is configured, and that every batched hit repeats the real `dl` and `dt` in its request envelope. Parameters passed to `gtag` cannot override that. On a photo page the URL contains the photo identifier and the title contains its caption, so loading the tag in the application page would leak both.

Google's tag therefore runs only inside a hidden same-origin frame, `/analytics.html`, which has a fixed URL and the fixed title "Luma analytics", is loaded with `referrerpolicy="no-referrer"`, and contains no application code. The application never gives Google a page URL, title or referrer. It sends the frame only strictly validated `postMessage` messages (`start`, `consent`, or one of the five events with an allowlisted category). The frame accepts messages only from its same-origin parent and drops anything else.

## Behavior

- Disabled in the local demo, when the ID is missing or malformed, and until the visitor accepts the banner. The choice is stored in `localStorage` (`luma.analytics.consent`), can be changed from the footer link, and a browser Do Not Track or Global Privacy Control signal keeps analytics off.
- On acceptance the frame sets all four Google consent signals to denied, grants only `analytics_storage`, and configures GA4 with `send_page_view: false`, `allow_google_signals: false` and `allow_ad_personalization_signals: false`. Declining or withdrawing consent sets the `ga-disable` flag and revokes consent. Accepting again clears the flag without loading or configuring the tag a second time. React StrictMode cannot start it twice.
- Only these events exist: `photo_upload_completed`, `photo_like`, `photo_unlike`, `photo_view` (no parameters) and `category_filter` (one parameter, `category`, from the fixed category list or `All`). Each is sent only after the real action succeeded. Identical events inside 750 ms are dropped, `photo_view` is additionally guarded per photo at the call site, and extra properties are never forwarded.
- This is pseudonymous usage measurement, not anonymous. Google receives the visitor's IP address and browser details like any site they load and may set cookies. The banner says so. We send no names, accounts, user or photo identifiers, captions, tokens or signed URLs.
- Google's automatic hits remain: each full page load of the frame sends a `page_view` for `/analytics.html` titled "Luma analytics", plus `user_engagement`, `session_start` and `first_visit` events. They carry no application data. Filter them out of GA reports if desired.

## Verified live (2026-12-13)

Headless Edge against production with Google's collection requests aborted so the property received nothing: no Google request before consent; accepting created one frame and requested the tag once per page load; every captured hit had `dl=https://drps8bpm1kvvf.cloudfront.net/analytics.html` and `dt=Luma analytics`, even when the page URL contained the deleted photo's identifier, a query term and a hash; `category_filter` carried only `category=Nature`; declining stopped hits and set the disable flag; accepting again cleared it. The Microsoft popup still opened the real authorize endpoint with the production client, redirect URI, S256 PKCE and the `Gallery.Access` scope. The owner then confirmed all five custom events in the genuine GA4 Realtime dashboard (see the [acceptance evidence](evidence/azure/phase07c-acceptance.md)).

## GA4 admin settings (manual, to apply)

Turn off Google signals and Enhanced measurement items Luma does not need (scrolls, outbound clicks, site search, file downloads, form interactions, video, page changes based on browser history events), set event data retention to 2 months, and do not link Google Ads. Because the tag only ever runs on the fixed frame page, the default `page_view` of `/analytics.html` is harmless but noisy.

## Content-Security-Policy

Applied from `infra/frontend/phase08-ga4-csp.tfplan`: `script-src https://www.googletagmanager.com`; `connect-src https://www.googletagmanager.com https://www.google-analytics.com https://region1.google-analytics.com`; `img-src https://www.googletagmanager.com https://www.google-analytics.com`. Microsoft sign-in directives are unchanged, and the frame uses the existing `frame-src 'self'` and `frame-ancestors 'self'`.

Google's [CSP guide](https://developers.google.com/tag-platform/security/guides/csp) lists the wildcards `https://*.google-analytics.com` and `https://*.google.com` for `connect-src`. Specific hosts are used instead. As a result, the tag's attempts to reach `https://www.google.com/g/collect` (Google signals and advertising pings) are blocked and appear as CSP errors in the browser console. This is intended: standard GA4 collection on `www.google-analytics.com` still works. Turning Google signals off in the GA4 admin should stop the attempts. `region1.google-analytics.com` and `analytics.google.com` were not observed; add an exact host through a reviewed plan only if Realtime shows a missing event.
