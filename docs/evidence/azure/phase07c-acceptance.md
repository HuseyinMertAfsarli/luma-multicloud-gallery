# Phase 07C acceptance evidence: production application

Sanitized. No tokens, signed URLs, user identifiers or personal names are recorded. Everything below was observed live on 2026-12-13 against `https://drps8bpm1kvvf.cloudfront.net`.

## What the owner performed in the real application

The owner completed the Microsoft Entra popup sign-in (with MFA) in their own browser, opened Profile, uploaded one synthetic PNG, saw it in Explore and Profile, liked and unliked it, and later deleted it through the application. The sign-in, upload, like and delete were driven by the owner's browser against the production Azure Functions API and the private AWS S3 bucket. Claude Code did not see credentials or tokens and verified the cloud side independently.

## Cross-cloud workflow evidence

| Step | Evidence |
|---|---|
| Entra sign-in | Owner-confirmed. The app uses the MSAL popup and redirect bridge at `/redirect.html`. The SPA registration has exactly one redirect URI, the CloudFront `/redirect.html`. The Azure API accepted the delegated token, because owner-only routes returned data to the owner. Anonymous `/v1/me`, `/v1/me/photos` and `/v1/me/likes` return 401. |
| Upload authorization and direct S3 upload | An `UPLOAD` record and a `QUOTA` record were created in DynamoDB, and `original/<id>` (PNG, 10,703 bytes, AES256, versioned) appeared in the private bucket. The browser wrote to S3 directly, and the S3 CORS policy allows only the CloudFront origin. |
| Automatic Lambda | `luma-student-processor` was invoked by the S3 `ObjectCreated` event for the `original/` prefix at 15:27:02 UTC, about 3 seconds after the upload. It ran 1.5 s on Python 3.12 with 109 MB used and no errors. |
| DynamoDB READY | The photo `META` item reached `status = ready`, revision 4, with display and thumbnail keys set. |
| Derivatives | `display/<id>/1/<hash>.webp` and `thumbnails/<id>/1/<hash>.webp`, 3,816 bytes each, `image/webp`, AES256. |
| Gallery, profile, likes | The photo appeared in Explore and Profile (owner-confirmed); `like_count` was updated by like and unlike. The API response exposed only the display and thumbnail URLs, never the original key. |
| Signed media | The URLs expire after 120 s. An unmodified URL returned 200 `image/webp`; a tampered signature returned 403; the same signature with the path swapped to `original/` returned 403. |
| Anonymous rejection | Like and delete on a nonexistent ID without a token returned 401 (the real photo was never targeted). Unsigned S3 reads of the original and display objects returned 403. |
| Deletion | See the cleanup section. |

## Metadata sanitization: scope of this evidence

This synthetic PNG contains no metadata: its only chunks are IHDR, IDAT and IEND, and it has no text, EXIF or GPS markers. The derivative is a bare `VP8 ` WebP with no EXIF, XMP or ICC chunks. This run therefore shows a clean derivative, but it does not demonstrate stripping, because there was nothing to strip. The stripping behavior was proven earlier, in the accepted Phase 04 AWS media integration checks, with metadata-bearing JPEG, PNG and WebP images. Those results were not re-run in this phase.

## Deletion and cleanup

Verified after the owner deleted the photo through the application:

- **Logical deletion:** `GET /v1/photos/<id>` returns 404, the public list is empty, and the photo is absent from Explore and Profile.
- **DynamoDB (baseline 70 items, 83 after upload, 74 now):** no baseline item is missing, so no unrelated data was deleted. Four records from this test are retained intentionally: the photo `META` tombstone (`status = deleted`, display and thumbnail keys cleared), the user `PROFILE`, the user `QUOTA` and the `UPLOAD` idempotency record. The like records, gallery index entries and ACTIVE and PHOTO index entries were removed. The two reconciliation `WORK` items (`prune` and `deleted`) were created at deletion and were consumed by the sweeper.
- **Logical versus physical S3 deletion:** deletion is logical first. Right after the delete, the original and both derivatives were still in the bucket with no delete markers. The reconciliation Lambda (EventBridge, every 15 minutes) physically removed them after a 10-minute grace period, at about 15:51 UTC. Afterwards the photo bucket held 0 object versions and 0 delete markers, so the versioned originals are physically gone, not hidden by markers.
- **Not deleted:** all 70 baseline records, other users' data, and anything outside this photo.

## Infrastructure checks at acceptance

Fresh plans showed no changes for Azure, AWS application, CloudFront frontend, Entra user registrations and AWS federation. The Entra workload root planned to remove the live AWS workload identifier URI because it lacked the `ignore_changes = [identifier_uris]` ownership guard that the user API application received in Phase 07B. This was a configuration defect only, with no live damage. The guard was added and the plan now shows no changes. All seven remote-state keys are present, with no lock files. SCM and FTP basic authentication are disabled, and both photo and frontend buckets have all four public-access blocks. Budgets are USD 5 on both clouds, with USD 0.004 (AWS) and USD 0.0018 (Azure) visible. The AWS Free plan is active with USD 176.67 in credits.

Not covered by this acceptance: ownership isolation with a second account, silent token renewal and logout (the owner confirmed sign-in and profile only), and an expired-signature test.

## GA4 custom events: owner-verified in Realtime (2026-12-13)

The owner accepted analytics on the production site, performed the real actions, and read the genuine GA4 Realtime dashboard for the `Luma Production` property. Observed event counts: `photo_like` 2, `category_filter` 1, `photo_unlike` 1, `photo_upload_completed` 1, `photo_view` 1, plus Google's automatic `user_engagement` 1. All five custom events reached the production property, so real GA4 event verification is **PASS**. This is the owner's reading of the dashboard. Claude Code did not have access to the GA4 property, and the counts were not exported or screenshotted into the repository.

Still not verified and not claimed:

- GA4 admin settings: Google signals off, unneeded Enhanced measurement items off, event data retention 2 months, no Google Ads link. These are manual property settings that the application cannot enforce.
- Second-account ownership isolation, silent token renewal and logout, and expired signed-URL rejection (see above).
- Whether the blocked `www.google.com/g/collect` signals pings stop once Google signals is turned off in the admin.
