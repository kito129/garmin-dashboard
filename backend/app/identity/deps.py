from typing import Annotated

from fastapi import Cookie, Depends
from sqlalchemy.orm import Session

from app.contract import DomainError
from app.db import get_session
from app.identity.models import User
from app.identity.sessions import SESSION_COOKIE, session_user

Db = Annotated[Session, Depends(get_session)]
SessionToken = Annotated[str | None, Cookie(alias=SESSION_COOKIE)]


def current_user(db: Db, token: SessionToken = None) -> User:
    user = session_user(db, token) if token else None
    # Gives the connection back before the route waits for a worker thread. Otherwise the requests that hold the
    # pool's connections wait for threads, and the ones that hold the threads wait for a connection.
    db.close()
    if user is None:
        raise DomainError(401, "Sign in required")
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def require_owner(user: CurrentUser) -> User:
    # 404 rather than 403, so an owner endpoint looks absent to a member.
    if user.role != "owner":
        raise DomainError(404, "Not found")
    return user


Owner = Annotated[User, Depends(require_owner)]
