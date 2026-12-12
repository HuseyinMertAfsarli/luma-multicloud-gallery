import base64
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from urllib.parse import parse_qs, urlsplit

import azure.functions as func
import jwt
import pytest
from conftest import ALICE, AUDIENCE, SETTINGS, TENANT

import function_app
from luma_api import workload
from luma_api.aws_runtime import aws_settings, build_aws_gallery
from luma_api.errors import ApiError

CLIENT = "00000000-0000-4000-8000-000000000011"
PRINCIPAL = "00000000-0000-4000-8000-000000000012"
SUBJECT = "00000000-0000-4000-8000-000000000013"
RESOURCE = "api://00000000-0000-4000-8000-000000000014"
IDENTITY_HEADER = "synthetic-identity-header"
SESSION_TOKEN = "synthetic-temporary-session"


@pytest.fixture
def env():
    return {
        "LUMA_ENTRA_TENANT_ID": TENANT,
        "LUMA_ENTRA_API_CLIENT_ID": AUDIENCE,
        "LUMA_ENTRA_SCOPE": SETTINGS.scope,
        "LUMA_PERSISTENCE": "aws",
        "LUMA_AWS_REGION": "eu-north-1",
        "LUMA_DYNAMO_TABLE": "fixture-gallery",
        "LUMA_PHOTO_BUCKET": "fixture-photos",
        "LUMA_AWS_ROLE_ARN": "arn:aws:iam::000000000000:role/luma-student-azure-runtime",
        "LUMA_CURSOR_SECRET": "a" * 64,
        "LUMA_AWS_CREDENTIAL_SOURCE": "azure_managed_identity",
        "LUMA_AZURE_MI_CLIENT_ID": CLIENT,
        "LUMA_AZURE_MI_PRINCIPAL_ID": PRINCIPAL,
        "LUMA_AWS_WORKLOAD_SUBJECT": SUBJECT,
        "LUMA_AWS_WORKLOAD_AUDIENCE": RESOURCE,
        "IDENTITY_ENDPOINT": "http://127.0.0.1:8181/msi/token",
        "IDENTITY_HEADER": IDENTITY_HEADER,
    }


def synthetic_token(now, **overrides):
    claims = {
        "iss": f"https://sts.windows.net/{TENANT}/",
        "ver": "1.0",
        "tid": TENANT,
        "appid": CLIENT,
        "oid": PRINCIPAL,
        "sub": SUBJECT,
        "aud": RESOURCE,
        "roles": [workload.APP_ROLE],
        "exp": int(now.timestamp()) + 1000,
        **overrides,
    }
    return jwt.encode(claims, key="", algorithm="none")


@pytest.fixture
def endpoints(monkeypatch):
    now = datetime.now(UTC)
    calls = []

    def request(connection, method, path, headers, body=None):
        if method == "GET":
            assert connection.host == "127.0.0.1" and connection.port == 8181
            assert connection.timeout == 2 and headers == {"X-IDENTITY-HEADER": IDENTITY_HEADER}
            url = urlsplit(path)
            assert url.path == "/msi/token"
            assert parse_qs(url.query) == {
                "api-version": ["2019-08-01"],
                "resource": [RESOURCE],
                "client_id": [CLIENT],
            }
            calls.append("identity")
            return json.dumps({"access_token": synthetic_token(now)}).encode()
        assert method == "POST" and path == "/"
        assert connection.host == "sts.eu-north-1.amazonaws.com" and connection.timeout == 3
        assert headers == {"Content-Type": "application/x-www-form-urlencoded"}
        query = parse_qs(body)
        assert query["Action"] == ["AssumeRoleWithWebIdentity"]
        assert query["Version"] == ["2011-06-15"]
        assert query["DurationSeconds"] == ["900"]
        assert query["RoleArn"] == ["arn:aws:iam::000000000000:role/luma-student-azure-runtime"]
        assert query["WebIdentityToken"] == [synthetic_token(now)]
        calls.append("sts")
        expiry = (now + timedelta(seconds=900)).isoformat()
        return f"""<AssumeRoleWithWebIdentityResponse xmlns="https://sts.amazonaws.com/doc/2011-06-15/">
          <AssumeRoleWithWebIdentityResult><Credentials><AccessKeyId>fixture-access-id</AccessKeyId>
            <SecretAccessKey>fixture-temporary-secret</SecretAccessKey>
            <SessionToken>{SESSION_TOKEN}</SessionToken><Expiration>{expiry}</Expiration>
          </Credentials></AssumeRoleWithWebIdentityResult></AssumeRoleWithWebIdentityResponse>""".encode()

    monkeypatch.setattr(workload, "request", request)
    return calls


