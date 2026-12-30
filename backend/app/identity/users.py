import psycopg
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.identity.models import User
from app.identity.passwords import hash_password


class UserRefused(ValueError):
    """The user cannot be created. The message is fixed text, so it is safe to print: no email and no SQL."""


class EmailTaken(UserRefused):
    def __init__(self) -> None:
        super().__init__("A user with this email already exists")


class OwnerExists(UserRefused):
    def __init__(self) -> None:
        super().__init__("There is already an owner")


class TesterExists(UserRefused):
    def __init__(self) -> None:
        super().__init__("There is already a tester")


class OwnerAsTester(UserRefused):
    def __init__(self) -> None:
        super().__init__("The owner cannot be the tester")


_BY_CONSTRAINT: dict[str, type[UserRefused]] = {
    "users_email_key": EmailTaken,
    "users_one_owner": OwnerExists,
    "users_one_tester": TesterExists,
}


def normalize_email(email: str) -> str:
    return email.strip().lower()


def find_by_email(db: Session, email: str) -> User | None:
    # Postgres text cannot hold a NUL, so no user has such an email and asking would raise.
    if "\x00" in email:
        return None
    return db.scalar(select(User).where(User.email == normalize_email(email)))


def existing_conflict(db: Session, email: str, role: str, is_tester: bool) -> type[UserRefused] | None:
    """Why this user could not be added now.

    Asked before the insert, because Postgres writes the refused row, email included, to its own server log.
    """
    if find_by_email(db, email) is not None:
        return EmailTaken
    if role == "owner" and db.scalar(select(User.id).where(User.role == "owner")) is not None:
        return OwnerExists
    if is_tester and db.scalar(select(User.id).where(User.is_tester)) is not None:
        return TesterExists
    return None


def create_user(db: Session, email: str, password: str, role: str, is_tester: bool = False) -> User:
    """Add a user. The caller commits."""
    if role == "owner" and is_tester:
        raise OwnerAsTester
    return add_user(db, email, hash_password(password), role, is_tester)


def add_user(db: Session, email: str, password_hash: str, role: str, is_tester: bool = False) -> User:
    """Add a user whose password is already hashed. The caller commits."""
    conflict = existing_conflict(db, email, role, is_tester)
    if conflict is not None:
        raise conflict
    user = User(email=normalize_email(email), password_hash=password_hash, role=role, is_tester=is_tester)
    db.add(user)
    try:
        db.flush()
    except IntegrityError as error:
        # Another process added a user between the question and the insert.
        db.rollback()
        cause = error.orig
        name = cause.diag.constraint_name if isinstance(cause, psycopg.Error) else None
        if name not in _BY_CONSTRAINT:
            raise
        raise _BY_CONSTRAINT[name] from None
    return user
