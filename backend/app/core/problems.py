"""RFC 9457 problem responses (TRD 8.2): one shape for every API failure."""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

_DEFAULTS = {
    400: ("validation_error", "Invalid request", "The request could not be understood."),
    401: ("unauthenticated", "Authentication required", "Sign in to continue."),
    403: ("forbidden", "Forbidden", "You do not have access to this resource."),
    404: ("not_found", "Not found", "The requested resource was not found."),
    405: ("method_not_allowed", "Method not allowed", "That method is not allowed here."),
    409: ("conflict", "Conflict", "The request conflicts with existing data."),
    410: ("not_found", "Not found", "The requested resource is no longer available."),
    413: ("file_too_large", "File too large", "The upload is too large."),
    415: ("unsupported_file", "Unsupported file", "That file type is not supported."),
    422: ("validation_error", "Invalid request", "Check the request and try again."),
    429: ("rate_limited", "Too many requests", "Too many requests. Try again later."),
    500: ("internal_error", "Server error", "An internal error occurred."),
    503: ("provider_unavailable", "Service unavailable", "The service is temporarily unavailable."),
}


def problem_body(code: str, title: str, status: int, detail: str,
                 fields: list[str] | None = None, **extra) -> dict:
    body = {
        "type": f"urn:fairlens:error:{code}",
        "title": title,
        "status": status,
        "detail": detail,
        "code": code,
        "fields": fields or [],
    }
    body.update(extra)
    return body


def _http_problem(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    detail = exc.detail
    headers = dict(exc.headers) if exc.headers else None
    if isinstance(detail, dict) and "code" in detail and "detail" in detail:
        body = problem_body(detail["code"], detail.get("title", "Error"),
                            int(detail.get("status", exc.status_code)),
                            str(detail["detail"]),
                            fields=list(detail.get("fields") or []))
        for key, value in detail.items():
            if key not in ("type", "title", "status", "detail", "code", "fields"):
                body[key] = value
    else:
        default_code, default_title, default_detail = _DEFAULTS.get(
            exc.status_code, ("internal_error", "Server error", "Something went wrong."))
        if exc.status_code == 401:
            default_code, default_title = "unauthenticated", "Authentication required"
        message = detail if isinstance(detail, str) and detail else default_detail
        body = problem_body(default_code, default_title, exc.status_code, message)
    body["instance"] = request.url.path
    return JSONResponse(status_code=exc.status_code, content=body, headers=headers)


def _validation_problem(request: Request, exc: RequestValidationError) -> JSONResponse:
    fields: list[str] = []
    messages: list[str] = []
    for error in exc.errors():
        location = [str(part) for part in error.get("loc", ()) if part not in ("body", "query", "path")]
        if location:
            fields.append(location[-1])
        msg = str(error.get("msg", "Invalid value."))
        if location:
            messages.append(f"{location[-1]}: {msg}")
        else:
            messages.append(msg)
    body = problem_body("validation_error", "Invalid request", 422,
                        ". ".join(messages[:3]) or "Check the request and try again.",
                        fields=fields)
    body["instance"] = request.url.path
    return JSONResponse(status_code=422, content=body)


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(StarletteHTTPException, _http_problem)
    app.add_exception_handler(RequestValidationError, _validation_problem)
