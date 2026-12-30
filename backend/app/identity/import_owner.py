"""Load the owner's settings from the Next app's SQLite file: python -m app.identity.import_owner /tmp/garmin.db."""

import argparse
import json
import sqlite3
import sys
from collections.abc import Sequence
from contextlib import closing
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import DatabaseNotConfigured, get_engine
from app.identity.models import PORTED_SETTING_KEYS, User, UserSetting


class ImportRefused(Exception):
    """Nothing can be imported. The message is fixed text, so it is safe to print: it quotes nothing from the file."""


def _read_settings(path: Path) -> dict[str, Any]:
    """The ported settings that the file holds. It is opened read only."""
    if not path.is_file():
        raise ImportRefused("There is no such file")
    # immutable: the file is a finished backup, and SQLite then creates no journal files beside it.
    uri = f"{path.resolve().as_uri()}?mode=ro&immutable=1"
    try:
        with closing(sqlite3.connect(uri, uri=True)) as source:
            if source.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'settings'").fetchone():
                marks = ", ".join("?" for _ in PORTED_SETTING_KEYS)
                query = f"SELECT key, value FROM settings WHERE key IN ({marks})"
                return {key: json.loads(value) for key, value in source.execute(query, PORTED_SETTING_KEYS)}
    # From None: these errors hold the text of the value they could not read.
    except sqlite3.Error:
        raise ImportRefused("The file cannot be read as a SQLite database") from None
    except ValueError:
        raise ImportRefused("A setting in the file is not valid JSON") from None
    raise ImportRefused("The file has no settings table")


def _upsert(db: Session, user_id: int, settings: dict[str, Any]) -> None:
    """The caller commits."""
    statement = insert(UserSetting).values(
        [{"user_id": user_id, "key": key, "value": value} for key, value in settings.items()]
    )
    value = statement.excluded["value"]
    db.execute(
        statement.on_conflict_do_update(
            index_elements=[UserSetting.user_id, UserSetting.key],
            set_={"value": value, "updated_at": func.now()},
            # A second import of the same file changes nothing, updated_at included.
            where=UserSetting.value.is_distinct_from(value),
        )
    )


def _fail(message: str) -> int:
    print(message, file=sys.stderr)
    return 1


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.identity.import_owner")
    parser.add_argument("file", type=Path, help="a backup of the Next app's SQLite database")
    args = parser.parse_args(argv)
    try:
        settings = _read_settings(args.file)
        with Session(get_engine()) as db, db.begin():
            # Found by the role, never by email, so a typo cannot overwrite another account.
            owner_id = db.scalar(select(User.id).where(User.role == "owner"))
            if owner_id is None:
                raise ImportRefused("There is no owner")
            if settings:
                _upsert(db, owner_id, settings)
    except ImportRefused as error:
        return _fail(f"{error}; nothing imported")
    except DatabaseNotConfigured as error:
        return _fail(str(error))
    except Exception as error:
        # The class name only: the message can carry SQL, a value or the database URL.
        return _fail(f"import_owner failed: {type(error).__name__}")
    print(f"Imported {len(settings)} settings.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
