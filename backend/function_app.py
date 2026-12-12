import os
from collections.abc import Mapping

from luma_api.auth import EntraAuthenticator, SigningKeys, fetch_entra_keys
from luma_api.aws_runtime import aws_settings, build_aws_gallery
from luma_api.config import load_settings
from luma_api.errors import ApiError
from luma_api.http import Api, build_app
from luma_api.workload import WorkloadCredentials


def host_api(env: Mapping[str, str]) -> Api:
    try:
        settings = load_settings(env)
    except ValueError:
        return Api(None, None, frozenset())
    keys = SigningKeys(settings.entra, lambda: fetch_entra_keys(settings.entra))
    auth = EntraAuthenticator(settings.entra, keys)
    try:
        durable = aws_settings(env)
        if durable.identity is None:
            return Api(None, auth, settings.origins)
        workload = WorkloadCredentials(durable.identity, durable.role)
        gallery = build_aws_gallery(durable, workload)
    except (ValueError, OSError):
        return Api(None, auth, settings.origins)

    def dependencies_ready() -> bool:
        try:
            keys.ensure_available()
            workload.current()
        except ApiError:
            return False
        return True

    return Api(gallery, auth, settings.origins, dependencies_ready)


app = build_app(host_api(os.environ))
