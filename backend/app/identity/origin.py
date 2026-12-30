"""Refuses writes that another site's page could make with the visitor's cookie."""

from urllib.parse import urlsplit

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.contract import ApiErrorBody

WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_DEFAULT_PORTS = {"http": 80, "https": 443}


def public_origin(request: Request) -> str:
    """The host, and port if any, that the browser addressed.

    Behind the Next rewrite only X-Forwarded-Host holds it. It can be trusted because only the web container
    reaches the api there, and a browser cannot set it across origins.
    """
    forwarded = request.headers.get("x-forwarded-host")
    return (forwarded or request.headers.get("host", "")).split(",")[0].strip()


def browser_origin(request: Request) -> str:
    """The scheme and host the browser is on, for a link back to it. Only for a write, whose Origin has passed
    the check below."""
    origin = urlsplit(request.headers["origin"])
    return f"{origin.scheme}://{origin.netloc}"


def _host_and_port(netloc: str, scheme: str) -> tuple[str, int] | None:
    try:
        parts = urlsplit(f"//{netloc}")
        port = parts.port
    except ValueError:
        return None
    if not parts.hostname or parts.username is not None:
        return None
    return parts.hostname, _DEFAULT_PORTS[scheme] if port is None else port


def _same_origin(request: Request) -> bool:
    try:
        origin = urlsplit(request.headers.get("origin", ""))
    except ValueError:
        return False
    if origin.scheme not in _DEFAULT_PORTS:
        return False
    sent = _host_and_port(origin.netloc, origin.scheme)
    return sent is not None and sent == _host_and_port(public_origin(request), origin.scheme)


class SameOriginWrites:
    """ASGI middleware. It answers itself, so a refused request reaches no handler."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] in WRITE_METHODS and not _same_origin(Request(scope)):
            body = ApiErrorBody(error="Cross-origin request refused").model_dump(exclude_none=True)
            await JSONResponse(status_code=403, content=body)(scope, receive, send)
            return
        await self.app(scope, receive, send)
