from io import BytesIO

import pytest
from botocore.exceptions import ClientError
from image_processor.handler import Processor
from image_processor.images import InvalidImage, derivatives
from PIL import Image, features
from test_dynamo_adapter import USER

from luma_api.domain import MAX_BYTES, Draft

BUCKET = "fixture-bucket"
RULE = "arn:aws:events:eu-north-1:000000000000:rule/synthetic"


def sample(format="JPEG", dimensions=(60, 30), exif=None):
    output = BytesIO()
    Image.new("RGB", dimensions, (190, 12, 18)).save(output, format, exif=exif or b"")
    return output.getvalue()


@pytest.mark.parametrize(
    ("format", "media_type"),
    [
        ("JPEG", "image/jpeg"),
        ("PNG", "image/png"),
        ("WEBP", "image/webp"),
    ],
)
def test_image_formats_and_output_bounds(format, media_type):
    assert features.check("webp")
    first, second = derivatives(sample(format, (2300, 1000)), media_type)
    for data, width in ((first, 2048), (second, 900)):
        image = Image.open(BytesIO(data))
        assert image.format == "WEBP" and image.width == width
        assert "exif" not in image.info and "xmp" not in image.info


def test_exif_orientation_and_gps_are_removed():
    exif = Image.Exif()
    exif[274] = 6
    exif[34853] = {1: "N", 2: (1, 2, 3), 3: "E", 4: (4, 5, 6)}
    result = derivatives(sample(exif=exif), "image/jpeg")
    for encoded in result:
        image = Image.open(BytesIO(encoded))
        assert image.size == (30, 60)
        assert not image.getexif()
        assert "exif" not in image.info


@pytest.mark.parametrize(
    ("raw", "content_type"),
    [
        (b"not a photo", "image/jpeg"),
        (sample("PNG"), "image/webp"),
        (sample("JPEG", (8193, 1)), "image/jpeg"),
        (sample("PNG", (6000, 4200)), "image/png"),
    ],
)
def test_malformed_spoofed_and_resource_limit_images(raw, content_type):
    with pytest.raises(InvalidImage):
        derivatives(raw, content_type)


class FakeVersions:
    def __init__(self):
        self.versions = {}
        self.downloads = []
        self.fail_once = False
        self.fail_delete = False

    def put_fixture(self, key, version, raw, generation, content_type="image/jpeg", size=None):
        self.versions[(key, version)] = (
            raw,
            {
                "ContentLength": size if size is not None else len(raw),
                "ContentType": content_type,
                "Metadata": {"luma-generation": str(generation)},
            },
        )

    def head_object(self, *, Bucket, Key, VersionId):
        assert Bucket == BUCKET
        try:
            return self.versions[(Key, VersionId)][1]
        except KeyError as error:
            raise ClientError({"Error": {"Code": "NoSuchVersion"}}, "HeadObject") from error

    def get_object(self, *, Bucket, Key, VersionId):
        assert Bucket == BUCKET and VersionId
        self.downloads.append((Key, VersionId))
        return {"Body": BytesIO(self.versions[(Key, VersionId)][0])}

    def put_object(self, *, Bucket, Key, Body, ContentType, IfNoneMatch):
        assert Bucket == BUCKET and ContentType == "image/webp" and IfNoneMatch == "*"
        if self.fail_once and Key.startswith("thumbnails/"):
            self.fail_once = False
            raise ClientError({"Error": {"Code": "InternalError"}}, "PutObject")
        self.versions[(Key, "generated")] = (Body, {})

    def list_object_versions(self, *, Bucket, Prefix, MaxKeys, **_marker):
        assert Bucket == BUCKET and MaxKeys <= 40
        return {
            "Versions": [
                {"Key": key, "VersionId": version}
                for key, version in self.versions
                if key.startswith(Prefix)
            ],
            "IsTruncated": False,
        }

    def delete_objects(self, *, Bucket, Delete):
        assert Bucket == BUCKET
        if self.fail_delete:
            self.fail_delete = False
            return {"Errors": [{"Code": "InternalError"}]}
        for entry in Delete["Objects"]:
            self.versions.pop((entry["Key"], entry["VersionId"]), None)
        return {}


def event(photo_id, version="v1", prefix="original%2F", bucket=BUCKET):
    return {
        "Records": [
            {
                "eventSource": "aws:s3",
                "eventName": "ObjectCreated:Post",
                "awsRegion": "eu-north-1",
                "s3": {
                    "bucket": {"name": bucket},
                    "object": {"key": prefix + photo_id, "versionId": version},
                },
            }
        ]
    }


def scheduler():
    return {"source": "aws.events", "detail-type": "Scheduled Event", "resources": [RULE]}


def fixture_processor(durable, size, key="test"):
    repo, gallery, clock = durable
    photo_id = gallery.authorize(USER, Draft("Title", "", "", "Nature", "image/jpeg", size), key)[
        "photoId"
    ]
    s3 = FakeVersions()
    return repo, gallery, clock, photo_id, s3, Processor(repo, s3, BUCKET, RULE, clock)


