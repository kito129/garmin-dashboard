"""Give the tester a fresh copy of the owner's data: python -m app.identity.refresh_tester."""

import argparse
import sys
from collections.abc import Sequence

from sqlalchemy import delete, insert, literal, select
from sqlalchemy.orm import Session

from app.db import DatabaseNotConfigured, get_engine
from app.identity.models import ProviderConnection, User
from app.models import Base

# Every table with a user_id is in one of these two, and a test holds that.
TESTER_COPIED = ("user_settings",)
TESTER_NOT_COPIED = ("sessions", "auth_links", "provider_connections")


def _refresh(db: Session, owner_id: int, tester_id: int) -> None:
    """The caller commits."""
    for name in TESTER_COPIED:
        table = Base.metadata.tables[name]
        db.execute(delete(table).where(table.c.user_id == tester_id))
        columns = [column for column in table.columns if column.name != "user_id"]
        owned = select(literal(tester_id), *columns).where(table.c.user_id == owner_id)
        db.execute(insert(table).from_select(["user_id", *(column.name for column in columns)], owned))
    # The tester has no provider connection, so nothing that signs in as them reaches a provider.
    db.execute(delete(ProviderConnection).where(ProviderConnection.user_id == tester_id))


def _fail(message: str) -> int:
    print(message, file=sys.stderr)
    return 1


def main(argv: Sequence[str] | None = None) -> int:
    argparse.ArgumentParser(prog="python -m app.identity.refresh_tester").parse_args(argv)
    try:
        # One transaction: the tester gets the whole copy or keeps what was there.
        with Session(get_engine()) as db, db.begin():
            # Found by their marks, never by email, so a typo cannot overwrite another account.
            owner_id = db.scalar(select(User.id).where(User.role == "owner"))
            if owner_id is None:
                return _fail("There is no owner; nothing changed")
            tester_id = db.scalar(select(User.id).where(User.is_tester))
            if tester_id is None:
                return _fail("There is no tester; nothing changed")
            _refresh(db, owner_id, tester_id)
    except DatabaseNotConfigured as error:
        return _fail(str(error))
    except Exception as error:
        # The class name only: the message can carry SQL, values or the database URL.
        return _fail(f"refresh_tester failed: {type(error).__name__}")
    print("Tester refreshed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
