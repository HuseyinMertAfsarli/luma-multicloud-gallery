from dataclasses import asdict, replace
from datetime import datetime, timedelta
from hashlib import sha256
from random import uniform
from time import sleep
from typing import Never

from .domain import (
    ACTIVE,
    PHOTO_QUOTA,
    PROCESSING_SECONDS,
    UPLOAD_SECONDS,
    Draft,
    Photo,
    PhotoView,
    Status,
    User,
    instant,
)
from .dynamo_io import DynamoStore
from .errors import ApiError, forbidden, not_found, unavailable
from .repository import PageSlice, position

LEASE_SECONDS = 90
MAX_ATTEMPTS = 3
MAX_CONTENTION_RETRIES = 8
READ_BUDGET = 120
EDGE_PAGE = 24
FENCE_GRACE = timedelta(minutes=10)
NEW = "attribute_not_exists(pk)"
MATCH = "rev = :rev"


def photo_pk(photo_id):
    return f"PHOTO#{photo_id}"


def member_pk(owner):
    return f"USER#{owner}"


def pointer(photo):
    return f"{instant(photo.created_at)}#{photo.id}"


def rank(photo):
    return f"{photo.like_count:020d}#{pointer(photo)}"


def work_key(due, photo_id, kind, discriminator):
    return f"{instant(due)}#{photo_id}#{kind}#{discriminator}"


def record(row):
    fields = dict(row)
    for key in ("pk", "sk", "rev", "claim", "attempt", "lease_until", "work"):
        fields.pop(key, None)
    fields["draft"] = Draft(**fields["draft"])
    fields["status"] = Status(fields["status"])
    for key in ("created_at", "updated_at", "upload_expires_at"):
        fields[key] = datetime.fromisoformat(fields[key])
    return Photo(**fields)


