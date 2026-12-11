# Backend architecture

Azure Functions v2 provides the HTTP transport and validates the request. The Gallery service owns application workflows, the repository applies atomic persistence operations, and the storage adapter signs uploads and eligible media. Phase 04A adds an explicitly selected AWS composition using DynamoDB and private S3. Without complete Entra and AWS configuration, the default host reports `ready:false` and data routes return structured `503` responses. Test fixtures inject the process-local repository and never establish production readiness.

## Identity and visibility

The backend validates delegated organizational Entra v2 access tokens with an exact issuer, audience, tenant and delegated application scope. Authorization uses the verified tenant/object identity. Ready gallery and detail are public API views. Draft details and processing status are owner-only. Likes belong to the authenticated viewer, and only the owner can delete. The current AWS composition uses a dedicated, explicitly supplied rotating OIDC token source for short-lived STS credentials. No tenant, workload issuer, subject, audience or deployment trust is configured here. A configured host health response describes initialization. Verify live AWS and Entra access separately.

## Upload and processing

1. The owner authorizes a JPEG, PNG or WebP up to 5,242,880 bytes. The transaction reserves one of 20 active slots and binds an idempotency key to the request. The five-minute S3 POST policy binds the exact object key, declared type, upper byte limit and upload generation. Signed authorization creates a reservation. Processing starts after the object event arrives.
2. S3 sends original-prefix events. Lambda verifies the configured source, exact object version, reservation, metadata generation and expiry, then conditionally claims a 90-second processing lease. An expired pending reservation needs renewal, which changes its generation. A late event cannot claim an expired reservation.
3. Lambda checks actual length, decoded format and raster bounds, rejects animation, applies EXIF orientation and generates metadata-free display and thumbnail WebP images. The current lease can publish ready only after both immutable derivative writes succeed. Public responses expose neither raw keys nor originals. The API signs ready derivatives with a 120-second signature lifetime and derives the advertised expiry from the actual signature timestamp. Temporary AWS session credentials can expire earlier. [S3 signed URL expiry](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
4. Ready originals and their named derivatives remain until owner deletion. The 15-minute sweep reconciles expired reservations and processing leases, removes failed or abandoned generations and partial derivatives, and prunes replayed versions while retaining the authoritative ready original. A processing lease can be claimed up to three times. A lost initial event may require owner renewal, while a crash after claim uses the recorded version for recovery.
5. Deletion tombstones visibility, releases quota and creates durable cleanup work in one transaction. Cleanup waits until any POST policy expires plus a ten-minute grace period, deletes explicit S3 versions and delete markers, and drains like edges in bounded batches. Existing read URLs may work until they expire or their object is removed. A partial response is retried and never removes the tombstone.

## Cloud release boundary

Verify S3 origin and IAM restrictions, object ownership, real Entra and AWS federation, processor resource use, signed URL refresh and cleanup before enabling public traffic. Add request-rate and abuse controls before external launch. The local tests exercise DynamoDB Local, offline SigV4 signing and S3 responses simulated by test clients. Photo traffic, STS token exchange and live service behavior remain unverified. Keep signed URLs, tokens and raw image metadata out of logs and analytics.

[API contract](frontend-api-contract.md) ? [DynamoDB access patterns](dynamodb-access-patterns.md) ? [AWS Phase 04A](aws-phase04a.md)
