import json
from pathlib import Path

from conftest import ALICE, BOB
from jsonschema import Draft202012Validator

from luma_api.http import ROUTES

ROOT = Path(__file__).resolve().parents[2]
SPEC = json.loads((ROOT / "docs" / "openapi.json").read_text(encoding="utf-8"))


def validate(name, payload):
    Draft202012Validator(
        {
            "$ref": f"#/components/schemas/{name}",
            "components": SPEC["components"],
        }
    ).validate(payload)


def test_contract_covers_every_registered_route():
    paths = SPEC["paths"]
    assert set(paths) == {f"/{path}" for path, _, _ in ROUTES}
    for path, _, methods in ROUTES:
        assert set(paths[f"/{path}"]) - {"parameters"} == {method.lower() for method in methods}


def test_envelopes_conform_to_openapi_and_frontend(api):
    auth = api.upload("draft").data
    pending = auth["photoId"]
    ready = api.publish("ready")
    validate("Health", api.request("GET", "/v1/health").data)
    validate("User", api.request("GET", "/v1/me", user=ALICE).data)
    validate("UploadAuthorization", auth)
    validate(
        "ProcessingStatus", api.request("GET", f"/v1/photos/{pending}/status", user=ALICE).data
    )
    validate("ProcessingStatus", api.request("GET", f"/v1/photos/{ready}/status", user=ALICE).data)
    validate("Photo", api.request("GET", f"/v1/photos/{ready}").data)
    validate("Page", api.request("GET", "/v1/photos").data)
    validate("Page", api.request("GET", "/v1/me/photos", user=ALICE).data)
    validate("Like", api.request("PUT", f"/v1/photos/{ready}/like", user=BOB).data)
    validate("Page", api.request("GET", "/v1/me/likes", user=BOB).data)
    validate("Error", api.request("GET", "/v1/photos/does-not-exist").data)
    frontend = (ROOT / "frontend/src/services/contracts.ts").read_text(encoding="utf-8")
    variant = next(line for line in frontend.splitlines() if "method: 'POST'" in line)
    assert all(f"{field}:" in variant for field in auth)
    categories = SPEC["components"]["schemas"]["Photo"]["properties"]["category"]["enum"]
    types = (ROOT / "frontend/src/types/gallery.ts").read_text(encoding="utf-8")
    assert all(f"'{category}'" in types for category in categories)
