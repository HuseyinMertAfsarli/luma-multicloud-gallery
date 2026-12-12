from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol
from urllib.parse import parse_qs, urlsplit

from .domain import MAX_BYTES, MEDIA_SECONDS, UPLOAD_SECONDS, Photo


@dataclass(frozen=True, slots=True)
class UploadForm:
    url: str
    fields: dict[str, str]


@dataclass(frozen=True, slots=True)
class Media:
    url: str
    expires_at: datetime


class Storage(Protocol):
    def upload(self, photo: Photo, now: datetime) -> UploadForm: ...
    def media(self, key: str, now: datetime) -> Media: ...


class S3Client(Protocol):
    def generate_presigned_post(
        self,
        *,
        Bucket: str,
        Key: str,
        Fields: dict,
        Conditions: list,
        ExpiresIn: int,
    ) -> dict: ...
    def generate_presigned_url(
        self,
        ClientMethod: str,
        *,
        Params: dict,
        ExpiresIn: int,
    ) -> str: ...


class S3Storage:
    """Uses an explicitly supplied SigV4 client. Construction performs no credential lookup."""

    def __init__(
        self, client: S3Client, bucket: str, check_lifetime: Callable[[int], None] | None = None
    ) -> None:
        if not bucket.strip():
            raise ValueError("A private media bucket is required.")
        self.client = client
        self.bucket = bucket
        self.check_lifetime = check_lifetime

    def upload(self, photo: Photo, now: datetime) -> UploadForm:
        remaining = int((photo.upload_expires_at - now).total_seconds())
        if not 0 < remaining <= UPLOAD_SECONDS:
            raise ValueError("Invalid upload authorization lifetime.")
        if self.check_lifetime is not None:
            self.check_lifetime(remaining)
        fields = {
            "Content-Type": photo.draft.content_type,
            "x-amz-meta-luma-generation": str(photo.upload_generation),
        }
        # S3 accepts one property per exact-match condition.
        conditions: list[dict[str, str] | list[str | int]] = [
            {name: value} for name, value in fields.items()
        ]
        conditions.append(["content-length-range", 1, min(MAX_BYTES, photo.draft.size)])
        post = self.client.generate_presigned_post(
            Bucket=self.bucket,
            Key=photo.original_key,
            Fields=fields,
            Conditions=conditions,
            ExpiresIn=remaining,
        )
        return UploadForm(post["url"], post["fields"])

    def media(self, key: str, now: datetime) -> Media:
        if not key.startswith(("display/", "thumbnails/")):
            raise ValueError("Only sanitized derivatives are eligible for signing.")
        if self.check_lifetime is not None:
            self.check_lifetime(MEDIA_SECONDS)
        url = self.client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=MEDIA_SECONDS,
        )
        signed = parse_qs(urlsplit(url).query)
        if signed.get("X-Amz-Expires") != [str(MEDIA_SECONDS)]:
            raise ValueError("Unexpected media signature expiry.")
        issued = datetime.strptime(signed["X-Amz-Date"][0], "%Y%m%dT%H%M%SZ").replace(tzinfo=UTC)
        return Media(url, issued + timedelta(seconds=MEDIA_SECONDS))
