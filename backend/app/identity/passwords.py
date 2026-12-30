import secrets
import threading
from collections.abc import Generator
from contextlib import contextmanager

from pwdlib import PasswordHash

MIN_LENGTH = 12
MAX_LENGTH = 128
# A verification takes 64 MiB, so this many at once is the most that logins can take.
MAX_VERIFICATIONS = 4

_hasher = PasswordHash.recommended()

# What a login for an email with no user is checked against, so it costs the same as a wrong password. It is made
# at import, so that the first such login is not slower than the rest.
_NO_USER_HASH = _hasher.hash(secrets.token_urlsafe())


class PasswordLength(ValueError):
    """The password is shorter or longer than allowed."""

    def __init__(self) -> None:
        super().__init__(f"The password must have {MIN_LENGTH} to {MAX_LENGTH} characters")


_slots = threading.BoundedSemaphore(MAX_VERIFICATIONS)


class VerificationsBusy(Exception):
    """As many passwords as allowed are being verified."""


@contextmanager
def verification_slot() -> Generator[None]:
    """Held around a request's argon2 run. It refuses rather than waits, so a flood does not hold the worker threads."""
    if not _slots.acquire(blocking=False):
        raise VerificationsBusy
    try:
        yield
    finally:
        _slots.release()


def hash_password(password: str) -> str:
    if not MIN_LENGTH <= len(password) <= MAX_LENGTH:
        raise PasswordLength
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    """One argon2 verification, with or without a user's hash."""
    matches = _hasher.verify(password, password_hash or _NO_USER_HASH)
    return matches and password_hash is not None
