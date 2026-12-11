from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from threading import RLock
from typing import Literal, Protocol

from .domain import (
    ACTIVE,
    PHOTO_QUOTA,
    PROCESSING_SECONDS,
    UPLOAD_SECONDS,
    Cleanup,
    GalleryQuery,
    Like,
    Photo,
    PhotoView,
    Principal,
    Status,
    User,
    instant,
)
from .errors import ApiError, forbidden, not_found

Collection = Literal["gallery", "mine", "liked"]
Position = tuple[int, str, str]


@dataclass(frozen=True, slots=True)
class PageSlice:
    items: list[PhotoView]
    after: Position | None


def position(photo: Photo, query: GalleryQuery) -> Position:
    return (
        photo.like_count if query.sort == "most-liked" else 0,
        instant(photo.created_at),
        photo.id,
    )


def derivatives(photo: Photo) -> tuple[str, str]:
    return (
        f"display/{photo.id}/{photo.upload_generation}.webp",
        f"thumbnails/{photo.id}/{photo.upload_generation}.webp",
    )


class Repository(Protocol):
    """Mutations enforce ownership, state, counters and quota in the write transaction."""

    def user(self, principal: Principal, now: datetime) -> User: ...
    def view(self, photo_id: str, viewer: str | None, now: datetime) -> PhotoView: ...
    def page(
        self,
        collection: Collection,
        viewer: str | None,
        query: GalleryQuery,
        after: Position | None,
        now: datetime,
    ) -> PageSlice: ...
    def reserve(self, record: Photo, idempotency_key: str, now: datetime) -> Photo: ...
    def renew(self, photo_id: str, owner: str, now: datetime) -> Photo: ...
    def set_like(self, photo_id: str, user_id: str, liked: bool, now: datetime) -> PhotoView: ...
    def delete(self, photo_id: str, owner: str, now: datetime) -> None: ...
    def begin_processing(
        self,
        photo_id: str,
        key: str,
        generation: int,
        version: str,
        now: datetime,
    ) -> bool: ...
    def finish_processing(
        self,
        photo_id: str,
        version: str,
        success: bool,
        now: datetime,
    ) -> bool: ...


