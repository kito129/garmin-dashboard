from datetime import UTC, datetime, timedelta

from fastapi import Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.identity.models import User, UserSession
from app.identity.tokens import hash_token, new_token

SESSION_COOKIE = "rrc_sid"
SESSION_LIFETIME = timedelta(days=30)


def create_session(db: Session, user_id: int) -> str:
    """A new session for the user. Returns its token, which is stored only as a hash. The caller commits."""
    token = new_token()
    expires_at = datetime.now(UTC) + SESSION_LIFETIME
    db.add(UserSession(token_hash=hash_token(token), user_id=user_id, expires_at=expires_at))
    return token


def delete_expired_sessions(db: Session, user_id: int) -> None:
    """The caller commits."""
    expired = UserSession.expires_at <= datetime.now(UTC)
    db.execute(delete(UserSession).where(UserSession.user_id == user_id, expired))


def delete_user_sessions(db: Session, user_id: int) -> None:
    """The caller commits."""
    db.execute(delete(UserSession).where(UserSession.user_id == user_id))


def session_user(db: Session, token: str) -> User | None:
    """The user of an unexpired session."""
    return db.scalar(
        select(User)
        .join(UserSession, UserSession.user_id == User.id)
        .where(UserSession.token_hash == hash_token(token), UserSession.expires_at > datetime.now(UTC))
    )


def delete_session(db: Session, token: str) -> None:
    """The caller commits."""
    db.execute(delete(UserSession).where(UserSession.token_hash == hash_token(token)))


def _is_https(request: Request) -> bool:
    # The proxy in front says how the browser connected. The api itself is always reached over plain HTTP.
    return request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower() == "https"


def set_session_cookie(response: Response, request: Request, token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        path="/",
        secure=_is_https(request),
        httponly=True,
        samesite="lax",
    )


def clear_session_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", secure=_is_https(request), httponly=True, samesite="lax")
