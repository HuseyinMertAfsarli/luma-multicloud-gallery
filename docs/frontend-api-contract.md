# Luma frontend API contract

Implemented and verified locally in Phase 03. The frontend production gate stays closed until real authentication and API adapters are connected. All endpoints below are under `/v1`. See [OpenAPI](openapi.json) for request and response schemas.

## Identity and authentication

The planned MSAL adapter will acquire an Entra access token scoped to the Luma API. The API client will attach it as `Authorization: Bearer <access-token>`. Keep tokens in the authentication boundary. Exclude them from URLs, analytics, and application logs. The API validates the signature, issuer, audience, expiry, and required scope, then resolves the authenticated principal to a Luma user. Request bodies and paths never establish caller identity. Return `401` for absent, expired, or invalid tokens on protected requests, and `403` for an authenticated caller without the required scope or ownership. On `401`, attempt one token refresh before prompting for real sign-in. On `403`, show the access error and stop the operation. Authentication and API failures keep production in production mode. [MSAL access-token guidance](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/acquire-token)

## Photos and likes

| Operation | Contract |
| --- | --- |
| `GET /health` | Public process health and adapter readiness. |
| `GET /me` | Authenticated profile with `id`, `displayName`, `createdAt`, and `bio`. |
| `GET /photos` | Paginated gallery of ready photographs with optional `q`, `category`, `sort=latest\|most-liked`, `cursor`, and capped `limit`. Return `{items,nextCursor}`. Use stable ID tie-breaks and bind opaque cursors to the query. |
| `GET /photos/{id}` | Authorized detail with title, description, alt text, category, photographer, date, status, viewer like state, count, and ready media descriptors. |
| `GET /me/photos` | Paginated current-user photos, including that user’s processing and failed records. |
| `GET /me/likes` | Paginated ready photos liked by the current user. |
| `DELETE /photos/{id}` | Owner-authorized deletion, with `204` after success. Invalidate gallery visibility and clean up media and likes server-side. |
| `PUT /photos/{id}/like`, `DELETE /photos/{id}/like` | Set liked or unliked state idempotently. Return authoritative `{liked,likeCount}`. Use a unique viewer/photo key and atomic conditional writes so concurrent or repeated operations cannot increment or decrement twice. Clients reconcile with the returned count. |

Gallery and ready photo detail allow public reads. When present, a bearer token must be valid and adds viewer-specific like state. Owner drafts and all other photo and upload operations require authentication. The page limit defaults to 20 and is capped at 50. Ready photo responses carry `media.display` and `media.thumbnail` descriptors with `url` and `expiresAt`. Map the URLs to the frontend photo model’s string image fields. The wire status includes `pending` and `expired` for owner views, in addition to the frontend demo’s ready, processing, and failed states. A production frontend adapter must render or explicitly map these additional states.

The durable adapter can return an empty page with a non-null `nextCursor` when bounded search does not find a match. Use that cursor to continue. If a private collection returns `503 COLLECTION_SORT_LIMIT` for most-liked sorting, select Latest. Concurrent like updates may shift items between pages, so merge by photo ID. [DynamoDB access patterns](dynamodb-access-patterns.md)

## Upload and private media

1. `POST /uploads` accepts the draft fields as a flat JSON object with `contentType` and `size`, plus the `Idempotency-Key` header. Validate the signed-in principal, metadata, and quota. Count pending reservations toward the quota and expire abandoned reservations. Return HTTP `201` and the frontend presigned POST authorization shape with `photoId`, `url`, `fields`, and `expiresAt`.
2. Prefer a **presigned S3 POST**. A POST policy can bind the exact key and declared content type and enforce a `content-length-range` up to **5,242,880 bytes**. The form policy limits the upload request and does not inspect image pixels or signatures. Keep required form fields intact and validate the stored object’s length and content server-side. A presigned PUT remains a typed alternative. Its signed headers and checksum can bind request attributes, but it lacks the POST policy’s length-range condition. Reject mismatched and oversize objects during processing for either option. [S3 POST policy](https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-HTTPPOSTConstructPolicy.html) · [S3 presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
3. Keep originals private. Lambda validates JPEG, PNG, or WebP structure and decode, enforces byte, dimension and pixel limits, removes sensitive metadata from display derivatives, builds thumbnails, and applies duplicate storage events idempotently. Publish only sanitized derivatives from ready records. Originals never appear in gallery media responses.
4. The owner polls `GET /photos/{id}/status` for `pending`, `processing`, `ready`, `failed`, or `expired`. Start at two seconds, back off to at most 15 seconds, honor `Retry-After`, and stop after two minutes, navigation, sign-out, or a terminal state. On timeout retain the processing state and offer a manual refresh. Renew an expired authorization with `POST /uploads/{id}/renew`, which returns a new form for the same record and key after rechecking quota and ownership. Do not replay an expired form.
5. Ready media descriptors carry a short-lived authorized HTTPS URL and its expiry. Refresh via the detail endpoint before expiry or once after an expired-media error. Never persist, log, or send signed media URLs to analytics.

Use equivalent or stronger server-side limits than the demo: **5 MiB**, **8,192 pixels per edge**, **24 million pixels**, and **20 photos per user**. Reject corrupt files and unsupported variants, and enforce resource limits during decoding.

## Errors and retries

Use `{"error":{"code":"VALIDATION_ERROR","message":"…","fields":{"title":"…"},"requestId":"…"}}`. Return `400` for invalid fields or query syntax, `401` and `403` as above, `404` for unavailable photographs, `409` for a quota conflict, `413` for excessive size, `415` for unsupported media, and `429` for rate limits. Stored processing failures surface as terminal `failed` with safe user-facing detail. Retry transient reads or idempotent writes with bounded backoff and respect `Retry-After`. Keep upload reservation retries keyed to the original operation. Never retry validation or permission failures automatically.

## Analytics and open decisions

Demo analytics discards all events. A future analytics adapter can forward only the allowlisted event name and category. Exclude names, emails, raw queries, titles, descriptions, private media URLs, tokens and object keys. Disable defaults that send uncontrolled URLs or referrers. Emit sanitized route templates for page locations and referrers, stripping all query strings, hashes, and record identifiers. Explore keeps free-form search in `q`, which must never appear in telemetry. Verify outgoing payloads with a fake transport before enabling collection. [GA4 URL redaction](https://support.google.com/analytics/answer/13544947)

Production still needs to verify storage CORS, expiry reconciliation, event timing, the AWS signing role, and the DynamoDB read bounds under live service conditions. The frontend demo adapter and its IndexedDB subscription stay separate from the API.
