# DynamoDB access patterns

Phase 04A implements a single-region, on-demand table. The table has string partition and sort keys `pk` and `sk`, and no GSIs. Owner, liked and gallery projections are ordinary table rows updated in the same transaction as the lifecycle or like change. The API reads the authoritative photo with strong consistency before applying owner, ready and media eligibility checks. There is no GSI propagation delay on quota or authorization decisions.

| Item | PK | SK | Purpose |
| --- | --- | --- | --- |
| User | `USER#<id>` | `PROFILE` | Stable user profile |
| Quota | `USER#<id>` | `QUOTA` | Active count |
| Active pointer | `USER#<id>` | `ACTIVE#<photoId>` | Bounded inline quota reconciliation |
| Photo | `PHOTO#<photoId>` | `META` | Owner, state, revision, generation, version, lease and media keys |
| Owner edge | `USER#<id>` | `PHOTO#<createdAt>#<photoId>` | Owner collection |
| Like edge | `PHOTO#<photoId>` | `LIKE#<userId>` | Unique canonical like and reverse-edge pointer |
| Liked edge | `USER#<id>` | `LIKE#<photoCreatedAt>#<photoId>` | Viewer's liked collection |
| Request | `USER#<id>` | `UPLOAD#<sha256(idempotencyKey)>` | Stable photo ID and request fingerprint |
| Gallery row | `GALLERY#<scope>#<sort>` | `<createdAt>#<id>` or `<count:020d>#<createdAt>#<id>` | All/category views in latest/most-liked order |
| Work | `WORK` | `<dueAt>#<photoId>#<kind>#<discriminator>` | Ordered expiry, processing leases and cleanup |

## Bounded reads

Gallery selects an all/category partition and queries in descending order. Owner and liked lists query the authenticated user's partition by prefix. Searches examine up to 120 projection candidates per request in pages of up to 24. A page may have a continuation cursor and no matching photos. The cursor records the most recently examined projection row and is signed and bound to the viewer and query. Concurrent like-count changes may move a photo across paginated rank boundaries. Deduplicate by ID when merging pages.

Private collection most-liked sorting evaluates up to 120 edges before sorting by the authoritative count. If the collection exceeds that limit, the API returns `503 COLLECTION_SORT_LIMIT` and the client can choose Latest. Gallery and work partitions are shared. Measure access rates before adding sharding, search infrastructure or more ranking projections.

## Transactions and retention

- Reservation creates the active pointer, photo, owner edge, idempotency row and due job while atomically increasing quota below 20. An idempotency retry returns the same reservation or a conflict for a different payload. Renewal conditionally advances generation on the same photo. Expiry, failure and deletion release an active slot once. No DynamoDB TTL participates in quota release.
- Like and unlike condition on the canonical edge and a matching ready-photo revision. Both edges, the count and changed ranking rows commit together. Transient transaction conflicts retry with bounded jitter. Permission and validation failures surface immediately.
- Processing claims match the photo, original key, generation, status, version and applicable deadline. Expired leases can be recovered under a new claim. Publishing checks the current unexpired lease and writes the four gallery projections atomically with the ready record.
- Delete creates a tombstone, removes gallery and owner rows, releases quota and enqueues cleanup in one transaction. Version and reverse-edge cleanup is bounded and restartable. Readers honor the tombstone while stale edges or media remain.
- Idempotency rows and tombstones are retained in this MVP. Failed and expired records remain available for owner status or renewal. Track table growth before external rollout and review retention with the product owner. Active binary storage is bounded per user and cleanup is driven by run time, version, generation and state.

DynamoDB Local verifies transactional invariants in a single region. Live IAM enforcement, service quotas, throttling and cost are deployment checks. [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)
