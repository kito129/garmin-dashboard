import logging
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, text

from app.migrate import main
from app.models import Base


def _head() -> str:
    script = ScriptDirectory.from_config(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")))
    head = script.get_current_head()
    assert head is not None
    return head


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

    assert _version_num(fresh_database_url) == _head()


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
    assert any("ffffffffffff" in message and _head() in message for message in warnings)
    assert _version_num(fresh_database_url) == "ffffffffffff"


def test_migrate_fails_without_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)

    assert main() != 0


def test_models_match_the_migration(migrated_database_url: str) -> None:
    engine = create_engine(migrated_database_url)
    try:
        with engine.connect() as connection:
            context = MigrationContext.configure(connection, opts={"compare_server_default": True})
            assert compare_metadata(context, Base.metadata) == []
    finally:
        engine.dispose()
