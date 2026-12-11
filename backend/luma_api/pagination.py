import base64
import hmac
import json
from dataclasses import asdict

from .domain import GalleryQuery
from .errors import invalid
from .repository import Collection, Position


class Cursors:
    def __init__(self, key: bytes) -> None:
        if len(key) < 32:
            raise ValueError("Cursor signing key requires at least 32 bytes.")
        self.key = key

    @staticmethod
    def binding(collection: Collection, viewer: str | None, query: GalleryQuery) -> bytes:
        return json.dumps([collection, viewer, asdict(query)], separators=(",", ":")).encode()

    def encode(self, value: Position, binding: bytes) -> str:
        payload = json.dumps(value, separators=(",", ":")).encode()
        signature = hmac.digest(self.key, binding + b"\0" + payload, "sha256")
        return base64.urlsafe_b64encode(signature + payload).rstrip(b"=").decode("ascii")

    def decode(self, token: str, binding: bytes) -> Position:
        try:
            if not 1 <= len(token) <= 512:
                raise ValueError
            raw = base64.b64decode(token + "=" * (-len(token) % 4), altchars=b"-_", validate=True)
            if base64.urlsafe_b64encode(raw).rstrip(b"=").decode() != token:
                raise ValueError
            signature, payload = raw[:32], raw[32:]
            if not hmac.compare_digest(
                signature, hmac.digest(self.key, binding + b"\0" + payload, "sha256")
            ):
                raise ValueError
            count, date, photo_id = json.loads(payload)
            if type(count) is not int or not isinstance(date, str) or not isinstance(photo_id, str):
                raise ValueError
            return count, date, photo_id
        except (ValueError, TypeError) as exc:
            raise invalid("cursor", "Use a cursor returned for this gallery query.") from exc
