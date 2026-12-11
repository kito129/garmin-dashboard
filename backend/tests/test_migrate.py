import logging
import uuid
from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.migrate import main


@pytest.fixture
def fresh_database_url(postgres_url: str) -> Iterator[str]:
    """An empty, uniquely named database on the session Postgres, dropped after the test."""
    name = f"migrate_{uuid.uuid4().hex}"
    admin = create_engine(postgres_url, isolation_level="AUTOCOMMIT")
    try:
        with admin.connect() as connection:
            connection.execute(text(f'CREATE DATABASE "{name}"'))
        try:
            yield make_url(postgres_url).set(database=name).render_as_string(hide_password=False)
        finally:
            with admin.connect() as connection:
                connection.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
    finally:
        admin.dispose()


def _version_num(url: str) -> str | None:
    engine = create_engine(url)
    try:
        with engine.connect() as connection:
            return connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one_or_none()
    finally:
        engine.dispose()


def test_migrate_upgrades_an_empty_database(fresh_database_url: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", fresh_database_url)

    assert main() == 0

    assert _version_num(fresh_database_url) == "0001_baseline"


def test_migrate_exits_zero_when_db_is_ahead(
    fresh_database_url: str, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("DATABASE_URL", fresh_database_url)
    assert main() == 0

    engine = create_engine(fresh_database_url)
    try:
        with engine.begin() as connection:
            connection.execute(text("UPDATE alembic_version SET version_num = 'ffffffffffff'"))
    finally:
        engine.dispose()

    with caplog.at_level(logging.WARNING, logger="app.migrate"):
        assert main() == 0

    warnings = [record.getMessage() for record in caplog.records if record.levelno == logging.WARNING]
    assert any("ffffffffffff" in message and "0001_baseline" in message for message in warnings)
    assert _version_num(fresh_database_url) == "ffffffffffff"


def test_migrate_fails_without_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)

    assert main() != 0
