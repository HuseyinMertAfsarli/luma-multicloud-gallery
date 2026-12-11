import json
import logging
import os
import re
from datetime import UTC, datetime
from functools import cache
from urllib.parse import unquote_plus
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from luma_api.domain import MAX_BYTES
from luma_api.dynamo import DynamoRepository, record
from luma_api.errors import ApiError

from .cleanup import NOT_FOUND, VersionCleanup
from .images import InvalidImage, derivatives

LOG = logging.getLogger(__name__)
ORIGINAL = re.compile(r"original/([a-f0-9]{32})", re.ASCII)
REGION = "eu-north-1"


def has_time(context):
    return context is None or context.get_remaining_time_in_millis() > 5000


class Processor:
    def __init__(self, repo, s3, bucket, sweep_rule, clock=lambda: datetime.now(UTC)):
        self.repo = repo
        self.s3 = s3
        self.bucket = bucket
        self.sweep_rule = sweep_rule
        self.clock = clock
        self.cleanup = VersionCleanup(s3, bucket)

    def handle(self, event, context=None):
        if not isinstance(event, dict):
            return
        if (
            event.get("source") == "aws.events"
            and event.get("detail-type") == "Scheduled Event"
            and self.sweep_rule in event.get("resources", [])
        ):
            self.sweep(context)
            return
        retry = False
        records = event.get("Records", [])
        if not isinstance(records, list):
            return
        for entry in records:
            if not has_time(context):
                retry = True
                break
            try:
                self.notification(entry)
            except (ApiError, BotoCoreError, ClientError, RuntimeError):
                LOG.warning(json.dumps({"action": "process", "outcome": "retryable"}))
                retry = True
        if retry:
            raise RuntimeError("One or more image events require retry.")

    def notification(self, entry):
        try:
            if (
                entry["eventSource"] != "aws:s3"
                or entry["awsRegion"] != REGION
                or not entry["eventName"].startswith("ObjectCreated:")
                or entry["s3"]["bucket"]["name"] != self.bucket
            ):
                return
            source = entry["s3"]["object"]
            key = unquote_plus(source["key"], errors="strict")
            match = ORIGINAL.fullmatch(key)
            version = source["versionId"]
            if (
                not match
                or not isinstance(version, str)
                or not version
                or version == "null"
                or len(version) > 1024
            ):
                return
        except (KeyError, TypeError, AttributeError, UnicodeError):
            return
        photo_id = match[1]
        current = self.repo.get_photo(photo_id)
        if not current:
            return
        if current["status"] == "deleted" or (
            current["status"] == "ready" and current["original_version"] != version
        ):
            self.cleanup.discard_version(key, version)
            return
        if current["status"] not in {"pending", "processing"}:
            return
        if current["status"] == "processing" and current["original_version"] != version:
            return
        head = self.head(key, version)
        if head is None:
            return
        generation = head.get("Metadata", {}).get("luma-generation", "")
        if generation != str(current["upload_generation"]):
            return
        self.process(photo_id, key, current["upload_generation"], version, head)

    def head(self, key, version):
        try:
            return self.s3.head_object(Bucket=self.bucket, Key=key, VersionId=version)
        except ClientError as error:
            if error.response["Error"]["Code"] in NOT_FOUND:
                return None
            raise

    def process(self, photo_id, key, generation, version, head):
        token = uuid4().hex
        photo = self.repo.claim(photo_id, key, generation, version, token, self.clock())
        if photo is None:
            return
        try:
            if (
                head is None
                or head.get("ContentLength") != photo.draft.size
                or not 0 < photo.draft.size <= MAX_BYTES
                or head.get("ContentType") != photo.draft.content_type
                or head.get("Metadata", {}).get("luma-generation") != str(generation)
            ):
                raise InvalidImage
            try:
                body = self.s3.get_object(Bucket=self.bucket, Key=key, VersionId=version)["Body"]
            except ClientError as error:
                if error.response["Error"]["Code"] in NOT_FOUND:
                    raise InvalidImage from error
                raise
            try:
                raw = body.read(MAX_BYTES + 1)
            finally:
                body.close()
            if len(raw) != photo.draft.size:
                raise InvalidImage
            display, thumbnail = derivatives(raw, photo.draft.content_type)
        except InvalidImage:
            self.repo.complete(photo_id, token, False, self.clock())
            LOG.info(json.dumps({"action": "process", "outcome": "invalid_image"}))
            return

        # Every lease has independent keys, so a stale worker cannot overwrite ready media.
        suffix = f"{photo_id}/{generation}/{token}.webp"
        for prefix, image in (("display", display), ("thumbnails", thumbnail)):
            self.s3.put_object(
                Bucket=self.bucket,
                Key=f"{prefix}/{suffix}",
                Body=image,
                ContentType="image/webp",
                IfNoneMatch="*",
            )
        committed = self.repo.complete(photo_id, token, True, self.clock())
        LOG.info(json.dumps({"action": "process", "outcome": "ready" if committed else "fenced"}))

    def sweep(self, context):
        cursor = None
        cutoff = self.clock()
        for _ in range(2):
            jobs, cursor = self.repo.due_jobs(cutoff, cursor=cursor)
            for job in jobs:
                if not has_time(context):
                    return
                self.reconcile_job(job)
            if not cursor or not has_time(context):
                return

    def reconcile_job(self, job):
        try:
            if job["kind"] == "due":
                self.sweep_photo(job)
                return
            now = self.clock()
            outcome = self.cleanup.handle(job, self.repo, now)
            if outcome is True:
                self.repo.ack(job)
            elif outcome is False:
                self.repo.defer_job(job, now)
        except (ApiError, BotoCoreError, ClientError, RuntimeError):
            LOG.warning(json.dumps({"action": "reconcile", "outcome": "deferred"}))
            self.repo.defer_job(job, self.clock())

    def sweep_photo(self, job):
        row = self.repo.get_photo(job["photo_id"])
        if not row or row.get("work") != job["sk"]:
            self.repo.ack(job)
            return
        if row["status"] == "pending":
            self.repo.expire_pending(row, self.clock())
        elif row["status"] == "processing" and not self.repo.fail_exhausted(row, self.clock()):
            photo = record(row)
            self.process(
                photo.id,
                photo.original_key,
                photo.upload_generation,
                photo.original_version,
                self.head(photo.original_key, photo.original_version),
            )


@cache
def runtime():
    if os.environ.get("AWS_REGION") != REGION:
        raise RuntimeError("Unexpected Lambda region.")
    config = Config(
        connect_timeout=2, read_timeout=4, retries={"mode": "standard", "total_max_attempts": 2}
    )
    return Processor(
        DynamoRepository(
            boto3.client("dynamodb", region_name=REGION, config=config),
            os.environ["LUMA_PHOTO_TABLE"],
        ),
        boto3.client("s3", region_name=REGION, config=config),
        os.environ["LUMA_PHOTO_BUCKET"],
        os.environ["LUMA_SWEEP_RULE"],
    )


def lambda_handler(event, context):
    runtime().handle(event, context)