class MemoryRepository:
    """Deterministic reference adapter. Its indexes and locks are process-local."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._users: dict[str, User] = {}
        self._photos: dict[str, Photo] = {}
        self._likes: dict[tuple[str, str], Like] = {}
        self._requests: dict[tuple[str, str], str] = {}
        self._cleanup: dict[str, Cleanup] = {}

    def user(self, principal: Principal, now: datetime) -> User:
        with self._lock:
            user = self._users.get(principal.user_id)
            if user is None:
                user = User(principal.user_id, principal.display_name, now)
                self._users[user.id] = user
            return user

    def _expire(self, now: datetime) -> None:
        for photo_id, photo in self._photos.items():
            if photo.status == Status.PENDING and photo.upload_expires_at <= now:
                self._photos[photo_id] = replace(photo, status=Status.EXPIRED, updated_at=now)
            elif (
                photo.status == Status.PROCESSING
                and photo.updated_at + timedelta(seconds=PROCESSING_SECONDS) <= now
            ):
                self._photos[photo_id] = replace(photo, status=Status.FAILED, updated_at=now)

    def _owned(self, photo_id: str, owner: str) -> Photo:
        photo = self._photos.get(photo_id)
        if photo is None or (photo.status == Status.DELETED and photo.owner_id != owner):
            raise not_found()
        if photo.owner_id != owner:
            raise forbidden()
        return photo

    def _view(self, photo: Photo, viewer: str | None) -> PhotoView:
        return PhotoView(photo, viewer is not None and (photo.id, viewer) in self._likes)

    def view(self, photo_id: str, viewer: str | None, now: datetime) -> PhotoView:
        with self._lock:
            self._expire(now)
            photo = self._photos.get(photo_id)
            if (
                photo is None
                or photo.status == Status.DELETED
                or (photo.status != Status.READY and photo.owner_id != viewer)
            ):
                raise not_found()
            return self._view(photo, viewer)

    def page(
        self,
        collection: Collection,
        viewer: str | None,
        query: GalleryQuery,
        after: Position | None,
        now: datetime,
    ) -> PageSlice:
        with self._lock:
            self._expire(now)
            photos = []
            for photo in self._photos.values():
                if collection == "mine":
                    if photo.owner_id != viewer or photo.status == Status.DELETED:
                        continue
                elif photo.status != Status.READY:
                    continue
                if collection == "liked" and (photo.id, viewer) not in self._likes:
                    continue
                if query.category and photo.draft.category != query.category:
                    continue
                searchable = f"{photo.draft.title} {photo.draft.category}".casefold()
                if not all(term in searchable for term in query.text.split()):
                    continue
                if after is None or position(photo, query) < after:
                    photos.append(photo)
            photos.sort(key=lambda photo: position(photo, query), reverse=True)
            after = position(photos[query.limit - 1], query) if len(photos) > query.limit else None
            return PageSlice([self._view(photo, viewer) for photo in photos[: query.limit]], after)

    def _check_quota(self, user_id: str) -> None:
        active = sum(p.owner_id == user_id and p.status in ACTIVE for p in self._photos.values())
        if active >= PHOTO_QUOTA:
            raise ApiError(409, "UPLOAD_QUOTA", "The profile has reached its 20-photo quota.")

    @staticmethod
    def _pending(photo: Photo) -> None:
        if photo.status == Status.EXPIRED:
            raise ApiError(409, "UPLOAD_EXPIRED", "Renew the expired upload authorization.")
        if photo.status != Status.PENDING:
            raise ApiError(409, "UPLOAD_NOT_PENDING", "This upload is no longer pending.")

    def reserve(self, record: Photo, idempotency_key: str, now: datetime) -> Photo:
        with self._lock:
            self._expire(now)
            request = (record.owner_id, idempotency_key)
            existing = self._requests.get(request)
            if existing is not None:
                previous = self._photos[existing]
                if previous.draft != record.draft:
                    raise ApiError(
                        409, "IDEMPOTENCY_CONFLICT", "Use a new key for a different upload."
                    )
                self._pending(previous)
                return previous
            self._check_quota(record.owner_id)
            if record.id in self._photos:
                raise RuntimeError("Photo identifier collision.")
            self._photos[record.id] = record
            self._requests[request] = record.id
            return record

    def renew(self, photo_id: str, owner: str, now: datetime) -> Photo:
        with self._lock:
            self._expire(now)
            photo = self._owned(photo_id, owner)
            if photo.status == Status.EXPIRED:
                self._check_quota(owner)
                photo = replace(
                    photo,
                    status=Status.PENDING,
                    updated_at=now,
                    upload_expires_at=now + timedelta(seconds=UPLOAD_SECONDS),
                    upload_generation=photo.upload_generation + 1,
                )
                self._photos[photo_id] = photo
            self._pending(photo)
            return photo

    def set_like(self, photo_id: str, user_id: str, liked: bool, now: datetime) -> PhotoView:
        with self._lock:
            photo = self._photos.get(photo_id)
            if photo is None or photo.status != Status.READY:
                raise not_found()
            key = (photo_id, user_id)
            previous = key in self._likes
            if previous == liked:
                return self._view(photo, user_id)
            if liked:
                self._likes[key] = Like(photo_id, user_id, now)
            else:
                del self._likes[key]
            photo = replace(
                photo, like_count=photo.like_count + (1 if liked else -1), updated_at=now
            )
            self._photos[photo_id] = photo
            return self._view(photo, user_id)

    def delete(self, photo_id: str, owner: str, now: datetime) -> None:
        with self._lock:
            photo = self._owned(photo_id, owner)
            if photo.status == Status.DELETED:
                return
            display, thumbnail = derivatives(photo)
            self._cleanup[photo_id] = Cleanup(
                photo_id,
                photo.original_key,
                display,
                thumbnail,
                now,
                photo.upload_expires_at,
            )
            self._photos[photo_id] = replace(
                photo,
                status=Status.DELETED,
                updated_at=now,
                like_count=0,
                display_key=None,
                thumbnail_key=None,
            )
            for key in [key for key in self._likes if key[0] == photo_id]:
                del self._likes[key]

    def cleanup_jobs(self) -> tuple[Cleanup, ...]:
        with self._lock:
            return tuple(self._cleanup.values())

    def begin_processing(
        self,
        photo_id: str,
        key: str,
        generation: int,
        version: str,
        now: datetime,
    ) -> bool:
        with self._lock:
            self._expire(now)
            photo = self._photos.get(photo_id)
            if (
                photo is None
                or photo.status != Status.PENDING
                or photo.original_key != key
                or photo.upload_generation != generation
                or not version
            ):
                return False
            self._photos[photo_id] = replace(
                photo,
                status=Status.PROCESSING,
                original_version=version,
                updated_at=now,
            )
            return True

    def finish_processing(self, photo_id: str, version: str, success: bool, now: datetime) -> bool:
        with self._lock:
            self._expire(now)
            photo = self._photos.get(photo_id)
            if (
                photo is None
                or photo.status != Status.PROCESSING
                or photo.original_version != version
            ):
                return False
            display, thumbnail = derivatives(photo) if success else (None, None)
            self._photos[photo_id] = replace(
                photo,
                status=Status.READY if success else Status.FAILED,
                updated_at=now,
                display_key=display,
                thumbnail_key=thumbnail,
            )
            return True
