from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Form, Request
from fastapi.responses import RedirectResponse
from starlette.exceptions import HTTPException

from app.contract import MeBody
from app.identity.deps import CurrentUser, Db, SessionToken
from app.identity.passwords import verify_password
from app.identity.sessions import clear_session_cookie, create_session, delete_session, set_session_cookie
from app.identity.throttle import login_throttle
from app.identity.users import find_by_email, normalize_email

router = APIRouter()


def safe_next(target: str) -> str:
    """Only same-site relative paths are allowed after login (no open redirects)."""
    # Browsers drop tabs and newlines from a URL, so "/\t/host" would be read as "//host".
    if any(ord(char) < 32 or ord(char) == 127 for char in target):
        return "/"
    return target if target.startswith("/") and not target.startswith(("//", "/\\")) else "/"


# The handlers are plain functions, so argon2 runs in a worker thread and not on the event loop.
@router.post("/api/login", response_class=RedirectResponse, status_code=303)
def login(
    request: Request,
    db: Db,
    email: Annotated[str, Form()] = "",
    password: Annotated[str, Form()] = "",
    next: Annotated[str, Form()] = "/",
) -> RedirectResponse:
    target = safe_next(next)
    email = normalize_email(email)
    wait_s = login_throttle.attempt(email)
    if wait_s is not None:
        raise HTTPException(429, "Too many failed logins. Try again later.", headers={"Retry-After": str(wait_s)})

    user = find_by_email(db, email)
    if not verify_password(password, user.password_hash if user else None) or user is None:
        return RedirectResponse(f"/login?error=1&next={quote(target, safe="!'()*")}", status_code=303)

    token = create_session(db, user.id)
    db.commit()
    login_throttle.succeeded(email)
    response = RedirectResponse(target, status_code=303)
    set_session_cookie(response, request, token)
    return response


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
