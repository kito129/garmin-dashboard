import json
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.identity.import_owner import main
from app.identity.models import User, UserSetting

LAYOUT = [{"i": "hrv", "x": 0}]
PREFS = {"running": {"view": "stack"}}
# Made up. It stands for a health value, which no message may quote.
SECRET = "made-up-value-171"


def _sqlite(path: Path, rows: dict[str, str]) -> Path:
    """A settings table as the Next app writes it: JSON text in a database that uses a write-ahead log."""
    with closing(sqlite3.connect(path)) as source:
        source.execute("PRAGMA journal_mode=WAL")
        with source:
            source.execute("CREATE TABLE settings (key text PRIMARY KEY NOT NULL, value text NOT NULL)")
            source.executemany("INSERT INTO settings (key, value) VALUES (?, ?)", list(rows.items()))
    return path


def _source(path: Path, **extra: str) -> Path:
    rows = {
        "dashboard.layout": json.dumps(LAYOUT),
        "charts.prefs": json.dumps(PREFS),
        "ai.model": json.dumps(SECRET),
        "training.vdot": json.dumps({"value": 50}),
    }
    return _sqlite(path, rows | extra)


def _user(db: Session, email: str, role: str = "member", is_tester: bool = False) -> User:
    user = User(email=email, password_hash="hash", role=role, is_tester=is_tester)
    db.add(user)
    db.commit()
    return user


def _settings(db: Session) -> list[tuple[object, ...]]:
    db.rollback()
    columns = (UserSetting.user_id, UserSetting.key, UserSetting.value, UserSetting.updated_at)
    return [tuple(row) for row in db.execute(select(*columns).order_by(UserSetting.user_id, UserSetting.key))]


def test_import_copies_only_the_ported_keys_to_the_owner(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _user(db_session, "friend@x.test")
    owner = _user(db_session, "owner@x.test", "owner")
    source = _source(tmp_path / "garmin.db")
    bytes_before = source.read_bytes()

    assert main([str(source)]) == 0

    assert [row[:3] for row in _settings(db_session)] == [
        (owner.id, "charts.prefs", PREFS),
        (owner.id, "dashboard.layout", LAYOUT),
    ]
    printed = capsys.readouterr()
    assert printed.out == "Imported 2 settings.\n"
    assert printed.err == ""
    # Read only: the file is as it was, and no journal file appears beside it.
    assert source.read_bytes() == bytes_before
    assert [file.name for file in tmp_path.iterdir()] == ["garmin.db"]


def test_a_second_import_leaves_the_same_rows(db_session: Session, tmp_path: Path) -> None:
    _user(db_session, "owner@x.test", "owner")
    source = _source(tmp_path / "garmin.db")
    assert main([str(source)]) == 0
    first = _settings(db_session)

    assert main([str(source)]) == 0

    assert _settings(db_session) == first


def test_import_updates_a_changed_value_and_leaves_what_the_file_does_not_have(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    owner = _user(db_session, "owner@x.test", "owner")
    db_session.add_all(
        [
            UserSetting(user_id=owner.id, key="charts.prefs", value={"old": True}),
            UserSetting(user_id=owner.id, key="dashboard.layout", value=LAYOUT),
        ]
    )
    db_session.commit()
    stamped = _settings(db_session)[0][3]
    source = _sqlite(tmp_path / "garmin.db", {"charts.prefs": json.dumps(PREFS)})

    assert main([str(source)]) == 0

    rows = _settings(db_session)
    assert [row[:3] for row in rows] == [(owner.id, "charts.prefs", PREFS), (owner.id, "dashboard.layout", LAYOUT)]
    assert rows[0][3] > stamped  # type: ignore[operator]
    assert capsys.readouterr().out == "Imported 1 settings.\n"


def test_import_of_a_file_with_no_ported_key_imports_none(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _user(db_session, "owner@x.test", "owner")

    assert main([str(_sqlite(tmp_path / "garmin.db", {"ai.model": '"x"'}))]) == 0

    assert capsys.readouterr().out == "Imported 0 settings.\n"
    assert _settings(db_session) == []


def test_import_keeps_a_stored_null(db_session: Session, tmp_path: Path) -> None:
    owner = _user(db_session, "owner@x.test", "owner")

    assert main([str(_sqlite(tmp_path / "garmin.db", {"dashboard.layout": "null"}))]) == 0

    assert [row[:3] for row in _settings(db_session)] == [(owner.id, "dashboard.layout", None)]


def _refused(db: Session, path: Path, capsys: pytest.CaptureFixture[str]) -> str:
    """The message of an import that exits 1 and writes nothing."""
    assert main([str(path)]) == 1
    assert _settings(db) == []
    printed = capsys.readouterr()
    assert printed.out == ""
    assert SECRET not in printed.err
    return printed.err


def test_import_without_an_owner_says_so(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _user(db_session, "tester@x.test", is_tester=True)

    assert _refused(db_session, _source(tmp_path / "garmin.db"), capsys) == "There is no owner; nothing imported\n"


def test_import_of_a_missing_file_says_so_and_does_not_create_it(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _user(db_session, "owner@x.test", "owner")
    path = tmp_path / "none.db"

    assert _refused(db_session, path, capsys) == "There is no such file; nothing imported\n"
    assert not path.exists()


def test_import_of_a_database_without_settings_says_so(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _user(db_session, "owner@x.test", "owner")
    path = tmp_path / "other.db"
    with closing(sqlite3.connect(path)) as other:
        other.execute("CREATE TABLE activities (id integer)")

    assert _refused(db_session, path, capsys) == "The file has no settings table; nothing imported\n"


@pytest.mark.parametrize("content", [b"not a database " * 100, b""])
def test_import_of_a_file_that_is_not_a_database_says_so(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str], content: bytes
) -> None:
    _user(db_session, "owner@x.test", "owner")
    path = tmp_path / "garmin.db"
    path.write_bytes(content)

    message = _refused(db_session, path, capsys)

    # SQLite takes an empty file for an empty database.
    expected = "The file cannot be read as a SQLite database" if content else "The file has no settings table"
    assert message == f"{expected}; nothing imported\n"


@pytest.mark.parametrize(
    "stored",
    [f"{{{SECRET}", f"CAST(X'ff{SECRET.encode().hex()}' AS TEXT)"],
    ids=["not JSON", "not UTF-8"],
)
def test_a_value_that_cannot_be_read_is_not_quoted(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str], stored: str
) -> None:
    _user(db_session, "owner@x.test", "owner")
    source = _source(tmp_path / "garmin.db")
    with closing(sqlite3.connect(source)) as connection, connection:
        expression = stored if stored.startswith("CAST") else "?"
        parameters = [] if stored.startswith("CAST") else [stored]
        connection.execute(f"UPDATE settings SET value = {expression} WHERE key = 'dashboard.layout'", parameters)

    message = _refused(db_session, source, capsys)

    assert message.endswith("; nothing imported\n")


def test_a_value_the_database_refuses_is_not_quoted(
    db_session: Session, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Postgres text cannot hold a NUL, and its error would quote the value."""
    _user(db_session, "owner@x.test", "owner")
    source = _source(tmp_path / "garmin.db", **{"other": "1"})
    with closing(sqlite3.connect(source)) as connection, connection:
        value = json.dumps(f"{SECRET}\u0000")
        connection.execute("UPDATE settings SET value = ? WHERE key = 'dashboard.layout'", [value])

    assert _refused(db_session, source, capsys).startswith("import_owner failed: ")
