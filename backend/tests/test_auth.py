import logging
from time import time

import azure.functions as func
import pytest
from conftest import ALICE, AUDIENCE, SETTINGS, TENANT, Clock
from cryptography.hazmat.primitives.asymmetric import rsa

from function_app import host_api
from luma_api.auth import EntraAuthenticator, SigningKeys
from luma_api.aws_runtime import aws_settings, build_aws_gallery
from luma_api.config import load_settings
from luma_api.errors import ApiError


def test_explicit_aws_runtime_uses_only_web_identity(tmp_path, monkeypatch):
    token = tmp_path / "federation-fixture"
    token.touch()
    monkeypatch.setenv("AWS_ENDPOINT_URL", "https://ignored.example.invalid")
    monkeypatch.setenv("AWS_PROFILE", "ignored-workstation-profile")
    env = {
        "LUMA_ENTRA_TENANT_ID": TENANT,
        "LUMA_ENTRA_API_CLIENT_ID": AUDIENCE,
        "LUMA_ENTRA_SCOPE": SETTINGS.scope,
        "LUMA_PERSISTENCE": "aws",
        "LUMA_AWS_REGION": "eu-north-1",
        "LUMA_DYNAMO_TABLE": "fixture-photos",
        "LUMA_PHOTO_BUCKET": "fixture-private",
        "LUMA_AWS_ROLE_ARN": "arn:aws:iam::000000000000:role/fixture",
        "LUMA_AWS_TOKEN_FILE": str(token),
        "LUMA_CURSOR_SECRET": "synthetic application fixture for cursor signing",
    }
    gallery = build_aws_gallery(aws_settings(env))
    for client in (gallery.repository.store.client, gallery.storage.client):
        assert client.meta.region_name == "eu-north-1"
        assert "example.invalid" not in client.meta.endpoint_url
        assert client._request_signer._credentials.method == "assume-role-with-web-identity"
    assert gallery.storage.client.meta.endpoint_url == "https://s3.eu-north-1.amazonaws.com"
    assert gallery.storage.client.meta.config.s3["addressing_style"] == "virtual"
    # The explicit file-based adapter remains usable for local tooling. The
    # production Functions composition only enables the managed identity path.
    assert not host_api(env).ready
    for setting in ("LUMA_AWS_TOKEN_FILE", "LUMA_AWS_ROLE_ARN", "LUMA_CURSOR_SECRET"):
        assert not host_api({**env, setting: ""}).ready


@pytest.mark.parametrize(
    "authorization",
    [None, "", "Basic fixture", "Bearer broken-token", "Bearer a.b.c", "Bearer " + "x" * 8192],
)
def test_invalid_authorization_header(api, authorization):
    headers = {} if authorization is None else {"Authorization": authorization}
    result = api.request("GET", "/v1/me", headers=headers)
    assert result.status == 401
    assert result.headers["WWW-Authenticate"] == "Bearer"
    assert result.data["error"]["code"] == "UNAUTHENTICATED"