class DynamoRepository:
    """Single regional table. All authorization and quota reads address base-table keys."""

    def __init__(self, client, table, pause=sleep):
        self.store = DynamoStore(client, table)
        self.pause = pause

    def _backoff(self, attempt):
        self.pause(uniform(0, min(0.2, 0.005 * (2**attempt))))

    @staticmethod
    def _retry_exhausted() -> Never:
        raise ApiError(503, "CONCURRENT_WRITE", "The record is busy. Try again shortly.")

    def user(self, principal, now):
        pk = member_pk(principal.user_id)
        for attempt in range(MAX_CONTENTION_RETRIES):
            row = self.store.get(pk, "PROFILE")
            if row:
                return User(row["id"], row["name"], datetime.fromisoformat(row["created"]))
            if self.store.commit(
                [
                    self.store.put(
                        {
                            "pk": pk,
                            "sk": "PROFILE",
                            "id": principal.user_id,
                            "name": principal.display_name,
                            "created": instant(now),
                        },
                        NEW,
                    )
                ]
            ):
                return User(principal.user_id, principal.display_name, now)
            self._backoff(attempt)
        self._retry_exhausted()

    def get_photo(self, photo_id):
        return self.store.get(photo_pk(photo_id), "META")

    @staticmethod
    def _metadata(photo, revision, **extra):
        data = asdict(photo)
        data.update(
            {
                name: instant(getattr(photo, name))
                for name in ("created_at", "updated_at", "upload_expires_at")
            }
        )
        return {"pk": photo_pk(photo.id), "sk": "META", "rev": revision, **data, **extra}

    def _job(self, photo, kind, due, discriminator=""):
        return {
            "pk": "WORK",
            "sk": work_key(due, photo.id, kind, discriminator),
            "photo_id": photo.id,
            "generation": photo.upload_generation,
            "kind": kind,
        }

    def _original(self, photo, kind, due, **extra):
        return {
            **self._job(photo, kind, due, str(photo.upload_generation)),
            "key": photo.original_key,
            **extra,
        }

    @staticmethod
    def _projection_rows(photo):
        return (
            {
                (f"GALLERY#{scope}#{sort}", value)
                for scope in ("all", photo.draft.category)
                for sort, value in (("latest", pointer(photo)), ("most-liked", rank(photo)))
            }
            if photo.status == Status.READY
            else set()
        )

    def _projections(self, before, after):
        previous = self._projection_rows(before) if before else set()
        current = self._projection_rows(after)
        return [
            *(self.store.delete(pk, sk) for pk, sk in sorted(previous - current)),
            *(
                self.store.put({"pk": pk, "sk": sk, "photo_id": after.id})
                for pk, sk in sorted(current - previous)
            ),
        ]

    def _change(self, old, photo, extra=(), *, job=None, retain_lease=False):
        previous = record(old)
        active_before, active_after = previous.status in ACTIVE, photo.status in ACTIVE
        actions = list(extra)
        meta = {}
        if job:
            meta["work"] = job["sk"]
            actions.append(self.store.put(job))
        if retain_lease:
            meta.update(
                {key: old[key] for key in ("claim", "attempt", "lease_until") if key in old}
            )
        if old.get("work") and (not job or old["work"] != job["sk"]):
            actions.append(self.store.delete("WORK", old["work"]))
        if active_before != active_after:
            actions.append(
                self.store.quota(
                    photo.owner_id, 1 if active_after else -1, PHOTO_QUOTA if active_after else 0
                )
            )
            active_sk = f"ACTIVE#{photo.id}"
            actions.append(
                self.store.put(
                    {"pk": member_pk(photo.owner_id), "sk": active_sk, "photo_id": photo.id}
                )
                if active_after
                else self.store.delete(member_pk(photo.owner_id), active_sk)
            )
        actions.extend(self._projections(previous, photo))
        actions.append(
            self.store.put(
                self._metadata(photo, old["rev"] + 1, **meta), MATCH, {":rev": old["rev"]}
            )
        )
        return self.store.commit(actions)

    def expire_pending(self, row, now):
        photo = record(row)
        if photo.status != Status.PENDING or photo.upload_expires_at > now:
            return False
        expired = replace(photo, status=Status.EXPIRED, updated_at=now)
        cleanup = self._original(photo, "generation", now + FENCE_GRACE)
        return self._change(row, expired, [self.store.put(cleanup)])

    def _current(self, photo_id, now):
        for attempt in range(MAX_CONTENTION_RETRIES):
            row = self.get_photo(photo_id)
            if (
                not row
                or row["status"] != Status.PENDING
                or datetime.fromisoformat(row["upload_expires_at"]) > now
            ):
                return row
            if self.expire_pending(row, now):
                return self.get_photo(photo_id)
            self._backoff(attempt)
        self._retry_exhausted()

    def _free_expired(self, owner, now):
        rows, _ = self.store.query(member_pk(owner), prefix="ACTIVE#", limit=PHOTO_QUOTA)
        for row in rows:
            self._current(row["photo_id"], now)

    def _has_capacity(self, owner, now):
        self._free_expired(owner, now)
        quota = self.store.get(member_pk(owner), "QUOTA")
        if quota and quota["used"] >= PHOTO_QUOTA:
            raise ApiError(409, "UPLOAD_QUOTA", "The profile has reached its 20-photo quota.")

    def _owned(self, photo_id, owner, now):
        row = self._current(photo_id, now)
        if row is None or (row["status"] == Status.DELETED and row["owner_id"] != owner):
            raise not_found()
        if row["owner_id"] != owner:
            raise forbidden()
        return row

    @staticmethod
    def _pending(photo):
        if photo.status == Status.EXPIRED:
            raise ApiError(409, "UPLOAD_EXPIRED", "Renew the expired upload authorization.")
        if photo.status != Status.PENDING:
            raise ApiError(409, "UPLOAD_NOT_PENDING", "This upload is no longer pending.")
        return photo

    def reserve(self, photo, idempotency_key, now):
        owner = member_pk(photo.owner_id)
        idem = "UPLOAD#" + sha256(idempotency_key.encode()).hexdigest()
        expiry = self._job(photo, "due", photo.upload_expires_at, "pending")
        for attempt in range(MAX_CONTENTION_RETRIES):
            previous = self.store.get(owner, idem)
            if previous:
                row = self._current(previous["photo_id"], now)
                if row is None:
                    raise unavailable()
                existing = record(row)
                if existing.draft != photo.draft:
                    raise ApiError(
                        409, "IDEMPOTENCY_CONFLICT", "Use a new key for a different upload."
                    )
                return self._pending(existing)
            self._has_capacity(photo.owner_id, now)
            if self.store.commit(
                [
                    self.store.quota(photo.owner_id, 1, PHOTO_QUOTA),
                    self.store.put(self._metadata(photo, 1, work=expiry["sk"]), NEW),
                    self.store.put({"pk": owner, "sk": idem, "photo_id": photo.id}, NEW),
                    self.store.put(
                        {"pk": owner, "sk": "PHOTO#" + pointer(photo), "photo_id": photo.id}, NEW
                    ),
                    self.store.put(
                        {"pk": owner, "sk": "ACTIVE#" + photo.id, "photo_id": photo.id}, NEW
                    ),
                    self.store.put(expiry, NEW),
                ]
            ):
                return photo
            self._backoff(attempt)
        self._retry_exhausted()

    def renew(self, photo_id, owner, now):
        for attempt in range(MAX_CONTENTION_RETRIES):
            row = self._owned(photo_id, owner, now)
            photo = record(row)
            if photo.status != Status.EXPIRED:
                return self._pending(photo)
            self._has_capacity(owner, now)
            renewed = replace(
                photo,
                status=Status.PENDING,
                updated_at=now,
                upload_expires_at=now + timedelta(seconds=UPLOAD_SECONDS),
                upload_generation=photo.upload_generation + 1,
            )
            if self._change(
                row, renewed, job=self._job(renewed, "due", renewed.upload_expires_at, "pending")
            ):
                return renewed
            self._backoff(attempt)
        self._retry_exhausted()

    def _view(self, photo, viewer):
        liked = (
            viewer is not None and self.store.get(photo_pk(photo.id), f"LIKE#{viewer}") is not None
        )
        return PhotoView(photo, liked)

    def view(self, photo_id, viewer, now):
        row = self._current(photo_id, now)
        if (
            not row
            or row["status"] == Status.DELETED
            or (row["status"] != Status.READY and row["owner_id"] != viewer)
        ):
            raise not_found()
        return self._view(record(row), viewer)

    def page(self, collection, viewer, query, after, now):
        if collection == "gallery":
            pk, prefix = f"GALLERY#{query.category or 'all'}#{query.sort}", None
        elif viewer is not None:
            pk, prefix = member_pk(viewer), "PHOTO#" if collection == "mine" else "LIKE#"
        else:
            return PageSlice([], None)
        sort_in_memory = collection != "gallery" and query.sort == "most-liked"
        if after is None or sort_in_memory:
            start = None
        elif collection == "gallery":
            start = (
                f"{after[0]:020d}#{after[1]}#{after[2]}"
                if query.sort == "most-liked"
                else f"{after[1]}#{after[2]}"
            )
        else:
            start = f"{prefix}{after[1]}#{after[2]}"
        remaining = READ_BUDGET
        rows = []
        last = None
        while remaining > 0:
            edges, next_key = self.store.query(
                pk, prefix=prefix, limit=min(EDGE_PAGE, remaining), start=start, descending=True
            )
            for edge in edges:
                edge_position = self._edge_position(edge["sk"], collection, query.sort)
                if len(rows) == query.limit and not sort_in_memory:
                    return PageSlice(rows, last)
                last = edge_position
                row = self._current(edge["photo_id"], now)
                if row is None:
                    continue
                photo = record(row)
                if not self._eligible(photo, collection, viewer, query):
                    continue
                if collection == "gallery" and position(photo, query) != edge_position:
                    continue
                if sort_in_memory and after is not None and position(photo, query) >= after:
                    continue
                rows.append(self._view(photo, viewer))
            remaining -= len(edges)
            if not next_key:
                break
            start = next_key
        if sort_in_memory:
            if next_key:
                raise ApiError(
                    503, "COLLECTION_SORT_LIMIT", "Use Latest for this large collection."
                )
            rows.sort(key=lambda view: position(view.photo, query), reverse=True)
            return PageSlice(
                rows[: query.limit],
                position(rows[query.limit - 1].photo, query) if len(rows) > query.limit else None,
            )
        return PageSlice(rows, last if next_key else None)

    @staticmethod
    def _edge_position(sk, collection, sort):
        if collection == "gallery" and sort == "most-liked":
            count, date, photo_id = sk.split("#")
            return int(count), date, photo_id
        date, photo_id = sk.rsplit("#", 2)[-2:]
        return 0, date, photo_id

    @staticmethod
    def _eligible(photo, collection, viewer, query):
        if collection == "mine":
            if photo.owner_id != viewer or photo.status == Status.DELETED:
                return False
        elif photo.status != Status.READY:
            return False
        searchable = f"{photo.draft.title} {photo.draft.category}".casefold()
        return (not query.category or photo.draft.category == query.category) and all(
            term in searchable for term in query.text.split()
        )

    def set_like(self, photo_id, user_id, liked, now):
        pk, key = photo_pk(photo_id), f"LIKE#{user_id}"
        for attempt in range(MAX_CONTENTION_RETRIES):
            row = self.get_photo(photo_id)
            if not row or row["status"] != Status.READY:
                raise not_found()
            photo = record(row)
            edge = self.store.get(pk, key)
            if bool(edge) == liked:
                current = self.get_photo(photo_id)
                if current and current["rev"] == row["rev"]:
                    return PhotoView(photo, liked)
                self._backoff(attempt)
                continue
            reverse = f"LIKE#{pointer(photo)}"
            if liked:
                actions = [
                    self.store.put(
                        {
                            "pk": pk,
                            "sk": key,
                            "created": instant(now),
                            "viewer": user_id,
                            "reverse": reverse,
                        },
                        NEW,
                    ),
                    self.store.put(
                        {"pk": member_pk(user_id), "sk": reverse, "photo_id": photo_id}, NEW
                    ),
                ]
            else:
                if photo.like_count < 1:
                    raise unavailable()
                actions = [
                    self.store.delete(pk, key, "attribute_exists(pk)"),
                    self.store.delete(member_pk(user_id), reverse),
                ]
            updated = replace(
                photo, like_count=photo.like_count + (1 if liked else -1), updated_at=now
            )
            if self._change(row, updated, actions):
                return PhotoView(updated, liked)
            self._backoff(attempt)
        self._retry_exhausted()

    def delete(self, photo_id, owner, now):
        for attempt in range(MAX_CONTENTION_RETRIES):
            row = self._owned(photo_id, owner, now)
            photo = record(row)
            if photo.status == Status.DELETED:
                return
            removed = replace(
                photo,
                status=Status.DELETED,
                updated_at=now,
                display_key=None,
                thumbnail_key=None,
                like_count=0,
            )
            cleanup = self._original(
                photo, "deleted", max(now, photo.upload_expires_at) + FENCE_GRACE
            )
            if self._change(
                row,
                removed,
                [
                    self.store.delete(member_pk(owner), "PHOTO#" + pointer(photo)),
                    self.store.put(cleanup),
                ],
            ):
                return
            self._backoff(attempt)
        self._retry_exhausted()

    def claim(self, photo_id, key, generation, version, token, now):
        for attempt in range(MAX_CONTENTION_RETRIES):
            row = self._current(photo_id, now)
            if not row:
                return None
            photo = record(row)
            if photo.original_key != key or photo.upload_generation != generation:
                return None
            old_attempt = row.get("attempt", 0)
            if photo.status == Status.PROCESSING:
                if (
                    photo.original_version != version
                    or datetime.fromisoformat(row["lease_until"]) > now
                    or old_attempt >= MAX_ATTEMPTS
                    or photo.updated_at + timedelta(seconds=PROCESSING_SECONDS) <= now
                ):
                    return None
            elif photo.status != Status.PENDING or not version:
                return None
            lease_until = now + timedelta(seconds=LEASE_SECONDS)
            job = self._job(photo, "due", lease_until, token)
            updated = replace(
                photo,
                status=Status.PROCESSING,
                original_version=version,
                updated_at=photo.updated_at if old_attempt else now,
            )
            actions = [
                self.store.put(job),
                self.store.put(
                    self._metadata(
                        updated,
                        row["rev"] + 1,
                        claim=token,
                        attempt=old_attempt + 1,
                        lease_until=instant(lease_until),
                        work=job["sk"],
                    ),
                    MATCH,
                    {":rev": row["rev"]},
                ),
            ]
            if row.get("work"):
                actions.append(self.store.delete("WORK", row["work"]))
            if old_attempt:
                orphan = {
                    **self._job(photo, "orphan", now + FENCE_GRACE, row["claim"]),
                    "claim": row["claim"],
                }
                actions.append(self.store.put(orphan))
            if self.store.commit(actions):
                return updated
            self._backoff(attempt)
        self._retry_exhausted()

    def complete(self, photo_id, token, success, now):
        row = self.get_photo(photo_id)
        if not row or row["status"] != Status.PROCESSING or row.get("claim") != token:
            return False
        if datetime.fromisoformat(row["lease_until"]) <= now:
            return False
        return self._finish(row, success, now)

    def _finish(self, row, success, now):
        photo = record(row)
        claim = row["claim"]
        display = f"display/{photo.id}/{photo.upload_generation}/{claim}.webp" if success else None
        thumbnail = (
            f"thumbnails/{photo.id}/{photo.upload_generation}/{claim}.webp" if success else None
        )
        finished = replace(
            photo,
            status=Status.READY if success else Status.FAILED,
            updated_at=now,
            display_key=display,
            thumbnail_key=thumbnail,
        )
        cleanup = self._original(
            photo,
            "prune" if success else "generation",
            max(now, photo.upload_expires_at) + FENCE_GRACE,
            keep=photo.original_version if success else None,
        )
        return self._change(row, finished, [self.store.put(cleanup)])

    def fail_exhausted(self, row, now):
        if (
            row
            and row["status"] == Status.PROCESSING
            and datetime.fromisoformat(row["lease_until"]) <= now
        ):
            if (
                row["attempt"] >= MAX_ATTEMPTS
                or datetime.fromisoformat(row["updated_at"]) + timedelta(seconds=PROCESSING_SECONDS)
                <= now
            ):
                return self._finish(row, False, now)
        return False

    # The richer lease interface is used by Lambda. These preserve the Phase 03 repository signatures.
    def begin_processing(self, photo_id, key, generation, version, now):
        row = self.get_photo(photo_id)
        if not row or row["status"] != Status.PENDING:
            return False
        return self.claim(photo_id, key, generation, version, "reference", now) is not None

    def finish_processing(self, photo_id, version, success, now):
        row = self.get_photo(photo_id)
        if not row or row["original_version"] != version:
            return False
        return self.complete(photo_id, "reference", success, now)

    def due_jobs(self, now, limit=16, cursor=None):
        return self.store.query("WORK", through=instant(now) + "#~", limit=limit, start=cursor)

    def ack(self, job):
        self.store.commit([self.store.delete("WORK", job["sk"])])

    def defer_job(self, job, now, **extra):
        if job["kind"] == "due":
            return
        next_key = instant(now + timedelta(minutes=15)) + "#" + job["sk"].split("#", 1)[1]
        self.store.commit(
            [
                self.store.delete("WORK", job["sk"], "attribute_exists(pk)"),
                self.store.put({**job, **extra, "sk": next_key}, NEW),
            ]
        )

    def remove_like_edges(self, photo_id):
        pk = photo_pk(photo_id)
        rows, cursor = self.store.query(pk, prefix="LIKE#", limit=20)
        if rows:
            actions = []
            for row in rows:
                actions.extend(
                    [
                        self.store.delete(pk, row["sk"]),
                        self.store.delete(member_pk(row["viewer"]), row["reverse"]),
                    ]
                )
            return self.store.commit(actions) and cursor is None
        return True
