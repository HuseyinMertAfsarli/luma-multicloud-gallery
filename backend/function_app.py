import os
from collections.abc import Mapping

from luma_api.auth import EntraAuthenticator, SigningKeys, fetch_entra_keys
from luma_api.config import load_settings
from luma_api.http import Api, build_app


def host_api(env: Mapping[str, str]) -> Api:
    try:
        settings = load_settings(env)
    except ValueError:
        return Api(None, None, frozenset())
    auth = EntraAuthenticator(
        settings.entra,
        SigningKeys(settings.entra, lambda: fetch_entra_keys(settings.entra)),
    )
    # The host has no durable repository/storage wiring in Phase 03. Test
    # adapters are injected into build_app by tests, never selected via settings.
    return Api(None, auth, settings.origins)


app = build_app(host_api(os.environ))
