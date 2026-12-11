import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from itertools import count
from time import time
from urllib.parse import urlsplit
from uuid import UUID

import azure.functions as func
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from luma_api.auth import EntraAuthenticator, SigningKeys
from luma_api.config import EntraSettings
from luma_api.domain import MEDIA_SECONDS
from luma_api.http import ROUTES, Api, build_app
from luma_api.repository import MemoryRepository
from luma_api.service import Gallery
from luma_api.storage import Media, UploadForm

TENANT = str(UUID(int=101))
AUDIENCE = str(UUID(int=102))
ALICE = str(UUID(int=103))
BOB = str(UUID(int=104))
ORIGIN = "http://localhost:5173"
SETTINGS = EntraSettings(TENANT, AUDIENCE, "Gallery.Access")
DRAFT = {
    "title": "Blue Mountains",
    "description": "Early morning",
    "alt": "Hills in mist",
    "category": "Nature",
    "contentType": "image/jpeg",
    "size": 1024,
}


class OfflineStorage:
    def upload(self, photo, now):
        return UploadForm(
            "https://upload.example.invalid/",
            {
                "key": photo.original_key,
                "Content-Type": photo.draft.content_type,
                "x-amz-meta-luma-generation": str(photo.upload_generation),
            },
        )

    def media(self, key, now):
        if not key.startswith(("display/", "thumbnails/")):
            raise AssertionError("A raw original was requested.")
        signature = hashlib.sha256(key.encode()).hexdigest()
        return Media(
            f"https://media.example.invalid/{signature}", now + timedelta(seconds=MEDIA_SECONDS)
        )


class Clock:
    now = datetime(2026, 6, 1, tzinfo=UTC)

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += timedelta(seconds=seconds)


@pytest.fixture(scope="session")
def signing():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key()))
    jwk.update({"kid": "fixture", "use": "sig", "issuer": SETTINGS.issuer})
    return key, jwk


@dataclass
class Result:
    status: int
    data: dict | None
    headers: dict


class Harness:
    def __init__(self, signing):
        self.key, self.jwk = signing
        self.repository = MemoryRepository()
        self.clock = Clock()
        identifiers = count(1)
        self.gallery = Gallery(
            self.repository,
            OfflineStorage(),
            b"offline-cursor-key-only-for-tests!" * 2,
            self.clock,
            lambda: f"photo-{next(identifiers):06}",
        )
        self.auth = EntraAuthenticator(
            SETTINGS, SigningKeys(SETTINGS, lambda: {"keys": [self.jwk]})
        )
        self.api = Api(self.gallery, self.auth, frozenset({ORIGIN}))
        self.functions = {
            function.get_function_name(): function.get_user_function()
            for function in build_app(self.api).get_functions()
        }

    def token(
        self, oid=ALICE, *, values=None, remove=(), kid="fixture", key=None, algorithm="RS256"
    ):
        now = int(time())
        claims = {
            "iss": SETTINGS.issuer,
            "aud": AUDIENCE,
            "tid": TENANT,
            "oid": oid,
            "scp": SETTINGS.scope,
            "ver": "2.0",
            "name": "Test photographer",
            "exp": now + 300,
            "nbf": now - 1,
            "iat": now - 1,
        }
        claims.update(values or {})
        for claim in remove:
            claims.pop(claim)
        return jwt.encode(
            claims, self.key if key is None else key, algorithm=algorithm, headers={"kid": kid}
        )

    def request(self, method, path, *, user=None, headers=None, body=None):
        parameters = {}
        route_path = urlsplit(path).path.strip("/")
        route_parts = route_path.split("/")
        for route, operation, _methods in ROUTES:
            parts = route.split("/")
            if len(parts) == len(route_parts) and all(
                left == right or left == "{photo_id}"
                for left, right in zip(parts, route_parts, strict=True)
            ):
                if "{photo_id}" in parts:
                    parameters["photo_id"] = route_parts[parts.index("{photo_id}")]
                handler = self.functions[operation]
                break
        else:
            raise AssertionError(f"No fixture route for {route_path}")
        request_headers = dict(headers or {})
        if user:
            request_headers["Authorization"] = f"Bearer {self.token(user)}"
        if isinstance(body, dict):
            request_headers.setdefault("Content-Type", "application/json")
            body = json.dumps(body).encode()
        request = func.HttpRequest(
            method=method,
            url=f"http://localhost{path}",
            body=body or b"",
            headers=request_headers,
            route_params=parameters,
        )
        response = handler(request)
        raw = response.get_body()
        return Result(response.status_code, json.loads(raw) if raw else None, response.headers)

    def upload(self, key="fixture", user=ALICE, **overrides):
        return self.request(
            "POST",
            "/v1/uploads",
            user=user,
            headers={"Idempotency-Key": key},
            body=DRAFT | overrides,
        )

    def publish(self, key, user=ALICE, **overrides):
        uploaded = self.upload(key, user, **overrides)
        assert uploaded.status == 201, uploaded.data
        photo_id = uploaded.data["photoId"]
        assert self.repository.begin_processing(
            photo_id, f"original/{photo_id}", 1, "v1", self.clock()
        )
        assert self.repository.finish_processing(photo_id, "v1", True, self.clock())
        return photo_id


@pytest.fixture
def api(signing):
    return Harness(signing)
