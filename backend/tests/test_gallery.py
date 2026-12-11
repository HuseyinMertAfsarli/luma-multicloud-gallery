from concurrent.futures import ThreadPoolExecutor

import pytest
from conftest import ALICE, BOB, ORIGIN


def test_empty_gallery_and_health(api):
    assert api.request("GET", "/v1/health").data == {"status": "ok", "ready": True}
    assert api.request("GET", "/v1/photos").data == {"items": [], "nextCursor": None}
    assert api.request("GET", "/v1/photos/missing").status == 404


def test_listing_filters_search_sort_and_pagination(api):
    first = api.publish("first", title="Blue Mountains")
    api.clock.advance(1)
    second = api.publish("second", title="Blue Street", category="Street")
    api.clock.advance(1)
    third = api.publish("third", title="Green Hills")
    page = api.request("GET", "/v1/photos?limit=1").data
    assert [item["id"] for item in page["items"]] == [third]
    cursor = page["nextCursor"]
    next_page = api.request("GET", f"/v1/photos?limit=1&cursor={cursor}").data
    assert [item["id"] for item in next_page["items"]] == [second]
    last = api.request("GET", f"/v1/photos?limit=1&cursor={next_page['nextCursor']}").data
    assert [item["id"] for item in last["items"]] == [first]
    assert last["nextCursor"] is None
    assert api.request("GET", f"/v1/photos?limit=2&cursor={cursor}").status == 400
    assert api.request("GET", f"/v1/photos?limit=1&category=Street&cursor={cursor}").status == 400
    filtered = api.request("GET", "/v1/photos?category=Nature&q=BLUE+nATuRe").data
    assert [item["id"] for item in filtered["items"]] == [first]
    api.request("PUT", f"/v1/photos/{first}/like", user=BOB)
    most_liked = api.request("GET", "/v1/photos?sort=most-liked").data
    assert [item["id"] for item in most_liked["items"]] == [first, third, second]


@pytest.mark.parametrize(
    "query",
    [
        "cursor=invalid",
        "cursor=",
        "limit=51",
        "limit=0",
        "limit=-1",
        "limit=1&limit=2",
        "category=bad",
        "sort=unknown",
        "unexpected=1",
        "q=%ff",
        "q=%z1",
        "q=" + "x" * 121,
    ],
)
def test_invalid_gallery_queries(api, query):
    result = api.request("GET", f"/v1/photos?{query}")
    assert result.status == 400 and result.data["error"]["code"] == "VALIDATION_ERROR"


def test_cursor_tie_breaks_and_is_viewer_bound(api):
    one = api.publish("one", user=ALICE)
    two = api.publish("two", user=ALICE)
    page = api.request("GET", "/v1/me/photos?limit=1", user=ALICE).data
    assert page["items"][0]["id"] == two
    cursor = page["nextCursor"]
    assert api.request("GET", f"/v1/me/photos?limit=1&cursor={cursor}", user=BOB).status == 400
    assert (
        api.request("GET", f"/v1/me/photos?limit=1&cursor={cursor}", user=ALICE).data["items"][0][
            "id"
        ]
        == one
    )


def test_public_detail_protects_unpublished_photos_and_original_keys(api):
    pending = api.upload().data["photoId"]
    for user in [None, BOB]:
        assert api.request("GET", f"/v1/photos/{pending}", user=user).status == 404
    assert api.request("GET", f"/v1/photos/{pending}", user=ALICE).data["status"] == "pending"
    assert api.request("GET", "/v1/photos").data["items"] == []
    published = api.publish("ready")
    detail = api.request("GET", f"/v1/photos/{published}").data
    assert detail["liked"] is False
    assert set(detail["media"]) == {"display", "thumbnail"}
    assert all(media["expiresAt"].endswith("Z") for media in detail["media"].values())
    assert f"original/{published}" not in str(detail)
    assert not {"originalKey", "thumbnailKey", "displayKey", "original_key"} & set(detail)
    assert api.request("GET", f"/v1/photos/{published}/status", user=BOB).status == 404


