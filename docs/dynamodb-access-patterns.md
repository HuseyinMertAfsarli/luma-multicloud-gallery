# DynamoDB access patterns

This is a proposed production model. Phase 03 uses a deterministic local adapter. The following keys describe a single-region table, with bounded queries and conditional writes. Review partition load and reconcile data before any migration.

| Item | PK | SK | Purpose |
| --- | --- | --- | --- |
| User | `USER#<id>` | `PROFILE` | Stable profile and creation time |
| Quota | `USER#<id>` | `QUOTA` | Count slots used by pending, processing, and ready photos |
| Photo | `PHOTO#<photoId>` | `META` | Direct lookup, owner, lifecycle, generation, media keys, and count |
| Owner edge | `USER#<id>` | `PHOTO#<createdAt>#<photoId>` | Current-user listing, including drafts |
| Like edge | `PHOTO#<photoId>` | `LIKE#<userId>` | Canonical uniqueness and reverse cleanup |
| Liked edge | `USER#<id>` | `LIKE#<createdAt>#<photoId>` | Paginated current-user liked photos |
| Request | `USER#<id>` | `UPLOAD#<idempotencyKey>` | Stable photo ID and normalized request fingerprint |
| Gallery row | `GALLERY#<scope>#<sort>` | `<sortValue>#<createdAt>#<photoId>` | Ready photo pointer, all/category scope, sort only |
| Expiry and cleanup | `WORK#<kind>#<bucket>` | `<dueAt>#<photoId>#<generation>` | Queries for stale reservations and idempotent cleanup |

- **Gallery** uses descending queries over all/category partitions. Use fixed-width padded counts for most-liked sort values and creation time plus ID as the stable tie-break. Read authoritative photo records before issuing media URLs, even when reading a projection. Remove deleted rows transactionally and skip stale edges. Sign cursors and bind them to filters, sort, limit, collection, and viewer. Production cursors use a shared secret supplied securely to every worker. Concurrent likes can rerank between pages, so the frontend should deduplicate results by ID. For a larger readership, shard hot gallery partitions and merge bounded pages.
- **Search** has no unbounded scan. The student MVP can query the selected gallery partition and filter normalized title/category within at most 500 candidates and 1 MiB of candidate data per request. If the cap is reached, continue from the last evaluated item, even after an empty page. Search results may be sparse across pages. The local repository sorts and filters in process for fixtures only. A larger deployment can use a dedicated indexed search projection without changing the public API.
- **Owned and liked photos** use prefix queries on the authenticated user partition, followed by bounded authoritative photo lookups. A deleted target never appears, even while its reverse edges are being cleaned. If sorting or search is applied to these collections, use the same bounded evaluation rules or add deliberate projections after measuring needs. Use strongly consistent reads where necessary to confirm deletion or conditional-write outcomes.

## Transactions

- **Like/unlike** changes the canonical unique edge, reverse edge, photo counter, and ranking rows together. On like, condition the canonical insert on absence and photo update on ready status plus the expected count or revision. On unlike, require the edge and a positive count. A conditional failure reads the canonical edge: if it already matches the requested state, return the stored count; otherwise retry a bounded number of times. Use the existing like timestamp to delete the corresponding reverse edge. Never trust a caller’s count. Latest-listing rows do not change on like merely because `updatedAt` changes.
- **Reserve/renew** conditionally increments quota only below 20 and writes or updates the photo, owner edge, idempotency record, and expiry item. A signing retry does not reserve another slot. Expire or fail the current generation and decrement quota exactly once. Keep idempotency records for a documented retry interval beyond upload expiry; use TTL for eventual cleanup after that interval.
- **Ready/failed** checks status, version, and generation. Ready publishes gallery rows only after both derivatives are present and leaves the quota slot in use. Failed releases the active slot once. Old-generation events cannot re-open a record.
- **Delete** checks ownership, tombstones the photo, removes gallery rows, records one outbox job, and releases any active quota slot in one transaction. Fan-out cleanup of object versions and like edges stays outside that transaction. All lookups gate media access on current eligibility. Do not pack arbitrary fan-out into one transaction.

DynamoDB transactions cannot act on GSIs or target the same item twice in one transaction. Put conditions directly on item writes. Test conditional conflicts, partial cleanup, cost, and quota recovery before production. [DynamoDB transaction limits and semantics](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)
