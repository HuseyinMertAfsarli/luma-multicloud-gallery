import base64
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import boto3
import pytest
from botocore.config import Config
from conftest import ALICE, BOB, DRAFT

from luma_api.domain import MAX_BYTES, UPLOAD_SECONDS, Draft, Photo, Principal
from luma_api.storage import S3Storage


@pytest.mark.parametrize("content_type", ["image/jpeg", "image/png", "image/webp"])
def test_authorizes_supported_upload_at_exact_limit(api, content_type):
    result = api.upload(contentType=content_type, size=MAX_BYTES)
    assert result.status == 201
    assert result.data["method"] == "POST" and result.data["kind"] == "presigned"
    assert result.data["fields"]["Content-Type"] == content_type
    assert result.data["fields"]["key"] == f"original/{result.data['photoId']}"
    assert urlsplit(result.data["url"]).scheme == "https"
    assert (
        api.request("GET", f"/v1/photos/{result.data['photoId']}/status", user=ALICE).data["status"]
        == "pending"
    )


@pytest.mark.parametrize(
    ("changes", "status"),
    [
        ({"contentType": "image/svg+xml"}, 415),
        ({"contentType": {}}, 415),
        ({"size": MAX_BYTES + 1}, 413),
        ({"size": 0}, 400),
        ({"size": -1}, 400),
        ({"size": True}, 400),
        ({"size": "1024"}, 400),
        ({"size": 128.0}, 400),
        ({"size": None}, 400),
        ({"category": "bad"}, 400),
        ({"category": []}, 400),
        ({"title": " "}, 400),
        ({"title": "a" * 101}, 400),
        ({"title": "\x00"}, 400),
        ({"description": "a" * 1001}, 400),
        ({"description": None}, 400),
        ({"alt": "a" * 181}, 400),
    ],
)
def test_upload_validation(api, changes, status):
    result = api.upload(**changes)
    assert result.status == status
    assert result.data["error"]["requestId"] == result.headers["X-Request-Id"]


@pytest.mark.parametrize(
    ("body", "status"),
    [
        (b"{", 400),
        (b"[]", 400),
        (b"\xff", 400),
        (b'{"size":NaN}', 400),
        (b'{"size":1,"size":2}', 400),
        (b"[" * 2000, 400),
        (b" " * 17000, 413),
    ],
)
def test_bad_json_and_body_limits(api, body, status):
    result = api.request(
        "POST",
        "/v1/uploads",
        user=ALICE,
        body=body,
        headers={
            "Idempotency-Key": "key",
            "Content-Type": "application/json",
        },
    )
    assert result.status == status


def test_content_type_and_idempotency_header_required(api):
    assert api.request("POST", "/v1/uploads", user=ALICE, body=DRAFT).status == 400
    assert (
        api.request(
            "POST", "/v1/uploads", user=ALICE, headers={"Idempotency-Key": "key"}, body=b"{}"
        ).status
        == 415
    )


def test_idempotent_upload_retries_and_conflicts(api):
    one = api.upload()
    two = api.upload()
    conflict = api.upload(title="Different")
    assert one.data == two.data and both_ids(api, ALICE) == [one.data["photoId"]]
    assert conflict.status == 409 and conflict.data["error"]["code"] == "IDEMPOTENCY_CONFLICT"
    assert api.upload(user=BOB).data["photoId"] != one.data["photoId"]


def both_ids(api, owner):
    return [item["id"] for item in api.request("GET", "/v1/me/photos", user=owner).data["items"]]


def test_concurrent_reservations_and_expiry_capacity(api):
    principal = Principal("quota-subject", "Quota fixture")
    draft = Draft("Title", "Description", "Alt", "Nature", "image/jpeg", 100)

    def submit(number):
        try:
            return api.gallery.authorize(principal, draft, f"quota-{number}")["photoId"]
        except Exception as error:
            assert error.code == "UPLOAD_QUOTA"
            return None

    with ThreadPoolExecutor(max_workers=12) as pool:
        ids = [result for result in pool.map(submit, range(40)) if result]
    assert len(set(ids)) == 20
    api.clock.advance(UPLOAD_SECONDS)
    assert submit(99) is not None


