import logging
import os
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from cryptography.fernet import Fernet, InvalidToken
from fastapi.testclient import TestClient
from sqlalchemy import BigInteger, Column, MetaData, Table, create_engine, insert, select, text
from sqlalchemy.exc import StatementError

from app.crypto import EncryptedText, EncryptionNotConfigured, ensure_encryption_configured
from app.db import get_engine
from app.logging import JsonFormatter
from app.rotate_keys import main as rotate_keys
from app.settings import get_settings


@pytest.fixture(autouse=True)
def no_keys(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Every test starts without keys, whatever the shell or a local env file holds."""
    monkeypatch.delenv("ENCRYPTION_KEYS", raising=False)
    monkeypatch.chdir(tmp_path)


@pytest.fixture
def secrets_table(postgres_url: str) -> Iterator[Table]:
    """A table of the test's own with an encrypted column, dropped after the test."""
    table = Table(
        "crypto_test_secrets",
        MetaData(),
        Column("id", BigInteger, primary_key=True),
        Column("secret", EncryptedText),
    )
    engine = create_engine(postgres_url)
    table.create(engine)
    try:
        yield table
    finally:
        table.drop(engine)
        engine.dispose()


def _key() -> str:
    return Fernet.generate_key().decode()


def _use_keys(monkeypatch: pytest.MonkeyPatch, *keys: str) -> None:
    monkeypatch.setenv("ENCRYPTION_KEYS", ",".join(keys))
    get_settings.cache_clear()


def _save_secrets(url: str, *values: tuple[str, str]) -> None:
    """One provider connection per (key, plain value), written with SQL so that no column type is involved."""
    engine = create_engine(url)
    with engine.begin() as connection:
        user_id = connection.execute(
            text("INSERT INTO users (email, password_hash, role) VALUES ('a@x.test', 'hash', 'member') RETURNING id")
        ).scalar_one()
        for number, (key, value) in enumerate(values):
            connection.execute(
                text("INSERT INTO provider_connections (user_id, provider, secret) VALUES (:user, :provider, :secret)"),
                {"user": user_id, "provider": f"p{number}", "secret": Fernet(key).encrypt(value.encode()).decode()},
            )
    engine.dispose()


def _stored_secrets(url: str) -> list[str]:
    engine = create_engine(url)
    with engine.connect() as connection:
        stored = list(connection.execute(text("SELECT secret FROM provider_connections ORDER BY id")).scalars())
    engine.dispose()
    return stored


def _wait_for_a_blocked_query(url: str) -> None:
    engine = create_engine(url, isolation_level="AUTOCOMMIT")
    waiting = text(
        "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
    )
    deadline = time.monotonic() + 10
    with engine.connect() as connection:
        while not connection.execute(waiting).scalar_one():
            assert time.monotonic() < deadline, "no query waited for the row lock"
            time.sleep(0.05)
    engine.dispose()


def test_value_is_unreadable_in_the_database(
    postgres_url: str, secrets_table: Table, monkeypatch: pytest.MonkeyPatch
) -> None:
    _use_keys(monkeypatch, _key())
    engine = create_engine(postgres_url)

    with engine.begin() as connection:
        connection.execute(insert(secrets_table).values(id=1, secret="plain-test-value"))
        stored = connection.execute(text("SELECT secret FROM crypto_test_secrets")).scalar_one()
        read = connection.execute(select(secrets_table.c.secret)).scalar_one()
    engine.dispose()

    assert "plain-test-value" not in stored
    assert read == "plain-test-value"


def test_null_stays_null_without_a_key(postgres_url: str, secrets_table: Table) -> None:
    engine = create_engine(postgres_url)

    with engine.begin() as connection:
        connection.execute(insert(secrets_table).values(id=1, secret=None))
        read = connection.execute(select(secrets_table.c.secret)).scalar_one()
    engine.dispose()

    assert read is None


def test_reading_with_the_wrong_key_names_the_variable(
    postgres_url: str, secrets_table: Table, monkeypatch: pytest.MonkeyPatch
) -> None:
    saved_with, other = _key(), _key()
    engine = create_engine(postgres_url)
    _use_keys(monkeypatch, saved_with)
    with engine.begin() as connection:
        connection.execute(insert(secrets_table).values(id=1, secret="plain-test-value"))
    _use_keys(monkeypatch, other)

    with engine.connect() as connection, pytest.raises(EncryptionNotConfigured, match="ENCRYPTION_KEYS") as raised:
        connection.execute(select(secrets_table.c.secret)).scalar_one()
    engine.dispose()

    assert other not in str(raised.value)


def test_rotation_keeps_a_value_that_is_saved_while_it_runs(
    migrated_database_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    old, new = _key(), _key()
    _save_secrets(migrated_database_url, (old, "before"))
    _use_keys(monkeypatch, new, old)
    engine = create_engine(migrated_database_url)
    results: list[int] = []
    rotation = threading.Thread(target=lambda: results.append(rotate_keys()), daemon=True)

    with engine.connect() as api:
        api.execute(
            text("UPDATE provider_connections SET secret = :secret"),
            {"secret": Fernet(old).encrypt(b"during").decode()},
        )
        rotation.start()
        _wait_for_a_blocked_query(migrated_database_url)
        api.commit()
    rotation.join(timeout=10)
    engine.dispose()

    assert results == [0]
    assert Fernet(new).decrypt(_stored_secrets(migrated_database_url)[0].encode()) == b"during"


def test_rotation_leaves_every_value_readable_with_the_new_key_alone(
    migrated_database_url: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    old, new = _key(), _key()
    _save_secrets(migrated_database_url, (old, "one"), (new, "two"))
    _use_keys(monkeypatch, new, old)

    assert rotate_keys() == 0

    assert [Fernet(new).decrypt(value.encode()) for value in _stored_secrets(migrated_database_url)] == [b"one", b"two"]
    assert "2 rows" in capsys.readouterr().out


def test_rotation_changes_no_row_when_a_value_cannot_be_decrypted(
    migrated_database_url: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    old, new, lost = _key(), _key(), _key()
    # The readable row comes first, so it has been re-encrypted by the time the other one fails.
    _save_secrets(migrated_database_url, (old, "one"), (lost, "two"))
    before = _stored_secrets(migrated_database_url)
    _use_keys(monkeypatch, new, old)

    assert rotate_keys() == 1

    assert _stored_secrets(migrated_database_url) == before
    with pytest.raises(InvalidToken):
        Fernet(new).decrypt(before[0].encode())
    error = capsys.readouterr().err
    assert "ENCRYPTION_KEYS" in error
    assert before[1] not in error


def test_rotation_skips_a_table_that_does_not_exist(
    fresh_database_url: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("DATABASE_URL", fresh_database_url)
    _use_keys(monkeypatch, _key())

    assert rotate_keys() == 0

    assert "0 rows" in capsys.readouterr().out


def test_rotation_names_the_database_url_when_it_is_unset(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    _use_keys(monkeypatch, _key())

    assert rotate_keys() == 1

    assert "DATABASE_URL" in capsys.readouterr().err


# Each entry builds a value from a valid key, so that the test can check that no key text is repeated.
UNUSABLE_KEYS: dict[str, Callable[[str], str | None]] = {
    "unset": lambda key: None,
    "empty": lambda key: "",
    "not a key": lambda key: "not-a-fernet-key",
    "a valid and an invalid one": lambda key: f"{key},not-a-fernet-key",
    "trailing comma": lambda key: f"{key},",
    "not ascii": lambda key: f"{key},chiavè",
}


@pytest.mark.parametrize("case", UNUSABLE_KEYS)
def test_unusable_keys_are_reported_without_their_text(
    case: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    key = _key()
    value = UNUSABLE_KEYS[case](key)
    if value is not None:
        monkeypatch.setenv("ENCRYPTION_KEYS", value)

    with pytest.raises(EncryptionNotConfigured, match="ENCRYPTION_KEYS") as raised:
        ensure_encryption_configured()
    assert rotate_keys() == 1

    message = str(raised.value)
    assert key not in message
    assert "not-a-fernet-key" not in message
    assert capsys.readouterr().err.strip() == message


@pytest.mark.parametrize("value", [None, "not-a-fernet-key"])
def test_the_api_starts_without_usable_keys(value: str | None, tmp_path: Path) -> None:
    """A new interpreter, because the app is already imported here."""
    env = {name: content for name, content in os.environ.items() if name != "ENCRYPTION_KEYS"}
    if value is not None:
        env["ENCRYPTION_KEYS"] = value
    env["PYTHONPATH"] = str(Path(__file__).resolve().parents[1])
    script = (
        "from fastapi.testclient import TestClient\n"
        "from app.main import app\n"
        "with TestClient(app) as client:\n"
        "    assert client.get('/healthz').status_code == 200\n"
    )

    result = subprocess.run([sys.executable, "-c", script], env=env, cwd=tmp_path, capture_output=True, text=True)

    assert result.returncode == 0, result.stderr


def test_healthz_answers_with_unusable_keys(monkeypatch: pytest.MonkeyPatch, client: TestClient) -> None:
    _use_keys(monkeypatch, "not-a-fernet-key")

    assert client.get("/healthz").status_code == 200


def test_a_failed_save_does_not_log_the_value(
    postgres_url: str, secrets_table: Table, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("DATABASE_URL", postgres_url)

    # The app's own engine, which is what keeps the bound values out of the error. The values are passed as
    # parameters, as the ORM does: SQLAlchemy would put those in the error's text.
    with pytest.raises(StatementError) as raised, get_engine().begin() as connection:
        connection.execute(insert(secrets_table), {"id": 1, "secret": "plain-test-value"})

    assert isinstance(raised.value.orig, EncryptionNotConfigured)
    exc_info = (StatementError, raised.value, raised.value.__traceback__)
    record = logging.LogRecord("app", logging.ERROR, __file__, 0, "Save failed", None, exc_info)
    line = JsonFormatter().format(record)
    assert "ENCRYPTION_KEYS" in line
    assert "plain-test-value" not in line
