"""Azure managed identity to AWS STS, with in-memory session credentials."""

import http.client
import ipaddress
import json
import logging
import xml.etree.ElementTree as xml
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from threading import Lock
from urllib.parse import urlencode, urlsplit

import jwt
from botocore.credentials import CredentialProvider, DeferredRefreshableCredentials

from .config import CONSUMER_TENANT, canonical_uuid
from .errors import unavailable

REGION = "eu-north-1"
STS_HOST = f"sts.{REGION}.amazonaws.com"
REFRESH_WINDOW = 360
SESSION_SECONDS = 900
MAX_RESPONSE = 64 * 1024
ROLE_SESSION_NAME = "luma-azure-functions"
STS_XML = "{https://sts.amazonaws.com/doc/2011-06-15/}"
APP_ROLE = "Luma.AwsExchange"


@dataclass(frozen=True, slots=True)
class ManagedIdentity:
    tenant: str
    client_id: str
    principal_id: str
    audience: str
    subject: str
    endpoint: str
    header: str = field(repr=False)

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> "ManagedIdentity":
        tenant = canonical_uuid(env.get("LUMA_ENTRA_TENANT_ID", ""))
        client = canonical_uuid(env.get("LUMA_AZURE_MI_CLIENT_ID", ""))
        principal = canonical_uuid(env.get("LUMA_AZURE_MI_PRINCIPAL_ID", ""))
        subject = canonical_uuid(env.get("LUMA_AWS_WORKLOAD_SUBJECT", ""))
        audience = env.get("LUMA_AWS_WORKLOAD_AUDIENCE", "")
        if (
            not audience.startswith("api://")
            or audience != f"api://{canonical_uuid(audience[6:])}"
            or audience == f"api://{env.get('LUMA_ENTRA_API_CLIENT_ID', '').lower()}"
            or tenant == CONSUMER_TENANT
        ):
            raise ValueError("Invalid workload tenant or audience.")
        endpoint = env.get("IDENTITY_ENDPOINT", "")
        url = urlsplit(endpoint)
        address = ipaddress.ip_address(url.hostname or "")
        header = env.get("IDENTITY_HEADER", "")
        if (
            url.scheme != "http"
            or not (address.is_loopback or address.is_link_local)
            or url.username is not None
            or url.password is not None
            or url.port == 0
            or url.path != "/msi/token"
            or url.query
            or url.fragment
            or not header
            or len(header) > 8192
            or any(not 33 <= ord(char) <= 126 for char in header)
        ):
            raise ValueError("Invalid managed identity endpoint configuration.")
        return cls(tenant, client, principal, audience, subject, endpoint, header)

    def access_token(self, now: datetime) -> str:
        url = urlsplit(self.endpoint)
        query = urlencode(
            {"api-version": "2019-08-01", "resource": self.audience, "client_id": self.client_id}
        )
        body = request(
            http.client.HTTPConnection(url.hostname, url.port, timeout=2),
            "GET",
            f"{url.path}?{query}",
            {"X-IDENTITY-HEADER": self.header},
        )
        document = json.loads(body)
        token = document["access_token"]
        if not isinstance(token, str) or not 1 <= len(token) <= 16384:
            raise ValueError("Invalid workload token response.")
        # These checks reject mismatched configuration before sending the token.
        # STS verifies the signature and independently enforces the IAM trust policy.
        claims = jwt.decode(token, options={"verify_signature": False})
        expiry = claims.get("exp")
        if (
            claims.get("ver") != "1.0"
            or claims.get("iss") != f"https://sts.windows.net/{self.tenant}/"
            or claims.get("tid") != self.tenant
            or claims.get("aud") != self.audience
            or claims.get("sub") != self.subject
            or claims.get("oid") != self.principal_id
            or claims.get("appid") != self.client_id
            or claims.get("roles") != [APP_ROLE]
            or "azp" in claims
            or "scp" in claims
            or type(expiry) is not int
            or expiry <= now.timestamp() + 30
        ):
            raise ValueError("Workload token claims do not match the configured identity.")
        return token


