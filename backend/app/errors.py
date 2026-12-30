import logging
from collections.abc import Mapping

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.contract import ApiErrorBody, DomainError

logger = logging.getLogger(__name__)


def _error(status: int, body: ApiErrorBody, headers: Mapping[str, str] | None = None) -> JSONResponse:
    # None keys are dropped, so {error} stays {error}.
    return JSONResponse(status_code=status, content=body.model_dump(exclude_none=True), headers=headers)


def _validation_message(exc: RequestValidationError) -> str:
    # Only loc and msg: an error's input is the request value, which can be a health value.
    errors = exc.errors()
    if not errors:
        return "Invalid request"
    first = errors[0]
    loc = [str(part) for part in first["loc"]]
    if loc and loc[0] in ("body", "query"):
        loc = loc[1:]
    where = f"{'.'.join(loc)}: " if loc else ""
    # Pydantic's message for a pattern quotes the regular expression.
    message = "Invalid format" if first["type"] == "string_pattern_mismatch" else first["msg"]
    return f"{where}{message}"


async def _on_validation(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    return _error(400, ApiErrorBody(error=_validation_message(exc)))


async def _on_domain(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, DomainError)
    return _error(exc.status, exc.body)


async def _on_http(_: Request, exc: Exception) -> JSONResponse:
    # Starlette's class, which the router raises for unknown paths (404) and wrong methods (405).
    assert isinstance(exc, StarletteHTTPException)
    return _error(exc.status_code, ApiErrorBody(error=str(exc.detail)), headers=exc.headers)


async def _on_unexpected(request: Request, exc: Exception) -> JSONResponse:
    # uvicorn logs the traceback; this line names the request without its body.
    logger.error("Unhandled %s on %s %s", type(exc).__name__, request.method, request.url.path)
    return _error(500, ApiErrorBody(error="Internal error"))


def install_error_handlers(app: FastAPI) -> None:
    """Answer every error with ApiErrorBody instead of FastAPI's {"detail": ...}."""
    app.add_exception_handler(RequestValidationError, _on_validation)
    app.add_exception_handler(DomainError, _on_domain)
    app.add_exception_handler(StarletteHTTPException, _on_http)
    app.add_exception_handler(Exception, _on_unexpected)
