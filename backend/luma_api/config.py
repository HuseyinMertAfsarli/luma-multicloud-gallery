import re
from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import urlsplit
from uuid import UUID

CONSUMER_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad"


def canonical_uuid(value: str) -> str:
    canonical = str(UUID(value))
    if canonical != value.lower() or canonical == str(UUID(int=0)):
        raise ValueError("Expected a nonzero GUID.")
    return canonical


@dataclass(frozen=True, slots=True)
class EntraSettings:
    tenant: str
    audience: str
    scope: str

    def __post_init__(self) -> None:
        if (
            self.tenant != canonical_uuid(self.tenant)
            or self.tenant == CONSUMER_TENANT
            or self.audience != canonical_uuid(self.audience)
            or not re.fullmatch(r"[A-Za-z][A-Za-z0-9._-]{0,127}", self.scope)
        ):
            raise ValueError("Invalid Entra configuration.")

    @property
    def issuer(self) -> str:
        return f"https://login.microsoftonline.com/{self.tenant}/v2.0"


@dataclass(frozen=True, slots=True)
class Settings:
    entra: EntraSettings
    origins: frozenset[str]


def load_settings(env: Mapping[str, str]) -> Settings:
    entra = EntraSettings(
        canonical_uuid(env.get("LUMA_ENTRA_TENANT_ID", "")),
        canonical_uuid(env.get("LUMA_ENTRA_API_CLIENT_ID", "")),
        env.get("LUMA_ENTRA_SCOPE", ""),
    )
    origins = frozenset(
        item.strip() for item in env.get("LUMA_CORS_ORIGINS", "").split(",") if item.strip()
    )
    if len(origins) > 16:
        raise ValueError("Too many CORS origins.")
    for origin in origins:
        url = urlsplit(origin)
        if (
            not url.hostname
            or url.username is not None
            or url.password is not None
            or not re.fullmatch(r"[A-Za-z0-9.:-]+|\[::1\](?::[0-9]+)?", url.netloc)
            or origin != f"{url.scheme}://{url.netloc}"
            or origin != origin.lower()
            or url.port == 0
            or not (
                url.scheme == "https"
                or (url.scheme == "http" and url.hostname in {"localhost", "127.0.0.1", "::1"})
            )
        ):
            raise ValueError("Invalid CORS origin.")
    return Settings(entra, origins)
