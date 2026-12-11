from dataclasses import dataclass


@dataclass
class ApiError(Exception):
    status: int
    code: str
    message: str
    fields: dict[str, str] | None = None


def not_found() -> ApiError:
    return ApiError(404, "PHOTO_NOT_FOUND", "Photograph unavailable.")


def forbidden() -> ApiError:
    return ApiError(403, "FORBIDDEN", "This operation requires the photograph owner.")


def unavailable() -> ApiError:
    return ApiError(503, "SERVICE_UNAVAILABLE", "The gallery service is unavailable.")


def invalid(field: str, message: str) -> ApiError:
    return ApiError(400, "VALIDATION_ERROR", "Check the request fields.", {field: message})
