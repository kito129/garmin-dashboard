import os
import uuid
from collections.abc import Callable, Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.db import get_engine, get_session
from app.identity.throttle import login_throttle
from app.identity.users import create_user
from app.main import app
from app.migrate import main as migrate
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


@pytest.fixture(autouse=True)
def clear_login_throttle() -> Iterator[None]:
    login_throttle.clear()
    yield
    login_throttle.clear()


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
def fresh_database_url(postgres_url: str) -> Iterator[str]:
    """An empty, uniquely named database on the session Postgres, dropped after the test."""
    name = f"test_{uuid.uuid4().hex}"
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


@pytest.fixture
def migrated_database_url(fresh_database_url: str, monkeypatch: pytest.MonkeyPatch) -> str:
    """A fresh database at the head revision, which DATABASE_URL points to."""
    monkeypatch.setenv("DATABASE_URL", fresh_database_url)
    assert migrate() == 0
    return fresh_database_url


@pytest.fixture
def db_session(migrated_database_url: str) -> Iterator[Session]:
    yield from get_session()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


# The password of every user that signed_in_client makes.
PASSWORD = "correct-horse-battery"
# What a browser on the TestClient's own host sends with a write.
ORIGIN = {"Origin": "http://testserver"}


SignedInClient = Callable[..., TestClient]


@pytest.fixture
def signed_in_client(db_session: Session) -> SignedInClient:
    """Makes a user and returns a client that is signed in as them."""

    def make(email: str, role: str = "member", is_tester: bool = False) -> TestClient:
        create_user(db_session, email, PASSWORD, role, is_tester=is_tester)
        db_session.commit()
        client = TestClient(app, headers=ORIGIN)
        response = client.post("/api/login", data={"email": email, "password": PASSWORD}, follow_redirects=False)
        assert "rrc_sid" in response.cookies
        return client

    return make
