from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from .domain import (
    UPLOAD_SECONDS,
    Draft,
    GalleryQuery,
    Photo,
    PhotoView,
    Principal,
    Status,
    instant,
)
from .errors import ApiError, not_found, unavailable
from .pagination import Cursors
from .repository import Collection, Repository, position
from .storage import Storage


class Gallery:
    def __init__(
        self,
        repository: Repository,
        storage: Storage,
        cursor_key: bytes,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
        identifier: Callable[[], str] = lambda: uuid4().hex,
    ) -> None:
        self.repository = repository
        self.storage = storage
        self.cursors = Cursors(cursor_key)
        self.clock = clock
        self.identifier = identifier

    def profile(self, principal: Principal) -> dict:
        user = self.repository.user(principal, self.clock())
        return {
            "id": user.id,
            "displayName": user.display_name,
            "createdAt": instant(user.created_at),
            "bio": "",
        }

    def page(
        self,
        collection: Collection,
        viewer: str | None,
        query: GalleryQuery,
        cursor: str | None,
    ) -> dict:
        now = self.clock()
        binding = self.cursors.binding(collection, viewer, query)
        after = self.cursors.decode(cursor, binding) if cursor is not None else None
        rows = self.repository.page(collection, viewer, query, after, now)
        returned = rows[: query.limit]
        next_cursor = (
            self.cursors.encode(position(returned[-1].photo, query), binding)
            if len(rows) > query.limit
            else None
        )
        return {
            "items": [self._serialize(view, now) for view in returned],
            "nextCursor": next_cursor,
        }

    def detail(self, photo_id: str, viewer: str | None) -> dict:
        now = self.clock()
        return self._serialize(self.repository.view(photo_id, viewer, now), now)

    def status(self, photo_id: str, owner: str) -> dict:
        now = self.clock()
        view = self.repository.view(photo_id, owner, now)
        photo = view.photo
        if photo.owner_id != owner:
            raise not_found()
        result = self._status(photo)
        if photo.status == Status.READY:
            result["media"] = self._media(photo, now)
        return result

    def authorize(self, user: Principal, draft: Draft, idempotency_key: str) -> dict:
        now = self.clock()
        owner = self.repository.user(user, now)
        photo_id = self.identifier()
        record = Photo(
            photo_id,
            owner.id,
            owner.display_name,
            draft,
            f"original/{photo_id}",
            now,
            now,
            now + timedelta(seconds=UPLOAD_SECONDS),
        )
        photo = self.repository.reserve(record, idempotency_key, now)
        return self._upload(photo, self.clock())

    def renew(self, photo_id: str, owner: str) -> dict:
        photo = self.repository.renew(photo_id, owner, self.clock())
        return self._upload(photo, self.clock())

    def _upload(self, photo: Photo, now: datetime) -> dict:
        if (photo.upload_expires_at - now).total_seconds() < 1:
            raise ApiError(409, "UPLOAD_EXPIRED", "Renew the expired upload authorization.")
        form = self.storage.upload(photo, now)
        return {
            "kind": "presigned",
            "photoId": photo.id,
            "method": "POST",
            "url": form.url,
            "fields": form.fields,
            "expiresAt": instant(photo.upload_expires_at),
        }

    def like(self, photo_id: str, user_id: str, liked: bool) -> dict:
        view = self.repository.set_like(photo_id, user_id, liked, self.clock())
        return {"liked": view.liked, "likeCount": view.photo.like_count}

    def delete(self, photo_id: str, user_id: str) -> None:
        self.repository.delete(photo_id, user_id, self.clock())

    @staticmethod
    def _status(photo: Photo) -> dict:
        result = {
            "photoId": photo.id,
            "status": photo.status.value,
            "updatedAt": instant(photo.updated_at),
        }
        if photo.status == Status.PENDING:
            result["uploadExpiresAt"] = instant(photo.upload_expires_at)
        if photo.status == Status.FAILED:
            result["failure"] = {
                "code": "PROCESSING_FAILED",
                "message": "The photograph could not be processed.",
            }
        return result

    def _media(self, photo: Photo, now: datetime) -> dict:
        if photo.display_key is None or photo.thumbnail_key is None:
            raise unavailable()
        result = {}
        for role, key in (("display", photo.display_key), ("thumbnail", photo.thumbnail_key)):
            asset = self.storage.media(key, now)
            result[role] = {"url": asset.url, "expiresAt": instant(asset.expires_at)}
        return result

    def _serialize(self, view: PhotoView, now: datetime) -> dict:
        photo = view.photo
        result = {
            "id": photo.id,
            "userId": photo.owner_id,
            "photographer": photo.photographer,
            "title": photo.draft.title,
            "description": photo.draft.description,
            "alt": photo.draft.alt,
            "category": photo.draft.category,
            "createdAt": instant(photo.created_at),
            "updatedAt": instant(photo.updated_at),
            "status": photo.status.value,
            "liked": view.liked,
            "likeCount": photo.like_count,
        }
        if photo.status == Status.READY:
            result["media"] = self._media(photo, now)
        return result