def test_exact_version_duplicate_wrong_bucket_and_no_recursion(durable):
    raw = sample()
    repo, _, _, photo, s3, processor = fixture_processor(durable, len(raw))
    s3.put_fixture(f"original/{photo}", "latest", b"other bytes", 1)
    s3.put_fixture(f"original/{photo}", "v1", raw, 1)
    processor.handle(event(photo, bucket="elsewhere"))
    processor.handle(event(photo, prefix="display%2F"))
    processor.handle(event(photo, version="null"))
    assert s3.downloads == []
    processor.handle(event(photo))
    processor.handle(event(photo))
    processor.handle(event(photo, version="latest"))
    assert s3.downloads == [(f"original/{photo}", "v1")]
    assert (f"original/{photo}", "v1") in s3.versions
    assert (f"original/{photo}", "latest") not in s3.versions
    ready = repo.get_photo(photo)
    assert ready["status"] == "ready"
    assert all((ready[key], "generated") in s3.versions for key in ("display_key", "thumbnail_key"))


def test_oversized_object_rejected_before_download(durable):
    repo, _, _, photo, s3, processor = fixture_processor(durable, MAX_BYTES)
    s3.put_fixture(f"original/{photo}", "v1", b"stub", 1, size=MAX_BYTES + 1)
    processor.handle(event(photo))
    assert s3.downloads == []
    assert repo.get_photo(photo)["status"] == "failed"


def test_stale_generation_and_late_deleted_event(durable):
    raw = sample()
    repo, gallery, clock, photo, s3, processor = fixture_processor(durable, len(raw))
    original = f"original/{photo}"
    clock.advance(300)
    assert gallery.renew(photo, USER.user_id)["photoId"] == photo
    s3.put_fixture(original, "v1", raw, 1)
    s3.put_fixture(original, "v2", raw, 2)
    processor.handle(event(photo))
    assert s3.downloads == []
    gallery.delete(photo, USER.user_id)
    processor.handle(event(photo, version="v2"))
    assert repo.get_photo(photo)["status"] == "deleted" and not s3.downloads
    assert (original, "v2") not in s3.versions


def test_partial_outputs_retry_recovery_pruning_and_delete_retry(durable):
    raw = sample()
    repo, gallery, clock, photo, s3, processor = fixture_processor(durable, len(raw))
    original = f"original/{photo}"
    s3.put_fixture(original, "v1", raw, 1)
    s3.put_fixture(original, "replay", raw, 1)
    s3.fail_once = True
    with pytest.raises(RuntimeError, match="require retry"):
        processor.handle(event(photo))
    first = repo.get_photo(photo)
    assert first["status"] == "processing"
    partial = f"display/{photo}/1/{first['claim']}.webp"
    assert (partial, "generated") in s3.versions
    clock.advance(91)
    processor.handle(scheduler())
    ready = repo.get_photo(photo)
    assert ready["status"] == "ready" and ready["display_key"] != partial
    assert not repo.complete(photo, first["claim"], True, clock())
    clock.advance(900)
    processor.handle(scheduler())
    assert (partial, "generated") not in s3.versions and (original, "replay") not in s3.versions
    assert (original, "v1") in s3.versions and (ready["display_key"], "generated") in s3.versions
    gallery.delete(photo, USER.user_id)
    clock.advance(600)
    s3.fail_delete = True
    processor.handle(scheduler())
    assert (original, "v1") in s3.versions
    clock.advance(900)
    processor.handle(scheduler())
    assert not s3.versions
    assert repo.get_photo(photo)["status"] == "deleted"


def test_expiry_sweep_preserves_a_new_generation(durable):
    raw = sample()
    repo, gallery, clock, photo, s3, processor = fixture_processor(durable, len(raw))
    original = f"original/{photo}"
    s3.put_fixture(original, "old", raw, 1)
    clock.advance(301)
    processor.handle(scheduler())
    assert repo.get_photo(photo)["status"] == "expired"
    clock.advance(500)
    gallery.renew(photo, USER.user_id)
    s3.put_fixture(original, "new", raw, 2)
    clock.advance(100)
    processor.handle(scheduler())
    assert (original, "old") not in s3.versions and (original, "new") in s3.versions


def test_exhausted_lease_fails_and_releases_quota(durable):
    raw = sample()
    repo, _, clock, photo, s3, processor = fixture_processor(durable, len(raw))
    s3.put_fixture(f"original/{photo}", "v1", raw, 1)
    for attempt in range(3):
        s3.fail_once = True
        if attempt == 0:
            with pytest.raises(RuntimeError):
                processor.handle(event(photo))
        else:
            processor.handle(scheduler())
        clock.advance(91)
    processor.handle(scheduler())
    assert repo.get_photo(photo)["status"] == "failed"
    assert repo.store.get("USER#alice", "QUOTA")["used"] == 0