def test_like_unlike_idempotency_and_user_collections(api):
    photo = api.publish("photo")
    path = f"/v1/photos/{photo}/like"
    for method, liked, count in [
        ("PUT", True, 1),
        ("PUT", True, 1),
        ("DELETE", False, 0),
        ("DELETE", False, 0),
    ]:
        result = api.request(method, path, user=BOB, body={"likeCount": 999})
        assert result.data == {"liked": liked, "likeCount": count}
    api.request("PUT", path, user=BOB)
    assert api.request("GET", "/v1/me/likes", user=BOB).data["items"][0]["id"] == photo
    assert api.request("GET", "/v1/me/likes", user=ALICE).data["items"] == []
    assert api.request("GET", f"/v1/photos/{photo}", user=BOB).data["liked"] is True
    assert api.request("GET", f"/v1/photos/{photo}").data["liked"] is False


def test_duplicate_likes_under_concurrency(api):
    photo = api.publish("ready")

    def mutate(liked):
        return api.repository.set_like(photo, ALICE, liked, api.clock()).photo.like_count

    with ThreadPoolExecutor(max_workers=12) as pool:
        assert set(pool.map(mutate, [True] * 80)) == {1}
        assert set(pool.map(mutate, [False] * 80)) == {0}


@pytest.mark.parametrize("method", ["PUT", "DELETE"])
def test_likes_require_ready_photo(api, method):
    pending = api.upload().data["photoId"]
    assert api.request(method, f"/v1/photos/{pending}/like", user=BOB).status == 404
    assert api.request(method, "/v1/photos/missing/like", user=BOB).status == 404


def test_owner_deletion_is_idempotent_and_tombstones_pending_work(api):
    photo = api.publish("ready")
    path = f"/v1/photos/{photo}"
    api.request("PUT", path + "/like", user=BOB)
    assert api.request("DELETE", path, user=BOB, headers={"X-User-Id": ALICE}).status == 403
    assert api.request("DELETE", path, user=ALICE).status == 204
    assert api.request("DELETE", path, user=ALICE).status == 204
    assert api.request("GET", path, user=ALICE).status == 404
    assert api.request("GET", "/v1/me/likes", user=BOB).data["items"] == []
    assert len(api.repository.cleanup_jobs()) == 1
    pending = api.upload("pending").data["photoId"]
    assert api.repository.begin_processing(pending, f"original/{pending}", 1, "v1", api.clock())
    assert api.request("DELETE", f"/v1/photos/{pending}", user=ALICE).status == 204
    assert not api.repository.finish_processing(pending, "v1", True, api.clock())
    assert not api.repository.begin_processing(pending, f"original/{pending}", 1, "v2", api.clock())
    jobs = api.repository.cleanup_jobs()
    assert len(jobs) == 2
    assert jobs[-1].display_key == f"display/{pending}/1.webp"


def test_cors_allowlist_and_preflight(api):
    denied = api.request("GET", "/v1/photos", headers={"Origin": "https://unknown.example"})
    assert denied.status == 403 and "Access-Control-Allow-Origin" not in denied.headers
    headers = {
        "Origin": ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization, idempotency-key, content-type",
    }
    result = api.request("OPTIONS", "/v1/uploads", headers=headers)
    assert result.status == 204 and result.headers["Access-Control-Allow-Origin"] == ORIGIN
    assert "POST" in result.headers["Access-Control-Allow-Methods"]
    assert (
        api.request(
            "OPTIONS",
            "/v1/uploads",
            headers=headers | {"Access-Control-Request-Headers": "x-user-id"},
        ).status
        == 403
    )
    assert (
        api.request("GET", "/v1/photos", headers={"Origin": ORIGIN}).headers["Cache-Control"]
        == "no-store"
    )


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/v1/me"),
        ("GET", "/v1/me/photos"),
        ("GET", "/v1/me/likes"),
        ("POST", "/v1/uploads"),
        ("POST", "/v1/uploads/fake/renew"),
        ("GET", "/v1/photos/fake/status"),
        ("PUT", "/v1/photos/fake/like"),
        ("DELETE", "/v1/photos/fake/like"),
        ("DELETE", "/v1/photos/fake"),
    ],
)
def test_protected_route_requires_authentication(api, method, path):
    assert api.request(method, path).status == 401
