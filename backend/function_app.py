import os
from collections.abc import Mapping

from luma_api.auth import EntraAuthenticator, SigningKeys, fetch_entra_keys
from luma_api.aws_runtime import aws_settings, build_aws_gallery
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
    try:
        gallery = build_aws_gallery(aws_settings(env))
    except (ValueError, OSError):
        return Api(None, auth, settings.origins)
    return Api(gallery, auth, settings.origins)


app = build_app(host_api(os.environ))
