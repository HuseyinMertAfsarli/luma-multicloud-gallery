from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Literal

MAX_BYTES = 5 * 1024 * 1024
PHOTO_QUOTA = 20
UPLOAD_SECONDS = 300
MEDIA_SECONDS = 120
PROCESSING_SECONDS = 900
CONTENT_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})
CATEGORIES = frozenset(
    {"Nature", "Travel", "Street", "Architecture", "Animals", "Portrait", "Other"}
)


class Status(StrEnum):
    PENDING = "pending"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"
    EXPIRED = "expired"
    DELETED = "deleted"


ACTIVE = frozenset({Status.PENDING, Status.PROCESSING, Status.READY})


@dataclass(frozen=True, slots=True)
class Principal:
    user_id: str
    display_name: str


@dataclass(frozen=True, slots=True)
class User:
    id: str
    display_name: str
    created_at: datetime


@dataclass(frozen=True, slots=True)
class Draft:
    title: str
    description: str
    alt: str
    category: str
    content_type: str
    size: int


@dataclass(frozen=True, slots=True)
class Photo:
    id: str
    owner_id: str
    photographer: str
    draft: Draft
    original_key: str
    created_at: datetime
    updated_at: datetime
    upload_expires_at: datetime
    status: Status = Status.PENDING
    upload_generation: int = 1
    original_version: str | None = None
    display_key: str | None = None
    thumbnail_key: str | None = None
    like_count: int = 0


@dataclass(frozen=True, slots=True)
class Like:
    photo_id: str
    user_id: str
    created_at: datetime


@dataclass(frozen=True, slots=True)
class PhotoView:
    photo: Photo
    liked: bool


@dataclass(frozen=True, slots=True)
class GalleryQuery:
    text: str = ""
    category: str | None = None
    sort: Literal["latest", "most-liked"] = "latest"
    limit: int = 20


@dataclass(frozen=True, slots=True)
class Cleanup:
    photo_id: str
    original_key: str
    display_key: str | None
    thumbnail_key: str | None
    delete_marker_at: datetime
    upload_expires_at: datetime


def instant(value: datetime) -> str:
    return value.isoformat(timespec="microseconds").replace("+00:00", "Z")