def test_uses_only_explicit_managed_identity_without_ambient_aws(env, endpoints, monkeypatch):
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "fixture-ambient-access")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "fixture-ambient-secret")
    monkeypatch.setenv("AWS_PROFILE", "fixture-ambient-profile")
    monkeypatch.setenv("AWS_ENDPOINT_URL", "https://ignored.example.invalid")
    settings = aws_settings(env)
    gallery = build_aws_gallery(settings)
    clients = (gallery.repository.store.client, gallery.storage.client)
    for client in clients:
        assert client.meta.region_name == "eu-north-1"
        assert "ignored" not in client.meta.endpoint_url
        credentials = client._request_signer._credentials
        assert credentials.get_frozen_credentials().token == SESSION_TOKEN
    assert endpoints == ["identity", "sts"]
    assert env["LUMA_CURSOR_SECRET"] not in repr(settings)
    assert IDENTITY_HEADER not in repr(settings.identity)


@pytest.mark.parametrize(
    "setting",
    [
        "LUMA_AWS_CREDENTIAL_SOURCE",
        "LUMA_AZURE_MI_CLIENT_ID",
        "LUMA_AZURE_MI_PRINCIPAL_ID",
        "LUMA_AWS_WORKLOAD_AUDIENCE",
        "LUMA_AWS_WORKLOAD_SUBJECT",
        "LUMA_AWS_ROLE_ARN",
        "IDENTITY_ENDPOINT",
        "IDENTITY_HEADER",
        "LUMA_CURSOR_SECRET",
    ],
)
def test_incomplete_production_configuration_has_no_network_fallback(env, endpoints, setting):
    assert not function_app.host_api({**env, setting: ""}).ready
    assert not endpoints


@pytest.mark.parametrize(
    "value",
    [
        "@Microsoft.KeyVault(SecretUri=https://fixture.vault.azure.net/secrets/key/)",
        "  @microsoft.keyvault(SecretUri=https://fixture.vault.azure.net/secrets/key/)",
        " " * 64,
    ],
)
def test_unresolved_or_invalid_cursor_secret_is_rejected(env, endpoints, value):
    with pytest.raises(ValueError, match="durable adapter configuration"):
        aws_settings({**env, "LUMA_CURSOR_SECRET": value})
    assert not function_app.host_api({**env, "LUMA_CURSOR_SECRET": value}).ready
    assert not endpoints


@pytest.mark.parametrize(
    "endpoint", ["https://127.0.0.1/msi/token", "http://example.net/msi/token"]
)
def test_managed_identity_header_cannot_leave_platform_endpoint(env, endpoint):
    with pytest.raises(ValueError):
        aws_settings({**env, "IDENTITY_ENDPOINT": endpoint})


@pytest.mark.parametrize(
    "claims",
    [
        {"sub": CLIENT},
        {"oid": SUBJECT},
        {"appid": PRINCIPAL},
        {"ver": "2.0"},
        {"aud": AUDIENCE},
        {"azp": CLIENT},
        {"scp": "Gallery.Access"},
        {"roles": []},
        {"exp": 1},
    ],
)
def test_mismatched_workload_token_never_reaches_sts(env, monkeypatch, claims):
    calls = []
    now = datetime.now(UTC)

    def request(_connection, method, *_):
        calls.append(method)
        return json.dumps({"access_token": synthetic_token(now, **claims)}).encode()

    monkeypatch.setattr(workload, "request", request)
    settings = aws_settings(env)
    with pytest.raises(ApiError, match="SERVICE_UNAVAILABLE"):
        workload.WorkloadCredentials(settings.identity, settings.role, lambda: now).current()
    assert calls == ["GET"]


@pytest.mark.parametrize("failing_step", ["GET", "POST"])
def test_endpoint_failures_fail_closed_and_hide_sensitive_details(
    env, monkeypatch, api, caplog, failing_step
):
    now = datetime.now(UTC)
    request_methods = []
    token = synthetic_token(now)

    def request(_connection, method, *_):
        request_methods.append(method)
        if method == failing_step:
            raise OSError(f"{IDENTITY_HEADER} {token} {SESSION_TOKEN}")
        return json.dumps({"access_token": token}).encode()

    monkeypatch.setattr(workload, "request", request)
    monkeypatch.setattr(function_app, "fetch_entra_keys", lambda _: {"keys": [api.jwk]})
    host = function_app.host_api(env)
    assert not host.ready
    request = func.HttpRequest("GET", "https://fixture.invalid/v1/photos", body=b"")
    response = host.handle(request, "gallery", ("GET",))
    assert response.status_code == 503
    assert request_methods == (["GET"] if failing_step == "GET" else ["GET", "POST"])
    for secret in (IDENTITY_HEADER, token, SESSION_TOKEN, env["LUMA_CURSOR_SECRET"]):
        assert secret not in caplog.text and secret.encode() not in response.get_body()