def request(
    connection: http.client.HTTPConnection,
    method: str,
    path: str,
    headers: dict[str, str],
    body: str | None = None,
) -> bytes:
    try:
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        if response.status != 200:
            raise ValueError("Workload credential endpoint rejected the request.")
        data = response.read(MAX_RESPONSE + 1)
        if len(data) > MAX_RESPONSE:
            raise ValueError("Workload credential response is too large.")
        return data
    finally:
        connection.close()


@dataclass(frozen=True, slots=True, repr=False)
class SessionCredentials:
    access_key: str
    secret_key: str
    session_token: str
    expires_at: datetime

    def metadata(self) -> dict[str, str]:
        return {
            "access_key": self.access_key,
            "secret_key": self.secret_key,
            "token": self.session_token,
            "expiry_time": self.expires_at.isoformat(),
        }


def exchange(token: str, role: str) -> SessionCredentials:
    body = request(
        http.client.HTTPSConnection(STS_HOST, timeout=3),
        "POST",
        "/",
        {"Content-Type": "application/x-www-form-urlencoded"},
        urlencode(
            {
                "Action": "AssumeRoleWithWebIdentity",
                "Version": "2011-06-15",
                "RoleArn": role,
                "RoleSessionName": ROLE_SESSION_NAME,
                "WebIdentityToken": token,
                "DurationSeconds": SESSION_SECONDS,
            }
        ),
    )
    # The expected AWS response does not require entities or a document type.
    if b"<!" in body:
        raise ValueError("Invalid STS response.")
    result = xml.fromstring(body).find(f".//{STS_XML}Credentials")
    if result is None:
        raise ValueError("STS did not return credentials.")
    access, secret, session, expires = [
        result.findtext(f"{STS_XML}{name}") or ""
        for name in ("AccessKeyId", "SecretAccessKey", "SessionToken", "Expiration")
    ]
    if not access or not secret or not session:
        raise ValueError("STS returned incomplete temporary credentials.")
    return SessionCredentials(access, secret, session, datetime.fromisoformat(expires))


class WorkloadRefreshableCredentials(DeferredRefreshableCredentials):
    # The pinned SDK exposes these refresh thresholds as class attributes.
    _advisory_refresh_timeout = REFRESH_WINDOW
    _mandatory_refresh_timeout = REFRESH_WINDOW


class WorkloadCredentials(CredentialProvider):
    METHOD = "assume-role-with-web-identity"

    def __init__(
        self,
        identity: ManagedIdentity,
        role: str,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self.identity = identity
        self.role = role
        self.clock = clock
        self._lock = Lock()
        self._session: SessionCredentials | None = None
        self._retry_after: datetime | None = None

    def current(self) -> SessionCredentials:
        with self._lock:
            now = self.clock()
            if self._session and self._session.expires_at > now + timedelta(seconds=REFRESH_WINDOW):
                return self._session
            if self._retry_after and now < self._retry_after:
                raise unavailable()
            try:
                result = exchange(self.identity.access_token(now), self.role)
                if result.expires_at <= self.clock() + timedelta(seconds=REFRESH_WINDOW):
                    raise ValueError("STS session is too short.")
            except (
                OSError,
                http.client.HTTPException,
                ValueError,
                TypeError,
                KeyError,
                jwt.PyJWTError,
                xml.ParseError,
            ):
                self._retry_after = self.clock() + timedelta(seconds=5)
                raise unavailable() from None
            self._session = result
            return result

    def load(self) -> DeferredRefreshableCredentials:
        # These SDK trace namespaces can include signed headers and request data.
        for name in ("botocore.endpoint", "botocore.auth", "botocore.parsers", "urllib3"):
            logging.getLogger(name).setLevel(logging.WARNING)
        return WorkloadRefreshableCredentials(
            refresh_using=lambda: self.current().metadata(),
            method=self.METHOD,
            time_fetcher=self.clock,
        )

    def check_signature_lifetime(self, seconds: int) -> None:
        if self.current().expires_at <= self.clock() + timedelta(seconds=seconds + 30):
            raise unavailable()
