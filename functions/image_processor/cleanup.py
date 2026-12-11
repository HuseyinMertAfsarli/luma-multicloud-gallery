from botocore.exceptions import ClientError

NOT_FOUND = {"404", "NoSuchKey", "NoSuchVersion", "NotFound"}


class VersionCleanup:
    """Deletes exact versions and retains a bounded job when more work remains."""

    def __init__(self, client, bucket):
        self.client = client
        self.bucket = bucket

    def _versions(self, prefix, exact=False, marker=None):
        response = self.client.list_object_versions(
            Bucket=self.bucket,
            Prefix=prefix,
            MaxKeys=40,
            **(marker or {}),
        )
        entries = [
            (entry, is_marker)
            for name, is_marker in (("Versions", False), ("DeleteMarkers", True))
            for entry in response.get(name, [])
            if not exact or entry["Key"] == prefix
        ]
        next_marker = None
        if response.get("IsTruncated"):
            next_marker = {"KeyMarker": response["NextKeyMarker"]}
            if response.get("NextVersionIdMarker"):
                next_marker["VersionIdMarker"] = response["NextVersionIdMarker"]
        return entries, next_marker

    def _delete(self, entries):
        if not entries:
            return
        result = self.client.delete_objects(
            Bucket=self.bucket,
            Delete={
                "Objects": [
                    {"Key": entry["Key"], "VersionId": entry["VersionId"]} for entry in entries
                ],
                "Quiet": True,
            },
        )
        if result.get("Errors"):
            # Some versions may already be gone. Re-list and retry remaining work next time.
            raise RuntimeError("A version cleanup batch was incomplete.")

    def discard_version(self, key, version):
        self._delete([{"Key": key, "VersionId": version}])

    def prefix(self, prefix, *, exact=False, predicate=lambda _entry, _marker: True):
        versions, has_more = self._versions(prefix, exact)
        self._delete([entry for entry, marker in versions if predicate(entry, marker)])
        return not has_more

    def generation_matches(self, entry, marker, generation):
        if marker:
            return False
        try:
            head = self.client.head_object(
                Bucket=self.bucket,
                Key=entry["Key"],
                VersionId=entry["VersionId"],
            )
        except ClientError as error:
            if error.response["Error"]["Code"] in NOT_FOUND:
                return False
            raise
        return head.get("Metadata", {}).get("luma-generation") == str(generation)

    def handle(self, job, repo, now):
        photo_id = job["photo_id"]
        kind = job["kind"]
        if kind == "orphan":
            suffix = f"{photo_id}/{job['generation']}/{job['claim']}.webp"
            results = [
                self.prefix(f"{prefix}/{suffix}", exact=True)
                for prefix in ("display", "thumbnails")
            ]
            return all(results)

        key = job["key"]
        if kind == "deleted":
            current = repo.get_photo(photo_id)
            if not current or current["status"] != "deleted":
                raise RuntimeError("Deletion has no tombstone.")
            results = [self.prefix(key, exact=True)]
            results.extend(
                self.prefix(f"{prefix}/{photo_id}/") for prefix in ("display", "thumbnails")
            )
            results.append(repo.remove_like_edges(photo_id))
            return all(results)

        if kind == "prune":
            current = repo.get_photo(photo_id)
            if (
                not current
                or current["status"] != "ready"
                or current["original_version"] != job["keep"]
            ):
                return True  # A deleted photo has its own cleanup job.
            return self.prefix(
                key,
                exact=True,
                predicate=lambda entry, marker: marker or entry["VersionId"] != job["keep"],
            )

        entries, marker = self._versions(key, exact=True, marker=job.get("marker"))
        self._delete(
            [
                entry
                for entry, is_marker in entries
                if self.generation_matches(entry, is_marker, job["generation"])
            ]
        )
        if marker:
            repo.defer_job(job, now, marker=marker)
            return None
        results = []
        results.extend(
            self.prefix(f"{prefix}/{photo_id}/{job['generation']}/")
            for prefix in ("display", "thumbnails")
        )
        return all(results)
