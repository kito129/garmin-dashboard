"""Re-encrypt every stored credential with the first key of ENCRYPTION_KEYS: `python -m app.rotate_keys`."""

import sys

from cryptography.fernet import InvalidToken
from sqlalchemy import inspect

from app.crypto import ENCRYPTED_COLUMNS, EncryptionNotConfigured, ensure_encryption_configured, rotate_column
from app.db import DatabaseNotConfigured, get_engine


def main() -> int:
    """All columns in one transaction: either every value is re-encrypted or no row changes."""
    rows = 0
    try:
        ensure_encryption_configured()
        with get_engine().begin() as connection:
            inspector = inspect(connection)
            for table_name, id_column, column_name in ENCRYPTED_COLUMNS:
                # A table that this database does not have yet holds nothing to rotate.
                if inspector.has_table(table_name):
                    rows += rotate_column(connection, table_name, id_column, column_name)
    except (EncryptionNotConfigured, DatabaseNotConfigured) as error:
        print(error, file=sys.stderr)
        return 1
    except InvalidToken:
        print("A stored value cannot be decrypted with any key in ENCRYPTION_KEYS; no row was changed", file=sys.stderr)
        return 1
    print(f"Re-encrypted {rows} rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())
