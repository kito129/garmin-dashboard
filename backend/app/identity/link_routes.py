"""Invite and password reset links, and the two routes that anyone holding one can post to.

A token arrives in a JSON body and never in a path or a query string, which spans and access logs record.
"""

from datetime import datetime

from fastapi import APIRouter, Request, Response
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException

from app.contract import DomainError, LinkBody, MeBody, PasswordResetBody, ResetLinkBody, SignupBody
from app.identity.deps import Db, Owner
from app.identity.links import LinkKind, consume_link, create_link, link_user_id, spend_reset_links
from app.identity.models import User
from app.identity.origin import browser_origin
from app.identity.passwords import PasswordLength, VerificationsBusy, hash_password, verification_slot
from app.identity.sessions import create_session, delete_user_sessions, set_session_cookie
from app.identity.throttle import login_throttle
from app.identity.users import EmailTaken, add_user, find_by_email

router = APIRouter()


def _invalid_link() -> DomainError:
    return DomainError(400, "This link is not valid or has expired", code="invalid_link")


def _new_password_hash(password: str) -> str:
    """argon2 under the same cap as the logins, because anyone can reach the routes that call this."""
    try:
        with verification_slot():
            return hash_password(password)
    except VerificationsBusy:
        message = "Too many attempts at once. Try again in a moment."
        raise HTTPException(429, message, headers={"Retry-After": "1"}) from None
    except PasswordLength as error:
        raise DomainError(400, str(error)) from None


def _link_body(request: Request, page: str, token: str, expires_at: datetime) -> LinkBody:
    url = f"{browser_origin(request)}/{page}#token={token}"
    return LinkBody(url=url, expires_at=int(expires_at.timestamp() * 1000))


@router.post("/api/invites", status_code=201)
def create_invite(request: Request, db: Db, owner: Owner) -> LinkBody:
    token, expires_at = create_link(db, "invite", owner.id)
    db.commit()
    return _link_body(request, "signup", token, expires_at)


@router.post("/api/reset-links", status_code=201)
def create_reset_link(body: ResetLinkBody, request: Request, db: Db, owner: Owner) -> LinkBody:
    user = find_by_email(db, body.email)
    if user is None:
        raise DomainError(404, "No user with that email")
    token, expires_at = create_link(db, "reset", user.id)
    db.commit()
    return _link_body(request, "reset", token, expires_at)


def _check_link(db: Session, kind: LinkKind, token: str) -> int:
    """Refuses a link that cannot work before argon2 runs, and returns its user_id."""
    user_id = link_user_id(db, kind, token)
    # Gives the connection back while the password is hashed. The link is used later, in the writing transaction.
    db.rollback()
    if user_id is None:
        raise _invalid_link()
    return user_id


@router.post("/api/signup", status_code=201)
def signup(body: SignupBody, request: Request, response: Response, db: Db) -> MeBody:
    _check_link(db, "invite", body.token)
    password_hash = _new_password_hash(body.password)
    if consume_link(db, "invite", body.token) is None:
        raise _invalid_link()
    try:
        user = add_user(db, body.email, password_hash, "member")
    except EmailTaken:
        # Nothing is committed, so the invite stays unused.
        raise DomainError(409, "An account with this email already exists", code="email_taken") from None
    session = create_session(db, user.id)
    # Built before the commit, after which reading the user would query it again.
    me = MeBody.model_validate({"id": user.id, "email": user.email, "role": user.role})
    db.commit()
    set_session_cookie(response, request, session)
    return me


@router.post("/api/password-reset", status_code=204)
def reset_password(body: PasswordResetBody, db: Db) -> None:
    user_id = _check_link(db, "reset", body.token)
    password_hash = _new_password_hash(body.password)
    # Locks the user before the link: two reset links of one user would otherwise deadlock, each held by its own
    # request and wanted by the other one's spend_reset_links. NO KEY, so logins can still add sessions.
    user = db.get(User, user_id, with_for_update={"key_share": True})
    if user is None or consume_link(db, "reset", body.token) is None:
        raise _invalid_link()
    user.password_hash = password_hash
    delete_user_sessions(db, user_id)
    spend_reset_links(db, user_id)
    email = user.email
    db.commit()
    # The new password may be tried at once, whatever was tried before.
    login_throttle.succeeded(email)
