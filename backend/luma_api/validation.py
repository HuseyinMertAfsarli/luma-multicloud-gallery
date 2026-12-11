import json
import re
from typing import cast
from urllib.parse import parse_qsl, urlsplit

import azure.functions as func

from .domain import CATEGORIES, CONTENT_TYPES, MAX_BYTES, Draft, GalleryQuery
from .errors import ApiError, invalid

MAX_BODY = 16 * 1024
IDEMPOTENCY = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}")


def unique_pairs(items: list[tuple[str, object]]) -> dict[str, object]:
    result = dict(items)
    if len(result) != len(items):
        raise ValueError("Duplicate JSON field.")
    return result


def reject_constant(_value: str) -> None:
    raise ValueError("Invalid JSON constant.")


def upload_request(request: func.HttpRequest) -> tuple[Draft, str]:
    key = request.headers.get("Idempotency-Key", "")
    if not IDEMPOTENCY.fullmatch(key):
        raise invalid("idempotencyKey", "Supply a valid Idempotency-Key header.")
    if (
        request.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        != "application/json"
    ):
        raise ApiError(
            415, "UNSUPPORTED_MEDIA_TYPE", "Use application/json for upload authorization."
        )
    raw = request.get_body()
    if len(raw) > MAX_BODY:
        raise ApiError(413, "REQUEST_TOO_LARGE", "The request body is too large.")
    try:
        body = json.loads(
            raw.decode("utf-8"), object_pairs_hook=unique_pairs, parse_constant=reject_constant
        )
    except (ValueError, RecursionError) as exc:
        raise invalid("body", "Send a valid UTF-8 JSON object.") from exc
    if not isinstance(body, dict) or set(body) - {
        "title",
        "description",
        "alt",
        "category",
        "contentType",
        "size",
    }:
        raise invalid("body", "Send only the documented upload fields.")

    def text(field: str, maximum: int, optional: bool = False) -> str:
        value = body.get(field, "" if optional else None)
        if (
            not isinstance(value, str)
            or len(value) > maximum
            or (not optional and not value.strip())
            or any(not ch.isprintable() and ch not in "\r\n\t" for ch in value)
        ):
            raise invalid(field, f"Use text of at most {maximum} characters.")
        return value.strip()

    title = text("title", 100)
    description = text("description", 1000)
    alt = text("alt", 180, optional=True) or description[:180]
    category = body.get("category")
    if not isinstance(category, str) or category not in CATEGORIES:
        raise invalid("category", "Choose a supported category.")
    content_type = body.get("contentType")
    if not isinstance(content_type, str) or content_type not in CONTENT_TYPES:
        raise ApiError(415, "UNSUPPORTED_IMAGE_TYPE", "Choose JPEG, PNG, or WebP.")
    size = body.get("size")
    if type(size) is not int or size < 1:
        raise invalid("size", "Supply a positive integer byte count.")
    if size > MAX_BYTES:
        raise ApiError(413, "FILE_TOO_LARGE", "The maximum upload size is 5 MiB.")
    return Draft(title, description, alt, category, content_type, size), key


def gallery_query(request: func.HttpRequest) -> tuple[GalleryQuery, str | None]:
    try:
        raw = urlsplit(request.url).query
        if len(raw) > 4096 or re.search(r"%(?![0-9a-fA-F]{2})", raw):
            raise ValueError
        values = unique_pairs(
            parse_qsl(raw, keep_blank_values=True, errors="strict", max_num_fields=5)
        )
    except (ValueError, UnicodeError) as exc:
        raise invalid("query", "Use the documented gallery query parameters.") from exc
    if set(values) - {"q", "category", "sort", "cursor", "limit"}:
        raise invalid("query", "Use only the documented gallery parameters.")
    raw_text = cast(str, values.get("q", ""))
    if len(raw_text) > 120 or any(not ch.isprintable() for ch in raw_text):
        raise invalid("q", "Search with at most 120 printable characters.")
    category = cast(str | None, values.get("category"))
    if category is not None and category not in CATEGORIES:
        raise invalid("category", "Choose a supported category.")
    sort = values.get("sort", "latest")
    if sort not in {"latest", "most-liked"}:
        raise invalid("sort", "Choose latest or most-liked.")
    raw_limit = cast(str, values.get("limit", "20"))
    if not re.fullmatch(r"[1-9][0-9]?", raw_limit) or int(raw_limit) > 50:
        raise invalid("limit", "Choose a page size between 1 and 50.")
    text = " ".join(raw_text.casefold().split())
    return GalleryQuery(text, category, sort, int(raw_limit)), cast(
        str | None, values.get("cursor")
    )