def test_jwks_failure_keeps_host_closed_without_exchanging_sts(env, monkeypatch, endpoints):
    def unavailable(_):
        raise OSError("synthetic fetch failure")

    monkeypatch.setattr(function_app, "fetch_entra_keys", unavailable)
    assert not function_app.host_api(env).ready
    assert not endpoints


def test_configured_host_checks_signing_keys_and_sts(env, api, monkeypatch, endpoints):
    monkeypatch.setattr(function_app, "fetch_entra_keys", lambda _: {"keys": [api.jwk]})
    host = function_app.host_api(env)
    assert host.ready and host.ready
    assert endpoints == ["identity", "sts"]


def test_concurrent_boto_refreshes_share_one_session(env, monkeypatch):
    now = datetime.now(UTC)
    time = [now]
    calls = []
    settings = aws_settings(env)
    monkeypatch.setattr(workload.ManagedIdentity, "access_token", lambda *_: "synthetic")

    def exchange(*_):
        calls.append(time[0])
        return workload.SessionCredentials(
            "fixture-id", "fixture-secret", str(len(calls)), time[0] + timedelta(seconds=900)
        )

    monkeypatch.setattr(workload, "exchange", exchange)
    session = workload.WorkloadCredentials(settings.identity, settings.role, lambda: time[0])
    credentials = session.load()
    assert credentials.get_frozen_credentials().token == "1"
    time[0] += timedelta(seconds=541)
    barrier = Barrier(8)

    def refresh():
        barrier.wait(timeout=3)
        return credentials.get_frozen_credentials().token

    with ThreadPoolExecutor(max_workers=8) as pool:
        assert [future.result() for future in [pool.submit(refresh) for _ in range(8)]] == ["2"] * 8
    assert len(calls) == 2


def test_failed_refresh_is_throttled_and_can_recover(env, monkeypatch):
    now = [datetime.now(UTC)]
    settings = aws_settings(env)
    calls = []
    monkeypatch.setattr(workload.ManagedIdentity, "access_token", lambda *_: "synthetic")

    def exchange(*_):
        calls.append(now[0])
        if len(calls) == 1:
            raise TimeoutError("synthetic timeout")
        return workload.SessionCredentials(
            "fixture-id", "fixture-secret", SESSION_TOKEN, now[0] + timedelta(seconds=900)
        )

    monkeypatch.setattr(workload, "exchange", exchange)
    cache = workload.WorkloadCredentials(settings.identity, settings.role, lambda: now[0])
    for _ in range(3):
        with pytest.raises(ApiError):
            cache.current()
    assert len(calls) == 1
    now[0] += timedelta(seconds=6)
    assert cache.current().session_token == SESSION_TOKEN
    assert len(calls) == 2


def test_media_and_upload_use_a_safe_signing_window(env, monkeypatch, api):
    now = datetime.now(UTC)
    current = [now]
    expiry = [now + timedelta(seconds=900)]
    settings = aws_settings(env)
    monkeypatch.setattr(workload.ManagedIdentity, "access_token", lambda *_: "synthetic")
    monkeypatch.setattr(
        workload,
        "exchange",
        lambda *_: workload.SessionCredentials(
            "fixture-id", "fixture-secret", SESSION_TOKEN, expiry[0]
        ),
    )
    session = workload.WorkloadCredentials(settings.identity, settings.role, lambda: current[0])
    gallery = build_aws_gallery(settings, session)
    media = gallery.storage.media("display/fixture", now)
    assert media.expires_at <= expiry[0] and media.expires_at > now
    template = api.gallery
    template.storage = gallery.storage
    signed = api.upload(user=ALICE, key="healthy-session")
    assert signed.status == 201
    policy = json.loads(base64.b64decode(signed.data["fields"]["policy"]))
    assert now < datetime.fromisoformat(policy["expiration"]) <= expiry[0]
    current[0] += timedelta(seconds=850)
    result = api.upload(user=ALICE, key="expiring-session")
    assert result.status == 503
    assert SESSION_TOKEN not in str(result.data)
    with pytest.raises(ApiError):
        gallery.storage.media("display/fixture", current[0])
