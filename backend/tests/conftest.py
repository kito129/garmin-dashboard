import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.db import get_engine
from app.main import app
from app.settings import get_settings


def _clear_caches() -> None:
    get_settings.cache_clear()
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()


@pytest.fixture(autouse=True)
def clear_caches() -> Iterator[None]:
    _clear_caches()
    yield
    _clear_caches()


@pytest.fixture(scope="session")
def postgres_url() -> Iterator[str]:
    """A Postgres URL: the one CI provides in TEST_DATABASE_URL, or a throwaway testcontainers Postgres."""
    provided = os.environ.get("TEST_DATABASE_URL")
    if provided:
        yield provided
        return
    from testcontainers.community.postgres import PostgresContainer

    with PostgresContainer("postgres:17", driver="psycopg") as container:
        yield container.get_connection_url()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)
