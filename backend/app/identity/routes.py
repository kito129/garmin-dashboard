from collections.abc import Callable, Coroutine
from typing import Annotated, Any
from urllib.parse import quote

from fastapi import APIRouter, Form, Request, Response
from fastapi.responses import RedirectResponse
from fastapi.routing import APIRoute
from python_multipart.multipart import parse_options_header
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException

from app.contract import MeBody
from app.identity.deps import CurrentUser, Db, SessionToken
from app.identity.models import User
from app.identity.passwords import VerificationsBusy, verification_slot, verify_password
from app.identity.sessions import (
    clear_session_cookie,
    create_session,
    delete_expired_sessions,
    delete_session,
    set_session_cookie,
)
from app.identity.throttle import login_throttle
from app.identity.users import find_by_email, normalize_email


class _UrlencodedOnly(APIRoute):
    """Refuses any other body before it is read. FastAPI reads a form before it runs a route's dependencies."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handle = super().get_route_handler()

        async def checked(request: Request) -> Response:
            # The same reading of the header as Starlette's, which picks the parser by it.
            media_type, _ = parse_options_header(request.headers.get("content-type"))
            if media_type != b"application/x-www-form-urlencoded":
                raise HTTPException(415, "Send the form as application/x-www-form-urlencoded")
            return await handle(request)

        return checked


router = APIRouter()
# Anyone can post to these, so a multipart body, whose files go to disk, is not accepted.
form_router = APIRouter(route_class=_UrlencodedOnly)


def safe_next(target: str) -> str:
    """Only same-site relative paths are allowed after login (no open redirects)."""
    # Browsers drop tabs and newlines from a URL, so "/\t/host" would be read as "//host".
    if any(ord(char) < 32 or ord(char) == 127 for char in target):
        return "/"
    return target if target.startswith("/") and not target.startswith(("//", "/\\")) else "/"


def _checked_user(db: Session, email: str, password: str) -> User | None:
    """The user these credentials belong to. Raises 429 when the login may not be tried now."""
    try:
        # Taken before the attempt is counted, so a login turned away as busy is not one of the email's failures.
        with verification_slot():
            wait_s = login_throttle.attempt(email)
            if wait_s is not None:
                raise _too_many("Too many failed logins. Try again later.", wait_s)
            user = find_by_email(db, email)
            return user if verify_password(password, user.password_hash if user else None) else None
    except VerificationsBusy:
        raise _too_many("Too many logins at once. Try again in a moment.", 1) from None


def _password_unchanged(db: Session, user: User) -> bool:
    """Whether the password that was verified is still the user's: a reset can commit while argon2 runs.

    The row lock waits for a reset that is under way, and makes a later one wait until this login's session is
    committed, so that the reset deletes it.
    """
    current = select(User.password_hash).where(User.id == user.id).with_for_update(read=True)
    return db.scalar(current) == user.password_hash


def _too_many(message: str, retry_after_s: int) -> HTTPException:
    return HTTPException(429, message, headers={"Retry-After": str(retry_after_s)})


# The handlers are plain functions, so argon2 runs in a worker thread and not on the event loop.
@form_router.post("/api/login", response_class=RedirectResponse, status_code=303)
def login(
    request: Request,
    db: Db,
    email: Annotated[str, Form()] = "",
    password: Annotated[str, Form()] = "",
    next: Annotated[str, Form()] = "/",
) -> RedirectResponse:
    target = safe_next(next)
    email = normalize_email(email)
    user = _checked_user(db, email, password)
    if user is None or not _password_unchanged(db, user):
        return RedirectResponse(f"/login?error=1&next={quote(target, safe="!'()*")}", status_code=303)

    delete_expired_sessions(db, user.id)
    token = create_session(db, user.id)
    db.commit()
    login_throttle.succeeded(email)
    response = RedirectResponse(target, status_code=303)
    set_session_cookie(response, request, token)
    return response


router.include_router(form_router)


@router.post("/api/logout", response_class=RedirectResponse, status_code=303)
def logout(request: Request, db: Db, token: SessionToken = None) -> RedirectResponse:
    if token:
        delete_session(db, token)
        db.commit()
    response = RedirectResponse("/login", status_code=303)
    clear_session_cookie(response, request)
    return response


@router.get("/api/me")
def me(user: CurrentUser) -> MeBody:
    return MeBody.model_validate({"id": user.id, "email": user.email, "role": user.role})
