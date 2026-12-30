import getpass
import io
import warnings
from collections.abc import Iterator
from traceback import format_exception
from typing import Any

import pytest
from sqlalchemy import event, select, text
from sqlalchemy.orm import Session

from app.db import get_engine
from app.identity import users
from app.identity.cli import main
from app.identity.models import User
from app.identity.passwords import verify_password

PASSWORD = "throwaway-pass-1"
# A constant, so a traceback that quotes a test's own source line does not hold the address.
FRIEND = "friend@x.test"
SQL_WORDS = ("SELECT", "INSERT", "users_", "sqlalche", "[SQL")


def _run(monkeypatch: pytest.MonkeyPatch, *args: str, password: str = PASSWORD) -> int:
    monkeypatch.setattr("sys.stdin", io.StringIO(f"{password}\n"))
    return main(["create-user", *args, "--password-stdin"])


def _users(db: Session) -> list[tuple[str, str, bool]]:
    db.rollback()
    return [(u.email, u.role, u.is_tester) for u in db.scalars(select(User).order_by(User.id))]


def test_create_user_stores_the_email_in_lower_case_and_the_password_hashed(
    db_session: Session, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _run(monkeypatch, "--email", "Owner@Example.com", "--role", "owner") == 0

    user = db_session.scalars(select(User)).one()
    assert (user.email, user.role, user.is_tester) == ("owner@example.com", "owner", False)
    assert user.password_hash.startswith("$argon2")
    assert verify_password(PASSWORD, user.password_hash)
    assert "example.com" not in "".join(capsys.readouterr()).lower()


def test_create_user_asks_for_the_password_without_echo(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(getpass, "getpass", lambda prompt="": PASSWORD)

    assert main(["create-user", "--email", "a@x.test", "--role", "member", "--tester"]) == 0

    assert _users(db_session) == [("a@x.test", "member", True)]


def test_create_user_does_not_ask_where_the_password_would_show(
    db_session: Session, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def echoing(prompt: str = "") -> str:
        warnings.warn("Can not control echo on the terminal.", getpass.GetPassWarning, stacklevel=1)
        return PASSWORD

    monkeypatch.setattr(getpass, "getpass", echoing)

    assert main(["create-user", "--email", "a@x.test", "--role", "member"]) == 1

    assert "--password-stdin" in capsys.readouterr().err
    assert _users(db_session) == []


@pytest.mark.parametrize("password", ["short-pass1", "x" * 129, ""])
def test_create_user_refuses_a_password_of_the_wrong_length(
    db_session: Session, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], password: str
) -> None:
    assert _run(monkeypatch, "--email", "a@x.test", "--role", "member", password=password) == 1

    assert capsys.readouterr().err == "The password must have 12 to 128 characters\n"
    assert _users(db_session) == []


@pytest.mark.parametrize("password", ["x" * 12, "x" * 128, "  spaces stay  "])
def test_create_user_takes_the_password_as_typed(
    db_session: Session, monkeypatch: pytest.MonkeyPatch, password: str
) -> None:
    assert _run(monkeypatch, "--email", "a@x.test", "--role", "member", password=password) == 0

    assert verify_password(password, db_session.scalars(select(User.password_hash)).one())


@pytest.fixture
def statements(migrated_database_url: str) -> Iterator[list[str]]:
    """The SQL sent to the database."""
    sent: list[str] = []

    def record(*args: Any) -> None:
        sent.append(args[2])

    event.listen(get_engine(), "before_cursor_execute", record)
    yield sent
    event.remove(get_engine(), "before_cursor_execute", record)


@pytest.mark.parametrize(
    ("args", "message"),
    [
        (["--email", "B@x.test", "--role", "owner"], "There is already an owner"),
        (["--email", "c@x.test", "--role", "member", "--tester"], "There is already a tester"),
        (["--email", "Owner@x.test", "--role", "member"], "A user with this email already exists"),
        (["--email", "c@x.test", "--role", "owner", "--tester"], "The owner cannot be the tester"),
    ],
)
def test_create_user_refuses(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    statements: list[str],
    args: list[str],
    message: str,
) -> None:
    assert _run(monkeypatch, "--email", "owner@x.test", "--role", "owner") == 0
    assert _run(monkeypatch, "--email", "tester@x.test", "--role", "member", "--tester") == 0
    capsys.readouterr()
    statements.clear()

    assert _run(monkeypatch, *args) == 1

    assert capsys.readouterr() == ("", f"{message}\n")
    # Postgres writes a refused row to its own log, so the row is not even offered.
    assert not [statement for statement in statements if statement.startswith("INSERT")]
    assert len(_users(db_session)) == 2


@pytest.mark.parametrize(
    "args",
    [
        ["--email", "OWNER@x.test", "--role", "member"],
        ["--email", "new@x.test", "--role", "owner"],
        ["--email", "new@x.test", "--role", "member", "--tester"],
    ],
)
def test_if_missing_changes_nothing_when_the_user_is_there(
    db_session: Session, monkeypatch: pytest.MonkeyPatch, args: list[str]
) -> None:
    assert _run(monkeypatch, "--email", "owner@x.test", "--role", "owner") == 0
    assert _run(monkeypatch, "--email", "tester@x.test", "--role", "member", "--tester") == 0
    before = db_session.execute(text("SELECT * FROM users ORDER BY id")).all()

    assert _run(monkeypatch, *args, "--if-missing", password="another-password-2") == 0

    db_session.rollback()
    assert db_session.execute(text("SELECT * FROM users ORDER BY id")).all() == before


def test_if_missing_creates_a_missing_user(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    assert _run(monkeypatch, "--email", "owner@x.test", "--role", "owner", "--if-missing") == 0
    assert _run(monkeypatch, "--email", "a@x.test", "--role", "member", "--if-missing") == 0

    assert _users(db_session) == [("owner@x.test", "owner", False), ("a@x.test", "member", False)]


@pytest.mark.parametrize(
    "extra",
    [
        ["--password", "hunter2-hunter2"],
        ["--password=hunter2-hunter2"],
        ["--password-stdin=hunter2-hunter2"],
        ["hunter2-hunter2"],
        ["--role", "hunter2-hunter2"],
    ],
)
def test_a_password_given_as_an_argument_is_refused_and_not_repeated(
    capsys: pytest.CaptureFixture[str], extra: list[str]
) -> None:
    with pytest.raises(SystemExit) as exit:
        main(["create-user", "--email", "a@x.test", "--role", "member", *extra])

    assert exit.value.code == 2
    assert "hunter2" not in "".join(capsys.readouterr())


def test_a_constraint_that_fires_names_no_email_or_sql(
    db_session: Session, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Another process can add the same user between the question and the insert."""
    assert _run(monkeypatch, "--email", FRIEND, "--role", "member") == 0
    capsys.readouterr()

    def nobody_there(*_: object) -> None:
        return None

    monkeypatch.setattr(users, "existing_conflict", nobody_there)

    assert _run(monkeypatch, "--email", FRIEND, "--role", "member") == 1
    assert capsys.readouterr() == ("", "A user with this email already exists\n")

    with pytest.raises(users.EmailTaken) as refusal:
        users.create_user(db_session, FRIEND, PASSWORD, "member")
    # The database error behind it is what the driver's span records.
    cause = refusal.value.__context__
    assert cause is not None
    for error in (refusal.value, cause):
        assert FRIEND not in "".join(format_exception(error))


def test_an_unexpected_database_error_prints_only_its_name(
    db_session: Session, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db_session.execute(text("DROP TABLE users CASCADE"))
    db_session.commit()

    assert _run(monkeypatch, "--email", "a@x.test", "--role", "member") == 1

    printed = "".join(capsys.readouterr())
    assert printed == "create-user failed: ProgrammingError\n"
    assert not [word for word in (*SQL_WORDS, "a@x.test") if word in printed]