def test_expiry_renewal_preserves_key_and_rejects_late_generation(api):
    first = api.upload().data
    photo_id = first["photoId"]
    api.clock.advance(UPLOAD_SECONDS)
    status = api.request("GET", f"/v1/photos/{photo_id}/status", user=ALICE)
    assert status.data["status"] == "expired"
    assert api.upload().data["error"]["code"] == "UPLOAD_EXPIRED"
    assert api.request("POST", f"/v1/uploads/{photo_id}/renew", user=BOB).status == 403
    renewed = api.request("POST", f"/v1/uploads/{photo_id}/renew", user=ALICE)
    retry = api.request("POST", f"/v1/uploads/{photo_id}/renew", user=ALICE)
    assert renewed.status == 200 and renewed.data == retry.data
    assert renewed.data["photoId"] == photo_id
    assert renewed.data["fields"]["key"] == first["fields"]["key"]
    assert renewed.data["expiresAt"] > first["expiresAt"]
    assert not api.repository.begin_processing(
        photo_id, f"original/{photo_id}", 1, "old", api.clock()
    )
    assert api.repository.begin_processing(photo_id, f"original/{photo_id}", 2, "new", api.clock())


def test_processing_failures_and_duplicate_events(api):
    photo_id = api.upload().data["photoId"]
    path = f"/v1/photos/{photo_id}"
    assert not api.repository.begin_processing(photo_id, "unexpected-key", 1, "v1", api.clock())
    assert api.repository.begin_processing(photo_id, f"original/{photo_id}", 1, "v1", api.clock())
    assert not api.repository.begin_processing(
        photo_id, f"original/{photo_id}", 1, "v1", api.clock()
    )
    assert api.request("GET", path + "/status", user=ALICE).data["status"] == "processing"
    assert not api.repository.finish_processing(photo_id, "v2", True, api.clock())
    assert api.repository.finish_processing(photo_id, "v1", False, api.clock())
    assert not api.repository.finish_processing(photo_id, "v1", True, api.clock())
    status = api.request("GET", path + "/status", user=ALICE).data
    assert status["status"] == "failed" and status["failure"]["code"] == "PROCESSING_FAILED"
    assert "media" not in status
    assert api.request("GET", path).status == 404
    assert api.request("GET", "/v1/photos").data["items"] == []


def test_processing_timeout_rejects_late_completion(api):
    photo_id = api.upload().data["photoId"]
    assert api.repository.begin_processing(photo_id, f"original/{photo_id}", 1, "v1", api.clock())
    api.clock.advance(900)
    assert (
        api.request("GET", f"/v1/photos/{photo_id}/status", user=ALICE).data["status"] == "failed"
    )
    assert not api.repository.finish_processing(photo_id, "v1", True, api.clock())


def test_sigv4_policy_is_generated_offline(api, monkeypatch, tmp_path):
    for name in ("AWS_CONFIG_FILE", "AWS_SHARED_CREDENTIALS_FILE", "BOTO_CONFIG"):
        monkeypatch.setenv(name, str(tmp_path / name))
    monkeypatch.setenv("AWS_EC2_METADATA_DISABLED", "true")
    client = boto3.Session(
        aws_access_key_id="synthetic-local-id",
        aws_secret_access_key="synthetic-local-signing-key",
        region_name="us-east-1",
    ).client(
        "s3",
        endpoint_url="https://storage.example.invalid",
        config=Config(signature_version="s3v4"),
    )
    storage = S3Storage(client, "fixture-bucket")
    now = api.clock()
    record = Photo(
        "fixture",
        "owner",
        "Test",
        Draft("Title", "Description", "Alt", "Nature", "image/webp", MAX_BYTES),
        "original/fixture",
        now,
        now,
        now + timedelta(seconds=UPLOAD_SECONDS),
    )
    signed = storage.upload(record, now)
    policy = json.loads(base64.b64decode(signed.fields["policy"]))
    assert {"key": "original/fixture"} in policy["conditions"]
    assert {"bucket": "fixture-bucket"} in policy["conditions"]
    assert {"Content-Type": "image/webp"} in policy["conditions"]
    assert {"x-amz-meta-luma-generation": "1"} in policy["conditions"]
    assert all(
        len(condition) == 1 for condition in policy["conditions"] if isinstance(condition, dict)
    )
    assert ["content-length-range", 1, MAX_BYTES] in policy["conditions"]
    assert "expiration" in policy and "acl" not in signed.fields
    media = storage.media("display/fixture/1.webp", now)
    query = parse_qs(urlsplit(media.url).query)
    issued = datetime.strptime(query["X-Amz-Date"][0], "%Y%m%dT%H%M%SZ").replace(tzinfo=UTC)
    assert query["X-Amz-Expires"] == ["120"] and media.expires_at - issued == timedelta(seconds=120)
    with pytest.raises(ValueError):
        storage.media(record.original_key, now)
