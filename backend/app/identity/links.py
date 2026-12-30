"""Invite and password reset links: single use and expiring. Only the hash of a token is stored."""

from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import ColumnElement, func, select, update
from sqlalchemy.orm import Session

from app.identity.models import AuthLink
from app.identity.tokens import hash_token, new_token

LinkKind = Literal["invite", "reset"]

INVITE_TTL = timedelta(days=7)
RESET_TTL = timedelta(hours=24)
_TTL: dict[LinkKind, timedelta] = {"invite": INVITE_TTL, "reset": RESET_TTL}


def create_link(db: Session, kind: LinkKind, user_id: int) -> tuple[str, datetime]:
    """A new link's token and expiry. user_id is the owner for an invite, the account for a reset.
    The caller commits."""
    token = new_token()
    expires_at = datetime.now(UTC) + _TTL[kind]
    db.add(AuthLink(token_hash=hash_token(token), kind=kind, user_id=user_id, expires_at=expires_at))
    return token, expires_at


def _usable(kind: LinkKind, token: str) -> tuple[ColumnElement[bool], ...]:
    return (
        AuthLink.token_hash == hash_token(token),
        AuthLink.kind == kind,
        AuthLink.used_at.is_(None),
        AuthLink.expires_at > func.now(),
    )


def link_user_id(db: Session, kind: LinkKind, token: str) -> int | None:
    """The user_id of a link that could be used now. It does not use it."""
    return db.scalar(select(AuthLink.user_id).where(*_usable(kind, token)))


def consume_link(db: Session, kind: LinkKind, token: str) -> int | None:
    """Use the link and return its user_id, or None when it cannot be used.

    One statement, so of two requests at once only one gets it. The caller commits it together with what the link
    paid for, so a failure leaves the link unused.
    """
    used = update(AuthLink).where(*_usable(kind, token)).values(used_at=func.now())
    return db.scalar(used.returning(AuthLink.user_id))


def spend_reset_links(db: Session, user_id: int) -> None:
    """Mark the user's unused reset links as used. The caller commits."""
    unused = (AuthLink.user_id == user_id, AuthLink.kind == "reset", AuthLink.used_at.is_(None))
    db.execute(update(AuthLink).where(*unused).values(used_at=func.now()))
