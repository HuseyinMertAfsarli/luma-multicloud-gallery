from concurrent.futures import ThreadPoolExecutor

import pytest
from botocore.exceptions import ClientError

from luma_api.domain import Draft, GalleryQuery, Principal
from luma_api.dynamo import DynamoRepository
from luma_api.dynamo_io import DynamoStore
from luma_api.errors import ApiError

USER = Principal("alice", "Alice")
OTHER = Principal("other", "Other")
DRAFT = Draft("Quiet lake", "Description", "Lake", "Nature", "image/jpeg", 100)


def publish(repo, gallery, clock, key="one", draft=DRAFT):
    photo_id = gallery.authorize(USER, draft, key)["photoId"]
    assert repo.begin_processing(photo_id, f"original/{photo_id}", 1, "v1", clock())
    assert repo.finish_processing(photo_id, "v1", True, clock())
    return photo_id


def test_durable_reads_ownership_rank_like_view_and_pages(durable):
    repo, gallery, clock = durable
    first = publish(repo, gallery, clock)
    clock.advance(1)
    second = publish(
        repo, gallery, clock, "two", Draft("Street light", "", "", "Street", "image/png", 100)
    )
    clock.advance(1)
    pending = gallery.authorize(USER, DRAFT, "pending")["photoId"]
    recreated = DynamoRepository(repo.store.client, repo.store.table)
    assert recreated.user(USER, clock()).id == USER.user_id
    with pytest.raises(ApiError, match="Photograph unavailable"):
        recreated.view(pending, OTHER.user_id, clock())
    assert recreated.view(pending, USER.user_id, clock()).photo.id == pending
    page = gallery.page("gallery", None, GalleryQuery(limit=1), None)
    assert [photo["id"] for photo in page["items"]] == [second]
    tail = gallery.page("gallery", None, GalleryQuery(limit=1), page["nextCursor"])
    assert [photo["id"] for photo in tail["items"]] == [first]
    assert tail["nextCursor"] is None
    gallery.like(first, OTHER.user_id, True)
    ranking = gallery.page("gallery", OTHER.user_id, GalleryQuery(sort="most-liked"), None)
    assert [row["id"] for row in ranking["items"]] == [first, second]
    assert ranking["items"][0]["liked"]
    filtered = gallery.page("gallery", None, GalleryQuery(text="quiet", category="Nature"), None)
    assert [row["id"] for row in filtered["items"]] == [first]
    assert gallery.page("liked", OTHER.user_id, GalleryQuery(), None)["items"][0]["id"] == first
    assert gallery.page("mine", USER.user_id, GalleryQuery(), None)["items"][0]["id"] == pending


def test_durable_like_and_quota_concurrency(durable):
    repo, gallery, clock = durable
    photo = publish(repo, gallery, clock)

    def try_upload(index):
        try:
            gallery.authorize(USER, DRAFT, f"slot-{index}")
            return True
        except ApiError as error:
            assert error.code == "UPLOAD_QUOTA"
            return False

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert (
            list(
                pool.map(lambda _: gallery.like(photo, OTHER.user_id, True)["likeCount"], range(12))
            )
            == [1] * 12
        )
        assert (
            list(
                pool.map(
                    lambda _: gallery.like(photo, OTHER.user_id, False)["likeCount"], range(12)
                )
            )
            == [0] * 12
        )
        assert sum(pool.map(try_upload, range(24))) == 19
    clock.advance(300)
    assert try_upload("released")


def test_durable_renewal_and_deletion_fences(durable):
    repo, gallery, clock = durable
    first = gallery.authorize(USER, DRAFT, "same")
    photo = first["photoId"]
    assert gallery.authorize(USER, DRAFT, "same") == first
    clock.advance(300)
    assert gallery.status(photo, USER.user_id)["status"] == "expired"
    renewed = gallery.renew(photo, USER.user_id)
    assert renewed["photoId"] == photo
    assert renewed["fields"]["key"] == first["fields"]["key"]
    assert not repo.claim(photo, f"original/{photo}", 1, "early", "old", clock())
    assert repo.claim(photo, f"original/{photo}", 2, "present", "first", clock())
    assert not repo.claim(photo, f"original/{photo}", 2, "different", "duplicate", clock())
    clock.advance(91)
    assert repo.claim(photo, f"original/{photo}", 2, "present", "second", clock())
    assert not repo.complete(photo, "first", True, clock())
    with pytest.raises(ApiError) as error:
        gallery.delete(photo, OTHER.user_id)
    assert error.value.status == 403
    gallery.delete(photo, USER.user_id)
    gallery.delete(photo, USER.user_id)
    assert not repo.complete(photo, "second", True, clock())
    assert repo.get_photo(photo)["status"] == "deleted"
    clock.advance(1_000)
    jobs, _ = repo.due_jobs(clock())
    assert sum(job["kind"] == "deleted" for job in jobs) == 1


@pytest.mark.parametrize(
    ("reason", "retry"),
    [
        ("ConditionalCheckFailed", True),
        ("TransactionConflict", True),
        ("AccessDenied", False),
        ("ValidationError", False),
    ],
)
def test_transaction_cancellation_is_selective(reason, retry):
    class FailingClient:
        def transact_write_items(self, **_kwargs):
            raise ClientError(
                {
                    "Error": {
                        "Code": "TransactionCanceledException",
                        "Message": "Synthetic cancellation",
                    },
                    "CancellationReasons": [{"Code": reason}],
                },
                "TransactWriteItems",
            )

    store = DynamoStore(FailingClient(), "fixture-table")
    if retry:
        assert store.commit([]) is False
    else:
        with pytest.raises(ClientError):
            store.commit([])