@pytest.mark.parametrize(
    ("claims", "removed", "status"),
    [
        ({"iss": "https://issuer.example.invalid/v2.0"}, (), 401),
        ({"tid": "00000000-0000-0000-0000-000000000999"}, (), 401),
        ({"aud": "different-audience"}, (), 401),
        ({"aud": [AUDIENCE]}, (), 401),
        ({"exp": 1, "nbf": 0}, (), 401),
        ({"nbf": int(time()) + 240}, (), 401),
        ({"exp": float("inf")}, (), 401),
        ({"ver": "1.0"}, (), 401),
        ({"idtyp": "app"}, (), 401),
        ({"oid": "invalid"}, (), 401),
        ({}, ("nbf",), 401),
        ({}, ("exp",), 401),
        ({}, ("scp",), 401),
        ({"scp": "Different.Scope"}, (), 403),
        ({"scp": ["Gallery.Access"]}, (), 401),
    ],
)
def test_invalid_token_claims(api, claims, removed, status):
    token = api.token(values=claims, remove=removed)
    result = api.request("GET", "/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert result.status == status
    assert token not in str(result.data)


def test_wrong_signature_unsigned_and_disallowed_algorithm(api):
    wrong = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    tokens = [
        api.token(key=wrong),
        api.token(algorithm="none", key=""),
        api.token(algorithm="HS256", key="non-production-synthetic-key" * 2),
    ]
    for token in tokens:
        assert (
            api.request("GET", "/v1/me", headers={"Authorization": f"Bearer {token}"}).status == 401
        )


def test_user_endpoint_rejects_the_signed_workload_token_shape(api):
    token = api.token(
        values={
            "iss": f"https://sts.windows.net/{TENANT}/",
            "aud": "api://00000000-0000-4000-8000-000000000010",
            "ver": "1.0",
            "appid": "00000000-0000-4000-8000-000000000011",
            "roles": ["Luma.AwsExchange"],
        },
        remove=("scp",),
    )
    for path in ("/v1/me", "/v1/me/photos", "/v1/me/likes"):
        result = api.request("GET", path, headers={"Authorization": f"Bearer {token}"})
        assert result.status == 401
        assert token not in str(result.data)


def test_profile_uses_only_validated_identity(api):
    one = api.request(
        "GET", "/v1/me?userId=imposter", user=ALICE, headers={"X-User-Id": "attacker"}
    )
    two = api.request("GET", "/v1/me", user=ALICE)
    assert one.status == 200 and one.data == two.data
    assert one.data["displayName"] == "Test photographer"
    assert one.data["id"].startswith("user_")
    assert ALICE not in str(one.data)


def test_forged_upload_identity_is_rejected(api):
    for field in ("userId", "ownerId", "likeCount", "storageKey"):
        result = api.upload(key=field, **{field: "supplied-by-client"})
        assert result.status == 400 and result.data["error"]["fields"].get("body")


def test_jwks_rotation_limits_and_expiry(api):
    monotonic = Clock()
    fetch_count = 0
    fixture_jwk = dict(api.jwk)

    def fetch():
        nonlocal fetch_count
        fetch_count += 1
        return {"keys": [fixture_jwk]}

    keys = SigningKeys(SETTINGS, fetch, lambda: monotonic().timestamp())
    auth = EntraAuthenticator(SETTINGS, keys)
    assert auth.authenticate("Bearer " + api.token()).user_id
    for idx in range(15):
        with pytest.raises(ApiError) as error:
            auth.authenticate("Bearer " + api.token(kid=f"unknown-{idx}"))
        assert error.value.status == 401
    assert fetch_count == 1
    fixture_jwk["kid"] = "rotated"
    monotonic.advance(30)
    assert auth.authenticate("Bearer " + api.token(kid="rotated")).user_id
    assert fetch_count == 2
    monotonic.advance(301)

    def failed_fetch():
        raise OSError("internal data must not be returned")

    keys.fetch = failed_fetch
    for _ in range(2):
        with pytest.raises(ApiError) as error:
            auth.authenticate("Bearer " + api.token(kid="rotated"))
        assert error.value.code == "AUTH_KEYS_UNAVAILABLE"


@pytest.mark.parametrize(
    "origins",
    [
        "*",
        "http://example.net",
        "https://example.net/path",
        "https://user@example.net",
        "https://example.net:0",
    ],
)
def test_configuration_rejects_invalid_origins(origins):
    with pytest.raises(ValueError):
        load_settings(
            {
                "LUMA_ENTRA_TENANT_ID": TENANT,
                "LUMA_ENTRA_API_CLIENT_ID": AUDIENCE,
                "LUMA_ENTRA_SCOPE": SETTINGS.scope,
                "LUMA_CORS_ORIGINS": origins,
            }
        )


def test_production_host_has_no_fixture_mode():
    valid = {
        "LUMA_ENTRA_TENANT_ID": TENANT,
        "LUMA_ENTRA_API_CLIENT_ID": AUDIENCE,
        "LUMA_ENTRA_SCOPE": SETTINGS.scope,
        "LUMA_ALLOW_TEST_AUTH": "true",
    }
    for settings in ({}, valid):
        api = host_api(settings)
        assert not api.ready
        request = func.HttpRequest(
            "GET", "http://localhost/v1/me", body=b"", headers={"X-User-Id": "alice"}
        )
        assert api.handle(request, "profile", ("GET",)).status_code == 503


def test_exception_and_request_secrets_are_not_logged(api, caplog):
    sensitive = "synthetic-sensitive-value"

    def failure(_photo_id, _viewer):
        raise RuntimeError(sensitive)

    api.gallery.detail = failure
    with caplog.at_level(logging.ERROR, logger="luma.http"):
        response = api.request(
            "GET", f"/v1/photos/{sensitive}", user=ALICE, headers={"X-Secret": sensitive}
        )
    assert response.status == 500
    assert sensitive not in caplog.text and sensitive not in str(response.data)
    assert response.data["error"]["requestId"] == response.headers["X-Request-Id"]
    assert "detail" in caplog.text
