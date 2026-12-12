import json
import logging
from collections.abc import Callable
from uuid import uuid4

import azure.functions as func

from .auth import Authenticator
from .domain import Principal
from .errors import ApiError, unavailable
from .service import Gallery
from .validation import gallery_query, upload_request

LOGGER = logging.getLogger("luma.http")
ALLOWED_HEADERS = frozenset({"authorization", "content-type", "idempotency-key"})
ROUTES = (
    ("v1/health", "health", ("GET",)),
    ("v1/photos", "gallery", ("GET",)),
    ("v1/photos/{photo_id}", "detail", ("GET", "DELETE")),
    ("v1/me", "profile", ("GET",)),
    ("v1/me/photos", "mine", ("GET",)),
    ("v1/me/likes", "liked", ("GET",)),
    ("v1/uploads", "authorize", ("POST",)),
    ("v1/uploads/{photo_id}/renew", "renew", ("POST",)),
    ("v1/photos/{photo_id}/status", "status", ("GET",)),
    ("v1/photos/{photo_id}/like", "like", ("PUT", "DELETE")),
)


class Api:
    def __init__(
        self,
        gallery: Gallery | None,
        auth: Authenticator | None,
        origins: frozenset[str],
        dependencies_ready: Callable[[], bool] = lambda: True,
    ) -> None:
        self.gallery = gallery
        self.auth = auth
        self.origins = origins
        self.dependencies_ready = dependencies_ready

    @property
    def ready(self) -> bool:
        return self.gallery is not None and self.auth is not None and self.dependencies_ready()

    def handle(
        self, request: func.HttpRequest, operation: str, methods: tuple[str, ...]
    ) -> func.HttpResponse:
        request_id = uuid4().hex
        headers = {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Request-Id": request_id,
            "Vary": "Origin",
        }
        method = request.method.upper()
        origin = request.headers.get("Origin")
        try:
            if origin:
                if origin not in self.origins:
                    raise ApiError(403, "ORIGIN_NOT_ALLOWED", "This browser origin is not allowed.")
                headers["Access-Control-Allow-Origin"] = origin
                headers["Access-Control-Expose-Headers"] = "Retry-After, X-Request-Id"
            if method == "OPTIONS":
                return self._preflight(request, methods, headers)
            if method not in methods:
                headers["Allow"] = ", ".join((*methods, "OPTIONS"))
                raise ApiError(405, "METHOD_NOT_ALLOWED", "This method is not supported.")
            status, payload = self._dispatch(request, operation, method)
        except ApiError as error:
            status = error.status
            payload = {
                "error": {"code": error.code, "message": error.message, "requestId": request_id}
            }
            if error.fields:
                payload["error"]["fields"] = error.fields
            if status == 401:
                headers["WWW-Authenticate"] = "Bearer"
        except Exception:
            status = 500
            payload = {
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": "The request could not be completed.",
                    "requestId": request_id,
                }
            }
        if status >= 500:
            LOGGER.error(
                json.dumps({"operation": operation, "status": status, "requestId": request_id})
            )
        return response(status, payload, headers)

    @staticmethod
    def _preflight(
        request: func.HttpRequest,
        methods: tuple[str, ...],
        headers: dict[str, str],
    ) -> func.HttpResponse:
        asked_method = request.headers.get("Access-Control-Request-Method", "")
        asked_headers = {
            value.strip().lower()
            for value in request.headers.get("Access-Control-Request-Headers", "").split(",")
            if value.strip()
        }
        if (
            not headers.get("Access-Control-Allow-Origin")
            or asked_method not in methods
            or not asked_headers <= ALLOWED_HEADERS
        ):
            raise ApiError(403, "PREFLIGHT_DENIED", "This browser request is not allowed.")
        headers.update(
            {
                "Access-Control-Allow-Methods": ", ".join(methods),
                "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key",
                "Access-Control-Max-Age": "300",
                "Vary": "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
            }
        )
        return response(204, None, headers)

    def _dispatch(
        self, request: func.HttpRequest, operation: str, method: str
    ) -> tuple[int, dict | None]:
        if operation == "health":
            return 200, {"status": "ok", "ready": self.ready}
        if self.gallery is None or self.auth is None or not self.dependencies_ready():
            raise unavailable()

        gallery = self.gallery
        authorization = request.headers.get("Authorization")
        photo_id = request.route_params.get("photo_id", "")
        public = operation == "gallery" or (operation == "detail" and method == "GET")
        principal: Principal | None = (
            None if public and authorization is None else self.auth.authenticate(authorization)
        )
        viewer = principal.user_id if principal else None

        if operation in {"gallery", "mine", "liked"}:
            query, cursor = gallery_query(request)
            return 200, gallery.page(operation, viewer, query, cursor)
        if operation == "detail" and method == "GET":
            return 200, gallery.detail(photo_id, viewer)
        if principal is None:
            raise unavailable()
        if operation == "profile":
            return 200, gallery.profile(principal)
        if operation == "authorize":
            draft, key = upload_request(request)
            return 201, gallery.authorize(principal, draft, key)
        if operation == "renew":
            return 200, gallery.renew(photo_id, principal.user_id)
        if operation == "status":
            return 200, gallery.status(photo_id, principal.user_id)
        if operation == "like":
            return 200, gallery.like(photo_id, principal.user_id, method == "PUT")
        if operation == "detail" and method == "DELETE":
            gallery.delete(photo_id, principal.user_id)
            return 204, None
        raise RuntimeError("Unknown route operation.")


def response(status: int, payload: dict | None, headers: dict[str, str]) -> func.HttpResponse:
    return func.HttpResponse(
        body=json.dumps(payload, allow_nan=False) if payload is not None else None,
        status_code=status,
        headers=headers,
        mimetype="application/json" if payload is not None else None,
    )


def build_app(api: Api) -> func.FunctionApp:
    app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)

    def handler_for(operation: str, methods: tuple[str, ...]) -> Callable:
        def handler(req: func.HttpRequest) -> func.HttpResponse:
            return api.handle(req, operation, methods)

        return handler

    for route, operation, methods in ROUTES:
        handler = app.function_name(name=operation)(handler_for(operation, methods))
        app.route(route=route, methods=[*methods, "OPTIONS"])(handler)
    return app
