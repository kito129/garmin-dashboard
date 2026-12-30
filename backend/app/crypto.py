"""Encryption of provider credentials in the database."""

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from sqlalchemy import Connection, Dialect, Text, TypeDecorator, column, select, table, update

from app.settings import get_settings

# (table, id column, encrypted column): what a key rotation re-encrypts.
ENCRYPTED_COLUMNS = (("provider_connections", "id", "secret"),)


class EncryptionNotConfigured(RuntimeError):
    """ENCRYPTION_KEYS is unset or unusable. The message never holds key text."""


def get_fernet() -> MultiFernet:
    """Encrypts with the first key of ENCRYPTION_KEYS and decrypts with any of them."""
    setting = get_settings().encryption_keys
    keys = setting.get_secret_value().strip() if setting else ""
    if not keys:
        raise EncryptionNotConfigured("ENCRYPTION_KEYS is not set")
    try:
        return MultiFernet([Fernet(key.strip()) for key in keys.split(",")])
    except ValueError:
        raise EncryptionNotConfigured("ENCRYPTION_KEYS is not a comma-separated list of Fernet keys") from None


def ensure_encryption_configured() -> None:
    """Raise EncryptionNotConfigured before doing work that would need a key."""
    get_fernet()


class EncryptedText(TypeDecorator[str]):
    """A string that is stored as a Fernet token."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect: Dialect) -> str | None:
        if value is None:
            return None
        return get_fernet().encrypt(value.encode()).decode()

    def process_result_value(self, value: str | None, dialect: Dialect) -> str | None:
        if value is None:
            return None
        try:
            return get_fernet().decrypt(value.encode()).decode()
        except InvalidToken:
            raise EncryptionNotConfigured("No key in ENCRYPTION_KEYS decrypts a stored value") from None


def rotate_column(connection: Connection, table_name: str, id_column: str, column_name: str) -> int:
    """Re-encrypt every value of one column with the first key and return the number of rows.

    Raises InvalidToken on a value that no key decrypts. The caller commits, so it can roll everything back.
    """
    fernet = get_fernet()
    # Plain Text columns, not the models: the stored tokens are read as they are, and updated_at does not move.
    target = table(table_name, column(id_column), column(column_name, Text))
    identifier, value = target.c[id_column], target.c[column_name]
    # Locked, so a value the api saves during the rotation is not overwritten with the old one.
    rows = connection.execute(select(identifier, value).where(value.is_not(None)).with_for_update()).all()
    for row_id, token in rows:
        rotated = fernet.rotate(token).decode()
        connection.execute(update(target).where(identifier == row_id).values({column_name: rotated}))
    return len(rows)
