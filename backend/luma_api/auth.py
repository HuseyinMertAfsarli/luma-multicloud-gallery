import hashlib
import http.client
import json
import re
from collections.abc import Callable
from threading import Lock
from time import monotonic
from typing import Protocol

import jwt
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey

from .config import EntraSettings, canonical_uuid
from .domain import Principal
from .errors import ApiError

KEY_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")


class Authenticator(Protocol):
    def authenticate(self, authorization: str | None) -> Principal: ...


def unauthorized() -> ApiError:
    return ApiError(401, "UNAUTHENTICATED", "A valid API access token is required.")


def fetch_entra_keys(settings: EntraSettings) -> object:
    connection = http.client.HTTPSConnection("login.microsoftonline.com", timeout=3)
    try:
        connection.request("GET", f"/{settings.tenant}/discovery/v2.0/keys")
        response = connection.getresponse()
        body = response.read(256 * 1024 + 1)
        if response.status != 200 or len(body) > 256 * 1024:
            raise ValueError("Invalid signing-key response.")
        return json.loads(body)
    finally:
        connection.close()


class SigningKeys:
    def __init__(
        self,
        settings: EntraSettings,
        fetch: Callable[[], object],
        clock: Callable[[], float] = monotonic,
    ) -> None:
        self.settings = settings
        self.fetch = fetch
        self.clock = clock
        self.lock = Lock()
        self.keys: dict[str, RSAPublicKey] = {}
        self.expires = float("-inf")
        self.next_refresh = float("-inf")

    def get(self, kid: str) -> RSAPublicKey:
        with self.lock:
            now = self.clock()
            if now < self.expires and kid in self.keys:
                return self.keys[kid]
            self._refresh(now)
            if self.clock() >= self.expires:
                raise self._unavailable()
            if kid not in self.keys:
                raise unauthorized()
            return self.keys[kid]

    def ensure_available(self) -> None:
        with self.lock:
            now = self.clock()
            if now >= self.expires:
                self._refresh(now)
            if self.clock() >= self.expires:
                raise self._unavailable()

    def _refresh(self, now: float) -> None:
        if now < self.next_refresh:
            return
        self.next_refresh = now + 30
        try:
            self.keys = self._parse(self.fetch())
        except (OSError, ValueError, http.client.HTTPException, jwt.PyJWTError):
            raise self._unavailable() from None
        refreshed = self.clock()
        self.expires = refreshed + 300
        self.next_refresh = refreshed + 30

    @staticmethod
    def _unavailable() -> ApiError:
        return ApiError(503, "AUTH_KEYS_UNAVAILABLE", "Signing keys are temporarily unavailable.")

    def _parse(self, payload: object) -> dict[str, RSAPublicKey]:
        entries = payload.get("keys") if isinstance(payload, dict) else None
        if not isinstance(entries, list) or not 1 <= len(entries) <= 100:
            raise ValueError("Invalid key set.")
        keys = {}
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            kid = entry.get("kid")
            issuer = entry.get("issuer")
            if not (
                isinstance(kid, str)
                and KEY_ID.fullmatch(kid)
                and entry.get("kty") == "RSA"
                and entry.get("use", "sig") == "sig"
                and entry.get("alg", "RS256") == "RS256"
                and (
                    issuer is None
                    or (
                        isinstance(issuer, str)
                        and issuer.replace("{tenantid}", self.settings.tenant)
                        == self.settings.issuer
                    )
                )
            ):
                continue
            key = jwt.PyJWK.from_dict(entry, algorithm="RS256").key
            if kid in keys or not isinstance(key, RSAPublicKey) or not 2048 <= key.key_size <= 8192:
                raise ValueError("Invalid RSA signing key.")
            keys[kid] = key
        if not keys:
            raise ValueError("No usable signing keys.")
        return keys


class EntraAuthenticator:
    def __init__(self, settings: EntraSettings, keys: SigningKeys) -> None:
        self.settings = settings
        self.keys = keys

    def authenticate(self, authorization: str | None) -> Principal:
        if not authorization or len(authorization) > 8192:
            raise unauthorized()
        parts = authorization.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            raise unauthorized()
        token = parts[1]
        try:
            header = jwt.get_unverified_header(token)
            kid = header.get("kid")
            if (
                header.get("alg") != "RS256"
                or not isinstance(kid, str)
                or not KEY_ID.fullmatch(kid)
                or "crit" in header
            ):
                raise unauthorized()
            claims = jwt.decode(
                token,
                self.keys.get(kid),
                algorithms=["RS256"],
                issuer=self.settings.issuer,
                audience=self.settings.audience,
                options={"require": ["exp", "nbf", "iss", "aud", "tid", "oid"], "strict_aud": True},
            )
            if (
                claims["tid"] != self.settings.tenant
                or claims.get("ver") != "2.0"
                or claims.get("idtyp") == "app"
                or type(claims["exp"]) is not int
                or type(claims["nbf"]) is not int
                or claims["nbf"] >= claims["exp"]
            ):
                raise unauthorized()
            oid = canonical_uuid(claims["oid"])
        except (jwt.PyJWTError, ValueError, TypeError, AttributeError, OverflowError) as exc:
            raise unauthorized() from exc
        scopes = claims.get("scp")
        if not isinstance(scopes, str) or not scopes.split():
            raise unauthorized()
        if self.settings.scope not in scopes.split():
            raise ApiError(403, "INSUFFICIENT_SCOPE", "The access token lacks the gallery scope.")
        identity = hashlib.sha256(f"{self.settings.tenant}/{oid}".encode()).hexdigest()
        name = claims.get("name")
        display_name = (
            "".join(ch for ch in name[:160] if ch.isprintable()).strip()
            if isinstance(name, str)
            else ""
        )
        return Principal(f"user_{identity}", display_name or "Luma photographer")
