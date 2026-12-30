import secrets

from pwdlib import PasswordHash

MIN_LENGTH = 12
MAX_LENGTH = 128

_hasher = PasswordHash.recommended()

# What a login for an email with no user is checked against, so it costs the same as a wrong password. It is made
# at import, so that the first such login is not slower than the rest.
_NO_USER_HASH = _hasher.hash(secrets.token_urlsafe())


class PasswordLength(ValueError):
    """The password is shorter or longer than allowed."""

    def __init__(self) -> None:
        super().__init__(f"The password must have {MIN_LENGTH} to {MAX_LENGTH} characters")


def hash_password(password: str) -> str:
    if not MIN_LENGTH <= len(password) <= MAX_LENGTH:
        raise PasswordLength
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    """One argon2 verification, with or without a user's hash."""
    matches = _hasher.verify(password, password_hash or _NO_USER_HASH)
    return matches and password_hash is not None
